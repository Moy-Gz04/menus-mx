/* Pedidos desde el menú web (plan 4). Se monta sobre el menú público sin tocar menu.js.
   Solo actúa si el servidor responde servicio.pedidosEnLinea = true.
   Después de pedir, el cliente ve el estado de su pedido (se actualiza solo). */
(function () {
  var slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  var mesaQS = new URLSearchParams(location.search).get('mesa') || '';
  var LLAVE = 'menu-pedido:' + slug;
  var PASOS = [['nuevo', 'Pedido confirmado'], ['preparando', 'Preparando tu pedido'], ['listo', '¡Tu pedido está listo!'], ['entregado', 'Pedido entregado']];
  var menu = null, mesas = [], carrito = [], barra, hoja, vista = 'carrito', seg = null, timer = null;

  function money(n) { return '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function totalCarrito() { return carrito.reduce(function (s, l) { return s + l.precio * l.cantidad; }, 0); }
  function cantidadCarrito() { return carrito.reduce(function (s, l) { return s + l.cantidad; }, 0); }
  function etiqueta(estado) { if (estado === 'cancelado') return 'Pedido cancelado'; var p = PASOS.filter(function (x) { return x[0] === estado; })[0]; return p ? p[1] : 'Pedido confirmado'; }
  function terminado() { return seg && (seg.estado === 'entregado' || seg.estado === 'cancelado'); }

  /* ---- Seguimiento ---- */
  function leerSeg() { try { var s = JSON.parse(localStorage.getItem(LLAVE) || 'null'); return s && s.seguimiento && Date.now() - s.t < 864e5 ? s : null; } catch (e) { return null; } }
  function guardarSeg() { try { if (seg) localStorage.setItem(LLAVE, JSON.stringify(seg)); else localStorage.removeItem(LLAVE); } catch (e) { /* sin almacenamiento */ } }
  function detener() { if (timer) { clearInterval(timer); timer = null; } }
  function consultar() {
    if (!seg) return;
    fetch('/public/menu/' + encodeURIComponent(slug) + '/pedidos/' + encodeURIComponent(seg.seguimiento), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) { seg.estado = d.estado; seg.folio = d.folio; guardarSeg(); if (terminado()) detener(); pintar(); })
      .catch(function (c) { if (c === 404) { seg = null; guardarSeg(); detener(); vista = 'carrito'; pintar(); } });
  }
  function iniciarSeg() { detener(); if (!seg || terminado()) return; consultar(); timer = setInterval(function () { if (!document.hidden) consultar(); }, 8000); }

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
    if (linea) linea.cantidad++;
    else carrito.push({ clave: clave, id: String(hit.it.id), tamano: k, nombre: nombre, precio: Number(precios[k]), cantidad: 1, nota: '' });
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
      document.body.classList.add('con-pedidos');
      var celdas = li.querySelectorAll(':scope > .it-p');
      precios.forEach(function (p, k) {
        if (p == null || p === '') return;
        var celda = celdas[Math.min(k, celdas.length - 1)];
        if (!celda) return;
        var conTamano = hit.cat.sizes && hit.cat.sizes[k];
        var b = el('button', 'pedir-mas', '+');
        b.type = 'button';
        b.setAttribute('aria-label', 'Agregar ' + hit.it.n + (conTamano ? ' ' + hit.cat.sizes[k] : '') + ' al pedido');
        b.addEventListener('click', function (ev) { ev.stopPropagation(); agregar(hit, k); b.classList.remove('ok'); void b.offsetWidth; b.classList.add('ok'); setTimeout(function () { b.classList.remove('ok'); }, 700); });
        celda.appendChild(b);
      });
    });
  }

  function montarUI() {
    barra = el('div', 'pedido-barra'); barra.hidden = true;
    barra._resumen = el('span', 'pedido-resumen');
    var ver = el('button', 'pedido-ver', 'Ver pedido'); ver.type = 'button';
    ver.addEventListener('click', abrirHoja);
    barra._ver = ver;
    barra.append(barra._resumen, ver);
    hoja = el('div', 'pedido-hoja'); hoja.hidden = true; hoja.setAttribute('role', 'dialog'); hoja.setAttribute('aria-label', 'Tu pedido');
    document.body.append(barra, hoja);
  }

  function pintar() {
    if (!barra) return;
    barra.hidden = carrito.length === 0 && !seg;
    if (carrito.length) {
      barra._resumen.textContent = cantidadCarrito() + ' artículo' + (cantidadCarrito() === 1 ? '' : 's') + ' · ' + money(totalCarrito());
      barra._ver.textContent = 'Ver pedido';
    } else if (seg) {
      barra._resumen.textContent = '#' + seg.folio + ' · ' + etiqueta(seg.estado);
      barra._ver.textContent = 'Ver estado';
    }
    if (!hoja.hidden) renderHoja();
  }

  function abrirHoja() { vista = carrito.length || !seg ? 'carrito' : 'seguimiento'; hoja.hidden = false; renderHoja(); }
  function cerrarHoja() { hoja.hidden = true; }

  function cabecera(titulo) {
    var cab = el('div', 'pedido-cab');
    cab.append(el('h2', null, titulo));
    var cerrar = el('button', 'pedido-cerrar', 'Cerrar'); cerrar.type = 'button'; cerrar.addEventListener('click', cerrarHoja);
    cab.append(cerrar);
    return cab;
  }

  function renderSeguimiento() {
    hoja.innerHTML = '';
    var panel = el('div', 'pedido-panel');
    panel.append(cabecera('Pedido #' + seg.folio));
    var estado = el('p', 'pedido-estado', etiqueta(seg.estado)); estado.setAttribute('role', 'status');
    panel.append(estado);
    if (seg.estado !== 'cancelado') {
      var lista = el('ol', 'pedido-pasos');
      var actual = PASOS.map(function (p) { return p[0]; }).indexOf(seg.estado);
      PASOS.forEach(function (p, i) {
        var li = el('li', i < actual ? 'hecho' : i === actual ? 'actual' : '', p[1]);
        if (i === actual) li.setAttribute('aria-current', 'step');
        lista.append(li);
      });
      panel.append(lista);
    }
    panel.append(el('p', 'pedido-nota', terminado() ? 'Gracias por tu visita.' : 'Esta pantalla se actualiza sola. Puedes cerrarla y volver a abrirla desde la barra.'));
    if (terminado()) {
      var otro = el('button', 'pedido-enviar', 'Hacer otro pedido'); otro.type = 'button';
      otro.addEventListener('click', function () { seg = null; guardarSeg(); vista = 'carrito'; cerrarHoja(); pintar(); });
      panel.append(otro);
    }
    hoja.append(panel);
  }

  function renderHoja() {
    if (vista === 'seguimiento' && seg) return renderSeguimiento();
    var mesaValor = hoja._mesa ? hoja._mesa.value : (mesaQS || '');
    var clienteValor = hoja._cliente ? hoja._cliente.value : '';
    var notaValor = hoja._nota ? hoja._nota.value : '';
    hoja.innerHTML = '';
    var panel = el('div', 'pedido-panel');
    panel.append(cabecera('Tu pedido'));
    if (seg) {
      var previo = el('button', 'pedido-previo', 'Ver estado de mi pedido #' + seg.folio + ' · ' + etiqueta(seg.estado)); previo.type = 'button';
      previo.addEventListener('click', function () { vista = 'seguimiento'; renderHoja(); });
      panel.append(previo);
    }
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
      var mesaFija = mesaQS && (!mesas.length || mesas.indexOf(mesaQS) >= 0) ? mesaQS : '';
      if (mesaFija) {
        // El QR de la mesa ya dice dónde está el cliente: no se puede cambiar.
        etiquetaMesa = el('div', 'pedido-mesa-fija');
        etiquetaMesa.append(el('span', null, 'Tu mesa'), el('strong', null, mesaFija));
        hoja._mesa = { value: mesaFija };
      } else if (mesas.length) {
        var sel = el('select');
        sel.append(new Option('Elige tu mesa', ''));
        mesas.forEach(function (m) { sel.append(new Option(/^\d+$/.test(m) ? 'Mesa ' + m : m, m, false, m === mesaValor)); });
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
          seg = { seguimiento: res.d.seguimiento, folio: res.d.folio, estado: res.d.estado || 'nuevo', t: Date.now() };
          guardarSeg(); vista = 'seguimiento'; iniciarSeg(); pintar();
        } else {
          msg.textContent = res.d.error || 'No se pudo enviar el pedido. Intenta de nuevo.';
          boton.disabled = false;
        }
      })
      .catch(function () { msg.textContent = 'Sin conexión. Intenta de nuevo.'; boton.disabled = false; });
  }

  function arrancar() {
    montarUI();
    seg = leerSeg();
    if (seg) iniciarSeg();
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
