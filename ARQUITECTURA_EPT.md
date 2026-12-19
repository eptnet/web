# Arquitectura Operativa — Epistecnología (`epistecnologia.com`)

> **Mapa vivo de producción** basado en auditoría directa de la rama `main`.  
> **Proyecto Supabase:** `seyknzlheaxmwztkfxmk` (`https://seyknzlheaxmwztkfxmk.supabase.co`)  
> **CDN Multimedia (Cloudflare R2):** `https://cdn.img.epistecnologia.com` (bucket `img-ept-cdn`, Worker `epistecnologia-r2-uploader`)  
> **Service Worker oficial:** `/sw.js` (`ept-cache-v9-coleccion-impacto`)

---

## 1. Mapa de Módulos Frontend

### 1.1 Mundo Público (Header Editorial + Footer Global + Radio EPT + Navegación Móvil PWA)

| Archivo HTML | CSS Principal | JS Asociado | SW | Flujos críticos que protege |
| :--- | :--- | :--- | :---: | :--- |
| `index.html` | `/css/ept-design-system.css`, `/css/home-editorial.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/js/app.js`, `/js/applive.js`, `/js/impact-strip.js` | `/sw.js` | Portada editorial, buscador sobre `knowledge_base`, cruce con `profiles`/ORCID, Hero Live dinámico, próximo evento, videos On-Demand, mockup 3D de revista, franja editorial de impacto y Radio EPT persistente. |
| `comunidad.html` | `/css/ept-design-system.css`, `/css/comunidad.css`, `/css/video-player.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/js/video-player.js`, `/js/comunidad.js` | `/sw.js` | Feed multi-ágora (`#EPTcomunidad`, `#EPTsociales`, `#EPTtech`, `#EPTedu`), compositor inline y modal (`#post-form-template`), historias, OAuth Bluesky, GoLive WebRTC/Streamplace, Minuto Cultural (Shorts 9:16), auto-ocultado móvil (`<= 768px`). |
| `live.html` | `/css/ept-design-system.css`, `/live/css/live.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/live/js/live2.0.js` | `/sw.js` | Hero TV dinámico, ocultación automática de bloque "En Vivo" sin sesiones activas, agenda de eventos, catálogo On-Demand y salto a salas públicas (`/l/*`). |
| `inv/directorio.html` | `/css/ept-design-system.css`, `/inv/css/directorio.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/inv/js/directorio.js` | — | Directorio Curado con gate zero-flash (`.ept-auth-gated`), RPC `get_curated_directory_authors()` (ORCID o clasificación), filtros (`Todos`, `Verificados EPT`, `Autor Científico`, `Autor Cultural`, `Con ORCID`) y Check de Verificado EPT exclusivo. |
| `edu/index.html` | `/css/ept-design-system.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/edu/js/campus.js` | — | Catálogo público de nano-cursos NOOC, matrícula, expediente del estudiante y puente OAuth Bluesky. |
| `servicios.html` | `/css/ept-design-system.css` | `/js/main.js`, `/js/ept-radio-player.js` | — | Oferta institucional de servicios editoriales, producción multimedia y contacto directo. |
| `app.html` | `/css/ept-design-system.css` | `/js/main.js`, `/js/ept-radio-player.js` | `/sw.js` | Hub PWA adaptativo (Modo Investigador con 6 accesos rápidos, `/@username` + ORCID/Bluesky; Modo Visitante táctil 2×2 + artículos `knowledge_base`; selector de inicio `ept_pwa_start_view` con escape `?hub=1`). |
| `doi.html` | `/css/ept-design-system.css`, `/css/doi.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/js/applive.js`, `/js/impact-strip.js`, `/js/doi.js` | `/sw.js` | Repositorio / Catálogo oficial DOI (`/doi`, alias `/repositorio`), **Colección Editorial** 3D circular infinita sincronizada con el buscador (`increment_platform_search`), franja de impacto, filtros por formato/origen/año, portadas rotativas de 6 tonos, CTA inteligente **Publicar en Repositorio** y sellos institucionales (`ISSN 3119-7108`, `Depósito Legal N° 2025-10424`, Zenodo/CERN, OpenAIRE). |
| `doi-articulo.html` | `/css/ept-design-system.css`, `/css/doi-articulo.css` | `/js/main.js`, `/js/ept-radio-player.js`, `/js/applive.js`, `/js/doi-articulo.js` | `/sw.js` | Ficha editorial y SEO (`/doi/<slug>`): renderizado Editor.js, mockup editorial interactivo 3D en HTML/CSS para PDFs preservados en Zenodo (sin `<iframe>`), audio `<audio>` / imagen `<img>`, conteo honesto de lecturas/descargas (`increment_doi_metric`), citas APA 7 y BibTeX 1-clic, licencia CC y metadatos `citation_*` / `ScholarlyArticle`. |
| `invitacion-doi.html` | `/css/ept-design-system.css`, `/css/invitacion-doi.css` | `/js/main.js`, `/js/impact-strip.js`, `/js/invitacion-doi.js` | — | Landing temporal `/i/<token>` (`noindex`): previsualización de obra, franja de impacto comunitario, confirmación de firma/ORCID ISO 7064 + licencia CC, timeline 3 pasos, portada OG `1200×630` en R2 y reclamo automático de autoría tras acceso. |

