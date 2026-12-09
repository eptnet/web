# Plan Maestro UX/UI — Epistecnología (Unificación Público ↔ Workspace)

> **Estado:** ✅ **COMPLETADO y fusionado a producción (`main`)** (Etapas E.1 a E.6).  
> Este documento se conserva como registro histórico de decisiones de diseño. Para operar y evolucionar la plataforma en producción, consultar [`ARQUITECTURA_EPT.md`](./ARQUITECTURA_EPT.md) y [`.antigravity/rules.md`](./.antigravity/rules.md).

> **Propósito original:** Fijar las directrices editoriales, el sistema de diseño global y la hoja de ruta por fases (**E.2** a **E.5**) antes de escribir código, unificando el nivel visual validado en el Dashboard (**E.1**) en toda la plataforma y manteniendo **100 % intacto** el motor técnico ya estabilizado (Supabase, Cloudflare R2, Quill.js v2, Editor.js, ORCID Smart Sync, Zenodo DOI, Bluesky/ATProto, Streamplace y Edge Functions de IA).

---

## 1. Diagnóstico de la Propuesta de Valor

### Qué es Epistecnología
**Epistecnología** es un ecosistema abierto de **divulgación científica y cultural con rigor académico y preservación permanente** ("conocimiento hecho con Sabiduría"). Conecta la investigación verificable y citable con formatos contemporáneos de lectura editorial, audio, video en vivo, microsites y comunidad abierta.

### Las dos caras complementarias del ecosistema

| Audiencia | Qué busca | Qué le ofrece Epistecnología |
| :--- | :--- | :--- |
| **Lector / Ciudadano Curioso (Consumidor)** | Divulgación rigurosa escrita por especialistas reales, fácil de explorar y libre de ruido algorítmico. | Portada editorial curada con enlace directo a la Revista en Substack, buscador unificado sobre `knowledge_base`, autoría transparente (`/@username` + ORCID), podcasts **DiCiencia** y **EPT Talk** + Radio 24/7, transmisiones y catálogo On-Demand en **EPT Live**, cursos NOOC en **Campus EDU** y conversación abierta en **Comunidad**. |
| **Investigador / Divulgador (Autor)** | Impacto público para su trabajo sin perder propiedad intelectual, trazabilidad ni valor académico. | Identidad académica centralizada (`/@username` + **ORCID**), asignación directa de **DOI oficial vía Zenodo / CERN / OpenAIRE**, publicación en la Revista indexada (**ISSN 3119-7108**, **Depósito Legal 2025-10424**, Biblioteca Nacional del Perú), y un **Workspace** (`/inv/dashboard.html`) para desplegar cada proyecto en artículos/hilos, transmisiones en vivo, microsites (`/p/slug`), congresos (`/e/slug`) y cursos NOOC. |

### Diferencial estratégico
- **Frente a un blog común o redes sociales:** el contenido no es efímero ni rehén del algoritmo; vive respaldado por **ORCID + DOI (Zenodo/CERN) + ISSN + Depósito Legal**.
- **Frente a una revista académica rígida:** en lugar de PDFs cerrados e inaccesibles, Epistecnología combina **rigor citable** con **divulgación ágil y multimedia** (lectura editorial en Substack, podcast, live, microsites y ágora federado en Bluesky/ATProto).
- **Síntesis de marca:** *Citable como un paper, vivo como un medio contemporáneo.*

---

## 2. Diagnóstico UX/UI Actual de las 4 Vistas Críticas

### 2.1 Portada (`index.html`, `js/app.js`, `css/style.css`)
- **Lo que funciona bien:**
  - Buscador real sobre `knowledge_base` con *debounce*, etiquetas rápidas y tarjetas de resultado.
  - Reproductor de audio persistente (`#persistent-audio-player`) + Radio 24/7 con apertura inteligente de enlaces para no cortar el audio.
  - Barra superior de señal en vivo (`#live-announcement-bar`) y bloque dinámico de próximo evento (`#next-event-bento`).
  - Cruce de datos entre artículos de `knowledge_base` y perfiles de investigadores (`profiles`: avatar, `username`, `orcid`).
