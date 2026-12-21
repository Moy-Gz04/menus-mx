const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let me, menu;
const plans = ['','Menú Web','Menú Web + QR','Administración','Pedidos'];
async function api(path, method = 'GET', body) {
  const response = await fetch('/negocio-api/' + path, { method, headers: body ? {'Content-Type':'application/json'} : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || 'No se pudo completar la solicitud'); error.status = response.status; throw error; }
  return data;
}
let toastTimer;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6000); }

$('login-form').onsubmit = async event => {
  event.preventDefault(); const button = event.submitter; button.disabled = true; $('login-error').textContent = '';
  try { const r = await api('login','POST',Object.fromEntries(new FormData(event.target))); if (r.destino) { location.href = r.destino; return; } event.target.reset(); await load(); }
  catch (error) { $('login-error').textContent = error.message; } finally { button.disabled = false; }
};
$('eye').onclick = () => { const show = $('contrasena').type === 'password'; $('contrasena').type = show ? 'text' : 'password'; $('eye').setAttribute('aria-pressed',String(show)); $('eye').setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña'); };
const theme = $('theme');
function setTheme(value) { document.documentElement.dataset.theme = value; theme.dataset.on = value; try { const k = $('orders-frame')?.contentDocument; if (k) k.documentElement.dataset.theme = value; } catch {} theme.querySelectorAll('[data-thm]').forEach(b => b.setAttribute('aria-checked',String(b.dataset.thm === value))); try { localStorage.setItem('menus_admin_theme_v2',value); } catch {} }
theme.onclick = event => { const b = event.target.closest('[data-thm]'), r = theme.getBoundingClientRect(); const n = b ? b.dataset.thm : (event.clientX - r.left < r.width / 2 ? 'light' : 'dark'); if (n !== document.documentElement.dataset.theme) setTheme(n); };
// Cerrar sesión pide confirmación
document.addEventListener('click', e => { const a = e.target.closest('a[href="/negocio-api/logout"]'); if (!a) return; e.preventDefault(); Aviso.confirmar('Tendrás que volver a entrar con tu usuario y contraseña.', { titulo: '¿Cerrar sesión?', aceptar: 'Cerrar sesión', peligro: true }).then(ok => { if (ok) location.href = '/negocio-api/logout'; }); });
let savedTheme = 'dark'; try { savedTheme = localStorage.getItem('menus_admin_theme_v2') || 'dark'; } catch {} setTheme(savedTheme);
load().catch(error => { if (window.Paleta) Paleta.aplicar(null); if (error.status !== 401) $('login-error').textContent = error.message; });

const mx = value => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value);
const niceDate = value => new Date(value.length===10?value+'T12:00:00-06:00':value).toLocaleString('es-MX',{timeZone:'America/Mexico_City'});
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const states = ['nuevo','preparando','listo','entregado','cancelado'];
const PLAN_INC={
  1:[['Menú web de por vida',1],['Diseño con tu marca y colores',1],['Códigos QR para mesas',0],['Sistema de administración',0],['Pedidos automáticos',0]],
  2:[['Todo lo del plan Menú Web',1],['Códigos QR para 3 mesas',1],['$50 por cada mesa extra',1],['Sistema de administración',0],['Pedidos automáticos',0]],
  3:[['Todo lo del plan Menú Web + QR',1],['Sistema de administración',1],['Mantenimiento y servicio de cambio de menú',1],['Pedidos automáticos',0]],
  4:[['Todo lo del plan Administración',1],['Pedidos automáticos desde el menú web',1],['Mantenimiento y servicio de cambio de menú',1]]};
