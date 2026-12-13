// Ventana de pedidos: bandeja clara con un botón grande por paso. Se actualiza sola cada 5 s.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var COLS = [
    { k: 'nuevo', t: 'Nuevos', ayuda: 'Acéptalos y empieza a prepararlos.' },
    { k: 'preparando', t: 'Preparando', ayuda: 'Se están haciendo ahora.' },
    { k: 'listo', t: 'Listos', ayuda: 'Llévalos al cliente.' },
    { k: 'hecho', t: 'Entregados hoy', ayuda: 'Ya terminados o cancelados.' }
  ];
  var SIGUIENTE = {
    nuevo: ['preparando', 'Empezar a preparar', 'Nuevo pedido: confírmalo y empieza a prepararlo.'],
    preparando: ['listo', 'Marcar listo', 'Cuando esté terminado, márcalo como listo.'],
    listo: ['entregado', 'Entregado al cliente', 'Llévalo a la mesa o entrégalo y márcalo.']
  };
  var pedidos = [], firma = '', vistos = null, filtro = 'nuevo', ocupado = false, sonido = false, ctx = null, ultimo = 0, nuevosIds = {};

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 }); }
  function hace(d) { var m = Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); return m < 1 ? 'ahora mismo' : m < 60 ? 'hace ' + m + ' min' : 'hace ' + Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
  function hora(d) { return new Date(d).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); }
  function esHoy(d) { return new Date(d).toDateString() === new Date().toDateString(); }
  function error(t) { $('vt-error').hidden = !t; $('vt-error').textContent = t || ''; }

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

  function tarjeta(p) {
    var activo = p.estado === 'nuevo' || p.estado === 'preparando' || p.estado === 'listo';
    var minutos = (Date.now() - new Date(p.created_at)) / 60000;
    var c = el('article', 'vt-card ' + p.estado + (activo && minutos > 15 ? ' urgente' : '') + (nuevosIds[p.id] ? ' recien' : ''));
    var cab = el('div', 'vt-cab');
    cab.append(el('span', 'vt-folio', '#' + p.folio), el('span', 'vt-hora' + (activo && minutos > 15 ? ' tarde' : ''), hora(p.created_at) + ' · ' + hace(p.created_at)));
    c.append(cab);
    var et = el('div', 'vt-etiquetas');
    et.append(el('span', 'vt-et mesa', p.mesa ? 'Mesa ' + p.mesa : 'Sin mesa'));
    et.append(el('span', 'vt-et' + (p.origen === 'web' ? ' web' : ''), p.origen === 'web' ? 'Pedido del menú web' : 'Capturado en el negocio'));
    et.append(el('span', 'vt-et ' + (p.pagado ? 'pago' : 'debe'), p.pagado ? 'Cobrado' + (p.metodo ? ' · ' + p.metodo : '') : 'Sin cobrar'));
    if (p.estado === 'cancelado') et.append(el('span', 'vt-et debe', 'Cancelado'));
    c.append(et);
    if (p.cliente) c.append(el('div', 'vt-ayuda', 'Cliente: ' + p.cliente));
    var ul = el('ul', 'vt-items');
    (p.items || []).forEach(function (i) {
      var li = el('li'); li.append(el('b', null, i.cantidad + '×'));
      var d = el('span', null, i.nombre); if (i.nota) d.append(el('small', null, 'Nota: ' + i.nota));
      li.append(d); ul.append(li);
    });
    c.append(ul);
    if (p.nota) c.append(el('div', 'vt-aviso', 'Nota del pedido: ' + p.nota));
    var tot = el('div', 'vt-total'); tot.append(el('span', null, 'Total'), el('strong', null, money(p.total))); c.append(tot);

    var sig = SIGUIENTE[p.estado];
    if (sig) {
      c.append(el('p', 'vt-ayuda', sig[2]));
      var b = el('button', 'vt-accion', sig[1]); b.type = 'button';
      b.addEventListener('click', function () { cambiar(p, { estado: sig[0] }, b); });
      c.append(b);
    }
    if (activo) {
      var sec = el('div', 'vt-sec');
      if (!p.pagado) {
        var cobro = el('div', 'vt-cobro'), sel = el('select');
        ['Efectivo', 'Transferencia', 'Tarjeta'].forEach(function (m) { sel.append(new Option(m, m)); });
        var cb = el('button', null, 'Marcar cobrado'); cb.type = 'button';
        cb.addEventListener('click', function () { cambiar(p, { pagado: true, metodo: sel.value }, cb); });
        cobro.append(sel, cb); c.append(cobro);
      }
      var can = el('button', null, 'Cancelar pedido'); can.type = 'button';
      can.addEventListener('click', function () { if (confirm('¿Cancelar el pedido #' + p.folio + '?')) cambiar(p, { estado: 'cancelado' }, can); });
      sec.append(can); c.append(sec);
    }
    return c;
  }

  function cambiar(p, cambio, boton) {
    if (ocupado) return; ocupado = true; boton.disabled = true; error('');
    api('pedidos/' + p.id, 'PATCH', cambio).then(function () { return cargar(true); })
      .catch(function (e) { error('No se pudo actualizar el pedido #' + p.folio + ': ' + e.message); })
      .then(function () { ocupado = false; });
  }

  function pintar() {
    var cols = COLS.map(function (c) {
      var lista = pedidos.filter(function (p) { return c.k === 'hecho' ? (p.estado === 'entregado' || p.estado === 'cancelado') && esHoy(p.created_at) : p.estado === c.k; });
      if (c.k !== 'hecho') lista.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
      return { c: c, lista: lista };
    });
    var f = $('vt-filtros'); f.innerHTML = '';
    cols.forEach(function (x) {
      var b = el('button', null, x.c.t + ' (' + x.lista.length + ')'); b.type = 'button';
      b.setAttribute('aria-pressed', String(x.c.k === filtro));
      b.addEventListener('click', function () { filtro = x.c.k; pintar(); });
      f.append(b);
    });
    var t = $('vt-tablero'); t.innerHTML = '';
    cols.forEach(function (x) {
      var col = el('section', 'vt-col'); col.hidden = window.matchMedia('(max-width:760px)').matches && x.c.k !== filtro;
      var h = el('h2', null, x.c.t); h.append(el('span', 'vt-cuenta', String(x.lista.length)));
      col.append(h, el('p', null, x.c.ayuda));
      if (!x.lista.length) col.append(el('p', 'vt-vacio', x.c.k === 'nuevo' ? 'Sin pedidos nuevos. Esperando…' : 'Nada por aquí.'));
      x.lista.forEach(function (p) { col.append(tarjeta(p)); });
      t.append(col);
    });
    document.title = (pedidos.filter(function (p) { return p.estado === 'nuevo'; }).length ? '(' + pedidos.filter(function (p) { return p.estado === 'nuevo'; }).length + ') ' : '') + 'Pedidos · Menü';
  }

  function cargar(manual) {
    return api('pedidos').then(function (lista) {
      var hayNuevo = false;
      nuevosIds = {};
      if (vistos) lista.forEach(function (p) { if (!vistos[p.id]) { hayNuevo = true; nuevosIds[p.id] = 1; } });
      vistos = vistos || {}; lista.forEach(function (p) { vistos[p.id] = 1; });
      if (hayNuevo) { filtro = 'nuevo'; pitido(); }
      var nueva = JSON.stringify(lista.map(function (p) { return [p.id, p.estado, p.pagado, p.metodo]; }));
      var cambio = nueva !== firma; firma = nueva;
      pedidos = lista; ultimo = Date.now(); error('');
      $('vt-vivo').classList.add('on');
      // Solo se redibuja si algo cambió (así no se reinicia lo que el usuario está tocando).
      if (cambio || manual) pintar();
    }).catch(function (e) { $('vt-vivo').classList.remove('on'); error(e.message === 'Failed to fetch' ? 'Sin conexión. Reintentando…' : e.message); });
  }

  $('vt-sonido').addEventListener('click', function () {
    sonido = !sonido; this.textContent = sonido ? '🔔 Sonido activado' : '🔕 Activar sonido';
    if (sonido) { pitido(); }
  });
  setInterval(function () { if (!document.hidden) cargar(); }, 5000);
  setInterval(function () { if (ultimo) $('vt-act').textContent = 'Actualizado hace ' + Math.max(0, Math.round((Date.now() - ultimo) / 1000)) + ' s'; if (pedidos.length && !$('vt-tablero').contains(document.activeElement)) pintar(); }, 30000);
  setInterval(function () { if (ultimo) $('vt-act').textContent = 'Actualizado hace ' + Math.max(0, Math.round((Date.now() - ultimo) / 1000)) + ' s'; }, 1000);
  api('me').then(function (me) {
    $('vt-negocio').textContent = me.nombre;
    if (!me.puedeOperar) { error('Tu plan no incluye la gestión de pedidos.'); return; }
    return cargar();
  });
})();
