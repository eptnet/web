# Diagnóstico de Modernización — Epistecnología (`epistecnologia.com`)

**Rama:** `modernizacion`  
**Fase:** Fase 1 — Auditoría y Diagnóstico (Solo lectura)  
**Fuente de verdad aplicada:** `.antigravity/.antigravity/rules.md` *(nota: el archivo está doblemente anidado bajo `.antigravity/.antigravity/`; conviene normalizarlo a `.antigravity/rules.md` en la Etapa A)*  
**Alcance analizado:** Repositorio completo (`~46,982` líneas en archivos HTML, CSS, JS, JSON y 35 Edge Functions en Deno/TypeScript).

---

## 1. Mapa de Archivos y Limpieza

### 1.1 Estructura actual agrupada por módulos

| Módulo | Archivos Activos | Archivos Legados / Duplicados / Prototipos |
| :--- | :--- | :--- |
| **Home / Público y PWA** | `index.html`, `app.html`, `servicios.html`, `404.html` *(router dinámico `/@user`)*, `bio.html` *(casi idéntico a `404.html`)*, `css/style.css`, `css/video-player.css`, `js/main.js`, `js/app.js`, `js/applive.js`, `js/video-player.js`, `js/player.js` *(PlayerJS 673 KB)*, `manifest.json`, `sw.js`, `_redirects`, `sitemap.xml`, `oauth-client-metadata.json` | `css/00_style.css`, `js/00_main.js`, `js/script.js` *(0 bytes)*, `img/loading.svg` *(0 referencias)* |
| **Perfil y Directorio** | `inv/profile.html`, `inv/css/profile.css`, `inv/js/profile.js`, `inv/directorio.html`, `inv/css/directorio.css`, `inv/js/directorio.js` | `inv/profile_v2.html`, `inv/css/profile_v2.css`, `inv/js/profile_v2.js` *(prototipo v2 sin enlaces entrantes)* |
| **Dashboard (Hub)** | `inv/dashboard.html`, `inv/css/dashboard.css`, `inv/js/dashboard-main.js`, `inv/js/manager-navegacion.js`, `inv/js/manager-proyectos.js`, `inv/js/manager-estudio.js`, `inv/js/manager-eventos.js`, `inv/js/manager-cursos.js`, `inv/js/manager-comunidad.js`, `inv/js/manager-contenido.js` | Código muerto embebido en `inv/dashboard.html` (`#template-editor-section`) y modal antiguo en `inv/js/manager-estudio.js` (`openModal()`) |
| **Estudio de Creación (Editor)** | `inv/editor.html`, `inv/css/editor.css`, `inv/js/editor.js`, `inv/gen-imagen.html`, `inv/podcast-studio.html` | `inv/js/c-editor.js` *(versión 2.0 anterior)*, `inv/css/editor-studio.css` *(copia anterior de `editor.css`, 0 refs)* |
| **Microsites (`/p/:slug`)** | `site.html`, `css/site.css`, `js/site.js`, `inv/microsite-editor.html`, `inv/css/style-editor.css`, `inv/js/microsite-editor.js` | — |
| **Eventos (`/e/:slug`)** | `evento.html`, `css/evento.css`, `js/evento.js`, `inv/event-editor.html`, `inv/css/event-editor.css`, `inv/js/event-editor.js` | — |
| **Live y Salas (`/l/:id`)** | `live.html`, `live/css/live.css`, `live/js/live2.0.js`, `sala-publica.html`, `live/css/sala-publica.css`, `live/js/sala-publica.js`, `inv/configurar-sesion.html`, `inv/css/configurar-sesion.css`, `inv/js/configurar-sesion.js`, `inv/sala-de-control.html`, `inv/css/sala-de-control.css`, `inv/js/sala-de-control.js` | `live/00_live.html`, `live/css/01_live.css`, `live/js/01_live.js`, `live/js/live.js` *(v1 reemplazada por `live2.0.js`)*, `live/chat-listener.html`, `inv/sala-de-control-v2.html`, `inv/js/sala-de-control-v2.js`, `escenario.html` *(solo referenciado desde `sala-de-control-v2.js`)*, `inv/stream.html`, `inv/css/stream.css`, `inv/js/stream.js`, `inv/js/layouts.js` *(prototipo Zoom Video SDK)* |
| **Comunidad (ATProto / Go Live)** | `comunidad.html`, `css/comunidad.css`, `js/comunidad.js` | — |
| **Campus EDU / NOOCs** | `edu/index.html`, `edu/js/campus.js`, `edu/nooc.html`, `edu/css/nooc.css`, `edu/js/nooc.js`, `edu/nooc-editor.html`, `edu/css/nooc-editor.css`, `edu/js/nooc-editor.js`, `edu/course-analytics.html`, `edu/js/course-analytics.js` | `json-nooc.json` *(archivo de esquema de ejemplo en la raíz, 0 referencias)* |
| **Edge Functions / Workers** | `supabase/config.toml`, `supabase/functions/_shared/*` (3 archivos) + **35 Edge Functions** (ver desglose abajo). *Nota: los Cloudflare Workers de metadatos Open Graph y rutas limpias (`/p/`, `/e/`, `/l/`, `/@`) no están versionados en este repositorio.* | Ver tabla de Edge Functions con 0 referencias en cliente (`image-proxy`, `zoom-signature`, `crear-enlace-twitch`, `google-api-proxy`, etc.) |

#### Clasificación de Edge Functions (`supabase/functions/`)

- **Intocables — Identidad, ORCID, Zenodo e Invitaciones:** `verificar-orcid-code`, `get-orcid-works`, `create-zenodo-doi`, `send-invitation`, `accept-invitation`, `notify-new-user` *(webhook DB)*.
- **Intocables — Motor Social (Bluesky / AT Protocol):** `bsky-oauth-init`, `bsky-oauth-callback`, `bsky-lexicon-api`, `bsky-auth`, `bsky-check-status`, `bsky-create-post`, `bsky-create-reply`, `bsky-get-community-feed`, `bsky-get-post-thread`, `bsky-like-post`, `update-community-feed` *(cron)*, `bot-create-post`, `bot-welcome` *(webhook)*, `bsky-create-anchor-post`, `share-post` *(proxy OG)*.
- **Intocables — Video / Streaming / Eventos en Vivo:** `start-broadcast` *(Streamplace WHIP)*, `create-session-and-bsky-thread`, `create-youtube-live`, `stop-youtube-live`, `render-public-room` *(proxy OG `/l/:id`)*, `report-session`, `update-viewer-count`.
- **Automatización / Contenido:** `notify-editor-post` *(webhook Resend para artículos)*, `sync-youtube` *(cron)*, `sync-substack` *(cron)*.
- **IA (Evaluadas en Sección 4):** `generate-text`, `generate-image`.
- **Candidatas a auditoría / retiro:** `image-proxy` *(0 refs en repo; retirar tras migrar a R2)*, `zoom-signature` *(solo usada por el prototipo `inv/stream.js`)*, `crear-enlace-twitch` *(0 refs)*, `google-api-proxy` *(0 refs)*.

