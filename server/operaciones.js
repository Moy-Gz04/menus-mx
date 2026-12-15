import { isIPv4, isIPv6 } from 'node:net';
import { randomBytes } from 'node:crypto';
const estados = ['nuevo','preparando','listo','entregado','cancelado'];
const solicitudes = ['pendiente','en_proceso','hecha','rechazada'];
const tz = "(now() AT TIME ZONE 'America/Mexico_City')::date";
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const text = (v, max = 200) => v == null || (typeof v === 'string' && v.length <= max);
const money = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 9999999999.99 && Math.abs(v * 100 - Math.round(v * 100)) < .001;
const vendido = p => !!p && (p.pagado === true || p.estado === 'entregado');
const bad = res => res.status(400).json({error:'Datos inválidos'});
export async function initOperations(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS pedidos (
    id bigserial PRIMARY KEY, negocio_id text NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    folio int NOT NULL, items jsonb NOT NULL CHECK (jsonb_typeof(items)='array'), total numeric(12,2) NOT NULL,
    estado text NOT NULL DEFAULT 'nuevo' CHECK(estado IN ('nuevo','preparando','listo','entregado','cancelado')),
    pagado boolean NOT NULL DEFAULT false, metodo text, mesa text, cliente text, nota text, origen text DEFAULT 'panel',
    created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), UNIQUE(negocio_id,folio));
    CREATE TABLE IF NOT EXISTS movimientos (
    id bigserial PRIMARY KEY, negocio_id text NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    tipo text NOT NULL CHECK(tipo IN ('entrada','gasto')), concepto text NOT NULL,
    monto numeric(12,2) NOT NULL CHECK(monto>0), metodo text, categoria text,
    pedido_id bigint REFERENCES pedidos(id) ON DELETE SET NULL, fecha date NOT NULL DEFAULT current_date, created_at timestamptz DEFAULT now());
    CREATE UNIQUE INDEX IF NOT EXISTS movimientos_pedido_unico ON movimientos(pedido_id) WHERE pedido_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS solicitudes (
    id bigserial PRIMARY KEY, negocio_id text NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    mensaje text NOT NULL, imagen text CHECK(octet_length(imagen)<=2097152),
    estado text NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','en_proceso','hecha','rechazada')),
    respuesta text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE TABLE IF NOT EXISTS pedido_historial (
    id bigserial PRIMARY KEY, pedido_id bigint NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE, negocio_id text NOT NULL,
    estado_anterior text, estado_nuevo text NOT NULL, usuario text NOT NULL, created_at timestamptz DEFAULT now());
    CREATE INDEX IF NOT EXISTS pedido_historial_pedido ON pedido_historial(pedido_id);
    ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS seguimiento text;
    CREATE UNIQUE INDEX IF NOT EXISTS pedidos_seguimiento ON pedidos(seguimiento) WHERE seguimiento IS NOT NULL;
    CREATE INDEX IF NOT EXISTS pedidos_negocio_fecha ON pedidos(negocio_id,created_at);
    CREATE INDEX IF NOT EXISTS movimientos_negocio_fecha ON movimientos(negocio_id,created_at);
    CREATE INDEX IF NOT EXISTS solicitudes_negocio_fecha ON solicitudes(negocio_id,created_at);`);
  // Pedidos entregados o cobrados que aún no tienen su entrada: se registran como venta del día en que se cerraron.
  await pool.query(`INSERT INTO movimientos(negocio_id,tipo,concepto,monto,metodo,pedido_id,fecha)
    SELECT negocio_id,'entrada','Pedido #'||folio,total,CASE WHEN pagado THEN metodo END,id,(updated_at AT TIME ZONE 'America/Mexico_City')::date
    FROM pedidos WHERE (pagado OR estado='entregado') AND total>0
    ON CONFLICT (pedido_id) WHERE pedido_id IS NOT NULL DO NOTHING`);
}
export function operations(app, pool) {
  app.get('/api/negocios/:empresaId/menu', async (req,res) => {
    const r = await pool.query('SELECT menu FROM negocios WHERE id=$1',[req.params.empresaId]);
    res.status(r.rowCount?200:404).json(r.rows[0]?.menu || {error:'No encontrado'});
  });
  app.put('/api/negocios/:empresaId/menu', async (req,res) => {
    const m=req.body?.menu;
    if (!m || typeof m!=='object' || Array.isArray(m) || Buffer.byteLength(JSON.stringify(m))>=3*1024*1024) return bad(res);
    const r=await pool.query('UPDATE negocios SET menu=$2::jsonb,updated_at=now() WHERE id=$1 RETURNING id',[req.params.empresaId,JSON.stringify(m)]);
    res.status(r.rowCount?200:404).json(r.rowCount?{ok:true}:{error:'No encontrado'});
  });
  // Menú Plus: copia 1:1 del menú normal (solo de nuestros sitios). Las rutas de imágenes se vuelven absolutas.
  const SITIOS=['menus-mx.netlify.app','menu-mx.netlify.app','menu.nouve.mx'];
  const absolutas=(v,base)=>{
    if(Array.isArray(v))return v.map(x=>absolutas(x,base));
    if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,absolutas(x,base)]));
    if(typeof v==='string'&&!/^(https?:|data:|\/\/)/i.test(v)&&/\.(webp|png|jpe?g|svg|gif|avif)(\?.*)?$/i.test(v)){try{return new URL(v,base).href}catch{return v}}
    return v;
  };
  app.post('/api/negocios/:empresaId/menu/copiar',async(req,res)=>{
    let base;try{base=new URL(String(req.body?.url||''));}catch{return bad(res);}
    if(base.protocol!=='https:'||!SITIOS.includes(base.hostname))return res.status(400).json({error:'Solo se puede copiar desde nuestros menús'});
    if(!base.pathname.endsWith('/'))base.pathname+='/';
    let menu;
    try{const r=await fetch(new URL('data/menu.json',base),{signal:AbortSignal.timeout(10000)});if(!r.ok)throw 0;menu=await r.json();}
    catch{return res.status(502).json({error:'No se pudo leer el menú normal'});}
    if(!menu||!Array.isArray(menu.categories))return res.status(502).json({error:'El menú normal no tiene el formato esperado'});
    const copia=absolutas(menu,base);
    if(Buffer.byteLength(JSON.stringify(copia))>=3*1024*1024)return bad(res);
    const r=await pool.query('UPDATE negocios SET menu=$2::jsonb,updated_at=now() WHERE id=$1 RETURNING id',[req.params.empresaId,JSON.stringify(copia)]);
    res.status(r.rowCount?200:404).json(r.rowCount?{ok:true,productos:copia.categories.reduce((n,c)=>n+(c.items||[]).length,0)}:{error:'No encontrado'});
  });
  app.get('/api/solicitudes',async(req,res)=>{
    if(req.query.estado && !solicitudes.includes(req.query.estado)) return bad(res);
    res.json((await pool.query('SELECT s.*,n.nombre,n.slug,n.id AS empresa_id FROM solicitudes s JOIN negocios n ON n.id=s.negocio_id WHERE ($1::text IS NULL OR s.estado=$1) ORDER BY s.created_at DESC',[req.query.estado||null])).rows);
  });
  app.patch('/api/solicitudes/:id',async(req,res)=>{
    const {estado,respuesta}=req.body||{};
    if(!/^\d+$/.test(req.params.id)||!solicitudes.includes(estado)||!text(respuesta,10000))return bad(res);
    const r=await pool.query('UPDATE solicitudes SET estado=$2,respuesta=COALESCE($3,respuesta),updated_at=now() WHERE id=$1 RETURNING *',[req.params.id,estado,respuesta]);
    res.status(r.rowCount?200:404).json(r.rows[0]||{error:'No encontrado'});
  });
  app.get('/negocio-api/solicitudes',async(req,res)=>res.json((await pool.query('SELECT * FROM solicitudes WHERE negocio_id=$1 ORDER BY created_at DESC',[req.negocio.id])).rows));
  app.post('/negocio-api/solicitudes',async(req,res)=>{
    const {mensaje,imagen}=req.body||{};
    if(typeof mensaje!=='string'||!mensaje.trim()||mensaje.length>10000 || (imagen!=null && (typeof imagen!=='string'||Buffer.byteLength(imagen)>2097152||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(imagen))))return bad(res);
    res.status(201).json((await pool.query('INSERT INTO solicitudes(negocio_id,mensaje,imagen) VALUES($1,$2,$3) RETURNING *',[req.negocio.id,mensaje.trim(),imagen])).rows[0]);
  });
  app.use(['/negocio-api/resumen','/negocio-api/pedidos','/negocio-api/movimientos','/negocio-api/productos'],(req,res,next)=>{
    if(![3,4].includes(req.negocio.plan))return res.status(403).json({error:'Tu plan no incluye el sistema de administración'});
    if(['desde','hasta','fecha'].some(k=>req.query[k]!==undefined&&!date(req.query[k])) || (req.query.desde && req.query.hasta && req.query.desde>req.query.hasta))return bad(res);
    next();
  });
  app.get('/negocio-api/pedidos',async(req,res)=>{
    const {estado,fecha,limit}=req.query;
    if(estado&&!estados.includes(estado)||limit!==undefined&&(!/^\d+$/.test(limit)||+limit<1))return bad(res);
    res.json((await pool.query(`SELECT * FROM pedidos WHERE negocio_id=$1 AND ($2::text IS NULL OR estado=$2) AND ($3::date IS NULL OR (created_at AT TIME ZONE 'America/Mexico_City')::date=$3) ORDER BY created_at DESC LIMIT $4`,[req.negocio.id,estado||null,fecha||null,Math.min(200,Number(limit)||200)])).rows);
  });
  app.post('/negocio-api/pedidos',async(req,res)=>{
    const {items,mesa,cliente,nota}=req.body||{};
    if(!Array.isArray(items)||!items.length||items.length>200||!text(mesa)||!text(cliente)||!text(nota,2000)||items.some(i=>!i||typeof i.nombre!=='string'||!i.nombre.trim()||i.nombre.length>200||!money(i.precio)||!Number.isInteger(i.cantidad)||i.cantidad<1||i.cantidad>10000||!text(i.nota,2000)))return bad(res);
    const cents=items.reduce((s,i)=>s+Math.round(i.precio*100)*i.cantidad,0),total=cents/100;
    if(!money(total)||total<=0)return bad(res);
    const c=await pool.connect();
    try {await c.query('BEGIN');await c.query('SELECT id FROM negocios WHERE id=$1 FOR UPDATE',[req.negocio.id]);
      const r=await c.query(`INSERT INTO pedidos(negocio_id,folio,items,total,mesa,cliente,nota) SELECT $1,COALESCE(MAX(folio),0)+1,$2::jsonb,$3,$4,$5,$6 FROM pedidos WHERE negocio_id=$1 RETURNING *`,[req.negocio.id,JSON.stringify(items.map(({nombre,precio,cantidad,nota})=>({nombre,precio,cantidad,nota}))),total,mesa,cliente,nota]);
      await c.query('INSERT INTO pedido_historial(pedido_id,negocio_id,estado_nuevo,usuario) VALUES($1,$2,$3,$4)',[r.rows[0].id,req.negocio.id,'nuevo',req.negocio.usuario||'negocio']);
      await c.query('COMMIT');res.status(201).json(r.rows[0]);
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  });
  // Plan 4 (Pedidos): pedido desde el menú web. Precios y total se calculan en el servidor.
  // Límites (ventana de 10 min). Una entrada por IP (IPv6 agrupada por /64), así un cliente no infla la lista:
  //  - intentos: hasta 120 por IP (cualquier resultado), protege la base de datos;
  //  - pedidos válidos: hasta 30 por negocio y máximo 20 negocios distintos por IP
  //    (clientes de un mismo restaurante comparten la IP del WiFi).
  // Lista llena: primero se limpian vencidas; si sigue llena se rechazan IPs nuevas sin borrar contadores vigentes.
  const pedidosWeb=new Map(), VENTANA=600000;
  const limpiar=()=>{const t=Date.now();for(const [k,v] of pedidosWeb)if(v.hasta<=t)pedidosWeb.delete(k);};
  setInterval(limpiar,60000).unref();
  // Normaliza la IP: IPv4 tal cual, IPv4 mapeada a IPv4, IPv6 expandida y recortada a su /64.
  const baseIp=ip=>{
    const mapeada=ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);if(mapeada)return mapeada[1];
    if(isIPv4(ip))return ip;
    if(!isIPv6(ip))return 'x:'+ip;
    const partes=s=>s?s.split(':').flatMap(g=>g.includes('.')?['0','0']:[g]):[];
    const [izq,der]=ip.includes('::')?ip.split('::'):[ip,null];
    const a=partes(izq),b=partes(der);
    const grupos=der===null?a:[...a,...Array(8-a.length-b.length).fill('0'),...b];
    return grupos.slice(0,4).map(g=>parseInt(g,16).toString(16)).join(':')+'::/64';
  };
  // Tope global por negocio y ventana (solo negocios plan 4 reales). Ajustable con PEDIDOS_WEB_TOPE.
  const porNegocio=new Map(), TOPE_NEGOCIO=Number(process.env.PEDIDOS_WEB_TOPE)||300;
  const ocupado=res=>res.status(429).json({error:'Demasiados pedidos. Intenta en unos minutos.'});
  app.post('/public/menu/:slug/pedidos',async(req,res)=>{
    // La IP real la pone el edge (con API key); sin ella o con un slug inválido no se registra nada.
    const ip=String(req.get('x-cliente-ip')||'').slice(0,64), slug=req.params.slug;
    if(!ip||!/^[a-z0-9-]{1,80}$/.test(slug))return bad(res);
    const ahora=Date.now(), clave=baseIp(ip);
    let cuenta=pedidosWeb.get(clave);
    if(cuenta&&cuenta.hasta<=ahora){pedidosWeb.delete(clave);cuenta=null;}
    if(!cuenta){
      if(pedidosWeb.size>=5000){limpiar();if(pedidosWeb.size>=5000)return ocupado(res);}
      cuenta={hasta:ahora+VENTANA,intentos:0,porNegocio:new Map()};pedidosWeb.set(clave,cuenta);
    }
    if(++cuenta.intentos>120)return ocupado(res);
    const {items,mesa,cliente,nota}=req.body||{};
    if(!Array.isArray(items)||!items.length||items.length>50||!text(mesa,20)||!text(cliente,100)||!text(nota,300))return bad(res);
    const n=(await pool.query('SELECT id,plan,menu,mesas,menu_plus FROM negocios WHERE slug=$1 AND activo=true',[req.params.slug])).rows[0];
    if(!n)return res.status(404).json({error:'Menú no disponible'});
    if(n.plan!==4||n.menu_plus===false)return res.status(403).json({error:'Este negocio no recibe pedidos en línea'});
    const mesas=Array.isArray(n.mesas)?n.mesas:[];
    if(mesas.length&&(!mesa||!mesas.includes(mesa)))return bad(res); // con mesas, el pedido debe traer una mesa válida (la del QR)
    const productos=new Map();
    for(const c of n.menu?.categories||[])for(const i of c.items||[])if(!i.hidden&&i.id!=null)productos.set(String(i.id),{c,i});
    const lineas=[];
    for(const it of items){
      if(!it||typeof it.id!=='string'||!Number.isInteger(it.cantidad)||it.cantidad<1||it.cantidad>50||!text(it.nota,300)||(it.tamano!==undefined&&!Number.isInteger(it.tamano)))return bad(res);
      const hit=productos.get(it.id);if(!hit)return bad(res);
      const precios=Array.isArray(hit.i.p)?hit.i.p:[hit.i.p],j=it.tamano??0;
      if(j<0||j>=precios.length)return bad(res);
      const bruto=precios[j];
      if(typeof bruto!=='number'&&!(typeof bruto==='string'&&bruto.trim()!==''))return bad(res);
      const precio=Number(bruto);
      if(!money(precio)||precio<=0)return bad(res);
      lineas.push({nombre:hit.i.n+(hit.c.sizes?.[j]?' · '+hit.c.sizes[j]:''),precio,cantidad:it.cantidad,nota:it.nota||null});
    }
    const total=lineas.reduce((s,l)=>s+Math.round(l.precio*100)*l.cantidad,0)/100;
    if(!money(total)||total<=0)return bad(res);
    // Solo se cobra el cupo cuando el negocio existe, es plan 4 y el pedido es válido.
    const previos=cuenta.porNegocio.get(slug)||0;
    if(!previos&&cuenta.porNegocio.size>=20)return ocupado(res);
    if(previos>=30||(cuenta.validos||0)>=60)return ocupado(res);
    let global=porNegocio.get(n.id);
    if(!global||global.hasta<=ahora){global={n:0,hasta:ahora+VENTANA};porNegocio.set(n.id,global);}
    if(global.n>=TOPE_NEGOCIO)return ocupado(res);
    // El cupo se reserva antes de guardar (así una ráfaga en paralelo no lo rebasa) y se devuelve si el pedido no se guarda.
    global.n++;cuenta.validos=(cuenta.validos||0)+1;cuenta.porNegocio.set(slug,previos+1);
    const devolver=()=>{global.n--;cuenta.validos--;cuenta.porNegocio.set(slug,previos);};
    const c=await pool.connect();
    try{await c.query('BEGIN');await c.query('SELECT id FROM negocios WHERE id=$1 FOR UPDATE',[n.id]);
      const r=await c.query(`INSERT INTO pedidos(negocio_id,folio,items,total,mesa,cliente,nota,origen,seguimiento) SELECT $1,COALESCE(MAX(folio),0)+1,$2::jsonb,$3,$4,$5,$6,'web',$7 FROM pedidos WHERE negocio_id=$1 RETURNING id,folio,estado,total,created_at,seguimiento`,[n.id,JSON.stringify(lineas),total,mesa||null,cliente||null,nota||null,randomBytes(16).toString('base64url')]);
      await c.query('INSERT INTO pedido_historial(pedido_id,negocio_id,estado_nuevo,usuario) VALUES($1,$2,$3,$4)',[r.rows[0].id,n.id,'nuevo','cliente web']);
      await c.query('COMMIT');res.status(201).json(r.rows[0]);
    }catch(e){devolver();await c.query('ROLLBACK');throw e;}finally{c.release();}
  });
  // Seguimiento del cliente: solo con el código aleatorio (128 bits) que recibió al pedir; devuelve folio y estado, nada más.
  app.get('/public/menu/:slug/pedidos/:token',async(req,res)=>{
    res.set('Cache-Control','no-store');
    if(!/^[a-z0-9-]{1,80}$/.test(req.params.slug)||!/^[A-Za-z0-9_-]{22}$/.test(req.params.token))return res.status(404).json({error:'No encontrado'});
    const r=(await pool.query('SELECT p.folio,p.estado FROM pedidos p JOIN negocios n ON n.id=p.negocio_id WHERE n.slug=$1 AND p.seguimiento=$2',[req.params.slug,req.params.token])).rows[0];
    if(!r)return res.status(404).json({error:'No encontrado'});
    res.json(r);
  });
  // Quién cambió el estado de un pedido y cuándo (el pedido siempre pertenece al negocio de la sesión).
  app.get('/negocio-api/pedidos/:id/historial',async(req,res)=>{
    if(!/^\d+$/.test(req.params.id))return bad(res);
    res.json((await pool.query('SELECT estado_anterior,estado_nuevo,usuario,created_at FROM pedido_historial WHERE pedido_id=$1 AND negocio_id=$2 ORDER BY created_at,id',[req.params.id,req.negocio.id])).rows);
  });
  app.patch('/negocio-api/pedidos/:id',async(req,res)=>{
    const {estado,pagado,metodo}=req.body||{};
    if(!/^\d+$/.test(req.params.id)||(estado!==undefined&&!estados.includes(estado))||(pagado!==undefined&&typeof pagado!=='boolean')||!text(metodo)||[estado,pagado,metodo].every(v=>v===undefined))return bad(res);
    const c=await pool.connect();
    try {await c.query('BEGIN');
      const old=(await c.query('SELECT * FROM pedidos WHERE id=$1 AND negocio_id=$2 FOR UPDATE',[req.params.id,req.negocio.id])).rows[0];
      if(!old){await c.query('ROLLBACK');return res.status(404).json({error:'No encontrado'});}
      const p=(await c.query('UPDATE pedidos SET estado=COALESCE($3,estado),pagado=COALESCE($4,pagado),metodo=COALESCE($5,metodo),updated_at=now() WHERE id=$1 AND negocio_id=$2 RETURNING *',[old.id,req.negocio.id,estado,pagado,metodo])).rows[0];
      // Un pedido es venta del día en cuanto se entrega o se cobra (lo primero): una sola entrada ligada al pedido.
      if(!vendido(old)&&vendido(p)&&Number(p.total)>0)await c.query(`INSERT INTO movimientos(negocio_id,tipo,concepto,monto,metodo,pedido_id,fecha) VALUES($1,'entrada',$2,$3,$4,$5,${tz}) ON CONFLICT (pedido_id) WHERE pedido_id IS NOT NULL DO NOTHING`,[req.negocio.id,`Pedido #${p.folio}`,p.total,p.pagado?p.metodo:null,p.id]);
      if(vendido(old)&&!vendido(p))await c.query('DELETE FROM movimientos WHERE pedido_id=$1 AND negocio_id=$2',[p.id,req.negocio.id]);
      if(vendido(old)&&vendido(p)&&(metodo!==undefined||old.pagado!==p.pagado))await c.query('UPDATE movimientos SET metodo=$3 WHERE pedido_id=$1 AND negocio_id=$2',[p.id,req.negocio.id,p.pagado?p.metodo:null]);
      if(p.estado!==old.estado)await c.query('INSERT INTO pedido_historial(pedido_id,negocio_id,estado_anterior,estado_nuevo,usuario) VALUES($1,$2,$3,$4,$5)',[p.id,req.negocio.id,old.estado,p.estado,req.negocio.usuario||'negocio']);
      await c.query('COMMIT');res.json(p);
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  });
  app.get('/negocio-api/movimientos',async(req,res)=>{
    const {desde,hasta,tipo}=req.query;if(tipo&&!['entrada','gasto'].includes(tipo))return bad(res);
    // Las entradas de pedidos traen sus productos, mesa y cliente para mostrar qué se vendió.
    res.json((await pool.query("SELECT m.id,m.negocio_id,m.tipo,m.concepto,m.monto,m.metodo,m.categoria,m.pedido_id,m.created_at,to_char(m.fecha,'YYYY-MM-DD') AS fecha,p.items,p.mesa,p.cliente,p.origen,p.pagado FROM movimientos m LEFT JOIN pedidos p ON p.id=m.pedido_id AND p.negocio_id=m.negocio_id WHERE m.negocio_id=$1 AND ($2::date IS NULL OR m.fecha >= $2) AND ($3::date IS NULL OR m.fecha <= $3) AND ($4::text IS NULL OR m.tipo=$4) ORDER BY m.fecha DESC,m.id DESC",[req.negocio.id,desde||null,hasta||null,tipo||null])).rows);
  });
  app.post('/negocio-api/movimientos',async(req,res)=>{
    const {tipo,concepto,monto,metodo,categoria,fecha}=req.body||{};
    if(!['entrada','gasto'].includes(tipo)||typeof concepto!=='string'||!concepto.trim()||concepto.length>500||!money(monto)||monto<=0||!text(metodo)||!text(categoria)||(fecha!==undefined&&!date(fecha)))return bad(res);
    res.status(201).json((await pool.query(`INSERT INTO movimientos(negocio_id,tipo,concepto,monto,metodo,categoria,fecha) VALUES($1,$2,$3,$4,$5,$6,COALESCE($7::date,${tz})) RETURNING *`,[req.negocio.id,tipo,concepto.trim(),monto,metodo,categoria,fecha])).rows[0]);
  });
  app.delete('/negocio-api/movimientos/:id',async(req,res)=>{
    if(!/^\d+$/.test(req.params.id))return bad(res);
    const r=await pool.query('DELETE FROM movimientos WHERE id=$1 AND negocio_id=$2 AND pedido_id IS NULL RETURNING id',[req.params.id,req.negocio.id]);
    res.status(r.rowCount?200:404).json(r.rowCount?{ok:true}:{error:'Solo puedes eliminar movimientos manuales propios'});
  });
  // Productos más vendidos: suma los productos de los pedidos vendidos (entregados o cobrados) en el periodo.
  app.get('/negocio-api/productos',async(req,res)=>{
    const {desde,hasta}=req.query;
    const fin=hasta||null,ini=desde||null;
    const cant="CASE WHEN (i->>'cantidad') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (i->>'cantidad')::numeric ELSE 0 END";
    const prec="CASE WHEN (i->>'precio') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (i->>'precio')::numeric ELSE 0 END";
    const de=cond=>`FROM movimientos m JOIN pedidos p ON p.id=m.pedido_id AND p.negocio_id=m.negocio_id CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.items)='array' THEN p.items ELSE '[]'::jsonb END) i WHERE m.negocio_id=$1 AND ${cond}`;
    const base=de(`m.fecha BETWEEN COALESCE($2::date,date_trunc('month',${tz})::date) AND COALESCE($3::date,${tz})`);
    const productos=(await pool.query(`SELECT COALESCE(NULLIF(trim(i->>'nombre'),''),'Sin nombre') AS nombre,sum(${cant})::float AS cantidad,sum(${cant}*${prec})::float AS total,count(DISTINCT p.id)::int AS pedidos ${base} GROUP BY 1 ORDER BY 2 DESC,3 DESC LIMIT 60`,[req.negocio.id,ini,fin])).rows;
    const serie=(await pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS fecha,COALESCE((SELECT sum(${cant}) ${de('m.fecha=d::date')}),0)::float AS unidades
      FROM generate_series(GREATEST(COALESCE($2::date,date_trunc('month',${tz})::date),COALESCE($3::date,${tz})-61),COALESCE($3::date,${tz}),interval '1 day') d ORDER BY d`,[req.negocio.id,ini,fin])).rows;
    const pedidos=Number((await pool.query(`SELECT count(DISTINCT p.id) AS n ${base}`,[req.negocio.id,ini,fin])).rows[0]?.n||0);
    res.json({productos,serie,pedidos,unidades:productos.reduce((a,x)=>a+x.cantidad,0),total:productos.reduce((a,x)=>a+x.total,0)});
  });
  app.get('/negocio-api/resumen',async(req,res)=>{
    // Ventas = pedidos entregados o cobrados (su entrada ligada); los cancelados ya cobrados se conservan.
    const r=await pool.query(`WITH bounds AS (SELECT ${tz} AS hoy), m AS (SELECT * FROM movimientos WHERE negocio_id=$1), p AS (SELECT * FROM pedidos WHERE negocio_id=$1)
    SELECT
    COALESCE((SELECT sum(monto) FROM m WHERE pedido_id IS NOT NULL AND fecha=hoy),0) AS "ventasHoy",
    COALESCE((SELECT sum(monto) FROM m WHERE pedido_id IS NOT NULL AND fecha BETWEEN date_trunc('week',hoy)::date AND hoy),0) AS "ventasSemana",
    COALESCE((SELECT sum(monto) FROM m WHERE pedido_id IS NOT NULL AND fecha BETWEEN date_trunc('month',hoy)::date AND hoy),0) AS "ventasMes",
    (SELECT count(*) FROM p WHERE estado IN ('nuevo','preparando','listo')) AS "pedidosActivos",
    COALESCE((SELECT avg(monto) FROM m WHERE pedido_id IS NOT NULL AND fecha BETWEEN COALESCE($2::date,date_trunc('month',hoy)::date) AND COALESCE($3::date,hoy)),0) AS "ticketPromedio",
    COALESCE((SELECT sum(monto) FROM m WHERE tipo='entrada' AND fecha BETWEEN date_trunc('month',hoy)::date AND hoy),0) AS "entradasMes",
    COALESCE((SELECT sum(monto) FROM m WHERE tipo='gasto' AND fecha BETWEEN date_trunc('month',hoy)::date AND hoy),0) AS "gastosMes" FROM bounds`,[req.negocio.id,req.query.desde||null,req.query.hasta||null]);
    const result=Object.fromEntries(Object.entries(r.rows[0]).map(([k,v])=>[k,Number(v)]));result.balanceMes=result.entradasMes-result.gastosMes;
    result.serie=(await pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS fecha,COALESCE(sum(m.monto) FILTER(WHERE tipo='entrada'),0)::float AS entradas,COALESCE(sum(m.monto) FILTER(WHERE tipo='gasto'),0)::float AS gastos FROM generate_series(COALESCE($3::date,${tz})-13,COALESCE($3::date,${tz}),interval '1 day') d LEFT JOIN movimientos m ON m.fecha=d::date AND m.negocio_id=$1 AND ($2::date IS NULL OR m.fecha >= $2) GROUP BY d ORDER BY d`,[req.negocio.id,req.query.desde||null,req.query.hasta||null])).rows;
    res.json(result);
  });
}