const labels = {nuevo:'Nuevo',preparando:'Preparando',listo:'Listo',entregado:'Entregado',cancelado:'Cancelado',pendiente:'Pendiente',en_proceso:'En proceso',hecha:'Hecha',rechazada:'Rechazada'};
let activeTab, orders=[], basket=[], orderBusy=false, orderRevision=0, movementRevision=0;
const methods = selected => ['Efectivo','Transferencia','Tarjeta'].map(v=>`<option ${v===selected?'selected':''}>${v}</option>`).join('');
async function load() {
  me=await api('me');menu=await api('menu');
  if(window.Paleta)Paleta.aplicar(me.paleta);
  $('business-name').textContent=me.nombre;$('plan').textContent=plans[me.plan];
  renderAvisoMenu();
  const conQR=me.plan>=2;
  document.querySelectorAll('[data-tab]').forEach(b=>{const t=b.dataset.tab;b.hidden=t==='mesas'?!conQR:!me.puedeOperar&&!['account','services'].includes(t)});
  $('login').hidden=true;$('panel').hidden=false;
  $('movement-month').value=today().slice(0,7);$('movement-form').elements.fecha.value=today();pintarDia();pintarMes();
  renderCompany();renderServices();if(conQR)renderMesasQR();await selectTab(me.puedeOperar?'summary':'account');
}
async function selectTab(tab) {
  if (tab === 'orders') { const f = $('orders-frame'); if (f && !f.getAttribute('src')) f.src = f.dataset.src; }
  activeTab=tab;
  document.body.dataset.pestana=tab;document.querySelectorAll('[data-tab]').forEach(b=>{$(b.dataset.tab).hidden=b.dataset.tab!==tab;if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  try{if(tab==='summary')await summary();if(tab==='orders')await loadOrders();if(tab==='movements')await movements();if(tab==='top')await topProductos();if(tab==='sellos')await sellosCargar();}catch(e){toast(e.message);}
}
$('open-orders').onclick=()=>{const w=window.open('pedidos.html','pedidos-ventana','popup=yes,width=1360,height=880');if(w)w.focus();else location.href='pedidos.html';};
document.addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)selectTab(b.dataset.tab);});
const mxc=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:Number(v)%1?2:0}).format(v);
const fechaLarga=f=>new Date(f+'T12:00:00').toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'});
async function summary(){
  const d=await api('resumen');
  {const t=fechaLarga(today());$('hoy-label').textContent=t.charAt(0).toUpperCase()+t.slice(1)}
  const kpi=(l,v,extra='')=>`<div class="kpi2${extra}"><span>${l}</span><strong>${v}</strong></div>`;
  $('kpis').innerHTML=kpi('Ventas hoy',mxc(d.ventasHoy),' kpi2-main')+kpi('Esta semana',mxc(d.ventasSemana))+kpi('Este mes',mxc(d.ventasMes))+kpi('Pedidos activos',d.pedidosActivos,d.pedidosActivos?' kpi2-vivo':'');
  const bal=d.balanceMes;
  $('mes').innerHTML=`<h3>Este mes</h3><div class="bal ${bal<0?'neg':''}"><span>Balance</span><strong>${mxc(bal)}</strong></div><dl class="mes-l"><div><dt>Entradas</dt><dd class="in">${mxc(d.entradasMes)}</dd></div><div><dt>Gastos</dt><dd class="out">${mxc(d.gastosMes)}</dd></div><div><dt>Ticket promedio</dt><dd>${mxc(d.ticketPromedio)}</dd></div></dl>`;
  const max=Math.max(...d.serie.flatMap(x=>[x.entradas,x.gastos]));
  const dias=['D','L','M','M','J','V','S'];
  $('chart').innerHTML=(max?'':'<p class="chart-vacio">Sin movimientos en estos días</p>')+'<div class="barras">'+d.serie.map(x=>{const f=new Date(x.fecha+'T12:00:00'),hoy=x.fecha===today();
    return `<div class="dia2${hoy?' hoy':''}" title="${esc(fechaLarga(x.fecha))} · Entradas ${mxc(x.entradas)} · Gastos ${mxc(x.gastos)}"><div class="par"><i class="b-in" style="height:${max?x.entradas/max*100:0}%"></i><i class="b-out" style="height:${max?x.gastos/max*100:0}%"></i></div><small>${dias[f.getDay()]}<b>${f.getDate()}</b></small></div>`}).join('')+'</div>';
}
async function loadOrders(){
  if(orderBusy)return;
  const revision=++orderRevision,rows=await api('pedidos?limit=200');
  if(revision!==orderRevision||orderBusy)return;
  orders=rows;renderOrders();
}
function renderOrders(){
  $('board').innerHTML=states.map(state=>`<section class="order-column"><h3>${labels[state]} <span class="chip">${orders.filter(p=>p.estado===state).length}</span></h3>${orders.filter(p=>p.estado===state).map(p=>`<article class="card order" data-order="${p.id}"><h3>#${p.folio} · ${mx(p.total)}</h3><time>${esc(niceDate(p.created_at))}</time><p>${esc([p.mesa&&'Mesa '+p.mesa,p.cliente].filter(Boolean).join(' · '))}</p><ul>${p.items.map(i=>`<li>${i.cantidad} × ${esc(i.nombre)}${i.nota?` <small>${esc(i.nota)}</small>`:''}</li>`).join('')}</ul>${p.nota?`<p>${esc(p.nota)}</p>`:''}<div class="order-actions">${states.indexOf(state)<3?`<button data-state="${states[states.indexOf(state)+1]}">${labels[states[states.indexOf(state)+1]]}</button>`:''}${!['cancelado','entregado'].includes(state)?'<button data-state="cancelado">Cancelar</button>':''}</div><label>Método<select data-method>${methods(p.metodo)}</select></label><label class="toggle"><input type="checkbox" data-paid ${p.pagado?'checked':''}>Cobrado</label></article>`).join('')||'<p>Sin pedidos</p>'}</section>`).join('');
}
async function updateOrder(card,body){
  if(orderBusy){renderOrders();return;}orderBusy=true;orderRevision++;card.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
  try{await api('pedidos/'+card.dataset.order,'PATCH',body);toast('Pedido actualizado');}catch(e){toast(e.message);}finally{orderBusy=false;await loadOrders().catch(e=>toast(e.message));}
}
$('board').onclick=async e=>{const b=e.target.closest('[data-state]');if(!b)return;if(b.dataset.state==='cancelado'&&!await Aviso.confirmar('Si ya estaba cobrado, el cobro se conserva.',{titulo:'¿Cancelar este pedido?',aceptar:'Cancelar pedido',cancelar:'Volver',peligro:true}))return;updateOrder(b.closest('[data-order]'),{estado:b.dataset.state});};
$('board').onchange=e=>{const card=e.target.closest('[data-order]');if(!card)return;const body={metodo:card.querySelector('[data-method]').value};if(e.target.matches('[data-paid]'))body.pagado=e.target.checked;updateOrder(card,body);};
setInterval(()=>{if(activeTab==='orders'&&!document.hidden)loadOrders().catch(e=>toast(e.message));},20000);
$('new-order').onclick=()=>{
  basket=[];$('order-form').reset();
  $('picker').innerHTML=(menu.categories||[]).map(c=>`<fieldset><legend>${esc(c.name)}</legend>${(c.items||[]).filter(i=>!i.hidden).map(i=>(Array.isArray(i.p)?i.p:[i.p]).map((p,j)=>{
    if(p==null||!Number.isFinite(Number(p))||Number(p)<0)return '';
    const index=basket.length,nombre=i.n+(c.sizes?.[j]?' · '+c.sizes[j]:'');basket.push({nombre,precio:Number(p),cantidad:0,nota:''});
    return `<div class="pick-line" data-pick="${index}"><span>${esc(nombre)} · ${mx(p)}</span><button type="button" data-qty="-1" aria-label="Quitar ${esc(nombre)}">−</button><output>0</output><button type="button" data-qty="1" aria-label="Agregar ${esc(nombre)}">+</button><input aria-label="Nota de ${esc(nombre)}" data-item-note maxlength="2000" placeholder="Nota del producto"></div>`;
  }).join('')).join('')}</fieldset>`).join('');updateTotal();$('order-dialog').showModal();
};
function updateTotal(){$('order-total').textContent='Total: '+mx(basket.reduce((s,i)=>s+Math.round(i.precio*100)*i.cantidad,0)/100);}
$('picker').onclick=e=>{const b=e.target.closest('[data-qty]');if(!b)return;const line=b.closest('[data-pick]'),i=basket[+line.dataset.pick];i.cantidad=Math.min(10000,Math.max(0,i.cantidad+Number(b.dataset.qty)));line.querySelector('output').value=i.cantidad;updateTotal();};
$('picker').oninput=e=>{if(e.target.matches('[data-item-note]'))basket[+e.target.closest('[data-pick]').dataset.pick].nota=e.target.value;};
$('close-order').onclick=()=>$('order-dialog').close();
async function submit(event,action){event.preventDefault();const b=event.submitter;b.disabled=true;try{await action();}catch(e){toast(e.message);}finally{b.disabled=false;}}
$('order-form').onsubmit=e=>submit(e,async()=>{const items=basket.filter(i=>i.cantidad);if(!items.length)throw new Error('Agrega al menos un producto');await api('pedidos','POST',{...Object.fromEntries(new FormData(e.target)),items});$('order-dialog').close();toast('Pedido creado');await loadOrders();});
let movRows=[],movPage=0;
const mesNombre=m=>{const [y,mm]=m.split('-').map(Number);const t=new Date(y,mm-1,1).toLocaleDateString('es-MX',{month:'long',year:'numeric'});return t.charAt(0).toUpperCase()+t.slice(1)};
function pintarMes(){$('mes-label').textContent=mesNombre($('movement-month').value)}
function pintarDia(){const f=$('movement-form').elements.fecha.value,h=today();const t=new Date(f+'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'short'});$('dia-label').textContent=f===h?'Hoy':t;$('movement-form').querySelector('[data-dia="1"]').disabled=f>=h}
async function movements(){
  const revision=++movementRevision,month=$('movement-month').value;if(!month)return;
  const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
  const rows=await api(`movimientos?desde=${month}-01&hasta=${month}-${last}&tipo=${$('movement-type').value}`);if(revision!==movementRevision)return;
  const sum=t=>rows.filter(r=>r.tipo===t).reduce((s,r)=>s+Number(r.monto),0),bal=sum('entrada')-sum('gasto');
  $('movement-totals').innerHTML=`<span>Entradas <b class="in">${mxc(sum('entrada'))}</b></span><span>Gastos <b class="out">${mxc(sum('gasto'))}</b></span><span>Balance <b class="${bal<0?'out':''}">${mxc(bal)}</b></span>`;
  movRows=rows;movPage=0;pintarMovs();
}
function pintarMovs(){
  const list=$('movement-list');
  if(!movRows.length){list.innerHTML='<p class="vacio">No hay movimientos en este mes.</p>';$('mov-pager').innerHTML='';return}
  const alto=list.clientHeight||420,porPag=Math.max(4,Math.floor(alto/66)),pags=Math.ceil(movRows.length/porPag);movPage=Math.min(movPage,pags-1);
  list.innerHTML=movRows.slice(movPage*porPag,(movPage+1)*porPag).map(r=>{const f=new Date(r.fecha+'T12:00:00');
    const ped=r.pedido_id!=null,items=Array.isArray(r.items)?r.items:[];
    const chips=ped?[r.mesa?`<i class="mv-chip">${/^\d+$/.test(r.mesa)?'Mesa '+esc(r.mesa):esc(r.mesa)}</i>`:'',r.metodo?`<i class="mv-chip">${esc(r.metodo)}</i>`:'<i class="mv-chip pend">Por cobrar</i>'].join(''):[r.categoria,r.metodo].filter(Boolean).map(x=>`<i class="mv-chip">${esc(x)}</i>`).join('');
    const det=ped?(items.length?items.map(i=>`${esc(i.cantidad)}× ${esc(i.nombre)}`).join(' · '):''):'';
    return `<div class="mov${ped?' mov-p':''}"><span class="mov-f"><b>${f.getDate()}</b>${f.toLocaleDateString('es-MX',{month:'short'}).replace('.','')}</span><span class="mov-c"><span class="mv-l1"><b>${esc(r.concepto)}</b>${chips}</span>${det?`<small title="${det}">${det}</small>`:''}</span><span class="mov-m ${r.tipo==='entrada'?'in':'out'}">${r.tipo==='entrada'?'+':'−'}${mxc(r.monto)}</span>${!ped?`<button class="mov-x" data-delete="${r.id}" aria-label="Eliminar movimiento" title="Eliminar"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>`:'<span class="mov-ped" title="Venta registrada desde un pedido"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg></span>'}</div>`}).join('');
  $('mov-pager').innerHTML=pags>1?`<button type="button" data-pag="-1" ${movPage?'':'disabled'} aria-label="Anterior">‹</button><span>${movPage+1} de ${pags}</span><button type="button" data-pag="1" ${movPage<pags-1?'':'disabled'} aria-label="Siguiente">›</button>`:'';
}
$('mov-pager').onclick=e=>{const b=e.target.closest('[data-pag]');if(b){movPage+=Number(b.dataset.pag);pintarMovs()}};
$('movement-form').addEventListener('click',e=>{const b=e.target.closest('[data-dia]');if(!b)return;const inp=$('movement-form').elements.fecha,d=new Date(inp.value+'T12:00:00');d.setDate(d.getDate()+Number(b.dataset.dia));const v=d.toISOString().slice(0,10);if(v<=today()){inp.value=v;pintarDia()}});
document.querySelector('.barra-filtro').addEventListener('click',e=>{
  const m=e.target.closest('[data-mes]');if(m){const inp=$('movement-month'),[y,mm]=inp.value.split('-').map(Number),d=new Date(y,mm-1+Number(m.dataset.mes),1);const v=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');if(v<=today().slice(0,7)){inp.value=v;pintarMes();movements().catch(x=>toast(x.message))}return}
  const t=e.target.closest('[data-t]');if(t){$('movement-type').value=t.dataset.t;document.querySelectorAll('#tipo-filtro [data-t]').forEach(x=>x.classList.toggle('on',x===t));movements().catch(x=>toast(x.message))}});
window.addEventListener('resize',()=>{if(activeTab==='movements')pintarMovs()});
$('movement-form').onsubmit=e=>submit(e,async()=>{const body=Object.fromEntries(new FormData(e.target));body.monto=Number(body.monto);await api('movimientos','POST',body);e.target.reset();e.target.elements.fecha.value=today();pintarDia();toast('Movimiento agregado');await movements();});
$('movement-list').onclick=async e=>{const b=e.target.closest('[data-delete]');if(!b||!await pedirEliminar('¿Eliminar movimiento?','No se puede deshacer.'))return;b.disabled=true;try{await api('movimientos/'+b.dataset.delete,'DELETE');toast('Movimiento eliminado');await movements();}catch(e){toast(e.message);b.disabled=false;}};
async function compress(file){
  const url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,1200/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/jpeg',.72);if(result.length>2097152)throw new Error('La imagen comprimida supera 2 MB');return result;}finally{URL.revokeObjectURL(url);}
}

/* ---- Mi menú: tarjeta de empresa del admin ---- */
function renderCompany(){
  const enlace=new URL(me.menuUrl,location.origin).href;
  const ini=(me.nombre||'?').trim().charAt(0).toUpperCase();
  const qr=(()=>{try{const g=qrcode(0,'M');g.addData(enlace);g.make();return g.createDataURL(4,2)}catch{return ''}})();
  $('menu-hero').innerHTML=`<article class="company-hero company-profile">
    <div class="company-cover"${me.portada?` style="background-image:url('${esc(me.portada)}')"`:''}></div>
    <div class="company-body"><div class="company-identity">
      <div class="company-avatar">${me.foto?`<img class="av lg" src="${esc(me.foto)}" alt="">`:`<div class="av ph lg">${esc(ini)}</div>`}</div>
      <div class="company-name"><div class="company-title"><h1>${esc(me.nombre)}</h1><span class="chip ok">${esc(plans[me.plan]||'')}</span></div><p>${esc(me.giro||'')}</p></div>
    </div><div class="company-bottom">
      <div class="company-detail"><span class="hero-icon"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/></svg></span><div><span class="company-label">Usuario</span><p>${esc(me.usuario||'')}</p></div></div>
      <div class="company-detail"><span class="hero-icon"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v11H3z"/><path d="M9 20v-6h6v6"/></svg></span><div><span class="company-label">Tu menú</span><p>${me.menuTipo==='plus'?'Con carrito y pedidos':'Menú en línea'}</p></div></div>
      ${qr?`<a class="miniqr2" href="${esc(enlace)}" target="_blank" rel="noopener" title="Abrir tu menú o escanéalo"><img src="${qr}" alt="QR de tu menú"><span>Abrir menú</span></a>`:''}
    </div></div></article>`;
}

/* ---- Contacto directo: los cambios de menú y las mesas extra se piden con nosotros, no desde el panel ---- */
function contactoHTML(texto,mensaje){
  if(!me.soporteWhatsapp)return esc(texto);
  const url='https://wa.me/'+me.soporteWhatsapp+'?text='+encodeURIComponent(`Hola, soy ${me.nombre} (usuario ${me.usuario}). ${mensaje}`);
  return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(texto)}</a>`;
}
function renderAvisoMenu(){
  const incluyeCambios=me.plan>=3;
  let aviso=incluyeCambios
    ?`Tu paquete incluye los cambios de tu menú: ${contactoHTML('contáctanos directo','Quiero un cambio en mi menú.')} y los hacemos por ti.`
    :`Tu paquete no incluye cambios al menú. Si necesitas uno, ${contactoHTML('contáctanos directo','Quiero un cambio en mi menú.')}.`;
  if(me.plan===4&&!me.pedidosEnLinea)aviso+=' Tus pedidos en línea se activan en cuanto dejemos listo tu menú con carrito.';
  $('readonly').innerHTML=aviso;$('readonly').hidden=false;
}

/* ---- Mesas y QR (paquete 2 en adelante): un código por mesa, mismo formato que genera el admin (?mesa=N) ---- */
const MESAS_INCLUIDAS = 3;
function mesasDelNegocio(){
  const lista=Array.isArray(me.mesas)?me.mesas.filter(Boolean).map(String):[];
  return lista.length?lista:Array.from({length:MESAS_INCLUIDAS},(_,i)=>String(i+1));
}
// En Pedidos el QR siempre va al menú con carrito: así un QR ya impreso sirve igual antes y después de activarlo.
function urlMesa(mesa){const base=new URL(me.plan===4?'/m/'+me.slug:me.menuUrl,location.origin).href;return base+(base.includes('?')?'&':'?')+'mesa='+encodeURIComponent(mesa)}
function matrizQR(texto){const g=qrcode(0,'M');g.addData(texto);g.make();return g}
// Tarjeta lista para imprimir: nombre del negocio, QR y número de mesa.
function tarjetaMesa(mesa){
  const g=matrizQR(urlMesa(mesa)),n=g.getModuleCount(),W=600,H=840,lado=360,celda=lado/n,x0=(W-celda*n)/2,y0=300;
  const c=document.createElement('canvas');c.width=W;c.height=H;const k=c.getContext('2d');
  const rr=(x,y,w,h,r)=>{k.beginPath();k.roundRect(x,y,w,h,r)};
  k.fillStyle='#fff';k.fillRect(0,0,W,H);
  k.fillStyle='#0e1218';rr(24,24,W-48,H-48,36);k.fill();
  k.textAlign='center';k.fillStyle='#9fb6c7';k.font='600 22px Figtree, system-ui, sans-serif';k.fillText((me.nombre||'').toUpperCase(),W/2,92,W-120);
  k.fillStyle=me.paleta?.acento||'#38bdf8';k.fillRect(W/2-24,114,48,3);
  k.fillStyle='#62788a';k.font='700 20px Figtree, system-ui, sans-serif';k.fillText('M E S A',W/2,172);
  k.fillStyle='#eaf4fb';k.font='800 84px Figtree, system-ui, sans-serif';k.fillText(String(mesa),W/2,258,W-120);
  k.fillStyle='#fff';rr(x0-26,y0-26,lado+52,lado+52,28);k.fill();
  k.fillStyle='#0b0f14';for(let r=0;r<n;r++)for(let col=0;col<n;col++)if(g.isDark(r,col))k.fillRect(Math.floor(x0+col*celda),Math.floor(y0+r*celda),Math.ceil(celda),Math.ceil(celda));
  k.fillStyle='#eaf4fb';k.font='700 26px Figtree, system-ui, sans-serif';k.fillText('Escanea y pide desde tu mesa',W/2,y0+lado+92);
  k.fillStyle='#62788a';k.font='500 18px Figtree, system-ui, sans-serif';k.fillText('Apunta la cámara de tu celular al código',W/2,y0+lado+124);
  return c;
}
function renderMesasQR(){
  const mesas=mesasDelNegocio();$('qr-grid').style.setProperty('--cols',Math.min(mesas.length+1,6));
  $('qr-grid').innerHTML=mesas.map(m=>{
    let img='';try{img=matrizQR(urlMesa(m)).createDataURL(6,0)}catch{}
    return `<article class="qr-mesa"><header><span>${esc(me.nombre||'')}</span><small>Mesa</small><b>${esc(m)}</b></header><div class="qm-qr"><img src="${img}" alt="QR de la mesa ${esc(m)}"></div><p>Escanea y pide desde tu mesa</p><footer><a class="button" href="${esc(urlMesa(m))}" target="_blank" rel="noopener">Probar</a><button type="button" data-qrmesa="${esc(m)}">Descargar</button></footer></article>`;
  }).join('')+`<article class="qr-mesa qr-promo"><div class="qp-ico" aria-hidden="true">+</div><b>¿Más mesas?</b><p>Cada mesa extra con su QR por solo <strong>$50</strong>.</p><button type="button" class="primary" data-mas-mesas>Solicitar mesas</button></article>`;
}
async function solicitarMesas(btn){
  const msg='Quiero agregar mesas con QR.';
  if(me.soporteWhatsapp){window.open('https://wa.me/'+me.soporteWhatsapp+'?text='+encodeURIComponent(`Hola, soy ${me.nombre} (usuario ${me.usuario}). ${msg}`),'_blank','noopener');return;}
  btn.disabled=true;try{await api('solicitudes','POST',{mensaje:msg});toast('Solicitud enviada: te contactamos pronto');}catch(e){toast(e.message);}finally{btn.disabled=false;}
}
$('qr-grid').onclick=e=>{
  const pm=e.target.closest('[data-mas-mesas]');if(pm)return solicitarMesas(pm);
  const b=e.target.closest('[data-qrmesa]');if(!b)return;
  tarjetaMesa(b.dataset.qrmesa).toBlob(blob=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`qr-mesa-${b.dataset.qrmesa}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)},'image/png');
};
$('qr-print').onclick=async()=>{
  try{await document.fonts?.ready}catch{}
  $('qr-sheet').innerHTML=mesasDelNegocio().map(m=>`<img src="${tarjetaMesa(m).toDataURL('image/png')}" alt="">`).join('');
  window.print();
};
window.addEventListener('afterprint',()=>{$('qr-sheet').innerHTML=''});

