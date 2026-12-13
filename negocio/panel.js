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
  try { await api('login','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); }
  catch (error) { $('login-error').textContent = error.message; } finally { button.disabled = false; }
};
$('eye').onclick = () => { const show = $('contrasena').type === 'password'; $('contrasena').type = show ? 'text' : 'password'; $('eye').setAttribute('aria-pressed',String(show)); $('eye').setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña'); };
$('password-form').onsubmit = async event => { event.preventDefault(); const button = event.submitter; button.disabled = true; try { await api('password','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); toast('Contraseña actualizada'); } catch (error) { toast(error.message); } finally { button.disabled = false; } };
const theme = $('theme');
function setTheme(value) { document.documentElement.dataset.theme = value; theme.dataset.on = value; theme.querySelectorAll('[data-thm]').forEach(b => b.setAttribute('aria-checked',String(b.dataset.thm === value))); try { localStorage.setItem('menus_admin_theme_v2',value); } catch {} }
theme.onclick = event => { const b = event.target.closest('[data-thm]'); if (b) setTheme(b.dataset.thm); };
let savedTheme = 'dark'; try { savedTheme = localStorage.getItem('menus_admin_theme_v2') || 'dark'; } catch {} setTheme(savedTheme);
load().catch(error => { if (error.status !== 401) $('login-error').textContent = error.message; });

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
  $('business-name').textContent=me.nombre;$('plan').textContent=plans[me.plan];
  $('a-nombre').textContent=me.nombre;$('a-usuario').textContent=me.usuario||'';$('a-plan').textContent=plans[me.plan];
  const enlace=new URL(me.menuUrl,location.origin).href;$('a-link').href=enlace;$('a-link').textContent=enlace;
  $('a-incluye').innerHTML=(PLAN_INC[me.plan]||[]).map(([t,ok])=>'<li class="'+(ok?'si':'no')+'">'+esc(t)+'</li>').join('');
  $('readonly').hidden=me.puedeOperar;
  document.querySelectorAll('[data-tab]').forEach(b=>b.hidden=!me.puedeOperar&&!['menu','account','services'].includes(b.dataset.tab));
  $('login').hidden=true;$('panel').hidden=false;
  $('movement-month').value=today().slice(0,7);$('movement-form').elements.fecha.value=today();
  renderCompany();renderServices();await selectTab(me.puedeOperar?'summary':'menu');
}
async function selectTab(tab) {
  if (tab === 'orders') { const f = $('orders-frame'); if (f && !f.getAttribute('src')) f.src = f.dataset.src; }
  activeTab=tab;
  document.body.dataset.pestana=tab;document.querySelectorAll('[data-tab]').forEach(b=>{$(b.dataset.tab).hidden=b.dataset.tab!==tab;if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  try{if(tab==='summary')await summary();if(tab==='orders')await loadOrders();if(tab==='movements')await movements();}catch(e){toast(e.message);}
}
$('open-orders').onclick=()=>{const w=window.open('pedidos.html','pedidos-ventana','popup=yes,width=1360,height=880');if(w)w.focus();else location.href='pedidos.html';};
document.addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)selectTab(b.dataset.tab);});
async function summary(){
  const data=await api('resumen');
  $('kpis').innerHTML=Object.entries({ventasHoy:'Ventas hoy',ventasSemana:'Ventas esta semana',ventasMes:'Ventas este mes',pedidosActivos:'Pedidos activos',ticketPromedio:'Ticket promedio del mes',entradasMes:'Entradas del mes',gastosMes:'Gastos del mes',balanceMes:'Balance del mes'}).map(([key,label])=>`<article class="card"><span>${label}</span><strong>${key==='pedidosActivos'?data[key]:mx(data[key])}</strong></article>`).join('');
  const max=Math.max(1,...data.serie.flatMap(d=>[d.entradas,d.gastos]));
  $('chart').innerHTML=`<svg viewBox="0 0 700 190" role="img" aria-labelledby="chart-title chart-desc"><title id="chart-title">Entradas y gastos diarios</title><desc id="chart-desc">${esc(data.serie.map(d=>`${d.fecha}: entradas ${mx(d.entradas)}, gastos ${mx(d.gastos)}`).join('; '))}</desc>${data.serie.map((d,i)=>`<g><title>${d.fecha}: entradas ${mx(d.entradas)}, gastos ${mx(d.gastos)}</title><rect class="bar-in" x="${i*50+6}" y="${155-d.entradas/max*140}" width="16" height="${d.entradas/max*140}"/><rect class="bar-out" x="${i*50+25}" y="${155-d.gastos/max*140}" width="16" height="${d.gastos/max*140}"/><text x="${i*50+23}" y="178" text-anchor="middle">${d.fecha.slice(8)}/${d.fecha.slice(5,7)}</text></g>`).join('')}</svg>`;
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
$('board').onclick=e=>{const b=e.target.closest('[data-state]');if(!b)return;if(b.dataset.state==='cancelado'&&!confirm('¿Cancelar este pedido? Su cobro se conservará.'))return;updateOrder(b.closest('[data-order]'),{estado:b.dataset.state});};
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
async function movements(){
  const revision=++movementRevision,month=$('movement-month').value;if(!month)return;
  const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
  const rows=await api(`movimientos?desde=${month}-01&hasta=${month}-${last}&tipo=${$('movement-type').value}`);if(revision!==movementRevision)return;
  const sum=type=>rows.filter(r=>r.tipo===type).reduce((s,r)=>s+Number(r.monto),0);
  $('movement-totals').textContent=`Resultados filtrados · Entradas: ${mx(sum('entrada'))} · Gastos: ${mx(sum('gasto'))} · Balance: ${mx(sum('entrada')-sum('gasto'))}`;
  $('movement-list').innerHTML=rows.map(r=>`<article class="card movement"><div><span class="chip">${r.tipo==='entrada'?'Entrada':'Gasto'}</span><h3>${esc(r.concepto)}</h3><p>${esc(niceDate(r.fecha))} · ${esc(r.metodo)} · ${esc(r.categoria)}</p></div><strong>${mx(r.monto)}</strong>${r.pedido_id==null?`<button data-delete="${r.id}">Eliminar</button>`:'<span>Vinculado a pedido</span>'}</article>`).join('')||'<p>No hay movimientos para estos filtros.</p>';
}
for(const id of ['movement-month','movement-type'])$(id).onchange=()=>movements().catch(e=>toast(e.message));
$('movement-form').onsubmit=e=>submit(e,async()=>{const body=Object.fromEntries(new FormData(e.target));body.monto=Number(body.monto);await api('movimientos','POST',body);e.target.reset();e.target.elements.fecha.value=today();toast('Movimiento agregado');await movements();});
$('movement-list').onclick=async e=>{const b=e.target.closest('[data-delete]');if(!b||!await pedirEliminar('Eliminar movimiento','Se borrará este movimiento manual de tus entradas y gastos.'))return;b.disabled=true;try{await api('movimientos/'+b.dataset.delete,'DELETE');toast('Movimiento eliminado');await movements();}catch(e){toast(e.message);b.disabled=false;}};
async function compress(file){
  const url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,1200/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/jpeg',.72);if(result.length>2097152)throw new Error('La imagen comprimida supera 2 MB');return result;}finally{URL.revokeObjectURL(url);}
}

/* ---- Mi menú: tarjeta de empresa del admin ---- */
function renderCompany(){
  const enlace = new URL(me.menuUrl, location.origin).href;
  const ini = (me.nombre || '?').trim().charAt(0).toUpperCase();
  $('menu-hero').innerHTML = `<article class="company-hero company-profile">
    <div class="company-cover"></div>
    <div class="company-body"><div class="company-identity">
      <div class="company-avatar"><div class="av ph lg">${esc(ini)}</div></div>
      <div class="company-name"><div class="company-title"><h1>${esc(me.nombre)}</h1><span class="chip ok">Contrató</span></div><p>${esc(plans[me.plan] || '')}</p></div>
    </div><div class="company-bottom">
      <div class="company-detail"><span class="hero-icon"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"/></svg></span><div><span class="company-label">USUARIO</span><p>${esc(me.usuario || '')}</p></div></div>
      <div class="company-detail"><span class="hero-icon"><svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v11H3z"/><path d="M9 20v-6h6v6"/></svg></span><div><span class="company-label">MENÚ PÚBLICO</span><p>${esc(enlace)}</p></div></div>
      <div class="company-actions"><a class="button primary" href="${esc(enlace)}" target="_blank" rel="noopener">Abrir menú</a></div>
    </div></div></article>`;
}

/* ---- Servicios: los cuatro paquetes (mismos textos que el admin); el del negocio se marca ---- */
const PLANS_VISTA = [
  { id: 1, name: 'Menú Web', desc: 'Tu menú en línea, de por vida y sin actualizaciones.', base: 499, monthly: 0 },
  { id: 2, name: 'Menú Web + QR', desc: 'Menú web de por vida con códigos QR para tus mesas.', base: 799, monthly: 0 },
  { id: 3, name: 'Administración', desc: 'Gestiona pedidos, entradas y gastos con nuestro sistema y soporte.', base: 1199, monthly: 249, rec: true },
  { id: 4, name: 'Pedidos', desc: 'Tus clientes piden desde el menú y tú los recibes al instante.', base: 1799, monthly: 249 }
];
function renderServices(){
  $('plans').innerHTML = PLANS_VISTA.map(p => {
    const actual = p.id === me.plan;
    const sello = actual ? '<span class="sello">Tu plan</span>' : p.rec ? '<span class="sello">Recomendado</span>' : '';
    return `<article class="plancard ${p.rec ? 'destacado' : ''} ${actual ? 'actual' : ''}"><header><div class="plancard-tit"><h3>${esc(p.name)}</h3>${sello}</div><p>${esc(p.desc)}</p><div class="precio"><b>${mx(p.base)}</b><span>pago único</span></div></header><div class="mens">${p.monthly ? `<b>+ ${mx(p.monthly)}</b> al mes` : 'Sin mensualidad'}</div><ul class="incluye">${(PLAN_INC[p.id] || []).map(([t, ok]) => `<li class="${ok ? '' : 'no'}">${esc(t)}</li>`).join('')}</ul></article>`;
  }).join('');
}
/* Confirmación para borrar: hay que escribir ELIMINAR */
function pedirEliminar(titulo,detalle){return new Promise(fin=>{
  const d=document.createElement('dialog');d.className='card del-dlg';
  const h=document.createElement('h3');h.textContent=titulo;
  const p=document.createElement('p');p.textContent=detalle+' Esta acción no se puede deshacer.';
  const l=document.createElement('label');l.textContent='Para confirmar escribe ELIMINAR';
  const i=document.createElement('input');i.autocomplete='off';i.spellcheck=false;i.setAttribute('autocapitalize','characters');l.append(i);
  const acts=document.createElement('div');acts.className='del-acts';
  const no=document.createElement('button');no.type='button';no.textContent='Volver';
  const si=document.createElement('button');si.type='button';si.className='del-go';si.textContent='Eliminar';si.disabled=true;
  acts.append(no,si);d.append(h,p,l,acts);document.body.append(d);d.showModal();i.focus();
  let ok=false;
  i.oninput=()=>{si.disabled=i.value.trim().toUpperCase()!=='ELIMINAR'};
  i.onkeydown=ev=>{if(ev.key==='Enter'&&!si.disabled){ok=true;d.close()}};
  no.onclick=()=>d.close();si.onclick=()=>{ok=true;d.close()};
  d.addEventListener('click',ev=>{if(ev.target===d)d.close()});
  d.addEventListener('close',()=>{d.remove();fin(ok)});
})}