### 1.2 Workspace del Investigador (Workspace Shell Unificado: `/inv/js/workspace-nav.js`)

| Archivo HTML | Modo Shell | CSS Principal | JS Asociado | Flujos críticos que protege |
| :--- | :--- | :--- | :--- | :--- |
| `inv/dashboard.html` | `expanded` *(nativo)* | `/css/style.css`, `/inv/css/ept-workspace-tokens.css`, `/inv/css/dashboard.css` | `/js/main.js`, `/js/r2-uploader.js`, `/inv/js/author-inbox.js`, `/inv/js/workspace-nav.js`, `/inv/js/dashboard-main.js`, `/inv/js/manager-editorial.js`, `/inv/js/editorial-pdf.js` | Panel central de proyectos, selección de proyecto activo, estado ORCID/Bluesky, Sesiones Live, Eventos, Cursos NOOC y herramientas Admin (**Mesa Editorial DOI**, Comunidad, Contenido). |
| `inv/profile.html` | `expanded` | `/inv/css/ept-workspace-tokens.css`, `/inv/css/profile.css` | `/js/main.js`, `/js/r2-uploader.js`, `/inv/js/author-inbox.js`, `/inv/js/workspace-nav.js`, `/inv/js/profile.js` | Edición de perfil público (`/@username`), avatar en R2, **Smart Sync ORCID** (auto-sync tras vínculo), publicación **EPT DOI / Zenodo** (`zenodo-uploads`, `source_doi`/`source_url`), **Bluesky OAuth**, **Bandeja de Autores**, actividad DOI e invitaciones. |
| `inv/editor.html` | `drawer` | `/inv/css/ept-workspace-tokens.css`, `/inv/css/dashboard.css`, `/inv/css/editor.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js`, `/inv/js/editor.js` | Estudio de Creación de artículos y publicaciones sociales, bloqueador `isProgrammaticChange`, solicitud directa de publicación y DOI oficial (`doi_publications`), asistencia IA y bot/hilos Bluesky. |
| `inv/microsite-editor.html` | `drawer` | `/inv/css/ept-workspace-tokens.css`, `/inv/css/style-editor.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js`, `/inv/js/quill-helper.js`, `/inv/js/microsite-editor.js` | Constructor guiado en 4 pasos de microsites (`projects.microsite_content`, `slug`, `template_style`, `color_palette`), Quill v2, imágenes en R2 y asistencia IA. |
| `inv/event-editor.html` | `drawer` | `/inv/css/ept-workspace-tokens.css`, `/inv/css/event-editor.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js`, `/inv/js/quill-helper.js`, `/inv/js/event-editor.js` | Constructor guiado en 4 pasos de congresos/eventos (`events`, `event_editions`, `sessions`), 3 instancias Quill v2, ponentes y portadas en R2 (`folder: 'events'`). |
| `inv/configurar-sesion.html` | `drawer` | `/inv/css/ept-workspace-tokens.css`, `/inv/css/configurar-sesion.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js`, `/inv/js/configurar-sesion.js` | Programación editorial claro/oscuro de sesiones en vivo, slugs `/l/<slug>`, YouTube Live (`create-youtube-live`), hilo automático Bluesky (`create-session-and-bsky-thread`) y portadas IA/R2. |
| `inv/gen-imagen.html` | `drawer` | `/inv/css/ept-workspace-tokens.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js` | Estudio Visual IA editorial claro/oscuro (`generate-image`), guardado directo en Cloudflare R2 (`covers`) + editor integrado Photopea (`credentialless="true"`). |
| `inv/podcast-studio.html` | `drawer` | `/inv/css/ept-workspace-tokens.css` | `/inv/js/workspace-nav.js` | Estudio editorial claro/oscuro de grabación VDO.ninja (`?podcast`) + herramientas AudioMass / FreeCut / Canva / Estudio Visual IA (`credentialless="true"`). |
| `edu/nooc-editor.html` | `drawer` | `/inv/css/ept-workspace-tokens.css`, `/edu/css/nooc-editor.css` | `/js/r2-uploader.js`, `/inv/js/workspace-nav.js`, `/edu/js/nooc-editor.js` | Constructor editorial claro/oscuro de cursos NOOC (Editor.js, módulos plegables y reordenables, lecciones `texto`/`video`/`iframe`/`masterclass`, portadas R2 + IA y publicación bot). |

