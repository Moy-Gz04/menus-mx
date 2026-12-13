// Pedidos de cocina: tendederos (vista principal), tablero y lista, todos con los mismos datos reales.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var EST = [
    { k: 'nuevo', t: 'NUEVO', acc: 'Iniciar preparación', corto: 'Iniciar', sig: 'preparando', c: 'var(--rojo)' },
    { k: 'preparando', t: 'PREPARANDO', acc: 'Marcar listo', corto: 'Listo', sig: 'listo', c: 'var(--ambar)', amb: true },
    { k: 'listo', t: 'LISTO', acc: 'Entregar pedido', corto: 'Entregar', sig: 'entregado', c: 'var(--verde)' }
  ];
  var NOMBRE = { nuevo: 'Nuevo', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado' };
  var ALERGIA = /alerg|gluten|nuez|nueces|cacahuate|man[ií]\b|marisco|lactosa|cel[ií]ac|intoleran|sin leche/i;
  var MAX_TENDEDEROS = 9, CAPACIDAD = 3;
  var pedidos = [], firma = '', vistos = null, ocupado = false, sonido = false, ctx = null, ultimo = 0, nuevosIds = {}, dibujado = false;
  var vista = 'tendedero', filtroLista = 'activos';
  try { vista = localStorage.getItem('menus_pedidos_vista') || 'tendedero'; } catch (e) { /* sin almacenamiento */ }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function folio(p) { return '#' + String(p.folio).padStart(3, '0'); }
  function hora(d) { return new Date(d).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false }); }
  function minutos(d) { return Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); }
  function hace(d) { var m = minutos(d); return m < 1 ? 'ahora' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  function esHoy(d) { return new Date(d).toDateString() === new Date().toDateString(); }
  function activo(p) { return EST.some(function (e) { return e.k === p.estado; }); }
  function paso(p) { return EST.filter(function (e) { return e.k === p.estado; })[0]; }
  function porHora(a, b) { return new Date(a.created_at) - new Date(b.created_at); }
  function error(t) { $('vt-error').hidden = !t; $('vt-error').textContent = t || ''; }
  function origen(p) { return p.origen === 'web' ? ['WEB', ''] : ['MANUAL', ' man']; }
  function lugar(p) { return p.mesa ? 'Mesa ' + p.mesa : 'Sin mesa'; }
  // Notas que mencionan alergias o intolerancias (se destacan con una advertencia).
  function alergias(p) {
    var t = [p.nota].concat((p.items || []).map(function (i) { return i.nota; })).filter(function (x) { return x && ALERGIA.test(x); });
    return t.join(' · ');
  }

  function api(path, method, body) {
    return fetch('/negocio-api/' + path, { method: method || 'GET', cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 401) { location.href = '/negocio/'; return new Promise(function () {}); }
        return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Error'); return d; });
      });
  }

  function pitido() {
    if (!sonido) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      [0, .22].forEach(function (t, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = i ? 1180 : 880; g.gain.value = .25; o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .18);
      });
    } catch (e) { /* sin audio */ }
  }

  /* ---------- Acciones (iguales en las tres vistas) ---------- */
  function cambiar(p, cuerpo, boton) {
    if (ocupado) return; ocupado = true; if (boton) boton.disabled = true; error('');
    api('pedidos/' + p.id, 'PATCH', cuerpo).then(function () { $('vt-detalle').close(); return cargar(true); })
      .catch(function (e) { error('No se pudo actualizar el pedido ' + folio(p) + ': ' + e.message); })
      .then(function () { ocupado = false; });
  }
  function botonPaso(p, cls) {
    var s = paso(p); if (!s) return null;
    var b = el('button', cls || 'tn-accion', s.acc); b.type = 'button'; b.dataset.corto = s.corto; b.dataset.largo = s.acc;
    b.addEventListener('click', function () { cambiar(p, { estado: s.sig }, b); });
    return b;
  }

  /* ---------- Comanda en el tendedero ---------- */
  function ticket(p, maxItems) {
    var tarde = activo(p) && p.estado !== 'listo' && minutos(p.created_at) > 15, al = alergias(p);
    var slot = el('div', 'tn-slot'); slot.dataset.id = p.id; slot.style.setProperty('--giro', ((p.id % 3) - 1) * 0.5 + 'deg');
    slot.append(el('span', 'tn-pinza'));
    var t = el('article', 'tn-ticket est-' + p.estado + (tarde ? ' urgente' : '') + (nuevosIds[p.id] ? ' recien' : ''));
    var cab = el('div', 'tn-cab'), o = origen(p);
    var fb = el('b'); fb.append(el('span', 'tn-pal', 'PEDIDO '), document.createTextNode(folio(p))); cab.append(fb, el('span', 'tn-tag' + o[1], o[0]));
    t.append(cab);
    var meta = el('div', 'tn-meta', lugar(p) + ' · ' + hora(p.created_at) + ' · ');
    meta.append(el('span', tarde ? 'tarde' : '', minutos(p.created_at) + '′'));
    t.append(meta);
    var medio = el('div', 'tn-medio'); if (al) medio.append(el('div', 'tn-alergia', '⚠ ALERGIA: ' + al));
    var ul = el('ul', 'tn-prod'), items = p.items || []; t._extra = Math.max(0, items.length - maxItems);
    items.slice(0, maxItems).forEach(function (i) { var li = el('li'); li.append(el('b', null, i.cantidad + '×'), el('span', null, i.nombre)); ul.append(li); });
    medio.append(ul);
    if (items.length > maxItems) { var mas = el('button', 'tn-mas', '+' + (items.length - maxItems) + ' producto' + (items.length - maxItems === 1 ? '' : 's') + ' más'); mas.type = 'button'; mas.addEventListener('click', function () { detalle(p); }); medio.append(mas); }
    var obs = [p.nota].concat(items.map(function (i) { return i.nota; })).filter(function (x) { return x && !(al && ALERGIA.test(x)); });
    if (obs.length) medio.append(el('div', 'tn-obs', 'Observaciones: ' + obs.join(' · ')));
    t.append(medio); var pie = el('div', 'tn-pie');
    var tot = el('div', 'tn-tot'); tot.append(el('span', null, 'TOTAL'), el('b', null, money(p.total))); pie.append(tot);
    var b = botonPaso(p); if (b) pie.append(b);
    var d = el('button', 'tn-det-btn', 'Detalles y cobro'); d.type = 'button'; d.addEventListener('click', function () { detalle(p); }); pie.append(d); t.append(pie);
    t.addEventListener('click', function (e) { if (!e.target.closest('button')) detalle(p); });
    t._p = p; slot.append(t);
    return slot;
  }

  // Reparte las comandas activas en tendederos de hasta 3; máximo 9 tendederos en pantalla.
  function repartir(activos) {
    var cap = CAPACIDAD, g;
    function armar(c) {
      var r = [];
      EST.forEach(function (e) {
        var l = activos.filter(function (p) { return p.estado === e.k; }).sort(porHora), total = Math.ceil(l.length / c);
        for (var i = 0; i < l.length; i += c) r.push({ e: e, l: l.slice(i, i + c), n: i / c + 1, de: total, cuenta: l.length });
      });
      return r;
    }
    g = armar(cap);
    while (g.length > MAX_TENDEDEROS) g = armar(++cap); // con muchísimos pedidos, más comandas por tendedero y nunca más de 9
    return { g: g, cap: cap };
  }

  function vistaTendedero(main) {
    var rep = repartir(pedidos.filter(activo));
    if (!rep.g.length) { var v = el('div', 'tn-vacio'); v.append(el('div', null, '')); v.firstChild.append(el('b', null, 'Sin pedidos activos'), document.createTextNode('Los pedidos nuevos aparecerán aquí automáticamente.')); main.append(v); return; }
    var n = rep.g.length, filas = Math.ceil(n / 3), cols = Math.ceil(n / filas);
    main.style.setProperty('--cols', cols); main.style.setProperty('--filas', filas);
    var compacto = window.matchMedia('(min-width:1100px)').matches;
    var maxItems = !compacto ? 8 : Math.max(2, (filas === 1 ? 8 : filas === 2 ? 5 : 3) - (rep.cap > 3 ? 1 : 0));
    rep.g.forEach(function (x) {
      var s = el('section', 'tn-tend est-' + x.e.k);
      var h = el('header'); h.append(el('h2', null, x.e.t), el('span', 'tn-num', x.de > 1 ? x.n + '/' + x.de : ''), el('span', 'tn-cnt', String(x.cuenta)));
      var fila = el('div', 'tn-fila'); fila.style.setProperty('--cap', rep.cap);
      x.l.forEach(function (p) { fila.append(ticket(p, maxItems)); });
      s.append(h, el('div', 'tn-barra'), fila); main.append(s);
    });
  }

  /* ---------- Tarjeta compacta (tablero, lista, finalizados) ---------- */
  function tarjeta(p) {
    var c = el('article', 'tn-p est-' + p.estado + (nuevosIds[p.id] ? ' recien' : '')); c.dataset.id = p.id;
    var l1 = el('div', 'l1'), o = origen(p);
    l1.append(el('b', null, folio(p)), el('span', 'tn-tag' + o[1], o[0]), el('span', 'tn-est', NOMBRE[p.estado]));
    var al = alergias(p); if (al) l1.append(el('span', 'tn-tag', '⚠ ALERGIA'));
    var res = el('div', 'res', lugar(p) + ' · ' + hora(p.created_at) + ' · ' + (p.items || []).map(function (i) { return i.cantidad + '× ' + i.nombre; }).join(', '));
    var l3 = el('div', 'l3'); l3.append(el('strong', null, money(p.total)));
    var b = botonPaso(p); if (b) l3.append(b);
    var d = el('button', 'tn-det-btn', 'Detalles'); d.type = 'button'; d.addEventListener('click', function () { detalle(p); }); l3.append(d);
    c.append(l1, res, l3);
    return c;
  }
  function vistaTablero(main) {
    EST.concat([{ k: 'hecho', t: 'ENTREGADOS HOY', c: 'var(--azul)' }]).forEach(function (e) {
      var l = pedidos.filter(function (p) { return e.k === 'hecho' ? p.estado === 'entregado' && esHoy(p.created_at) : p.estado === e.k; }).sort(porHora);
      var col = el('section', 'tn-col'); col.style.setProperty('--c', e.c);
      col.append(el('h2', null, e.t + ' · ' + l.length));
      l.forEach(function (p) { col.append(tarjeta(p)); });
      main.append(col);
    });
  }
  function vistaLista(main) {
    var f = el('div', 'tn-filtros');
    [['activos', 'Activos'], ['nuevo', 'Nuevo'], ['preparando', 'Preparando'], ['listo', 'Listo'], ['entregado', 'Entregado']].forEach(function (x) {
      var b = el('button', null, x[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(filtroLista === x[0]));
      b.addEventListener('click', function () { filtroLista = x[0]; dibujar(); }); f.append(b);
    });
    main.append(f);
    var l = pedidos.filter(function (p) { return filtroLista === 'activos' ? activo(p) : filtroLista === 'entregado' ? p.estado === 'entregado' && esHoy(p.created_at) : p.estado === filtroLista; }).sort(porHora);
    if (!l.length) main.append(el('p', 'tn-vacio', 'Sin pedidos en esta lista.'));
    l.forEach(function (p) { main.append(tarjeta(p)); });
  }

  /* ---------- Ventanas: detalle y finalizados ---------- */
  function detalle(p) {
    var d = $('vt-detalle'), c = el('div', 'tn-det'), o = origen(p), al = alergias(p);
    c.append(el('h2', null, 'Pedido ' + folio(p) + ' · ' + NOMBRE[p.estado]));
    var papel = el('div', 'papel');
    var l1 = el('div', 'tn-cab'); l1.append(el('b', null, lugar(p) + ' · ' + hora(p.created_at)), el('span', 'tn-tag' + o[1], o[0])); papel.append(l1);
    if (p.cliente) papel.append(el('div', 'tn-meta', 'Cliente: ' + p.cliente));
    if (al) papel.append(el('div', 'tn-alergia', '⚠ ALERGIA: ' + al));
    var ul = el('ul'); (p.items || []).forEach(function (i) { var li = el('li', null, i.cantidad + '× ' + i.nombre); if (i.nota) li.append(el('small', null, 'Nota: ' + i.nota)); ul.append(li); }); papel.append(ul);
    if (p.nota && !(al && ALERGIA.test(p.nota))) papel.append(el('div', 'tn-obs', 'Observaciones: ' + p.nota));
    var tot = el('div', 'tn-tot'); tot.append(el('span', null, p.pagado ? 'COBRADO' + (p.metodo ? ' · ' + p.metodo : '') : 'SIN COBRAR'), el('b', null, money(p.total))); papel.append(tot);
    c.append(papel);
    var ac = el('div', 'acciones est-' + p.estado); var b = botonPaso(p); if (b) ac.append(b);
    if (activo(p) && !p.pagado) {
      var sel = el('select'); ['Efectivo', 'Transferencia', 'Tarjeta'].forEach(function (m) { sel.append(new Option(m, m)); });
      var cb = el('button', null, 'Marcar cobrado'); cb.type = 'button'; cb.addEventListener('click', function () { cambiar(p, { pagado: true, metodo: sel.value }, cb); });
      ac.append(sel, cb);
    }
    if (activo(p)) { var can = el('button', null, 'Cancelar pedido'); can.type = 'button'; can.addEventListener('click', function () { if (confirm('¿Cancelar el pedido ' + folio(p) + '?')) cambiar(p, { estado: 'cancelado' }, can); }); ac.append(can); }
    c.append(ac);
    var hist = el('div', 'hist', 'Cargando historial…'); c.append(hist);
    var cerrar = el('button', 'tn-cerrar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', function () { d.close(); }); c.append(cerrar);
    d.innerHTML = ''; d.append(c); d.showModal();
    api('pedidos/' + p.id + '/historial').then(function (rows) {
      hist.textContent = '';
      hist.append(el('b', null, 'Quién cambió el estado'));
      if (!rows.length) hist.append(el('span', null, 'Sin cambios registrados.'));
      rows.forEach(function (r) { hist.append(el('span', null, (r.estado_anterior ? NOMBRE[r.estado_anterior] + ' → ' : 'Recibido como ') + NOMBRE[r.estado_nuevo] + ' · ' + r.usuario + ' · ' + hora(r.created_at))); });
    }).catch(function () { hist.textContent = 'No se pudo cargar el historial.'; });
  }

  function finalizados(fecha) {
    var d = $('vt-final'), c = el('div', 'tn-det');
    c.append(el('h2', null, 'Pedidos finalizados'));
    var fi = el('input'); fi.type = 'date'; fi.value = fecha; fi.max = new Date().toLocaleDateString('sv-SE');
    var lista = el('div', 'tn-listado');
    var cerrar = el('button', 'tn-cerrar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', function () { d.close(); });
    c.append(fi, lista, cerrar); d.innerHTML = ''; d.append(c); if (!d.open) d.showModal();
    function ver() {
      lista.textContent = 'Cargando…';
      api('pedidos?fecha=' + encodeURIComponent(fi.value)).then(function (rows) {
        lista.textContent = '';
        var f = rows.filter(function (p) { return !activo(p); }).sort(porHora);
        if (!f.length) lista.append(el('p', null, 'No hay pedidos finalizados ese día.'));
        f.forEach(function (p) { lista.append(tarjeta(p)); });
      }).catch(function (e) { lista.textContent = e.message; });
    }
    fi.addEventListener('change', ver); ver();
  }

  /* ---------- Dibujo con animación de movimiento ---------- */
  function medir() { var m = {}; document.querySelectorAll('[data-id]').forEach(function (e) { m[e.dataset.id] = e.getBoundingClientRect(); }); return m; }
  function animar(antes, hayAntes) {
    if (!hayAntes || window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    document.querySelectorAll('#vt-tablero [data-id]').forEach(function (e) {
      var a = antes[e.dataset.id], r = e.getBoundingClientRect();
      if (a) {
        var dx = a.left - r.left, dy = a.top - r.top;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
      } else e.animate([{ opacity: 0, transform: 'translateY(-22px)' }, { opacity: 1, transform: 'none' }], { duration: 420 });
    });
  }
  // Si una comanda no cabe en su espacio, se compacta por pasos (nunca scroll): detalles, tamaño, observaciones y productos.
  function cabe(t) { var m = t.querySelector('.tn-medio'); return m.scrollHeight <= m.clientHeight + 1; }
  function ajustar() {
    document.querySelectorAll('.tn-ticket').forEach(function (t) {
      if (cabe(t)) return;
      var det = t.querySelector('.tn-det-btn'); if (det) det.hidden = true; if (cabe(t)) return;
      t.classList.add('mini'); var ac = t.querySelector('.tn-accion'); if (ac) { ac.textContent = ac.dataset.corto; ac.setAttribute('aria-label', ac.dataset.largo); ac.title = ac.dataset.largo; } if (cabe(t)) return;
      var obs = t.querySelector('.tn-obs'); if (obs) obs.hidden = true; if (cabe(t)) return;
      var lis = [].slice.call(t.querySelectorAll('.tn-prod li')), ocultos = 0, mas = t.querySelector('.tn-mas');
      while (!cabe(t) && lis.length - ocultos > 1) {
        lis[lis.length - 1 - ocultos].hidden = true; ocultos++;
        if (!mas) { mas = el('button', 'tn-mas'); mas.type = 'button'; mas.addEventListener('click', function () { detalle(t._p); }); t.querySelector('.tn-prod').after(mas); }
        var n = (t._extra || 0) + ocultos; mas.textContent = '+' + n + ' más'; mas.hidden = false;
      }
      if (!cabe(t)) t.classList.add('recortado'); // se ve un difuminado: toca la comanda para ver todo
    });
  }
  function resumen() {
    var r = $('vt-resumen'); r.textContent = '';
    EST.forEach(function (e) { var n = pedidos.filter(function (p) { return p.estado === e.k; }).length; var c = el('span', 'tn-chip' + (e.amb ? ' amb' : ''), e.t.charAt(0) + e.t.slice(1).toLowerCase() + ' ' + n); c.style.setProperty('--c', e.c); r.append(c); });
    var hoy = pedidos.filter(function (p) { return p.estado === 'entregado' && esHoy(p.created_at); }).length;
    $('vt-hist').textContent = 'Entregados hoy (' + hoy + ')';
    var nuevos = pedidos.filter(function (p) { return p.estado === 'nuevo'; }).length;
    document.title = (nuevos ? '(' + nuevos + ') ' : '') + 'Pedidos · Menü';
    document.querySelectorAll('#vt-vistas button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.vista === vista)); });
  }
  function dibujar() {
    var antes = medir(), main = $('vt-tablero');
    main.innerHTML = ''; main.className = 'tn-main vista-' + vista; main.removeAttribute('style');
    if (vista === 'tablero') vistaTablero(main); else if (vista === 'lista') vistaLista(main); else vistaTendedero(main);
    resumen(); ajustar(); animar(antes, dibujado); dibujado = true;
  }

  function cargar(manual) {
    return api('pedidos').then(function (lista) {
      var hayNuevo = false; nuevosIds = {};
      if (vistos) lista.forEach(function (p) { if (!vistos[p.id]) { hayNuevo = true; nuevosIds[p.id] = 1; } });
      vistos = vistos || {}; lista.forEach(function (p) { vistos[p.id] = 1; });
      if (hayNuevo) pitido();
      var nueva = JSON.stringify(lista.map(function (p) { return [p.id, p.estado, p.pagado, p.metodo]; }));
      var cambio = nueva !== firma; firma = nueva;
      pedidos = lista; ultimo = Date.now(); error(''); $('vt-vivo').classList.add('on');
      if (cambio || manual) dibujar(); // solo se redibuja si algo cambió
    }).catch(function (e) { $('vt-vivo').classList.remove('on'); error(e.message === 'Failed to fetch' ? 'Sin conexión. Reintentando…' : e.message); });
  }

  document.querySelectorAll('#vt-vistas button').forEach(function (b) {
    b.addEventListener('click', function () { vista = b.dataset.vista; try { localStorage.setItem('menus_pedidos_vista', vista); } catch (e) { /* ok */ } dibujar(); });
  });
  $('vt-hist').addEventListener('click', function () { finalizados(new Date().toLocaleDateString('sv-SE')); });
  $('vt-sonido').addEventListener('click', function () { sonido = !sonido; this.textContent = sonido ? '🔔 Sonido activado' : '🔕 Sonido'; if (sonido) pitido(); });
  ['vt-detalle', 'vt-final'].forEach(function (id) { $(id).addEventListener('click', function (e) { if (e.target === this) this.close(); }); });
  var _rz; window.addEventListener('resize', function () { clearTimeout(_rz); _rz = setTimeout(function () { if (pedidos.length) dibujar(); }, 200); });
  setInterval(function () { if (!document.hidden) cargar(); }, 5000);
  setInterval(function () { if (ultimo) $('vt-act').textContent = 'Actualizado hace ' + Math.max(0, Math.round((Date.now() - ultimo) / 1000)) + ' s'; }, 1000);
  setInterval(function () { if (pedidos.length && !$('vt-tablero').contains(document.activeElement) && !$('vt-detalle').open) dibujar(); }, 30000);
  api('me').then(function (me) {
    $('vt-negocio').textContent = me.nombre;
    if (!me.puedeOperar) { error('Tu plan no incluye la gestión de pedidos.'); return; }
    return cargar(true);
  });
})();
