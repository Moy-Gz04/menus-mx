window.openMenuEditor = async function(empresaId) {
 if(document.querySelector('.menu-editor'))return;
 const root=document.createElement('dialog');root.className='win menu-editor';root.setAttribute('aria-label','Editar menú');
 root.innerHTML='<div id="panel"><h2>Editar menú</h2><div id="menu"><div id="categories"></div><button class="btn" id="add-category">Agregar categoría</button></div><div id="info"><h3>Marca y horarios</h3><fieldset id="brand-fields"></fieldset><fieldset id="hours"></fieldset></div><p id="unsaved" role="status"></p><p id="toast" role="status" hidden></p><div class="acts"><button class="btn btn-primary" id="save">Guardar cambios</button><button class="btn" id="close">Cerrar</button></div></div>';
 document.body.append(root);const $=id=>root.querySelector('#'+id);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const me={puedeEditar:true};let menu,dirty=false,revision=0,saving=false;
 const toast=message=>{$('toast').hidden=false;$('toast').textContent=message;};
 async function api(path,method='GET',body){const r=await fetch('/api/negocios/'+encodeURIComponent(empresaId)+'/menu',{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw new Error(d.error||'No se pudo guardar');return d;}
 async function close(event){event?.preventDefault();if(saving)return;if(dirty&&!await Aviso.confirmar('Los cambios que no guardaste se pierden.',{titulo:'¿Cerrar sin guardar?',aceptar:'Descartar',cancelar:'Seguir editando',peligro:true}))return;root.close();root.remove();window.removeEventListener('beforeunload',unload);}
 const unload=event=>{if(dirty){event.preventDefault();event.returnValue='';}};
 $('close').onclick=close;root.oncancel=event=>{event.preventDefault();close(event);};root.showModal();
 try{menu=await api('menu');}catch(e){if(root.isConnected){toast(e.message);$('save').disabled=true;}return;}
 if(!root.isConnected)return;
 window.addEventListener('beforeunload',unload);
function markDirty() { dirty = true; revision++; syncSave(); }
function syncSave() { $('unsaved').textContent = dirty ? 'Cambios sin guardar' : 'Todo guardado'; $('save').disabled = !dirty || !me?.puedeEditar || saving; }
function field(label, value, attrs = '') { return `<label>${esc(label)}<input class="input" value="${esc(value)}" ${attrs}></label>`; }
function controls(index, length, kind) { return `<div class="options"><button class="btn" type="button" data-action="up" data-kind="${kind}" ${index === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button class="btn" type="button" data-action="down" data-kind="${kind}" ${index === length-1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button class="btn" type="button" data-action="delete" data-kind="${kind}">Eliminar</button></div>`; }
function renderMenu() {
  const categories = menu.categories || [];
  $('categories').innerHTML = categories.map((cat, ci) => `<fieldset class="card category" data-ci="${ci}" ${me.puedeEditar ? '' : 'disabled'}><div class="section-head">${field('Categoría', cat.name, 'data-cat="name"')}${controls(ci,categories.length,'category')}</div><div class="products">${(cat.items || []).map((item, pi) => `<div class="product" data-pi="${pi}"><div class="product-fields">${field('Producto',item.n,'data-item="n"')}${field('Descripción',item.d,'data-item="d"')}<div class="prices">${(Array.isArray(item.p) ? item.p : [item.p ?? null]).map((price, i) => field('Precio' + (cat.sizes?.[i] ? ' · ' + cat.sizes[i] : ''),price,`type="number" min="0" step="0.01" data-price="${i}" placeholder="Sin precio"`)).join('')}</div></div><div class="section-head"><label class="toggle"><input type="checkbox" data-available ${item.hidden ? '' : 'checked'}>Disponible</label>${controls(pi,cat.items.length,'product')}</div></div>`).join('')}</div><button class="btn" type="button" data-action="add-product">Agregar producto</button></fieldset>`).join('') || '<p class="card">Agrega tu primera categoría para comenzar.</p>';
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
$('categories').onclick = async event => {
  const button = event.target.closest('[data-action]'); if (!button || !me.puedeEditar) return;
  const ci = +button.closest('[data-ci]').dataset.ci, cat = menu.categories[ci], action = button.dataset.action;
  if (action === 'add-product') { cat.items ||= []; cat.items.push({id:crypto.randomUUID(),n:'Nuevo producto',d:'',p:Array.from({length:Math.max(1,cat.sizes?.length || 0)},()=>0),img:'',hidden:false}); }
  else {
    const array = button.dataset.kind === 'category' ? menu.categories : cat.items;
    const index = button.dataset.kind === 'category' ? ci : +button.closest('[data-pi]').dataset.pi;
    if (action === 'delete') { const esCat = button.dataset.kind === 'category'; if (!await Aviso.confirmar(esCat ? 'Se borran también todos sus productos. Se aplica al guardar.' : 'Se aplica al guardar.', { titulo: esCat ? '¿Eliminar la categoría?' : '¿Eliminar este producto?', aceptar: 'Eliminar', peligro: true, borrar: true })) return; array.splice(index,1); }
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
  const invalid = root.querySelector('#panel input:invalid'); if (invalid && invalid.closest('#menu, #info')) { invalid.reportValidity(); return; }
  saving = true; syncSave(); const savedRevision = revision;
  try { await api('menu','PUT',{menu}); if (revision === savedRevision) dirty = false; toast('Cambios guardados'); }
  catch (error) { toast(error.message); } finally { saving = false; syncSave(); }
};

renderMenu();renderInfo();syncSave();
};