---

### 1.2 Inventario de archivos huérfanos, duplicados y código muerto

#### A. Seguros para eliminar o mover a `/_archive` en Etapa A (0 referencias activas)

| Archivo | Tamaño / Líneas | Motivo |
| :--- | :--- | :--- |
| `js/script.js` | 0 líneas (0 B) | Archivo completamente vacío sin referencias. |
| `css/00_style.css` | 620 líneas | Respaldo antiguo de `css/style.css` (0 refs; contiene 2 URLs viejas de ImgBB). |
| `js/00_main.js` | 102 líneas | Respaldo antiguo de `js/main.js` (0 refs). |
| `img/loading.svg` | 1.1 KB | Sin ninguna referencia en HTML/CSS/JS. |
| `json-nooc.json` | 32 líneas | JSON de muestra (sintácticamente inválido por `[...]`), 0 refs. |
| `inv/css/editor-studio.css` | 414 líneas | Duplicado anterior de `inv/css/editor.css` (0 refs). |
| `inv/js/c-editor.js` | 429 líneas | Versión 2.0 anterior de `inv/js/editor.js` (0 refs; expone API Key de ImgBB). |
| `live/00_live.html` | 62 líneas | Versión antigua de `live.html` (0 refs). |
| `live/css/01_live.css` | 154 líneas | Hoja de estilos antigua de Live (0 refs). |
| `live/js/01_live.js` | 240 líneas | Script antiguo de Live (0 refs). |
| `live/chat-listener.html` | 56 líneas | Listener antiguo de VDO.Ninja usado por `live.js` v1 (0 refs activas). |

#### B. Prototipos / Versiones paralelas (confirmar antes de archivar/eliminar)

| Conjunto de archivos | Situación actual | Recomendación |
| :--- | :--- | :--- |
| `inv/profile_v2.html`, `inv/css/profile_v2.css`, `inv/js/profile_v2.js` | Experimento "Centro de Identidad 2.0" (291 + 418 + 1,392 líneas). Ninguna página del sitio enlaza a `profile_v2.html`; toda la plataforma enlaza a `inv/profile.html`. | **Archivar o eliminar** (evita doble mantenimiento y 4 referencias extra a ImgBB). |
| `inv/sala-de-control-v2.html`, `inv/js/sala-de-control-v2.js`, `escenario.html` | Mixer v2 (10 slots VDO.Ninja + `escenario.html`). Ningún botón del Dashboard apunta a `sala-de-control-v2.html` (solo `sala-de-control.html` es enlazada). | Confirmar si el equipo lo usa por URL directa; si no, archivar para la fase futura de video. |
| `inv/stream.html`, `inv/css/stream.css`, `inv/js/stream.js`, `inv/js/layouts.js` + `supabase/functions/zoom-signature` | Estudio experimental basado en **Zoom Video SDK 2.2.5**. Sin ningún enlace entrante en toda la plataforma. | Confirmar si está descartado; si sí, archivar/retirar junto con `zoom-signature`. |
| `live/js/live.js` (1,207 líneas) | Reemplazado por `live/js/live2.0.js` en `live.html`. Solo lo cargaba `live/00_live.html`. | Archivar/eliminar junto con `live/00_live.html`. |
| `bio.html` vs `404.html` (467 líneas c/u) | Son **99.8% idénticos** (difieren en 1 sola línea: línea 422 usa `/l/${sess.id}` en `bio.html` y `/live.html?sesion=${sess.id}` en `404.html`). Ambos renderizan `/@username`. | Extraer su JS/CSS compartido o mantener un único origen de verdad para evitar divergencias. |

#### C. Código muerto detectado dentro de archivos activos

- `inv/dashboard.html` (L174–217): `<template id="template-editor-section">` nunca se monta (reemplazado por `/inv/editor.html`).
- `inv/js/editor.js` (L565–571): función `insertIntoEditor()` llama a `this.editorInstance.insertContent(...)` (método de TinyMCE que no existe en Editor.js).
- `inv/editor.html` (L173–180): bloque `#social-image-attach-section` permanentemente en `display: none`, reemplazado por `#social-image-preview-container`.
- `inv/css/editor.css` (L416–424): reglas `.tox-tinymce` residuales de TinyMCE.
- `inv/js/manager-estudio.js` (L340–429): modal inline `openModal()`/`studio-form` reemplazado por `/inv/configurar-sesion.html`.
- `53` llamadas `console.log` de depuración repartidas en archivos cliente (ej. `dashboard-main.js`, `editor.js`, `comunidad.js`, `sala-publica.js`).

---

## 2. Inventario Completo de ImgBB e Imágenes (Plan Cloudflare R2)

### 2.1 Resumen cuantitativo y alerta crítica de seguridad

- **Ocurrencias totales de `i.ibb.co`:** **186** ocurrencias distribuidas en **31 URLs únicas** (HTML, CSS, JS, `manifest.json`, `oauth-client-metadata.json` y 3 Edge Functions).
- **ALERTA CRÍTICA DE SEGURIDAD — API Key de ImgBB expuesta en Frontend:** La clave `89d606fc7588367140913f93a4c89785` está hardcodeada en texto plano en **6 archivos JS públicos**:
  1. `edu/js/nooc-editor.js` (L9, L314, L686, L705)
  2. `inv/js/configurar-sesion.js` (L10, L433, L778)
  3. `inv/js/editor.js` (L364, L680–681)
  4. `inv/js/event-editor.js` (L8, L133, L389)
  5. `inv/js/microsite-editor.js` (L10, L274)
  6. `inv/js/c-editor.js` (L283 — archivo legado)
