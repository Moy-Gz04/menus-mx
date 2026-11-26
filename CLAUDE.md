# CLAUDE.md — Menús (Café, Sushi, Burgers)

Mini web estática con 3 menús digitales (réplica de bosco-menu.vercel.app rebautizada "Menú").
- Portada: `index.html` → `cafe/`, `sushi/`, `burger/` (cada uno: index.html, js/menu.js, data/menu.json, css/, img/, art/).
- Para cambiar productos/precios: editar `<menú>/data/menu.json`. Colores: variables `:root` de `<menú>/css/menu.css` y `theme-color` en su index.html.
- Fuentes originales de trabajo: `../MENU` (café), `../MENU-SUSHI`, `../MENU-BURGER` (copias; la web publicada es esta carpeta).
- Imágenes nuevas: generarlas con Codex (`codex exec --skip-git-repo-check -s workspace-write -C . "<prompt>"`), sin texto ni marcas. Pendiente: fotos del café aún tienen "bosco" impreso.
- Local: `npx http-server -p 8094 -c-1 .`
- Publicado: https://menu-mx.netlify.app (Netlify, sin marca "Powered by Netlify"). Deploy: `bash ~/deploy-menus.sh`.
- Admin (`/admin/`) protegido con login en servidor: `netlify/edge-functions/admin-auth.js`, variables ADMIN_USER/ADMIN_PASS/ADMIN_SECRET en Netlify (copia en ~/.menus-admin-login.txt). Cambiar contraseña: `netlify env:set ADMIN_PASS ...` y redeploy.
- Cuenta Netlify: ARyDCorporation (token en ~/.netlify-config.txt), sitio menu-mx. La cuenta nueva menu-assistan no permite quitar la marca (plan gratis).

## 🔗 Relacionado
- [[proyectos-moc]]