- **Fricciones y problemas estructurales que se corregirán en E.2:**
  1. **Rigidez del Bento Grid (`grid_layout`) y secciones cinemáticas oscuras:** una matriz fija de 26 bloques (`3x3`, `1x3`, `4x1`, `2x3`, `4x3`, `1x1`) se desbalancea si se activa/desactiva un módulo (como el podcast, actualmente comentado), entierra los artículos debajo de bloques institucionales repetidos y coloca texto sobre fotografías `1x1` con bajo contraste.
  2. **Fricción en el flujo de lectura:** abrir un modal intermedio (`#immersion-modal-overlay`) para previsualizar artículos cuyo contenido completo ya reside en Substack añade un clic innecesario y fragmenta la lectura.
  3. **Deuda técnica en `index.html`:** `<header class="desktop-nav">` aparece debajo de tres secciones completas (línea 162), existen dos `<canvas id="plexus-canvas">` duplicados, un `</div>` huérfano, atributos mal cerrados y botones que apuntan al ID obsoleto `#login-modal-trigger`.

### 2.2 Comunidad (`comunidad.html` + `css/comunidad.css`)
- **Arquitectura funcional que SE CONSERVA intacta:**
  - Layout de 3 columnas con pestañas en móvil (`Feed`, `Perfil`, `TV y Más`).
  - Feed federado Bluesky/ATProto con pestañas temáticas (`#EPTcomunidad`, `#EPTsociales`, `#EPTtech`, `#EPTedu`), compositor con vista previa de enlaces/imágenes, historias (*Destacados* y *Últimos Artículos*), gamificación (XP, rangos, insignias), bloque de TV/Podcast 24/7 y botón flotante **GoLive / Post** (FAB).
- **Fricciones visuales a resolver sin tocar su arquitectura:**
  - Colisión de 3 hojas CSS (`/css/style.css`, `/css/comunidad.css`, `/inv/css/profile.css`) con tokens contradictorios.
  - ID duplicado `#notifications-bell-icon` y `<canvas id="plexus-canvas">` compitiendo con la legibilidad del feed.
  - Desajuste visual frente a la sobriedad del nuevo Dashboard y la futura Portada editorial.

### 2.3 EPT Live (`live.html`, `/live/css/live.css`, `/live/js/live2.0.js`)
*(La vista activa en el repositorio es `/live.html` en raíz, respaldada por `/live/css/live.css` y `/live/js/live2.0.js`.)*
- **Arquitectura funcional que SE CONSERVA intacta:**
  - Hero dinámico (`#hero-tv-container`), buscador en tiempo real (`#global-search`), filtro por áreas temáticas (`.categories-rail`) y los 3 carriles de catálogo (**En Vivo y Próximamente**, **Congresos y Seminarios**, **Biblioteca On-Demand**).
- **Fricciones visuales/técnicas a resolver sin destruir su estructura:**
  - Unificación bajo el Sistema de Diseño Global (tokens claro/oscuro, tipografía, tarjetas `16:9` limpias con `object-fit: cover` en lugar de estilos heredados de `.bento-grid`), retiro de `plexus-canvas`, corrección del disparador `#login-modal-trigger-desktop` en `live2.0.js` y alineación del header global.

### 2.4 Perfil del Investigador (`inv/profile.html` + `inv/css/profile.css`)
- **Lo que funciona bien:** centraliza Link Académico (`/@username`), ORCID Smart Sync, publicación directa de DOI en Zenodo/CERN, Bluesky, invitaciones y métricas.
- **Fricciones a resolver:** doble cabecera (`.ept-ws-bar` + `<header class="desktop-nav">` + `#support-banner`), 7 pestañas heterogéneas que mezclan identidad académica con páginas comerciales (`Membresías`, `Servicios`), y desconexión visual entre conectar ORCID y sincronizar proyectos.

---

## 3. Propuesta de Lenguaje Visual Unificado y Directrices Editoriales