- **Estado de `image-proxy`:** Solo existe en `supabase/functions/image-proxy/index.ts` (0 referencias activas en el código cliente). **Riesgo de seguridad:** hace `fetch(imageUrl)` a cualquier URL recibida en `?url=` sin lista blanca de dominios ni autenticación (vector SSRF / proxy abierto). Debe eliminarse o deshabilitarse tras migrar a R2.
- **Estado del Service Worker (`sw.js`):** Registrado en `index.html:430`, `comunidad.html:730` y `live.html:284`. El archivo actual `/sw.js` (`CACHE_NAME = 'ept-pwa-v2'`) **ya no intercepta `i.ibb.co` hacia `image-proxy`** (solo aplica *Network First* al mismo origen `self.location.origin`). Sin embargo, conviene subir `CACHE_NAME` a `ept-pwa-v3` tras la migración a R2 para purgar cachés antiguas de clientes PWA y verificar en Cloudflare Dashboard que ningún Worker externo siga reescribiendo `i.ibb.co` → `image-proxy`.

### 2.2 Todas las ocurrencias de `i.ibb.co` por tipo

#### A. Activos estáticos fijos a migrar al bucket de Cloudflare R2 (`https://cdn.epistecnologia.com/assets/...`)

| # | URL actual en `i.ibb.co` | Refs | Ruta destino sugerida en R2 | Archivos donde aparece |
| :--- | :--- | :---: | :--- | :--- |
| 1 | `https://i.ibb.co/hFRyKrxY/logo-epist-v3-1x1-c.png` | 73 | `/assets/brand/logo-epist-v3-1x1-c.png` | Favicons, headers, footers, `oauth-client-metadata.json:5`, `render-public-room:35`, `gen-imagen.html:253` (Canvas), `edu/js/nooc.js:851` (Certificado Canvas), `main.js:468`, `app.js:453`, `comunidad.js`, `sala-publica.js`, etc. |
| 2 | `https://i.ibb.co/B2t5Fm4x/logo-epist-v3-1x1.png` | 2 | `/assets/brand/logo-epist-v3-1x1.png` | `manifest.json:12,18` |
| 3 | `https://i.ibb.co/DHyTWkH0/LOGO-EDU.png` | 2 | `/assets/brand/logo-edu.png` | `edu/js/nooc-editor.js:213`, `edu/js/nooc.js:850` *(usado en Canvas)* |
| 4 | `https://i.ibb.co/BV0dKC2h/Portada-EPT-WEB.jpg` | 13 | `/assets/covers/portada-ept-web.jpg` | `index.html:24,30,151`, `edu/js/nooc-editor.js:364,378`, `edu/js/nooc.js:226`, `inv/js/manager-cursos.js:45`, `js/app.js:358,683`, `js/comunidad.js:1998,2426`, `live/js/live.js:971`, `share-post/index.ts:42` |
| 5 | `https://i.ibb.co/ZRmgqZ6h/eptlive-rrss.jpg` | 6 | `/assets/covers/eptlive-rrss.jpg` | `evento.html:11`, `js/evento.js:108`, `live.html:24,30`, `sala-publica.html:10`, `live/js/sala-publica.js:155` |
| 6 | `https://i.ibb.co/F4H4zGvN/Hero-ept.jpg` | 1 | `/assets/home/hero-ept.jpg` | `css/style.css:77` |
| 7 | `https://i.ibb.co/xqP7mCzM/luke-tanis-y-EQ9-TOa-L5-FM-unsplash.jpg` | 1 | `/assets/home/bg-section-1.jpg` | `css/style.css:1582` |
| 8 | `https://i.ibb.co/ymsYS3z4/CERN-202108-102-106.jpg` | 1 | `/assets/home/bg-cern.jpg` | `css/style.css:1587` |
| 9 | `https://i.ibb.co/Lq8sLDW/CERN-logo-PNG1.png` | 1 | `/assets/partners/cern-logo.png` | `index.html:110` |
| 10 | `https://i.ibb.co/sJzHXdqg/Rev-EPT-Edi-N02-A4.png` | 1 | `/assets/magazine/revista-n02.png` | `index.html:149` |
| 11 | `https://i.ibb.co/Xkz3V9PM/Portada-De-Revista-Epistecnologia-N1.jpg` | 1 | `/assets/magazine/revista-n01.jpg` | `index.html:150` |
| 12 | `https://i.ibb.co/9kDJPK5K/Whisk-7b4dfc4406.jpg` | 1 | `/assets/home/video-featured-poster.jpg` | `js/app.js:46` |
| 13 | `https://i.ibb.co/x8JbV61H/a-futuristic-digital-artwork-depicting-a-k9-Jb0c-3-R0u8by-Ev-GGOrw-x-Ait-Jamg-RCat9-GLc-O810jg.jpg` | 2 | `/assets/home/community-feature.jpg` | `js/app.js:113,819` |
| 14 | `https://i.ibb.co/FL1LMXPK/7b4da18ac81f.jpg` | 1 | `/assets/home/card-feature-2.jpg` | `js/app.js:129` |
| 15 | `https://i.ibb.co/F42PGTLf/Leonardo-Phoenix-10-A-vibrant-ornate-podcast-artwork-with-a-pr-1.jpg` | 1 | `/assets/home/podcast-artwork.jpg` | `js/app.js:1245` |
| 16–24 | **9 logos de instituciones aliadas en `js/app.js` (L73–94, 2x c/u):** `Universita-t-Potsdam`, `BMZ-Logo`, `Culture-logo`, `DAAD-LOGO-100-an-os`, `HRKEFM16.gif`, `Logo-DIES-MOI-sin-10-an-os`, `NMT-Logo2021`, `U-Austral-de-Chile`, `UCSP-en-letras-negras-Arequipa-1` | 18 | `/assets/partners/*.{png,jpg,gif}` | `js/app.js:73–94` |

*(Las 3 URLs restantes en `css/00_style.css:317,335` y `live/js/live.js:505` desaparecen al eliminar los archivos legados).*

> **Nota crítica sobre CORS en R2:** `inv/gen-imagen.html:253`, `edu/js/nooc-editor.js:213` y `edu/js/nooc.js:850–851` dibujan el logo en `<canvas>` con `img.crossOrigin = "Anonymous"` y luego exportan con `canvas.toDataURL()`. El bucket de Cloudflare R2 **debe** tener política CORS habilitada (`AllowedOrigins: ["https://epistecnologia.com", ...]`, `AllowedMethods: ["GET", "HEAD"]`) y cabecera `Cross-Origin-Resource-Policy: cross-origin` para compatibilidad con COEP.

