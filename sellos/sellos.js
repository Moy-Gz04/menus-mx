/* Tarjeta de sellos del cliente.
   /sellos/?n=<slug> → unirse (o abrir la tarjeta ya guardada en este celular); /sellos/?t=<token> → la tarjeta. */
(function () {
  var qs = new URLSearchParams(location.search), app = document.getElementById('app');
  var slug = (qs.get('n') || '').toLowerCase(), token = qs.get('t') || '';
  var LLAVE = function (s) { return 'menu-sellos:' + s; };
  var previos = -1, timer = null;
  var ICO = {
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    regalo: '<svg viewBox="0 0 24 24"><rect x="3.5" y="9" width="17" height="11" rx="2"/><path d="M12 9v11M3.5 13h17M12 9S10.5 4 8 4.6C5.8 5.1 6.6 9 12 9zM12 9s1.5-5 4-4.4C18.2 5.1 17.4 9 12 9z"/></svg>',
    apple: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8s2.3-1.3 3.1-2.5c1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 5c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z"/></svg>',
    google: '<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC04" d="M6.4 14a6 6 0 0 1 0-3.9V7.4H3.1a10 10 0 0 0 0 9.1z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4l3.3 2.6C7.2 7.7 9.4 5.9 12 5.9z"/></svg>'
  };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function guardar(s, t) { try { localStorage.setItem(LLAVE(s), t); } catch (e) {} }
  function leer(s) { try { return localStorage.getItem(LLAVE(s)) || ''; } catch (e) { return ''; } }
  function olvidar(s) { try { localStorage.removeItem(LLAVE(s)); } catch (e) {} }
  function pedir(url, op) { return fetch(url, Object.assign({ cache: 'no-store' }, op)).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || 'No se pudo cargar'); e.status = r.status; throw e; } return d; }); }); }
  function pintarColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return;
    var n = parseInt(hex.slice(1), 16), l = [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    var lum = .2126 * l[0] + .7152 * l[1] + .0722 * l[2];
    document.documentElement.style.setProperty('--ac', hex);
    document.documentElement.style.setProperty('--ac-ink', lum > .35 ? '#0A1118' : '#FFFFFF');
  }
  function logo(n, cls) { return n.foto ? '<img class="logo ' + (cls || '') + '" src="' + esc(n.foto) + '" alt="">' : '<div class="logo ' + (cls || '') + '">' + esc((n.nombre || '?').trim().charAt(0).toUpperCase()) + '</div>'; }
  function aviso(titulo, texto) { app.innerHTML = '<div class="marca"><h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p></div>'; }
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var android = /Android/.test(navigator.userAgent);

  /* ---- Unirse ---- */
  function unirse(n) {
    pintarColor(n.acento); document.title = 'Tarjeta de sellos · ' + n.nombre;
    var bolitas = ''; for (var i = 0; i < n.meta; i++) bolitas += '<i></i>';
    app.innerHTML = '<div class="marca">' + logo(n) + '<h1>' + esc(n.nombre) + '</h1><p>Junta ' + n.meta + ' sellos y llévate <b>' + esc(n.premio) + '</b></p></div>'
      + '<div class="promesa" aria-hidden="true">' + bolitas + '</div>'
      + '<form class="unirse" id="f"><input class="campo" name="nombre" placeholder="Tu nombre" autocomplete="given-name" maxlength="40" required aria-label="Tu nombre">'
      + '<button class="btn">Obtener mi tarjeta</button><p class="error" id="err" role="alert"></p></form>';
    document.getElementById('f').onsubmit = function (e) {
      e.preventDefault(); var b = e.submitter || e.target.querySelector('button'); b.disabled = true; document.getElementById('err').textContent = '';
      pedir('/public/sellos/n/' + encodeURIComponent(slug), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: e.target.nombre.value }) })
        .then(function (d) { guardar(slug, d.token); token = d.token; history.replaceState(null, '', '?t=' + d.token); return tarjeta(); })
        .catch(function (x) { document.getElementById('err').textContent = x.message; b.disabled = false; });
    };
  }

  /* ---- Tarjeta ---- */
  function pintar(d) {
    var n = d.negocio, t = d.tarjeta, s = Math.min(t.sellos, t.meta);
    pintarColor(n.acento); document.title = 'Mis sellos · ' + n.nombre; if (n.slug) guardar(n.slug, token);
    var celdas = '';
    for (var i = 0; i < t.meta; i++) {
      var on = i < s, ultimo = i === t.meta - 1, nuevo = on && previos >= 0 && i >= previos;
      celdas += '<span class="sello' + (on ? ' on' : '') + (ultimo && !on ? ' premio' : '') + (nuevo ? ' nuevo' : '') + '" style="animation-delay:' + (nuevo ? (i - previos) * 120 : 0) + 'ms">' + (on ? ICO.check : ultimo ? ICO.regalo : '') + '</span>';
    }
    var cols = t.meta <= 6 ? t.meta : t.meta <= 14 ? Math.ceil(t.meta / 2) : Math.ceil(t.meta / 3);
    var falta = t.meta - s, qr = '';
    try { var g = qrcode(0, 'M'); g.addData(t.codigo.replace('-', '')); g.make(); qr = g.createDataURL(4, 0); } catch (e) {}
    var botones = '';
    var bApple = n.wallet.apple ? '<a class="btn wallet" href="/public/sellos/t/' + token + '/tarjeta.pkpass">' + ICO.apple + 'Agregar a Apple Wallet</a>' : '';
    var bGoogle = n.wallet.google ? '<a class="btn wallet" href="/public/sellos/t/' + token + '/google" target="_blank" rel="noopener">' + ICO.google + 'Agregar a Google Wallet</a>' : '';
    botones = android ? bGoogle + (ios ? bApple : '') : ios ? bApple : bApple + bGoogle;
    if (!botones) botones = '<button type="button" class="btn suave" id="compartir">Guardar enlace de mi tarjeta</button>';
    app.innerHTML = '<article class="tarjeta' + (t.listo ? ' listo' : '') + '"><div class="t-top">' + logo(n) + '<div><b>' + esc(n.nombre) + '</b><small>Tarjeta de sellos</small></div>'
      + '<div class="t-cuenta">' + s + '/' + t.meta + '<small>SELLOS</small></div></div>'
      + '<div class="sellos" style="--cols:' + cols + '">' + celdas + '</div>'
      + '<p class="t-premio">' + (t.listo ? '¡Premio listo! <b>' + esc(n.premio) + '</b>' : 'Te falta' + (falta === 1 ? '' : 'n') + ' ' + falta + ' para <b>' + esc(n.premio) + '</b>') + '</p></article>'
      + '<div class="qr">' + (qr ? '<img src="' + qr + '" alt="Código QR de tu tarjeta">' : '') + '<div><b>' + esc(t.codigo) + '</b><span>' + (t.listo ? 'Muéstralo para canjear tu premio' : 'Muéstralo al pagar para recibir tu sello') + '</span></div></div>'
      + '<div class="acciones">' + botones + '</div>'
      + (n.disponible ? '' : '<p class="nota">Este negocio pausó su tarjeta de sellos.</p>');
    var c = document.getElementById('compartir');
    if (c) c.onclick = function () {
      var url = location.origin + '/sellos/?t=' + token;
      if (navigator.share) navigator.share({ title: 'Mi tarjeta de sellos · ' + n.nombre, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { c.textContent = 'Enlace copiado'; });
    };
    previos = s;
  }
  function tarjeta() {
    return pedir('/public/sellos/t/' + encodeURIComponent(token)).then(function (d) {
      if (previos < 0 || Math.min(d.tarjeta.sellos, d.tarjeta.meta) !== previos || !app.querySelector('.tarjeta')) pintar(d);
      if (!timer) timer = setInterval(function () { if (!document.hidden) tarjeta().catch(function () {}); }, 8000);
    });
  }

  if (token) tarjeta().catch(function (e) { if (e.status === 404 && slug) { olvidar(slug); token = ''; inicio(); } else aviso('No encontramos tu tarjeta', 'Revisa el enlace o pide uno nuevo en el negocio.'); });
  else inicio();
  function inicio() {
    if (!/^[a-z0-9-]{1,80}$/.test(slug)) return aviso('Tarjeta de sellos', 'Escanea el código del negocio para obtener tu tarjeta.');
    var guardado = leer(slug);
    if (guardado) { token = guardado; history.replaceState(null, '', '?t=' + guardado); return tarjeta().catch(function () { olvidar(slug); token = ''; inicio(); }); }
    pedir('/public/sellos/n/' + encodeURIComponent(slug)).then(unirse).catch(function () { aviso('Tarjeta no disponible', 'Este negocio aún no tiene tarjeta de sellos.'); });
  }
})();
