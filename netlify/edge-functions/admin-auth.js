import { COOKIE, adminKey, validSession, adminLogin, ssoLogin, paseAssistant, negocioLogin } from '../lib/auth.js';
const COOKIE_FLAGS = 'HttpOnly; Secure; SameSite=Strict; Path=/';
const LEGACY_COOKIE = `${COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict; Path=/admin`;

function redirect(cookie) {
  const headers = new Headers({ Location: '/admin/', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', LEGACY_COOKIE);
  headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

function login(error = false) {
  return new Response(`<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Menü · Iniciar sesión</title>
<script>try{if(localStorage.getItem('menus_admin_theme_v2')==='light')document.documentElement.dataset.theme='light'}catch{}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600;700&family=Syne:wght@600;700;800&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--bg:#07090C;--card:rgba(14,18,24,.82);--input:#141B24;--ink:#EAF4FB;--muted:#9FB6C7;--line:rgba(255,255,255,.08);--f-body:"Figtree",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color-scheme:dark}
:root[data-theme="light"]{--bg:#F5F7F9;--card:#fff;--input:#F5F7F9;--ink:#101F2C;--muted:#455F72;--line:rgba(10,31,44,.12);color-scheme:light}
*{box-sizing:border-box}html{scrollbar-width:none}html::-webkit-scrollbar{display:none}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px 16px;background:radial-gradient(ellipse at 0% 0%,rgba(56,189,248,.10),transparent 60%),radial-gradient(ellipse at 100% 100%,rgba(255,197,61,.08),transparent 60%),var(--bg);background-attachment:fixed;color:var(--ink);font:16px/1.5 var(--f-body);-webkit-font-smoothing:antialiased}
.card{isolation:isolate;position:relative;width:min(100%,420px);padding:36px;border:1px solid var(--line);border-radius:22px;background:var(--card);backdrop-filter:blur(24px);box-shadow:inset 0 1px 0 #ffffff09,0 2px 5px #0002,0 24px 70px -20px #0009;animation:enter .55s ease-out both}
.card::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:.035;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Cpath fill='%23fff' filter='url(%23n)' d='M0 0h160v160H0z'/%3E%3C/svg%3E");z-index:-1}
:root[data-theme="light"] .card{box-shadow:inset 0 1px 0 #fff,0 2px 4px #0a11180a,0 24px 60px -20px #233d5626}
header{text-align:center;margin-bottom:28px}.brand-logo{font:700 46px/1 "Fredoka",var(--f-body);letter-spacing:-.01em;background:linear-gradient(180deg,#e6fdff 0%,#4df0f7 48%,#12c4dc 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 9px #22d3ee70);padding-bottom:4px}
:root[data-theme="light"] .brand-logo{background:linear-gradient(180deg,#38bdf8,#0284c7);-webkit-background-clip:text;background-clip:text;filter:none}
h1{font:700 clamp(22px,5vw,26px)/1.2 "Syne",sans-serif;letter-spacing:-.02em;margin:24px 0 8px}header p{margin:0;color:var(--muted)}
form{display:grid;gap:18px}.field{display:grid;gap:7px}.field>label{font-size:14px;font-weight:600}input,button{font:inherit;color:inherit}input:not([type=checkbox]){width:100%;height:44px;border-radius:11px;border:1px solid var(--line);background:var(--input);padding:0 12px;outline:none;min-width:0}
input:not([type=checkbox]):focus{border-color:#38BDF8;box-shadow:0 0 0 3px #38bdf826}:focus-visible{outline:2px solid #38BDF8;outline-offset:3px}.password{position:relative}.password input{padding-right:48px}.eye{position:absolute;right:3px;top:3px;width:38px;height:38px;border:0;border-radius:9px;background:none;display:grid;place-items:center;color:var(--muted);cursor:pointer}.eye:hover{color:var(--ink)}.eye svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.eye[aria-pressed="true"] .slash{display:none}
.remember{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:14px;cursor:pointer}.remember input{appearance:none;flex:none;width:20px;height:20px;margin:0;border:1px solid var(--line);border-radius:6px;background:var(--input);display:grid;place-content:center;cursor:pointer}.remember input:checked{background:#38BDF8;border-color:#38BDF8}.remember input:checked::after{content:"";width:9px;height:5px;border-left:2px solid #04121C;border-bottom:2px solid #04121C;transform:translateY(-1px) rotate(-45deg)}
.submit{height:46px;border:1px solid #7DD3FC;border-radius:11px;background:linear-gradient(120deg,#38BDF8,#7DD3FC);color:#04121C;font-weight:700;cursor:pointer;box-shadow:0 7px 22px -9px #38bdf866}.submit:hover{filter:brightness(1.06)}.error{padding:12px 14px;border-radius:11px;background:#fb71851a;border:1px solid #fb71854d;color:#FB7185;font-size:14px;margin:0 0 20px}:root[data-theme="light"] .error{color:#AC2441}
@keyframes enter{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.card{animation:none}}@media(max-width:380px),(max-height:600px){.card{padding:24px}header{margin-bottom:20px}h1{margin-top:18px}form{gap:14px}}
</style>
</head>
<body>
<main class="card" aria-labelledby="title">
<header><div class="brand-logo" aria-label="Menü">Men<span>ü</span></div><h1 id="title">Iniciar sesión</h1><p>Inicia sesión para continuar</p></header>
${error ? '<p class="error" id="login-error" role="alert">Usuario o contraseña incorrectos</p>' : ''}
<form method="post" action="/admin/login" enctype="application/x-www-form-urlencoded"${error ? ' aria-describedby="login-error"' : ''}>
<div class="field"><label for="usuario">Usuario</label><input id="usuario" name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
<div class="field"><label for="contrasena">Contraseña</label><div class="password"><input id="contrasena" name="contrasena" type="password" autocomplete="current-password" required><button class="eye" id="eye" type="button" aria-label="Mostrar contraseña" title="Mostrar contraseña" aria-controls="contrasena" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="m3 3 18 18"/></svg></button></div></div>
<label class="remember"><input type="checkbox" name="recordar" value="on">Mantener sesión 30 días</label>
<button class="submit" type="submit">Entrar</button>
</form>
</main>
<script>document.getElementById('eye').addEventListener('click',function(){const input=document.getElementById('contrasena');const show=input.type==='password';input.type=show?'text':'password';this.setAttribute('aria-pressed',String(show));this.setAttribute('aria-label',show?'Ocultar contraseña':'Mostrar contraseña');this.title=this.getAttribute('aria-label')});</script>
</body>
</html>`, { status: error ? 401 : 200, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
  } });
}

// Llegada desde Assistant: la cortina sigue cubriendo y la navegación a /admin/ sale de esta misma
// página (así la cookie SameSite=Strict sí viaja). En /admin/?llegada=1 la cortina se desvanece.
function cortina(cookie) {
  return new Response(`<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Menü</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@700&display=swap" rel="stylesheet">
<style>html,body{margin:0;height:100%;background:radial-gradient(ellipse at 0% 0%,rgba(56,189,248,.14),transparent 60%),radial-gradient(ellipse at 100% 100%,rgba(255,197,61,.10),transparent 60%),#07090C;color:#9FB6C7;font:14px system-ui,sans-serif;display:grid;place-content:center;justify-items:center;gap:14px}
b{font:700 64px/1 "Fredoka",ui-rounded,system-ui,sans-serif;background:linear-gradient(180deg,#e6fdff 0%,#4df0f7 48%,#12c4dc 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 14px #22d3ee80)}p{margin:0}</style></head>
<body><b aria-label="Menü">Menü</b><p>Entrando a Menü…</p><script>location.replace('/admin/?llegada=1')</script></body></html>`,
  { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': cookie } });
}

export default async function (request, context) {
  const key = await adminKey();
  if (!key || !Netlify.env.get('ASSISTANT_API_URL') || !Netlify.env.get('MENU_SSO_SECRET')) {
    return new Response('Login no configurado', { status: 500, headers: {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
    } });
  }
  const path = new URL(request.url).pathname;
  const tipo = () => request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (request.method === 'GET' && path === '/admin/logout') {
    return redirect(`${COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; ${COOKIE_FLAGS}`);
  }
  if (request.method === 'POST' && path === '/admin/sso') {
    let form; try { form = await request.formData(); } catch { return login(true); }
    const cookie = await ssoLogin(String(form.get('pase') ?? ''));
    return cookie ? cortina(cookie) : login(true);
  }
  if (request.method === 'POST' && path === '/admin/login') {
    if (tipo() !== 'application/x-www-form-urlencoded') return login(true);
    let form;
    try { form = await request.formData(); } catch { return login(true); }
    const lifetime = form.has('recordar') ? 30 * 24 * 60 * 60 : 12 * 60 * 60;
    const ip = context?.ip || '';
    // Administradores = los de Assistant (mismo usuario y contraseña).
    const admin = await adminLogin(form.get('usuario'), form.get('contrasena'), lifetime, ip);
    if (admin) return redirect(admin);
    // Login único: si no es admin, probar como cuenta de negocio y mandarlo a su panel.
    const negocio = await negocioLogin(form.get('usuario'), form.get('contrasena'));
    if (!negocio) return login(true);
    return new Response(null, { status: 303, headers: { Location: '/negocio/', 'Cache-Control': 'no-store', 'Set-Cookie': negocio } });
  }
  const session = await validSession(request, key);
  if (session) {
    if (request.method === 'POST' && path === '/admin/ir-assistant') {
      const origen = request.headers.get('origin');
      if (origen && origen !== new URL(request.url).origin) return Response.json({ error: 'Origen no permitido' }, { status: 403 });
      const pase = await paseAssistant(session.u, session.n);
      if (!pase) return Response.json({ error: 'Assistant no está conectado' }, { status: 503 });
      const base = (Netlify.env.get('ASSISTANT_URL') || 'https://assistant.nouve.mx').replace(/\/+$/, '');
      return Response.json({ url: `${base}/#desde-menu=${pase}` }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (request.method === 'GET' && path === '/admin/equipo') {
      try {
        const r = await fetch(new URL('/api/menu/admins', Netlify.env.get('ASSISTANT_API_URL')), { headers: { 'x-menu-token': Netlify.env.get('MENU_SSO_SECRET') } });
        const d = await r.json();
        if (!r.ok) return Response.json({ error: d.error || 'No se pudo cargar el equipo' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
        return Response.json({ yo: session.u, admins: d.admins || [] }, { headers: { 'Cache-Control': 'no-store' } });
      } catch { return Response.json({ error: 'Assistant no responde' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
    }
    if (request.method === 'GET' && path === '/admin/yo') return Response.json({ usuario: session.u, nombre: session.n }, { headers: { 'Cache-Control': 'no-store' } });
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store');
    headers.append('Set-Cookie', LEGACY_COOKIE);
    headers.append('Set-Cookie', `${COOKIE}=${session.token}; Max-Age=${session.exp - Math.floor(Date.now() / 1000)}; ${COOKIE_FLAGS}`);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  return login();
}

export const config = { path: ['/admin', '/admin/*'] };