#### B. Placeholders de `i.ibb.co` que deben reemplazarse por DiceBear v9 (`https://api.dicebear.com/9.x/shapes/svg?seed=...`)

| URL actual | Refs | Destino según `rules.md` |
| :--- | :---: | :--- |
| `https://i.ibb.co/61fJv24/default-avatar.png` | 39 | Reemplazar por DiceBear v9 con semilla (`user.id`, `username` o `display_name`) en `404.html`, `bio.html`, `inv/js/*`, `js/app.js`, `js/comunidad.js`, `js/evento.js`, `js/site.js`, `live/js/sala-publica.js`, `bsky-create-reply/index.ts`. |
| `https://i.ibb.co/wzn25c8/default-avatar.png` | 3 | Reemplazar por DiceBear v9 en `inv/js/directorio.js:93` y `js/main.js:133,185`. |
| `https://i.ibb.co/Vt9tv2D/default-placeholder.png` | 5 | Reemplazar por DiceBear v9 (semilla por `id`/`slug`) o portada R2 por defecto en `js/evento.js:239,265` y `js/site.js:54,110,130`. |
| `https://i.ibb.co/xL3nC4y/qr-placeholder.png` | 1 | En `inv/profile.html:792` (tarjeta pasaporte): reemplazar por SVG local o generación dinámica. |
| Textos placeholder en `<input>` | 2 | `inv/profile.html:252,254`, `inv/profile_v2.html:151–152`, `edu/nooc-editor.html:61` (eliminar menciones a `imgbb.com`). |

---

### 2.3 Inventario de formularios y modales donde el usuario sube o pega imágenes

Todos estos puntos deberán conectarse al **Módulo Unificado de Imágenes en Vanilla JS** (subida directa a Cloudflare Worker → R2 Binding con validación JWT de Supabase + opción de pegar URL externa validada):

| Módulo | Archivo y Elementos | Mecanismo actual | Destino en BD / Uso |
| :--- | :--- | :--- | :--- |
| **Perfil (Usuario)** | `inv/profile.html` (`#avatar-url`, L252–254) + `inv/js/profile.js:717` | Solo pegado manual de URL (sugiere `imgbb.com`). Sin botón de subida directa. | `profiles.avatar_url` |
| **Dashboard (Admin Comunidad)** | `inv/dashboard.html` (`#admin-edit-modal`, `#edit-avatar-url`, L300) + `inv/js/manager-comunidad.js:185` | Solo pegado manual de URL. | `profiles.avatar_url` |
| **Microsites (Portada, SEO y Patrocinadores)** | `inv/microsite-editor.html` (`#file-cover-image` / `#cover-image-url`, `#file-seo-image` / `#seo-image-url`) + `inv/js/microsite-editor.js:427` (`.sponsor-logo-url`) | Portada y SEO suben directo a ImgBB con API Key expuesta; logos de patrocinadores solo aceptan URL manual. | `projects.microsite_content` (`cover.imageUrl`, `seo.imageUrl`, `custom_modules[].sponsors[].logoUrl`) |
| **Eventos (Portada, SEO, Ponentes y Programa)** | `inv/event-editor.html` (`#file-event-cover`, `#file-event-seo`) + `inv/js/event-editor.js` (`.speaker-avatar`, `.program-item-cover-url`, L339–360) | 4 campos suben directo a ImgBB con API Key expuesta (`setupImageUploads` + `handleNestedUpload`). | `events.cover_url`, `events.main_content.seo.imageUrl`, `event_editions.speakers[].avatarUrl`, `event_editions.program[].itemCoverUrl` |
| **Editor Omnicanal (Estudio)** | `inv/editor.html` + `inv/js/editor.js`: 1) Bloque Imagen de Editor.js (L364); 2) Botón `#upload-imgbb-btn` del Lightbox IA (L668); 3) `#social-image-upload` (L649) | (1) y (2) suben directo a ImgBB con API Key expuesta. (3) convierte a Base64 (límite 1 MB) y lo envía a `bsky-lexicon-api` / `bot-create-post` (Bluesky blob — **NO tocar lógica ATProto**). | `posts.content` (JSON blocks `file.url`) + Bluesky embed |
| **Configurar Sesión (Live)** | `inv/configurar-sesion.html` (`#file-thumbnail`, `#session-thumbnail`, `#btn-use-img`) + `inv/js/configurar-sesion.js:433,778` | Sube archivo local o imagen generada por IA directo a ImgBB con API Key expuesta. | `sessions.thumbnail_url` |
| **Constructor NOOCs (EDU)** | `edu/nooc-editor.html` (`#thumbnail-upload-box`, `#course-thumbnail-url`, `#inst-logo`) + `edu/js/nooc-editor.js:314,686,705` | Portada, imagen IA y bloque imagen de Editor.js suben directo a ImgBB con API Key expuesta; `#inst-logo` solo URL manual. | `nooc_courses.thumbnail_url`, `nooc_courses.institution_logo`, `nooc_lessons.content_payload` |
| **Comunidad (Posts sociales)** | `comunidad.html:346` + `js/comunidad.js:913,977` | Adjunta imagen a Bluesky vía Base64 → `bsky-lexicon-api`. | Bluesky PDS (intocable) |

---

### 2.4 Tablas y columnas de Supabase para el script de migración de URLs (`i.ibb.co` → R2)

Para no perder ninguna imagen ya guardada en producción cuando ImgBB deje de usarse o falle, el script de migración (descarga desde `i.ibb.co` → subida a R2 → `UPDATE` en PostgreSQL) debe auditar y migrar las siguientes tablas/columnas reales detectadas en el código:

| Tabla | Columna(s) | Tipo | Campos internos con URLs de imagen |
| :--- | :--- | :--- | :--- |
| `profiles` | `avatar_url` | `text` | URL directa de avatar del investigador. |
| `projects` | `microsite_content` | `jsonb` | `cover.imageUrl`, `seo.imageUrl`, `custom_modules[*].sponsors[*].logoUrl`, y posibles `<img src="https://i.ibb.co/...">` dentro de `summary.content` o `custom_modules[*].content`. |
| `events` | `cover_url`, `main_content`, `registration_thank_you_message` | `text` / `jsonb` | `cover_url`; `main_content.seo.imageUrl`; posibles `<img>` en `main_content.about`, `main_content.callForPapers`, `registration_thank_you_message`. |
| `event_editions` | `speakers`, `program` | `jsonb` | `speakers[*].avatarUrl`; `program[*].itemCoverUrl`. |
| `sessions` | `thumbnail_url` | `text` | Miniatura de sesiones en vivo / programadas. |
| `posts` | `content` | `jsonb` *(o `text` legacy)* | Bloques `type: "image"` → `blocks[*].data.file.url`, o `<img src="...">` si existen artículos antiguos en HTML. |
| `nooc_courses` | `thumbnail_url`, `institution_logo` | `text` | Portada del NOOC y logo institucional. |
| `nooc_lessons` | `content_payload` | `jsonb` | Bloques de Editor.js `blocks[*].data.file.url`. |
| `knowledge_base` | `image_url` | `text` | Verificar si algún registro importado contiene URLs de `i.ibb.co`. |
| `live_chat_messages` / `golive_chat` | `user_avatar` | `text` | *(Opcional/histórico)* Snapshots de avatares guardados en mensajes antiguos (`sala-publica.js:566`). |

---

## 3. Mapa de Migración de Editores (TinyMCE → Quill.js)

### 3.1 Inventario completo de editores enriquecidos en el repositorio

El repositorio usa actualmente **dos librerías distintas** de edición enriquecida en producción:

| Archivo HTML | Archivo JS | Librería actual | Selectores / Campos | Tabla y Columna en Supabase | Formato guardado | Renderizador público |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `inv/microsite-editor.html` | `inv/js/microsite-editor.js` | **TinyMCE 6** *(CDN `tiny.cloud` con API key expuesta)* | `#summary-content` | `projects.microsite_content` → `summary.content` | **HTML string** (`<p>`, `<strong>`, `<em>`, `<ul>`, `<ol>`, `<a>`, estilos de alineación/color) | `js/site.js:63` (`innerHTML` dentro de `#summary-content`) |
| `inv/event-editor.html` | `inv/js/event-editor.js` | **TinyMCE 6** *(CDN `tiny.cloud` con API key expuesta)* | `#event-about`, `#event-call-for-papers`, `#event-thank-you-message` | `events.main_content` → `about`, `callForPapers`; `events.registration_thank_you_message` | **HTML string** | `js/evento.js:135,140,308` (`innerHTML` dentro de `.prose` y modal) |
| `inv/editor.html` | `inv/js/editor.js` | **Editor.js** (`@editorjs/editorjs` + header, list, image, raw) | `#editorjs` | `posts.content` | **JSON de bloques** (`{ blocks: [...] }`) | `supabase/functions/notify-editor-post/index.ts:45` *(webhook)* y `js/site.js:182` *(⚠️ actualmente roto)* |
| `edu/nooc-editor.html` | `edu/js/nooc-editor.js` | **Editor.js** (`@editorjs/editorjs` + header, list, image, raw) | `#editorjs-${les.id}` *(múltiples instancias por lección)* | `nooc_lessons.content_payload` | **JSON de bloques** (`{ blocks: [...] }`) | `edu/js/nooc.js` *(renderizador de bloques Editor.js)* |

*(Además existen restos muertos de TinyMCE en `inv/css/editor.css:416–424`, `inv/js/editor.js:565–571` y `inv/dashboard.html:174–217`.)*

### 3.2 Análisis de compatibilidad al migrar a Quill.js (Tema Snow vía CDN)

1. **Migración directa y obligatoria (TinyMCE → Quill.js):**
   - **`inv/microsite-editor.html` + `inv/js/microsite-editor.js`:** Reemplazar `<script src="cdn.tiny.cloud/...">` por Quill 2.x CDN (`quill.snow.css` + `quill.js`).
     - Carga de datos previos de TinyMCE: usar `quill.clipboard.dangerouslyPasteHTML(content.summary?.content || '')`.
     - Guardado: `quill.getSemanticHTML()` (en Quill 2) o `quill.root.innerHTML` (tratando `<p><br></p>` vacío como `""`).
     - Compatibilidad CSS en `css/site.css` y `css/evento.css`: Quill usa clases `.ql-align-center`, `.ql-align-right`, `.ql-align-justify` en lugar de `style="text-align:..."` que generaba TinyMCE; añadir esas 3 reglas de utilidad en `css/site.css` y `css/evento.css` garantiza paridad visual total tanto con contenido viejo de TinyMCE como con contenido nuevo de Quill.
     - Oportunidad adicional: los módulos custom de tipo `text` en Microsites (`inv/js/microsite-editor.js:343`, actualmente `<textarea class="module-content">` con etiqueta "Contenido HTML") pueden también potenciarse con Quill si se desea.
   - **`inv/event-editor.html` + `inv/js/event-editor.js`:** Reemplazar las 3 instancias de TinyMCE (`#event-about`, `#event-call-for-papers`, `#event-thank-you-message`) por 3 instancias de Quill Snow con toolbar equivalente (`bold`, `italic`, `align`, `list`, `link`, `color`, `clean`) y tema oscuro coherente en `inv/css/event-editor.css`.
     - Eliminar la API Key expuesta de TinyMCE (`wac03ii8izevsozn0if0ssfme0syw62i0zw7szp05f8trx3o`) de ambos HTML.
     - Adaptar las funciones de IA (`handleAIClick` y `handleAIGeneration`) para leer texto con `quill.getText()` e insertar el resultado HTML con `quill.clipboard.dangerouslyPasteHTML(result)`.

2. **Decisión arquitectónica sobre Editor.js (`inv/editor.html` y `edu/nooc-editor.html`):**
   - `inv/editor.html` y `edu/nooc-editor.html` **no usan TinyMCE**, sino **Editor.js** con almacenamiento en JSON de bloques.
   - **Precaución crítica:** `supabase/functions/notify-editor-post/index.ts` (webhook que envía artículos a revisión editorial) espera `newPost.content.blocks` (formato Editor.js), y `edu/js/nooc.js` renderiza `nooc_lessons.content_payload.blocks`.
   - **Recomendación:**
     - En la Etapa C, migrar primero los 2 editores **TinyMCE → Quill.js** (`microsite-editor` y `event-editor`) y corregir el bug de `js/site.js:182` para que renderice **tanto HTML string como JSON de bloques Editor.js**.
     - Mantener Editor.js en `inv/editor.html` y `edu/nooc-editor.html` (solo migrando su uploader de imágenes de ImgBB → R2 y preservando `isProgrammaticChange`), **salvo** que decidas unificar también `inv/editor.html` a Quill.js — en cuyo caso habría que actualizar en paralelo `notify-editor-post/index.ts` para aceptar tanto HTML string como JSON legacy `blocks`.

