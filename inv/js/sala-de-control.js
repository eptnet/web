// =================================================================
// ARCHIVO: /inv/js/sala-de-control.js (Cabina de Dirección EPT Live)
// =================================================================

const ControlRoom = {
    supabase: null,
    sessionId: null,
    sessionData: null,
    realtimeChannel: null,
    userProfile: null,
    pollCounts: {},
    toastTimer: null,

    escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    escapeAttr(str) {
        return this.escapeHtml(str)
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    showToast(message, type = 'info') {
        const toast = document.getElementById('global-toast');
        if (!toast) return;
        toast.textContent = message;
        toast.classList.remove('toast-success', 'toast-error');
        if (type === 'success') toast.classList.add('toast-success');
        if (type === 'error') toast.classList.add('toast-error');
        toast.classList.add('is-visible');
        if (this.toastTimer) clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            toast.classList.remove('is-visible');
        }, 3400);
    },

    syncEmojiPickerTheme() {
        const picker = document.querySelector('#emoji-picker-container-control emoji-picker');
        if (!picker) return;
        const isDark = document.body.classList.contains('dark-theme');
        picker.classList.toggle('dark', isDark);
        picker.classList.toggle('light', !isDark);
    },

    init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        this.syncEmojiPickerTheme();
        document.addEventListener('ept-theme-changed', () => this.syncEmojiPickerTheme());

        const params = new URLSearchParams(window.location.search);
        this.sessionId = params.get('id');

        if (!this.sessionId) {
            const ws = document.querySelector('.dashboard-workspace');
            if (ws) {
                ws.innerHTML = '<div class="card" style="padding:2rem; text-align:center; grid-column:1/-1;"><h3>Error: No se ha proporcionado un ID de sesión.</h3><p style="margin-top:0.5rem;">Abre la cabina desde tus sesiones en el Dashboard.</p></div>';
            }
            return;
        }

        const editBtn = document.getElementById('btn-edit-session');
        if (editBtn) editBtn.href = `/inv/configurar-sesion.html?edit=${encodeURIComponent(this.sessionId)}`;
        this.fetchAndLoadSession();
    },

    async fetchAndLoadSession() {
        const { data: session, error } = await this.supabase.from('sessions').select('*').eq('id', this.sessionId).single();
        if (error || !session) {
            this.showToast('Error al cargar la sesión.', 'error');
            return;
        }

        this.sessionData = session;
        this.sessionId = session.id;

        const titleEl = document.getElementById('control-session-title');
        if (titleEl) titleEl.textContent = session.session_title;
        document.title = `🔴 Control - ${session.session_title}`;

        // Enlace canónico del Ágora (/l/<slug || id>)
        const canonicalIdentifier = session.slug || session.id;
        const agoraPath = `/l/${encodeURIComponent(canonicalIdentifier)}`;
        const agoraFullUrl = `${window.location.origin}${agoraPath}`;

        const slugPill = document.getElementById('control-agora-slug-pill');
        if (slugPill) {
            slugPill.textContent = `/l/${canonicalIdentifier}`;
            slugPill.hidden = false;
        }

        const btnOpenAgora = document.getElementById('btn-open-agora');
        if (btnOpenAgora) {
            btnOpenAgora.href = agoraPath;
            btnOpenAgora.hidden = false;
        }

        const btnCopyAgoraTop = document.getElementById('btn-copy-agora-top');
        if (btnCopyAgoraTop) {
            btnCopyAgoraTop.hidden = false;
        }

        // Lógicas de Enlaces VDO.Ninja (intactos, sin alterar parámetros)
        const directorUrl = session.director_url || '';
        const guestUrl = session.guest_url || '';
        const obsUrl = session.viewer_url || '';
        const recordingUrl = session.recording_source_url || '';

        // --- ACORDEÓN DE PRODUCCIÓN Y OBS ---
        const prodToggleBtn = document.getElementById('produccion-toggle-btn');
        const prodContent = document.getElementById('produccion-collapsible-content');
        const prodChevron = document.getElementById('produccion-chevron');
        const prodBadge = document.getElementById('produccion-badge');

        const toggleProduccion = () => {
            if (!prodContent) return;
            const isHidden = prodContent.classList.toggle('hidden');
            if (prodChevron) prodChevron.style.transform = isHidden ? 'rotate(-90deg)' : 'rotate(0deg)';
            if (prodToggleBtn) prodToggleBtn.setAttribute('aria-expanded', String(!isHidden));
            if (prodBadge) {
                prodBadge.textContent = isHidden ? 'Oculto' : 'Visible';
                prodBadge.className = isHidden ? 'badge-mini status-info' : 'badge-mini status-live';
            }
        };

        if (prodToggleBtn) {
            prodToggleBtn.onclick = toggleProduccion;
            prodToggleBtn.onkeydown = (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleProduccion();
                }
            };
        }

        if (directorUrl) {
            const btnMixer = document.getElementById('btn-open-mixer');
            if (btnMixer) {
                btnMixer.disabled = false;
                btnMixer.onclick = () => window.open(directorUrl, '_blank', 'noopener');
            }
        }

        this.setupCopyButton('btn-copy-agora', agoraFullUrl, 'Enlace del Ágora no disponible', 'Enlace público del Ágora copiado.');
        this.setupCopyButton('btn-copy-agora-top', agoraFullUrl, 'Enlace del Ágora no disponible', 'Enlace público del Ágora copiado.');
        this.setupCopyButton('btn-copy-director', directorUrl, 'Enlace de director no disponible', 'Enlace de Director copiado.');
        this.setupCopyButton('btn-copy-guest', guestUrl, 'Enlace de invitados no disponible', 'Enlace de Invitados copiado.');
        this.setupCopyButton('btn-copy-obs', obsUrl, 'Enlace de OBS no disponible', 'Enlace de escena OBS copiado.');

        const recordingRow = document.getElementById('recording-link-item');
        if (recordingUrl && recordingRow) {
            recordingRow.classList.remove('hidden');
            this.setupCopyButton('btn-copy-recording', recordingUrl, 'Enlace de grabación no disponible', 'Fuente de grabación copiada.');
        }

        // --- GUÍA OBS ---
        const btnObs = document.getElementById('btn-download-obs');
        if (btnObs) btnObs.onclick = () => this.generateOBSCollection(session, obsUrl);

        const step3 = document.getElementById('obs-step-3');
        if (step3) {
            const realStreamKey = session.stream_key || 'No asignada';
            let rtmpUrl = session.platform === 'twitch' ? 'rtmp://live.twitch.tv/app' : 'rtmp://a.rtmp.youtube.com/live2';
            if (session.platform === 'vdo_ninja') rtmpUrl = 'Servidor Interno EPT';

            step3.innerHTML = `
                Pega en OBS (Ajustes &gt; Emisión):<br>
                <div class="obs-key-box">
                    <strong>Servidor:</strong> ${this.escapeHtml(rtmpUrl)}<br>
                    <strong>Clave:</strong> <span class="obs-stream-key" title="Clic para revelar">${this.escapeHtml(realStreamKey)}</span>
                </div>
            `;
            const keySpan = step3.querySelector('.obs-stream-key');
            if (keySpan) {
                keySpan.addEventListener('click', () => keySpan.classList.toggle('is-revealed'));
            }
        }

        // --- CÁMARA IRL ---
        const btnActivateCamera = document.getElementById('btn-activate-camera');
        const selfCameraWrapper = document.getElementById('self-camera-wrapper');
        const selfCameraIframe = document.getElementById('self-camera-iframe');

        if (btnActivateCamera && selfCameraWrapper && selfCameraIframe) {
            btnActivateCamera.onclick = () => {
                if (selfCameraWrapper.classList.contains('hidden')) {
                    if (guestUrl) {
                        selfCameraIframe.src = guestUrl;
                        selfCameraWrapper.classList.remove('hidden');
                        btnActivateCamera.innerHTML = '<i class="fa-solid fa-video-slash"></i> Apagar mi cámara';
                        btnActivateCamera.className = 'btn-action btn-red btn-camera-toggle';
                    } else {
                        this.showToast('Enlace de cámara no disponible para esta sesión.', 'error');
                    }
                } else {
                    selfCameraIframe.src = '';
                    selfCameraWrapper.classList.add('hidden');
                    btnActivateCamera.innerHTML = '<i class="fa-solid fa-video"></i> Entrar a la transmisión';
                    btnActivateCamera.className = 'btn-action btn-green btn-camera-toggle';
                }
            };
        }

        // --- MONITOR DE RETORNO ---
        const monitorWrapper = document.getElementById('monitor-wrapper');
        const monitorIframe = document.getElementById('monitor-iframe');
        if (monitorWrapper && monitorIframe) {
            if (session.platform === 'youtube' && session.platform_id && !session.platform_id.includes('http')) {
                monitorWrapper.style.display = 'flex';
                monitorIframe.src = `https://www.youtube.com/embed/${encodeURIComponent(session.platform_id)}?autoplay=1&mute=1`;
            } else if (session.platform === 'twitch' && session.platform_id) {
                monitorWrapper.style.display = 'flex';
                monitorIframe.src = `https://player.twitch.tv/?channel=${encodeURIComponent(session.platform_id)}&parent=${encodeURIComponent(window.location.hostname || 'localhost')}&muted=true`;
            }
        }

        this.updateStreamControlsUI(session.status);

        const { data: { user } } = await this.supabase.auth.getUser();
        if (user) {
            const { data: profile } = await this.supabase.from('profiles').select('*').eq('id', user.id).single();
            this.userProfile = profile;
        }

        this.setupRealtimeChat();
        this.pollCounts = {};
        await this.setupPollSystem();

        this.sessionData.is_chat_active = session.is_chat_active !== false;
        const btnToggleChat = document.getElementById('btn-toggle-chat');
        if (btnToggleChat) {
            btnToggleChat.innerHTML = this.sessionData.is_chat_active ? '<i class="fa-solid fa-toggle-on"></i>' : '<i class="fa-solid fa-toggle-off"></i>';
            btnToggleChat.style.color = this.sessionData.is_chat_active ? '#10b981' : '#ef4444';
            btnToggleChat.onclick = async () => {
                const newState = !this.sessionData.is_chat_active;
                btnToggleChat.disabled = true;
                await this.supabase.from('sessions').update({ is_chat_active: newState }).eq('id', this.sessionId);
                this.sessionData.is_chat_active = newState;
                btnToggleChat.innerHTML = newState ? '<i class="fa-solid fa-toggle-on"></i>' : '<i class="fa-solid fa-toggle-off"></i>';
                btnToggleChat.style.color = newState ? '#10b981' : '#ef4444';
                btnToggleChat.disabled = false;
                this.showToast(newState ? 'Chat público activado.' : 'Chat público pausado.', 'success');
            };
        }

        this.loadBlueskyComments();
        const btnRefreshBsky = document.getElementById('btn-refresh-bsky');
        if (btnRefreshBsky) btnRefreshBsky.onclick = () => this.loadBlueskyComments();
        this.setupEventListeners();
    },

    setupCopyButton(btnId, valueToCopy, errorMsg, successMsg = 'Enlace copiado.') {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        const defaultIcon = btn.innerHTML;
        btn.onclick = async () => {
            if (!valueToCopy) {
                this.showToast(errorMsg, 'error');
                return;
            }
            try {
                await navigator.clipboard.writeText(valueToCopy);
                btn.innerHTML = '<i class="fa-solid fa-check"></i>';
                btn.style.color = '#10b981';
                this.showToast(successMsg, 'success');
                setTimeout(() => {
                    btn.innerHTML = defaultIcon;
                    btn.style.color = '';
                }, 1800);
            } catch (e) {
                this.showToast('No se pudo copiar al portapapeles.', 'error');
            }
        };
    },

    updateStreamControlsUI(status) {
        const btnAction = document.getElementById('btn-stream-action');
        const badge = document.getElementById('live-status-badge');
        if (!btnAction || !badge) return;

        btnAction.className = '';
        badge.className = 'status-badge';

        if (status === 'PROGRAMADO' || !status) {
            badge.classList.add('status-waiting');
            badge.innerHTML = '<i class="fa-solid fa-clock"></i> En Espera';
            btnAction.className = 'btn-start-stream';
            btnAction.innerHTML = '<i class="fa-solid fa-play"></i> Iniciar Transmisión Pública';
            btnAction.disabled = false;
            btnAction.onclick = () => this.startBroadcast();
        } else if (status === 'EN VIVO' || status === 'EN_VIVO') {
            badge.classList.add('status-live');
            badge.innerHTML = '<i class="fa-solid fa-tower-broadcast"></i> EN VIVO';
            btnAction.className = 'btn-stop-stream';
            btnAction.innerHTML = '<i class="fa-solid fa-stop"></i> Finalizar Transmisión';
            btnAction.disabled = false;
            btnAction.onclick = () => this.stopBroadcast();
        } else if (status === 'FINALIZADO') {
            badge.classList.add('status-ended');
            badge.innerHTML = '<i class="fa-solid fa-flag-checkered"></i> Evento Finalizado';
            btnAction.className = 'btn-ended';
            btnAction.innerHTML = '<i class="fa-solid fa-lock"></i> Transmisión Cerrada';
            btnAction.disabled = true;
            btnAction.onclick = null;
        }
    },

    async startBroadcast() {
        if (!confirm('¿Seguro que deseas INICIAR la transmisión?')) return;
        const btn = document.getElementById('btn-stream-action');
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Iniciando...';
        btn.disabled = true;

        const { error } = await this.supabase.from('sessions').update({ status: 'EN VIVO' }).eq('id', this.sessionId);
        if (error) {
            this.showToast('Error al iniciar: ' + error.message, 'error');
            this.updateStreamControlsUI('PROGRAMADO');
            return;
        }

        this.sessionData.status = 'EN VIVO';
        this.updateStreamControlsUI('EN VIVO');
        if (this.realtimeChannel) {
            this.realtimeChannel.send({ type: 'broadcast', event: 'stream_status_changed', payload: { status: 'EN VIVO' } });
        }
        this.showToast('Transmisión iniciada. El Ágora ya está EN VIVO.', 'success');
    },

    async stopBroadcast() {
        if (!confirm('🚨 PELIGRO: ¿Seguro que deseas FINALIZAR la transmisión de forma permanente?')) return;
        const btn = document.getElementById('btn-stream-action');
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Finalizando...';
        btn.disabled = true;

        try {
            const { error } = await this.supabase.from('sessions').update({ status: 'FINALIZADO' }).eq('id', this.sessionId);
            if (error) throw error;
            if (this.sessionData.platform === 'youtube' && this.sessionData.platform_id && !this.sessionData.platform_id.includes('http')) {
                await this.supabase.functions.invoke('stop-youtube-live', { body: { broadcastId: this.sessionData.platform_id } });
            }
            this.sessionData.status = 'FINALIZADO';
            this.updateStreamControlsUI('FINALIZADO');
            if (this.realtimeChannel) {
                this.realtimeChannel.send({ type: 'broadcast', event: 'stream_status_changed', payload: { status: 'FINALIZADO' } });
            }
            this.showToast('Transmisión finalizada correctamente.', 'success');
        } catch (err) {
            this.showToast('Error al finalizar: ' + err.message, 'error');
            this.updateStreamControlsUI('EN VIVO');
        }
    },

    async setupRealtimeChat() {
        const { data: pastMessages } = await this.supabase
            .from('live_chat_messages')
            .select('*')
            .eq('session_id', this.sessionId)
            .order('created_at', { ascending: true })
            .limit(100);
        if (pastMessages) pastMessages.forEach((msg) => this.renderIncomingMessage(msg));

        this.realtimeChannel = this.supabase.channel(`room_${this.sessionId}`, {
            config: { presence: { key: this.userProfile?.id || 'director' } }
        });
        this.realtimeChannel
            .on('presence', { event: 'sync' }, () => {
                const state = this.realtimeChannel.presenceState();
                const counterEl = document.getElementById('control-viewer-count');
                if (counterEl) counterEl.innerHTML = `<i class="fa-solid fa-eye"></i> ${Object.keys(state).length}`;
            })
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat_messages' }, (payload) => {
                if (payload.new.session_id == this.sessionId) this.renderIncomingMessage(payload.new);
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_chat_messages' }, (payload) => {
                const msgEl = document.getElementById(`ctrl-msg-${payload.old.id}`);
                if (msgEl) msgEl.remove();
            })
            .on('broadcast', { event: 'new_chat_message' }, () => this.loadBlueskyComments())
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    const loaderMsg = document.querySelector('.chat-system-msg');
                    if (loaderMsg) loaderMsg.remove();
                    await this.realtimeChannel.track({ user: 'Director', online_at: new Date().toISOString() });
                }
            });
    },

    async sendMessage() {
        const input = document.getElementById('control-chat-input');
        if (!input) return;
        const text = input.value.trim();
        if (!text) return;
        input.value = '';

        const displayName = `👑 ${this.userProfile?.display_name || 'Director'}`;
        let videoTime = null;
        if (this.sessionData.status === 'EN VIVO' || this.sessionData.status === 'EN_VIVO') {
            const diff = Math.max(0, Math.floor((new Date().getTime() - new Date(this.sessionData.scheduled_at).getTime()) / 1000));
            videoTime = `${Math.floor(diff / 3600).toString().padStart(2, '0')}:${Math.floor((diff % 3600) / 60).toString().padStart(2, '0')}:${(diff % 60).toString().padStart(2, '0')}`;
        }
        await this.supabase.from('live_chat_messages').insert([{
            session_id: this.sessionId,
            user_name: displayName,
            user_avatar: this.userProfile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(this.userProfile?.username || this.userProfile?.id || 'director')}`,
            message: text,
            is_director: true,
            video_timestamp: videoTime
        }]);
    },

    renderIncomingMessage(msg) {
        const feed = document.getElementById('control-chat-feed');
        if (!feed) return;
        const isDir = msg.is_director ? 'is-director' : '';
        const timeStr = msg.created_at
            ? new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        const safeId = this.escapeAttr(msg.id);
        const safeAuthorAttr = this.escapeAttr(msg.user_name || 'Participante');
        const safeTextAttr = this.escapeAttr(msg.message || '');
        const safeTimestampAttr = this.escapeAttr(msg.video_timestamp || 'En Vivo');

        const modControls = `
            <div class="chat-mod-controls">
                <button type="button" class="chat-mod-btn chat-mod-btn--bsky" data-action="promote" data-msg-id="${safeId}" data-author="${safeAuthorAttr}" data-text="${safeTextAttr}" data-timestamp="${safeTimestampAttr}" title="Enviar a Bluesky">
                    <i class="fa-brands fa-bluesky"></i>
                </button>
                <button type="button" class="chat-mod-btn chat-mod-btn--delete" data-action="delete" data-msg-id="${safeId}" title="Borrar mensaje">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>`;

        feed.insertAdjacentHTML('beforeend', `
            <div id="ctrl-msg-${safeId}" class="chat-msg">
                <div class="chat-msg-header">
                    <span class="chat-msg-author ${isDir}">${this.escapeHtml(msg.user_name || 'Participante')}</span>
                    <span class="chat-msg-time">${this.escapeHtml(timeStr)}</span>
                    ${modControls}
                </div>
                <p class="chat-msg-text">${this.escapeHtml(msg.message || '')}</p>
            </div>
        `);
        feed.scrollTop = feed.scrollHeight;
    },

    async deleteChatMessage(messageId) {
        if (!confirm('🚨 ¿Borrar este mensaje?')) return;
        try {
            await this.supabase.from('live_chat_messages').delete().eq('id', messageId);
            this.showToast('Mensaje eliminado del chat.', 'success');
        } catch (e) {
            console.error(e);
            this.showToast('No se pudo eliminar el mensaje.', 'error');
        }
    },

    async promoteToBluesky(messageId, authorName, text, timestamp) {
        if (!confirm('¿Enviar aporte a Bluesky?')) return;
        const msgEl = document.getElementById(`ctrl-msg-${messageId}`);
        const btnIcon = msgEl ? msgEl.querySelector('.fa-bluesky') : null;
        if (btnIcon) btnIcon.className = 'fa-solid fa-spinner fa-spin';

        try {
            const shortName = String(authorName || 'Audiencia').replace('👑', '').replace('(Organizador)', '').trim().split(' ')[0];
            const timeBadge = (timestamp && timestamp !== 'En Vivo') ? ` [${timestamp}]` : '';
            const formattedText = `🎙️: "${text}"\n— ${shortName.substring(0, 10)}${timeBadge}`;
            const { error } = await this.supabase.functions.invoke('bsky-create-reply', {
                body: {
                    replyText: formattedText,
                    parentPost: {
                        uri: this.sessionData.bsky_chat_thread_uri,
                        cid: this.sessionData.bsky_chat_thread_cid
                    }
                }
            });
            if (error) throw error;
            if (btnIcon) {
                btnIcon.className = 'fa-solid fa-check';
                btnIcon.style.color = '#10b981';
            }
            this.showToast('Aporte publicado en el hilo de Bluesky.', 'success');
        } catch (error) {
            if (btnIcon) btnIcon.className = 'fa-brands fa-bluesky';
            this.showToast('Error al publicar en Bluesky.', 'error');
        }
    },

    async loadBlueskyComments() {
        const feed = document.getElementById('bsky-monitor-feed');
        if (!feed || !this.sessionData?.bsky_chat_thread_uri) {
            if (feed) feed.innerHTML = '<p class="feed-placeholder">No hay hilo de Bluesky vinculado a esta sesión.</p>';
            return;
        }
        try {
            const { data: chatData, error } = await this.supabase.functions.invoke('bsky-get-post-thread', {
                body: { postUri: this.sessionData.bsky_chat_thread_uri }
            });
            if (error) throw error;
            feed.innerHTML = '';

            const renderMsg = (msg, isAnchor) => {
                if (!msg || !msg.author) return;
                const record = msg.record || {};
                const text = this.escapeHtml(record.text || '').replace(/\n/g, '<br>');
                const dateStr = (record.createdAt || msg.indexedAt)
                    ? new Date(record.createdAt || msg.indexedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';
                const anchorClass = isAnchor ? ' bsky-comment--anchor' : '';
                const anchorBadge = isAnchor ? '<span class="bsky-anchor-badge" title="Publicación ancla"><i class="fa-solid fa-thumbtack"></i></span>' : '';
                const fallbackAvatar = `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(msg.author.handle || msg.author.displayName || 'user')}`;
                const avatarSrc = this.escapeAttr(msg.author.avatar || fallbackAvatar);
                const authorLabel = this.escapeHtml(msg.author.displayName || msg.author.handle || 'Usuario');

                feed.insertAdjacentHTML('beforeend', `
                    <div class="bsky-comment${anchorClass}">
                        <img src="${avatarSrc}" alt="${authorLabel}">
                        <div class="bsky-comment-body">
                            <span class="bsky-author">${authorLabel} ${anchorBadge} <span class="bsky-time">${this.escapeHtml(dateStr)}</span></span>
                            <p class="bsky-text">${text}</p>
                        </div>
                    </div>
                `);
            };

            if (chatData.anchorPost) renderMsg(chatData.anchorPost, true);
            if (!chatData.messages || chatData.messages.length === 0) {
                feed.insertAdjacentHTML('beforeend', '<p class="feed-placeholder">Sin respuestas aún en el Ágora.</p>');
                return;
            }
            [...chatData.messages].reverse().forEach((msg) => renderMsg(msg, false));
        } catch (error) {
            feed.innerHTML = '<p class="feed-placeholder feed-placeholder--error">Error al cargar comentarios de Bluesky.</p>';
        }
    },

    setupEventListeners() {
        const sendBtn = document.getElementById('btn-send-control-chat');
        const chatInput = document.getElementById('control-chat-input');
        const emojiBtn = document.getElementById('btn-emoji-control');
        const emojiPicker = document.getElementById('emoji-picker-container-control');
        const chatFeed = document.getElementById('control-chat-feed');

        sendBtn?.addEventListener('click', () => this.sendMessage());
        chatInput?.addEventListener('keypress', (e) => { if (e.key === 'Enter') this.sendMessage(); });
        emojiBtn?.addEventListener('click', () => { emojiPicker?.classList.toggle('hidden'); });

        const pickerEl = document.querySelector('emoji-picker');
        pickerEl?.addEventListener('emoji-click', (e) => {
            if (!chatInput) return;
            chatInput.value += e.detail.unicode;
            emojiPicker?.classList.add('hidden');
            chatInput.focus();
        });

        // Delegación segura para botones de moderación en el chat
        chatFeed?.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const action = btn.dataset.action;
            const msgId = btn.dataset.msgId;
            if (action === 'delete' && msgId) {
                this.deleteChatMessage(msgId);
            } else if (action === 'promote' && msgId) {
                this.promoteToBluesky(
                    msgId,
                    btn.dataset.author || 'Audiencia',
                    btn.dataset.text || '',
                    btn.dataset.timestamp || 'En Vivo'
                );
            }
        });
    },

    async setupPollSystem() {
        const pollToggleBtn = document.getElementById('poll-toggle-btn');
        const pollContent = document.getElementById('poll-collapsible-content');
        const pollChevron = document.getElementById('poll-chevron');

        const togglePoll = () => {
            if (!pollContent) return;
            const isHidden = pollContent.classList.toggle('hidden');
            if (pollChevron) pollChevron.style.transform = isHidden ? 'rotate(0deg)' : 'rotate(180deg)';
            if (pollToggleBtn) pollToggleBtn.setAttribute('aria-expanded', String(!isHidden));
        };

        if (pollToggleBtn) {
            pollToggleBtn.addEventListener('click', togglePoll);
            pollToggleBtn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    togglePoll();
                }
            });
        }

        const btnLaunch = document.getElementById('btn-launch-poll');
        const btnClose = document.getElementById('btn-close-poll');

        const { data: votes } = await this.supabase.from('poll_votes').select('emoji').eq('session_id', this.sessionId);
        if (votes) votes.forEach((v) => { this.pollCounts[v.emoji] = (this.pollCounts[v.emoji] || 0) + 1; });

        this.renderPollControlUI(this.sessionData.poll_status, this.sessionData.active_emojis);

        btnLaunch?.addEventListener('click', async () => {
            const rawInput = document.getElementById('poll-emojis-input')?.value || '';
            const emojis = rawInput.split(',').map((e) => e.trim()).filter((e) => e).slice(0, 4);
            if (emojis.length === 0) {
                this.showToast('Ingresa al menos 1 emoji separado por coma.', 'error');
                return;
            }

            btnLaunch.disabled = true;
            btnLaunch.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Iniciando...';
            await this.supabase.from('sessions').update({
                poll_status: 'abierto',
                active_emojis: emojis,
                poll_question: document.getElementById('poll-question-input')?.value.trim() || ''
            }).eq('id', this.sessionId);
            this.renderPollControlUI('abierto', emojis);
            this.showToast('Encuesta en vivo activada en el Ágora.', 'success');
        });

        btnClose?.addEventListener('click', async () => {
            btnClose.disabled = true;
            await this.supabase.from('sessions').update({ poll_status: 'cerrado' }).eq('id', this.sessionId);
            this.renderPollControlUI('cerrado', []);
            this.showToast('Encuesta cerrada.', 'success');
        });

        this.supabase.channel('control-poll-votes')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'poll_votes', filter: `session_id=eq.${this.sessionId}` }, (p) => {
                this.pollCounts[p.new.emoji] = (this.pollCounts[p.new.emoji] || 0) + 1;
                this.updatePollCountersUI(this.sessionData.active_emojis);
            }).subscribe();
    },

    renderPollControlUI(status, emojis) {
        this.sessionData.poll_status = status;
        this.sessionData.active_emojis = emojis || [];
        const setupArea = document.getElementById('poll-setup-area');
        const resultsArea = document.getElementById('poll-results-area');
        const indicator = document.getElementById('poll-status-indicator');
        const btnLaunch = document.getElementById('btn-launch-poll');
        const btnClose = document.getElementById('btn-close-poll');

        if (status === 'abierto') {
            setupArea?.classList.add('hidden');
            resultsArea?.classList.remove('hidden');
            if (indicator) {
                indicator.className = 'badge-mini status-live';
                indicator.textContent = 'Activa';
            }
            this.updatePollCountersUI(emojis);
        } else {
            setupArea?.classList.remove('hidden');
            resultsArea?.classList.add('hidden');
            if (indicator) {
                indicator.className = 'badge-mini status-waiting';
                indicator.textContent = 'Cerrada';
            }
            if (btnLaunch) {
                btnLaunch.disabled = false;
                btnLaunch.innerHTML = '<i class="fa-solid fa-bolt"></i> Iniciar Encuesta';
            }
        }
        if (btnClose) btnClose.disabled = false;
    },

    updatePollCountersUI(emojis) {
        const container = document.getElementById('poll-counters');
        if (!container) return;
        container.innerHTML = (emojis || []).map((emj) => `
            <div class="poll-counter-item">
                <span class="poll-counter-emoji">${this.escapeHtml(emj)}</span>
                <span class="poll-counter-value">${this.pollCounts[emj] || 0}</span>
            </div>
        `).join('');
    },

    generateOBSCollection(session, obsUrl) {
        if (!obsUrl) {
            this.showToast('El enlace de OBS no está disponible.', 'error');
            return;
        }
        const safeTitle = (session.session_title || 'Evento').replace(/[^a-z0-9]/gi, '_').toLowerCase();

        const obsJson = {
            current_scene: 'EPT Live',
            name: `EPT_${safeTitle}`,
            sources: [{ name: 'Cámara EPT Live', settings: { url: obsUrl, width: 1920, height: 1080, reroute_audio: true } }]
        };
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(obsJson));
        const downloadAnchorNode = document.createElement('a');
        downloadAnchorNode.setAttribute('href', dataStr);
        downloadAnchorNode.setAttribute('download', `OBS_${safeTitle}.json`);
        document.body.appendChild(downloadAnchorNode);
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
        this.showToast('Colección de escenas OBS descargada.', 'success');
    }
};

window.ControlRoom = ControlRoom;
document.addEventListener('DOMContentLoaded', () => ControlRoom.init());
