# Menü (menus-mx): reglas para colaborar

Este archivo es para cualquier persona o Claude que colabore en el repo. El dueño (Moy-Gz04) es el único que publica.

## Lo que nunca se hace
- **No hacer push a `main`.** Está protegida: todo entra por Pull Request y lo aprueba el dueño.
- **No desplegar.** Nada de `netlify deploy`, `deploy-menus.sh`, deploy hooks de Render ni tocar sus paneles. Render publica solo desde `main`, y publicar lo decide el dueño.
- **No usar la base de producción** ni pedir sus claves (`DATABASE_URL`, `API_KEY`, `SESSION_SECRET`, login del admin). Cada colaborador usa su propia base de pruebas.
- **No subir secretos:** `.env` y `.env.*` están en `.gitignore`.

## Cómo se trabaja
1. Actualiza `main`: `git checkout main && git pull`.
2. Crea una rama por cambio: `git checkout -b feat/descripcion-corta` (o `fix/...`).
3. Prueba en local (ver abajo). Haz commits pequeños con mensajes en español que digan qué cambió.
4. Sube tu rama (`git push -u origin feat/...`) y abre un Pull Request hacia `main` usando la plantilla.
5. Si `main` avanzó mientras trabajabas, haz `git pull origin main` en tu rama y resuelve los conflictos antes de pedir revisión.

## Probar en local
- **Frontend:** desde la raíz del repo, `npx http-server -p 8094 -c-1 .` y abre http://localhost:8094.
- **Backend:** `cd server && npm install`. Crea `server/.env` con tu propia `DATABASE_URL` (proyecto gratis en https://neon.tech o Postgres local), más `API_KEY` y `SESSION_SECRET` inventados. Luego `node --env-file=.env index.js`. Las tablas se crean solas al arrancar.

## Estilo del proyecto
- Las acciones son botones, nunca texto subrayado tipo enlace.
- Las ventanas no llevan barra deslizante: si algo no cabe, se divide en otra vista o se filtra.
- El negocio solo **solicita** cambios a su menú; solo el admin edita menús. Cualquier cambio de permisos o de la base de datos se explica en el PR.