---

## 4. Auditoría de UX/UI, Navegación, Bugs Detectados y Edge Functions de IA

### 4.1 Inconsistencias de navegación y oportunidades de simplificación UX/UI

| Área | Problema detectado | Oportunidad de mejora (sin tocar sistemas intocables) |
| :--- | :--- | :--- |
| **Dependencia frágil de `sessionStorage`** | `microsite-editor.html`, `event-editor.html`, `configurar-sesion.html` y `nooc-editor.html` dependen de `sessionStorage` (`activeProject`, `activeEvent`, `activeCourse`). Además, `manager-proyectos.js:14` borra `activeProject` cada vez que vuelves al Dashboard. Si el usuario recarga una pestaña nueva o abre un enlace directo, el editor lo expulsa. | Soportar parámetros en URL (`?projectId=`, `?eventId=`, `?courseId=`) como fuente primaria y usar `sessionStorage` solo como fallback. |
| **Navegación fragmentada entre módulos** | El usuario salta entre 5 estilos de header distintos: `inv/dashboard.html` (sidebar lateral + bottom-nav móvil), `inv/profile.html` (navbar superior pública), `inv/editor.html` (topbar oscura fija), `inv/microsite-editor.html` (topbar blanca sin modo oscuro) y `inv/event-editor.html` (topbar oscura fija). No hay navegación directa entre Dashboard ↔ Microsites ↔ Eventos ↔ Perfil sin volver atrás. | Crear una barra/shell de navegación coherente compartida (breadcrumbs + accesos rápidos + selector de tema sincronizado con `localStorage`). |
| **Temas claro/oscuro desincronizados** | `inv/event-editor.html` y `inv/configurar-sesion.html` fuerzan `<body class="dark-theme">` sin botón de cambio; `inv/microsite-editor.html` no lee `localStorage.theme` y queda siempre en modo claro; `site.html` usa `palette-light` en lugar de `dark-theme`. | Sincronizar todos los editores y vistas de `/inv/` con el mismo token `localStorage.getItem('theme')` y variables CSS del sistema Neo-Renacimiento Digital. |
| **URLs públicas inconsistentes** | La plataforma mezcla rutas limpias de Cloudflare Worker con rutas `.html`: eventos usan `/e/:slug` en `event-editor.js:86`, pero `/evento.html?slug=` en `manager-eventos.js:46,52` y `site.js:109`; sesiones usan `/l/:id` en `bio.html:422` y `evento.js:238`, pero `/live.html?sesion=` en `manager-estudio.js:153` y `404.html:422`; perfiles usan `/@user` en `sala-publica.js:235`, pero `/bio.html?u=` en `manager-comunidad.js:79`. | Estandarizar todos los enlaces compartibles a las rutas limpias oficiales (`/p/:slug`, `/e/:slug`, `/l/:id`, `/@:username`). |
| **Flujo de Microsites y Eventos recargado** | `microsite-editor.html` presenta 5 fieldsets largos en una sola columna sin vista previa en vivo ni guía por pasos; `event-editor.html` oculta las ediciones en una pestaña separada donde los cambios de una edición solo se guardan si el panel está abierto al pulsar "Publicar Cambios" en el header superior (confuso si se cambia de edición sin guardar). | Convertir ambos constructores en un flujo limpio con navegación lateral por secciones/pasos, indicador de cambios sin guardar y guardado explícito por edición. |
| **Fricción en Paso 1 del Dashboard** | El Dashboard obliga a elegir un proyecto cada vez que se entra, y al escribir en el buscador de proyectos (`manager-proyectos.js:126`), deshabilita erróneamente las tarjetas independientes (`Mis Sesiones`, `Cursos`, `Podcast`, `Generar Imagen`). | Permitir recordar el último proyecto o mostrar selector rápido en el header, y corregir el filtro para que nunca bloquee herramientas independientes. |

---

### 4.2 Bugs técnicos verificados en el código

#### Severidad Alta (Funcionalidad rota o riesgo de seguridad)

1. **Botones de IA completamente rotos en `inv/microsite-editor.js` (L307–315) y `inv/microsite-editor.html` (L71):**
   - Invoca `generate-text` enviando `{ prompt }`, pero la Edge Function exige `{ textContent, promptType, customPrompt }` y responde `400 Tipo de prompt no válido`.
   - Lee `data.text`, cuando la función devuelve `data.result` (`undefined`).
   - El botón `#ai-rewrite-summary` no tiene atributo `data-target="summary-content"`, por lo que `targetId` es `undefined`.
2. **Botones "Mejorar redacción" de IA muertos en `inv/event-editor.html` (L89, L97) vs `inv/js/event-editor.js` (L173, L180):**
   - El HTML usa clase `.btn-ai-text`, pero el JS busca `.ai-button-text`. Los clics nunca disparan la IA.
3. **Artículos publicados en Microsites se muestran como `[object Object]` (`js/site.js:182`):**
   - `inv/js/editor.js` guarda `posts.content` como JSON de bloques Editor.js, pero `js/site.js:182` hace `.innerHTML = post.content`.
4. **API Keys expuestas en el cliente:**
   - ImgBB API Key `89d606fc7588367140913f93a4c89785` en 6 archivos JS.
   - TinyMCE Cloud API Key en `inv/microsite-editor.html` y `inv/event-editor.html`.
   - `supabase/functions/image-proxy/index.ts` actúa como proxy SSRF abierto sin lista blanca ni auth.
5. **Panel Admin de Comunidad no guarda ni filtra (`inv/js/manager-comunidad.js:7`):**
   - `dashboard-main.js:56` y `manager-navegacion.js:80` validan `userProfile.role === 'admin'`, pero `manager-comunidad.js:7` comprueba `userProfile.is_admin === true`. Si el admin tiene `role = 'admin'` sin columna booleana `is_admin`, `initListeners()` jamás se ejecuta.