/* ---- Servicios: los cuatro paquetes (mismos textos que el admin); el del negocio se marca ---- */
const PLANS_VISTA = [
  { id: 1, name: 'Menú Web', desc: 'Tu menú en línea, de por vida y sin actualizaciones.', base: 499, monthly: 0 },
  { id: 2, name: 'Menú Web + QR', desc: 'Menú web de por vida con códigos QR para tus mesas.', base: 799, monthly: 0 },
  { id: 3, name: 'Administración', desc: 'Gestiona pedidos, entradas y gastos con nuestro sistema y soporte.', base: 1199, monthly: 249, rec: true },
  { id: 4, name: 'Pedidos', desc: 'Tus clientes piden desde el menú y tú los recibes al instante.', base: 1799, monthly: 249 }
];
function renderServices(){
  $('plans').innerHTML=PLANS_VISTA.map(p=>{
    const actual=p.id===me.plan,inc=(PLAN_INC[p.id]||[]).filter(([,ok])=>ok);
    return `<article class="plan2 ${actual?'actual':''}"><header><h3>${esc(p.name)}</h3>${actual?'<span class="sello2">Tu plan</span>':''}</header><p class="plan2-d">${esc(p.desc)}</p><div class="plan2-p"><b>${mxc(p.base)}</b><small>pago único${p.monthly?` · + ${mxc(p.monthly)} al mes`:''}</small></div><ul class="inc2">${inc.map(([t])=>`<li>${esc(t)}</li>`).join('')}</ul>${actual?'<div class="plan2-pie on">Activo</div>':`<button type="button" class="plan2-pie" data-pedir="${p.id}">Solicitar</button>`}</article>`;
  }).join('');
}
$('plans').addEventListener('click',async e=>{const b=e.target.closest('[data-pedir]');if(!b)return;const p=PLANS_VISTA.find(x=>x.id===Number(b.dataset.pedir));
  b.disabled=true;try{await api('solicitudes','POST',{mensaje:'Quiero cambiar al paquete '+p.name+'.'});b.textContent='Solicitado';toast('Enviamos tu solicitud. Te contactaremos pronto.')}catch(x){toast(x.message);b.disabled=false}});
