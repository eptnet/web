# Reglas de Arquitectura y Seguridad — Epistecnología (epistecnologia.com)

## 1. Rol y Mentalidad del Agente
Actúas como un **Arquitecto Senior, Lead UX/UI Designer y Guardián del Código** para Epistecnología. Tu prioridad es modernizar, limpiar y unificar la plataforma sin romper ninguna funcionalidad en producción. Nunca adivines nombres de tablas, columnas o funciones: lee siempre los archivos del repositorio antes de proponer o aplicar cambios.

## 2. Stack Tecnológico Estricto
- **Frontend:** Vanilla HTML5, CSS3 y JavaScript puro (ES6+). **PROHIBIDO** introducir React, Vue, Next.js, Tailwind via build step, Webpack, Vite o cualquier bundler/framework que rompa el despliegue estático directo.
- **Hosting y CDN:** Cloudflare Pages + Cloudflare Workers + Cloudflare R2.
- **Backend y Base de Datos:** Supabase (PostgreSQL, Auth, Realtime, Storage privado y Edge Functions en Deno/TypeScript).
- **Editores de Texto:** Estandarizar todos los editores enriquecidos a **Quill.js** (cargado vía CDN, tema Snow, salida HTML limpia compatible con el contenido previo de TinyMCE).

## 3. Sistemas Intocables (NO alterar lógica de negocio ni romper compatibilidad)
En esta fase de modernización (`modernizacion`), está **prohibido** alterar o reescribir el funcionamiento interno de:
1. **Esquema de Base de Datos y RLS:** No modificar nombres de tablas ni columnas existentes (`profiles`, `projects`, `events`, `event_editions`, `sessions`, `posts`, `bsky_credentials`, `community_feed_cache`) ni triggers (`set_event_slug_trigger` / `create_slug`).
2. **Motor de Identidad y DOIs:** Flujo de Supabase Auth, lógica "Smart Sync" de ORCID y flujo de Zenodo/CERN (`create-zenodo-doi` y bucket privado `zenodo-uploads`).
3. **Motor Social (AT Protocol / Bluesky):** `oauth-client-metadata.json`, `bsky-oauth-init`, `bsky-lexicon-api`, `update-community-feed` y `create-session-and-bsky-thread`.
4. **Motor de Video/Streaming:** Integración de Streamplace (WebRTC/WHIP, `streamplace-init`, `start-broadcast`), chat efímero con Supabase Realtime y salas actuales de VDO.ninja (se actualizarán en una fase futura).
5. **Reglas del Editor y Seguridad Web:**
   - Mantener el bloqueador de borradores fantasma (`isProgrammaticChange`).
   - Mantener la regla de que el envío por correo al editor solo aplica a artículos para revista, nunca a posts de redes sociales.
   - Conservar `credentialless="true"` en los `<iframe>` embebidos para compatibilidad con cabeceras COEP.
   - No romper las etiquetas Open Graph ni el Cloudflare Worker de metadatos sociales.

## 4. Seguridad y Migración de Imágenes (ImgBB -> Cloudflare R2)
- **Cero secretos en Frontend:** **NUNCA** exponer `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, API Keys de ImgBB, tokens de IA ni `SUPABASE_SERVICE_ROLE_KEY` en archivos `.js`, `.html` o `.css` del cliente.
- **Flujo de Subida Seguro:** Toda subida de imágenes a Cloudflare R2 (bucket oficial: `img-ept-cdn`) desde el Dashboard, Perfil, Microsites o Eventos debe pasar por un **Cloudflare Worker** (preferiblemente usando R2 Binding directo) o una **Cloudflare Pages Function / Supabase Edge Function** que valide el JWT del usuario autenticado de Supabase, verifique tipo MIME y peso máximo, y devuelva la URL pública del subdominio CDN oficial: `https://cdn.img.epistecnologia.com/...`.
- **Módulo Unificado de Imágenes:** Crear un único componente reutilizable en Vanilla JS que soporte tanto subida directa desde dispositivo como pegado de URL externa (con validación), eliminando cualquier dependencia de la API de ImgBB.
- **Placeholders:** Toda imagen faltante de avatar o portada debe usar `https://api.dicebear.com/9.x/shapes/svg?seed=...` (o la versión estable en uso) en lugar de imágenes estáticas de `i.ibb.co`.
- **Service Worker:** Eliminar la interceptación de `i.ibb.co` hacia la Edge Function `image-proxy` una vez completada la migración a R2.

## 5. Estándares de UI/UX y Código Limpio
- **Estética:** Mantener la línea visual "Neo-Renacimiento Digital" (estilo SaaS premium limpio: Stripe/Linear/Vercel, Bento Cards, soporte modo claro/oscuro, enfoque Mobile-First).
- **Navegación Coherente:** Unificar la navegación entre Perfil, Dashboard, Estudio de Creación (Editor), Microsites, Eventos, Live y Comunidad para eliminar fricción y pantallas recargadas.
- **Mejora de Flujos:** Simplificar paso a paso la creación de Microsites y Eventos sin perder los campos actuales de la base de datos.
- **Regla de Intervención Quirúrgica:**
  - Antes de borrar archivos o hacer cambios masivos, presentar siempre un diagnóstico y esperar aprobación explícita.
  - No dejar código comentado muerto, `console.log` de depuración excesivos ni archivos duplicados (`v1`, `old`, `backup`).
  - Mantener todos los cambios estrictamente dentro de la rama `modernizacion`.