### 3.1 Referentes Maestros
1. **Filosofía editorial tipo *The Conversation* (`theconversation.com/es`):**
   - Rigor académico accesible escrito directamente por investigadores.
   - **Protagonismo claro de la firma del autor** en cada pieza: avatar circular limpio, nombre del investigador, enlace directo a su perfil `/@username` y credencial verificada **ORCID** cuando exista cruce en `profiles`.
   - Presentación sobria e institucional del respaldo editorial (**Revista Epistecnología**, **ISSN 3119-7108**, **Depósito Legal 2025-10424**, **Biblioteca Nacional del Perú**, **CERN / Zenodo / OpenAIRE / ORCID**) diseñada para generar confianza y atraer nuevos autores.
2. **Estética y jerarquía de portada tipo *The Free Press* (`thefp.com`):**
   - **Abandono definitivo** del Bento Grid rígido y de las secciones cinemáticas oscuras en `index.html`.
   - **Modo claro papel/hueso cálido** (`#faf8f5` fondo editorial, `#ffffff` superficies, `#111827` tinta) como experiencia principal de lectura + **modo oscuro refinado** (`#0b1120` fondo, `#111827` superficies, `#f8fafc` tinta) sincronizado globalmente vía `localStorage.theme`.
   - **Líneas divisorias sutiles de `1px`**, abundante aire tipográfico, **Serif con presencia (`Playfair Display`)** para titulares editoriales y **Sans geométrica (`Inter`)** para metadatos, navegación y controles.
   - Equilibrio generacional: autoridad editorial (*Clásico*), precisión SaaS limpia (*Millennial*) e inmediatez multimedia + dark mode nativo (*Gen Z*).

### 3.2 Sistema Único de Tokens Globales (`css/ept-design-system.css`)
Se crea `css/ept-design-system.css` como hoja fundacional compartida por **todo** el ecosistema (Home, Comunidad, Live, Directorio, Perfil, Dashboard y Editores). `inv/css/ept-workspace-tokens.css` heredará directamente estos tokens `--ept-*` para garantizar paridad total entre el sitio público y el workspace del investigador.

### 3.3 Arquitectura Editorial de `index.html` y Regla de Lectura (Index → Substack)

#### Regla estricta del flujo de lectura
- El contenido completo de la revista reside en Substack (`publicaciones.epistecnologia.com`).
- En `index.html`, cada tarjeta de artículo obtenida de `knowledge_base` muestra **únicamente**:
  1. **Imagen editorial** (`aspect-ratio: 16 / 9`, `object-fit: cover`, nunca texto encima).
  2. **Categoría y fecha** de publicación.
  3. **Firma del autor:** avatar + nombre + vínculo a `/@username` + badge **ORCID** (cuando exista en `profiles`).
  4. **Resumen breve** (extracto limpio de 2–3 líneas).
- Al hacer clic en un artículo, se abre **directamente en una nueva pestaña** hacia su URL en Substack (`target="_blank" rel="noopener noreferrer"`), eliminando el modal intermedio de lectura para artículos. *(El modal de video/stories solo se conserva para "Minuto Cultural" si el usuario abre esa colección audiovisual.)*

#### Estructura de 6 bandas editoriales para `index.html`
1. **Header Global Sticky + Buscador Editorial:**
   - Cabecera fija arriba desde el pixel 0 (navegación global + acciones de sesión/tema).
   - Banda superior editorial limpia con propuesta de valor concisa y **buscador directo sobre `knowledge_base`** (`#main-search-input`, etiquetas rápidas y resultados directos en nueva pestaña).
2. **Banda Condicional de Señal Viva (`#next-event-bento`):**
   - Solo visible cuando existe una transmisión **EN VIVO** o próxima sesión **PROGRAMADA**; diseño editorial horizontal limpio con acceso directo a `/l/:id`.
3. **Bloque de Primera Plana (*Front Page* estilo *The Free Press* × *The Conversation*):**
   - **Columna principal (8 cols):** *Lead Story* (último artículo destacado, imagen `16:9` amplia, titular Serif prominente, firma de autor con `/@username` + ORCID y resumen).
   - **Columna lateral (4 cols):** lista editorial de 3–4 artículos recientes separados por líneas de `1px`, con firma de autor y fecha.
   - **Grilla Editorial (3 columnas):** resto de publicaciones recientes de `knowledge_base` en tarjetas limpias + enlace *"Explorar toda la hemeroteca en Substack →"*.
