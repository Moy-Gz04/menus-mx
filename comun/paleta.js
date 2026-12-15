/* Paleta de marca por empresa: el admin la elige y el panel y la cocina del negocio se pintan con ella.
   Guarda la última paleta en el navegador para pintar antes de que responda el servidor. */
(function () {
  var GUARDADA = 'menus_paleta_v1';
  var PRESETS = [
    { id: 'oceano', nombre: 'Predeterminada', acento: '#38BDF8', secundario: '#FFC53D' },
    { id: 'tomate', nombre: 'Tomate', acento: '#FF6B4A', secundario: '#FFD166' },
    { id: 'chile', nombre: 'Chile', acento: '#E63946', secundario: '#F4A261' },
    { id: 'aguacate', nombre: 'Aguacate', acento: '#7CC461', secundario: '#F2D35B' },
    { id: 'menta', nombre: 'Menta', acento: '#2EC4B6', secundario: '#FF9F1C' },
    { id: 'cafe', nombre: 'Café', acento: '#C98B56', secundario: '#EBCB8B' },
    { id: 'jamaica', nombre: 'Jamaica', acento: '#D6336C', secundario: '#FFB3C7' },
    { id: 'uva', nombre: 'Uva', acento: '#9B6DFF', secundario: '#5EEAD4' }
  ];
  var HEX = /^#[0-9a-f]{6}$/i;

  function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('').toUpperCase(); }
  function mezclar(a, b, t) { var x = rgb(a), y = rgb(b); return hex(x.map(function (v, i) { return v + (y[i] - v) * t; })); }
  function luz(h) {
    var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contraste(a, b) { var x = luz(a), y = luz(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // Aclara u oscurece el color hasta que se lea sobre el fondo, sin perder su tono.
  function legible(color, fondo, minimo, hacia) {
    var c = color;
    for (var i = 1; i <= 12 && contraste(c, fondo) < minimo; i++) c = mezclar(color, hacia, i / 14);
    return c;
  }
  function tinta(color) { return contraste(color, '#FFFFFF') >= contraste(color, '#0A1118') ? '#FFFFFF' : '#0A1118'; }
  function suave(color, a) { var c = rgb(color); return 'rgba(' + c.join(',') + ',' + a + ')'; }

  function normalizar(p) {
    if (!p || typeof p !== 'object') return null;
    var base = PRESETS.filter(function (x) { return x.id === p.id; })[0];
    var acento = HEX.test(p.acento) ? p.acento.toUpperCase() : base && base.acento;
    var secundario = HEX.test(p.secundario) ? p.secundario.toUpperCase() : base && base.secundario;
    return acento && secundario ? { id: base ? p.id : 'propia', acento: acento, secundario: secundario } : null;
  }

  function variables(p) {
    var oscuro = legible(p.acento, '#0E1218', 4.5, '#FFFFFF'), claro = legible(p.acento, '#F7F2E4', 4.5, '#0A1118');
    var oro = legible(p.secundario, '#0E1218', 3, '#FFFFFF'), oroClaro = legible(p.secundario, '#F7F2E4', 3, '#0A1118');
    var crudo = { '--tinte': p.acento, '--tinte-claro': mezclar(p.acento, '#FFFFFF', 0.35), '--tinte-2': p.secundario, '--tinte-ink': tinta(mezclar(p.acento, '#FFFFFF', 0.18)) };
    var con = function (o) { for (var k in crudo) o[k] = crudo[k]; return o; };
    return {
      dark: con({ '--accent': oscuro, '--accent-ink': tinta(oscuro), '--accent-soft': suave(oscuro, 0.13), '--ok': oscuro, '--ok-soft': suave(oscuro, 0.14),
        '--gold': oro, '--gold-ink': tinta(oro), '--gold-soft': suave(oro, 0.13),
        '--grad': 'linear-gradient(120deg,' + oscuro + ' 0%,' + mezclar(oscuro, '#FFFFFF', 0.35) + ' 45%,' + oro + ' 100%)',
        '--marca': oscuro, '--marca-ink': tinta(oscuro), '--marca-2': oro }),
      light: con({ '--accent': claro, '--accent-ink': tinta(claro), '--accent-soft': suave(claro, 0.10), '--ok': claro, '--ok-soft': suave(claro, 0.10),
        '--gold': oroClaro, '--gold-ink': tinta(oroClaro), '--gold-soft': suave(oroClaro, 0.16),
        '--grad': 'linear-gradient(120deg,' + claro + ' 0%,' + mezclar(claro, '#FFFFFF', 0.3) + ' 45%,' + oroClaro + ' 100%)',
        '--marca': claro, '--marca-ink': tinta(claro), '--marca-2': oroClaro })
    };
  }

  function css(vars) { return Object.keys(vars).map(function (k) { return k + ':' + vars[k]; }).join(';'); }

  // Sin paleta (o con la de siempre) se quitan los estilos y queda el diseño original.
  function aplicar(paleta, doc) {
    doc = doc || document;
    var p = normalizar(paleta), tag = doc.getElementById('paleta-empresa');
    try { if (doc === document) { if (p) localStorage.setItem(GUARDADA, JSON.stringify(p)); else localStorage.removeItem(GUARDADA); } } catch (e) { /* sin almacenamiento */ }
    if (!p || p.id === 'oceano') { if (tag) tag.remove(); return p; }
    var v = variables(p);
    v.dark['--portada-1'] = v.light['--portada-1'] = mezclar('#060B12', p.acento, 0.25);
    v.dark['--portada-2'] = v.light['--portada-2'] = mezclar('#060B12', p.secundario, 0.4);
    v.dark['--portada-3'] = v.light['--portada-3'] = suave(p.secundario, 0.44);
    if (!tag) { tag = doc.createElement('style'); tag.id = 'paleta-empresa'; }
    tag.textContent = ':root{' + css(v.dark) + '}:root[data-theme="light"]{' + css(v.light) + '}';
    doc.head.appendChild(tag);
    return p;
  }

  function guardada() { try { return JSON.parse(localStorage.getItem(GUARDADA)); } catch (e) { return null; } }

  window.Paleta = { presets: PRESETS, normalizar: normalizar, variables: variables, aplicar: aplicar, guardada: guardada };
  var script = document.currentScript;
  if (script && script.hasAttribute('data-auto')) aplicar(guardada());
})();
