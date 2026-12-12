/* Pedidos desde el menú web (plan 4). Se monta sobre el menú público sin tocar menu.js.
   Solo actúa si el servidor responde servicio.pedidosEnLinea = true. */
(function () {
  var slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  var mesaQS = new URLSearchParams(location.search).get('mesa') || '';
  var menu = null, mesas = [], carrito = [], barra, hoja;

  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function totalCarrito() { return carrito.reduce(function (s, l) { return s + l.precio * l.cantidad; }, 0); }
  function cantidadCarrito() { return carrito.reduce(function (s, l) { return s + l.cantidad; }, 0); }

  function buscar(catId, itemId) {
    var cat = (menu.categories || []).filter(function (c) { return String(c.id) === catId; })[0];
    if (!cat) return null;
    var it = (cat.items || []).filter(function (i) { return String(i.id) === itemId; })[0];
    return it && !it.hidden ? { cat: cat, it: it } : null;
  }

  function agregar(hit, k) {
    var precios = Array.isArray(hit.it.p) ? hit.it.p : [hit.it.p];
    var precio = Number(precios[k]);
    var nombre = hit.it.n + (hit.cat.sizes && hit.cat.sizes[k] ? ' · ' + hit.cat.sizes[k] : '');
    var clave = hit.cat.id + '|' + hit.it.id + '|' + k;
    var linea = carrito.filter(function (l) { return l.clave === clave; })[0];
    if (linea) linea.cantidad++;
    else carrito.push({ clave: clave, id: String(hit.it.id), tamano: k, nombre: nombre, precio: precio, cantidad: 1, nota: '' });
    pintar();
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
      var caja = el('span', 'pedir');
      precios.forEach(function (p, k) {
        if (p == null || p === '') return;
        var etiqueta = hit.cat.sizes && hit.cat.sizes[k] ? '+ ' + hit.cat.sizes[k] : '+ Agregar';
        var b = el('button', 'pedir-btn', etiqueta);
        b.type = 'button';
        b.setAttribute('aria-label', 'Agregar ' + hit.it.n + (hit.cat.sizes && hit.cat.sizes[k] ? ' ' + hit.cat.sizes[k] : '') + ' al pedido');
        b.addEventListener('click', function (ev) { ev.stopPropagation(); agregar(hit, k); });
        caja.appendChild(b);
      });
      var nombre = li.querySelector('.it-n');
      if (nombre && caja.childNodes.length) nombre.appendChild(caja);
    });
  }

  function montarUI() {
    barra = el('div', 'pedido-barra'); barra.hidden = true;
    var resumen = el('span', 'pedido-resumen');
    var ver = el('button', 'pedido-ver', 'Ver pedido'); ver.type = 'button';
    ver.addEventListener('click', abrirHoja);
    barra.append(resumen, ver);
    hoja = el('div', 'pedido-hoja'); hoja.hidden = true; hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', 'Tu pedido');
    document.body.append(barra, hoja);
    barra._resumen = resumen;
  }

  function pintar() {
    if (!barra) return;
    barra.hidden = carrito.length === 0;
    barra._resumen.textContent = cantidadCarrito() + ' artículo' + (cantidadCarrito() === 1 ? '' : 's') + ' · ' + money(totalCarrito());
    if (!hoja.hidden) renderHoja();
  }

  function abrirHoja() { hoja.hidden = false; renderHoja(); }
  function cerrarHoja() { hoja.hidden = true; }

  function renderHoja() {
    var mesaValor = hoja._mesa ? hoja._mesa.value : (mesaQS || '');
    var clienteValor = hoja._cliente ? hoja._cliente.value : '';
    var notaValor = hoja._nota ? hoja._nota.value : '';
    hoja.innerHTML = '';
    var panel = el('div', 'pedido-panel');
    var cabecera = el('div', 'pedido-cab');
    cabecera.append(el('h2', null, 'Tu pedido'));
    var cerrar = el('button', 'pedido-cerrar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', cerrarHoja);
    cabecera.append(cerrar);
    panel.append(cabecera);

    if (!carrito.length) panel.append(el('p', 'pedido-vacio', 'Tu pedido está vacío.'));
    carrito.forEach(function (l) {
      var fila = el('div', 'pedido-linea');
      fila.append(el('span', 'pedido-nombre', l.nombre), el('span', 'pedido-precio', money(l.precio * l.cantidad)));
      var ctl = el('div', 'pedido-ctl');
      var menos = el('button', null, '−'); menos.type = 'button'; menos.setAttribute('aria-label', 'Quitar uno');
      menos.addEventListener('click', function () { l.cantidad--; if (l.cantidad < 1) carrito = carrito.filter(function (x) { return x !== l; }); pintar(); });
      var mas = el('button', null, '+'); mas.type = 'button'; mas.setAttribute('aria-label', 'Agregar uno');
      mas.addEventListener('click', function () { if (l.cantidad < 50) { l.cantidad++; pintar(); } });
      ctl.append(menos, el('span', 'pedido-cant', String(l.cantidad)), mas);
      fila.append(ctl);
      panel.append(fila);
    });

    if (carrito.length) {
      var campos = el('div', 'pedido-campos');
      var etiquetaMesa = el('label', null, 'Mesa');
      if (mesas.length) {
        var sel = el('select');
        sel.append(new Option('Elige tu mesa', ''));
        mesas.forEach(function (m) { sel.append(new Option(m, m, false, m === mesaValor)); });
        etiquetaMesa.append(sel); hoja._mesa = sel;
      } else {
        var txt = el('input'); txt.type = 'text'; txt.maxLength = 20; txt.value = mesaValor;
        etiquetaMesa.append(txt); hoja._mesa = txt;
      }
      var etiquetaCliente = el('label', null, 'Nombre');
      var cli = el('input'); cli.type = 'text'; cli.maxLength = 100; cli.value = clienteValor; cli.autocomplete = 'name';
      etiquetaCliente.append(cli); hoja._cliente = cli;
      var etiquetaNota = el('label', null, 'Notas');
      var nota = el('textarea'); nota.maxLength = 300; nota.rows = 2; nota.value = notaValor;
      etiquetaNota.append(nota); hoja._nota = nota;
      campos.append(etiquetaMesa, etiquetaCliente, etiquetaNota);
      panel.append(campos);

      var msg = el('p', 'pedido-msg'); msg.setAttribute('role', 'status');
      panel.append(msg);
      var total = el('div', 'pedido-total'); total.append(el('span', null, 'Total'), el('strong', null, money(totalCarrito())));
      panel.append(total);
      var enviar = el('button', 'pedido-enviar', 'Enviar pedido'); enviar.type = 'button';
      enviar.addEventListener('click', function () { enviarPedido(enviar, msg); });
      panel.append(enviar);
    }
    hoja.append(panel);
  }

  function enviarPedido(boton, msg) {
    var mesa = hoja._mesa ? hoja._mesa.value.trim() : '';
    if (mesas.length && !mesa) { msg.textContent = 'Elige tu mesa para enviar el pedido.'; return; }
    boton.disabled = true; msg.textContent = 'Enviando…';
    var cuerpo = {
      items: carrito.map(function (l) { return { id: l.id, tamano: l.tamano, cantidad: l.cantidad, nota: l.nota || undefined }; }),
      mesa: mesa || undefined,
      cliente: hoja._cliente ? hoja._cliente.value.trim() || undefined : undefined,
      nota: hoja._nota ? hoja._nota.value.trim() || undefined : undefined
    };
    fetch('/public/menu/' + encodeURIComponent(slug) + '/pedidos', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo)
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (res.ok) {
          carrito = [];
          hoja.innerHTML = '';
          var listo = el('div', 'pedido-panel');
          listo.append(el('h2', null, 'Pedido #' + res.d.folio + ' recibido'), el('p', null, 'Te avisamos cuando esté listo.'));
          var cerrar = el('button', 'pedido-enviar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', cerrarHoja);
          listo.append(cerrar); hoja.append(listo);
          pintar();
        } else {
          msg.textContent = res.d.error || 'No se pudo enviar el pedido. Intenta de nuevo.';
          boton.disabled = false;
        }
      })
      .catch(function () { msg.textContent = 'Sin conexión. Intenta de nuevo.'; boton.disabled = false; });
  }

  function arrancar() {
    montarUI();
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