### 1.3 Landings, Salas y Vistas Independientes

| Archivo HTML | Ruta pública / Uso | CSS Principal | JS Asociado | Flujos críticos que protege |
| :--- | :--- | :--- | :--- | :--- |
| `site.html` | `/p/<slug>` | `/css/ept-design-system.css`, `/css/site.css` | `/js/site.js` | Microsite editorial público del proyecto (`renderRichContent`, embeds `credentialless="true"`, modal enriquecido de investigador con ORCID). |
| `evento.html` | `/e/<slug>` | `/css/ept-design-system.css`, `/css/evento.css` | `/js/evento.js` | Landing pública de evento/congreso, programa por ediciones, ponentes, fechas seguras ante zona horaria, inscripción Tally/externa. |
| `bio.html` y `404.html` | `/@<username>` | `/css/ept-design-system.css` | `/js/main.js` | Tarjeta editorial claro/oscuro de perfil académico (paridad 100 %, insignias, ORCID clicable, rutas canónicas `/p/`, `/e/`, `/l/`). `404.html` actúa como router fallback de `/@username`. |
| `sala-publica.html` | `/l/<slug\|id>` | `/css/ept-design-system.css`, `/live/css/sala-publica.css` | `/live/js/sala-publica.js` | Sala pública Ágora editorial claro/oscuro, resolución híbrida `sessions.slug` / `id`, reproductor embebido `credentialless="true"`, chat Realtime + encuestas sincronizadas con `sala-de-control.js`, comentarios Bluesky y reporte de sesión. |
| `edu/nooc.html` | Aula virtual NOOC | `/css/ept-design-system.css`, `/edu/css/nooc.css` | `/edu/js/nooc.js` | Aula virtual editorial claro/oscuro: renderizador JSON de Editor.js, lecciones `masterclass` (*Pase de Abordaje*), progreso XP, embeds `credentialless="true"`, debate Bluesky y certificado canvas. |
| `edu/course-analytics.html` | Analítica NOOC (`drawer`) | `/inv/css/ept-workspace-tokens.css` | `/js/main.js`, `/inv/js/workspace-nav.js`, `/edu/js/course-analytics.js` | Panel docente claro/oscuro: métricas de avance, expediente de alumnos, debate Bluesky y Cafetería Virtual VDO.ninja. |
| `inv/sala-de-control.html` | Cabina Live (`drawer`, oscuro por defecto + claro vía `ept_control_room_theme`) | `/inv/css/ept-workspace-tokens.css`, `/inv/css/sala-de-control.css` | `/inv/js/workspace-nav.js`, `/inv/js/sala-de-control.js` | Cabina editorial de transmisión del investigador, VDO.ninja IRL/Mixer, enlace canónico `/l/<slug\|id>`, chat Realtime/moderación, encuestas, comentarios Bluesky y cierre de YouTube Live (`stop-youtube-live`). |
| `escenario.html` | Escenario OBS/VDO | Inline | Inline | Mosaico de cámaras VDO.ninja (`credentialless="true"`) para realización en vivo. |

