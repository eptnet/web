// =============================================================================
// MÓDULO PERSISTENTE DE RADIO EPT / PODCASTS (/js/ept-radio-player.js)
// - Autónomo y reutilizable en todas las secciones públicas de Epistecnología
// - Lee episodios reproducibles desde Supabase knowledge_base (audio_url)
//   con fallback en vivo a los feeds oficiales DiCiencia y EPT Talk
// - Filtra estrictamente URLs de audio reproducibles (cero .rss / null / vacíos)
// - Persiste episodio, posición, volumen y estado entre páginas vía sessionStorage
// - Navegación inteligente en escritorio (> 900px): abre enlaces internos en _blank
//   cuando el audio está sonando para no interrumpir la escucha
// =============================================================================

(function (global) {
    'use strict';

    const STATE_KEY = 'ept_radio_state_v1';
    const PLAYLIST_CACHE_KEY = 'ept_radio_playlist_v2';
    const PLAYLIST_TTL_MS = 15 * 60 * 1000;
    const DEFAULT_COVER = 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg';
    const FALLBACK_LOGO = 'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png';
    const RSS2JSON_KEY = 'rmd6o3ot92w3dujs1zgxaj8b0dfbg6tqizykdrua';

    const PODCAST_FEEDS = [
        {
            channel: 'DiCiencia',
            rss: 'https://api.substack.com/feed/podcast/2867518/s/186951.rss'
        },
        {
            channel: 'EPT Talk',
            rss: 'https://api.substack.com/feed/podcast/2867518/s/143649.rss'
        }
    ];

    const BLOCKED_EXT_RE = /\.(rss|xml|html?|php|aspx?|jpe?g|png|gif|webp|svg|pdf|txt)$/i;
    const AUDIO_EXT_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|$)/i;

    function isPlayableAudioUrl(rawUrl, mimeType) {
        if (!rawUrl || typeof rawUrl !== 'string') return false;
        const url = rawUrl.trim();
        if (!/^https?:\/\//i.test(url)) return false;

        let parsed;
        try {
            parsed = new URL(url);
        } catch (_err) {
            return false;
        }

        const pathLower = (parsed.pathname || '').toLowerCase();
        if (BLOCKED_EXT_RE.test(pathLower)) return false;
        if (pathLower === '/feed' || pathLower === '/feed/') return false;

        const mime = (mimeType || '').toLowerCase();
        if (mime.startsWith('audio/')) return true;
        if (AUDIO_EXT_RE.test(pathLower)) return true;

        // Endpoints válidos de descarga/streaming de audio de Substack (ej. /feed/podcast/<id>/...mp3 o CDN)
        if (/substackcdn\.com|substack-post-media|api\.substack\.com\/(api\/v1\/audio|feed\/podcast\/)/i.test(url)) {
            return !BLOCKED_EXT_RE.test(pathLower);
        }

        return false;
    }

    function detectChannelFromRow(row) {
        const text = `${row.title || ''} ${row.url || ''} ${row.description || ''}`.toLowerCase();
        if (text.includes('ept talk')) return 'EPT Talk';
        if (text.includes('diciencia')) return 'DiCiencia';
        return 'Radio EPT';
    }

    function cleanEpisodeTitle(title) {
        return stripHtml(title || 'Episodio sin título')
            .replace(/^(DiCiencia|EPT Talk)\s*\|\s*/i, '')
            .trim();
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatTime(secs) {
        if (!isFinite(secs) || secs < 0) return '0:00';
        const m = Math.floor(secs / 60);
        const s = Math.floor(secs % 60);
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    function formatShortDate(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function stripHtml(str) {
        return String(str || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    const EPTRadio = {
        audio: null,
        episodes: [],
        currentIndex: -1,
        isOpen: false,
        isMinimized: false,
        isPlaylistOpen: false,
        isReady: false,
        failedUrls: new Set(),
        lastPersistTs: 0,
        els: {},

        async init() {
            if (this.audio) return;
            this.audio = new Audio();
            this.audio.preload = 'metadata';

            this.mountUI();
            this.bindAudioEvents();
            this.bindTriggerButtons();
            this.bindSmartDesktopNavigation();

            const savedState = this.readState();
            if (savedState && typeof savedState.volume === 'number') {
                this.audio.volume = Math.min(1, Math.max(0, savedState.volume));
                if (this.els.volumeSlider) {
                    this.els.volumeSlider.value = String(Math.round(this.audio.volume * 100));
                }
            }

            await this.loadEpisodes();
            this.renderPlaylist();
            this.restoreSessionState(savedState);

            this.isReady = true;
            document.dispatchEvent(new CustomEvent('ept-radio:ready', {
                detail: { episodes: this.episodes }
            }));
            this.emitState();

            // Si Supabase aún no estaba listo en DOMContentLoaded y no había episodios, reintentar en mainReady
            if (this.episodes.length === 0) {
                document.addEventListener('mainReady', async () => {
                    if (this.episodes.length > 0) return;
                    await this.loadEpisodes(true);
                    this.renderPlaylist();
                    document.dispatchEvent(new CustomEvent('ept-radio:ready', {
                        detail: { episodes: this.episodes }
                    }));
                    this.emitState();
                }, { once: true });
            }
        },

        mountUI() {
            if (document.getElementById('ept-radio-dock')) {
                this.cacheElements();
                return;
            }

            const wrapper = document.createElement('div');
            wrapper.id = 'ept-radio-root';
            wrapper.innerHTML = `
                <button type="button" id="ept-radio-fab" class="ept-radio-fab" data-radio-toggle="true" aria-label="Abrir Radio EPT">
                    <span class="ept-radio-eq" aria-hidden="true"><span></span><span></span><span></span></span>
                    <i class="fa-solid fa-radio"></i>
                    <span>Radio EPT</span>
                </button>

                <aside id="ept-radio-dock" class="ept-radio-dock" aria-label="Reproductor persistente de Radio EPT">
                    <div id="ept-radio-resume-banner" class="ept-radio-resume-banner">
                        <span><i class="fa-solid fa-volume-high"></i> Tu episodio quedó listo donde lo dejaste.</span>
                        <button type="button" id="ept-radio-resume-btn" class="ept-btn ept-btn--primary ept-btn--sm">Reanudar</button>
                    </div>

                    <div id="ept-radio-playlist" class="ept-radio-playlist">
                        <div class="ept-radio-playlist__head">
                            <span><i class="fa-solid fa-podcast"></i> Radio EPT · DiCiencia &amp; EPT Talk</span>
                            <button type="button" id="ept-radio-close-playlist" class="ept-radio-ctrl-btn" title="Cerrar lista" aria-label="Cerrar lista">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                        <ul id="ept-radio-playlist-list" class="ept-radio-playlist__list">
                            <li style="padding: 0.75rem; font-size: 0.82rem; color: var(--ept-text-muted);">Cargando episodios reproducibles...</li>
                        </ul>
                    </div>

                    <div class="ept-radio-bar">
                        <div class="ept-radio-track">
                            <img id="ept-radio-cover" src="${FALLBACK_LOGO}" alt="Carátula del episodio">
                            <div class="ept-radio-track__copy">
                                <p id="ept-radio-title" class="ept-radio-track__title">Radio EPT</p>
                                <p id="ept-radio-sub" class="ept-radio-track__sub">DiCiencia &amp; EPT Talk</p>
                            </div>
                        </div>

                        <div class="ept-radio-controls">
                            <button type="button" id="ept-radio-prev" class="ept-radio-ctrl-btn ept-radio-hide-mini" title="Episodio anterior" aria-label="Episodio anterior">
                                <i class="fa-solid fa-backward-step"></i>
                            </button>
                            <button type="button" id="ept-radio-play" class="ept-radio-ctrl-btn ept-radio-ctrl-btn--play" title="Reproducir o pausar" aria-label="Reproducir o pausar">
                                <i class="fa-solid fa-play"></i>
                            </button>
                            <button type="button" id="ept-radio-next" class="ept-radio-ctrl-btn ept-radio-hide-mini" title="Siguiente episodio" aria-label="Siguiente episodio">
                                <i class="fa-solid fa-forward-step"></i>
                            </button>
                        </div>

                        <div class="ept-radio-timeline">
                            <span id="ept-radio-cur">0:00</span>
                            <input type="range" id="ept-radio-seek" min="0" max="100" value="0" aria-label="Progreso del audio">
                            <span id="ept-radio-dur">0:00</span>
                        </div>

                        <div class="ept-radio-right">
                            <div class="ept-radio-volume">
                                <i class="fa-solid fa-volume-high"></i>
                                <input type="range" id="ept-radio-volume" min="0" max="100" value="100" aria-label="Volumen">
                            </div>
                            <button type="button" id="ept-radio-list-btn" class="ept-radio-ctrl-btn ept-radio-hide-mini" title="Ver lista de episodios" aria-label="Ver lista de episodios">
                                <i class="fa-solid fa-list-ul"></i>
                            </button>
                            <button type="button" id="ept-radio-min-btn" class="ept-radio-ctrl-btn" title="Minimizar / Expandir" aria-label="Minimizar o expandir">
                                <i class="fa-solid fa-chevron-down"></i>
                            </button>
                            <button type="button" id="ept-radio-close-btn" class="ept-radio-ctrl-btn" title="Cerrar reproductor" aria-label="Cerrar reproductor">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        </div>
                    </div>
                </aside>
            `;
            document.body.appendChild(wrapper);
            this.cacheElements();
            this.bindDockControls();
        },

        cacheElements() {
            this.els = {
                fab: document.getElementById('ept-radio-fab'),
                dock: document.getElementById('ept-radio-dock'),
                resumeBanner: document.getElementById('ept-radio-resume-banner'),
                resumeBtn: document.getElementById('ept-radio-resume-btn'),
                playlist: document.getElementById('ept-radio-playlist'),
                playlistList: document.getElementById('ept-radio-playlist-list'),
                closePlaylist: document.getElementById('ept-radio-close-playlist'),
                cover: document.getElementById('ept-radio-cover'),
                title: document.getElementById('ept-radio-title'),
                sub: document.getElementById('ept-radio-sub'),
                prevBtn: document.getElementById('ept-radio-prev'),
                playBtn: document.getElementById('ept-radio-play'),
                nextBtn: document.getElementById('ept-radio-next'),
                curTime: document.getElementById('ept-radio-cur'),
                durTime: document.getElementById('ept-radio-dur'),
                seekSlider: document.getElementById('ept-radio-seek'),
                volumeSlider: document.getElementById('ept-radio-volume'),
                listBtn: document.getElementById('ept-radio-list-btn'),
                minBtn: document.getElementById('ept-radio-min-btn'),
                closeBtn: document.getElementById('ept-radio-close-btn')
            };
        },

        bindDockControls() {
            this.els.playBtn?.addEventListener('click', () => this.togglePlay());
            this.els.prevBtn?.addEventListener('click', () => this.playPrevious());
            this.els.nextBtn?.addEventListener('click', () => this.playNext());
            this.els.listBtn?.addEventListener('click', () => this.togglePlaylist());
            this.els.closePlaylist?.addEventListener('click', () => this.setPlaylistOpen(false));
            this.els.minBtn?.addEventListener('click', () => this.toggleMinimized());
            this.els.closeBtn?.addEventListener('click', () => this.close());

            this.els.resumeBtn?.addEventListener('click', () => {
                this.els.resumeBanner?.classList.remove('is-visible');
                this.audio.play().catch(() => {});
            });

            this.els.seekSlider?.addEventListener('input', (e) => {
                if (this.audio.duration && isFinite(this.audio.duration)) {
                    this.audio.currentTime = (Number(e.target.value) / 100) * this.audio.duration;
                    this.saveState();
                }
            });

            this.els.volumeSlider?.addEventListener('input', (e) => {
                this.audio.volume = Math.min(1, Math.max(0, Number(e.target.value) / 100));
                this.saveState();
            });

            this.els.playlistList?.addEventListener('click', (e) => {
                const item = e.target.closest('.ept-radio-playlist__item[data-index]');
                if (!item) return;
                const idx = parseInt(item.dataset.index, 10);
                if (!isNaN(idx)) this.playByIndex(idx);
            });
        },

        bindTriggerButtons() {
            document.addEventListener('click', (e) => {
                const trigger = e.target.closest('[data-radio-toggle="true"]');
                if (!trigger) return;
                e.preventDefault();

                if (!this.isOpen) {
                    this.open();
                    if (this.currentIndex === -1 && this.episodes.length > 0) {
                        this.playByIndex(0);
                    } else if (this.episodes.length === 0) {
                        this.setPlaylistOpen(true);
                    }
                } else if (this.isMinimized) {
                    this.setMinimized(false);
                } else {
                    this.togglePlaylist();
                }
            });
        },

        // Navegación inteligente SOLO en escritorio (> 900px) cuando el audio está sonando
        bindSmartDesktopNavigation() {
            document.addEventListener('click', (e) => {
                if (global.innerWidth <= 900) return;
                if (!this.audio || this.audio.paused || !this.audio.src) return;

                const link = e.target.closest('.ept-global-header a[href], .desktop-nav a[href]');
                if (!link) return;

                const rawHref = (link.getAttribute('href') || '').trim();
                if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('javascript:')) return;
                if (link.target === '_blank' || link.id === 'logout-btn-header' || link.classList.contains('login-provider-btn')) return;

                try {
                    const url = new URL(link.href, global.location.origin);
                    if (url.origin !== global.location.origin) return;
                    if (url.pathname === global.location.pathname && url.search === global.location.search) return;

                    e.preventDefault();
                    global.open(url.href, '_blank', 'noopener');
                } catch (_err) {}
            });
        },

        bindAudioEvents() {
            this.audio.addEventListener('play', () => {
                this.els.resumeBanner?.classList.remove('is-visible');
                this.syncPlayingUI();
                this.saveState();
            });

            this.audio.addEventListener('pause', () => {
                this.syncPlayingUI();
                this.saveState();
            });

            this.audio.addEventListener('loadedmetadata', () => {
                this.updateTimelineUI();
            });

            this.audio.addEventListener('timeupdate', () => {
                this.updateTimelineUI();
                const now = Date.now();
                if (now - this.lastPersistTs > 2000) {
                    this.saveState();
                    this.lastPersistTs = now;
                }
            });

            this.audio.addEventListener('ended', () => {
                this.playNext();
            });

            this.audio.addEventListener('error', () => {
                const current = this.episodes[this.currentIndex];
                if (current && current.audioUrl) {
                    console.warn('[EPTRadio] Audio no reproducible, omitiendo:', current.audioUrl);
                    this.failedUrls.add(current.audioUrl);
                }
                const nextValid = this.episodes.findIndex((ep, i) => i > this.currentIndex && !this.failedUrls.has(ep.audioUrl));
                if (nextValid !== -1) {
                    this.playByIndex(nextValid);
                } else {
                    this.syncPlayingUI();
                }
            });

            const persistNow = () => this.saveState();
            global.addEventListener('pagehide', persistNow);
            global.addEventListener('beforeunload', persistNow);
        },

        async loadFromKnowledgeBase() {
            const sb = global.supabaseClient;
            if (!sb) return [];
            try {
                const { data, error } = await sb
                    .from('knowledge_base')
                    .select('id, title, description, author_name, published_at, url, image_url, audio_url, source_type')
                    .not('audio_url', 'is', null)
                    .order('published_at', { ascending: false })
                    .limit(40);

                if (error || !Array.isArray(data)) return [];

                return data
                    .filter((row) => isPlayableAudioUrl(row.audio_url))
                    .map((row) => ({
                        id: row.id || row.audio_url,
                        channel: detectChannelFromRow(row),
                        title: cleanEpisodeTitle(row.title),
                        description: stripHtml(row.description || '').slice(0, 160),
                        author: row.author_name || 'Epistecnología',
                        pubDate: row.published_at || '',
                        link: row.url || 'https://publicaciones.epistecnologia.com/s/diciencias',
                        thumbnail: row.image_url || DEFAULT_COVER,
                        audioUrl: row.audio_url.trim(),
                        audioType: 'audio/mpeg'
                    }));
            } catch (err) {
                console.warn('[EPTRadio] No se pudo consultar knowledge_base:', err);
                return [];
            }
        },

        async loadFromRssFeeds() {
            const fetchFeed = async ({ channel, rss }) => {
                const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rss)}&api_key=${RSS2JSON_KEY}`;
                try {
                    const res = await fetch(apiUrl);
                    if (!res.ok) return [];
                    const data = await res.json();
                    if (data.status !== 'ok' || !Array.isArray(data.items)) return [];

                    return data.items
                        .map((item) => {
                            const rawAudio = item?.enclosure?.link || item?.enclosure?.url || '';
                            const rawType = item?.enclosure?.type || '';
                            if (!isPlayableAudioUrl(rawAudio, rawType)) return null;

                            return {
                                id: item.guid || rawAudio,
                                channel,
                                title: cleanEpisodeTitle(item.title),
                                description: stripHtml(item.description || '').slice(0, 160),
                                author: item.author || 'Epistecnología',
                                pubDate: item.pubDate || '',
                                link: item.link || 'https://publicaciones.epistecnologia.com/s/diciencias',
                                thumbnail: item.thumbnail || DEFAULT_COVER,
                                audioUrl: rawAudio.trim(),
                                audioType: rawType
                            };
                        })
                        .filter(Boolean);
                } catch (err) {
                    console.warn(`[EPTRadio] Error cargando feed ${channel}:`, err);
                    return [];
                }
            };

            const results = await Promise.all(PODCAST_FEEDS.map(fetchFeed));
            return results.flat();
        },

        async loadEpisodes(forceRefresh) {
            if (!forceRefresh) {
                try {
                    const cachedRaw = sessionStorage.getItem(PLAYLIST_CACHE_KEY);
                    if (cachedRaw) {
                        const cached = JSON.parse(cachedRaw);
                        if (cached && Array.isArray(cached.episodes) && cached.episodes.length > 0 && (Date.now() - cached.ts) < PLAYLIST_TTL_MS) {
                            const valid = cached.episodes.filter((ep) => isPlayableAudioUrl(ep.audioUrl, ep.audioType));
                            if (valid.length > 0) {
                                this.episodes = valid;
                                return;
                            }
                        }
                    }
                } catch (_e) {}
            }

            // 1. Fuente primaria: Supabase knowledge_base (cuando sync-substack ya sincronizó MP3 reales)
            let merged = await this.loadFromKnowledgeBase();

            // 2. Fallback/complemento en vivo: feeds RSS oficiales DiCiencia + EPT Talk (verificados en comunidad.js)
            if (merged.length === 0) {
                merged = await this.loadFromRssFeeds();
            }

            const seen = new Set();
            const unique = merged.filter((ep) => {
                if (!ep.audioUrl || seen.has(ep.audioUrl)) return false;
                seen.add(ep.audioUrl);
                return true;
            });

            unique.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());
            this.episodes = unique;

            if (this.episodes.length > 0) {
                try {
                    sessionStorage.setItem(PLAYLIST_CACHE_KEY, JSON.stringify({
                        ts: Date.now(),
                        episodes: this.episodes
                    }));
                } catch (_e) {}
            }
        },

        renderPlaylist() {
            if (!this.els.playlistList) return;
            if (!this.episodes.length) {
                this.els.playlistList.innerHTML = `
                    <li style="padding: 1rem; font-size: 0.82rem; color: var(--ept-text-muted); text-align: center; line-height: 1.5;">
                        Los episodios de audio se están sincronizando. Mientras tanto, puedes escucharlos en
                        <a href="https://publicaciones.epistecnologia.com/s/diciencias" target="_blank" rel="noopener noreferrer" style="color: var(--ept-accent); font-weight: 600;">DiCiencia en Substack</a>.
                    </li>`;
                return;
            }

            this.els.playlistList.innerHTML = this.episodes.map((ep, idx) => `
                <li class="ept-radio-playlist__item ${idx === this.currentIndex ? 'is-active' : ''}" data-index="${idx}">
                    <img src="${escapeHtml(ep.thumbnail)}" alt="${escapeHtml(ep.title)}" loading="lazy">
                    <div class="ept-radio-playlist__meta">
                        <p class="ept-radio-playlist__title">${escapeHtml(ep.title)}</p>
                        <div class="ept-radio-playlist__sub">
                            <span class="ept-radio-channel-tag">${escapeHtml(ep.channel)}</span>
                            <span>${escapeHtml(formatShortDate(ep.pubDate))}</span>
                        </div>
                    </div>
                </li>
            `).join('');
        },

        restoreSessionState(saved) {
            if (!saved || !saved.audioUrl || !this.episodes.length) return;
            const idx = this.episodes.findIndex((ep) => ep.audioUrl === saved.audioUrl);
            if (idx === -1) return;

            const ep = this.episodes[idx];
            this.currentIndex = idx;
            this.audio.src = ep.audioUrl;
            this.updateTrackMeta(ep);

            if (saved.isOpen) this.open(true);
            if (saved.isMinimized) this.setMinimized(true, true);

            const seekToSaved = () => {
                if (typeof saved.currentTime === 'number' && saved.currentTime > 0 && isFinite(this.audio.duration)) {
                    this.audio.currentTime = Math.min(saved.currentTime, Math.max(0, this.audio.duration - 1));
                }
                this.updateTimelineUI();
            };

            if (this.audio.readyState >= 1) {
                seekToSaved();
            } else {
                this.audio.addEventListener('loadedmetadata', seekToSaved, { once: true });
            }

            if (saved.isPlaying) {
                const playPromise = this.audio.play();
                if (playPromise && typeof playPromise.catch === 'function') {
                    playPromise.catch(() => {
                        this.els.resumeBanner?.classList.add('is-visible');
                        this.syncPlayingUI();
                    });
                }
            } else {
                this.syncPlayingUI();
            }
        },

        playByIndex(index) {
            if (!this.episodes.length) return;
            const safeIdx = ((index % this.episodes.length) + this.episodes.length) % this.episodes.length;
            const ep = this.episodes[safeIdx];
            if (!ep || !isPlayableAudioUrl(ep.audioUrl, ep.audioType)) return;

            this.currentIndex = safeIdx;
            if (this.audio.src !== ep.audioUrl) {
                this.audio.src = ep.audioUrl;
            }

            this.updateTrackMeta(ep);
            this.open();
            this.setMinimized(false);

            const playPromise = this.audio.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch((err) => {
                    console.warn('[EPTRadio] No se pudo iniciar reproducción automática:', err);
                    this.els.resumeBanner?.classList.add('is-visible');
                });
            }

            this.syncPlayingUI();
            this.saveState();
        },

        playByUrl(audioUrl) {
            const idx = this.episodes.findIndex((ep) => ep.audioUrl === audioUrl);
            if (idx !== -1) this.playByIndex(idx);
        },

        togglePlay() {
            if (!this.episodes.length) return;
            if (this.currentIndex === -1) {
                this.playByIndex(0);
                return;
            }
            if (this.audio.paused) {
                this.audio.play().catch(() => {});
            } else {
                this.audio.pause();
            }
        },

        playNext() {
            if (!this.episodes.length) return;
            this.playByIndex(this.currentIndex + 1);
        },

        playPrevious() {
            if (!this.episodes.length) return;
            this.playByIndex(this.currentIndex - 1);
        },

        open(silent) {
            this.isOpen = true;
            this.els.dock?.classList.add('is-open');
            this.els.fab?.classList.add('is-hidden');
            if (!silent) this.saveState();
        },

        close() {
            this.audio.pause();
            this.isOpen = false;
            this.isPlaylistOpen = false;
            this.isMinimized = false;
            this.els.dock?.classList.remove('is-open', 'is-minimized');
            this.els.playlist?.classList.remove('is-open');
            this.els.resumeBanner?.classList.remove('is-visible');
            this.els.fab?.classList.remove('is-hidden');
            this.syncPlayingUI();
            this.saveState();
        },

        setMinimized(val, silent) {
            this.isMinimized = Boolean(val);
            this.els.dock?.classList.toggle('is-minimized', this.isMinimized);
            if (this.isMinimized) this.setPlaylistOpen(false);
            if (this.els.minBtn) {
                this.els.minBtn.innerHTML = this.isMinimized
                    ? '<i class="fa-solid fa-chevron-up"></i>'
                    : '<i class="fa-solid fa-chevron-down"></i>';
            }
            if (!silent) this.saveState();
        },

        toggleMinimized() {
            this.setMinimized(!this.isMinimized);
        },

        setPlaylistOpen(val) {
            this.isPlaylistOpen = Boolean(val);
            this.els.playlist?.classList.toggle('is-open', this.isPlaylistOpen);
        },

        togglePlaylist() {
            if (this.isMinimized) this.setMinimized(false);
            this.setPlaylistOpen(!this.isPlaylistOpen);
        },

        updateTrackMeta(ep) {
            if (this.els.cover) this.els.cover.src = ep.thumbnail || DEFAULT_COVER;
            if (this.els.title) this.els.title.textContent = ep.title;
            if (this.els.sub) this.els.sub.textContent = `${ep.channel} · ${ep.author}`;
        },

        updateTimelineUI() {
            const cur = this.audio.currentTime || 0;
            const dur = this.audio.duration || 0;
            if (this.els.curTime) this.els.curTime.textContent = formatTime(cur);
            if (this.els.durTime) this.els.durTime.textContent = formatTime(dur);
            if (this.els.seekSlider) {
                this.els.seekSlider.value = dur > 0 ? String(Math.round((cur / dur) * 100)) : '0';
            }
        },

        syncPlayingUI() {
            const isPlaying = Boolean(this.audio && !this.audio.paused && this.audio.src);

            if (this.els.playBtn) {
                this.els.playBtn.innerHTML = isPlaying
                    ? '<i class="fa-solid fa-pause"></i>'
                    : '<i class="fa-solid fa-play"></i>';
            }

            document.querySelectorAll('[data-radio-toggle="true"]').forEach((el) => {
                el.classList.toggle('is-playing', isPlaying);
            });

            this.els.playlistList?.querySelectorAll('.ept-radio-playlist__item').forEach((item) => {
                const idx = parseInt(item.dataset.index, 10);
                item.classList.toggle('is-active', idx === this.currentIndex);
            });

            this.emitState();
        },

        emitState() {
            const current = this.episodes[this.currentIndex] || null;
            document.dispatchEvent(new CustomEvent('ept-radio:state', {
                detail: {
                    currentIndex: this.currentIndex,
                    currentEpisode: current,
                    isPlaying: Boolean(this.audio && !this.audio.paused && this.audio.src),
                    isOpen: this.isOpen
                }
            }));
        },

        readState() {
            try {
                const raw = sessionStorage.getItem(STATE_KEY);
                return raw ? JSON.parse(raw) : null;
            } catch (_e) {
                return null;
            }
        },

        saveState() {
            try {
                const current = this.episodes[this.currentIndex];
                const payload = {
                    audioUrl: current ? current.audioUrl : null,
                    currentTime: this.audio ? (this.audio.currentTime || 0) : 0,
                    volume: this.audio ? this.audio.volume : 1,
                    isPlaying: Boolean(this.audio && !this.audio.paused && this.audio.src),
                    isOpen: this.isOpen,
                    isMinimized: this.isMinimized,
                    updatedAt: Date.now()
                };
                sessionStorage.setItem(STATE_KEY, JSON.stringify(payload));
            } catch (_e) {}
        },

        getEpisodes() {
            return this.episodes.slice();
        },

        isValidAudioUrl: isPlayableAudioUrl
    };

    global.EPTRadio = EPTRadio;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => EPTRadio.init());
    } else {
        EPTRadio.init();
    }
})(window);
