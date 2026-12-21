# CLAUDE.md — Menús (Café, Sushi, Burgers)

> **Colaboradores:** lean primero [COLABORAR.md](COLABORAR.md). No push a `main`, no desplegar, no usar la base de producción; todo entra por Pull Request. Lo que sigue son notas del dueño.

Mini web estática con 3 menús digitales (réplica de bosco-menu.vercel.app rebautizada "Menú").
- Portada: `index.html` → `cafe/`, `sushi/`, `burger/` (cada uno: index.html, js/menu.js, data/menu.json, css/, img/, art/).
- Para cambiar productos/precios: editar `<menú>/data/menu.json`. Colores: variables `:root` de `<menú>/css/menu.css` y `theme-color` en su index.html.
- Fuentes originales de trabajo: `../MENU` (café), `../MENU-SUSHI`, `../MENU-BURGER` (copias; la web publicada es esta carpeta).
- Imágenes nuevas: generarlas con Codex (`codex exec --skip-git-repo-check -s workspace-write -C . "<prompt>"`), sin texto ni marcas. Pendiente: fotos del café aún tienen "bosco" impreso.
- Local: `npx http-server -p 8094 -c-1 .`
- **Producción: https://menu.nouve.mx en el VPS Hostinger** (mismo que Assistant): `vps/gateway.mjs` (systemd `menus-web`, 127.0.0.1:8095) sirve la página y ejecuta las mismas edge functions de `netlify/`; API `server/` como `menus-api` (127.0.0.1:8096) con PostgreSQL local `menus` (cadena en /root/.menus-db-url; respaldo en restic vía /opt/stack/respaldo.sh). Variables en /etc/menus/{api,web}.env. Rutas Traefik en /opt/stack/traefik/dinamico.yml (con X-Api-Key va directo a la API).
- También publicado en https://menu-mx.netlify.app (Netlify, sin marca), que ahora usa la API del VPS (RENDER_API_URL=https://menu.nouve.mx). Deploy: push a main y `bash ~/deploy-menus.sh` (Netlify + `sudo menus-publicar` en el VPS). Render + Neon quedan como respaldo congelado (datos al 2026-12-15).
- Admin (`/admin/`): **los administradores son los de Assistant** (mismo usuario y contraseña; se valida en `assistant.nouve.mx/api/menu/login` con X-Menu-Token = MENU_SSO_SECRET). Desde Assistant, el botón de cubiertos junto al usuario manda un pase firmado de 60 s y uso único a `/admin/sso` (cortina animada; `admin/?llegada=1` la desvanece). ADMIN_SECRET firma la cookie. `/admin/` y `/negocio/` aceptan admin o negocio (login único).
- Repo público: https://github.com/Moy-Gz04/menus-mx (rama main). Nunca subir secretos; .gitignore excluye backups y node_modules.
- Backend: `server/` (Express + pg) en Render: https://menu-mx.onrender.com (servicio creado a mano, root `server`, auto-deploy desde main). BD Neon `menus`, tabla `empresas(id, data jsonb)`. Secretos DATABASE_URL/API_KEY en ~/.menus-server.txt (local: `node --env-file=$HOME/.menus-server.txt index.js`).
- Flujo: panel → `/api/*` en Netlify (edge `api-proxy.js` valida sesión y agrega x-api-key) → Render → Postgres. Netlify necesita API_KEY y RENDER_API_URL.
- Cuenta Netlify: ARyDCorporation (token en ~/.netlify-config.txt), sitio menu-mx. La cuenta nueva menu-assistan no permite quitar la marca (plan gratis).

## Panel de negocios (multi-tenant)
- El negocio **solicita** cambios; solo Admin edita menús. Planes 1–2: Mi menú (lectura, enlace, QR, solicitudes) y Cuenta. Planes 3–4: además Resumen, Pedidos y Entradas y gastos; plan 4 informa pedidosEnLinea.
- Sesión de 7 días en cookie HttpOnly, scrypt y normalización del login intactos. Render requiere DATABASE_URL, API_KEY y SESSION_SECRET en el entorno; nunca guardar secretos.
- Tablas creadas al arrancar: negocios, pedidos, movimientos y solicitudes; datos aislados por negocio. Folios serializados por negocio y cobros/desmarcado transaccionales, una entrada por pedido. Cancelar conserva el cobro; desmarcar Cobrado lo revierte. Solo se eliminan movimientos manuales.
- /negocio-api: me, menu GET (PUT siempre 403), password, solicitudes GET/POST; resumen, pedidos GET/POST/PATCH y movimientos GET/POST/DELETE para planes 3–4. Edge acepta PATCH/DELETE y conserva cookie, validación de origen y login.
- Resumen: ventas = pedidos entregados o cobrados (lo primero crea su entrada ligada; al arrancar se respaldan los que falten), semana desde lunes, mes hasta hoy y serie de 14 días; límites America/Mexico_City. desde/hasta filtran ticket promedio y serie (hasta fija el último día); indicadores hoy/semana/mes conservan sus períodos nominales.
- Admin: /api/solicitudes GET y PATCH; /api/negocios/:empresaId/menu GET/PUT. Bandeja Solicitudes con contador y editor desde solicitudes o Acceso. El editor conserva campos desconocidos del JSON y precios por tamaño. Provisionamiento, activación y reset existentes se mantienen.
- Solicitudes admiten imagen raster dataURL de hasta 2 MB; el panel comprime a JPEG .72 y máximo 1200 px. Pedidos se actualiza cada 20 s mientras está visible.
- /m/:slug sirve el menú público activo con caché de 30 s. Validar con node --check (incluidos scripts inline extraídos); no iniciar servidor sin entorno configurado.

## Tarjeta de sellos (planes 3–4)
- Panel → pestaña **Sellos**: el negocio registra al cliente (**nombre y teléfono**, uno por teléfono) con "Nueva tarjeta" → tarjeta personalizada con QR que el cliente escanea (imprimir o enviar por WhatsApp; "Su QR" la vuelve a mostrar). Dar sello por código de 8 caracteres o QR (cámara con BarcodeDetector), canjear, quitar; buscar por nombre o teléfono. Config en negocios.sellos; tablas tarjetas (con telefono), tarjeta_eventos, wallet_apple (server/sellos.js).
- Cliente: no se registra solo. /sellos/?t=<token> = su tarjeta (se refresca cada 8 s, botones de Wallet); /sellos/?n=<slug> abre la guardada en ese celular o dice que la pida en caja. En /m/<slug> el botón "Mis sellos" sale solo si el celular ya tiene tarjeta.
- **Wallet (activo con WalletWallet)**: WALLETWALLET_API_KEY en /etc/menus/api.env (cuenta de walletwallet.dev; ellos firman Apple y Google, sin cuenta de Apple Developer). El pase se crea la primera vez que el cliente toca Agregar a Wallet (tarjetas.ww_serial/ww_share) y cada sello lo actualiza con PUT (push automático). Plan gratis: 1,000 operaciones/mes (crear + cada actualización), sin logo ni color exacto (colorPreset más cercano al acento). Consumo: GET https://api.walletwallet.dev/api/auth/usage.
- Alternativa con credenciales propias (tienen prioridad si existen): Google → GOOGLE_WALLET_ISSUER_ID + GOOGLE_WALLET_SA; Apple → APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT, APPLE_PASS_KEY (opcional APPLE_PASS_KEY_PASS), APPLE_WWDR.

## 🔗 Relacionado
- [[proyectos-moc]]
