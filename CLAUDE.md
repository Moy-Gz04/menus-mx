# CLAUDE.md — Menús (Café, Sushi, Burgers)

Mini web estática con 3 menús digitales (réplica de bosco-menu.vercel.app rebautizada "Menú").
- Portada: `index.html` → `cafe/`, `sushi/`, `burger/` (cada uno: index.html, js/menu.js, data/menu.json, css/, img/, art/).
- Para cambiar productos/precios: editar `<menú>/data/menu.json`. Colores: variables `:root` de `<menú>/css/menu.css` y `theme-color` en su index.html.
- Fuentes originales de trabajo: `../MENU` (café), `../MENU-SUSHI`, `../MENU-BURGER` (copias; la web publicada es esta carpeta).
- Imágenes nuevas: generarlas con Codex (`codex exec --skip-git-repo-check -s workspace-write -C . "<prompt>"`), sin texto ni marcas. Pendiente: fotos del café aún tienen "bosco" impreso.
- Local: `npx http-server -p 8094 -c-1 .`
- Publicado: https://menu-mx.netlify.app (Netlify, sin marca "Powered by Netlify"). Deploy: `bash ~/deploy-menus.sh`.
- Admin (`/admin/`) protegido con login en servidor: `netlify/edge-functions/admin-auth.js`, variables ADMIN_USER/ADMIN_PASS/ADMIN_SECRET en Netlify (copia en ~/.menus-admin-login.txt). Cambiar contraseña: `netlify env:set ADMIN_PASS ...` y redeploy.
- Repo público: https://github.com/Moy-Gz04/menus-mx (rama main). Nunca subir secretos; .gitignore excluye backups y node_modules.
- Backend: `server/` (Express + pg) en Render: https://menu-mx.onrender.com (servicio creado a mano, root `server`, auto-deploy desde main). BD Neon `menus`, tabla `empresas(id, data jsonb)`. Secretos DATABASE_URL/API_KEY en ~/.menus-server.txt (local: `node --env-file=$HOME/.menus-server.txt index.js`).
- Flujo: panel → `/api/*` en Netlify (edge `api-proxy.js` valida sesión y agrega x-api-key) → Render → Postgres. Netlify necesita API_KEY y RENDER_API_URL.
- Cuenta Netlify: ARyDCorporation (token en ~/.netlify-config.txt), sitio menu-mx. La cuenta nueva menu-assistan no permite quitar la marca (plan gratis).

## Panel de negocios (multi-tenant)
- `/negocio/`: sesión de 7 días en cookie HttpOnly `menus_negocio`, editor de categorías/productos, información y contraseña. Planes 3 y 4 permiten editar; 1 y 2 son de lectura.
- Render requiere `DATABASE_URL`, `API_KEY` y `SESSION_SECRET` (HMAC de sesiones). Configurar en el entorno; nunca guardar secretos ni contraseñas en archivos.
- Tabla `negocios` creada al arrancar, identificada por empresa, con menú JSONB y contraseñas scrypt. Admin: `POST /api/negocios`, `GET/PATCH /api/negocios/:empresaId`, `POST /api/negocios/:empresaId/reset`.
- Edge `negocio-proxy.js` agrega la API key a `/negocio-api/*`; rutas login, me, menu (GET/PUT), password y logout (edge). Las sesiones y permisos se verifican en Render.
- `/m/:slug` usa el diseño de café y `MENU_DATA_URL`; `public-menu.js` sirve `/public/menu/:slug`, solo negocios activos, caché de 30 segundos. El café conserva su carga original.
- Al guardar un contrato, Admin crea/sincroniza el acceso. La pestaña Acceso permite activar/desactivar y restablecer contraseña; la contraseña aparece una sola vez y no se guarda en los datos de empresa.
- Validación local sin secretos: `node --check` en JavaScript y scripts inline extraídos; no iniciar el servidor sin el entorno configurado.

## 🔗 Relacionado
- [[proyectos-moc]]