/* Confirmación para borrar: hay que escribir ELIMINAR (mismo aviso que en todo el sistema) */
function pedirEliminar(titulo,detalle){return Aviso.confirmar(detalle,{titulo,aceptar:'Eliminar',palabra:'ELIMINAR'})}

/* ---- Más vendidos: ranking de productos y unidades por día (pedidos entregados o cobrados) ---- */
let topRango='mes',topRev=0;
const isoLocal=d=>d.toLocaleDateString('sv-SE',{timeZone:'America/Mexico_City'});
function rangoTop(r){const h=today(),d=new Date(h+'T12:00:00');if(r==='hoy')return{desde:h,hasta:h};if(r==='mes')return{desde:h.slice(0,8)+'01',hasta:h};d.setDate(d.getDate()-(Number(r)-1));return{desde:isoLocal(d),hasta:h}}
async function topProductos(){
  const rev=++topRev,{desde,hasta}=rangoTop(topRango);
  const d=await api(`productos?desde=${desde}&hasta=${hasta}`);if(rev!==topRev)return;
  let serie=d.serie;
  if(topRango==='hoy'){const x=new Date(hasta+'T12:00:00');x.setDate(x.getDate()-6);serie=(await api(`productos?desde=${isoLocal(x)}&hasta=${hasta}`)).serie;if(rev!==topRev)return}
  $('top-chart-t').textContent=topRango==='hoy'?'Unidades por día · últimos 7 días':'Unidades por día';
  const est=d.productos[0],kpi=(l,v,extra='')=>`<div class="kpi2${extra}"><span>${l}</span><strong>${v}</strong></div>`;
  $('top-kpis').innerHTML=kpi('Producto estrella',est?esc(est.nombre):'—',' kpi2-main kpi-star')+kpi('Unidades vendidas',d.unidades.toLocaleString('es-MX'))+kpi('Pedidos',d.pedidos)+kpi('Vendido en productos',mxc(d.total));
  const rank=$('top-rank'),fila=46,caben=Math.max(3,Math.floor(((rank.clientHeight||360))/fila)),top=d.productos.slice(0,caben),resto=d.productos.length-top.length,max=top.length?top[0].cantidad:0;
  rank.innerHTML=top.length?top.map((p,i)=>`<div class="tp" title="${esc(p.nombre)} · ${p.cantidad} vendidos · ${mxc(p.total)} · ${p.pedidos} pedido${p.pedidos===1?'':'s'}"><span class="tp-n">${i+1}</span><span class="tp-nom">${esc(p.nombre)}</span><span class="tp-bar"><i style="width:${max?Math.max(3,p.cantidad/max*100):0}%"></i></span><span class="tp-q">${p.cantidad.toLocaleString('es-MX')}</span><span class="tp-t">${mxc(p.total)}</span></div>`).join('')+(resto>0?`<p class="tp-mas">+${resto} producto${resto===1?'':'s'} más</p>`:''):'<p class="chart-vacio tp-vacio">Aún no hay ventas en este periodo</p>';
  const mx=Math.max(0,...serie.map(x=>x.unidades)),dias=['D','L','M','M','J','V','S'],pico=serie.findIndex(x=>x.unidades===mx&&mx>0),pocos=serie.length<=16;
  $('top-chart').innerHTML=(mx?'':'<p class="chart-vacio">Sin ventas en estos días</p>')+`<div class="tc">${serie.map((x,i)=>{const f=new Date(x.fecha+'T12:00:00'),hoy=x.fecha===today();return `<div class="tc-d${hoy?' hoy':''}" title="${esc(fechaLarga(x.fecha))} · ${x.unidades} unidades"><div class="tc-col">${i===pico?`<em>${x.unidades}</em>`:''}<i style="height:${mx?x.unidades/mx*100:0}%"></i></div><small>${pocos?dias[f.getDay()]:''}<b>${pocos||f.getDate()%5===0||i===serie.length-1?f.getDate():''}</b></small></div>`}).join('')}</div>`;
}
$('top-rango').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;topRango=b.dataset.r;document.querySelectorAll('#top-rango [data-r]').forEach(x=>x.classList.toggle('on',x===b));topProductos().catch(x=>toast(x.message))};
window.addEventListener('resize',()=>{if(activeTab==='top')topProductos().catch(()=>{})});

