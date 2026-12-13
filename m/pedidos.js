/* Pedidos desde el menú web (plan 4). Se monta sobre el menú público sin tocar menu.js.
   Solo actúa si el servidor responde servicio.pedidosEnLinea = true.
   Botón fijo arriba a la derecha → panel con dos vistas: «Por enviar» (carrito) y «Mi cuenta»
   (todos los pedidos enviados en la visita, su estado y el total acumulado). */
(function () {
  var slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  var mesaQS = new URLSearchParams(location.search).get('mesa') || '';
  var LLAVE = 'menu-cuenta:' + slug, LLAVE_VIEJA = 'menu-pedido:' + slug;
  var VIGENCIA = 12 * 36e5; // la cuenta dura 12 h desde el último pedido
  var PASOS = [['nuevo', 'Pedido confirmado'], ['preparando', 'Preparando tu pedido'], ['listo', '¡Tu pedido está listo!'], ['entregado', 'Pedido entregado']];
  var CORTO = { nuevo: 'Confirmado', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado' };
  var menu = null, mesas = [], carrito = [], cuenta = { t: 0, pedidos: [] };
  var fab, hoja, vista = 'carrito', timer = null, form = { mesa: mesaQS, cliente: '', nota: '' };

  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function boton(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function totalCarrito() { return carrito.reduce(function (s, l) { return s + l.precio * l.cantidad; }, 0); }
  function cantidadCarrito() { return carrito.reduce(function (s, l) { return s + l.cantidad; }, 0); }
  function etiqueta(estado) { if (estado === 'cancelado') return 'Pedido cancelado'; var p = PASOS.filter(function (x) { return x[0] === estado; })[0]; return p ? p[1] : 'Pedido confirmado'; }
  function cerrado(p) { return p.estado === 'entregado' || p.estado === 'cancelado'; }
  function activos() { return cuenta.pedidos.filter(function (p) { return !cerrado(p); }); }
  function totalCuenta() { return cuenta.pedidos.reduce(function (s, p) { return p.estado === 'cancelado' || p.total == null ? s : s + Number(p.total); }, 0); }

  /* ---- Cuenta (localStorage) ---- */
  function leerCuenta() {
    try {
      var c = JSON.parse(localStorage.getItem(LLAVE) || 'null');
      if (c && Array.isArray(c.pedidos) && Date.now() - c.t < VIGENCIA) return c;
      // Seguimiento guardado por la versión anterior (un solo pedido, sin detalle).
      var s = JSON.parse(localStorage.getItem(LLAVE_VIEJA) || 'null');
      localStorage.removeItem(LLAVE_VIEJA);
      if (s && s.seguimiento && Date.now() - s.t < 864e5) return { t: s.t, pedidos: [{ seguimiento: s.seguimiento, folio: s.folio, estado: s.estado, items: [], total: null }] };
    } catch (e) { /* sin almacenamiento */ }
    return { t: 0, pedidos: [] };
  }
  function guardarCuenta() { try { if (cuenta.pedidos.length) localStorage.setItem(LLAVE, JSON.stringify(cuenta)); else localStorage.removeItem(LLAVE); } catch (e) { /* sin almacenamiento */ } }

  /* ---- Seguimiento de los pedidos abiertos ---- */
  function detener() { if (timer) { clearInterval(timer); timer = null; } }
  function consultar() {
    var abiertos = activos();
    if (!abiertos.length) { detener(); return; }
    abiertos.forEach(function (p) {
      fetch('/public/menu/' + encodeURIComponent(slug) + '/pedidos/' + encodeURIComponent(p.seguimiento), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (d) {
          if (d.estado === p.estado && d.folio === p.folio) return;
          p.estado = d.estado; p.folio = d.folio; guardarCuenta(); pintar(true);
        })
        .catch(function (c) { if (c === 404) { cuenta.pedidos = cuenta.pedidos.filter(function (x) { return x !== p; }); guardarCuenta(); pintar(true); } });
    });
  }
  function iniciarSeg() { detener(); if (!activos().length) return; consultar(); timer = setInterval(function () { if (!document.hidden) consultar(); }, 8000); }

  /* ---- Carrito ---- */
  function buscar(catId, itemId) {
    var cat = (menu.categories || []).filter(function (c) { return String(c.id) === catId; })[0];
    if (!cat) return null;
    var it = (cat.items || []).filter(function (i) { return String(i.id) === itemId; })[0];
    return it && !it.hidden ? { cat: cat, it: it } : null;
  }
  function agregar(hit, k) {
    var precios = Array.isArray(hit.it.p) ? hit.it.p : [hit.it.p];
    var nombre = hit.it.n + (hit.cat.sizes && hit.cat.sizes[k] ? ' · ' + hit.cat.sizes[k] : '');
    var clave = hit.cat.id + '|' + hit.it.id + '|' + k;
    var linea = carrito.filter(function (l) { return l.clave === clave; })[0];
    if (linea) { if (linea.cantidad < 50) linea.cantidad++; }
    else carrito.push({ clave: clave, id: String(hit.it.id), tamano: k, nombre: nombre, precio: Number(precios[k]), cantidad: 1, nota: '' });
    pintar();
    if (fab) { fab.classList.remove('salta'); void fab.offsetWidth; fab.classList.add('salta'); }
  }

  // Botones «+» dentro de cada producto visible del menú.
  function decorar() {
    if (!menu) return;
    document.querySelectorAll('li.it[data-edit]:not([data-pedir])').forEach(function (li) {
      var partes = li.getAttribute('data-edit').split(':');
      var hit = buscar(partes[1], partes[2]);
      if (!hit) return;
      li.setAttribute('data-pedir', '1');
      var precios = Array.isArray(hit.it.p) ? hit.it.p : [hit.it.p];
      document.body.classList.add('con-pedidos');
      var celdas = li.querySelectorAll(':scope > .it-p');
      precios.forEach(function (p, k) {
        if (p == null || p === '') return;
        var celda = celdas[Math.min(k, celdas.length - 1)];
        if (!celda) return;
        var conTamano = hit.cat.sizes && hit.cat.sizes[k];
        var b = boton('pedir-mas', '+');
        b.setAttribute('aria-label', 'Agregar ' + hit.it.n + (conTamano ? ' ' + hit.cat.sizes[k] : '') + ' al pedido');
        b.addEventListener('click', function (ev) { ev.stopPropagation(); agregar(hit, k); b.classList.remove('ok'); void b.offsetWidth; b.classList.add('ok'); setTimeout(function () { b.classList.remove('ok'); }, 700); });
        celda.appendChild(b);
      });
    });
  }

  /* ---- Botón fijo y hoja ---- */
  var ICONO = '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
  function montarUI() {
    fab = boton('pedido-fab'); fab.setAttribute('aria-haspopup', 'dialog');
    fab.innerHTML = ICONO + '<span class="pedido-fab-txt">Pedido</span><span class="pedido-fab-n" hidden></span>';
    fab.addEventListener('click', function () { if (hoja.hidden) abrirHoja(); else cerrarHoja(); });
    hoja = el('div', 'pedido-hoja'); hoja.hidden = true; hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-modal', 'true'); hoja.setAttribute('aria-label', 'Tu pedido');
    hoja.addEventListener('click', function (e) { if (e.target === hoja) cerrarHoja(); });
    // Arrastrar sobre el fondo oscuro no mueve el menú de atrás.
    hoja.addEventListener('touchmove', function (e) { if (e.target === hoja) e.preventDefault(); }, { passive: false });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !hoja.hidden) cerrarHoja(); });
    // Teclado del celular: la hoja ocupa solo el área visible y el campo activo queda a la vista.
    hoja.addEventListener('focusin', function (e) { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { hoja.classList.add('escribiendo'); setTimeout(function () { ajustarVista(); e.target.scrollIntoView({ block: 'nearest' }); }, 280); } });
    hoja.addEventListener('focusout', function () { setTimeout(function () { var a = document.activeElement; if (!a || !hoja.contains(a) || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { hoja.classList.remove('escribiendo'); ajustarVista(); } }, 120); });
    if (window.visualViewport) { visualViewport.addEventListener('resize', ajustarVista); visualViewport.addEventListener('scroll', ajustarVista); }
    document.body.append(fab, hoja);
    var pendiente = false;
    window.addEventListener('scroll', function () { if (!pendiente) { pendiente = true; requestAnimationFrame(function () { pendiente = false; colocarFab(); }); } }, { passive: true });
    window.addEventListener('resize', colocarFab);
    colocarFab();
  }
  // El botón nunca tapa la barra de categorías: cuando la barra llega arriba, el botón baja y va justo debajo de ella.
  function colocarFab() {
    var base = parseFloat(getComputedStyle(fab).getPropertyValue('--fab-top')) || 12, top = base;
    var nav = document.querySelector('.nav');
    if (nav) { var r = nav.getBoundingClientRect(); if (r.bottom > 0 && r.top < base + fab.offsetHeight + 8) top = Math.max(base, r.bottom + 10); }
    fab.style.top = top + 'px';
    hoja.style.setProperty('--hoja-top', (top + fab.offsetHeight + 8) + 'px');
  }
  function ajustarVista() {
    if (!hoja || hoja.hidden) return;
    var vv = window.visualViewport;
    hoja.style.top = (vv ? vv.offsetTop : 0) + 'px';
    hoja.style.height = (vv ? vv.height : window.innerHeight) + 'px';
  }

  // soloEstado: cambió el estado de un pedido; no se redibuja el carrito (así no se pierde lo que se está escribiendo).
  function pintar(soloEstado) {
    if (!fab) return;
    var n = cantidadCarrito(), badge = fab.querySelector('.pedido-fab-n'), abiertos = activos().length;
    badge.hidden = !n && !abiertos;
    badge.textContent = n ? String(n) : '';
    badge.classList.toggle('punto', !n && abiertos > 0);
    fab.setAttribute('aria-label', n ? 'Pedido: ' + n + ' artículo' + (n === 1 ? '' : 's') + ', ' + money(totalCarrito()) : cuenta.pedidos.length ? 'Mi cuenta: ' + money(totalCuenta()) : 'Pedido');
    if (!hoja.hidden && !(soloEstado && vista === 'carrito')) renderHoja();
  }

  function abrirHoja() {
    vista = carrito.length || !cuenta.pedidos.length ? 'carrito' : 'cuenta';
    colocarFab(); hoja.hidden = false; fab.classList.add('abierto'); document.documentElement.classList.add('pedido-abierto');
    ajustarVista(); renderHoja();
  }
  function cerrarHoja() {
    if (document.activeElement && hoja.contains(document.activeElement)) document.activeElement.blur();
    hoja.hidden = true; hoja.classList.remove('escribiendo'); fab.classList.remove('abierto'); document.documentElement.classList.remove('pedido-abierto');
  }

  function cabecera() {
    var cab = el('div', 'pedido-cab');
    var tabs = el('div', 'pedido-tabs'); tabs.setAttribute('role', 'tablist');
    [['carrito', 'Por enviar' + (carrito.length ? ' · ' + cantidadCarrito() : '')], ['cuenta', 'Mi cuenta' + (cuenta.pedidos.length ? ' · ' + money(totalCuenta()) : '')]].forEach(function (t) {
      var b = boton('pedido-tab' + (vista === t[0] ? ' activo' : ''), t[1], function () { vista = t[0]; renderHoja(); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(vista === t[0]));
      tabs.append(b);
    });
    cab.append(tabs, boton('pedido-cerrar', 'Cerrar', cerrarHoja));
    return cab;
  }

  function guardarForm() {
    if (hoja._mesa) form.mesa = hoja._mesa.value;
    if (hoja._cliente) form.cliente = hoja._cliente.value;
    if (hoja._nota) form.nota = hoja._nota.value;
  }

  function renderHoja() {
    var foco = document.activeElement && hoja.contains(document.activeElement) ? document.activeElement.getAttribute('data-campo') : null;
    guardarForm();
    hoja._mesa = hoja._cliente = hoja._nota = null;
    hoja.innerHTML = '';
    var panel = el('div', 'pedido-panel');
    panel.append(cabecera());
    if (vista === 'cuenta') renderCuenta(panel); else renderCarrito(panel);
    hoja.append(panel);
    if (foco) { var f = panel.querySelector('[data-campo="' + foco + '"]'); if (f) f.focus({ preventScroll: true }); }
  }

  function renderCarrito(panel) {
    if (!carrito.length) {
      panel.append(el('p', 'pedido-vacio', cuenta.pedidos.length ? 'Agrega más productos con el botón + junto a cada precio.' : 'Tu pedido está vacío. Agrega productos con el botón + junto a cada precio.'));
      return;
    }
    var lista = el('div', 'pedido-lineas');
    carrito.forEach(function (l) {
      var fila = el('div', 'pedido-linea');
      fila.append(el('span', 'pedido-nombre', l.nombre), el('span', 'pedido-precio', money(l.precio * l.cantidad)));
      var ctl = el('div', 'pedido-ctl');
      var menos = boton(null, '−', function () { l.cantidad--; if (l.cantidad < 1) carrito = carrito.filter(function (x) { return x !== l; }); pintar(); }); menos.setAttribute('aria-label', 'Quitar uno');
      var mas = boton(null, '+', function () { if (l.cantidad < 50) { l.cantidad++; pintar(); } }); mas.setAttribute('aria-label', 'Agregar uno');
      ctl.append(menos, el('span', 'pedido-cant', String(l.cantidad)), mas);
      fila.append(ctl);
      lista.append(fila);
    });
    panel.append(lista);
    // Mientras se escribe (teclado abierto) la lista se resume en una línea para que los campos se vean.
    var resumen = el('div', 'pedido-resumen-linea');
    resumen.append(el('span', null, cantidadCarrito() + ' artículo' + (cantidadCarrito() === 1 ? '' : 's')), el('strong', null, money(totalCarrito())));
    panel.append(resumen);

    var campos = el('div', 'pedido-campos');
    var mesaFija = mesaQS && (!mesas.length || mesas.indexOf(mesaQS) >= 0) ? mesaQS : '';
    var anterior = cuenta.pedidos.length ? cuenta.pedidos[cuenta.pedidos.length - 1] : null;
    var etiquetaMesa;
    if (mesaFija) {
      // El QR de la mesa ya dice dónde está el cliente: no se puede cambiar.
      etiquetaMesa = el('div', 'pedido-mesa-fija');
      etiquetaMesa.append(el('span', null, 'Tu mesa'), el('strong', null, mesaFija));
      hoja._mesa = { value: mesaFija };
    } else if (mesas.length) {
      etiquetaMesa = el('label', null, 'Mesa');
      var sel = el('select'); sel.setAttribute('data-campo', 'mesa');
      var valor = form.mesa || (anterior && anterior.mesa) || '';
      sel.append(new Option('Elige tu mesa', ''));
      mesas.forEach(function (m) { sel.append(new Option(/^\d+$/.test(m) ? 'Mesa ' + m : m, m, false, m === valor)); });
      etiquetaMesa.append(sel); hoja._mesa = sel;
    } else {
      etiquetaMesa = el('label', null, 'Mesa');
      var txt = el('input'); txt.type = 'text'; txt.maxLength = 20; txt.value = form.mesa || (anterior && anterior.mesa) || ''; txt.setAttribute('data-campo', 'mesa'); txt.enterKeyHint = 'next';
      etiquetaMesa.append(txt); hoja._mesa = txt;
    }
    var etiquetaCliente = el('label', null, 'Nombre');
    var cli = el('input'); cli.type = 'text'; cli.maxLength = 100; cli.value = form.cliente || (anterior && anterior.cliente) || ''; cli.autocomplete = 'name'; cli.setAttribute('data-campo', 'cliente'); cli.enterKeyHint = 'next';
    etiquetaCliente.append(cli); hoja._cliente = cli;
    var etiquetaNota = el('label', null, 'Notas');
    var nota = el('textarea'); nota.maxLength = 300; nota.rows = 2; nota.value = form.nota; nota.setAttribute('data-campo', 'nota'); nota.placeholder = 'Sin azúcar, leche deslactosada…';
    etiquetaNota.append(nota); hoja._nota = nota;
    campos.append(etiquetaMesa, etiquetaCliente, etiquetaNota);
    panel.append(campos);

    var msg = el('p', 'pedido-msg'); msg.setAttribute('role', 'status');
    panel.append(msg);
    var total = el('div', 'pedido-total'); total.append(el('span', null, 'Este pedido'), el('strong', null, money(totalCarrito())));
    panel.append(total);
    if (cuenta.pedidos.length) {
      var acum = el('div', 'pedido-acum'); acum.append(el('span', null, 'Cuenta con este pedido'), el('span', null, money(totalCuenta() + totalCarrito())));
      panel.append(acum);
    }
    var enviar = boton('pedido-enviar', 'Enviar pedido'); enviar.addEventListener('click', function () { enviarPedido(enviar, msg); });
    panel.append(enviar);
  }

  function renderCuenta(panel) {
    if (!cuenta.pedidos.length) { panel.append(el('p', 'pedido-vacio', 'Aquí verás lo que llevas pedido y cuánto va tu cuenta.')); return; }
    // El pedido abierto más reciente muestra su avance completo.
    var ab = activos(), foco = ab[ab.length - 1];
    if (foco) {
      var cajaEstado = el('div', 'pedido-avance');
      var est = el('p', 'pedido-estado', '#' + foco.folio + ' · ' + etiqueta(foco.estado)); est.setAttribute('role', 'status');
      cajaEstado.append(est);
      var pasos = el('ol', 'pedido-pasos');
      var actual = PASOS.map(function (p) { return p[0]; }).indexOf(foco.estado);
      PASOS.forEach(function (p, i) { var li = el('li', i < actual ? 'hecho' : i === actual ? 'actual' : '', p[1]); if (i === actual) li.setAttribute('aria-current', 'step'); pasos.append(li); });
      cajaEstado.append(pasos);
      panel.append(cajaEstado);
    }
    var lista = el('div', 'pedido-cuenta');
    cuenta.pedidos.slice().reverse().forEach(function (p) {
      var bloque = el('div', 'pedido-bloque' + (p.estado === 'cancelado' ? ' cancelado' : ''));
      var cab = el('div', 'pedido-bloque-cab');
      cab.append(el('span', null, 'Pedido #' + p.folio), el('span', 'pedido-chip ' + (p.estado || 'nuevo'), CORTO[p.estado] || 'Confirmado'));
      bloque.append(cab);
      if (p.items && p.items.length) {
        var ul = el('ul', 'pedido-items');
        p.items.forEach(function (it) {
          var li = el('li');
          li.append(el('span', null, it.cantidad + '× ' + it.nombre), el('span', null, money(it.precio * it.cantidad)));
          ul.append(li);
        });
        bloque.append(ul);
      }
      if (p.total != null) { var sub = el('div', 'pedido-sub'); sub.append(el('span', null, 'Subtotal'), el('span', null, money(p.total))); bloque.append(sub); }
      lista.append(bloque);
    });
    panel.append(lista);
    var total = el('div', 'pedido-total'); total.append(el('span', null, 'Total de la cuenta'), el('strong', null, money(totalCuenta())));
    panel.append(total);
    panel.append(el('p', 'pedido-nota', ab.length ? 'Se actualiza sola. El pago se hace en el negocio.' : 'Gracias por tu visita. El pago se hace en el negocio.'));
    var acciones = el('div', 'pedido-acciones');
    acciones.append(boton('pedido-enviar', 'Pedir algo más', function () { vista = 'carrito'; renderHoja(); }));
    if (!ab.length) acciones.append(boton('pedido-sec', 'Cuenta nueva', function () { cuenta = { t: 0, pedidos: [] }; guardarCuenta(); vista = 'carrito'; pintar(); }));
    panel.append(acciones);
  }

  function enviarPedido(btn, msg) {
    guardarForm();
    var mesa = (hoja._mesa ? hoja._mesa.value : '').trim();
    if (mesas.length && !mesa) { msg.textContent = 'Elige tu mesa para enviar el pedido.'; return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    var lineas = carrito.map(function (l) { return { nombre: l.nombre, precio: l.precio, cantidad: l.cantidad }; });
    var cliente = form.cliente.trim();
    var cuerpo = {
      items: carrito.map(function (l) { return { id: l.id, tamano: l.tamano, cantidad: l.cantidad, nota: l.nota || undefined }; }),
      mesa: mesa || undefined,
      cliente: cliente || undefined,
      nota: form.nota.trim() || undefined
    };
    fetch('/public/menu/' + encodeURIComponent(slug) + '/pedidos', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo)
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.ok) {
          var total = res.d.total != null ? Number(res.d.total) : lineas.reduce(function (s, l) { return s + l.precio * l.cantidad; }, 0);
          cuenta.pedidos.push({ seguimiento: res.d.seguimiento, folio: res.d.folio, estado: res.d.estado || 'nuevo', items: lineas, total: total, mesa: mesa, cliente: cliente });
          cuenta.t = Date.now();
          carrito = []; form.nota = '';
          if (document.activeElement) document.activeElement.blur();
          guardarCuenta(); vista = 'cuenta'; iniciarSeg(); pintar();
        } else {
          msg.textContent = res.d.error || 'No se pudo enviar el pedido. Intenta de nuevo.';
          btn.disabled = false;
        }
      })
      .catch(function () { msg.textContent = 'Sin conexión. Intenta de nuevo.'; btn.disabled = false; });
  }

  function arrancar() {
    montarUI();
    cuenta = leerCuenta();
    iniciarSeg();
    pintar();
    decorar();
    new MutationObserver(decorar).observe(document.getElementById('menu') || document.body, { childList: true, subtree: true });
  }

  fetch('/public/menu/' + encodeURIComponent(slug), { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (doc) {
      if (!doc || !doc.servicio || !doc.servicio.pedidosEnLinea) return;
      menu = doc; mesas = doc.servicio.mesas || [];
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar); else arrancar();
    })
    .catch(function () { /* sin pedidos en línea si falla */ });
})();
