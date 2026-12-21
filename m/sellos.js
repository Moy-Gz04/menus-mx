/* Botón «Mis sellos» en el menú público: solo aparece si el negocio tiene tarjeta de sellos y este celular ya guardó la suya. */
(function () {
  var slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return;
  fetch('/public/sellos/n/' + encodeURIComponent(slug), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
    if (!n) return;
    var guardado = ''; try { guardado = localStorage.getItem('menu-sellos:' + slug) || ''; } catch (e) {}
    if (!guardado) return; // la tarjeta la crea el negocio; el botón solo aparece si este celular ya la tiene
    var a = document.createElement('a');
    a.className = 'sellos-fab'; a.href = '/sellos/?t=' + encodeURIComponent(guardado);
    a.setAttribute('aria-label', 'Mi tarjeta de sellos');
    a.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><circle cx="7.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="16.5" cy="12" r="1.6"/></svg><span>Mis sellos</span>';
    document.body.appendChild(a);
  }).catch(function () {});
})();
