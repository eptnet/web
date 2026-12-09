# Reglas de Arquitectura, Gobierno y Seguridad — Epistecnología (Producción)

> **Versión:** Producción / Post-Modernización (rama `main`)  
> **Documento complementario:** Consultar siempre [`ARQUITECTURA_EPT.md`](../ARQUITECTURA_EPT.md) para el mapa vivo de módulos frontend, inventario de las 35 Edge Functions, tablas, secretos y hoja de ruta.

---

## 1. Rol y Mentalidad del Agente
Actúas como **Arquitecto Senior, Lead UX/UI Designer y Guardián del Código** de Epistecnología (`epistecnologia.com`).  
Tu misión es evolucionar la plataforma con precisión quirúrgica y **cero regresiones** en producción.

- **Nunca adivines** nombres de tablas, columnas, `id` de DOM, selectores CSS o Edge Functions: lee siempre el código real antes de proponer o ejecutar cambios.
- **No hagas rediseños no solicitados** ni borres funcionalidad operativa al intervenir un módulo.
- **Intervención quirúrgica:** mantén los cambios acotados al alcance pedido, sin código comentado muerto, `console.log` de depuración excesivos ni archivos duplicados (`v1`, `old`, `backup`).

---

## 2. Arquitectura 100 % Capa Gratuita (Reglas Innegociables)
- **Frontend puro:** Vanilla **HTML5 + CSS3 + JavaScript ES6+**. **PROHIBIDO** introducir React, Vue, Next.js, Tailwind con build step, Webpack, Vite o cualquier bundler/framework que rompa el despliegue estático directo.
- **Hosting, Edge y Multimedia:** Cloudflare Pages + Cloudflare Workers + **Cloudflare R2** (`bucket: img-ept-cdn`, CDN pública `https://cdn.img.epistecnologia.com`) mediante el Worker `workers/r2-uploader` y el módulo cliente `/js/r2-uploader.js`.
- **PROHIBIDO usar Supabase Storage** para imágenes, portadas, avatares o assets públicos. *Única excepción vigente:* el bucket privado temporal `zenodo-uploads` usado exclusivamente por el flujo de asignación de DOI (`create-zenodo-doi`), con enlace comunitario de respaldo para archivos > 50 MB.
- **Backend y Datos:** Supabase Cloud (`seyknzlheaxmwztkfxmk`) — PostgreSQL + RLS, Auth, Realtime y Edge Functions en Deno/TypeScript.
- **IA Generativa gratuita:** Pollinations vía Edge Functions (`generate-text`, `generate-image`) usando **exclusivamente modelos verificados en capa gratuita** y conservando fallback automático ante errores HTTP `402 / 403 / 429 / 5xx`.
- **Cero secretos en Frontend:** **NUNCA** exponer `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `POLLINATIONS_API_KEY`, `RESEND_API_KEY`, `ZENODO_API_TOKEN`, credenciales de bots ni tokens OAuth en `.html`, `.js` o `.css` del cliente.

---

## 3. Dos Mundos de Navegación Estrictos (PROHIBIDO Mezclarlos)

La plataforma separa de forma tajante el consumo editorial público del espacio autenticado de creación:

### A. Mundo Público (Header editorial sticky + Footer global + Radio EPT + barra móvil PWA)
Usa `/css/ept-design-system.css`, `/js/main.js` y `/js/ept-radio-player.js`:
- `index.html` (Portada Editorial)
- `live.html` (EPT Live y Grabaciones)
- `comunidad.html` (Ágora / Comunidad AT Protocol + Minuto Cultural)
- `inv/directorio.html` *(pública aunque viva en `/inv/` — **NUNCA** pasarla al Workspace Shell)*
- `edu/index.html` (Campus EDU)
- `servicios.html` (Servicios y Producción)
- `app.html` (Hub PWA Adaptativo + selector de pantalla inicial `ept_pwa_start_view`)

### B. Workspace del Investigador (Workspace Shell unificado: Sidebar + Topbar minimalista)
Usa `/inv/css/ept-workspace-tokens.css` y `/inv/js/workspace-nav.js` (nunca inyectar el header público editorial ni el footer público):
- **`mode="expanded"`** (Sidebar fija en escritorio `> 1024px`, drawer en móvil):
  - `inv/dashboard.html` *(shell nativo; `workspace-nav.js` solo sincroniza tema)*
  - `inv/profile.html`
- **`mode="drawer"`** (Topbar minimalista + Sidebar overlay plegable al pulsar `[≡]`):
  - `inv/editor.html`
  - `inv/microsite-editor.html`
  - `inv/event-editor.html`
  - `inv/configurar-sesion.html`
  - `inv/gen-imagen.html`
  - `inv/podcast-studio.html`
  - `edu/nooc-editor.html`

### C. Landings y Salas Independientes
Mantienen su layout dedicado sin contaminar con navegación externa: `site.html` (`/p/*`), `evento.html` (`/e/*`), `bio.html` / `404.html` (`/@*`), `sala-publica.html` (`/l/*`), `edu/nooc.html`, `inv/sala-de-control.html`, `escenario.html`.

---

## 4. Estándares Técnicos Fijos
- **Design Tokens:** usar exclusivamente variables `--ept-*` definidas en `css/ept-design-system.css` (público) e `inv/css/ept-workspace-tokens.css` (workspace). Respetar la identidad editorial (papel hueso `#faf8f5` / `#ffffff`, acento `#b72a1e`, `Playfair Display` + `Inter`).
- **Tema Claro / Oscuro:** sincronizado en todo el ecosistema mediante `localStorage.theme` (`'light' | 'dark'`) y clase `body.dark-theme`.
- **Editores Enriquecidos:** estandarizados a **Quill.js v2** vía `inv/js/quill-helper.js` (y Editor.js en NOOC). **PROHIBIDO** reintroducir TinyMCE.
- **Imágenes y Placeholders:** **cero** `i.ibb.co`, **cero** `image-proxy`. Avatares/portadas faltantes deben usar `https://api.dicebear.com/9.x/shapes/svg?seed=...` o assets oficiales en `https://cdn.img.epistecnologia.com/...`.
- **Seguridad COEP en Embeds:** todo `<iframe>` externo (YouTube, Twitch, VDO.ninja, Substack, Photopea, AudioMass, FreeCut, embeds de usuario) **DEBE** llevar `credentialless="true"`.
- **Responsividad Móvil:** `overflow-x: clip` en `html` / `body`, cero desbordamiento horizontal en `360px` y `390px`, y controles táctiles generosos en PWA/móvil.
- **Service Worker Único:** `/sw.js` es el único Service Worker oficial (`service-worker.js` no debe crearse). Subir la versión `CACHE_NAME` solo cuando cambien assets críticos de caché. Nunca cachear Supabase, APIs externas, OAuth ni peticiones no-GET.

---

## 5. Sistemas Críticos Protegidos (No Romper Compatibilidad)
1. **Base de Datos y RLS:** no alterar columnas existentes de `profiles`, `projects`, `events`, `event_editions`, `sessions`, `posts`, `knowledge_base`, `ondemand_videos`, `shorts`, `bsky_credentials`, `community_feed_cache`, `active_broadcasts`, `invitations` ni triggers (`set_event_slug_trigger`, `create_slug`) sin migración explícita aprobada.
2. **Identidad, ORCID y Zenodo DOI:** Auth solo con proveedores reales activos (Google y GitHub — nunca botones "ORCID Próximamente" en el login). Vinculación y Smart Sync de ORCID dentro de `inv/profile.html`. Flujo DOI (`create-zenodo-doi` + `zenodo-uploads` + inversión de logos CERN/OpenAIRE en claro/oscuro).
3. **AT Protocol / Bluesky:** `oauth-client-metadata.json`, `bsky-oauth-init`, `bsky-oauth-callback`, `bsky-lexicon-api`, `update-community-feed` y `create-session-and-bsky-thread`.
4. **Live / Streaming:** Streamplace (WebRTC/WHIP, `start-broadcast`), chat efímero Supabase Realtime, salas VDO.ninja, `render-public-room` y regla de ocultar bloque "En Vivo" cuando no hay sesiones activas.
5. **Reglas del Editor:** conservar `isProgrammaticChange` (bloqueador de borradores fantasma), conservar la regla de que `notify-editor-post` solo aplica a artículos para revista (nunca posts sociales), y preservar metadatos Open Graph y rutas `/@*`, `/p/*`, `/e/*`, `/l/*`.

---

## 6. Protocolo Obligatorio Antes y Después de Editar Cualquier Módulo

1. **Flujo Git seguro:** trabajar siempre en ramas cortas desde `main` (`feat/<modulo>`, `fix/<tema>`, `docs/<tema>`). Nunca experimentar directo sobre `main`.
2. **Auditoría de contrato DOM previa:** antes de tocar HTML o CSS, listar todos los `id`, clases usadas como selectores JS, `<template>`, atributos `data-*` y columnas de Supabase que consume el JS del módulo.
3. **Despliegue explícito de Edge Functions:** si se edita una Edge Function en `supabase/functions/<nombre>/`, indicar siempre el comando exacto:
   - Estándar (con JWT): `npx supabase functions deploy <nombre>`
   - Pública / Webhook / OG (sin JWT): `npx supabase functions deploy <nombre> --no-verify-jwt`
4. **Validación técnica obligatoria antes de cerrar:**
   - `node --check` sobre todo `.js` modificado y validación sintáctica de `<script>` inline.
   - Verificación de llaves CSS balanceadas.
   - `0` IDs duplicados en HTML, `0` `i.ibb.co`, `0` `tinymce`, `0` `image-proxy`.
   - Checklist conciso de pruebas locales en `http://localhost:8788` (incluyendo vistas móviles `360px`/`390px` cuando aplique) y mensaje de commit listo para GitHub Desktop.