4. **Franja de Podcasts (*DiCiencia* y *EPT Talk*):**
   - Bloque editorial dedicado que reactiva el listado interactivo de episodios (conectado al reproductor persistente `#persistent-audio-player` y al botón de Radio 24/7), con enlace directo a la sección de podcast en Substack.
5. **Franja de EPT Live y YouTube:**
   - Dos columnas limpias: video destacado en `16:9` (`credentialless="true"`) + acceso a *Minuto Cultural* (`static-launch-stories`) y CTA hacia la biblioteca completa en `/live.html`.
6. **Bloque Institucional de Invitación a Autores y Comunidad + Footer Unificado:**
   - Presentación sobria estilo *The Conversation*: respaldo de la Revista Oficial (**ISSN 3119-7108**, **Depósito Legal 2025-10424**, Biblioteca Nacional del Perú) + preservación **CERN · Zenodo DOI · OpenAIRE · ORCID** + portadas de la revista + franja minimalista de aliados institucionales + doble CTA claro (**Crear cuenta de investigador / Ir al Dashboard** y **Unirme a la Comunidad**).

---

## 4. Arquitectura de Navegación Unificada (Público ↔ Workspace)

### Barra Global Pública (`.ept-global-nav`)
Compartida en `index.html`, `comunidad.html`, `live.html`, `inv/directorio.html` y `servicios.html`:
- **Izquierda:** Logo + wordmark Serif `Epistecnología` → `/`.
- **Centro (6 destinos reales, sin enlaces `#` rotos):**
  `Inicio` (`/`) · `Live` (`/live.html`) · `Comunidad` (`/comunidad.html`) · `Campus EDU` (`/edu/index.html`) · `Directorio` (`/inv/directorio.html`) · `Revista` (`https://publicaciones.epistecnologia.com/`, enlace externo).
- **Derecha (según sesión):**
  - *Invitado:* selector claro/oscuro + botón `Acceder` (`.trigger-login-modal`).
  - *Autenticado:* botón `Crear` / `Dashboard` (respetando la validación ORCID de `main.js`), campana `#notifications-bell-icon`, selector claro/oscuro y menú de avatar con acceso directo a **Dashboard** (`/inv/dashboard.html`), **Mi Perfil** (`/inv/profile.html`), **Ver mi `/@username`**, **Servicios** y **Cerrar sesión**.

### Continuidad con el Workspace y Móvil (PWA)
- **Workspace (`/inv/dashboard.html` y editores):** ya cuenta con la Sidebar agrupada y `.ept-ws-bar` (Etapa E.1), conectados de vuelta a Portada, Comunidad, Campus EDU y `/@username`, compartiendo exactamente el mismo `localStorage.theme` y los mismos tokens de `css/ept-design-system.css`.
- **Móvil (PWA):** barra inferior coherente (`Inicio`, `Comunidad`, `Live`, `Más`) y cajón `Más` limpio con *Campus EDU*, *Directorio*, *Revista*, *Servicios*, estado de usuario (*Dashboard / Mi Perfil / Cerrar sesión*) y selector de tema, eliminando enlaces muertos (`#`) y el ítem obsoleto `ORCID (Próximamente)`.

---

## 5. Hoja de Ruta de Rediseño por Fases (E.2 en adelante)

Las fases están ordenadas de mayor impacto transversal a mayor especificidad, siempre en entregas pequeñas, verificables en local y con **cero regresiones funcionales**:

