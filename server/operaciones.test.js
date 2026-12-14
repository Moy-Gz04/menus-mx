import test from 'node:test';
import assert from 'node:assert/strict';
import { operations, initOperations } from './operaciones.js';

// Exercise handlers without credentials or a running database.
function harness(query = async () => ({rows:[],rowCount:0})) {
  const routes=new Map(), calls=[];
  const client={query:async(sql,args)=>{calls.push([sql,args]);return query(sql,args);},release(){calls.push(['RELEASE']);}};
  const pool={...client,connect:async()=>client};
  const app=Object.fromEntries(['get','post','put','patch','delete','use'].map(method=>[method,(path,handler)=>routes.set(method+' '+(Array.isArray(path)?'guard':path),handler)]));
  operations(app,pool);
  async function run(route,body={},extra={}){
    const req={body,params:{id:'1',empresaId:'tenant-a'},query:{},negocio:{id:'tenant-a',plan:3},...extra};
    const res={statusCode:200,status(n){this.statusCode=n;return this;},set(){return this;},json(value){this.body=value;return this;}};
    await routes.get(route)(req,res,()=>{res.next=true;});return res;
  }
  return {run,calls,pool};
}
test('plans 1/2 are forbidden; invalid and reversed dates rejected',async()=>{
  const h=harness();
  for(const plan of [1,2])assert.equal((await h.run('use guard',{}, {negocio:{plan}})).statusCode,403);
  for(const query of [{fecha:'2026-02-30'},{desde:'2026-12-01',hasta:'2026-01-01'}])assert.equal((await h.run('use guard',{}, {query})).statusCode,400);
  assert.equal((await h.run('use guard')).next,true);
});
test('order rejects invalid numbers and recomputes totals under a tenant lock',async()=>{
  const h=harness(async(sql,args)=>sql.startsWith('INSERT INTO pedidos')?{rows:[{total:args[2]}]}:{rows:[]});
  for(const precio of [-1,NaN,Infinity,'12',1.001])assert.equal((await h.run('post /negocio-api/pedidos',{items:[{nombre:'Café',precio,cantidad:1}]})).statusCode,400);
  const r=await h.run('post /negocio-api/pedidos',{total:1,items:[{nombre:'Café',precio:10.1,cantidad:3}]});
  assert.equal(r.body.total,30.3);
  assert.ok(h.calls[1][0].includes('FOR UPDATE'));assert.equal(h.calls[1][1][0],'tenant-a');
  assert.equal(h.calls.at(-2)[0],'COMMIT');
});
test('payment transitions insert once, reverse, and preserve cancelled collections',async()=>{
  for(const [paid,body,insert,remove] of [[false,{pagado:true},true,false],[true,{pagado:true},false,false],[true,{pagado:false},false,true],[true,{estado:'cancelado'},false,false]]){
    const old={id:'1',folio:7,total:'50.00',pagado:paid,estado:'nuevo',metodo:'Efectivo'};
    const h=harness(async(sql,args)=>{
      if(sql.startsWith('SELECT * FROM pedidos')){assert.equal(args[1],'tenant-a');return {rows:[old]};}
      if(sql.startsWith('UPDATE pedidos'))return {rows:[{...old,...body}]};return {rows:[]};
    });
    await h.run('patch /negocio-api/pedidos/:id',body);
    assert.equal(h.calls.some(([s])=>s.startsWith('INSERT INTO movimientos')),insert);
    assert.equal(h.calls.some(([s])=>s.startsWith('DELETE FROM movimientos')),remove);
    assert.ok(h.calls[1][0].includes('FOR UPDATE'));
  }
});
test('delivered orders become sales of the day; cancelling an unpaid delivery removes it',async()=>{
  for(const [estado,pagado,body,insert,remove] of [['listo',false,{estado:'entregado'},true,false],['entregado',false,{pagado:true,metodo:'Tarjeta'},false,false],['entregado',false,{estado:'cancelado'},false,true],['nuevo',false,{estado:'preparando'},false,false]]){
    const old={id:'1',folio:3,total:'45.00',pagado,estado,metodo:null};
    const h=harness(async sql=>sql.startsWith('SELECT * FROM pedidos')?{rows:[old]}:sql.startsWith('UPDATE pedidos')?{rows:[{...old,...body}]}:{rows:[]});
    await h.run('patch /negocio-api/pedidos/:id',body);
    assert.equal(h.calls.some(([s])=>s.startsWith('INSERT INTO movimientos')),insert);
    assert.equal(h.calls.some(([s])=>s.startsWith('DELETE FROM movimientos')),remove);
    if(body.pagado)assert.ok(h.calls.some(([s,a])=>s.startsWith('UPDATE movimientos')&&a[2]==='Tarjeta'));
  }
});
test('failed payment rolls back; missing tenant order returns 404',async()=>{
  const missing=harness();assert.equal((await missing.run('patch /negocio-api/pedidos/:id',{pagado:true})).statusCode,404);
  assert.ok(missing.calls.some(([s])=>s==='ROLLBACK'));
  const h=harness(async sql=>{if(sql.startsWith('SELECT'))return {rows:[{id:'1',pagado:false}]};if(sql.startsWith('UPDATE'))return {rows:[{id:'1',pagado:true,total:'10.00'}]};if(sql.startsWith('INSERT'))throw new Error('database failure');return {rows:[]};});
  await assert.rejects(h.run('patch /negocio-api/pedidos/:id',{pagado:true}));
  assert.equal(h.calls.at(-2)[0],'ROLLBACK');assert.equal(h.calls.at(-1)[0],'RELEASE');
});
test('manual deletion is tenant scoped and cannot delete linked collections',async()=>{
  const h=harness();await h.run('delete /negocio-api/movimientos/:id');
  assert.ok(h.calls[0][0].includes('pedido_id IS NULL'));assert.deepEqual(h.calls[0][1],['1','tenant-a']);
});
test('requests reject unsafe images and menu writes preserve opaque fields',async()=>{
  const h=harness(async()=>({rowCount:1,rows:[{id:'tenant-a'}]}));
  for(const imagen of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,'+'A'.repeat(2097152)])assert.equal((await h.run('post /negocio-api/solicitudes',{mensaje:'Cambio',imagen})).statusCode,400);
  const menu={categories:[],custom:{keep:true},brand:{arbitrary:'yes'}};
  await h.run('put /api/negocios/:empresaId/menu',{menu});assert.deepEqual(JSON.parse(h.calls.at(-1)[1][1]),menu);
});
test('web orders: plan 4 only, priced on the server, hidden items refused, rate limited',async()=>{
  const menu={categories:[{name:'Café',sizes:['Chico','Grande'],items:[{id:'latte',n:'Latte',p:[40,55]},{id:'oculto',n:'Oculto',p:[10],hidden:true}]}]};
  const mk=plan=>harness(async(sql,args)=>{
    if(sql.startsWith('SELECT id,plan,menu'))return {rows:plan===undefined?[]:[{id:'tenant-a',plan,menu}]};
    if(sql.startsWith('INSERT INTO pedidos'))return {rows:[{total:args[2]}]};
    return {rows:[]};
  });
  const pedido=(h,body,ip='1.1.1.1')=>h.run('post /public/menu/:slug/pedidos',body,{params:{slug:'cafe'},get:k=>k==='x-cliente-ip'?ip:undefined});
  const cuerpo={items:[{id:'latte',tamano:1,cantidad:2}]};
  assert.equal((await pedido(mk(3),cuerpo)).statusCode,403);
  assert.equal((await pedido(mk(undefined),cuerpo)).statusCode,404);
  assert.equal((await pedido(mk(4),{items:[{id:'oculto',cantidad:1}]})).statusCode,400);
  assert.equal((await pedido(mk(4),{items:[{id:'latte',tamano:9,cantidad:1}]})).statusCode,400);
  const ok=await pedido(mk(4),{items:[{id:'latte',cantidad:1,precio:1}]},'3.3.3.3');
  assert.equal(ok.statusCode,201);assert.equal(ok.body.total,40);
  const conMesas=harness(async(sql)=>sql.startsWith('SELECT id,plan,menu')?{rows:[{id:'tenant-a',plan:4,menu,mesas:['1','2']}]}:{rows:[]});
  assert.equal((await conMesas.run('post /public/menu/:slug/pedidos',{mesa:'9',items:[{id:'latte',cantidad:1}]},{params:{slug:'cafe'},get:k=>k==='x-cliente-ip'?'4.4.4.4':undefined})).statusCode,400);
  // Sin IP del edge, slug inválido o precio 0 en el menú: se rechaza sin registrar nada.
  assert.equal((await mk(4).run('post /public/menu/:slug/pedidos',cuerpo,{params:{slug:'cafe'},get:()=>undefined})).statusCode,400);
  assert.equal((await pedido(mk(4),cuerpo,'5.5.5.5').then(()=>mk(4).run('post /public/menu/:slug/pedidos',cuerpo,{params:{slug:'../X'},get:()=>'5.5.5.5'}))).statusCode,400);
  const gratis=harness(async(sql)=>sql.startsWith('SELECT id,plan,menu')?{rows:[{id:'tenant-a',plan:4,menu:{categories:[{id:'c',items:[{id:'agua',n:'Agua',p:[0]},{id:'vacio',n:'Vacío',p:['']}]}]}}]}:{rows:[]});
  for(const id of ['agua','vacio'])assert.equal((await gratis.run('post /public/menu/:slug/pedidos',{items:[{id,cantidad:1}]},{params:{slug:'cafe'},get:()=>'6.6.6.6'})).statusCode,400);
  // Los inválidos no gastan el cupo del negocio; 30 válidos por negocio y luego 429.
  const h=mk(4);
  for(let i=0;i<5;i++)assert.equal((await pedido(h,{items:[{id:'oculto',cantidad:1}]},'2.2.2.2')).statusCode,400);
  for(let i=0;i<30;i++)assert.equal((await pedido(h,cuerpo,'2.2.2.2')).statusCode,201);
  assert.equal((await pedido(h,cuerpo,'2.2.2.2')).statusCode,429);
  // IPv6 del mismo /64 comparte contador, aunque venga comprimida de distintas formas.
  const h6=mk(4);for(let i=0;i<30;i++)await pedido(h6,cuerpo,i%2?'2001:db8::'+(i+1).toString(16):'2001:0db8:0000:0000:'+(i+1).toString(16)+'::1');
  assert.equal((await pedido(h6,cuerpo,'2001:db8:0:0:ffff::9')).statusCode,429);
  // IPv4 mapeada cuenta como la misma IPv4.
  const h4=mk(4);for(let i=0;i<30;i++)await pedido(h4,cuerpo,i%2?'7.7.7.7':'::ffff:7.7.7.7');
  assert.equal((await pedido(h4,cuerpo,'7.7.7.7')).statusCode,429);
  // Tope global por negocio: 300 pedidos web por ventana, aunque vengan de muchas IPs.
  const hg=mk(4);for(let i=0;i<300;i++)assert.equal((await pedido(hg,cuerpo,'10.0.'+Math.floor(i/30)+'.'+(i%30))).statusCode,201);
  assert.equal((await pedido(hg,cuerpo,'10.9.9.9')).statusCode,429);
  // Si el guardado falla, el cupo se devuelve: 31 fallos seguidos no bloquean a la IP (límite 30 por negocio).
  const hf=harness(async(sql)=>{
    if(sql.startsWith('SELECT id,plan,menu'))return {rows:[{id:'tenant-a',plan:4,menu,mesas:[]}]};
    if(sql.startsWith('INSERT INTO pedidos'))throw new Error('falla de base de datos');
    return {rows:[]};
  });
  for(let i=0;i<31;i++)await assert.rejects(pedido(hf,cuerpo,'8.8.8.8'),/falla de base de datos/);
});
test('order tracking: needs the 22-char token and the matching business, returns only folio and estado',async()=>{
  const h=harness(async(sql,args)=>{
    assert.ok(sql.includes('n.slug=$1 AND p.seguimiento=$2'));
    return {rows:args[1]==='A'.repeat(22)&&args[0]==='cafe'?[{folio:7,estado:'preparando'}]:[]};
  });
  const ver=(slug,token)=>h.run('get /public/menu/:slug/pedidos/:token',{},{params:{slug,token}});
  assert.deepEqual((await ver('cafe','A'.repeat(22))).body,{folio:7,estado:'preparando'});
  for(const [slug,token] of [['cafe','1'],['cafe','A'.repeat(21)],['../x','A'.repeat(22)],['otro','A'.repeat(22)]])assert.equal((await ver(slug,token)).statusCode,404);
});
test('state changes are logged with who made them; payment changes are not state changes',async()=>{
  const old={id:'1',folio:7,total:'50.00',pagado:false,estado:'nuevo',metodo:null};
  const mk=body=>harness(async(sql)=>sql.startsWith('SELECT * FROM pedidos')?{rows:[old]}:sql.startsWith('UPDATE pedidos')?{rows:[{...old,...body}]}:{rows:[]});
  const cambio=async body=>{const h=mk(body);await h.run('patch /negocio-api/pedidos/:id',body,{negocio:{id:'tenant-a',plan:3,usuario:'cocina-1'}});return h.calls.filter(c=>String(c[0]).startsWith('INSERT INTO pedido_historial'));};
  const log=await cambio({estado:'preparando'});
  assert.equal(log.length,1);assert.deepEqual(log[0][1],['1','tenant-a','nuevo','preparando','cocina-1']);
  assert.equal((await cambio({pagado:true,metodo:'Efectivo'})).length,0);
  const h=harness(async(sql)=>({rows:[{id:'1'}]}));
  await h.run('get /negocio-api/pedidos/:id/historial');
  assert.ok(h.calls[0][0].includes('negocio_id=$2')&&h.calls[0][1][1]==='tenant-a');
});
test('boot creates tenant indexes and a unique collection per order',async()=>{
  const h=harness();await initOperations(h.pool);const sql=h.calls[0][0];
  for(const name of ['pedidos','movimientos','solicitudes'])assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS '+name));
  assert.ok(sql.includes('UNIQUE(negocio_id,folio)'));assert.ok(sql.includes('movimientos_pedido_unico'));
});
