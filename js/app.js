/**
 * =========================================================================
 * Script de la Portada Editorial Multimedia (js/app.js) — Etapa E.2
 * - Portada editorial (The Free Press × The Conversation): Primera Plana,
 *   firma de autor con /@username + ORCID, enlace directo a Substack.
 * - Experiencia de bienvenida descartable (#ept-welcome-stage).
 * - Escaparate multimedia conectado a EPTRadio (DiCiencia / EPT Talk)
 *   y a Supabase ondemand_videos (lite-embed credentialless="true").
 * - Buscador editorial sobre knowledge_base y banda condicional #next-event-bento.
 * =========================================================================
 */

(function () {
    'use strict';

    const WELCOME_STORAGE_KEY = 'ept_welcome_dismissed';
    const DEFAULT_COVER = 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg';

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function stripHtml(html) {
        return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function truncateText(text, maxLen) {
        const clean = stripHtml(text);
        if (clean.length <= maxLen) return clean;
        return clean.slice(0, maxLen).trim() + '…';
    }

    function formatEditorialDate(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function normalizeName(name) {
        return String(name || '').trim().toLowerCase();
    }

    function extractFirstImageUrl(htmlContent) {
        if (!htmlContent) return null;
        const match = String(htmlContent).match(/<img[^>]+src=["']([^"']+)["']/i);
        return match ? match[1] : null;
    }

    function openLoginOrDashboard() {
        const sb = window.supabaseClient;
        if (!sb) {
            document.getElementById('login-modal-overlay')?.classList.add('is-visible');
            return;
        }
        sb.auth.getSession().then(({ data }) => {
            if (data?.session?.user) {
                window.location.href = '/inv/dashboard.html';
            } else {
                document.getElementById('login-modal-overlay')?.classList.add('is-visible');
            }
        }).catch(() => {
            document.getElementById('login-modal-overlay')?.classList.add('is-visible');
        });
    }

    // =========================================================================
    // 1. BIENVENIDA DESCARTABLE ("¿Qué es Epistecnología?")
    // =========================================================================
    function initWelcomeStage() {
        const stage = document.getElementById('ept-welcome-stage');
        if (!stage) return;

        const closeBtn = document.getElementById('btn-close-welcome');
        const reopenBtn = document.getElementById('btn-reopen-welcome');
        const reopenMobileBtn = document.getElementById('btn-reopen-welcome-mobile');
        const exploreBtn = document.getElementById('btn-welcome-explore');
        const authorBtn = document.getElementById('btn-welcome-author');

        const dismissWelcome = (scrollToContent) => {
            stage.classList.add('is-hidden');
            try { localStorage.setItem(WELCOME_STORAGE_KEY, '1'); } catch (_e) {}
            if (scrollToContent) {
                document.getElementById('inicio')?.scrollIntoView({ behavior: 'smooth' });
            }
        };

        const openWelcome = () => {
            stage.classList.remove('is-hidden');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };

        // Visible por defecto en la primera visita
        let dismissed = false;
        try { dismissed = localStorage.getItem(WELCOME_STORAGE_KEY) === '1'; } catch (_e) {}
        if (!dismissed) {
            stage.classList.remove('is-hidden');
        }

        closeBtn?.addEventListener('click', () => dismissWelcome(false));
        exploreBtn?.addEventListener('click', () => dismissWelcome(true));
        authorBtn?.addEventListener('click', () => {
            dismissWelcome(false);
            openLoginOrDashboard();
        });
        reopenBtn?.addEventListener('click', () => {
            if (stage.classList.contains('is-hidden')) {
                openWelcome();
            } else {
                dismissWelcome(false);
            }
        });
        reopenMobileBtn?.addEventListener('click', () => {
            document.getElementById('mobile-more-menu')?.classList.remove('is-visible');
            openWelcome();
        });

        // Interacción 3D holográfica sutil del mockup de revista (respeta reduced-motion)
        const magStage = document.getElementById('ept-mag-stage');
        const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (magStage && !prefersReduced) {
            magStage.addEventListener('pointermove', (e) => {
                if (e.pointerType === 'touch') return;
                const rect = magStage.getBoundingClientRect();
                const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
                const ry = ((px - 0.5) * 24) - 8;
                const rx = (0.5 - py) * 16;
                magStage.style.setProperty('--mx', `${Math.round(px * 100)}%`);
                magStage.style.setProperty('--my', `${Math.round(py * 100)}%`);
                magStage.style.setProperty('--rx', `${rx.toFixed(1)}deg`);
                magStage.style.setProperty('--ry', `${ry.toFixed(1)}deg`);
            });
            magStage.addEventListener('pointerleave', () => {
                magStage.style.setProperty('--mx', '50%');
                magStage.style.setProperty('--my', '40%');
                magStage.style.setProperty('--rx', '4deg');
                magStage.style.setProperty('--ry', '-14deg');
            });
        }
    }

    // =========================================================================
    // 2. FIRMA DEL AUTOR (The Conversation: avatar + /@username + ORCID)
    // =========================================================================
    function findAuthorProfile(authorName, profiles) {
        if (!authorName || !Array.isArray(profiles)) return null;
        const target = normalizeName(authorName);
        return profiles.find((p) =>
            normalizeName(p.substack_author_name) === target ||
            normalizeName(p.display_name) === target
        ) || null;
    }

    function renderBylineHTML(authorName, profiles) {
        const profile = findAuthorProfile(authorName, profiles);
        const displayName = profile?.display_name || authorName || 'Redacción Epistecnología';
        const seed = encodeURIComponent(profile?.username || displayName || 'autor');
        const avatar = profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;
        const username = (profile?.username || '').trim();
        const orcid = (profile?.orcid || '').trim();

        const nameMarkup = username
            ? `<a href="/@${encodeURIComponent(username)}" class="ept-byline__name">${escapeHtml(displayName)}</a>`
            : `<span class="ept-byline__name">${escapeHtml(displayName)}</span>`;

        const orcidMarkup = (orcid && orcid !== '0000')
            ? `<a href="https://orcid.org/${encodeURIComponent(orcid)}" target="_blank" rel="noopener noreferrer" class="ept-byline__orcid" title="ORCID verificado: ${escapeHtml(orcid)}">
                   <i class="fa-brands fa-orcid"></i> ORCID
               </a>`
            : '';

        return `
            <div class="ept-byline">
                <img src="${escapeHtml(avatar)}" alt="${escapeHtml(displayName)}" class="ept-byline__avatar" loading="lazy">
                ${nameMarkup}
                ${orcidMarkup}
            </div>
        `;
    }

    // =========================================================================
    // 3. PRIMERA PLANA EDITORIAL (Index → Substack en nueva pestaña)
    // =========================================================================
    function renderEditorialFrontPage(articles, profiles) {
        const leadEl = document.getElementById('frontpage-lead');
        const recentEl = document.getElementById('frontpage-recent');
        const gridEl = document.getElementById('frontpage-grid');

        if (!articles || articles.length === 0) {
            if (leadEl) {
                leadEl.innerHTML = `<p style="color: var(--ept-text-muted);">No hay publicaciones recientes disponibles en este momento.</p>`;
            }
            if (recentEl) recentEl.innerHTML = '';
            if (gridEl) gridEl.innerHTML = '';
            return;
        }

        const lead = articles[0];
        const recent = articles.slice(1, 5);
        const rest = articles.slice(5, 14);

        if (leadEl && lead) {
            const img = lead.image_url || extractFirstImageUrl(lead.description) || DEFAULT_COVER;
            const dateStr = formatEditorialDate(lead.published_at);
            const url = lead.url || 'https://publicaciones.epistecnologia.com/';
            leadEl.innerHTML = `
                <article class="ept-lead-story">
                    <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="ept-lead-story__media">
                        <img src="${escapeHtml(img)}" alt="${escapeHtml(lead.title)}">
                    </a>
                    <div class="ept-article-meta">
                        <span class="ept-article-meta__cat">Artículo destacado</span>
                        ${dateStr ? `<span>·</span><span>${escapeHtml(dateStr)}</span>` : ''}
                    </div>
                    <h3 class="ept-lead-story__title">
                        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(lead.title)}</a>
                    </h3>
                    <p class="ept-lead-story__excerpt">${escapeHtml(truncateText(lead.description, 260))}</p>
                    ${renderBylineHTML(lead.author_name, profiles)}
                </article>
            `;
        }

        if (recentEl) {
            recentEl.innerHTML = `
                <p class="ept-recent-stack__label">Publicaciones recientes</p>
                ${recent.map((post) => {
                    const url = post.url || 'https://publicaciones.epistecnologia.com/';
                    const dateStr = formatEditorialDate(post.published_at);
                    return `
                        <article class="ept-recent-item">
                            <div class="ept-article-meta">
                                <span class="ept-article-meta__cat">Revista</span>
                                ${dateStr ? `<span>·</span><span>${escapeHtml(dateStr)}</span>` : ''}
                            </div>
                            <h3 class="ept-recent-item__title">
                                <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(post.title)}</a>
                            </h3>
                            <p class="ept-recent-item__excerpt">${escapeHtml(truncateText(post.description, 130))}</p>
                            ${renderBylineHTML(post.author_name, profiles)}
                        </article>
                    `;
                }).join('')}
            `;
        }

        if (gridEl) {
            gridEl.innerHTML = rest.map((post) => {
                const img = post.image_url || extractFirstImageUrl(post.description) || DEFAULT_COVER;
                const url = post.url || 'https://publicaciones.epistecnologia.com/';
                const dateStr = formatEditorialDate(post.published_at);
                return `
                    <article class="ept-article-card">
                        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="ept-article-card__media">
                            <img src="${escapeHtml(img)}" alt="${escapeHtml(post.title)}" loading="lazy">
                        </a>
                        <div class="ept-article-card__body">
                            <div class="ept-article-meta">
                                <span class="ept-article-meta__cat">Divulgación</span>
                                ${dateStr ? `<span>·</span><span>${escapeHtml(dateStr)}</span>` : ''}
                            </div>
                            <h3 class="ept-article-card__title">
                                <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(post.title)}</a>
                            </h3>
                            <p class="ept-article-card__excerpt">${escapeHtml(truncateText(post.description, 155))}</p>
                            <div class="ept-article-card__footer">
                                ${renderBylineHTML(post.author_name, profiles)}
                                <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="ept-external-read" title="Leer artículo completo en Substack">
                                    Leer <i class="fa-solid fa-arrow-up-right-from-square"></i>
                                </a>
                            </div>
                        </div>
                    </article>
                `;
            }).join('');
        }
    }

    // =========================================================================
    // 4. BANDA CONDICIONAL DE PRÓXIMO EVENTO / EN VIVO (#next-event-bento)
    // =========================================================================
    function createNextEventHTML(session) {
        const eventDate = new Date(session.scheduled_at);
        const formattedDate = eventDate.toLocaleDateString('es-ES', {
            weekday: 'long', day: 'numeric', month: 'long'
        });
        const formattedTime = eventDate.toLocaleTimeString('es-ES', {
            hour: '2-digit', minute: '2-digit', hour12: false
        });

        const isLive = session.status === 'EN VIVO';
        const badgeText = isLive
            ? '<i class="fa-solid fa-circle-dot"></i> EN VIVO AHORA'
            : '<i class="fa-regular fa-calendar"></i> PRÓXIMA SESIÓN';
        const thumbnailUrl = session.thumbnail_url || DEFAULT_COVER;

        return `
            <article class="ept-next-event-card">
                <div class="ept-next-event-media">
                    <img src="${escapeHtml(thumbnailUrl)}" alt="${escapeHtml(session.session_title)}">
                    <span class="ept-next-event-badge ${isLive ? 'ept-next-event-badge--live' : ''}">${badgeText}</span>
                </div>
                <div class="ept-next-event-body">
                    <span class="ept-next-event-date">${escapeHtml(formattedDate)} · ${escapeHtml(formattedTime)}h</span>
                    <h3>${escapeHtml(session.session_title)}</h3>
                    <p>${escapeHtml(truncateText(session.description || 'Únete a nuestra transmisión abierta de divulgación en EPT Live.', 170))}</p>
                    <div class="ept-next-event-footer">
                        <a href="/l/${encodeURIComponent(session.id)}" class="ept-btn ept-btn--primary ept-btn--sm">
                            ${isLive ? 'Entrar a la transmisión' : 'Ver sala del evento'} <i class="fa-solid fa-arrow-right"></i>
                        </a>
                        <a href="/live.html" class="ept-section-link">Ver agenda completa</a>
                    </div>
                </div>
            </article>
        `;
    }

    async function loadNextEvent() {
        const container = document.getElementById('next-event-bento');
        if (!container || !window.supabaseClient) return;

        try {
            const { data: liveEvent } = await window.supabaseClient
                .from('sessions')
                .select('*')
                .eq('is_archived', false)
                .eq('status', 'EN VIVO')
                .order('scheduled_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (liveEvent) {
                container.innerHTML = createNextEventHTML(liveEvent);
                container.style.display = 'block';
                return;
            }

            const nowIso = new Date().toISOString();
            const { data: nextEvent } = await window.supabaseClient
                .from('sessions')
                .select('*')
                .eq('is_archived', false)
                .eq('status', 'PROGRAMADO')
                .gte('scheduled_at', nowIso)
                .order('scheduled_at', { ascending: true })
                .limit(1)
                .maybeSingle();

            if (nextEvent) {
                container.innerHTML = createNextEventHTML(nextEvent);
                container.style.display = 'block';
            } else {
                container.style.display = 'none';
                container.innerHTML = '';
            }
        } catch (err) {
            console.warn('[Home] Error consultando próximo evento:', err);
        }
    }

    // =========================================================================
    // 5. ESCAPARATE MULTIMEDIA: PODCASTS (EPTRadio) + ON-DEMAND VIDEOS
    // =========================================================================
    function renderPodcastShowcase(episodes, radioState) {
        const listEl = document.getElementById('multimedia-podcast-list');
        if (!listEl) return;

        if (!episodes || episodes.length === 0) {
            listEl.innerHTML = `
                <div style="padding: 1rem; border: 1px dashed var(--ept-border-strong); border-radius: var(--ept-radius-md); background: var(--ept-bg); text-align: center;">
                    <p style="margin: 0 0 0.5rem 0; font-size: 0.86rem; color: var(--ept-text-secondary);">
                        Los episodios de audio de <strong>DiCiencia</strong> y <strong>EPT Talk</strong> se están sincronizando.
                    </p>
                    <a href="https://publicaciones.epistecnologia.com/s/diciencias" target="_blank" rel="noopener noreferrer" class="ept-section-link">
                        Escuchar en Substack <i class="fa-solid fa-arrow-up-right-from-square"></i>
                    </a>
                </div>
            `;
            return;
        }

        const topEpisodes = episodes.slice(0, 5);
        const playingIndex = radioState && radioState.isPlaying ? radioState.currentIndex : -1;

        listEl.innerHTML = topEpisodes.map((ep, idx) => {
            const isActive = idx === playingIndex;
            return `
                <button type="button" class="ept-podcast-row ${isActive ? 'is-playing' : ''}" data-episode-index="${idx}">
                    <div class="ept-podcast-row__cover">
                        <img src="${escapeHtml(ep.thumbnail || DEFAULT_COVER)}" alt="${escapeHtml(ep.title)}" loading="lazy">
                        <span class="ept-podcast-row__play-badge">
                            <i class="fa-solid ${isActive ? 'fa-pause' : 'fa-play'}"></i>
                        </span>
                    </div>
                    <div class="ept-podcast-row__meta">
                        <div class="ept-podcast-row__top">
                            <span class="ept-radio-channel-tag">${escapeHtml(ep.channel)}</span>
                            <span class="ept-podcast-row__date">${escapeHtml(formatEditorialDate(ep.pubDate))}</span>
                        </div>
                        <p class="ept-podcast-row__title">${escapeHtml(ep.title)}</p>
                    </div>
                </button>
            `;
        }).join('');
    }

    function initPodcastShowcaseBridge() {
        const listEl = document.getElementById('multimedia-podcast-list');
        if (!listEl) return;

        listEl.addEventListener('click', (e) => {
            const btn = e.target.closest('.ept-podcast-row[data-episode-index]');
            if (!btn || !window.EPTRadio) return;
            const idx = parseInt(btn.dataset.episodeIndex, 10);
            if (isNaN(idx)) return;

            if (window.EPTRadio.currentIndex === idx && !window.EPTRadio.audio.paused) {
                window.EPTRadio.togglePlay();
            } else {
                window.EPTRadio.playByIndex(idx);
            }
        });

        document.addEventListener('ept-radio:ready', (e) => {
            renderPodcastShowcase(e.detail?.episodes || [], null);
        });

        document.addEventListener('ept-radio:state', (e) => {
            if (window.EPTRadio && window.EPTRadio.isReady) {
                renderPodcastShowcase(window.EPTRadio.getEpisodes(), e.detail);
            }
        });

        if (window.EPTRadio && window.EPTRadio.isReady) {
            renderPodcastShowcase(window.EPTRadio.getEpisodes(), {
                currentIndex: window.EPTRadio.currentIndex,
                isPlaying: window.EPTRadio.audio && !window.EPTRadio.audio.paused
            });
        }
    }

    async function loadOnDemandVideos() {
        const gridEl = document.getElementById('multimedia-video-grid');
        if (!gridEl || !window.supabaseClient) return;

        const fallbackVideos = [
            { youtube_video_id: '-pRVgouxjwk', title: 'Epistecnología · Divulgación científica y cultural' }
        ];

        try {
            const { data, error } = await window.supabaseClient
                .from('ondemand_videos')
                .select('id, title, youtube_video_id, created_at')
                .order('created_at', { ascending: false })
                .limit(4);

            const videos = (!error && Array.isArray(data) && data.length > 0) ? data : fallbackVideos;

            gridEl.innerHTML = videos.map((v) => {
                const ytId = encodeURIComponent(String(v.youtube_video_id || '').trim());
                const title = v.title || 'Sesión Epistecnología TV';
                const thumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
                return `
                    <article class="ept-video-card">
                        <div class="ept-video-stage" data-yt-id="${ytId}" role="button" tabindex="0" aria-label="Reproducir ${escapeHtml(title)}">
                            <img src="${thumb}" alt="${escapeHtml(title)}" loading="lazy">
                            <button type="button" class="ept-video-play-btn" aria-label="Reproducir video">
                                <i class="fa-solid fa-play"></i>
                            </button>
                        </div>
                        <h4 class="ept-video-card__title">${escapeHtml(title)}</h4>
                    </article>
                `;
            }).join('');

            const activateVideo = (stage) => {
                const ytId = stage.dataset.ytId;
                if (!ytId || stage.dataset.loaded === '1') return;
                stage.dataset.loaded = '1';
                stage.innerHTML = `
                    <iframe
                        src="https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1&playsinline=1"
                        credentialless="true"
                        title="Video de Epistecnología"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowfullscreen>
                    </iframe>
                `;
            };

            gridEl.addEventListener('click', (e) => {
                const stage = e.target.closest('.ept-video-stage[data-yt-id]');
                if (stage) activateVideo(stage);
            });

            gridEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    const stage = e.target.closest('.ept-video-stage[data-yt-id]');
                    if (stage) {
                        e.preventDefault();
                        activateVideo(stage);
                    }
                }
            });
        } catch (err) {
            console.warn('[Home] Error cargando ondemand_videos:', err);
        }
    }

    // =========================================================================
    // 6. BUSCADOR EDITORIAL SOBRE knowledge_base (Enlace directo en nueva pestaña)
    // =========================================================================
    function initSearchSystem() {
        const searchInput = document.getElementById('main-search-input');
        const clearBtn = document.getElementById('main-search-clear');
        const resultsContainer = document.getElementById('search-results-area');
        if (!searchInput || !resultsContainer) return;

        let debounceTimer;

        const clearSearch = () => {
            searchInput.value = '';
            clearBtn?.classList.remove('is-visible');
            resultsContainer.style.display = 'none';
            resultsContainer.innerHTML = '';
        };

        clearBtn?.addEventListener('click', clearSearch);

        searchInput.addEventListener('input', (e) => {
            clearTimeout(debounceTimer);
            const query = e.target.value.trim();
            clearBtn?.classList.toggle('is-visible', query.length > 0);

            if (!query) {
                resultsContainer.style.display = 'none';
                resultsContainer.innerHTML = '';
                return;
            }
            debounceTimer = setTimeout(() => executeSearch(query), 350);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(debounceTimer);
                const query = searchInput.value.trim();
                if (query) executeSearch(query);
            } else if (e.key === 'Escape') {
                clearSearch();
            }
        });

        async function executeSearch(query) {
            if (!window.supabaseClient) return;

            resultsContainer.style.display = 'block';
            resultsContainer.innerHTML = `
                <div style="text-align: center; padding: 1.5rem; color: var(--ept-text-muted); font-size: 0.88rem;">
                    <i class="fa-solid fa-spinner fa-spin"></i> Explorando el archivo...
                </div>
            `;

            try {
                const { data: results, error } = await window.supabaseClient
                    .from('knowledge_base')
                    .select('*')
                    .or(`title.ilike.%${query}%,description.ilike.%${query}%,author_name.ilike.%${query}%`)
                    .order('published_at', { ascending: false })
                    .limit(12);

                if (error) throw error;

                if (!results || results.length === 0) {
                    resultsContainer.innerHTML = `
                        <div style="text-align: center; padding: 1.5rem; color: var(--ept-text-muted); font-size: 0.9rem;">
                            No encontramos publicaciones relacionadas con "<strong>${escapeHtml(query)}</strong>".
                        </div>
                    `;
                    return;
                }

                const typeLabels = {
                    'publicación': 'Artículo',
                    'article': 'Artículo',
                    'podcast': 'Podcast',
                    'video': 'Video',
                    'paper': 'Paper'
                };

                const cardsHtml = results.map((item) => {
                    const label = typeLabels[item.source_type] || item.source_type || 'Archivo';
                    const img = item.image_url || DEFAULT_COVER;
                    const url = item.url || 'https://publicaciones.epistecnologia.com/';
                    return `
                        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="ept-search-card">
                            <img src="${escapeHtml(img)}" alt="${escapeHtml(item.title)}" class="ept-search-card__img" loading="lazy">
                            <div class="ept-search-card__info">
                                <span class="ept-search-card__type">${escapeHtml(label)} · ${escapeHtml(formatEditorialDate(item.published_at))}</span>
                                <h4>${escapeHtml(item.title)}</h4>
                                <p>${escapeHtml(truncateText(item.description || 'Abrir publicación completa.', 110))}</p>
                            </div>
                        </a>
                    `;
                }).join('');

                resultsContainer.innerHTML = `
                    <div class="ept-search-results__head">
                        <span><strong>${results.length}</strong> resultados para "${escapeHtml(query)}"</span>
                        <button type="button" class="ept-btn ept-btn--ghost ept-btn--sm" id="btn-clear-results">Cerrar resultados</button>
                    </div>
                    <div class="ept-search-results__grid">${cardsHtml}</div>
                `;

                document.getElementById('btn-clear-results')?.addEventListener('click', clearSearch);
            } catch (err) {
                console.error('[Search]', err);
                resultsContainer.innerHTML = `
                    <div style="text-align: center; padding: 1.25rem; color: var(--ept-danger); font-size: 0.88rem;">
                        Error al consultar el archivo. Intenta de nuevo.
                    </div>
                `;
            }
        }

        window.fillSearch = (term) => {
            searchInput.value = term;
            searchInput.focus();
            searchInput.dispatchEvent(new Event('input'));
        };
    }

    // =========================================================================
    // 8. CARGA PRINCIPAL DE CONTENIDO EDITORIAL
    // =========================================================================
    async function loadEditorialContent() {
        if (!window.supabaseClient) return;

        try {
            const [profilesRes, kbRes] = await Promise.all([
                window.supabaseClient
                    .from('profiles')
                    .select('display_name, username, avatar_url, orcid, substack_author_name'),
                window.supabaseClient
                    .from('knowledge_base')
                    .select('*')
                    .eq('source_type', 'publicación')
                    .order('published_at', { ascending: false })
                    .limit(18)
            ]);

            if (profilesRes.error) throw profilesRes.error;
            if (kbRes.error) throw kbRes.error;

            renderEditorialFrontPage(kbRes.data || [], profilesRes.data || []);
        } catch (err) {
            console.error('[Home] Error cargando portada editorial:', err);
            const leadEl = document.getElementById('frontpage-lead');
            if (leadEl) {
                leadEl.innerHTML = `<p style="color: var(--ept-danger);">No se pudo cargar el archivo editorial. Recarga la página.</p>`;
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initWelcomeStage();
        initSearchSystem();
        initPodcastShowcaseBridge();

        document.getElementById('btn-authors-cta')?.addEventListener('click', openLoginOrDashboard);
    });

    document.addEventListener('mainReady', () => {
        loadEditorialContent();
        loadNextEvent();
        loadOnDemandVideos();
    });

    // =========================================================================
    // 9. HERRAMIENTA DE SINCRONIZACIÓN MANUAL (Admin en consola)
    // =========================================================================
    window.syncContent = async function () {
        console.log('🚀 Iniciando sincronización masiva...');
        const articlesUrl = 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Feptnews.substack.com%2Ffeed&api_key=rmd6o3ot92w3dujs1zgxaj8b0dfbg6tqizykdrua&count=50';
        const podcastUrl = 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fapi.substack.com%2Ffeed%2Fpodcast%2F2867518%2Fs%2F186951.rss&api_key=rmd6o3ot92w3dujs1zgxaj8b0dfbg6tqizykdrua&count=50';

        let added = 0;

        const process = async (url, type) => {
            try {
                const res = await fetch(url);
                const data = await res.json();
                if (data.status !== 'ok') return;

                for (const item of data.items) {
                    const cleanText = stripHtml(item.description || item.content || '').slice(0, 600);
                    let img = item.thumbnail;
                    if (!img && item.enclosure?.link) img = item.enclosure.link;

                    const payload = {
                        title: item.title,
                        description: cleanText,
                        url: item.link,
                        image_url: img,
                        published_at: item.pubDate,
                        author_name: item.author || 'Epistecnología',
                        source_type: type
                    };

                    const { error } = await window.supabaseClient
                        .from('knowledge_base')
                        .upsert(payload, { onConflict: 'url' });

                    if (!error) added++;
                }
            } catch (e) {
                console.error('Error sync:', e);
            }
        };

        await Promise.all([process(articlesUrl, 'article'), process(podcastUrl, 'podcast')]);
        alert(`✅ Sincronización finalizada. ${added} elementos procesados/actualizados.`);
        location.reload();
    };
})();
