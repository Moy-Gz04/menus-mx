const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let me, menu, dirty = false, revision = 0, saving = false;
const plans = ['','Menú Web','Menú Web + QR','Administración','Pedidos'];
async function api(path, method = 'GET', body) {
  const response = await fetch('/negocio-api/' + path, { method, headers: body ? {'Content-Type':'application/json'} : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || 'No se pudo completar la solicitud'); error.status = response.status; throw error; }
  return data;
}
let toastTimer;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 6000); }
function markDirty() { dirty = true; revision++; syncSave(); }
function syncSave() { $('unsaved').textContent = dirty ? 'Cambios sin guardar' : 'Todo guardado'; $('save').disabled = !dirty || !me?.puedeEditar || saving; }
function field(label, value, attrs = '') { return `<label>${esc(label)}<input value="${esc(value)}" ${attrs}></label>`; }
function controls(index, length, kind) { return `<div class="options"><button type="button" data-action="up" data-kind="${kind}" ${index === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button type="button" data-action="down" data-kind="${kind}" ${index === length-1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button type="button" data-action="delete" data-kind="${kind}">Eliminar</button></div>`; }
function renderMenu() {
  const categories = menu.categories || [];
  $('categories').innerHTML = categories.map((cat, ci) => `<fieldset class="card category" data-ci="${ci}" ${me.puedeEditar ? '' : 'disabled'}><div class="section-head">${field('Categoría', cat.name, 'data-cat="name"')}${controls(ci,categories.length,'category')}</div><div class="products">${(cat.items || []).map((item, pi) => `<div class="product" data-pi="${pi}"><div class="product-fields">${field('Producto',item.n,'data-item="n"')}${field('Descripción',item.d,'data-item="d"')}<div class="prices">${(Array.isArray(item.p) ? item.p : [item.p ?? null]).map((price, i) => field('Precio' + (cat.sizes?.[i] ? ' · ' + cat.sizes[i] : ''),price,`type="number" min="0" step="0.01" data-price="${i}" placeholder="Sin precio"`)).join('')}</div></div><div class="section-head"><label class="toggle"><input type="checkbox" data-available ${item.hidden ? '' : 'checked'}>Disponible</label>${controls(pi,cat.items.length,'product')}</div></div>`).join('')}</div><button type="button" data-action="add-product">Agregar producto</button></fieldset>`).join('') || '<p class="card">Agrega tu primera categoría para comenzar.</p>';
  $('add-category').disabled = !me.puedeEditar;
}
function renderInfo() {
  $('brand-fields').disabled = $('hours').disabled = !me.puedeEditar;
  $('brand-fields').innerHTML = [['tagline','Frase de tu marca'],['address','Dirección'],['instagram','Instagram']].map(([key,label]) => field(label,menu.brand?.[key],`data-brand="${key}"`)).join('');
  $('hours').innerHTML = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'].map((day,i) => {
    const h = menu.hours?.[i] || {open:'09:00',close:'18:00',closed:false};
    const time = value => String(value || '').replace(/^(\d):/, '0$1:');
    return `<div class="hour" data-day="${i}"><b>${day}</b>${field('Abre',time(h.open),'type="time" data-hour="open"')}${field('Cierra',time(h.close),'type="time" data-hour="close"')}<label class="toggle"><input type="checkbox" data-hour="closed" ${h.closed ? 'checked' : ''}>Cerrado</label></div>`;
  }).join('');
}
async function load() {
  me = await api('me'); menu = await api('menu');
  $('business-name').textContent = me.nombre; $('plan').textContent = plans[me.plan] || 'Plan';
  $('menu-link').href = me.menuUrl;
  if (typeof qrcode === 'function') { const qr = qrcode(0,'M'); qr.addData(new URL(me.menuUrl,location.origin).href); qr.make(); $('qr').src = qr.createDataURL(4,4); }
  $('readonly').hidden = me.puedeEditar; $('login').hidden = true; $('panel').hidden = false;
  renderMenu(); renderInfo(); syncSave();
}
$('login-form').onsubmit = async event => {
  event.preventDefault(); const button = event.submitter; button.disabled = true; $('login-error').textContent = '';
  try { await api('login','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); await load(); }
  catch (error) { $('login-error').textContent = error.message; } finally { button.disabled = false; }
};
$('eye').onclick = () => { const show = $('contrasena').type === 'password'; $('contrasena').type = show ? 'text' : 'password'; $('eye').setAttribute('aria-pressed',String(show)); $('eye').setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña'); };
document.querySelector('.tabs').onclick = event => { const button = event.target.closest('[data-tab]'); if (!button) return; document.querySelectorAll('[data-tab]').forEach(b => { $(b.dataset.tab).hidden = b !== button; b.setAttribute('aria-pressed',String(b === button)); }); };
$('categories').oninput = event => {
  if (!me.puedeEditar) return;
  const input = event.target, cat = menu.categories[+input.closest('[data-ci]').dataset.ci];
  if (input.dataset.cat) { cat.name = input.value; cat.chip = input.value; }
  else { const item = cat.items[+input.closest('[data-pi]').dataset.pi];
    if (input.dataset.item) item[input.dataset.item] = input.value;
    else if ('price' in input.dataset) { if (!input.validity.valid) { input.reportValidity(); return; } if (!Array.isArray(item.p)) item.p = [item.p]; item.p[+input.dataset.price] = input.value === '' ? null : Number(input.value); }
    else if ('available' in input.dataset) item.hidden = !input.checked;
  } markDirty();
};
$('categories').onclick = event => {
  const button = event.target.closest('[data-action]'); if (!button || !me.puedeEditar) return;
  const ci = +button.closest('[data-ci]').dataset.ci, cat = menu.categories[ci], action = button.dataset.action;
  if (action === 'add-product') { cat.items ||= []; cat.items.push({id:crypto.randomUUID(),n:'Nuevo producto',d:'',p:Array.from({length:Math.max(1,cat.sizes?.length || 0)},()=>0),img:'',hidden:false}); }
  else {
    const array = button.dataset.kind === 'category' ? menu.categories : cat.items;
    const index = button.dataset.kind === 'category' ? ci : +button.closest('[data-pi]').dataset.pi;
    if (action === 'delete') { if (!confirm('¿Eliminar ' + (button.dataset.kind === 'category' ? 'la categoría y sus productos' : 'este producto') + '?')) return; array.splice(index,1); }
    else { const next = index + (action === 'up' ? -1 : 1); if (next < 0 || next >= array.length) return; [array[index],array[next]] = [array[next],array[index]]; }
  } markDirty(); renderMenu();
};
$('add-category').onclick = () => { if (!me.puedeEditar) return; menu.categories ||= []; menu.categories.push({id:crypto.randomUUID(),name:'Nueva categoría',chip:'Nueva categoría',group:'alimentos',sizes:[],kw:'',art:{},extra:null,items:[]}); markDirty(); renderMenu(); };
$('info').oninput = event => {
  if (!me.puedeEditar) return; const input = event.target;
  if (input.dataset.brand) { menu.brand ||= {}; menu.brand[input.dataset.brand] = input.value; }
  else if (input.dataset.hour) { const i = +input.closest('[data-day]').dataset.day; menu.hours ||= []; menu.hours[i] ||= {open:'09:00',close:'18:00',closed:false}; menu.hours[i][input.dataset.hour] = input.type === 'checkbox' ? input.checked : input.value; }
  else return; markDirty();
};
$('save').onclick = async () => {
  const invalid = document.querySelector('#panel input:invalid'); if (invalid && invalid.closest('#menu, #info')) { invalid.reportValidity(); return; }
  saving = true; syncSave(); const savedRevision = revision;
  try { await api('menu','PUT',{menu}); if (revision === savedRevision) dirty = false; toast('Cambios guardados'); }
  catch (error) { toast(error.message); } finally { saving = false; syncSave(); }
};
$('password-form').onsubmit = async event => { event.preventDefault(); const button = event.submitter; button.disabled = true; try { await api('password','POST',Object.fromEntries(new FormData(event.target))); event.target.reset(); toast('Contraseña actualizada'); } catch (error) { toast(error.message); } finally { button.disabled = false; } };
window.addEventListener('beforeunload',event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
const theme = $('theme');
function setTheme(value) { document.documentElement.dataset.theme = value; theme.dataset.on = value; theme.querySelectorAll('[data-thm]').forEach(b => b.setAttribute('aria-checked',String(b.dataset.thm === value))); try { localStorage.setItem('menus_admin_theme_v2',value); } catch {} }
theme.onclick = event => { const b = event.target.closest('[data-thm]'); if (b) setTheme(b.dataset.thm); };
let savedTheme = 'dark'; try { savedTheme = localStorage.getItem('menus_admin_theme_v2') || 'dark'; } catch {} setTheme(savedTheme);
load().catch(error => { if (error.status !== 401) $('login-error').textContent = error.message; });