| Orden y Fase | Objetivo exacto | Archivos principales | Contratos y lógica 100 % INTOCABLES |
| :--- | :--- | :--- | :--- |
| **1. Etapa E.2** <br>*(Sistema Global + Nueva Portada Editorial)* | Crear `css/ept-design-system.css`, unificar Header/Footer globales y rediseñar `index.html` con estética *The Free Press* + filosofía *The Conversation*: Primera Plana, firma de autor (`/@username` + ORCID), enlace directo a Substack en nueva pestaña (sin modal intermedio para artículos), Podcasts *DiCiencia/EPT Talk*, franja Live/YouTube, buscador `knowledge_base` y bloque institucional de autores. Retirar Bento rígido, secciones cinemáticas oscuras y `<canvas>` Plexus en portada. | `css/ept-design-system.css` (nuevo), `inv/css/ept-workspace-tokens.css` (alineado), `index.html`, `css/style.css`, `js/app.js` (render editorial y enlace directo a Substack). | Buscador `#main-search-input` / `#search-results-area`; consultas a `knowledge_base` y `profiles`; `#persistent-audio-player` + Radio 24/7; `#live-announcement-bar`; `#next-event-bento`; `#login-modal-overlay` y `js/main.js` (auth/notificaciones); meta Open Graph; `sw.js`. |
| **2. Etapa E.3** <br>*(Unificación Visual No Destructiva de Comunidad y Live)* | Aplicar `css/ept-design-system.css`, `js/ept-radio-player.js` y la barra global unificada sobre `comunidad.html` y `live.html` **conservando intacta su arquitectura funcional** (feed con pestañas/compositor/GoLive en Comunidad; Hero + filtros + biblioteca On-Demand en Live). Resolver colisiones entre 3 hojas CSS, retirar `plexus-canvas`, eliminar ID duplicado `#notifications-bell-icon`, corregir el trigger de login en `live2.0.js` y **trasladar/rediseñar "Minuto Cultural" (Shorts / `js/video-player.js`) dentro de `comunidad.html`**. | `comunidad.html`, `css/comunidad.css`, `js/video-player.js` (reutilizado en Comunidad), `live.html`, `live/css/live.css`, `live/js/live2.0.js` (solo fix del trigger de login). | Todo `js/comunidad.js` (Bluesky OAuth, App Password, feed por hashtags, post/reply/like, link preview, Streamplace/GoLive, XP/badges); todas las consultas y filtros de `live2.0.js` (`#hero-tv-container`, `#global-search`, `.category-pill`, `#schedule-list`, `#events-list`, `#recordings-list`); salas `/l/:id` y `credentialless="true"`. |
| **3. Etapa E.4** <br>*(Perfil del Investigador + Directorio y Puentes)* | Reorganizar `inv/profile.html` eliminando la doble cabecera y simplificando la ergonomía de sus pestañas (identidad + ORCID + Zenodo DOI + actividad claramente jerarquizados), y unificar `inv/directorio.html` + puentes de `servicios.html` y `edu/index.html` al sistema global. | `inv/profile.html`, `inv/css/profile.css`, `inv/directorio.html`, `inv/css/directorio.css`, `servicios.html`. | Todos los IDs y lógica de `inv/js/profile.js` (ORCID Smart Sync, `zenodo-form`, `create-zenodo-doi`, `zenodo-uploads`, `avatar-update-form`, `r2-uploader.js`, `invite-form`, stats); filtros y tarjetas de `inv/js/directorio.js`. |
| **4. Etapa E.5** <br>*(Flujos Simplificados de Microsites y Eventos)* | Rediseñar la UX interna de los formularios de `inv/microsite-editor.html` y `inv/event-editor.html` con navegación por pasos/secciones limpia, vista previa contextual y controles R2 + IA + Quill v2 coherentes con el sistema global. | `inv/microsite-editor.html`, `inv/css/style-editor.css`, `inv/event-editor.html`, `inv/css/event-editor.css`. | `inv/js/microsite-editor.js`, `inv/js/event-editor.js`, `inv/js/quill-helper.js`, `js/r2-uploader.js`, payloads de `generate-text`, `isProgrammaticChange`, renderizadores públicos (`js/site.js`, `js/evento.js`). |

---

### Criterios obligatorios de cierre por etapa
- **Verificación automatizada de selectores:** script de control confirmando `0` IDs/clases JS perdidos antes de entregar cada fase.
- **Imágenes blindadas:** `aspect-ratio` o dimensiones explícitas + `object-fit: cover` + `overflow: hidden` en toda miniatura, portada o avatar.
- **Tema claro editorial por defecto + modo oscuro sincronizado** (`localStorage.theme`) en todo el ecosistema.
- **Stack 100 % Vanilla** (HTML5, CSS3, ES6+), sin frameworks ni bundlers.
