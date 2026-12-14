// =============================================================================
// Microsite Público Editorial — Epistecnología (/js/site.js)
// Plantillas/paletas dinámicas, DOI clicable + compartir, eventos & sesiones
// no excluyentes, modal enriquecido del equipo y renderRichContent blindado.
// =============================================================================

document.addEventListener('DOMContentLoaded', () => {
    const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
    const supabase = window.supabaseClient || (window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));

    let currentProjectData = null;
    let baseLightPalette = 'palette-default';
    let toastTimer = null;

    function showSiteToast(msg) {
        const toast = document.getElementById('global-toast');
        if (!toast) return;
        if (toastTimer) clearTimeout(toastTimer);
        toast.textContent = msg;
        toast.classList.remove('toast-hidden');
        toast.onclick = () => toast.classList.add('toast-hidden');
        toastTimer = setTimeout(() => {
            toast.classList.add('toast-hidden');
            toastTimer = null;
        }, 3200);
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function ensureCredentiallessIframes(html) {
        return String(html || '').replace(/<iframe\b([^>]*)>/gi, (match, attrs) => {
            if (/credentialless/i.test(attrs)) return match;
            return `<iframe credentialless="true"${attrs}>`;
        });
    }

    function normalizeDoi(rawDoi) {
        if (!rawDoi) return '';
        return String(rawDoi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
    }

    function normalizeOrcid(rawOrcid) {
        if (!rawOrcid) return '';
        const clean = String(rawOrcid).replace(/^https?:\/\/orcid\.org\//i, '').trim();
        return (!clean || clean === '0000') ? '' : clean;
    }

    function applyDesignTheme(project) {
        const tpl = project.template_style === 'classic' ? 'template-classic' : 'template-modern';
        const rawPal = project.color_palette || 'dark';
        const paletteMap = {
            dark: 'palette-dark',
            default: 'palette-default',
            light: 'palette-default',
            sand: 'palette-sand',
        };
        const palClass = paletteMap[rawPal] || 'palette-dark';
        if (palClass !== 'palette-dark') {
            baseLightPalette = palClass;
        }

        document.body.classList.remove('template-modern', 'template-classic', 'palette-dark', 'palette-default', 'palette-light', 'palette-sand');
        document.body.classList.add(tpl, palClass);
        syncThemeButtonIcon();
    }

    function syncThemeButtonIcon() {
        const btn = document.getElementById('theme-switcher-btn');
        if (!btn) return;
        const isDark = document.body.classList.contains('palette-dark');
        btn.innerHTML = isDark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    }

    function renderNotFound(title, message) {
        document.body.innerHTML = `
            <div class="site-empty-page">
                <h1>${escapeHtml(title)}</h1>
                <p style="color: var(--site-text-secondary); max-width: 460px;">${escapeHtml(message)}</p>
                <a href="/" class="btn btn-primary" style="margin-top: 0.5rem;">Volver a Epistecnología</a>
            </div>
        `;
    }

    async function init() {
        const urlParams = new URLSearchParams(window.location.search);
        let slug = urlParams.get('slug');

        if (!slug && window.location.pathname.startsWith('/p/')) {
            slug = window.location.pathname.split('/p/')[1].replace(/\/$/, '');
        }

        if (!slug) {
            renderNotFound('Proyecto no encontrado', 'El enlace del microsite no contiene un identificador válido.');
            return;
        }

        const { data: project, error } = await supabase
            .from('projects')
            .select(`*, event:associated_event_id (*, editions:event_editions(start_date))`)
            .eq('slug', slug)
            .eq('microsite_is_public', true)
            .single();

        if (error || !project) {
            renderNotFound('Proyecto no disponible', 'Este microsite aún es privado o la dirección ya no existe.');
            return;
        }

        currentProjectData = project;
        applyDesignTheme(project);

        const [{ data: sessions }, { data: posts }] = await Promise.all([
            supabase.from('sessions').select('*').eq('project_title', project.title),
            supabase.from('posts').select('id, title, status, content, updated_at').eq('project_id', project.id),
        ]);

        const navItems = [];

        renderCover(project);

        const hasSummary = renderSummary(project.microsite_content);
        if (hasSummary) navItems.push({ href: '#summary-bento', label: 'Resumen' });

        const cleanAuthors = Array.isArray(project.authors) ? project.authors.filter((a) => a && a.trim()) : [];
        const hasTeam = renderResearchers(cleanAuthors);
        if (hasTeam) navItems.push({ href: '#team-bento', label: 'Equipo' });

        // Si no hay equipo, el resumen ocupa las 12 columnas limpiamente
        const summaryBento = document.getElementById('summary-bento');
        if (summaryBento && !hasTeam) {
            summaryBento.classList.remove('span-8');
            summaryBento.classList.add('span-12');
        }

        const activitiesMeta = renderActivitiesSection(project.event, sessions);
        if (activitiesMeta.hasMainEvent) {
            navItems.push({ href: '#main-event-bento', label: 'Evento' });
        }
        if (activitiesMeta.hasSessions) {
            navItems.push({ href: '#sessions-bento', label: 'Sesiones' });
        }

        const publishedPostsCount = renderPosts(posts);
        if (publishedPostsCount > 0) navItems.push({ href: '#posts-bento', label: 'Publicaciones' });

        renderHeroMetrics({
            authorsCount: cleanAuthors.length,
            sessionsCount: activitiesMeta.sessionsCount,
            postsCount: publishedPostsCount,
            hasMainEvent: activitiesMeta.hasMainEvent,
        });

        const customNavLinks = renderCustomModules(project.microsite_content?.custom_modules);
        customNavLinks.forEach((item) => navItems.push(item));

        renderDynamicNav(navItems);
        setupScrollAnimations();
        setupEventListeners();
        setupStickyNav();
    }

    function renderHeroMetrics({ authorsCount, sessionsCount, postsCount, hasMainEvent }) {
        const strip = document.getElementById('hero-metrics-strip');
        if (!strip) return;

        const chips = [];
        if (authorsCount > 0) {
            chips.push(`<a href="#team-bento" class="hero-metric-chip"><i class="fa-solid fa-users"></i><strong>${authorsCount}</strong> ${authorsCount === 1 ? 'Investigador' : 'Investigadores'}</a>`);
        }
        if (hasMainEvent) {
            chips.push(`<a href="#main-event-bento" class="hero-metric-chip"><i class="fa-solid fa-calendar-star"></i><strong>1</strong> Evento principal</a>`);
        }
        if (sessionsCount > 0) {
            chips.push(`<a href="#sessions-bento" class="hero-metric-chip"><i class="fa-solid fa-tower-broadcast"></i><strong>${sessionsCount}</strong> ${sessionsCount === 1 ? 'Sesión' : 'Sesiones'}</a>`);
        }
        if (postsCount > 0) {
            chips.push(`<a href="#posts-bento" class="hero-metric-chip"><i class="fa-solid fa-newspaper"></i><strong>${postsCount}</strong> ${postsCount === 1 ? 'Artículo' : 'Artículos'}</a>`);
        }

        if (chips.length === 0) {
            strip.style.display = 'none';
            return;
        }
        strip.innerHTML = chips.join('');
        strip.style.display = 'flex';
    }

    function renderDynamicNav(items) {
        const list = document.getElementById('nav-link-list');
        const mobileBtn = document.getElementById('mobile-menu-btn');
        if (!list) return;

        if (!items || items.length === 0) {
            list.innerHTML = '';
            if (mobileBtn) mobileBtn.style.display = 'none';
            return;
        }

        list.innerHTML = items
            .slice(0, 6)
            .map((item) => `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a></li>`)
            .join('');
    }

    function renderCover(project) {
        const content = project.microsite_content || {};
        const coverSection = document.getElementById('cover-section');
        const headline = content.cover?.headline || project.title || 'Proyecto de Investigación';
        const coverImg = (content.cover?.imageUrl || '').trim();

        document.title = `${project.title || headline} — Epistecnología`;

        if (coverImg) {
            coverSection.style.backgroundImage = `url("${coverImg.replace(/"/g, '\\"')}")`;
            coverSection.classList.add('has-cover-image');
            coverSection.classList.remove('no-cover-image');
        } else {
            coverSection.style.backgroundImage = 'none';
            coverSection.classList.remove('has-cover-image');
            coverSection.classList.add('no-cover-image');
        }

        document.getElementById('cover-headline').textContent = headline;
        document.getElementById('nav-project-title').textContent = project.title || headline;

        // Píldora DOI clicable + botón copiar DOI
        const cleanDoi = normalizeDoi(project.doi);
        const doiWrap = document.getElementById('hero-doi-wrap');
        const doiLink = document.getElementById('hero-doi-link');
        const doiText = document.getElementById('hero-doi-text');
        const copyDoiBtn = document.getElementById('copy-doi-btn');

        if (cleanDoi && doiWrap && doiLink && doiText) {
            const fullDoiUrl = `https://doi.org/${cleanDoi}`;
            doiLink.href = fullDoiUrl;
            doiText.textContent = `DOI: ${cleanDoi}`;
            doiWrap.style.display = 'inline-flex';
            copyDoiBtn?.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(fullDoiUrl);
                    showSiteToast('✅ DOI copiado al portapapeles');
                } catch {
                    showSiteToast(fullDoiUrl);
                }
            });
        }

        // Autores en el subtítulo del hero
        const authorsList = Array.isArray(project.authors) ? project.authors.filter(Boolean) : [];
        const authorsEl = document.getElementById('project-authors-list');
        if (authorsEl) {
            authorsEl.textContent = authorsList.length
                ? `Por ${authorsList.join(' · ')}`
                : 'Proyecto publicado en la red abierta de Epistecnología';
        }

        // Barra discreta de Compartir
        const shareUrl = window.location.href;
        const shareText = `${headline} — Epistecnología`;
        const encUrl = encodeURIComponent(shareUrl);
        const encText = encodeURIComponent(shareText);

        const bskyLink = document.getElementById('share-bsky-link');
        const xLink = document.getElementById('share-x-link');
        const liLink = document.getElementById('share-linkedin-link');
        const waLink = document.getElementById('share-wa-link');
        const copyBtn = document.getElementById('share-copy-btn');

        if (bskyLink) bskyLink.href = `https://bsky.app/intent/compose?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
        if (xLink) xLink.href = `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`;
        if (liLink) liLink.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`;
        if (waLink) waLink.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;

        copyBtn?.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(shareUrl);
                showSiteToast('✅ Enlace del proyecto copiado');
            } catch {
                showSiteToast(shareUrl);
            }
        });
    }

    function renderEditorJsList(items, style) {
        if (!Array.isArray(items) || items.length === 0) return '';
        const tag = style === 'ordered' ? 'ol' : 'ul';
        const liHtml = items.map((item) => {
            if (typeof item === 'string') return `<li>${item}</li>`;
            if (item && typeof item === 'object') {
                const nested = Array.isArray(item.items) && item.items.length > 0
                    ? renderEditorJsList(item.items, style)
                    : '';
                return `<li>${item.content || ''}${nested}</li>`;
            }
            return '';
        }).join('');
        return `<${tag}>${liHtml}</${tag}>`;
    }

    function renderEditorJsBlocks(blocks) {
        if (!Array.isArray(blocks) || blocks.length === 0) return '';
        return blocks.map((block) => {
            if (!block || !block.type) return '';
            const data = block.data || {};
            switch (block.type) {
                case 'paragraph':
                    return data.text ? `<p>${data.text}</p>` : '';
                case 'header': {
                    const level = Math.min(6, Math.max(1, Number(data.level) || 2));
                    return `<h${level}>${data.text || ''}</h${level}>`;
                }
                case 'list':
                    return renderEditorJsList(data.items, data.style);
                case 'quote': {
                    const caption = data.caption ? `<cite style="display:block; margin-top:6px; font-style:normal; opacity:0.8;">— ${data.caption}</cite>` : '';
                    return `<blockquote><p>${data.text || ''}</p>${caption}</blockquote>`;
                }
                case 'image': {
                    const imgUrl = data.file?.url || data.url || '';
                    if (!imgUrl) return '';
                    const safeUrl = escapeHtml(imgUrl);
                    const altText = escapeHtml((data.caption || 'Imagen del artículo').replace(/<[^>]*>/g, ''));
                    const captionHtml = data.caption ? `<figcaption>${data.caption}</figcaption>` : '';
                    return `<figure class="prose-figure"><img src="${safeUrl}" alt="${altText}" loading="lazy">${captionHtml}</figure>`;
                }
                case 'embed': {
                    const embedSrc = data.embed || data.source || '';
                    if (!embedSrc) return '';
                    const captionHtml = data.caption ? `<figcaption>${data.caption}</figcaption>` : '';
                    return `<figure class="prose-figure"><div class="embed-responsive"><iframe src="${escapeHtml(embedSrc)}" credentialless="true" allowfullscreen loading="lazy"></iframe></div>${captionHtml}</figure>`;
                }
                case 'delimiter':
                    return '<hr>';
                case 'code':
                    return `<pre><code>${escapeHtml(data.code || '')}</code></pre>`;
                case 'raw':
                    return ensureCredentiallessIframes(data.html || '');
                default:
                    return data.text ? `<p>${data.text}</p>` : '';
            }
        }).join('');
    }

    function renderRichContent(rawContent) {
        if (rawContent == null) return '';

        if (typeof rawContent === 'object') {
            if (Array.isArray(rawContent.blocks)) {
                return renderEditorJsBlocks(rawContent.blocks);
            }
            return '';
        }

        if (typeof rawContent === 'string') {
            const trimmed = rawContent.trim();
            if (!trimmed) return '';
            if (trimmed.startsWith('{')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (parsed && Array.isArray(parsed.blocks)) {
                        return renderEditorJsBlocks(parsed.blocks);
                    }
                } catch {
                    // Continuar como HTML limpio
                }
            }
            return ensureCredentiallessIframes(trimmed);
        }

        return '';
    }

    function renderSummary(content) {
        const bento = document.getElementById('summary-bento');
        const html = renderRichContent(content?.summary?.content);
        const plainText = html.replace(/<[^>]*>/g, '').trim();
        if (!plainText && !/<(img|iframe|video)/i.test(html)) {
            bento.style.display = 'none';
            return false;
        }
        document.getElementById('summary-content').innerHTML = html;
        return true;
    }

    function renderResearchers(authors) {
        const bento = document.getElementById('team-bento');
        const cleanAuthors = Array.isArray(authors) ? authors.filter((a) => a && a.trim()) : [];
        if (cleanAuthors.length === 0) {
            bento.style.display = 'none';
            return false;
        }

        const container = document.getElementById('researchers-container');
        container.innerHTML = cleanAuthors.map((name) => {
            const safeName = escapeHtml(name);
            const encodedName = encodeURIComponent(name);
            return `
                <button type="button" class="team-member" data-researcher-name="${safeName}">
                    <img src="https://api.dicebear.com/9.x/shapes/svg?seed=${encodedName}" data-author="${safeName}" alt="${safeName}" loading="lazy">
                    <div class="team-member__info">
                        <h4>${safeName}</h4>
                        <span>Ver perfil investigador</span>
                    </div>
                    <i class="fa-solid fa-chevron-right team-member__arrow" aria-hidden="true"></i>
                </button>
            `;
        }).join('');

        container.querySelectorAll('.team-member').forEach((btn) => {
            btn.addEventListener('click', () => window.openResearcherModal(btn.dataset.researcherName));
        });

        loadResearcherAvatars(cleanAuthors);
        return true;
    }

    async function loadResearcherAvatars(authors) {
        if (!authors || authors.length === 0) return;
        const { data: profiles } = await supabase.from('profiles').select('display_name, avatar_url').in('display_name', authors);
        if (!profiles) return;

        profiles.forEach((p) => {
            if (!p.avatar_url) return;
            document.querySelectorAll(`img[data-author="${CSS.escape(p.display_name)}"]`).forEach((img) => {
                img.src = p.avatar_url;
            });
            document.querySelectorAll(`img[data-author-avatar="${CSS.escape(p.display_name)}"]`).forEach((img) => {
                img.src = p.avatar_url;
            });
        });
    }

    function sortSessionsByPriority(sessions) {
        const now = Date.now();
        const classify = (s) => {
            const st = String(s.status || '').toUpperCase();
            const ts = s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0;
            if (st === 'EN VIVO' || st === 'EN_VIVO' || st === 'LIVE') return { rank: 0, ts };
            if (st === 'PROGRAMADO' || st === 'PROGRAMADA' || (ts > now && st !== 'FINALIZADO' && st !== 'ARCHIVADO')) {
                return { rank: 1, ts: ts || Number.MAX_SAFE_INTEGER };
            }
            return { rank: 2, ts };
        };

        return sessions.slice().sort((a, b) => {
            const ca = classify(a);
            const cb = classify(b);
            if (ca.rank !== cb.rank) return ca.rank - cb.rank;
            if (ca.rank === 1) return ca.ts - cb.ts; // Próximas: la más cercana primero
            return cb.ts - ca.ts; // Grabadas / en vivo: más reciente primero
        });
    }

    // EVENTOS Y SESIONES (NO EXCLUYENTES + carga progresiva de 6 en 6 sin scroll infinito)
    function renderActivitiesSection(event, sessions) {
        const container = document.getElementById('events-container');
        let htmlContent = '';
        const hasMainEvent = Boolean(event && event.id);
        const validSessions = Array.isArray(sessions) ? sortSessionsByPriority(sessions.filter(Boolean)) : [];
        const hasSessions = validSessions.length > 0;

        if (hasMainEvent) {
            const latestEdition = event.editions?.slice().sort((a, b) => new Date(b.start_date) - new Date(a.start_date))[0];
            const date = latestEdition
                ? new Date(latestEdition.start_date).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' })
                : 'Evento oficial del proyecto';
            const eventHref = `/evento.html?slug=${encodeURIComponent(event.slug || '')}`;
            const eventBg = escapeHtml(event.cover_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(event.slug || event.id || 'event')}`);

            htmlContent += `
                <article id="main-event-bento" class="bento-box span-12 main-event-card scroll-animate" onclick="window.open('${eventHref}', '_blank', 'noopener,noreferrer')">
                    <img src="${eventBg}" class="main-event-bg" alt="${escapeHtml(event.title)}" loading="lazy">
                    <div class="main-event-content">
                        <div>
                            <span class="main-event-badge"><i class="fa-solid fa-sparkles"></i> Evento Principal</span>
                            <h3>${escapeHtml(event.title)}</h3>
                            <p class="main-event-date"><i class="fa-regular fa-calendar"></i> ${escapeHtml(date)}</p>
                        </div>
                        <a href="${eventHref}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" onclick="event.stopPropagation()">
                            Ver evento <i class="fa-solid fa-arrow-up-right-from-square"></i>
                        </a>
                    </div>
                </article>
            `;
        }

        if (hasSessions) {
            const filterHtml = validSessions.length > 6
                ? `<div class="section-filter-box">
                       <i class="fa-solid fa-magnifying-glass"></i>
                       <input type="text" id="site-sessions-filter" placeholder="Buscar sesión..." aria-label="Filtrar sesiones">
                   </div>`
                : '';

            htmlContent += `
                <section id="sessions-bento" class="bento-box span-12 scroll-animate">
                    <div class="bento-header bento-header--split">
                        <div class="bento-header__left">
                            <i class="fa-solid fa-tower-broadcast text-accent"></i>
                            <h2>Sesiones y Transmisiones</h2>
                            <span class="section-count-pill">${validSessions.length}</span>
                        </div>
                        ${filterHtml}
                    </div>
                    <div id="site-sessions-grid" class="sessions-grid"></div>
                    <div id="sessions-load-more-wrap" class="load-more-wrap" style="display: none;">
                        <button type="button" id="btn-load-more-sessions" class="btn-load-more"></button>
                    </div>
                </section>
            `;
        }

        container.innerHTML = htmlContent;

        if (hasSessions) {
            const PAGE_SIZE = 6;
            let visibleLimit = PAGE_SIZE;
            let searchQuery = '';
            const gridEl = document.getElementById('site-sessions-grid');
            const loadMoreWrap = document.getElementById('sessions-load-more-wrap');
            const loadMoreBtn = document.getElementById('btn-load-more-sessions');
            const filterInput = document.getElementById('site-sessions-filter');

            const drawSessions = () => {
                if (!gridEl) return;
                const q = searchQuery.toLowerCase().trim();
                const filtered = q
                    ? validSessions.filter((s) => `${s.session_title || ''} ${s.status || ''}`.toLowerCase().includes(q))
                    : validSessions;

                if (filtered.length === 0) {
                    gridEl.innerHTML = '<p style="grid-column: 1 / -1; color: var(--site-text-muted); margin: 0;">No se encontraron sesiones con ese criterio.</p>';
                    if (loadMoreWrap) loadMoreWrap.style.display = 'none';
                    return;
                }

                const now = Date.now();
                const slice = filtered.slice(0, visibleLimit);
                gridEl.innerHTML = slice.map((s) => {
                    const thumb = escapeHtml(s.thumbnail_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(s.id || s.session_title || 'session')}`);
                    const ts = s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0;
                    const dateStr = s.scheduled_at
                        ? new Date(s.scheduled_at).toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' })
                        : 'Sesión disponible';
                    const st = String(s.status || '').toUpperCase();
                    let statusTag = '';
                    if (st === 'EN VIVO' || st === 'EN_VIVO' || st === 'LIVE') {
                        statusTag = '<span class="session-status-tag session-status-tag--live">En Vivo</span>';
                    } else if (st === 'PROGRAMADO' || st === 'PROGRAMADA' || (ts > now && st !== 'FINALIZADO' && st !== 'ARCHIVADO')) {
                        statusTag = '<span class="session-status-tag session-status-tag--upcoming">Próxima</span>';
                    }
                    return `
                        <a href="/l/${encodeURIComponent(s.slug || s.id)}" target="_blank" rel="noopener noreferrer" class="session-mini-card">
                            <div class="session-mini-thumb">
                                ${statusTag}
                                <img src="${thumb}" alt="${escapeHtml(s.session_title || 'Sesión Live')}" loading="lazy">
                            </div>
                            <div class="session-mini-body">
                                <h4>${escapeHtml(s.session_title || 'Sesión de divulgación')}</h4>
                                <p class="session-mini-meta"><i class="fa-regular fa-clock"></i> ${escapeHtml(dateStr)}</p>
                            </div>
                        </a>
                    `;
                }).join('');

                const remaining = filtered.length - slice.length;
                if (loadMoreWrap && loadMoreBtn) {
                    if (remaining > 0) {
                        loadMoreWrap.style.display = 'flex';
                        loadMoreBtn.innerHTML = `<i class="fa-solid fa-plus"></i> Ver más sesiones (restan ${remaining})`;
                    } else {
                        loadMoreWrap.style.display = 'none';
                    }
                }
            };

            filterInput?.addEventListener('input', (e) => {
                searchQuery = e.target.value;
                visibleLimit = PAGE_SIZE;
                drawSessions();
            });

            loadMoreBtn?.addEventListener('click', () => {
                visibleLimit += PAGE_SIZE;
                drawSessions();
            });

            drawSessions();
        }

        return { hasMainEvent, hasSessions, sessionsCount: validSessions.length };
    }

    function renderPosts(posts) {
        const bento = document.getElementById('posts-bento');
        const container = document.getElementById('posts-container');
        const countBadge = document.getElementById('posts-total-badge');
        const loadMoreWrap = document.getElementById('posts-load-more-wrap');
        const loadMoreBtn = document.getElementById('btn-load-more-posts');
        if (!posts || !Array.isArray(posts)) return 0;

        // Filtra estrictamente publicaciones públicas (nunca borradores) y ordena por fecha reciente
        const publishedPosts = posts
            .filter((p) => p.status === 'published')
            .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));

        if (publishedPosts.length === 0) {
            bento.style.display = 'none';
            return 0;
        }

        bento.style.display = 'flex';
        if (countBadge) countBadge.textContent = String(publishedPosts.length);

        const authorName = currentProjectData.authors?.[0] || 'Investigador Principal';
        const safeAuthor = escapeHtml(authorName);
        const PAGE_SIZE = 6;
        let visibleLimit = PAGE_SIZE;

        const drawPosts = () => {
            const slice = publishedPosts.slice(0, visibleLimit);
            container.innerHTML = slice.map((p, idx) => `
                <article class="post-card" data-post-index="${idx}">
                    <span class="post-card-meta"><i class="fa-solid fa-book-open"></i> Artículo Publicado</span>
                    <h3>${escapeHtml(p.title)}</h3>
                    <div class="post-card-author">
                        <img src="https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(authorName)}" alt="${safeAuthor}" data-author-avatar="${safeAuthor}" loading="lazy">
                        <span>${safeAuthor}</span>
                    </div>
                </article>
            `).join('');

            container.querySelectorAll('.post-card').forEach((card) => {
                card.addEventListener('click', () => {
                    const post = publishedPosts[Number(card.dataset.postIndex)];
                    if (post) window.openArticleModal(encodeURIComponent(JSON.stringify(post)));
                });
            });

            loadResearcherAvatars([authorName]);

            const remaining = publishedPosts.length - slice.length;
            if (loadMoreWrap && loadMoreBtn) {
                if (remaining > 0) {
                    loadMoreWrap.style.display = 'flex';
                    loadMoreBtn.innerHTML = `<i class="fa-solid fa-plus"></i> Ver más artículos (restan ${remaining})`;
                } else {
                    loadMoreWrap.style.display = 'none';
                }
            }
        };

        if (loadMoreBtn) {
            loadMoreBtn.onclick = () => {
                visibleLimit += PAGE_SIZE;
                drawPosts();
            };
        }

        drawPosts();
        return publishedPosts.length;
    }

    window.openArticleModal = function (postJsonString) {
        const post = JSON.parse(decodeURIComponent(postJsonString));
        document.getElementById('modal-article-title').textContent = post.title || 'Artículo';
        document.getElementById('modal-article-content').innerHTML = renderRichContent(post.content) || '<p>Contenido no disponible.</p>';

        const doiElement = document.getElementById('modal-article-doi');
        const cleanDoi = normalizeDoi(currentProjectData?.doi);
        if (cleanDoi) {
            doiElement.innerHTML = `<i class="fa-solid fa-fingerprint"></i> DOI: ${escapeHtml(cleanDoi)}`;
            doiElement.style.display = 'inline-flex';
        } else {
            doiElement.style.display = 'none';
        }

        document.getElementById('article-modal-overlay').classList.add('is-visible');
    };

    function toEmbedUrl(rawUrl) {
        const url = String(rawUrl || '').trim();
        if (!url) return '';
        if (url.includes('youtube.com/watch?v=')) {
            const id = url.split('v=')[1].split('&')[0];
            return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
        }
        if (url.includes('youtube.com/shorts/')) {
            const id = url.split('shorts/')[1].split(/[?#]/)[0];
            return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
        }
        if (url.includes('youtu.be/')) {
            const id = url.split('youtu.be/')[1].split(/[?#]/)[0];
            return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
        }
        const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
        if (vimeoMatch) {
            return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
        }
        return url;
    }

    function renderCustomModules(modules) {
        if (!modules || !Array.isArray(modules) || modules.length === 0) return [];
        const container = document.getElementById('custom-modules-container');
        const navLinks = [];

        const iconsByType = {
            text: 'fa-solid fa-align-left',
            embed: 'fa-solid fa-play',
            subscription: 'fa-solid fa-envelope-open-text',
            sponsors: 'fa-solid fa-handshake',
            timeline: 'fa-solid fa-stream',
        };

        container.innerHTML = modules.map((module, index) => {
            let contentHtml = '';
            const sectionId = `custom-mod-${index}`;
            const spanClass = (module.type === 'text' || module.type === 'subscription') ? 'span-6' : 'span-12';
            const iconClass = iconsByType[module.type] || 'fa-solid fa-star';
            const titleText = module.title || 'Sección';

            if (module.type === 'text') {
                contentHtml = `<div class="prose">${renderRichContent(module.content)}</div>`;
            } else if (module.type === 'embed') {
                const embedUrl = toEmbedUrl(module.content);
                if (!embedUrl) return '';
                contentHtml = `<div class="embed-responsive"><iframe src="${escapeHtml(embedUrl)}" credentialless="true" allowfullscreen loading="lazy"></iframe></div>`;
            } else if (module.type === 'sponsors' && Array.isArray(module.sponsors) && module.sponsors.length > 0) {
                const validSponsors = module.sponsors.filter((s) => s.logoUrl && s.logoUrl.trim());
                if (validSponsors.length === 0) return '';
                contentHtml = `
                    <div class="sponsors-grid">
                        ${validSponsors.map((s) => {
                            const href = (s.siteUrl || '').trim();
                            const imgTag = `<img src="${escapeHtml(s.logoUrl)}" class="sponsor-logo" alt="Patrocinador" loading="lazy">`;
                            return href
                                ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="sponsor-tile">${imgTag}</a>`
                                : `<div class="sponsor-tile">${imgTag}</div>`;
                        }).join('')}
                    </div>
                `;
            } else if (module.type === 'subscription') {
                const cleanUrl = (module.url || '').trim().replace(/\/+$/, '');
                const msgHtml = module.text ? `<p class="prose" style="text-align:center;">${escapeHtml(module.text)}</p>` : '';
                if (cleanUrl && cleanUrl.includes('substack.com')) {
                    contentHtml = `<div class="subscription-module-box">${msgHtml}<iframe src="${escapeHtml(cleanUrl)}/embed" credentialless="true" class="subscription-iframe" loading="lazy"></iframe></div>`;
                } else if (cleanUrl) {
                    contentHtml = `<div class="subscription-module-box">${msgHtml}<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary"><i class="fa-solid fa-envelope"></i> Suscribirse</a></div>`;
                } else {
                    contentHtml = `<div class="subscription-module-box">${msgHtml}</div>`;
                }
            } else if (module.type === 'timeline' && Array.isArray(module.milestones) && module.milestones.length > 0) {
                contentHtml = `
                    <div class="timeline">
                        ${module.milestones.map((m) => `
                            <div class="timeline-item">
                                <div class="timeline-point"></div>
                                ${m.date ? `<div class="timeline-date">${escapeHtml(m.date)}</div>` : ''}
                                <h3 class="timeline-title">${escapeHtml(m.title || 'Hito')}</h3>
                                ${m.description ? `<p class="timeline-description">${escapeHtml(m.description)}</p>` : ''}
                            </div>
                        `).join('')}
                    </div>
                `;
            }

            if (!contentHtml) return '';
            if (navLinks.length < 2) {
                navLinks.push({ href: `#${sectionId}`, label: titleText.length > 18 ? `${titleText.slice(0, 17)}…` : titleText });
            }

            return `
                <section id="${sectionId}" class="bento-box ${spanClass} scroll-animate">
                    <div class="bento-header"><i class="${iconClass} text-accent"></i><h2>${escapeHtml(titleText)}</h2></div>
                    ${contentHtml}
                </section>
            `;
        }).join('');

        return navLinks;
    }

    // Modal enriquecido de Perfil de Investigador (ORCID clicable + redes + enlace /@username)
    window.openResearcherModal = async function (authorName) {
        const modalOverlay = document.getElementById('researcher-modal-overlay');
        const modalContent = document.getElementById('modal-profile-content');
        modalContent.innerHTML = '<p style="color: var(--site-text-muted); padding: 1.5rem 0;">Cargando perfil...</p>';
        modalOverlay.classList.add('is-visible');

        const { data: profiles, error } = await supabase.from('profiles').select('*').eq('display_name', authorName);
        if (error || !profiles || profiles.length === 0) {
            modalContent.innerHTML = `
                <h2 class="profile-modal-name">${escapeHtml(authorName)}</h2>
                <p class="profile-modal-bio">Investigador colaborador en Epistecnología.</p>
            `;
            return;
        }

        const profile = profiles[0];
        const avatar = escapeHtml(profile.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(profile.username || profile.display_name || 'researcher')}`);
        const cleanOrcid = normalizeOrcid(profile.orcid);
        const orcidHtml = cleanOrcid
            ? `<a href="https://orcid.org/${encodeURIComponent(cleanOrcid)}" target="_blank" rel="noopener noreferrer" class="profile-modal-orcid"><i class="fa-brands fa-orcid"></i> ${escapeHtml(cleanOrcid)}</a>`
            : '';

        const socials = [
            { url: profile.bsky_url, icon: 'fa-brands fa-bluesky', label: 'Bluesky' },
            { url: profile.linkedin_url, icon: 'fa-brands fa-linkedin-in', label: 'LinkedIn' },
            { url: profile.substack_url, icon: 'fa-solid fa-newspaper', label: 'Substack' },
            { url: profile.youtube_url, icon: 'fa-brands fa-youtube', label: 'YouTube' },
            { url: profile.x_url, icon: 'fa-brands fa-x-twitter', label: 'X' },
            { url: profile.website_url, icon: 'fa-solid fa-globe', label: 'Sitio web' },
        ].filter((s) => s.url && s.url.trim());

        const socialsHtml = socials.length
            ? `<div class="profile-modal-socials">${socials.map((s) => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${s.label}" aria-label="${s.label}"><i class="${s.icon}"></i></a>`).join('')}</div>`
            : '';

        const publicProfileBtn = profile.username
            ? `<a href="/@${encodeURIComponent(profile.username)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary w-100"><i class="fa-solid fa-id-card"></i> Ver perfil público completo</a>`
            : '';

        modalContent.innerHTML = `
            <img src="${avatar}" alt="${escapeHtml(profile.display_name)}" class="profile-modal-avatar">
            <h2 class="profile-modal-name">${escapeHtml(profile.display_name)}</h2>
            ${orcidHtml}
            <p class="profile-modal-bio">${escapeHtml(profile.bio || profile.bio_short || 'Investigador en Epistecnología.')}</p>
            ${socialsHtml}
            ${publicProfileBtn}
        `;
    };

    function setupScrollAnimations() {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        document.querySelectorAll('.scroll-animate').forEach((el) => observer.observe(el));
    }

    function setupStickyNav() {
        const nav = document.getElementById('site-nav');
        if (!nav) return;
        window.addEventListener('scroll', () => {
            nav.classList.toggle('scrolled', window.scrollY > 24);
        }, { passive: true });
    }

    function setupEventListeners() {
        const mobileBtn = document.getElementById('mobile-menu-btn');
        const navList = document.getElementById('nav-link-list');

        if (mobileBtn && navList) {
            const setOpen = (open) => {
                navList.classList.toggle('is-open', open);
                mobileBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            };
            mobileBtn.addEventListener('click', () => setOpen(!navList.classList.contains('is-open')));
            navList.addEventListener('click', (e) => {
                if (e.target.closest('a')) setOpen(false);
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') setOpen(false);
            });
        }

        const themeBtn = document.getElementById('theme-switcher-btn');
        themeBtn?.addEventListener('click', () => {
            const isDark = document.body.classList.contains('palette-dark');
            document.body.classList.remove('palette-dark', 'palette-default', 'palette-light', 'palette-sand');
            document.body.classList.add(isDark ? baseLightPalette : 'palette-dark');
            syncThemeButtonIcon();
        });

        document.querySelectorAll('.modal-overlay').forEach((overlay) => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) overlay.classList.remove('is-visible');
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-overlay.is-visible').forEach((m) => m.classList.remove('is-visible'));
            }
        });
    }

    init();
});
