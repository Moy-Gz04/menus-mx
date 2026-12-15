// Pedidos de cocina: tendedero por mesa (vista principal), tablero y lista, todos con los mismos datos reales.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var EMBED = /[?&]embed=1/.test(location.search);
  if (EMBED) document.body.classList.add('embed');

  /* ---------- Íconos (trazos SVG) ---------- */
  var ICO = {
    hat: 'M6 13a4 4 0 1 1 1-7.8 4.5 4.5 0 0 1 9.9.3A4 4 0 1 1 18 13v6H6z M6 16h12',
    fork: 'M7 3v7a2 2 0 0 0 2 2v9 M5 3v6 M9 3v6 M17 3c-2 1.5-3 4-3 7h3v11',
    hanger: 'M12 6a2 2 0 1 1 2 2c-1 .5-2 1-2 2v1 M3 18l9-7 9 7z',
    grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
    list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
    bell: 'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z M10 21h4',
    expand: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2',
    mesa: 'M4 9h16 M6 9v10 M18 9v10 M8 5h8',
    monitor: 'M3 5h18v11H3z M9 20h6 M12 16v4',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c1-4 4-6 8-6s7 2 8 6',
    play: 'M7 4l13 8-13 8z',
    check: 'M4 12l5 5L20 6',
    warn: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
    chat: 'M4 5h16v11H9l-5 4z',
    history: 'M3 12a9 9 0 1 0 3-6.7 M3 4v5h5 M12 8v4l3 2',
    inbox: 'M3 13l3-8h12l3 8v6H3z M3 13h5l1 3h6l1-3h5',
    x: 'M6 6l12 12 M18 6L6 18',
    cloche: 'M3 18h18 M4 21h16 M5 18a7 7 0 0 1 14 0 M12 8V6 M10 6h4',
    bag: 'M6 8h12l-1 12H7z M9 8V6a3 3 0 0 1 6 0v2',
    timer: 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M12 10v4l2 2 M9 2h6',
    cup: 'M4 8h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M16 10h2a2 2 0 0 1 0 4h-2 M6 21h8',
    doc: 'M6 3h9l3 3v15H6z M9 9h6 M9 13h6 M9 17h4',
    print: 'M7 9V3h10v6 M7 17H4v-7h16v7h-3 M7 14h10v7H7z',
    trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
    done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12l3 3 5-6'
  };
  function ico(nombre, lleno) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico' + (lleno ? ' lleno' : '')); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICO[nombre]); s.appendChild(p); return s;
  }
  document.querySelectorAll('[data-ico]').forEach(function (n) { n.replaceWith(ico(n.dataset.ico)); });

  var EST = [
    { k: 'nuevo', t: 'Nuevo', acc: 'Iniciar preparación', corto: 'Iniciar', sig: 'preparando', ico: 'inbox', ib: 'play', lleno: true },
    { k: 'preparando', t: 'Preparando', acc: 'Marcar listo', corto: 'Listo', sig: 'listo', ico: 'hat', ib: 'check' },
    { k: 'listo', t: 'Listo', acc: 'Entregar pedido', corto: 'Entregar', sig: 'entregado', ico: 'hanger', ib: 'hanger' }
  ];
  var ENTREGADO = { k: 'entregado', t: 'Entregado', ico: 'done' };
  var NOMBRE = { nuevo: 'Nuevo', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado' };
  var COLOR = { nuevo: 'var(--rojo)', preparando: 'var(--ambar)', listo: 'var(--verde)', entregado: 'var(--azul)' };
  var ALERGIA = /alerg|gluten|nuez|nueces|cacahuate|man[ií]\b|marisco|lactosa|cel[ií]ac|intoleran|sin leche/i;
  var pedidos = [], firma = '', vistos = null, ocupado = false, sonido = false, ctx = null, ultimo = 0, nuevosIds = {}, dibujado = false;
  var VISTA_GUARDADA = 'menus_pedidos_vista_v2'; // nueva llave: todos empiezan en el tendedero por mesa
  var vista = 'tendedero', filtroLista = 'activos', mesasNegocio = [], menuFotos = {};
  try { vista = localStorage.getItem(VISTA_GUARDADA) || 'tendedero'; } catch (e) { /* sin almacenamiento */ }
  if (['tendedero', 'tablero', 'lista'].indexOf(vista) < 0) vista = 'tendedero';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function folio(p) { return '#' + p.folio; }
  function hora(d) { return new Date(d).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true }); }
  function minutos(d) { return Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); }
  // 45′ · 2 h 10′ · 1 d 16 h (antes un pedido de ayer salía como «2452′»)
  function transcurrido(d) {
    var m = minutos(d), h = Math.floor(m / 60), dias = Math.floor(h / 24);
    if (m < 60) return m + '′';
    if (h < 24) return h + ' h' + (m % 60 ? ' ' + (m % 60) + '′' : '');
    return dias + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '');
  }
  function esHoy(d) { return new Date(d).toDateString() === new Date().toDateString(); }
  function activo(p) { return EST.some(function (e) { return e.k === p.estado; }); }
  // En el restaurante se paga al final: un pedido entregado sin cobrar todavía se cobra.
  function porCobrar(p) { return !p.pagado && p.estado !== 'cancelado'; }
  function paso(p) { return EST.filter(function (e) { return e.k === p.estado; })[0]; }
  function porHora(a, b) { return new Date(a.created_at) - new Date(b.created_at); }
  function error(t) { $('vt-error').hidden = !t; $('vt-error').textContent = t || ''; }
  function lugar(p) { return p.mesa ? 'Mesa ' + p.mesa : 'Sin mesa'; }
  function etiquetaOrigen(p) {
    var web = p.origen === 'web', t = el('span', 'tn-tag' + (web ? '' : ' man'));
    t.append(ico(web ? 'monitor' : 'user'), document.createTextNode(web ? 'Web' : 'Manual')); return t;
  }
  // Notas que mencionan alergias o intolerancias (se destacan con una advertencia).
  function alergias(p) {
    return [p.nota].concat((p.items || []).map(function (i) { return i.nota; })).filter(function (x) { return x && ALERGIA.test(x); }).join(' · ');
  }
  function avisoAlergia(texto) { var a = el('div', 'tn-alergia'); a.title = texto; a.append(ico('warn'), el('span', null, texto)); return a; }

  function api(path, method, body) {
    return fetch('/negocio-api/' + path, { method: method || 'GET', cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 401) { if (EMBED) error('Tu sesión terminó. Vuelve a iniciar sesión en el panel.'); else location.href = '/negocio/'; return new Promise(function () {}); }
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
    api('pedidos/' + p.id, 'PATCH', cuerpo).then(function () { $('vt-detalle').close(); if ($('vt-final').open && vista === 'tendedero') $('vt-final').close(); return cargar(true); })
      .catch(function (e) { error('No se pudo actualizar el pedido ' + folio(p) + ': ' + e.message); })
      .then(function () { ocupado = false; });
  }
  function botonPaso(p, cls) {
    var s = paso(p), b;
    if (!s) {
      if (p.estado !== 'entregado') return null;
      b = el('button', 'tn-accion hecho'); b.type = 'button'; b.disabled = true; b.append(ico('check'), el('span', 'tx', 'Entregado')); return b;
    }
    b = el('button', cls || 'tn-accion'); b.type = 'button'; b.dataset.corto = s.corto; b.dataset.largo = s.acc;
    b.append(ico(s.ib, s.lleno), el('span', 'tx', s.acc));
    b.addEventListener('click', function () { cambiar(p, { estado: s.sig }, b); });
    return b;
  }

  /* ---------- Comanda (tarjeta de pedido) ---------- */
  function partesNombre(n) { var i = String(n || '').lastIndexOf(' · '); return i > 0 ? [n.slice(0, i), n.slice(i + 3)] : [String(n || ''), '']; }
  function fotoDe(nombre) { var u = menuFotos[partesNombre(nombre)[0].toLowerCase()]; var f = el('div', 'gl-img'); if (u) { var im = el('img'); im.src = u; im.alt = ''; im.loading = 'lazy'; im.onerror = function () { im.remove(); f.append(ico('cup')); }; f.append(im); } else f.append(ico('cup')); return f; }
  function cancelarPedido(p, b) {
    Aviso.confirmar('Sale de la cocina. Si ya estaba cobrado, el cobro se conserva.', { titulo: '¿Cancelar el pedido ' + folio(p) + '?', aceptar: 'Cancelar pedido', cancelar: 'Volver', peligro: true })
      .then(function (ok) { if (ok) cambiar(p, { estado: 'cancelado' }, b); });
  }
  function imprimir(p) {
    var w = window.open('', 'comanda', 'width=380,height=640'); if (!w) { error('Permite las ventanas emergentes para imprimir.'); return; }
    var e = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var filas = (p.items || []).map(function (i) { return '<tr><td>' + e(i.cantidad) + '×</td><td>' + e(i.nombre) + (i.nota ? '<br><i>' + e(i.nota) + '</i>' : '') + '</td><td>' + (i.precio != null ? money(i.precio * i.cantidad) : '') + '</td></tr>'; }).join('');
    w.document.write('<!doctype html><meta charset="utf-8"><title>Pedido ' + e(folio(p)) + '</title><style>body{font:14px/1.35 ui-monospace,Menlo,monospace;width:72mm;margin:8px auto;color:#000}h1{font-size:22px;margin:0 0 4px;text-align:center}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse;margin:10px 0;border-top:1px dashed #000;border-bottom:1px dashed #000}td{padding:4px 2px;vertical-align:top}td:last-child{text-align:right;white-space:nowrap}.t{display:flex;justify-content:space-between;font-weight:700;font-size:16px}@page{margin:4mm}</style>' +
      '<h1>Pedido ' + e(folio(p)) + '</h1><p>' + e($('vt-negocio').textContent) + '</p><p>' + e(lugar(p)) + ' · ' + e(hora(p.created_at)) + (p.cliente ? ' · ' + e(p.cliente) : '') + '</p><table>' + filas + '</table>' + (p.nota ? '<p><b>Nota:</b> ' + e(p.nota) + '</p>' : '') + '<div class="t"><span>Total</span><span>' + money(p.total) + '</span></div>');
    w.document.close(); w.focus(); setTimeout(function () { w.print(); }, 150);
  }
  function ticket(p, maxItems, enMesa) {
    var tarde = activo(p) && p.estado !== 'listo' && minutos(p.created_at) > 15, al = alergias(p), items = p.items || [];
    var slot = el('div', 'tn-slot'); slot.dataset.id = p.id;
    slot.append(el('span', 'tn-clip i'), el('span', 'tn-clip d'));
    var t = el('article', 'tn-ticket gl est-' + p.estado + (tarde ? ' urgente' : '') + (nuevosIds[p.id] ? ' recien' : ''));
    var cab = el('div', 'tn-cab'), ic = el('div', 'gl-ico'), tit = el('div', 'gl-tit');
    ic.append(ico('cloche')); tit.append(el('b', null, 'Pedido ' + folio(p)), etiquetaOrigen(p));
    cab.append(ic, tit, el('span', 'gl-est', NOMBRE[p.estado])); t.append(cab);
    var n = items.reduce(function (s, i) { return s + (Number(i.cantidad) || 0); }, 0);
    var meta = el('div', 'tn-meta gl-strip'), m1 = el('span'), m2 = el('span'), m3 = el('span');
    m1.append(ico('clock'), document.createTextNode(hora(p.created_at)));
    m2.append(ico('bag'), document.createTextNode(n + (n === 1 ? ' artículo' : ' artículos')));
    if (enMesa || !p.mesa) { m3.append(ico('timer'), el('span', tarde ? 'tarde' : null, transcurrido(p.created_at))); } else m3.append(ico('mesa'), document.createTextNode(lugar(p)));
    meta.append(m1, m2, m3); t.append(meta);
    var medio = el('div', 'tn-medio'); if (al) medio.append(avisoAlergia(al));
    var ul = el('ul', 'tn-prod'); t._extra = Math.max(0, items.length - maxItems);
    items.slice(0, maxItems).forEach(function (i) {
      var pn = partesNombre(i.nombre), li = el('li', 'gl-it'), tx = el('div', 'gl-tx');
      tx.append(el('span', 'gl-n', pn[0])); if (pn[1]) tx.append(el('small', null, pn[1]));
      li.append(fotoDe(i.nombre), tx, el('span', 'gl-q', '×' + i.cantidad), el('span', 'gl-p', i.precio != null ? money(i.precio * i.cantidad) : ''));
      ul.append(li);
    });
    medio.append(ul);
    if (items.length > maxItems) { var mas = el('button', 'tn-mas', '+' + (items.length - maxItems) + ' producto' + (items.length - maxItems === 1 ? '' : 's') + ' más'); mas.type = 'button'; mas.addEventListener('click', function () { detalle(p); }); medio.append(mas); }
    var obs = [p.nota].concat(items.map(function (i) { return i.nota; })).filter(function (x) { return x && !(al && ALERGIA.test(x)); });
    if (obs.length) { var o = el('div', 'tn-obs'); o.append(ico('chat'), el('span', null, obs.join(' · '))); medio.append(o); }
    t.append(medio);
    var pie = el('div', 'tn-pie'), tot = el('div', 'tn-tot'); tot.append(el('span', null, 'Total del pedido'), el('b', null, money(p.total))); pie.append(tot);
    var b = botonPaso(p); if (b) pie.append(b);
    if (b && enMesa && b.dataset.corto) { b.setAttribute('aria-label', b.dataset.largo); b.title = b.dataset.largo; }
    var sec = el('div', 'gl-sec');
    var bd = el('button', 'tn-det-btn'); bd.type = 'button'; bd.append(ico('doc'), el('span', null, 'Detalles')); bd.addEventListener('click', function () { detalle(p); });
    var bi = el('button', 'gl-imp'); bi.type = 'button'; bi.append(ico('print'), el('span', null, 'Imprimir')); bi.addEventListener('click', function () { imprimir(p); });
    sec.append(bd, bi);
    if (activo(p)) { var bc = el('button', 'gl-can'); bc.type = 'button'; bc.append(ico('trash'), el('span', null, 'Cancelar')); bc.addEventListener('click', function () { cancelarPedido(p, bc); }); sec.append(bc); }
    pie.append(sec); t.append(pie);
    t.addEventListener('click', function (e) { if (!e.target.closest('button')) detalle(p); });
    t._p = p; slot.append(t);
    return slot;
  }

  /* ---------- Tendedero por mesa: columnas = mesas, filas = estados; todo cabe en la pantalla, sin scroll ---------- */
  // Medidas mínimas de una comanda legible (en px, con su clip y su tubo). Debajo de esto se agrupa en «+N más».
  // FILA_MIN: alto de un tubo con su comanda completa (barra, clips, título y botón).
  var COMANDA_MIN_W = 92, COMANDA_MIN_H = 90, FILA_MIN = 96, COMANDA_IDEAL_W = 120, COMANDA_IDEAL_H = 190;
  function nombreMesa(m) { return /^\d+$/.test(m) ? 'Mesa ' + m : m; }
  function verGrupo(titulo, lista) {
    var d = $('vt-final'), c = el('div', 'tn-det'), l = el('div', 'tn-listado');
    lista.forEach(function (p) { l.append(tarjeta(p)); });
    var cerrar = el('button', 'tn-cerrar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', function () { d.close(); });
    c.append(el('h2', null, titulo), l, cerrar); d.innerHTML = ''; d.append(c); if (!d.open) d.showModal();
  }
  // Elige cuántas comandas por tubo (cap) y cuántos tubos (L) para que las comandas salgan lo más grandes posible.
  function acomodo(n, W, H) {
    var mejor = null;
    for (var L = 1; L <= n; L++) {
      var cap = Math.ceil(n / L), w = W / cap, h = H / L;
      if (w < COMANDA_MIN_W || h < COMANDA_MIN_H) continue;
      var nota = Math.min(w / COMANDA_IDEAL_W, h / COMANDA_IDEAL_H);
      if (!mejor || nota > mejor.nota) mejor = { cap: cap, L: L, nota: nota, caben: n };
    }
    if (mejor) return mejor;
    var capMax = Math.max(1, Math.floor(W / COMANDA_MIN_W)), lMax = Math.max(1, Math.floor(H / COMANDA_MIN_H));
    return { cap: capMax, L: lMax, caben: Math.max(0, capMax * lMax - 1) }; // el último lugar es «+N más»
  }
  var capComun = 1;
  function llenarCelda(celda) {
    var lista = celda._lista, n = lista.length;
    if (!n) { celda.append(el('div', 'tn-barra')); return; }
    var cs = getComputedStyle(celda);
    var W = celda.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var H = celda.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var a = acomodo(n, W, H);
    // Mismo tamaño de comanda en todas las mesas: se usa el reparto más fino de la pantalla si cabe.
    if (capComun > a.cap && a.caben === n) { a = { cap: capComun, L: Math.ceil(n / capComun), caben: n }; }
    var visibles = lista.slice(0, a.caben), resto = lista.slice(a.caben);
    var lineas = Math.max(1, Math.ceil((visibles.length + (resto.length ? 1 : 0)) / a.cap));
    var maxItems = H / lineas > 260 ? 8 : H / lineas > 180 ? 5 : 3;
    for (var k = 0; k < lineas; k++) {
      var t = el('div', 'tn-tubo'), fila = el('div', 'tn-fila'); fila.style.setProperty('--cap', a.cap);
      visibles.slice(k * a.cap, (k + 1) * a.cap).forEach(function (p) { fila.append(ticket(p, maxItems, true)); });
      if (k === lineas - 1 && resto.length) {
        var mas = el('button', 'tn-mz-resto'); mas.type = 'button';
        mas.append(el('b', null, '+' + resto.length), el('span', null, 'más'));
        mas.setAttribute('aria-label', 'Ver ' + resto.length + ' pedidos más de ' + celda.getAttribute('aria-label'));
        mas.addEventListener('click', function () { verGrupo(celda.getAttribute('aria-label'), lista); });
        fila.append(mas);
      }
      t.append(el('div', 'tn-barra'), fila); celda.append(t);
    }
  }
  function vistaTendedero(main) {
    var hoy = pedidos.filter(function (p) { return activo(p) || (p.estado === 'entregado' && esHoy(p.created_at)); });
    var claves = mesasNegocio.slice();
    hoy.forEach(function (p) { if (p.mesa && claves.indexOf(p.mesa) < 0) claves.push(p.mesa); });
    claves.sort(function (a, b) { return a.localeCompare(b, 'es', { numeric: true }); });
    // Solo las mesas con pedidos en curso (nuevo, preparando o listo); entregado = mesa terminada. Si ninguna, se ven todas.
    var ocupadas = function (k) { return hoy.some(function (p) { return (p.mesa || '') === k && activo(p); }); };
    var enUso = claves.filter(ocupadas);
    var cols = (enUso.length || ocupadas('') ? enUso : claves).map(function (m) { return { k: m, t: nombreMesa(m) }; });
    if (ocupadas('') || (!enUso.length && hoy.some(function (p) { return !p.mesa; }))) cols.push({ k: '', t: 'Sin mesa' });
    if (!cols.length) { var v = el('div', 'tn-vacio'), i = el('div'); i.append(el('b', null, 'Sin pedidos activos'), document.createTextNode('Los pedidos nuevos aparecerán aquí automáticamente.')); v.append(i); main.append(v); return; }
    main.style.setProperty('--mesas', cols.length);
    var deMesa = function (k) { return hoy.filter(function (p) { return (p.mesa || '') === k; }); };

    main.append(el('div', 'tn-mz-esq'));
    cols.forEach(function (c) {
      var suyos = deMesa(c.k), activos = suyos.filter(activo).length;
      var cobrar = suyos.filter(porCobrar).reduce(function (s, p) { return s + Number(p.total); }, 0);
      var h = el('header', 'tn-mz-mesa' + (activos ? ' ocupada' : '')), pill = el('div', 'tn-pill');
      pill.append(ico('mesa'), document.createTextNode(c.t));
      if (activos) pill.append(el('span', 'n', String(activos)));
      var info = el('small', null, activos ? (activos === 1 ? '1 activo' : activos + ' activos') : 'Libre');
      if (cobrar) info.append(el('span', 'tn-mz-cobrar', money(cobrar)));
      if (cobrar) info.title = 'Por cobrar ' + money(cobrar);
      h.append(pill, info); main.append(h);
    });

    // Alto de cada fila según lo que trae: las vacías se encogen, «Entregados» ocupa poco y ninguna le quita demasiado a «Nuevo».
    var estados = EST.concat([ENTREGADO]);
    var filas = estados.map(function (e) {
      var tubos = Math.max.apply(null, cols.map(function (c) { return Math.ceil(deMesa(c.k).filter(function (p) { return p.estado === e.k; }).length / 2); }));
      if (!tubos) return 'minmax(52px,.2fr)';
      var w = e.k === 'entregado' ? 0.7 : (tubos > 1 ? 1.4 : 1) + (e.k === 'nuevo' ? 0.3 : 0); // lo nuevo es lo primero que cocina lee
      return 'minmax(' + FILA_MIN + 'px,' + w + 'fr)'; // nunca más bajo que una comanda completa
    });
    main.style.gridTemplateRows = 'auto ' + filas.join(' ');

    var celdas = [];
    estados.forEach(function (e) {
      var enEstado = hoy.filter(function (p) { return p.estado === e.k; }).length;
      var fila = el('div', 'tn-mz-est est-' + e.k), etq = el('div', 'tn-pill');
      etq.append(ico(e.ico, e.lleno), el('span', 't', e.k === 'entregado' ? 'Entregados' : e.t), el('span', 'n', String(enEstado)));
      fila.append(etq); main.append(fila);
      cols.forEach(function (c) {
        var l = deMesa(c.k).filter(function (p) { return p.estado === e.k; });
        l.sort(e.k === 'entregado' ? function (a, b) { return new Date(b.updated_at) - new Date(a.updated_at); } : porHora);
        var celda = el('section', 'tn-tend tn-mz-celda est-' + e.k + (l.length ? '' : ' vacia'));
        celda.setAttribute('aria-label', c.t + ' · ' + e.t);
        celda._lista = l; celdas.push(celda); main.append(celda);
      });
    });
    // Primero se arma la cuadrícula vacía; ya con medidas reales, cada celda acomoda sus comandas.
    capComun = 1;
    celdas.forEach(function (c) { var n = c._lista.length; if (!n) return; var cs = getComputedStyle(c);
      var W = c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), H = c.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      var a = acomodo(n, W, H); if (a.cap > capComun) capComun = a.cap; });
    celdas.forEach(llenarCelda);
  }

  /* ---------- Tarjeta compacta (tablero, lista, finalizados) ---------- */
  function tarjeta(p) {
    var c = el('article', 'tn-p est-' + p.estado + (nuevosIds[p.id] ? ' recien' : '')); c.dataset.id = p.id;
    var l1 = el('div', 'l1');
    l1.append(el('b', null, folio(p)), etiquetaOrigen(p), el('span', 'tn-est', NOMBRE[p.estado]));
    var al = alergias(p); if (al) { var a = el('span', 'tn-tag'); a.style.background = '#b91c1c'; a.append(ico('warn'), document.createTextNode('Alergia')); l1.append(a); }
    var res = el('div', 'res', lugar(p) + ' · ' + hora(p.created_at) + ' · ' + (p.items || []).map(function (i) { return i.cantidad + ' × ' + i.nombre; }).join(', '));
    var l3 = el('div', 'l3'); l3.append(el('strong', null, 'Total: ' + money(p.total)));
    var b = botonPaso(p); if (b) l3.append(b);
    var d = el('button', 'tn-det-btn', 'Detalles'); d.type = 'button'; d.addEventListener('click', function () { detalle(p); }); l3.append(d);
    c.append(l1, res, l3);
    return c;
  }
  function vistaTablero(main) {
    EST.concat([ENTREGADO]).forEach(function (e) {
      var l = pedidos.filter(function (p) { return e.k === 'entregado' ? p.estado === 'entregado' && esHoy(p.created_at) : p.estado === e.k; }).sort(porHora);
      var col = el('section', 'tn-col'), h = el('h2'); col.style.setProperty('--c', COLOR[e.k]);
      h.append(ico(e.ico, e.lleno), document.createTextNode(e.t + ' · ' + l.length)); col.append(h);
      l.forEach(function (p) { col.append(ticket(p, 99, false)); });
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
    var d = $('vt-detalle'), al = alergias(p), c = el('div', 'tn-det dv');
    d.classList.add('dv-dlg');
    var cab = el('header', 'dv-cab est-' + p.estado), h = el('h2'); h.append(el('small', null, 'Pedido'), document.createTextNode(folio(p)));
    var x = el('button', 'dv-x'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.append(ico('x')); x.addEventListener('click', function () { d.close(); });
    cab.append(h, el('span', 'dv-est', NOMBRE[p.estado]), x); c.append(cab);
    var cu = el('div', 'dv-cuerpo');
    var datos = el('div', 'dv-datos');
    function dato(i, t) { var s = el('span', 'dv-dato'); s.append(ico(i), document.createTextNode(t)); datos.append(s); }
    dato('mesa', lugar(p)); dato('clock', hora(p.created_at)); if (p.cliente) dato('user', p.cliente); datos.append(etiquetaOrigen(p));
    cu.append(datos);
    if (al) cu.append(avisoAlergia(al));
    var caja = el('div', 'dv-caja'), ul = el('ul', 'dv-prod');
    (p.items || []).forEach(function (i) { var li = el('li'), n = el('div', 'dv-n', i.nombre); if (i.nota) n.append(el('small', null, i.nota)); li.append(el('span', 'dv-q', i.cantidad + '×'), n); ul.append(li); });
    caja.append(ul);
    if (p.nota && !(al && ALERGIA.test(p.nota))) { var ob = el('div', 'dv-obs'); ob.append(ico('chat'), el('span', null, p.nota)); caja.append(ob); }
    var tot = el('div', 'dv-total'); tot.append(el('span', 'dv-pago' + (p.pagado ? ' ok' : ''), p.pagado ? 'Cobrado' + (p.metodo ? ' · ' + p.metodo : '') : 'Sin cobrar'), el('b', null, money(p.total)));
    caja.append(tot); cu.append(caja);
    var ac = el('div', 'dv-acc est-' + p.estado), b = paso(p) ? botonPaso(p) : null; if (b) ac.append(b);
    if (porCobrar(p)) {
      var fila = el('div', 'dv-cobro'), sel = el('select'); sel.setAttribute('aria-label', 'Método de pago');
      ['Efectivo', 'Transferencia', 'Tarjeta'].forEach(function (m) { sel.append(new Option(m, m)); });
      var cb = el('button'); cb.type = 'button'; cb.append(ico('check'), el('span', null, 'Marcar cobrado')); cb.addEventListener('click', function () { cambiar(p, { pagado: true, metodo: sel.value }, cb); });
      fila.append(sel, cb); ac.append(fila);
    }
    if (activo(p)) { var can = el('button', 'dv-cancel', 'Cancelar pedido'); can.type = 'button'; can.addEventListener('click', function () { Aviso.confirmar('Sale de la cocina. Si ya estaba cobrado, el cobro se conserva.', { titulo: '¿Cancelar el pedido ' + folio(p) + '?', aceptar: 'Cancelar pedido', cancelar: 'Volver', peligro: true }).then(function (ok) { if (ok) cambiar(p, { estado: 'cancelado' }, can); }); }); ac.append(can); }
    if (ac.childNodes.length) cu.append(ac);
    var hist = el('section', 'dv-hist'), ol = el('ol'); hist.append(el('h3', null, 'Historial'), ol); ol.append(el('li', 'vacio', 'Cargando…')); cu.append(hist);
    c.append(cu);
    d.innerHTML = ''; d.append(c); d.showModal();
    api('pedidos/' + p.id + '/historial').then(function (rows) {
      ol.textContent = '';
      if (!rows.length) ol.append(el('li', 'vacio', 'Sin cambios registrados.'));
      rows.forEach(function (r) {
        var li = el('li'); li.style.setProperty('--c', COLOR[r.estado_nuevo] || 'var(--k-texto-4)');
        var q = el('div'); q.append(el('b', null, r.estado_anterior ? NOMBRE[r.estado_nuevo] : 'Recibido'), document.createTextNode(' · ' + (r.usuario === 'cliente web' ? 'cliente web' : r.usuario)));
        li.append(q, el('span', null, hora(r.created_at))); ol.append(li);
      });
    }).catch(function () { ol.textContent = ''; ol.append(el('li', 'vacio', 'No se pudo cargar el historial.')); });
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
      var sec = t.querySelector('.gl-sec'); if (sec) sec.classList.add('solo-ico'); if (cabe(t)) return;
      t.classList.add('sin-foto'); if (cabe(t)) return;
      if (sec) sec.hidden = true; if (cabe(t)) return;
      t.classList.add('mini');
      var ac = t.querySelector('.tn-accion:not(.hecho)');
      if (ac) { ac.querySelector('.tx').textContent = ac.dataset.corto; ac.setAttribute('aria-label', ac.dataset.largo); ac.title = ac.dataset.largo; }
      if (cabe(t)) return;
      var obs = t.querySelector('.tn-obs'); if (obs) obs.hidden = true; if (cabe(t)) return;
      // En el tendedero por mesa, antes que los productos se esconde la hora (sigue en Detalles; las tardías conservan su borde rojo).
      var meta = t.closest('.tn-mz-celda') && t.querySelector('.tn-meta'); if (meta) { meta.hidden = true; if (cabe(t)) return; }
      var lis = [].slice.call(t.querySelectorAll('.tn-prod li')), ocultos = 0, mas = t.querySelector('.tn-mas');
      while (!cabe(t) && lis.length - ocultos > 1) {
        lis[lis.length - 1 - ocultos].hidden = true; ocultos++;
        if (!mas) { mas = el('button', 'tn-mas'); mas.type = 'button'; mas.addEventListener('click', function () { detalle(t._p); }); t.querySelector('.tn-prod').after(mas); }
        mas.textContent = '+' + ((t._extra || 0) + ocultos) + ' más'; mas.hidden = false;
      }
      if (!cabe(t)) t.classList.add('recortado'); // se ve un difuminado: toca la comanda para ver todo
    });
  }
  function resumen() {
    var nuevos = pedidos.filter(function (p) { return p.estado === 'nuevo'; }).length, b = $('vt-badge');
    b.hidden = !nuevos; b.textContent = nuevos;
    document.title = (nuevos ? '(' + nuevos + ') ' : '') + 'Pedidos · Menü';
    document.querySelectorAll('#vt-vistas button').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.vista === vista)); });
  }
  function dibujar() {
    var antes = medir(), main = $('vt-tablero');
    main.innerHTML = ''; main.className = 'tn-main vista-' + vista; main.removeAttribute('style');
    document.body.classList.toggle('v-tendedero', vista === 'tendedero');
    if (vista === 'tablero') vistaTablero(main); else if (vista === 'lista') vistaLista(main); else vistaTendedero(main);
    resumen(); ajustar(); animar(antes, dibujado); dibujado = true;
  }

  function vivo(si) { var v = $('vt-vivo'); v.classList.toggle('on', si); v.querySelector('em').textContent = si ? 'En tiempo real' : 'Sin conexión'; }
  function cargar(manual) {
    return api('pedidos').then(function (lista) {
      var hayNuevo = false; nuevosIds = {};
      if (vistos) lista.forEach(function (p) { if (!vistos[p.id]) { hayNuevo = true; nuevosIds[p.id] = 1; } });
      vistos = vistos || {}; lista.forEach(function (p) { vistos[p.id] = 1; });
      if (hayNuevo) pitido();
      var nueva = JSON.stringify(lista.map(function (p) { return [p.id, p.estado, p.pagado, p.metodo]; }));
      var cambio = nueva !== firma; firma = nueva;
      pedidos = lista; ultimo = Date.now(); error(''); vivo(true);
      if (cambio || manual) dibujar(); // solo se redibuja si algo cambió
    }).catch(function (e) { vivo(false); error(e.message === 'Failed to fetch' ? 'Sin conexión. Reintentando…' : e.message); });
  }

  function reloj() {
    var n = new Date();
    $('vt-hora').textContent = n.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true });
    $('vt-fecha').textContent = n.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
  }

  document.querySelectorAll('#vt-vistas button').forEach(function (b) {
    b.addEventListener('click', function () { vista = b.dataset.vista; try { localStorage.setItem(VISTA_GUARDADA, vista); } catch (e) { /* ok */ } dibujar(); });
  });
  $('vt-hist').addEventListener('click', function () { finalizados(new Date().toLocaleDateString('sv-SE')); });
  $('vt-sonido').addEventListener('click', function () {
    sonido = !sonido; this.setAttribute('aria-pressed', String(sonido));
    this.title = 'Sonido de pedidos nuevos (' + (sonido ? 'activado' : 'apagado') + ')'; if (sonido) pitido();
  });
  $('vt-pantalla').addEventListener('click', function () { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () { /* no permitido */ }); });
  ['vt-detalle', 'vt-final'].forEach(function (id) { $(id).addEventListener('click', function (e) { if (e.target === this) this.close(); }); });
  var _rz; window.addEventListener('resize', function () { clearTimeout(_rz); _rz = setTimeout(function () { if (pedidos.length) dibujar(); }, 200); });
  setInterval(function () { if (!document.hidden) cargar(); }, 5000);
  setInterval(function () { if (ultimo && Date.now() - ultimo > 15000) vivo(false); reloj(); }, 1000);
  setInterval(function () { if (pedidos.length && !$('vt-tablero').contains(document.activeElement) && !$('vt-detalle').open) dibujar(); }, 30000);
  reloj(); resumen();
  api('me').then(function (me) {
    $('vt-negocio').textContent = me.nombre;
    if (window.Paleta) Paleta.aplicar(me.paleta);
    mesasNegocio = Array.isArray(me.mesas) ? me.mesas.map(String) : [];
    if (!me.puedeOperar) { error('Tu plan no incluye la gestión de pedidos.'); return; }
    api('menu').then(function (m) {
      var base = new URL(me.menuUrl || '/', location.origin);
      (m && m.categories || []).forEach(function (c) { (c.items || []).forEach(function (i) { if (i.img && i.n) { try { menuFotos[String(i.n).toLowerCase()] = new URL(i.img, base).href; } catch (e) { /* ok */ } } }); });
      if (Object.keys(menuFotos).length && pedidos.length) dibujar();
    }).catch(function () { /* sin fotos */ });
    return cargar(true);
  });
})();