6. **Listeners duplicados al navegar en el Dashboard (acciones múltiples / borrados duplicados):**
   - `inv/js/dashboard-main.js` (L172/183 + L343 y L227 + L349): vincula clicks directos Y delegación global sobre `#open-bsky-modal` y `#bsky-oauth-start-btn` (dispara doble OAuth init).
   - `inv/js/manager-eventos.js:63`, `inv/js/manager-cursos.js:76` y `inv/js/manager-contenido.js:8`: carecen de guardia `listenersAttached`; cada visita a la pestaña apila un listener adicional.

#### Severidad Media (Errores visibles de UX, enlaces rotos y COEP)

7. **Enlaces internos rotos (404):** `/directorio.html` en `inv/dashboard.html:385` y `inv/directorio.html` (la ruta real es `/inv/directorio.html`). Además, `inv/dashboard.html:388–389` tiene dos ítems de menú móvil apuntando a `#`.
8. **Botón de Cerrar Sesión inoperativo en `inv/editor.html:48`:** `#logout-btn` no tiene ningún `addEventListener` en `inv/js/editor.js`.
9. **Reinserción repetida del contexto del proyecto en borradores (`inv/js/editor.js:411 → 338–344`):** cada vez que se abre un borrador (`loadPost`), llama a `setProjectFocus()`, que inserta incondicionalmente un nuevo párrafo `Contexto del Proyecto:` al documento.
10. **IDs HTML duplicados en `edu/nooc-editor.html` (L97–100 y L109–112):** `#inst-fields`, `#inst-name` y `#inst-logo` aparecen dos veces en el mismo DOM.
11. **Placeholders DiceBear rotos por sintaxis literal:**
    - `live/js/live2.0.js:53`: comillas simples `'...seed=invitado_${randomSeed}'` (variable no interpolada y no definida).
    - `comunidad.html:207`: literal `src="https://api.dicebear.com/9.x/shapes/svg?seed=${p.username}"` en HTML estático.
12. **Buscador de proyectos deshabilita herramientas libres (`inv/js/manager-proyectos.js:126`):** al filtrar, añade `.disabled` a todas las `.creation-card` incluyendo `view-live`, `courses`, `podcast` e `image`.
13. **Icono roto en modal de ponentes (`js/evento.js:301`):** usa `fa-brands fa-globe` en lugar de `fa-solid fa-globe`.
14. **Crash potencial si un proyecto no tiene autores ni DOI (`js/site.js:56`):** `project.authors.join(', ')` falla si `authors` es `null`.
15. **Ausencia generalizada de `credentialless="true"` en `<iframe>`:** actualmente **0 de ~45 iframes** embebidos en el repo tienen el atributo `credentialless="true"` requerido por `rules.md` (sección 3.5) para compatibilidad con cabeceras COEP (especialmente crítico en `inv/podcast-studio.html`, `inv/gen-imagen.html`, `js/site.js`, `js/app.js`, `live/js/sala-publica.js`, `js/comunidad.js`).
16. **Retraso artificial de 1 segundo en aulas NOOC (`edu/nooc.html` + `edu/js/nooc.js:7,71`):** `edu/nooc.html` no incluye `/js/main.js`, por lo que `nooc.js` espera un `setTimeout(..., 1000)` de emergencia para auto-disparar `mainReady`.
17. **Sin control de autenticación en `inv/gen-imagen.html`:** cualquier visitante anónimo puede abrir la herramienta e invocar `generate-image`.

---

### 4.3 Auditoría de Edge Functions de IA (`generate-text` y `generate-image`)

| Función | Proveedor y Modelo Actual | Problemas Detectados | Evaluación y Recomendación |
| :--- | :--- | :--- | :--- |
| **`supabase/functions/generate-text/index.ts`** | **Pollinations AI** (`https://gen.pollinations.ai/v1/chat/completions`) con `model: "mistral"` | 1. **Sin validación JWT** (cualquiera con la `anon key` puede consumir tu cuota de `POLLINATIONS_API_KEY`).<br>2. Alias genérico `"mistral"` sin versión fijada ni parámetros `temperature`/`max_tokens`.<br>3. Sin modo JSON estructurado (crítico para `edu/js/nooc-editor.js`, que parsea JSON de la respuesta).<br>4. Usa `deno.land/std@0.168.0` obsoleto y carece de `deno.json`. | **Conviene actualizar y endurecer.** Manteniendo el mismo contrato `{ textContent, promptType, customPrompt } → { result }`:<br>• Añadir verificación de sesión Supabase (`supabase.auth.getUser()`).<br>• Evaluar migrar a **Gemini 2.5 Flash** (API oficial de Google con `GEMINI_API_KEY` en secretos de Supabase, excelente español académico, rápido, económico y con salida JSON confiable) o fijar un modelo superior dentro de Pollinations (`openai` / `gemini` / `mistral-small`) si prefieres mantener un solo proveedor. |
| **`supabase/functions/generate-image/index.ts`** | **Pollinations AI** (`https://gen.pollinations.ai/image/...`) con `engine = 'flux'` por defecto (y `'z-image'` enviado desde `editor.html` y `configurar-sesion.html`) | 1. **Sin validación JWT.**<br>2. Envía `POLLINATIONS_API_KEY` en el query string (`&key=...`) en lugar de cabecera `Authorization: Bearer`.<br>3. En `catch` devuelve HTTP **`200`** (`{ success: false, error }`), ocultando errores a `supabase.functions.invoke()` y rompiendo el frontend que espera `data.image`.<br>4. Hardcodea `data:image/jpeg;base64,` aunque el servidor devuelva PNG/WebP.<br>5. Desajuste de estilos: `edu/js/nooc-editor.js:162` envía `style: 'photographic'` (no existe en el `if` del backend, que espera `'realistic'`). | **Conviene corregir y modernizar.**<br>• Añadir validación JWT + pasar API key por cabecera `Authorization: Bearer`.<br>• Devolver HTTP `400/500` en errores y leer el `Content-Type` real del blob.<br>• Mapear correctamente todos los estilos (`photographic` → `realistic`, `comic`, etc.).<br>• Validar los slugs vigentes de modelos en `gen.pollinations.ai` (`flux`, `turbo`, `zimage` vs `z-image`, `gptimage`) o evaluar **Imagen 3 / Gemini Image** si se busca mayor consistencia tipográfica y editorial. |

---

## 5. Plan de Ejecución por Etapas (Rama `modernizacion`)

Orden secuencial recomendado (de base limpia e infraestructura segura → migración de editores → modernización UX/UI), respetando en todo momento los **Sistemas Intocables** de `rules.md`:

### Etapa A — Limpieza del Repositorio y Higiene Base
- Normalizar la ruta `.antigravity/.antigravity/rules.md` → `.antigravity/rules.md`.
- Eliminar archivos muertos confirmados (`js/script.js`, `css/00_style.css`, `js/00_main.js`, `img/loading.svg`, `json-nooc.json`, `inv/css/editor-studio.css`, `inv/js/c-editor.js`, `live/00_live.html`, `live/css/01_live.css`, `live/js/01_live.js`, `live/js/live.js`, `live/chat-listener.html`).
- Confirmar y archivar/retirar prototipos no usados (`inv/profile_v2.*`, `inv/stream.*` + `zoom-signature`, `inv/sala-de-control-v2.*` + `escenario.html`).
- Eliminar código muerto dentro de archivos activos (`#template-editor-section`, `insertIntoEditor()`, `.tox-tinymce`, `openModal()` antiguo de `manager-estudio.js`) y reducir `console.log` innecesarios.

### Etapa B — Infraestructura Cloudflare R2, Seguridad de Imágenes y Eliminación de ImgBB
1. **Cloudflare R2 + Worker de Subida Segura:**
   - Configurar bucket R2 con dominio público (`https://cdn.epistecnologia.com`) y cabeceras CORS + `Cross-Origin-Resource-Policy: cross-origin`.
   - Crear Cloudflare Worker (con R2 Binding directo) que valide el JWT del usuario de Supabase, verifique MIME (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) y tamaño máximo (ej. 5 MB), suba el archivo con ruta organizada (`uploads/{userId}/{timestamp}-{uuid}.{ext}`) y devuelva la URL del CDN.
2. **Migración de Activos Estáticos y Placeholders:**
   - Subir los 24 activos estáticos fijos a `cdn.epistecnologia.com/assets/...` y reemplazar las referencias en HTML, CSS, JS, `manifest.json`, `oauth-client-metadata.json` y Edge Functions (`render-public-room`, `share-post`).
   - Reemplazar todos los `default-avatar.png` y `default-placeholder.png` por DiceBear v9 (`https://api.dicebear.com/9.x/shapes/svg?seed=...`) y corregir `live2.0.js:53` y `comunidad.html:207`.
3. **Módulo Unificado de Imágenes en Frontend (`/js/image-uploader.js`):**
   - Componente reutilizable en Vanilla JS que soporte subida directa al Worker R2 + pegado de URL externa validada + vista previa.
   - Integrarlo en Perfil, Dashboard Admin, Microsites (portada, SEO y patrocinadores), Eventos (portada, SEO, ponentes y programa), Editor Omnicanal, Configurar Sesión y NOOC Editor.
   - Eliminar por completo la API Key `89d606fc7588367140913f93a4c89785` de todos los archivos del repositorio.
4. **Script de Migración de BD + Cierre:**
   - Ejecutar script auditable (con modo `--dry-run`) para migrar URLs existentes de `i.ibb.co` a R2 en las tablas de Supabase listadas en la Sección 2.4.
   - Actualizar `CACHE_NAME` en `sw.js` y retirar `supabase/functions/image-proxy`.

### Etapa C — Migración de Editores (TinyMCE → Quill.js) y Compatibilidad de Contenido
- Migrar `inv/microsite-editor.html` + `inv/js/microsite-editor.js` a **Quill.js 2 (tema Snow vía CDN)**.
- Migrar `inv/event-editor.html` + `inv/js/event-editor.js` (3 campos) a **Quill.js 2 (tema Snow vía CDN)** y eliminar la API Key de TinyMCE.
- Añadir estilos `.ql-align-*` en `css/site.css` y `css/evento.css` para compatibilidad retroactiva total con HTML previo de TinyMCE.
- Corregir `js/site.js:182` para renderizar tanto artículos en HTML como en JSON de bloques Editor.js (solucionando el bug `[object Object]`).
- *(Opcional según tu decisión)* Evaluar si mantener Editor.js en `inv/editor.html` y `edu/nooc-editor.html` (ya libre de ImgBB gracias a Etapa B) o migrarlos también a Quill.js actualizando `notify-editor-post`.

### Etapa D — Corrección de Bugs Críticos, Endurecimiento de IA y COEP
- Corregir los bugs detectados en `microsite-editor.js`, `event-editor.js` (`.btn-ai-text`), `dashboard-main.js`, `manager-eventos.js`, `manager-cursos.js`, `manager-contenido.js`, `manager-comunidad.js` (`role === 'admin'`), `manager-proyectos.js` (filtro), `inv/editor.js` (logout + contexto repetido), `edu/nooc-editor.html` (IDs duplicados), `inv/dashboard.html` y `inv/directorio.html` (`/directorio.html`), `js/evento.js` (`fa-solid fa-globe`), `inv/gen-imagen.html` (guard de sesión) y `edu/nooc.html`.
- Añadir `credentialless="true"` en los `<iframe>` embebidos pertinentes para cumplimiento estricto de COEP.
- Endurecer y actualizar `supabase/functions/generate-text` y `supabase/functions/generate-image` (validación JWT, códigos HTTP correctos, API key por header, actualización de modelos IA).

### Etapa E — Modernización UX/UI y Navegación Unificada
- Unificar shell de navegación, breadcrumbs y tema claro/oscuro sincronizado entre Perfil, Dashboard, Editor Omnicanal, Microsites, Eventos, Live y Comunidad.
- Soportar navegación por URL (`?projectId=`, `?eventId=`, `?courseId=`) eliminando la fragilidad de `sessionStorage`, y unificar enlaces públicos a rutas limpias (`/p/`, `/e/`, `/l/`, `/@`).
- Simplificar paso a paso la experiencia de creación en `microsite-editor.html` y `event-editor.html` bajo la estética **Neo-Renacimiento Digital** (Bento Cards limpias, Mobile-First, feedback visual claro y sin perder ningún campo de la base de datos).

### Etapa F — Verificación Integral (QA) antes de Merge
- Checklist de regresión sobre todos los **Sistemas Intocables** (Auth, ORCID, Zenodo, Bluesky OAuth + feed, Streamplace/VDO.ninja, `isProgrammaticChange`, envío de correo editorial solo para artículos, etiquetas Open Graph).
- Verificación en escritorio y móvil, modo claro y oscuro, y cero referencias residuales a `ibb.co`, `imgbb` o `tiny.cloud`.