/* ---- Tarjeta de sellos: el negocio registra al cliente (nombre y teléfono) y le muestra un QR personal para guardar su tarjeta;
   después, con el código o QR de esa tarjeta, se le dan sellos o se canjea su premio ---- */
let sl={datos:null,ficha:null,pag:0,q:'',rev:0,ocupado:false};
const slCodigo=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
const slVer=c=>c.length>4?c.slice(0,4)+'-'+c.slice(4):c;
const slTel=t=>{t=String(t||'');return t.length===10?t.replace(/(\d{3})(\d{3})(\d{4})/,'$1 $2 $3'):t};
async function sellosCargar(){
  const rev=++sl.rev,d=await api('sellos'+(sl.q?'?q='+encodeURIComponent(sl.q):''));if(rev!==sl.rev)return;
  sl.datos=d;const k=(l,v,x='')=>`<div class="kpi2${x}"><span>${l}</span><strong>${v}</strong></div>`;
  $('sl-kpis').innerHTML=k('Clientes con tarjeta',d.stats.tarjetas.toLocaleString('es-MX'),' kpi2-main')+k('Sellos hoy',d.stats.sellos_hoy)+k('Premios este mes',d.stats.canjes_mes)+k('Listos para canjear',d.stats.listos,d.stats.listos?' kpi2-vivo':'');
  $('sl-scan').hidden=!('BarcodeDetector' in window&&navigator.mediaDevices?.getUserMedia);
  pintarFicha();pintarClientes();
}
function slPuntos(sellos,meta){let h='';for(let i=0;i<meta;i++)h+=`<i class="${i<sellos?'on':''}${i===meta-1?' pr':''}"></i>`;return h}
function pintarFicha(){
  const c=sl.datos?.config,f=sl.ficha,box=$('sl-ficha');
  if(c&&!c.activo){box.innerHTML=`<div class="sl-vacio"><b>Tu tarjeta de sellos está apagada</b><p>Elige cuántos sellos y qué premio, y actívala.</p><button class="primary" type="button" data-sl="config">Configurar tarjeta</button></div>`;return}
  if(!f){box.innerHTML=`<div class="sl-vacio"><div class="sl-ico" aria-hidden="true">${slPuntos(3,5)}</div><b>Da un sello</b><p>Escribe el código de la tarjeta${$('sl-scan').hidden?'':' o escanéalo'}, o elige al cliente en la lista.</p><button class="primary" type="button" data-sl="nueva">Registrar cliente nuevo</button></div>`;return}
  const s=Math.min(f.sellos,f.meta);
  box.innerHTML=`<div class="sl-cli"><div class="sl-cli-top"><div><b>${esc(f.nombre)}</b><small>${esc(slTel(f.telefono))}${f.telefono?' · ':''}${esc(f.codigo)} · ${f.canjes} premio${f.canjes===1?'':'s'} canjeado${f.canjes===1?'':'s'}</small></div><button type="button" class="sl-x" data-sl="cerrar" aria-label="Cerrar tarjeta">×</button></div>
    <div class="sl-puntos" style="--n:${f.meta}">${slPuntos(s,f.meta)}</div><p class="sl-cuenta"><strong>${s}</strong> de ${f.meta} sellos${f.listo?' · <em>Premio listo: '+esc(c.premio)+'</em>':''}</p>
    <div class="sl-acc">${f.listo?`<button class="primary sl-grande" type="button" data-sl="canje">Canjear premio</button><button type="button" data-sl="sello">+1 sello</button>`:`<button class="primary sl-grande" type="button" data-sl="sello">+1 sello</button>`}<button type="button" data-sl="qr">Su QR</button>${f.sellos?'<button type="button" class="sl-quitar" data-sl="quitar">Quitar uno</button>':''}</div></div>`;
}
function pintarClientes(){
  const rows=sl.datos?.tarjetas||[],list=$('sl-lista');
  if(!rows.length){list.innerHTML=`<p class="vacio">${sl.q?'Sin coincidencias.':'Aún no hay clientes con tarjeta.'}</p>`;$('sl-pager').innerHTML='';return}
  const por=Math.max(3,Math.floor((list.clientHeight||300)/56)),pags=Math.ceil(rows.length/por);sl.pag=Math.min(sl.pag,pags-1);
  const meta=sl.datos.config.meta;
  list.innerHTML=rows.slice(sl.pag*por,(sl.pag+1)*por).map(t=>`<button type="button" class="sl-fila${sl.ficha&&sl.ficha.codigo===t.codigo?' on':''}" data-codigo="${esc(t.codigo)}"><span class="sl-fn"><b>${esc(t.nombre)}</b><small>${esc(t.telefono?slTel(t.telefono):t.codigo)}</small></span><span class="sl-mini" style="--p:${Math.min(1,t.sellos/meta)}"><i></i></span><span class="sl-num${t.sellos>=meta?' listo':''}">${Math.min(t.sellos,meta)}/${meta}</span></button>`).join('');
  $('sl-pager').innerHTML=pags>1?`<button type="button" data-pag="-1" ${sl.pag?'':'disabled'} aria-label="Anterior">‹</button><span>${sl.pag+1} de ${pags}</span><button type="button" data-pag="1" ${sl.pag<pags-1?'':'disabled'} aria-label="Siguiente">›</button>`:'';
}
async function abrirTarjeta(codigo){
  codigo=slCodigo(codigo);if(codigo.length!==8){toast('El código tiene 8 letras y números');return}
  try{sl.ficha=await api('sellos/tarjeta/'+codigo);$('sl-codigo').value='';pintarFicha();pintarClientes();}catch(e){toast(e.message)}
}
async function accionSello(accion){
  if(sl.ocupado||!sl.ficha)return;
  if(accion==='quitar'&&!await Aviso.confirmar('Se le quitará un sello a '+sl.ficha.nombre+'.',{titulo:'¿Quitar un sello?',aceptar:'Quitar sello',peligro:true}))return;
  if(accion==='canje'&&!await Aviso.confirmar(sl.ficha.nombre+' recibe: '+sl.datos.config.premio+'. Su tarjeta vuelve a empezar.',{titulo:'¿Canjear premio?',aceptar:'Canjear'}))return;
  sl.ocupado=true;$('sl-ficha').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{const t=await api('sellos/tarjeta/'+slCodigo(sl.ficha.codigo),'POST',{accion});sl.ficha={...sl.ficha,...t};
    toast(accion==='sello'?(t.listo?'Sello agregado · ¡ya tiene su premio!':'Sello agregado'):accion==='canje'?'Premio canjeado':'Sello quitado');
    await sellosCargar();}catch(e){toast(e.message);pintarFicha()}finally{sl.ocupado=false}
}
$('sl-buscar').onsubmit=e=>{e.preventDefault();abrirTarjeta($('sl-codigo').value)};
$('sl-codigo').oninput=e=>{const c=slCodigo(e.target.value);e.target.value=slVer(c);if(c.length===8)abrirTarjeta(c)};
$('sl-ficha').onclick=e=>{const b=e.target.closest('[data-sl]');if(!b)return;const a=b.dataset.sl;
  if(a==='config')return abrirConfigSellos();if(a==='nueva')return abrirNuevaTarjeta();if(a==='qr')return mostrarQRTarjeta(sl.ficha);if(a==='cerrar'){sl.ficha=null;pintarFicha();pintarClientes();return}accionSello(a)};
