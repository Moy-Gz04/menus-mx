/* Avisos de Menü: reemplazan alert, confirm y prompt con el mismo diseño en todo el sistema.
   Se abren como <dialog> modal, así quedan encima de cualquier otra ventana (editor de menú, detalle de pedido).
     await Aviso.alerta('Elige un plan.')                                   → nada
     await Aviso.confirmar('¿Cancelar el pedido?', {peligro:true})          → true / false
     await Aviso.confirmar('Se borra todo.', {palabra:'ELIMINAR'})          → true solo si escribe la palabra (ícono de borrar)
     await Aviso.confirmar('¿Quitar el producto?', {peligro:true, borrar:true}) → rojo con ícono de borrar
     await Aviso.pedir('Motivo del rechazo', {requerido:true})              → texto / null */
(function () {
  'use strict';
  var ICONOS = {
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9"/>',
    aviso: '<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    pregunta: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .9-1 1.6v.4M12 17v.01"/>',
    peligro: '<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    borrar: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
  };
  var TITULOS = { info: 'Aviso', ok: 'Listo', aviso: 'Revisa esto', error: 'No se pudo completar' };
  var cuenta = 0;

  function abrir(o) {
    return new Promise(function (fin) {
      var previo = document.activeElement, id = 'av' + (++cuenta), tipo = o.peligro ? 'peligro' : o.tipo, icono = o.borrar ? 'borrar' : tipo;
      var d = document.createElement('dialog');
      d.className = 'av-dlg av-' + tipo;
      d.setAttribute('role', o.cancelar ? 'alertdialog' : 'dialog');
      d.setAttribute('aria-labelledby', id + 't');

      var ic = document.createElement('span'); ic.className = 'av-ic';
      ic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONOS[icono] + '</svg>';
      var h = document.createElement('h3'); h.id = id + 't'; h.textContent = o.titulo;
      d.append(ic, h);
      if (o.mensaje) { var p = document.createElement('p'); p.id = id + 'm'; p.textContent = o.mensaje; d.append(p); d.setAttribute('aria-describedby', p.id); }

      var campo = o.campo, inp = null;
      if (campo) {
        inp = document.createElement(campo.multilinea ? 'textarea' : 'input');
        inp.className = 'av-in' + (campo.palabra ? ' av-palabra' : '');
        inp.placeholder = campo.placeholder || (campo.palabra ? 'Escribe ' + campo.palabra : '');
        inp.setAttribute('aria-label', campo.palabra ? 'Escribe ' + campo.palabra + ' para confirmar' : (campo.placeholder || o.titulo));
        inp.autocomplete = 'off'; inp.spellcheck = false;
        if (campo.palabra) inp.setAttribute('autocapitalize', 'characters');
        if (campo.max) inp.maxLength = campo.max;
        if (campo.valor) inp.value = campo.valor;
        d.append(inp);
      }

      var acts = document.createElement('div'); acts.className = 'av-acts';
      var no = null;
      if (o.cancelar) { no = document.createElement('button'); no.type = 'button'; no.className = 'av-btn'; no.textContent = o.cancelar; acts.append(no); }
      var si = document.createElement('button'); si.type = 'button'; si.className = 'av-btn av-si' + (o.peligro ? ' av-rojo' : ''); si.textContent = o.aceptar;
      acts.append(si); d.append(acts);

      function valido() {
        if (!inp) return true;
        if (campo.palabra) return inp.value.trim().toUpperCase() === campo.palabra;
        return !campo.requerido || inp.value.trim() !== '';
      }
      function revisar() { si.disabled = !valido(); }
      var hecho = false;
      function cerrar(ok) {
        if (hecho) return; hecho = true;
        d.close(); d.remove();
        try { if (previo && previo.focus && previo.isConnected) previo.focus(); } catch (e) {}
        fin({ ok: ok, valor: inp ? inp.value.trim() : '' });
      }

      si.addEventListener('click', function () { if (valido()) cerrar(true); });
      if (no) no.addEventListener('click', function () { cerrar(false); });
      // Esc y clic fuera de la ventana cancelan; un aviso sin opciones solo se cierra con su botón o Esc.
      d.addEventListener('cancel', function (ev) { ev.preventDefault(); cerrar(!o.cancelar); });
      d.addEventListener('click', function (ev) {
        if (ev.target !== d || !o.cancelar) return;
        var r = d.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) cerrar(false);
      });
      if (inp) {
        inp.addEventListener('input', revisar); revisar();
        inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !campo.multilinea && valido()) { ev.preventDefault(); cerrar(true); } });
      }

      document.body.append(d);
      d.showModal();
      (inp || (o.peligro && no) || si).focus();
    });
  }

  window.Aviso = {
    alerta: function (mensaje, o) {
      o = o || {};
      var tipo = o.tipo || 'aviso';
      return abrir({ tipo: tipo, titulo: o.titulo || TITULOS[tipo], mensaje: mensaje, aceptar: o.aceptar || 'Entendido' })
        .then(function () {});
    },
    confirmar: function (mensaje, o) {
      o = o || {};
      return abrir({ tipo: 'pregunta', titulo: o.titulo || mensaje, mensaje: o.titulo ? mensaje : (o.detalle || ''),
        aceptar: o.aceptar || 'Aceptar', cancelar: o.cancelar || 'Cancelar', peligro: !!o.peligro || !!o.palabra, borrar: !!o.borrar || !!o.palabra,
        campo: o.palabra ? { palabra: o.palabra } : null })
        .then(function (r) { return r.ok; });
    },
    pedir: function (mensaje, o) {
      o = o || {};
      return abrir({ tipo: 'info', titulo: o.titulo || mensaje, mensaje: o.titulo ? mensaje : '', aceptar: o.aceptar || 'Guardar', cancelar: o.cancelar || 'Cancelar',
        campo: { placeholder: o.placeholder, requerido: !!o.requerido, multilinea: !!o.multilinea, max: o.max, valor: o.valor } })
        .then(function (r) { return r.ok ? r.valor : null; });
    }
  };
})();