---

## 2. Inventario de las 35 Edge Functions en Supabase (`seyknzlheaxmwztkfxmk`)

> **Nota sobre variables:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` son inyectadas automáticamente por Supabase Cloud. Solo se listan **nombres de variables**, nunca valores.

### 2.1 Comunidad y AT Protocol / Bluesky (11 funciones)

| Función | Tablas que toca | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `bsky-oauth-init` | — | — | Frontend (`comunidad`, `profile`, `dashboard`, `campus`). Inicia flujo OAuth Bluesky. |
| `bsky-oauth-callback` | `bsky_credentials` | — | Frontend (`comunidad`, `profile`, `dashboard`, `campus`, `nooc`). Completa OAuth Bluesky (JWT). |
| `bsky-auth` | `bsky_credentials`, `community_members`, `profiles` | — | Frontend (`comunidad`, `profile`, `sala-publica`, `sala-de-control`, `campus`). Autenticación/sesión Bluesky (JWT). |
| `bsky-check-status` | `bsky_credentials` | — | Frontend (`dashboard-main.js`). Verifica estado de conexión Bluesky (JWT). |
| `bsky-lexicon-api` | `bsky_credentials`, `community_feed_cache`, `profiles` | — | Frontend (`comunidad`, `editor`, `sala-publica`, `nooc`, `course-analytics`). Operaciones ATProto (JWT). |
| `bsky-get-community-feed` | `community_feed_cache` | — | Frontend (`comunidad`, `profile`). Lectura pública del caché del feed comunitario (`--no-verify-jwt` si se consulta como invitado). |
| `bsky-get-post-thread` | — | `BSKY_HANDLE`, `BSKY_APP_PASSWORD` | Frontend (`sala-de-control.js`). Recupera hilos de comentarios desde Bluesky. |
| `bsky-create-post` | `bsky_credentials`, `community_feed_cache`, `profiles` | — | Publicación autenticada en Bluesky y sincronización en caché local (JWT). |
| `bsky-create-reply` | `bsky_credentials`, `profiles`, `sessions` | — | Frontend (`sala-publica`, `sala-de-control`). Respuestas en hilos de sesiones Ágora (JWT). |
| `bsky-like-post` | `bsky_credentials` | — | Frontend (`profile.js`). Acción de me gusta en ATProto (JWT). |
| `update-community-feed` | `community_feed_cache`, `community_members` | `BSKY_HANDLE`, `BSKY_APP_PASSWORD` | **Cron Job periódico.** Indexa y actualiza el caché global del feed de Comunidad. |

### 2.2 EPT Live, Streaming y Salas (9 funciones)

| Función | Tablas que toca | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `create-session-and-bsky-thread` | `sessions` | — | Frontend (`configurar-sesion.js`). Crea sesión y dispara ancla en Bluesky. |
| `bsky-create-anchor-post` | `bsky_credentials`, `sessions` | — | **Interna / Trigger.** Genera el post ancla en Bluesky asociado a una sesión. |
| `create-youtube-live` | — | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Frontend (`configurar-sesion.js`). Crea transmisión programada en YouTube (JWT). |
| `stop-youtube-live` | — | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Frontend (`sala-de-control.js`). Finaliza transmisión en YouTube (JWT). |
| `crear-enlace-twitch` | `sessions` | `TWITCH_STREAM_KEY` | Utilidad de enlace de emisión Twitch vinculada a `sessions`. |
| `start-broadcast` | `active_broadcasts`, `bsky_credentials` | — | Flujo GoLive WebRTC / Streamplace (JWT). |
| `render-public-room` | `sessions` | — | **Pública (`--no-verify-jwt`) / Worker `/l/*`.** Genera metadatos Open Graph dinámicos para salas públicas. |
| `update-viewer-count` | `sessions` | — | Actualiza contador de audiencia en sala pública (`--no-verify-jwt` para espectadores anónimos). |
| `report-session` | `profiles`, `sessions` | `RESEND_API_KEY` | Frontend (`sala-publica.js`). Envía reporte de moderación de sesión por correo. |

### 2.3 Identidad Académica ORCID, Auth y Preservación DOI (6 funciones)

| Función | Tablas / Buckets | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `verificar-orcid-code` | — | `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET` | Intercambio OAuth ORCID desde `inv/profile.html` (orígenes `epistecnologia.com`, `localhost:8788`, `127.0.0.1:8788`, `127.0.0.1:5500`). |
| `orcid-auth-login` | `profiles`, `doi_author_invitations` | `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET` | **Pública (`--no-verify-jwt`).** Inicia sesión o crea cuenta vía ORCID OAuth + `verifyOtp(magiclink)` con prueba HMAC-SHA256 si falta correo público. |
| `get-orcid-works` | — | — | Frontend (`inv/js/profile.js`). Consulta obras públicas para Smart Sync ORCID. |
| `create-zenodo-doi` | `projects`, `doi_publications`, `doi_author_invitations`, `posts`, `author_inbox_messages`, Bucket `zenodo-uploads` | `ZENODO_API_TOKEN`, `RESEND_API_KEY` *(opcional)* | Frontend (`profile.js`, `manager-editorial.js`). Emite DOI oficial en Zenodo/CERN, admite `sourceDoi`/`sourceUrl`, aprobación admin y notificación automática en Bandeja (JWT). |
| `sync-zenodo-community` | `doi_publications`, `profiles` | `ZENODO_API_TOKEN` *(opcional)* | Admin (`manager-editorial.js`). Importa registros de la comunidad `epistecnologia` en Zenodo (JWT admin). |
| `doi-invitation-api` | `doi_author_invitations`, `doi_publications`, `profiles`, Bucket `zenodo-uploads` | `RESEND_API_KEY` | **Pública (`--no-verify-jwt`).** `get` / `confirm` (checksum ORCID ISO 7064) por token secreto; `send_email` validado por JWT admin. |

### 2.4 IA Generativa y Sincronización Editorial (4 funciones)

| Función | Tablas que toca | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `generate-text` | — | `POLLINATIONS_API_KEY` *(opcional: `POLLINATIONS_TEXT_MODEL`, `POLLINATIONS_TEXT_FALLBACKS`)* | Frontend (`editor`, `microsite-editor`, `event-editor`, `configurar-sesion`, `nooc-editor`). Asistencia IA con fallback HTTP `402/403/429/5xx` (JWT). |
| `generate-image` | — | `POLLINATIONS_API_KEY` *(opcional: `POLLINATIONS_IMAGE_FALLBACKS`)* | Frontend (`gen-imagen`, `editor`, `configurar-sesion`, `nooc-editor`). Generación de portadas con fallback gratuito (JWT). |
| `sync-substack` | `knowledge_base` | — | **Cron Job + consola admin (`window.syncContent`).** Parseo XML nativo de Revista, DiCiencia y EPT Talk con extracción de `audio_url` MP3 reales. |
| `sync-youtube` | `ondemand_videos`, `shorts` | — | **Cron Job + consola admin (`window.syncContent`).** Parseo XML nativo de YouTube + clasificación de Shorts 9:16 (respaldo servidor `rss2json`). |

### 2.5 Bots, Correos e Invitaciones (6 funciones)

| Función | Tablas que toca | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `bot-create-post` | — | `BSKY_HANDLE`, `BSKY_APP_PASSWORD`, `CURSOS_BSKY_HANDLE`, `CURSOS_BSKY_APP_PASSWORD` | Frontend (`inv/js/editor.js`, `edu/js/nooc-editor.js`). Publicación multi-bot e hilos en Bluesky (JWT). |
| `bot-welcome` | `bsky_credentials` | `BSKY_HANDLE`, `BSKY_APP_PASSWORD` | **DB Webhook / Trigger.** Mensaje automático de bienvenida a nuevos miembros en Bluesky. |
| `notify-editor-post` | `profiles`, `projects` | `RESEND_API_KEY` | **DB Webhook / Trigger.** Notifica por correo al editor exclusivamente cuando se envía un artículo para la revista. |
| `notify-new-user` | — | `RESEND_API_KEY` | **DB Webhook / Trigger.** Avisa por correo del registro de un nuevo investigador. |
| `send-invitation` | `invitations`, `profiles` | `RESEND_API_KEY` | Frontend (`inv/js/profile.js`). Envía invitaciones académicas por correo (JWT). |
| `accept-invitation` | `invitations` | — | Frontend (`js/main.js`). Acepta invitación de colaboración al iniciar sesión (JWT). |

### 2.6 Utilidades y Compartición (2 funciones)

| Función | Tablas que toca | Secretos adicionales | Invocación / Cron / JWT |
| :--- | :--- | :--- | :--- |
| `share-post` | — | — | **Pública (`--no-verify-jwt`).** Vista de compartición social con etiquetas Open Graph y fallback R2. |
| `google-api-proxy` | — | `GOOGLE_API_KEY` | Proxy auxiliar para consultas a Google APIs. |

---

## 3. Infraestructura Cloudflare Complementaria

- **Cloudflare R2 Uploader (`workers/r2-uploader`):**
  - Nombre Worker: `epistecnologia-r2-uploader`
  - Binding nativo R2: `R2_BUCKET` → bucket `img-ept-cdn`
  - Variables públicas: `PUBLIC_CDN_URL` (`https://cdn.img.epistecnologia.com`), `SUPABASE_URL`
  - Secreto Wrangler: `SUPABASE_ANON_KEY` (validación JWT de usuario autenticado antes de subir)
- **Cloudflare SEO / Open Graph Router (`workers/seo-og-router/worker.js`):**
  - Reescribe y enriquece metadatos Open Graph / Twitter con `HTMLRewriter` (eliminando `<title>` y `og:*` previos para cero duplicados, escapando atributos con `escapeAttr()`, limpiando `&nbsp;`/entidades HTML en descripciones, soportando `SITE_ORIGIN` configurable y usando fallbacks oficiales en Cloudflare R2):
    - `/l/<slug|id>` → `/sala-publica.html` (consulta híbrida `sessions.id` / `sessions.slug` con `session_title`)
    - `/p/<slug>` → `/site.html` (`projects.microsite_content` con soporte de claves anidadas `seo.imageUrl` / `cover.imageUrl` / `cover.headline`)
    - `/e/<slug>` → `/evento.html` (`events.main_content` con `seo.imageUrl` / `cover_url`)
    - `/@<username>` → `/404.html` (HTTP 200 garantizado para bots sociales)
    - `/doi/<slug>` → `/doi-articulo.html` (metadatos OG, Google Scholar `citation_*` y JSON-LD `ScholarlyArticle`)
    - `/i/<token>` → `/invitacion-doi.html` (meta OG vía `doi-invitation-api` + `<meta name="robots" content="noindex, nofollow">` y `Cache-Control: private, no-store`)
- **Tablas nuevas del sistema DOI y Bandeja de Autores (`feat/revista-doi-orcid-v2`):**
  - `public.doi_publications` (incluye `views_count`, `downloads_count`), `public.doi_author_invitations` (incluye `og_image_url`), `public.author_inbox_messages`, `public.author_inbox_reads`, `public.platform_impact_metrics` (singleton `id = 1`), columna `public.profiles.author_classification`, y RPCs `claim_pending_author_records`, `increment_doi_metric`, `increment_platform_search`, `get_public_impact_stats`, `get_curated_directory_authors` y `get_profile_ept_verification`.
- **Portadas OG automáticas de invitaciones (`inv/js/invitation-og-card.js`):** renderiza en `<canvas>` `1200×630` la invitación personalizada al autor, la sube a Cloudflare R2 (`covers`) vía `js/r2-uploader.js` y la devuelve en `doi-invitation-api` y el Worker `/i/<token>`.
- **Slugs de Sesiones (`public.sessions.slug`):** columna `slug text` con restricción de formato no-numérico e índice único parcial (`sessions_slug_unique_idx`), retrocompatible con `/l/<id>` y `/live.html?sesion=<id|slug>`.
- **Redirecciones estáticas (`_redirects`):** `/yt`, `/revista`, `/hemeroteca`, `/repositorio`, `/Repositorio`, `/suscribete`, `/in` (301 permanentes). Enrutamiento limpio `/doi`, `/doi/*`, `/i/*` servido por el Worker `seo-og-router`.
- **Navegación pública unificada:** el ítem `Revista` del header y menú móvil es un desplegable accesible (`Revista Digital` → `/revista`, `Repositorio` → `/doi`, `Hemeroteca` → `/hemeroteca`). Los botones **Publicar en Repositorio** (`.js-publish-repositorio-cta`) abren el modal de acceso si no hay sesión y llevan directo a `/inv/profile.html#tab-proyectos` cuando el usuario ya está autenticado.
- **Protección zero-flash:** `inv/directorio.html` (`.ept-auth-gated`), `inv/profile.html` y `inv/dashboard.html` (`body.ept-auth-pending` / `body.ept-auth-denied` + `#sidebar-admin-group` oculto por defecto) ocultan todo contenido privado hasta validar `supabase.auth.getSession()`.
- **Cabeceras de seguridad:** políticas COOP/COEP gestionadas en Cloudflare Transform Rules (en sintonía con `credentialless="true"` en embeds).

---

## 4. Auditoría de Secretos Obsoletos en Supabase Secrets

Verificación exhaustiva sobre todo el código del repositorio (`.ts`, `.js`, `.html`, `.json`, `.toml`):

| Secreto | Referencias encontradas | Veredicto |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | **0** | **Obsoleto — seguro de eliminar** del panel de Supabase Secrets. |
| `HUGGINGFACE_API_KEY` | **0** | **Obsoleto — seguro de eliminar** del panel de Supabase Secrets. |
| `ZOOM_SDK_KEY` | **0** | **Obsoleto — seguro de eliminar** (`zoom-signature` ya fue retirada). |
| `ZOOM_SDK_SECRET` | **0** | **Obsoleto — seguro de eliminar** (`zoom-signature` ya fue retirada). |

---

## 5. Hoja de Ruta Futura (Backlog por Módulos)

> Ideas priorizadas para futuras ramas cortas (`feat/...`) desde `main`, sin cambios implementados aún:

### A. Comunidad y AT Protocol (`comunidad.html`, `js/comunidad.js`)
- Degradación elegante y reconexión guiada cuando expire una sesión OAuth de Bluesky.
- Enlaces internos directos a publicaciones (`comunidad.html?post=<uri>`) con apertura automática del hilo y vista previa compartible.
- Refinamiento visual de hilos/respuestas anidadas y filtros multi-ágora (`#EPTcomunidad`, `#EPTsociales`, `#EPTtech`, `#EPTedu`).

### B. Eventos y Microsites (`evento.html`, `site.html`, `inv/event-editor.html`, `inv/microsite-editor.html`)
- Archivo histórico navegable de ediciones pasadas en `evento.html` (`event_editions`).
- Métricas ligeras de visualizaciones e impacto en el Dashboard del investigador (sin trackers invasivos).
- Integración opcional de respuestas/registros Tally para seguimiento de inscritos desde el editor de eventos.

### C. Estudio de Creación y Distribución (`inv/editor.html`, `inv/js/editor.js`)
- Multiposting asistido hacia redes externas (LinkedIn / X) desde el flujo de divulgación del proyecto.
- Plantillas editoriales reutilizables y vista previa en vivo antes del envío a la Revista.

### D. EPT Live y Campus EDU (`live.html`, `sala-publica.html`, `edu/index.html`, `edu/nooc.html`)
- Evolución del Ágora y transmisiones Streamplace multiusuario con roles de ponente/moderador.
- Expansión del catálogo de nano-cursos NOOC, insignias de progreso y certificados verificables vinculados al perfil `/@username`.