$('sl-lista').onclick=e=>{const b=e.target.closest('[data-codigo]');if(b)abrirTarjeta(b.dataset.codigo)};
$('sl-pager').onclick=e=>{const b=e.target.closest('[data-pag]');if(b){sl.pag+=Number(b.dataset.pag);pintarClientes()}};
let slQTimer;$('sl-q').oninput=e=>{clearTimeout(slQTimer);slQTimer=setTimeout(()=>{sl.q=e.target.value.trim();sl.pag=0;sellosCargar().catch(x=>toast(x.message))},300)};
window.addEventListener('resize',()=>{if(activeTab==='sellos')pintarClientes()});
// Configuración: cuántos sellos, qué premio y si está activa.
function abrirConfigSellos(){const c=sl.datos?.config||{activo:false,meta:8,premio:''},f=$('sl-form');f.elements.activo.checked=c.activo||!sl.datos?.config?.activo;f.elements.meta.value=c.meta;f.elements.premio.value=c.premio;$('sl-dialog').showModal()}
$('sl-config').onclick=abrirConfigSellos;$('sl-cerrar').onclick=()=>$('sl-dialog').close();
$('sl-form').addEventListener('click',e=>{const b=e.target.closest('[data-meta]');if(!b)return;const o=$('sl-form').elements.meta;o.value=Math.min(20,Math.max(3,Number(o.value)+Number(b.dataset.meta)))});
$('sl-form').onsubmit=e=>submit(e,async()=>{const f=e.target.elements;sl.datos.config=await api('sellos/config','PUT',{activo:f.activo.checked,meta:Number(f.meta.value),premio:f.premio.value.trim()});$('sl-dialog').close();toast(sl.datos.config.activo?'Tarjeta de sellos activa':'Tarjeta de sellos en pausa');sl.ficha=null;await sellosCargar()});
// Escanear el QR de la tarjeta con la cámara (navegadores con BarcodeDetector).
let slStream=null;
async function escanearSellos(){
  try{slStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})}catch{toast('No se pudo abrir la cámara');return}
  const v=$('sl-video'),det=new BarcodeDetector({formats:['qr_code']});v.srcObject=slStream;$('sl-camara').showModal();await v.play().catch(()=>{});
  const ciclo=async()=>{if(!slStream)return;try{const r=await det.detect(v);const c=r.map(x=>slCodigo(x.rawValue)).find(x=>x.length===8);if(c){cerrarCamara();return abrirTarjeta(c)}}catch{}requestAnimationFrame(ciclo)};ciclo();
}
function cerrarCamara(){slStream?.getTracks().forEach(t=>t.stop());slStream=null;if($('sl-camara').open)$('sl-camara').close()}
$('sl-scan').onclick=escanearSellos;$('sl-cam-cerrar').onclick=cerrarCamara;$('sl-camara').addEventListener('close',cerrarCamara);
// Alta del cliente: nombre y teléfono → tarjeta personalizada con su QR (lo escanea con su celular para guardarla).
function abrirNuevaTarjeta(){
  if(sl.datos&&!sl.datos.config.activo){toast('Primero activa tu tarjeta de sellos');return abrirConfigSellos()}
  $('sl-nueva-form').reset();$('sl-nueva-err').textContent='';$('sl-nueva').showModal();
}
$('sl-nueva-btn').onclick=abrirNuevaTarjeta;$('sl-nueva-cerrar').onclick=()=>$('sl-nueva').close();
$('sl-nueva-form').elements.telefono.oninput=e=>{e.target.value=e.target.value.replace(/[^\d ]/g,'').slice(0,16)};
$('sl-nueva-form').onsubmit=async e=>{
  e.preventDefault();const b=e.submitter,f=e.target.elements;b.disabled=true;$('sl-nueva-err').textContent='';
  try{const t=await api('sellos/tarjetas','POST',{nombre:f.nombre.value,telefono:f.telefono.value});$('sl-nueva').close();sl.ficha=t;await sellosCargar();mostrarQRTarjeta(t,true)}
  catch(x){$('sl-nueva-err').textContent=x.message}finally{b.disabled=false}
};
// Tarjeta personalizada: nombre del cliente, sus sellos y el QR que abre SU tarjeta (desde ahí la agrega a su Wallet).
function tarjetaPersonal(t){
  const g=matrizQR(t.url),n=g.getModuleCount(),W=600,H=840,lado=320,celda=lado/n,x0=(W-celda*n)/2,y0=350;
  const c=document.createElement('canvas');c.width=W;c.height=H;const k=c.getContext('2d'),ac=me.paleta?.acento||'#38bdf8';
  k.fillStyle='#fff';k.fillRect(0,0,W,H);k.fillStyle='#0e1218';k.beginPath();k.roundRect(24,24,W-48,H-48,36);k.fill();
  k.textAlign='center';k.fillStyle='#9fb6c7';k.font='600 20px Figtree, system-ui, sans-serif';k.fillText(((me.nombre||'')+' · Tarjeta de sellos').toUpperCase(),W/2,86,W-100);
  k.fillStyle=ac;k.fillRect(W/2-24,106,48,3);
  k.fillStyle='#eaf4fb';k.font='800 50px Figtree, system-ui, sans-serif';k.fillText(t.nombre,W/2,172,W-90);
  k.fillStyle='#62788a';k.font='600 20px Figtree, system-ui, sans-serif';k.fillText(slTel(t.telefono),W/2,206);
  const m=t.meta,s=Math.min(t.sellos,m),r=13,gap=9,fila=Math.min(m,10),ancho=fila*(r*2)+(fila-1)*gap;
  for(let i=0;i<m;i++){const col=i%10,row=Math.floor(i/10),x=W/2-ancho/2+r+col*(r*2+gap),y=252+row*(r*2+gap);k.beginPath();k.arc(x,y,r,0,Math.PI*2);
    if(i<s){k.fillStyle=ac;k.fill()}else{k.strokeStyle=i===m-1?ac:'#62788a';k.lineWidth=2;k.setLineDash(i===m-1?[]:[4,4]);k.stroke();k.setLineDash([])}}
  k.fillStyle='#fff';k.beginPath();k.roundRect(x0-22,y0-22,lado+44,lado+44,26);k.fill();
  k.fillStyle='#0b0f14';for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(g.isDark(a,b))k.fillRect(Math.floor(x0+b*celda),Math.floor(y0+a*celda),Math.ceil(celda),Math.ceil(celda));
  k.fillStyle='#eaf4fb';k.font='700 25px Figtree, system-ui, sans-serif';k.fillText('Escanea para guardar tu tarjeta',W/2,y0+lado+76,W-100);
  k.fillStyle='#62788a';k.font='600 19px Figtree, system-ui, sans-serif';k.fillText(`Junta ${m} y llévate: ${sl.datos?.config?.premio||''}`,W/2,y0+lado+110,W-100);
  return c;
}
let slQRActual=null;
async function mostrarQRTarjeta(t,nueva){
  if(!t?.url)return;try{await document.fonts?.ready}catch{}
  slQRActual=t;$('sl-qr-t').textContent=nueva?'Tarjeta creada':'Tarjeta de '+t.nombre;
  $('sl-qr-img').src=tarjetaPersonal(t).toDataURL('image/png');$('sl-qr-wa').hidden=!t.telefono;$('sl-qrdlg').showModal();
}
$('sl-qr-cerrar').onclick=()=>$('sl-qrdlg').close();
$('sl-qr-wa').onclick=()=>{const t=slQRActual;if(!t)return;const tel=t.telefono.length===10?'52'+t.telefono:t.telefono;
  window.open('https://wa.me/'+tel+'?text='+encodeURIComponent(`Hola ${t.nombre}, esta es tu tarjeta de sellos de ${me.nombre}. Ábrela y guárdala en tu celular: ${t.url}`),'_blank','noopener')};
$('sl-qr-print').onclick=()=>{$('qr-sheet').innerHTML=`<img src="${$('sl-qr-img').src}" alt="">`;window.print()};
