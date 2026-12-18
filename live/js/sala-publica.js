// =============================================================================
// ÁGORA / SALA PÚBLICA — EPISTECNOLOGÍA (/live/js/sala-publica.js)
// - Resolución híbrida (/l/<slug> | /l/<id> | ?slug= | ?id=) con ID numérico
//   para contrato Realtime intacto con /inv/js/sala-de-control.js
// - Claro/oscuro sincronizado (localStorage.theme) + blindaje XSS + transiciones limpias
// =============================================================================

const PublicRoomApp = {
    supabase: null,
    sessionId: null,
    sessionLookupParam: null,
    enteredViaNumericPath: false,
    sessionData: null,
    countdownTimer: null,
    realtimeChannel: null,
    currentUserProfile: null,
    pollCounts: {},
    chatMessagesById: new Map(),
    commentsListenerBound: false,
    toastTimer: null,

    escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    escapeAttr(val) {
        return this.escapeHtml(val);
    },

    safeUrl(raw, fallback = '#') {
        const str = String(raw || '').trim();
        if (!str) return fallback;
        if (str.startsWith('/')) return str;
        try {
            const parsed = new URL(str);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
        } catch (_e) {}
        return fallback;
    },

    normalizeOrcid(raw) {
        if (!raw || raw === '0000') return '';
        const clean = String(raw).replace(/^https?:\/\/orcid\.org\//i, '').trim();
        return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(clean) ? clean : '';
    },

    isLiveStatus(status) {
        return status === 'EN VIVO' || status === 'EN_VIVO';
    },

    showToast(msg) {
        const el = document.getElementById('global-toast');
        if (!el) return;
        el.textContent = msg;
        el.className = 'toast-visible';
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            el.className = 'toast-hidden';
        }, 2800);
    },

    initTheme() {
        const saved = localStorage.getItem('theme');
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const isDark = saved ? saved === 'dark' : prefersDark;
        this.applyTheme(isDark, false);

        const toggleBtn = document.getElementById('btn-theme-toggle');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
                const nextDark = !document.body.classList.contains('dark-theme');
                this.applyTheme(nextDark, true);
            });
        }
    },

    applyTheme(isDark, persist) {
        document.documentElement.classList.toggle('dark-theme', isDark);
        document.body.classList.toggle('dark-theme', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        if (persist) {
            localStorage.setItem('theme', isDark ? 'dark' : 'light');
        }
        const toggleBtn = document.getElementById('btn-theme-toggle');
        if (toggleBtn) {
            toggleBtn.innerHTML = isDark
                ? '<i class="fa-solid fa-sun" aria-hidden="true"></i>'
                : '<i class="fa-solid fa-moon" aria-hidden="true"></i>';
            toggleBtn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
        }
        const picker = document.querySelector('emoji-picker');
        if (picker) {
            picker.classList.toggle('dark', isDark);
            picker.classList.toggle('light', !isDark);
        }
    },

    async init() {
        this.initTheme();

        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const pathParts = window.location.pathname.split('/').filter(Boolean);
        const lIndex = pathParts.indexOf('l');
        const rawPathParam = (lIndex !== -1 && pathParts[lIndex + 1])
            ? decodeURIComponent(pathParts[lIndex + 1]).trim()
            : '';
        const urlParams = new URLSearchParams(window.location.search);
        const queryParam = (urlParams.get('id') || urlParams.get('slug') || '').trim();

        this.sessionLookupParam = rawPathParam || queryParam;
        this.enteredViaNumericPath = Boolean(rawPathParam && /^\d+$/.test(rawPathParam));

        if (!this.sessionLookupParam) {
            document.getElementById('session-title').textContent = 'Sala no encontrada.';
            document.getElementById('session-desc').textContent = 'El enlace no contiene un identificador válido. Regresa a EPT Live para explorar las sesiones disponibles.';
            return;
        }

        await this.checkAuth();
        this.setupEventListeners();
        await this.loadSessionData();
    },

    async checkAuth() {
        const { data: { session } } = await this.supabase.auth.getSession();
        if (session) {
            const { data: profile } = await this.supabase
                .from('profiles')
                .select('id, display_name, avatar_url')
                .eq('id', session.user.id)
                .single();
            this.currentUserProfile = profile || { id: session.user.id, display_name: 'Usuario', avatar_url: '' };
        }
    },

    setupEventListeners() {
        document.querySelectorAll('.chat-tab').forEach((tab) => {
            tab.addEventListener('click', (e) => {
                const targetTab = e.target.closest('.chat-tab');
                if (!targetTab) return;
                document.querySelectorAll('.chat-tab').forEach((t) => t.classList.remove('active'));
                document.querySelectorAll('.chat-panel').forEach((p) => p.classList.remove('active'));
                targetTab.classList.add('active');
                const targetPanel = document.getElementById(targetTab.dataset.target);
                if (targetPanel) targetPanel.classList.add('active');
            });
        });

        document.getElementById('btn-share')?.addEventListener('click', () => {
            const canonicalUrl = this.sessionData
                ? `${window.location.origin}/l/${encodeURIComponent(this.sessionData.slug || this.sessionData.id)}`
                : window.location.href;
            navigator.clipboard.writeText(canonicalUrl)
                .then(() => this.showToast('✅ Enlace de la sala copiado al portapapeles'))
                .catch(() => alert('¡Enlace de la sala copiado al portapapeles!'));
        });

        const chatInput = document.getElementById('bsky-chat-input');
        const sendBtn = document.getElementById('btn-send-bsky');
        if (chatInput && sendBtn) {
            sendBtn.addEventListener('click', () => this.sendChatMessage());
            chatInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.sendChatMessage();
                }
            });
        }

        const btnEmoji = document.getElementById('btn-emoji');
        const pickerContainer = document.getElementById('emoji-picker-container');
        const picker = document.querySelector('emoji-picker');

        if (btnEmoji && pickerContainer && picker && chatInput) {
            btnEmoji.addEventListener('click', (e) => {
                e.stopPropagation();
                pickerContainer.classList.toggle('hidden');
            });

            picker.addEventListener('emoji-click', (event) => {
                chatInput.value += event.detail.unicode;
                chatInput.focus();
            });

            document.addEventListener('click', (e) => {
                if (!pickerContainer.contains(e.target) && e.target !== btnEmoji && !btnEmoji.contains(e.target)) {
                    pickerContainer.classList.add('hidden');
                }
            });
        }

        const btnOpenChat = document.getElementById('btn-open-mobile-chat');
        const btnCloseChat = document.getElementById('btn-close-mobile-chat');
        const chatColumn = document.querySelector('.chat-column');

        if (btnOpenChat && btnCloseChat && chatColumn) {
            btnOpenChat.addEventListener('click', () => {
                chatColumn.classList.add('mobile-open');
            });
            btnCloseChat.addEventListener('click', () => {
                chatColumn.classList.remove('mobile-open');
            });
        }

        // Delegación centralizada (sin handlers inline onclick)
        document.body.addEventListener('click', (e) => {
            const avatar = e.target.closest('.avatar-modal-trigger');
            if (avatar) {
                this.openInvestigatorModal(avatar.dataset.userId);
                return;
            }

            const reportBtn = e.target.closest('#btn-report-session');
            if (reportBtn) {
                this.handleReportSession(this.sessionId);
                return;
            }

            const modBtn = e.target.closest('.chat-mod-btn[data-action]');
            if (modBtn) {
                const action = modBtn.dataset.action;
                const msgId = modBtn.dataset.msgId;
                if (action === 'delete-msg' && msgId) {
                    this.deleteChatMessage(msgId);
                } else if (action === 'promote-bsky' && msgId) {
                    const stored = this.chatMessagesById.get(String(msgId));
                    if (stored) {
                        this.promoteToBluesky(
                            stored.id,
                            stored.user_name || 'Participante',
                            stored.message || '',
                            stored.video_timestamp || 'En Vivo'
                        );
                    }
                }
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeInvestigatorModal();
            }
        });
    },

    async loadSessionData() {
        try {
            const isNumericLookup = /^\d+$/.test(this.sessionLookupParam);
            let query = this.supabase.from('sessions')
                .select(`*, organizer:profiles(id, display_name, avatar_url, username), event_participants ( profiles (id, display_name, avatar_url, username) )`);

            query = isNumericLookup
                ? query.eq('id', Number(this.sessionLookupParam))
                : query.eq('slug', this.sessionLookupParam);

            const { data, error } = await query.single();

            if (error || !data) throw error;
            this.sessionData = data;
            // SIEMPRE usar el ID numérico resuelto para Realtime, chat, encuestas y reportes
            this.sessionId = data.id;

            if (this.enteredViaNumericPath && data.slug) {
                window.history.replaceState(null, '', `/l/${encodeURIComponent(data.slug)}`);
            }

            this.updateMetaTags();
            this.setupCommentsSection(this.sessionData);

            this.pollCounts = {};
            await this.loadInitialPollData();

            this.renderUI();
            this.handlePlayerAndCountdown();
            this.setupChats();

            if (this.isLiveStatus(this.sessionData.status) || this.sessionData.status === 'PROGRAMADO') {
                this.setupRealtimeChannel();
            }
        } catch (error) {
            console.error('Error al cargar la sala:', error);
            const titleEl = document.getElementById('session-title');
            if (titleEl) titleEl.textContent = 'No se pudo cargar esta sesión.';
        }
    },

    updateMetaTags() {
        if (!this.sessionData) return;

        const sessionTitle = this.sessionData.session_title || 'Sesión en Vivo';
        const fullTitle = `${sessionTitle} | EPT Live`;
        const desc = this.sessionData.description || 'Únete a la conversación en este evento en vivo de Epistecnología.';
        const image = this.sessionData.thumbnail_url || 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg';
        const canonicalUrl = `${window.location.origin}/l/${encodeURIComponent(this.sessionData.slug || this.sessionData.id)}`;

        document.title = fullTitle;

        document.getElementById('meta-og-title')?.setAttribute('content', fullTitle);
        document.getElementById('meta-og-desc')?.setAttribute('content', desc);
        document.getElementById('meta-og-image')?.setAttribute('content', image);
        document.getElementById('meta-og-url')?.setAttribute('content', canonicalUrl);
    },

    renderUI() {
        const s = this.sessionData;
        const brandingElement = document.querySelector('.room-branding');
        if (brandingElement && s.organizer && s.organizer.username) {
            brandingElement.innerHTML = `<img src="https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png" alt="Epistecnología"> <span class="room-branding__text">Ágora con <span class="room-branding__handle">@${this.escapeHtml(s.organizer.username)}</span></span>`;
        }

        let effectiveStatus = s.status;
        const now = Date.now();
        const scheduled = s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0;
        if (effectiveStatus === 'PROGRAMADO' && scheduled && now > scheduled && s.recording_url) {
            effectiveStatus = 'FINALIZADO';
        }

        const sessionTitle = s.session_title || 'Sesión de Epistecnología';
        document.getElementById('session-title').textContent = sessionTitle;
        document.getElementById('session-desc').textContent = s.description || 'Únete a la conversación en esta sesión especial de Epistecnología.';

        // Botón Mostrar más / menos (idempotente, sin listeners duplicados)
        setTimeout(() => {
            const descP = document.getElementById('session-desc');
            const toggleBtn = document.getElementById('btn-toggle-desc');
            if (!descP || !toggleBtn) return;

            if (descP.scrollHeight > descP.clientHeight + 2) {
                toggleBtn.classList.remove('hidden');
                toggleBtn.onclick = () => {
                    const isCollapsed = descP.classList.contains('desc-collapsed');
                    descP.classList.toggle('desc-collapsed', !isCollapsed);
                    toggleBtn.textContent = isCollapsed ? 'Mostrar menos' : 'Mostrar más';
                };
            } else {
                toggleBtn.classList.add('hidden');
            }
        }, 100);

        const rawProject = s.project_title ? String(s.project_title).trim() : '';
        const projectLabel = rawProject
            ? (rawProject.length > 36 ? `${rawProject.slice(0, 35)}…` : rawProject)
            : 'Divulgación General';
        document.getElementById('session-project').innerHTML = `<i class="fa-solid fa-folder-open" aria-hidden="true"></i> ${this.escapeHtml(projectLabel)}`;

        const dateLabel = s.scheduled_at
            ? new Date(s.scheduled_at).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })
            : 'Fecha por confirmar';
        document.getElementById('session-date').innerHTML = `<i class="fa-regular fa-clock" aria-hidden="true"></i> ${this.escapeHtml(dateLabel)}`;

        const badge = document.getElementById('status-badge');
        if (this.isLiveStatus(effectiveStatus)) {
            badge.className = 'badge live';
            badge.innerHTML = '<i class="fa-solid fa-tower-broadcast" aria-hidden="true"></i> EN VIVO';
        } else if (effectiveStatus === 'PROGRAMADO') {
            badge.className = 'badge upcoming';
            badge.innerHTML = '<i class="fa-regular fa-calendar" aria-hidden="true"></i> PROGRAMADO';
        } else {
            badge.className = 'badge vod';
            badge.innerHTML = '<i class="fa-solid fa-play-circle" aria-hidden="true"></i> GRABACIÓN';
        }

        if (s.project_doi) {
            const doiTag = document.getElementById('session-doi');
            const cleanDoi = String(s.project_doi).replace(/^https?:\/\/doi\.org\//i, '').trim();
            doiTag.classList.remove('hidden');
            doiTag.innerHTML = `<i class="fa-solid fa-fingerprint" aria-hidden="true"></i> <a href="https://doi.org/${encodeURIComponent(cleanDoi)}" target="_blank" rel="noopener noreferrer">${this.escapeHtml(cleanDoi)}</a>`;
        }

        if (s.more_info_url) {
            const btnMore = document.getElementById('btn-saber-mas');
            const safeMore = this.safeUrl(s.more_info_url, '');
            if (safeMore && btnMore) {
                btnMore.classList.remove('hidden');
                btnMore.href = safeMore;
            }
        }

        const speakersContainer = document.getElementById('speakers-list');
        if (s.event_participants && s.event_participants.length > 0) {
            speakersContainer.innerHTML = s.event_participants
                .filter((ep) => ep && ep.profiles)
                .map((ep) => {
                    const p = ep.profiles;
                    const avatar = this.safeUrl(
                        p.avatar_url,
                        `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(p.username || p.id || 'speaker')}`
                    );
                    const handleHtml = p.username
                        ? `<a href="/@${encodeURIComponent(p.username)}" target="_blank" rel="noopener noreferrer" class="speaker-handle">@${this.escapeHtml(p.username)}</a>`
                        : '';
                    return `
                        <div class="speaker-item">
                            <img src="${this.escapeAttr(avatar)}" alt="${this.escapeAttr(p.display_name || 'Investigador')}" class="avatar-modal-trigger" data-user-id="${this.escapeAttr(p.id)}">
                            <div class="speaker-info">
                                <strong>${this.escapeHtml(p.display_name || 'Investigador')}</strong>
                                ${handleHtml}
                            </div>
                        </div>
                    `;
                }).join('');
        } else {
            speakersContainer.innerHTML = '<p class="text-muted" style="font-size:0.88rem; margin:0;">Ponentes por confirmar.</p>';
        }

        this.renderShareBar(s);
    },

    removeVodNotice(playerContainer) {
        playerContainer?.querySelector('#vod-notice')?.remove();
    },

    // --- TRANSICIONES EN VIVO SIN DESTRUIR DOM ---
    handlePlayerAndCountdown() {
        const s = this.sessionData;
        const playerContainer = document.getElementById('player-container');
        const overlay = document.getElementById('countdown-overlay');
        const externalCard = document.getElementById('external-access-card');
        const hostname = window.location.hostname || 'localhost';

        const now = Date.now();
        const scheduled = s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0;
        const isPast = Boolean(scheduled && now > scheduled);

        const getEmbedUrl = (url) => {
            if (!url) return '';
            if (url.includes('youtube.com/watch?v=')) return url.replace('watch?v=', 'embed/');
            if (url.includes('youtu.be/')) return url.replace('youtu.be/', 'youtube.com/embed/');
            return url;
        };

        if (overlay) overlay.classList.add('hidden');
        if (externalCard) externalCard.classList.add('hidden');
        this.removeVodNotice(playerContainer);
        playerContainer?.classList.remove('theater-stage--external');

        if (s.platform === 'external' && externalCard) {
            document.getElementById('external-card-title').textContent = s.session_title || 'Sesión Externa';
            document.getElementById('external-card-thumb').src = this.safeUrl(
                s.thumbnail_url,
                'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png'
            );
            document.getElementById('external-platform-label').textContent = s.platform_name || 'Enlace Externo';
            document.getElementById('btn-external-access').href = this.safeUrl(s.platform_url, '#');
        }

        // 1. ESTADO: FINALIZADO O GRABACIÓN
        if (s.status === 'FINALIZADO' || (s.status === 'PROGRAMADO' && isPast && s.recording_url)) {
            clearInterval(this.countdownTimer);
            const existingIframe = playerContainer.querySelector('iframe');
            if (existingIframe) existingIframe.remove();

            if (s.recording_url) {
                const embedUrl = this.safeUrl(getEmbedUrl(s.recording_url), '');
                if (embedUrl) {
                    playerContainer.insertAdjacentHTML(
                        'beforeend',
                        `<iframe src="${this.escapeAttr(embedUrl)}" credentialless="true" allow="autoplay; fullscreen" style="position:absolute; top:0; left:0; width:100%; height:100%; border:none; z-index:1;"></iframe>`
                    );
                }
            } else {
                const bgThumb = this.safeUrl(s.thumbnail_url, '');
                playerContainer.style.backgroundImage = bgThumb
                    ? `linear-gradient(rgba(11,12,16,0.78), rgba(11,12,16,0.92)), url("${bgThumb.replace(/"/g, '%22')}")`
                    : '';
                playerContainer.style.backgroundSize = 'cover';
                playerContainer.style.backgroundPosition = 'center';
                playerContainer.insertAdjacentHTML(
                    'beforeend',
                    `<div id="vod-notice" class="vod-notice">
                        <i class="fa-solid fa-film" aria-hidden="true"></i>
                        <h3>Transmisión Finalizada</h3>
                        <p>La grabación estará disponible próximamente.</p>
                    </div>`
                );
            }
            return;
        }

        // 2. ESTADO: PROGRAMADO (GREEN ROOM)
        if (s.status === 'PROGRAMADO') {
            const bgThumb = this.safeUrl(s.thumbnail_url, '');
            playerContainer.style.backgroundImage = bgThumb
                ? `linear-gradient(rgba(11,12,16,0.55), rgba(11,12,16,0.85)), url("${bgThumb.replace(/"/g, '%22')}")`
                : '';
            playerContainer.style.backgroundSize = 'cover';
            playerContainer.style.backgroundPosition = 'center';

            const existingIframe = playerContainer.querySelector('iframe');
            if (existingIframe) existingIframe.remove();

            if (s.platform === 'external') {
                playerContainer.classList.add('theater-stage--external');
                externalCard.classList.remove('hidden');
            } else {
                overlay.classList.remove('hidden');
            }

            clearInterval(this.countdownTimer);
            const updateCountdown = () => {
                const distance = scheduled - Date.now();
                if (distance < 0) {
                    document.getElementById('timer-display').textContent = '00:00:00';
                    document.getElementById('countdown-date').textContent = 'El evento está por comenzar. Esperando señal del director...';
                    if (s.platform === 'external') {
                        const extBox = document.getElementById('external-countdown-box');
                        if (extBox) {
                            extBox.innerHTML = '<p style="color:#34d399; font-weight:700; margin:0; font-size:0.9rem;"><i class="fa-solid fa-door-open"></i> El evento está por comenzar</p>';
                        }
                    }
                    return;
                }
                const d = Math.floor(distance / (1000 * 60 * 60 * 24));
                const h = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                const m = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
                const sec = Math.floor((distance % (1000 * 60)) / 1000);
                const timeString = `${d > 0 ? d + 'd ' : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;

                const timerEl = document.getElementById('timer-display');
                if (timerEl) timerEl.textContent = timeString;
                if (s.platform === 'external') {
                    const extTimer = document.getElementById('external-timer-display');
                    if (extTimer) extTimer.textContent = timeString;
                }
            };
            updateCountdown();
            this.countdownTimer = setInterval(updateCountdown, 1000);
            return;
        }

        // 3. ESTADO: EN VIVO
        if (this.isLiveStatus(s.status)) {
            clearInterval(this.countdownTimer);

            if (s.platform === 'external') {
                playerContainer.classList.add('theater-stage--external');
                externalCard.classList.remove('hidden');
                const bgThumb = this.safeUrl(s.thumbnail_url, '');
                playerContainer.style.backgroundImage = bgThumb
                    ? `linear-gradient(rgba(11,12,16,0.55), rgba(11,12,16,0.85)), url("${bgThumb.replace(/"/g, '%22')}")`
                    : '';
                playerContainer.style.backgroundSize = 'cover';

                const extBox = document.getElementById('external-countdown-box');
                if (extBox) {
                    extBox.innerHTML = '<p style="margin:0; font-size:1rem; color:#34d399; font-weight:700;"><i class="fa-solid fa-tower-broadcast"></i> ¡El evento está EN VIVO!</p>';
                }
            } else {
                const existingIframe = playerContainer.querySelector('iframe');
                if (!existingIframe) {
                    let iframeSrc = '';
                    if (s.platform === 'youtube' && s.platform_id) {
                        iframeSrc = `https://www.youtube.com/embed/${encodeURIComponent(s.platform_id)}?autoplay=1`;
                    } else if (s.platform === 'twitch' && s.platform_id) {
                        iframeSrc = `https://player.twitch.tv/?channel=${encodeURIComponent(s.platform_id)}&parent=${encodeURIComponent(hostname)}&autoplay=true`;
                    } else if (s.platform === 'vdo_ninja' && s.viewer_url) {
                        const safeViewer = this.safeUrl(s.viewer_url, '');
                        if (safeViewer) iframeSrc = `${safeViewer}&transparent=1&autoplay=1`;
                    }

                    if (iframeSrc) {
                        playerContainer.insertAdjacentHTML(
                            'beforeend',
                            `<iframe src="${this.escapeAttr(iframeSrc)}" credentialless="true" allow="autoplay; fullscreen; microphone; camera" style="position:absolute; top:0; left:0; width:100%; height:100%; border:none; z-index:1;"></iframe>`
                        );
                    }
                }
            }
        }
    },

    setupChats() {
        const s = this.sessionData;
        const nativeTab = document.getElementById('native-chat-tab');
        const nativePanel = document.getElementById('native-chat');
        const eptTab = document.querySelector('.chat-tab[data-target="ept-chat"]');
        const bskyPanel = document.getElementById('ept-chat');
        const isLive = this.isLiveStatus(s.status);

        if (nativeTab) nativeTab.classList.add('hidden');
        if (nativePanel) nativePanel.innerHTML = '';

        if (eptTab) eptTab.classList.add('active');
        if (bskyPanel) bskyPanel.classList.add('active');

        const authOverlay = document.getElementById('bsky-auth-overlay');
        const chatInput = document.getElementById('bsky-chat-input');
        const chatFeed = document.getElementById('bsky-chat-feed');
        const sendBtn = document.getElementById('btn-send-bsky');
        const btnEmoji = document.getElementById('btn-emoji');

        if (chatFeed) chatFeed.innerHTML = '';

        if (!isLive && s.status !== 'PROGRAMADO') {
            if (authOverlay) {
                authOverlay.classList.remove('hidden');
                authOverlay.innerHTML = `
                    <i class="fa-solid fa-comment-slash" aria-hidden="true"></i>
                    <h3>Chat finalizado</h3>
                    <p>La transmisión en vivo terminó. Puedes continuar el debate en los Comentarios del Ágora debajo del video.</p>
                `;
            }
            if (chatInput) chatInput.disabled = true;
            if (sendBtn) sendBtn.disabled = true;
            if (btnEmoji) btnEmoji.disabled = true;
            return;
        }

        if (this.currentUserProfile) {
            if (authOverlay) authOverlay.classList.add('hidden');
            if (s.is_chat_active === false) {
                if (chatInput) { chatInput.disabled = true; chatInput.placeholder = '🔒 El moderador ha pausado el chat.'; }
                if (sendBtn) sendBtn.disabled = true;
                if (btnEmoji) btnEmoji.disabled = true;
            } else {
                if (chatInput) { chatInput.disabled = false; chatInput.placeholder = 'Escribe un mensaje...'; }
                if (sendBtn) sendBtn.disabled = false;
                if (btnEmoji) btnEmoji.disabled = false;
            }
        } else {
            if (authOverlay) {
                authOverlay.classList.remove('hidden');
                authOverlay.innerHTML = `
                    <i class="fa-solid fa-lock" aria-hidden="true"></i>
                    <h3>Chat de la comunidad</h3>
                    <p>Inicia sesión en Epistecnología para participar en el chat en vivo.</p>
                    <a href="/" class="btn-primary">Iniciar Sesión</a>
                `;
            }
        }
    },

    async setupRealtimeChannel() {
        const viewersBadge = document.getElementById('viewers-badge');
        if (viewersBadge) viewersBadge.classList.remove('hidden');

        const { data: pastMessages } = await this.supabase
            .from('live_chat_messages')
            .select('*')
            .eq('session_id', this.sessionId)
            .order('created_at', { ascending: true })
            .limit(100);

        if (pastMessages) {
            pastMessages.forEach((msg) => this.renderIncomingMessage(msg));
        }

        const trackingId = this.currentUserProfile
            ? `${this.currentUserProfile.id || this.currentUserProfile.display_name}`
            : `guest_${Math.random().toString(36).slice(2, 11)}`;

        this.realtimeChannel = this.supabase.channel(`room_${this.sessionId}`, {
            config: { presence: { key: trackingId }, broadcast: { self: true } }
        });

        this.realtimeChannel
            .on('presence', { event: 'sync' }, () => {
                const state = this.realtimeChannel.presenceState();
                const counter = document.getElementById('viewer-count');
                if (counter) counter.textContent = String(Object.keys(state).length);
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat_messages' }, (payload) => {
                if (String(payload.new.session_id) === String(this.sessionId)) {
                    this.renderIncomingMessage(payload.new);
                }
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_chat_messages' }, (payload) => {
                this.chatMessagesById.delete(String(payload.old.id));
                document.getElementById(`msg-${payload.old.id}`)?.remove();
            })
            .on('broadcast', { event: 'new_chat_message' }, (payload) => {
                this.appendCommentMessage(payload.payload, false);
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sessions', filter: `id=eq.${this.sessionId}` }, (payload) => {
                const newStatus = payload.new.status;
                const isNowLive = this.isLiveStatus(newStatus);
                const wasNotLive = !this.isLiveStatus(this.sessionData.status);

                if (isNowLive && wasNotLive) {
                    this.sessionData.status = 'EN VIVO';
                    const badge = document.getElementById('status-badge');
                    if (badge) {
                        badge.className = 'badge live';
                        badge.innerHTML = '<i class="fa-solid fa-tower-broadcast" aria-hidden="true"></i> EN VIVO';
                    }
                    this.handlePlayerAndCountdown();
                } else if (newStatus === 'FINALIZADO' && this.sessionData.status !== 'FINALIZADO') {
                    this.sessionData.status = 'FINALIZADO';
                    if (payload.new.recording_url) this.sessionData.recording_url = payload.new.recording_url;
                    const badge = document.getElementById('status-badge');
                    if (badge) {
                        badge.className = 'badge vod';
                        badge.innerHTML = '<i class="fa-solid fa-flag-checkered" aria-hidden="true"></i> FINALIZADO';
                    }
                    this.handlePlayerAndCountdown();
                    this.setupChats();
                }

                if (payload.new.is_chat_active !== this.sessionData.is_chat_active) {
                    this.sessionData.is_chat_active = payload.new.is_chat_active;
                    const chatInput = document.getElementById('bsky-chat-input');
                    const sendBtn = document.getElementById('btn-send-bsky');
                    const btnEmoji = document.getElementById('btn-emoji');

                    if (this.sessionData.is_chat_active === false) {
                        if (chatInput) { chatInput.disabled = true; chatInput.placeholder = '🔒 El moderador ha pausado el chat.'; }
                        if (sendBtn) sendBtn.disabled = true;
                        if (btnEmoji) btnEmoji.disabled = true;
                    } else if (this.currentUserProfile) {
                        if (chatInput) { chatInput.disabled = false; chatInput.placeholder = 'Escribe un mensaje...'; }
                        if (sendBtn) sendBtn.disabled = false;
                        if (btnEmoji) btnEmoji.disabled = false;
                    }
                }

                if (
                    payload.new.poll_status !== this.sessionData.poll_status ||
                    payload.new.poll_question !== this.sessionData.poll_question ||
                    JSON.stringify(payload.new.active_emojis) !== JSON.stringify(this.sessionData.active_emojis)
                ) {
                    this.sessionData.poll_status = payload.new.poll_status;
                    this.sessionData.active_emojis = payload.new.active_emojis;
                    this.sessionData.poll_question = payload.new.poll_question;
                    this.renderLivePoll();
                }
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'poll_votes', filter: `session_id=eq.${this.sessionId}` }, (payload) => {
                const emoji = payload.new.emoji;
                this.pollCounts[emoji] = (this.pollCounts[emoji] || 0) + 1;
                this.updatePollCountersUI();
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    await this.realtimeChannel.track({ online_at: new Date().toISOString() });
                }
            });
    },

    async sendChatMessage() {
        if (!this.currentUserProfile) return;
        const input = document.getElementById('bsky-chat-input');
        const text = input.value.trim();
        if (!text) return;

        input.value = '';

        let videoTime = null;
        if (this.isLiveStatus(this.sessionData.status) && this.sessionData.scheduled_at) {
            const start = new Date(this.sessionData.scheduled_at).getTime();
            const diff = Math.max(0, Math.floor((Date.now() - start) / 1000));
            const h = String(Math.floor(diff / 3600)).padStart(2, '0');
            const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
            const s = String(diff % 60).padStart(2, '0');
            videoTime = `${h}:${m}:${s}`;
        }

        await this.supabase.from('live_chat_messages').insert([{
            session_id: this.sessionId,
            user_name: this.currentUserProfile.display_name,
            user_avatar: this.currentUserProfile.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(this.currentUserProfile.display_name || this.currentUserProfile.id || 'user')}`,
            message: text,
            is_director: false,
            video_timestamp: videoTime
        }]);
    },

    renderIncomingMessage(msg) {
        const feed = document.getElementById('bsky-chat-feed');
        if (!feed || !msg) return;

        this.chatMessagesById.set(String(msg.id), msg);

        const isDirector = Boolean(this.currentUserProfile && this.sessionData?.user_id === this.currentUserProfile.id);
        let modControls = '';
        if (isDirector) {
            const safeId = this.escapeAttr(msg.id);
            modControls = `
                <div class="live-chat-msg__mod">
                    <button type="button" class="chat-mod-btn chat-mod-btn--promote" data-action="promote-bsky" data-msg-id="${safeId}" title="Enviar como aporte destacado a Bluesky" aria-label="Enviar a Bluesky">
                        <i class="fa-brands fa-bluesky" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="chat-mod-btn chat-mod-btn--delete" data-action="delete-msg" data-msg-id="${safeId}" title="Borrar mensaje" aria-label="Borrar mensaje">
                        <i class="fa-solid fa-trash" aria-hidden="true"></i>
                    </button>
                </div>
            `;
        }

        const timeStr = msg.created_at
            ? new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : '';
        const directorCrown = msg.is_director
            ? '<i class="fa-solid fa-crown" aria-hidden="true" style="font-size:0.72rem; margin-left:4px;"></i>'
            : '';
        const avatarSrc = this.safeUrl(
            msg.user_avatar,
            `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(msg.user_name || 'user')}`
        );

        const msgHtml = `
            <div id="msg-${this.escapeAttr(msg.id)}" class="live-chat-msg">
                <img src="${this.escapeAttr(avatarSrc)}" alt="${this.escapeAttr(msg.user_name || 'Usuario')}" class="live-chat-msg__avatar">
                <div class="live-chat-msg__body">
                    <div class="live-chat-msg__meta">
                        <span class="live-chat-msg__author ${msg.is_director ? 'is-director' : ''}">${this.escapeHtml(msg.user_name || 'Usuario')} ${directorCrown}</span>
                        <span class="live-chat-msg__time">${this.escapeHtml(timeStr)}</span>
                        ${modControls}
                    </div>
                    <p class="live-chat-msg__text">${this.escapeHtml(msg.message || '')}</p>
                </div>
            </div>
        `;
        feed.insertAdjacentHTML('beforeend', msgHtml);
        feed.scrollTop = feed.scrollHeight;
    },

    async deleteChatMessage(messageId) {
        if (!confirm('¿Borrar este mensaje para todos?')) return;
        try {
            await this.supabase.from('live_chat_messages').delete().eq('id', messageId);
        } catch (e) {
            console.error('Error borrando:', e);
        }
    },

    async promoteToBluesky(messageId, authorName, text, timestamp) {
        if (!confirm('¿Enviar este comentario al hilo de Bluesky?')) return;

        const btnIcon = document.querySelector(`#msg-${CSS.escape(String(messageId))} .chat-mod-btn--promote i`);
        if (btnIcon) btnIcon.className = 'fa-solid fa-spinner fa-spin';

        try {
            const cleanName = String(authorName || 'Participante').replace('👑', '').replace('(Organizador)', '').trim();
            let shortName = cleanName.split(' ')[0] || 'Invitado';
            if (shortName.length > 10) shortName = shortName.substring(0, 10);

            const timeBadge = (timestamp && timestamp !== 'En Vivo') ? ` [${timestamp}]` : '';
            const formattedText = `🎙️: "${text}"\n— ${shortName}${timeBadge}`;

            const { error } = await this.supabase.functions.invoke('bsky-create-reply', {
                body: {
                    replyText: formattedText,
                    parentPost: { uri: this.sessionData.bsky_chat_thread_uri, cid: this.sessionData.bsky_chat_thread_cid }
                }
            });
            if (error) throw error;

            if (btnIcon) {
                btnIcon.className = 'fa-solid fa-check';
                btnIcon.style.color = '#10b981';
            }
            this.showToast('✅ Aporte destacado enviado a Bluesky');
        } catch (error) {
            if (btnIcon) btnIcon.className = 'fa-brands fa-bluesky';
            alert('Error al enviar a Bluesky.');
        }
    },

    renderShareBar(session) {
        const shareBar = document.getElementById('live-room-share-bar');
        if (!shareBar) return;
        const directLink = `${window.location.origin}/l/${encodeURIComponent(session.slug || session.id)}`;
        shareBar.innerHTML = `
            <button type="button" class="share-btn" data-sharer="facebook" title="Compartir en Facebook" aria-label="Compartir en Facebook"><i class="fa-brands fa-facebook-f" aria-hidden="true"></i></button>
            <button type="button" class="share-btn" data-sharer="linkedin" title="Compartir en LinkedIn" aria-label="Compartir en LinkedIn"><i class="fa-brands fa-linkedin-in" aria-hidden="true"></i></button>
            <button type="button" class="share-btn" data-sharer="whatsapp" title="Compartir en WhatsApp" aria-label="Compartir en WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></button>
            <button type="button" class="share-btn" data-sharer="x" title="Compartir en X" aria-label="Compartir en X"><i class="fa-brands fa-x-twitter" aria-hidden="true"></i></button>
            <button type="button" class="share-btn" id="copy-link-live" title="Copiar enlace" aria-label="Copiar enlace"><i class="fa-solid fa-link" aria-hidden="true"></i></button>
        `;
        shareBar.dataset.shareLink = directLink;
        shareBar.dataset.shareTitle = session.session_title || 'Sesión en Epistecnología';

        shareBar.onclick = (e) => {
            const btn = e.target.closest('.share-btn');
            if (!btn) return;
            const srv = btn.dataset.sharer;
            const lnk = encodeURIComponent(shareBar.dataset.shareLink);
            const tit = encodeURIComponent(shareBar.dataset.shareTitle);
            let url;
            if (srv === 'facebook') url = `https://www.facebook.com/sharer/sharer.php?u=${lnk}`;
            if (srv === 'linkedin') url = `https://www.linkedin.com/shareArticle?mini=true&url=${lnk}&title=${tit}`;
            if (srv === 'whatsapp') url = `https://api.whatsapp.com/send?text=${tit}%20${lnk}`;
            if (srv === 'x') url = `https://twitter.com/intent/tweet?url=${lnk}&text=${tit}`;
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
            if (btn.id === 'copy-link-live') {
                navigator.clipboard.writeText(decodeURIComponent(lnk)).then(() => {
                    const original = btn.innerHTML;
                    btn.innerHTML = '<i class="fa-solid fa-check" style="color: #10b981;"></i>';
                    this.showToast('✅ Enlace copiado');
                    setTimeout(() => { btn.innerHTML = original; }, 1500);
                });
            }
        };
    },

    async openInvestigatorModal(userId) {
        if (!userId) return;
        this.closeInvestigatorModal();

        const modalOverlay = document.createElement('div');
        modalOverlay.id = 'investigator-modal';
        modalOverlay.className = 'investigator-modal-overlay';
        modalOverlay.innerHTML = `
            <div class="investigator-modal" role="dialog" aria-modal="true" aria-label="Perfil del investigador">
                <header class="investigator-modal-header">
                    <button type="button" class="investigator-modal-close-btn" aria-label="Cerrar">&times;</button>
                </header>
                <main id="investigator-modal-content" class="investigator-modal-content">
                    <p class="text-muted"><i class="fa-solid fa-circle-notch fa-spin"></i> Cargando perfil...</p>
                </main>
            </div>
        `;
        document.body.appendChild(modalOverlay);
        document.body.style.overflow = 'hidden';

        modalOverlay.querySelector('.investigator-modal-close-btn').addEventListener('click', () => this.closeInvestigatorModal());
        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) this.closeInvestigatorModal();
        });
        requestAnimationFrame(() => modalOverlay.classList.add('is-visible'));

        try {
            const { data: user, error } = await this.supabase.from('profiles').select('*').eq('id', userId).single();
            const modalContent = document.getElementById('investigator-modal-content');
            if (!modalContent) return;
            if (error || !user) {
                modalContent.innerHTML = '<p class="text-muted">No se encontró información del investigador.</p>';
                return;
            }

            const avatar = this.safeUrl(
                user.avatar_url,
                `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(user.username || user.id || 'user')}`
            );
            const cleanOrcid = this.normalizeOrcid(user.orcid);
            const orcidHtml = cleanOrcid
                ? `<a href="https://orcid.org/${encodeURIComponent(cleanOrcid)}" target="_blank" rel="noopener noreferrer" class="profile-modal-orcid"><i class="fa-brands fa-orcid" aria-hidden="true"></i> ${this.escapeHtml(cleanOrcid)}</a>`
                : '';

            const socials = [
                { url: user.bsky_url, icon: 'fa-brands fa-bluesky', label: 'Bluesky' },
                { url: user.linkedin_url, icon: 'fa-brands fa-linkedin-in', label: 'LinkedIn' },
                { url: user.substack_url, icon: 'fa-solid fa-newspaper', label: 'Substack' },
                { url: user.youtube_url, icon: 'fa-brands fa-youtube', label: 'YouTube' },
                { url: user.x_url, icon: 'fa-brands fa-x-twitter', label: 'X' },
                { url: user.website_url, icon: 'fa-solid fa-globe', label: 'Sitio web' },
            ]
                .map((item) => ({ ...item, safeHref: this.safeUrl(item.url, '') }))
                .filter((item) => Boolean(item.safeHref));

            const socialsHtml = socials.length
                ? `<div class="profile-modal-socials">${socials.map((item) => `<a href="${this.escapeAttr(item.safeHref)}" target="_blank" rel="noopener noreferrer" title="${item.label}" aria-label="${item.label}"><i class="${item.icon}" aria-hidden="true"></i></a>`).join('')}</div>`
                : '';

            const publicProfileBtn = user.username
                ? `<a href="/@${encodeURIComponent(user.username)}" target="_blank" rel="noopener noreferrer" class="btn-primary profile-modal-cta"><i class="fa-solid fa-id-card" aria-hidden="true"></i> Ver perfil público completo</a>`
                : '';

            modalContent.innerHTML = `
                <img src="${this.escapeAttr(avatar)}" alt="${this.escapeAttr(user.display_name || 'Investigador')}" class="profile-modal-avatar">
                <h3 class="profile-modal-name">${this.escapeHtml(user.display_name || 'Investigador')}</h3>
                ${orcidHtml}
                <p class="profile-modal-bio">${this.escapeHtml(user.bio || user.bio_short || 'Investigador en Epistecnología.')}</p>
                ${socialsHtml}
                ${publicProfileBtn}
            `;
        } catch (err) {
            console.error('Error cargando perfil del investigador:', err);
        }
    },

    closeInvestigatorModal() {
        const modal = document.getElementById('investigator-modal');
        if (modal) {
            modal.classList.remove('is-visible');
            setTimeout(() => {
                modal.remove();
                document.body.style.overflow = '';
            }, 220);
        }
    },

    async handleReportSession(sessionId) {
        if (!sessionId) return;
        const reason = prompt('¿Por qué deseas reportar esta sesión? (Opcional)');
        if (reason === null) return;
        const reportBtn = document.getElementById('btn-report-session');
        if (reportBtn) {
            reportBtn.disabled = true;
            reportBtn.textContent = 'Enviando...';
        }
        try {
            const { data: { session } } = await this.supabase.auth.getSession();
            await this.supabase.functions.invoke('report-session', {
                headers: { 'x-session-id': String(sessionId), 'x-reporter-id': session ? session.user.id : 'invitado_anónimo' },
                body: { reason }
            });
            this.showToast('✅ Tu reporte fue enviado al equipo de moderación');
        } catch (error) {
            alert('Hubo un problema al enviar el reporte.');
        } finally {
            if (reportBtn) {
                reportBtn.disabled = false;
                reportBtn.innerHTML = '<i class="fas fa-flag" aria-hidden="true"></i> Reportar sesión';
            }
        }
    },

    // =========================================================================
    // COMENTARIOS PERMANENTES (ÁGORA / BLUESKY)
    // =========================================================================
    async setupCommentsSection(session) {
        const authPrompt = document.getElementById('comments-auth-prompt');
        const commentsForm = document.getElementById('comments-form');
        const commentInput = document.getElementById('comment-input');
        const submitBtn = document.getElementById('btn-submit-comment');
        const charCounter = document.getElementById('comment-char-counter');
        const userAvatar = document.getElementById('comment-user-avatar');

        const { data: { session: authSession } } = await this.supabase.auth.getSession();
        let hasBskyCreds = false;
        let bskyHandle = '';

        if (authSession) {
            const { data: bskyCreds } = await this.supabase.from('bsky_credentials').select('handle').eq('user_id', authSession.user.id).maybeSingle();
            if (bskyCreds) {
                hasBskyCreds = true;
                bskyHandle = bskyCreds.handle;
            }
        }

        if (!authSession || !hasBskyCreds) {
            authPrompt?.classList.remove('hidden');
            commentsForm?.classList.add('hidden');
        } else {
            authPrompt?.classList.add('hidden');
            commentsForm?.classList.remove('hidden');

            if (this.currentUserProfile && this.currentUserProfile.avatar_url) {
                userAvatar.src = this.safeUrl(this.currentUserProfile.avatar_url, userAvatar.src);
            } else if (bskyHandle) {
                userAvatar.src = `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(bskyHandle)}`;
            }

            if (!this.commentsListenerBound && commentInput && commentsForm) {
                this.commentsListenerBound = true;
                commentInput.addEventListener('input', () => {
                    const remaining = 300 - commentInput.value.length;
                    charCounter.textContent = String(remaining);
                    submitBtn.disabled = commentInput.value.trim().length === 0;
                    commentInput.style.height = 'auto';
                    commentInput.style.height = `${commentInput.scrollHeight}px`;
                });

                commentsForm.addEventListener('submit', (e) => {
                    e.preventDefault();
                    this.handleCommentSubmit(session.bsky_chat_thread_uri, session.bsky_chat_thread_cid, bskyHandle);
                });
            }
        }

        if (session.bsky_chat_thread_uri) {
            this.loadCommentsThread(session.bsky_chat_thread_uri);
        } else {
            const feed = document.getElementById('comments-feed');
            if (feed) feed.innerHTML = '<p class="text-muted text-center">Aún no hay comentarios.</p>';
        }
    },

    async loadCommentsThread(postUri) {
        const commentsFeed = document.getElementById('comments-feed');
        if (!commentsFeed) return;

        try {
            const { data: chatData, error } = await this.supabase.functions.invoke('bsky-lexicon-api', {
                body: { action: 'get_post_thread', uri: postUri }
            });
            if (error) throw error;
            if (chatData && chatData.error) throw new Error(chatData.error);

            commentsFeed.innerHTML = '';

            const threadData = chatData.thread;
            if (!threadData) throw new Error('Hilo no encontrado');

            if (threadData.post) {
                this.appendCommentMessage({
                    author: threadData.post.author,
                    record: threadData.post.record,
                    indexedAt: threadData.post.indexedAt
                }, false, true);
            }

            if (!threadData.replies || threadData.replies.length === 0) {
                commentsFeed.insertAdjacentHTML('beforeend', '<p class="text-muted text-center empty-msg">Sé el primero en iniciar la conversación.</p>');
                return;
            }

            const sortedMessages = [...threadData.replies].reverse();
            sortedMessages.forEach((replyObj) => {
                if (replyObj.post) {
                    this.appendCommentMessage({
                        author: replyObj.post.author,
                        record: replyObj.post.record,
                        indexedAt: replyObj.post.indexedAt
                    }, false);
                }
            });
        } catch (error) {
            console.error('Error al cargar comentarios:', error);
            commentsFeed.innerHTML = '<p class="text-muted text-center">No se pudieron cargar los comentarios.</p>';
        }
    },

    appendCommentMessage(message, prepend = false, isAnchor = false) {
        const feed = document.getElementById('comments-feed');
        if (!feed || !message || !message.author || !message.record) return;

        const div = document.createElement('div');
        div.className = `comment-item ${isAnchor ? 'anchor-comment' : ''}`;

        let dateHtml = '';
        if (message.record.createdAt || message.indexedAt) {
            const d = new Date(message.record.createdAt || message.indexedAt);
            if (!Number.isNaN(d.getTime())) {
                dateHtml = `<span class="comment-date">${this.escapeHtml(d.toLocaleDateString('es-ES'))}</span>`;
            }
        }

        const anchorBadge = isAnchor
            ? '<span class="anchor-badge"><i class="fa-solid fa-thumbtack" aria-hidden="true"></i> Hilo oficial</span>'
            : '';

        const avatarSrc = this.safeUrl(
            message.author.avatar,
            `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(message.author.handle || message.author.displayName || 'user')}`
        );
        const safeTextHtml = this.escapeHtml(message.record.text || '').replace(/\n/g, '<br>');

        div.innerHTML = `
            <div class="comment-item-avatar">
                <img src="${this.escapeAttr(avatarSrc)}" alt="${this.escapeAttr(message.author.displayName || message.author.handle || 'Usuario')}">
            </div>
            <div class="comment-item-content">
                <div class="comment-item-header">
                    <span class="comment-author-name">${this.escapeHtml(message.author.displayName || message.author.handle || 'Usuario')}</span>
                    <span class="comment-author-handle">@${this.escapeHtml(message.author.handle || '')}</span>
                    ${anchorBadge}
                    ${dateHtml}
                </div>
                <p class="comment-text">${safeTextHtml}</p>
            </div>
        `;

        if (prepend) {
            const firstChild = feed.firstElementChild;
            if (firstChild && firstChild.classList.contains('anchor-comment')) {
                if (firstChild.nextSibling) {
                    feed.insertBefore(div, firstChild.nextSibling);
                } else {
                    feed.appendChild(div);
                }
            } else {
                feed.insertBefore(div, feed.firstChild);
            }
        } else {
            feed.appendChild(div);
        }
    },

    async handleCommentSubmit(threadUri, threadCid, bskyHandle) {
        const input = document.getElementById('comment-input');
        const submitBtn = document.getElementById('btn-submit-comment');
        const text = input.value.trim();
        if (!text) return;

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

        const optimisticMsg = {
            author: {
                avatar: this.currentUserProfile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(bskyHandle)}`,
                displayName: this.currentUserProfile?.display_name || 'Tú',
                handle: bskyHandle
            },
            record: { text, createdAt: new Date().toISOString() }
        };

        document.querySelector('#comments-feed .empty-msg')?.remove();
        this.appendCommentMessage(optimisticMsg, true);

        input.value = '';
        input.style.height = 'auto';
        document.getElementById('comment-char-counter').textContent = '300';

        try {
            const { data, error } = await this.supabase.functions.invoke('bsky-lexicon-api', {
                body: {
                    action: 'create_reply',
                    text,
                    replyTo: {
                        rootUri: threadUri,
                        rootCid: threadCid,
                        parentUri: threadUri,
                        parentCid: threadCid
                    }
                }
            });
            if (error) throw error;
            if (data && data.error) throw new Error(data.error);
        } catch (error) {
            alert('Tu sesión de Bluesky expiró o hubo un error de conexión.');
            console.error(error);
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Comentar';
        }
    },

    // =========================================================================
    // SISTEMA DE VOTACIÓN (ENCUESTA EN VIVO)
    // =========================================================================
    async loadInitialPollData() {
        const { data: votes } = await this.supabase
            .from('poll_votes')
            .select('emoji')
            .eq('session_id', this.sessionId);
        if (votes) {
            votes.forEach((v) => {
                this.pollCounts[v.emoji] = (this.pollCounts[v.emoji] || 0) + 1;
            });
        }
        this.renderLivePoll();
    },

    renderLivePoll() {
        const container = document.getElementById('live-poll-container');
        if (!container) return;

        const isActive = this.sessionData.poll_status === 'abierto';
        const emojis = Array.isArray(this.sessionData.active_emojis) ? this.sessionData.active_emojis : [];
        const question = this.sessionData.poll_question;

        if (isActive && emojis.length > 0) {
            let html = '';
            if (question) {
                html += `<div class="poll-question-text">${this.escapeHtml(question)}</div>`;
                container.style.flexDirection = 'column';
            } else {
                container.style.flexDirection = 'row';
            }

            html += '<div class="poll-options-row">';
            html += emojis.map((emj) => {
                const safeEmj = this.escapeHtml(emj);
                const safeAttr = this.escapeAttr(emj);
                return `
                    <button type="button" class="poll-btn" data-emoji="${safeAttr}" title="Votar ${safeAttr}">
                        ${safeEmj} <span class="poll-count" id="count-${encodeURIComponent(emj)}">${this.pollCounts[emj] || 0}</span>
                    </button>
                `;
            }).join('');
            html += '</div>';

            container.innerHTML = html;
            container.classList.remove('hidden');

            container.querySelectorAll('.poll-btn').forEach((btn) => {
                btn.addEventListener('click', (e) => this.submitVote(e.currentTarget));
            });
        } else {
            container.classList.add('hidden');
            container.innerHTML = '';
        }
    },

    updatePollCountersUI() {
        const emojis = Array.isArray(this.sessionData.active_emojis) ? this.sessionData.active_emojis : [];
        emojis.forEach((emj) => {
            const countSpan = document.getElementById(`count-${encodeURIComponent(emj)}`);
            if (countSpan) countSpan.textContent = String(this.pollCounts[emj] || 0);
        });
    },

    async submitVote(button) {
        const emoji = button.dataset.emoji;
        if (!emoji) return;

        button.style.transform = 'scale(1.18)';
        setTimeout(() => { button.style.transform = ''; }, 150);

        try {
            const userId = this.currentUserProfile?.id || null;
            await this.supabase.from('poll_votes').insert([{
                session_id: this.sessionId,
                user_id: userId,
                emoji
            }]);
        } catch (error) {
            console.error('Error al registrar el voto:', error);
        }
    }
};

window.PublicRoomApp = PublicRoomApp;
document.addEventListener('DOMContentLoaded', () => PublicRoomApp.init());
