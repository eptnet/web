const NoocRoom = {
    supabase: null,
    currentCourse: null,
    activeLesson: null,
    completedLessons: [],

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

    ensureCredentiallessIframe(html) {
        return String(html || '').replace(/<iframe\b([^>]*)>/gi, (m, attrs) => {
            return /\bcredentialless\b/i.test(attrs) ? m : `<iframe credentialless="true"${attrs}>`;
        });
    },

    toYoutubeEmbedUrl(rawUrl) {
        const url = String(rawUrl || '').trim();
        if (!url) return '';
        if (url.includes('youtube.com/embed/')) return url;
        const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/);
        if (shortMatch) return `https://www.youtube.com/embed/${shortMatch[1]}`;
        const watchMatch = url.match(/[?&]v=([a-zA-Z0-9_-]+)/);
        if (watchMatch) return `https://www.youtube.com/embed/${watchMatch[1]}`;
        return url;
    },

    setupThemeToggle() {
        const syncIcons = () => {
            const isDark = document.body.classList.contains('dark-theme');
            const iconClass = `fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
            [document.getElementById('btn-nooc-theme-toggle'), document.getElementById('btn-nooc-theme-mobile')].forEach((btn) => {
                if (!btn) return;
                const icon = btn.querySelector('i');
                if (icon) icon.className = iconClass;
            });
        };

        const toggle = () => {
            const nextDark = !document.body.classList.contains('dark-theme');
            document.documentElement.classList.toggle('dark-theme', nextDark);
            document.body.classList.toggle('dark-theme', nextDark);
            document.documentElement.setAttribute('data-theme', nextDark ? 'dark' : 'light');
            localStorage.setItem('theme', nextDark ? 'dark' : 'light');
            syncIcons();
        };

        syncIcons();
        document.getElementById('btn-nooc-theme-toggle')?.addEventListener('click', toggle);
        document.getElementById('btn-nooc-theme-mobile')?.addEventListener('click', toggle);
    },

    init() {
        this.setupThemeToggle();

        document.addEventListener('mainReady', async () => {
            const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
            const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
            this.supabase = window.supabaseClient || (window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));

            // --- 1. CAPTURA DEL CALLBACK DE BLUESKY OAUTH ---
            const urlParams = new URLSearchParams(window.location.search);
            const code = urlParams.get('code');
            const state = urlParams.get('state');

            if (code && state) {
                const cleanUrl = window.location.pathname + '?c=' + urlParams.get('c');
                window.history.replaceState({}, document.title, cleanUrl);

                this.supabase.functions.invoke('bsky-oauth-callback', {
                    body: { code: code, state: state, redirect_uri: window.location.origin + window.location.pathname + '?c=' + urlParams.get('c') }
                }).then(async ({ error }) => {
                    if (!error) {
                        const { data: { session } } = await this.supabase.auth.getSession();
                        if (session) {
                            const { data: profile } = await this.supabase.from('profiles').select('xp_total').eq('id', session.user.id).maybeSingle();
                            const newXp = (profile?.xp_total || 0) + 70;
                            await this.supabase.from('profiles').update({ xp_total: newXp }).eq('id', session.user.id);
                        }
                        alert('¡Identidad verificada! Has ganado +70 XP y ya puedes participar.');
                        window.location.reload();
                    }
                });
            }

            // --- 2. GUARDIÁN DE SESIÓN DEL AULA ---
            const { data: { session } } = await this.supabase.auth.getSession();
            if (session) {
                this.user = session.user;

                const { data: bsky } = await this.supabase.from('bsky_credentials').select('handle').eq('user_id', session.user.id).maybeSingle();
                if (!bsky) {
                    window.location.href = '/edu/';
                    return;
                }

                const { data: profile } = await this.supabase.from('profiles').select('display_name, username, avatar_url, xp_total').eq('id', session.user.id).maybeSingle();
                if (profile) {
                    document.getElementById('user-name-display').textContent = profile.display_name || profile.username || 'Investigador';
                    if (profile.avatar_url) {
                        document.getElementById('user-avatar-placeholder').innerHTML = `<img src="${this.escapeAttr(profile.avatar_url)}" alt="Avatar">`;
                    }
                    if (profile.xp_total !== undefined) document.getElementById('progress-percent').textContent = profile.xp_total + ' XP';
                }
            } else {
                window.location.href = '/edu/';
                return;
            }

            const slug = urlParams.get('c');
            if (!slug) { window.location.href = '/edu/'; return; }

            await this.loadCourseData(slug);
            this.initPlexus();
            this.setupModalListeners();
        });

        setTimeout(() => { if (!this.supabase) document.dispatchEvent(new Event('mainReady')); }, 250);
    },

    getSimpleRank(xp) {
        if (xp < 30) return 'Recluta';
        if (xp < 100) return 'Aprendiz';
        if (xp < 300) return 'Explorador';
        if (xp < 600) return 'Académico';
        return 'Investigador';
    },

    async updateSidebarUI() {
        if (!this.user || !this.currentCourse) return;

        const { data: profile } = await this.supabase.from('profiles').select('xp_total, display_name, username, avatar_url').eq('id', this.user.id).maybeSingle();
        const currentXP = profile?.xp_total || 0;
        const rank = this.getSimpleRank(currentXP);

        let totalCourseXP = 0;
        this.currentCourse.nooc_modules.forEach((m) => {
            m.nooc_lessons.forEach((l) => { totalCourseXP += (l.xp_reward || 20); });
        });

        const { data: progressList } = await this.supabase.from('nooc_progress').select('lesson_id').eq('user_id', this.user.id);
        const completedIds = progressList ? progressList.map((p) => p.lesson_id) : [];
        this.completedLessons = completedIds;

        let completedCourseXP = 0;
        this.currentCourse.nooc_modules.forEach((m) => {
            m.nooc_lessons.forEach((l) => {
                if (completedIds.includes(l.id)) completedCourseXP += (l.xp_reward || 20);
            });
        });

        document.getElementById('user-name-display').textContent = profile?.display_name || profile?.username || 'Investigador';
        if (profile?.avatar_url) {
            document.getElementById('user-avatar-placeholder').innerHTML = `<img src="${this.escapeAttr(profile.avatar_url)}" alt="Avatar">`;
        }

        document.getElementById('user-rank').textContent = rank.toUpperCase();

        const progressPercent = totalCourseXP > 0 ? Math.round((completedCourseXP / totalCourseXP) * 100) : 0;
        const xpDisplay = document.getElementById('progress-percent');
        const progressBar = document.getElementById('course-progress-fill');

        if (progressBar) progressBar.style.width = `${progressPercent}%`;
        if (xpDisplay) xpDisplay.innerHTML = `${progressPercent}% <span class="xp-inline-pill">(${currentXP} XP)</span>`;
    },

    toggleMobileMenu(forceClose = false) {
        const nav = document.getElementById('sidebar-nav');
        const overlay = document.getElementById('mobile-overlay');
        if (!nav || !overlay) return;

        if (forceClose) {
            nav.classList.remove('open');
            overlay.classList.remove('active');
            if (!document.getElementById('lesson-modal').classList.contains('active')) {
                document.body.style.overflow = '';
            }
            return;
        }

        nav.classList.toggle('open');
        overlay.classList.toggle('active');
        document.body.style.overflow = nav.classList.contains('open') ? 'hidden' : '';
    },

    async loadCourseData(slug) {
        try {
            const { data, error } = await this.supabase
                .from('nooc_courses')
                .select(`*, nooc_modules(*, nooc_lessons(*))`)
                .eq('slug', slug)
                .maybeSingle();

            if (error || !data) throw error || new Error('Curso no encontrado.');
            this.currentCourse = data;
            this.currentCourse.nooc_modules.sort((a, b) => a.order_index - b.order_index);

            document.title = `${data.title || 'Aula Virtual'} | EPT Edu`;

            await this.updateSidebarUI();
            this.renderSidebar();
            this.showView('start');
        } catch (err) {
            console.error('Error cargando curso:', err);
            document.getElementById('content-display').innerHTML = '<p class="feed-error-note">Error al cargar el curso.</p>';
        }
    },

    renderSidebar() {
        const list = document.getElementById('modules-nav-list');
        if (!list) return;
        let html = '';

        if (this.currentCourse.enable_live_room) {
            html += `
                <div class="module-group module-group--live">
                    <button type="button" id="btn-nav-meet" class="menu-item menu-item--live-room module-title" onclick="NoocRoom.showView('meet')">
                        <i class="fa-solid fa-video"></i> Aula en Vivo 24/7
                    </button>
                </div>
            `;
        }

        html += this.currentCourse.nooc_modules.map((mod, index) => `
            <div class="module-group" id="nav-mod-${this.escapeAttr(mod.id)}">
                <button type="button" class="menu-item module-title" onclick="NoocRoom.toggleModule('${this.escapeAttr(mod.id)}')">
                    <i class="fa-solid fa-layer-group"></i>
                    <span>0${index + 1}. ${this.escapeHtml(mod.title)}</span>
                    <i class="fa-solid fa-chevron-down accordion-icon"></i>
                </button>
                <div class="lessons-sub-list">
                    ${(mod.nooc_lessons || []).sort((a, b) => a.order_index - b.order_index).map((les) => `
                        <button type="button" class="menu-item lesson-link" onclick="NoocRoom.openLessonModal('${this.escapeAttr(les.id)}')">
                            <i class="${les.content_type === 'video' ? 'fa-solid fa-play' : les.content_type === 'iframe' ? 'fa-solid fa-code' : les.content_type === 'masterclass' ? 'fa-solid fa-calendar-check' : 'fa-solid fa-file-lines'}"></i>
                            <span>${this.escapeHtml(les.title)}</span>
                        </button>
                    `).join('')}
                </div>
            </div>
        `).join('');

        list.innerHTML = html;
    },

    toggleModule(moduleId) {
        document.querySelectorAll('.module-group').forEach((group) => {
            if (group.id === `nav-mod-${moduleId}`) group.classList.add('active');
            else group.classList.remove('active');
        });
        this.showView('module', moduleId);
    },

    async showView(view, payload = null) {
        document.querySelectorAll('.menu-item').forEach((btn) => btn.classList.remove('active-main'));
        const stage = document.getElementById('content-display');

        if (view === 'start') {
            document.getElementById('btn-nav-inicio')?.classList.add('active-main');
            this.toggleMobileMenu(true);

            const coverSrc = this.escapeAttr(this.currentCourse.thumbnail_url || 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg');
            stage.innerHTML = `
                <div class="course-intro bento-card glow-hover">
                    <img src="${coverSrc}" alt="${this.escapeAttr(this.currentCourse.title)}" class="course-intro-cover">
                    <span class="rank-tag rank-tag--accent">Vista General</span>
                    <h1>${this.escapeHtml(this.currentCourse.title)}</h1>
                    <p class="course-intro__desc">${this.escapeHtml(this.currentCourse.description || 'Selecciona un módulo en el plan de estudios para comenzar tu aprendizaje.')}</p>
                </div>
            `;
        } else if (view === 'feed') {
            document.getElementById('btn-nav-feed')?.classList.add('active-main');
            this.toggleMobileMenu(true);

            stage.innerHTML = `
                <div class="bento-card glow-hover">
                    <h2 class="nooc-section-title" style="margin-top:0;"><i class="fa-solid fa-users-rays"></i> Comunidad del Curso</h2>
                    <p class="nooc-muted-lead">Preséntate, comparte tus avances y debate con otros investigadores inscritos en este programa.</p>

                    <div class="organic-feed-box">
                        <div class="feed-composer">
                            <div class="avatar-sm"><i class="fa-solid fa-user"></i></div>
                            <input type="text" id="course-feed-input" placeholder="Comparte un hallazgo o duda con la clase..." class="feed-input">
                            <button type="button" class="btn-action btn-action--compact" onclick="NoocRoom.postComment('course-feed-input', '${this.escapeAttr(this.currentCourse.bsky_uri)}', '${this.escapeAttr(this.currentCourse.bsky_cid)}', 'organic-feed-stream')"><i class="fa-solid fa-paper-plane"></i></button>
                        </div>

                        <div id="organic-feed-stream" class="feed-stream">
                            <p class="feed-empty-note"><i class="fa-solid fa-circle-notch fa-spin"></i> Sincronizando red...</p>
                        </div>
                    </div>
                </div>
            `;
            if (this.currentCourse.bsky_uri) this.loadCommunityFeed(this.currentCourse.bsky_uri, 'organic-feed-stream');
            else {
                const stream = document.getElementById('organic-feed-stream');
                if (stream) stream.innerHTML = '<p class="feed-empty-note">Este curso aún no tiene hilo comunitario publicado.</p>';
            }

        } else if (view === 'meet') {
            document.querySelectorAll('.menu-item').forEach((btn) => btn.classList.remove('active-main'));
            document.getElementById('btn-nav-meet')?.classList.add('active-main');
            this.toggleMobileMenu(true);

            const roomName = `ept_aula_${this.currentCourse.slug.replace(/[^a-zA-Z0-9]/g, '_')}`;

            stage.innerHTML = `
                <div class="module-stage-header">
                    <span class="rank-tag rank-tag--live"><i class="fa-solid fa-tower-broadcast"></i> En Directo</span>
                    <h2>Aula Virtual Abierta</h2>
                    <p class="nooc-muted-lead" style="margin-bottom: 1rem;">Únete a la sala para debatir en vivo con otros investigadores de este curso. Permite el acceso a tu cámara y micrófono.</p>
                </div>

                <div class="bento-card live-embed-frame">
                    <iframe
                        credentialless="true"
                        allow="camera; microphone; fullscreen; display-capture; autoplay"
                        src="https://vdo.ninja/?room=${encodeURIComponent(roomName)}&meshcast&chat&autostart&webcam&screensharebutton&sl&l&avatar">
                    </iframe>
                </div>
            `;

        } else if (view === 'module') {
            const mod = this.currentCourse.nooc_modules.find((m) => String(m.id) === String(payload));
            if (!mod) return;

            let cardsHtml = (mod.nooc_lessons || []).sort((a, b) => a.order_index - b.order_index).map((les, i) => `
                <div class="lesson-wide-card glow-hover" onclick="NoocRoom.openLessonModal('${this.escapeAttr(les.id)}')">
                    <div class="lesson-card-icon">
                        <i class="${les.content_type === 'video' ? 'fa-solid fa-play' : les.content_type === 'iframe' ? 'fa-solid fa-laptop-code' : les.content_type === 'masterclass' ? 'fa-solid fa-ticket' : 'fa-solid fa-book-open'}"></i>
                    </div>
                    <div class="lesson-card-info">
                        <span class="lesson-num">Lección 0${i + 1}</span>
                        <h3>${this.escapeHtml(les.title)}</h3>
                    </div>
                    <div class="lesson-card-meta">
                        <span class="xp-reward">+${les.xp_reward || 20} XP</span>
                        <button type="button" class="btn-start-lesson" aria-label="Abrir lección"><i class="fa-solid fa-arrow-right"></i></button>
                    </div>
                </div>
            `).join('');

            if (!mod.nooc_lessons || mod.nooc_lessons.length === 0) {
                cardsHtml = '<p class="feed-empty-note">Pronto se añadirán lecciones a este módulo.</p>';
            }

            stage.innerHTML = `
                <div class="module-stage-header">
                    <span class="rank-tag">Módulo Activo</span>
                    <h2>${this.escapeHtml(mod.title)}</h2>
                </div>
                <div class="lesson-cards-container">
                    ${cardsHtml}
                </div>
            `;
        } else if (view === 'cert') {
            document.getElementById('btn-nav-cert')?.classList.add('active-main');
            this.toggleMobileMenu(true);

            stage.innerHTML = '<div class="bento-card cert-panel"><i class="fa-solid fa-spinner fa-spin fa-2x"></i><p class="nooc-muted-lead" style="margin-top:0.75rem;">Verificando expediente académico...</p></div>';

            let totalCourseXP = 0;
            let completedCourseXP = 0;
            const completedIds = this.completedLessons || [];

            this.currentCourse.nooc_modules.forEach((m) => m.nooc_lessons.forEach((l) => {
                totalCourseXP += (l.xp_reward || 20);
                if (completedIds.includes(l.id)) completedCourseXP += (l.xp_reward || 20);
            }));
            const progressPercent = totalCourseXP > 0 ? Math.round((completedCourseXP / totalCourseXP) * 100) : 0;

            const { data: cert } = await this.supabase
                .from('nooc_certificates')
                .select('*')
                .eq('user_id', this.user.id)
                .eq('course_id', this.currentCourse.id)
                .maybeSingle();

            if (cert) {
                let instructorName = 'Comité Académico EPT';
                try {
                    if (this.currentCourse.created_by) {
                        const { data: inst } = await this.supabase.from('profiles').select('display_name, username').eq('id', this.currentCourse.created_by).maybeSingle();
                        if (inst) instructorName = inst.display_name || inst.username || instructorName;
                    }
                } catch (e) { console.warn('No se pudo obtener al profesor'); }

                stage.innerHTML = `
                    <div class="bento-card cert-panel">
                        <h2 class="nooc-section-title" style="color: var(--ept-success); margin: 0 0 0.5rem;"><i class="fa-solid fa-award"></i> ¡Felicidades!</h2>
                        <p class="nooc-muted-lead" style="margin-bottom: 1.5rem;">Has completado este curso y tu certificado digital ha sido emitido.</p>

                        <div class="cert-canvas-wrap">
                            <canvas id="certificate-canvas"></canvas>
                        </div>

                        <div class="cert-actions-row">
                            <button type="button" onclick="NoocRoom.downloadCertificate()" class="btn-action"><i class="fa-solid fa-download"></i> Descargar Alta Calidad</button>
                            <a href="https://bsky.app/intent/compose?text=¡Acabo%20de%20certificarme%20en%20%22${encodeURIComponent(this.currentCourse.title)}%22%20en%20el%20Campus%20de%20Epistecnolog%C3%ADa!%20%F0%9F%8E%93%E2%9A%A1%20M%C3%ADralo%20aqu%C3%AD%3A%20${encodeURIComponent(window.location.origin + '/edu/nooc.html?c=' + this.currentCourse.slug)}" target="_blank" rel="noopener noreferrer" class="btn-action btn-action--bsky"><i class="fa-brands fa-bluesky"></i> Compartir Logro</a>
                        </div>
                    </div>
                `;

                const safeHash = cert.certificate_hash || cert.hash_code;
                const safeDate = cert.created_at || cert.issue_date;
                const shouldDownload = payload && payload.autoDownload;

                setTimeout(() => {
                    this.drawCertificateCanvas(cert.legal_name, safeHash, safeDate, instructorName, shouldDownload);
                }, 200);

            } else if (progressPercent >= 100) {
                stage.innerHTML = `
                    <div class="bento-card cert-panel">
                        <i class="fa-solid fa-award" style="font-size: 3.5rem; color: var(--ept-warning); margin-bottom: 1rem;"></i>
                        <h2 class="nooc-section-title" style="margin: 0 0 0.75rem;">¡Curso Completado!</h2>
                        <p class="nooc-muted-lead" style="max-width: 560px; margin: 0 auto 1.5rem;">
                            Has superado todas las lecciones. Estás listo para emitir tu certificado validado en la red.
                        </p>
                        <button type="button" onclick="NoocRoom.openCertificateModal()" class="btn-action btn-action--success">
                            <i class="fa-solid fa-file-signature"></i> Emitir Certificado Ahora
                        </button>
                    </div>
                `;
            } else {
                stage.innerHTML = `
                    <div class="bento-card cert-panel">
                        <i class="fa-solid fa-award" style="font-size: 3.5rem; color: var(--ept-accent); margin-bottom: 1rem; opacity: 0.65;"></i>
                        <h2 class="nooc-section-title" style="margin: 0 0 0.75rem;">Certificación EPT</h2>
                        <p class="nooc-muted-lead" style="max-width: 560px; margin: 0 auto 1.5rem;">
                            Completa todos los módulos y participa en la comunidad para desbloquear tu certificado.
                        </p>
                        <div class="progress-bar-container" style="max-width: 400px; margin: 0 auto 0.65rem; height: 12px;">
                            <div class="progress-bar-fill" style="width: ${progressPercent}%;"></div>
                        </div>
                        <p class="feed-empty-note" style="margin-bottom: 1.25rem;">${progressPercent}% Completado</p>
                        <button type="button" class="btn-action" disabled><i class="fa-solid fa-lock"></i> Completar al 100% para reclamar</button>
                    </div>
                `;
            }
        }
    },

    openLessonModal(lessonId) {
        let lesson = null;
        this.currentCourse.nooc_modules.forEach((m) => {
            const found = m.nooc_lessons.find((l) => String(l.id) === String(lessonId));
            if (found) lesson = found;
        });
        if (!lesson) return;

        this.toggleMobileMenu(true);

        const modal = document.getElementById('lesson-modal');
        const contentArea = document.getElementById('lesson-modal-content');

        let mediaHtml = '';
        if (lesson.content_type === 'video') {
            const videoUrl = this.toYoutubeEmbedUrl(lesson.content_payload);
            mediaHtml = `<div class="modal-media-wrapper"><iframe src="${this.escapeAttr(videoUrl)}" credentialless="true" frameborder="0" allowfullscreen></iframe></div>`;
        } else if (lesson.content_type === 'iframe') {
            const safeIframeHtml = this.ensureCredentiallessIframe(lesson.content_payload);
            mediaHtml = `<div class="modal-media-wrapper">${safeIframeHtml}</div>`;
        } else if (lesson.content_type === 'masterclass') {
            const mc = lesson.content_payload || {};
            mediaHtml = `
                <div class="bento-card masterclass-boarding-card">
                    <i class="fa-solid fa-calendar-check masterclass-boarding-card__icon"></i>
                    <h2 class="nooc-section-title" style="margin: 0 0 0.4rem;">Clase Sincrónica Programada</h2>
                    <div class="masterclass-meta-row">
                        <span class="masterclass-pill"><i class="fa-regular fa-calendar"></i> ${this.escapeHtml(mc.date || 'Por definir')}</span>
                        <span class="masterclass-pill"><i class="fa-regular fa-clock"></i> ${this.escapeHtml(mc.time || 'Por definir')} hrs</span>
                    </div>
                    <a href="${this.escapeAttr(mc.url || '#')}" target="_blank" rel="noopener noreferrer" class="btn-action btn-action--success">
                        <i class="fa-solid fa-video"></i> Entrar a la Masterclass
                    </a>
                    <p class="masterclass-hint">El enlace se abrirá en una nueva pestaña segura para no perder tu sesión en el Campus.</p>
                </div>
            `;
        }

        let textHtml = '';
        if (lesson.content_type === 'texto' && lesson.content_payload && Array.isArray(lesson.content_payload.blocks)) {
            textHtml = lesson.content_payload.blocks.map((b) => {
                if (b.type === 'paragraph') return `<p>${b.data?.text || ''}</p>`;
                if (b.type === 'header') {
                    const lvl = Math.min(4, Math.max(2, Number(b.data?.level) || 2));
                    return `<h${lvl}>${b.data?.text || ''}</h${lvl}>`;
                }
                if (b.type === 'list' && Array.isArray(b.data?.items)) {
                    const listTag = b.data.style === 'ordered' ? 'ol' : 'ul';
                    return `<${listTag}>${b.data.items.map((item) => `<li>${typeof item === 'object' ? (item.content || '') : item}</li>`).join('')}</${listTag}>`;
                }
                if (b.type === 'image' && b.data?.file?.url) {
                    const cap = b.data.caption ? `<figcaption>${this.escapeHtml(b.data.caption)}</figcaption>` : '';
                    return `<figure><img src="${this.escapeAttr(b.data.file.url)}" alt="${this.escapeAttr(b.data.caption || 'Imagen de lección')}" loading="lazy">${cap}</figure>`;
                }
                if (b.type === 'raw' && b.data?.html) {
                    return this.ensureCredentiallessIframe(b.data.html);
                }
                return '';
            }).join('');
        }

        contentArea.innerHTML = `
            <div class="modal-lesson-header">
                <span class="xp-reward">+${lesson.xp_reward || 20} XP</span>
                <h1>${this.escapeHtml(lesson.title)}</h1>
            </div>

            ${mediaHtml}

            <div class="lesson-text-body prose">
                ${textHtml}
            </div>

            <hr class="lesson-divider">

            <div class="organic-feed-box organic-feed-box--inline">
                <h3 class="nooc-section-title" style="margin-top:0;"><i class="fa-solid fa-comments"></i> Debate de la Lección</h3>
                <div class="feed-composer">
                    <input type="text" id="lesson-feed-input" placeholder="¿Qué aprendiste aquí? Añade tus notas..." class="feed-input">
                    <button type="button" class="btn-action btn-action--compact" onclick="NoocRoom.postComment('lesson-feed-input', '${this.escapeAttr(lesson.bsky_uri)}', '${this.escapeAttr(lesson.bsky_cid)}', 'lesson-comments-stream')"><i class="fa-solid fa-paper-plane"></i></button>
                </div>

                <div id="lesson-comments-stream" class="feed-stream">
                     <p class="feed-empty-note"><i class="fa-solid fa-circle-notch fa-spin"></i> Cargando debate...</p>
                </div>
            </div>
        `;

        this.activeLesson = lesson;
        const completeBtn = document.querySelector('.modal-footer-bar .btn-action');

        if (completeBtn) {
            if (this.completedLessons && this.completedLessons.includes(lesson.id)) {
                completeBtn.disabled = true;
                completeBtn.style.opacity = '1';
                completeBtn.style.background = 'var(--ept-success, #059669)';
                completeBtn.style.cursor = 'default';
                completeBtn.innerHTML = '<i class="fa-solid fa-check-double"></i> Lección Superada';
                completeBtn.onclick = null;
            } else {
                completeBtn.disabled = true;
                completeBtn.style.opacity = '0.55';
                completeBtn.style.background = 'var(--ept-text-muted, #6e6b65)';
                completeBtn.style.cursor = 'not-allowed';
                completeBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Aporta al debate para completar (+20 XP)';
                completeBtn.onclick = () => this.completeLesson();
            }
        }

        modal.classList.add('active');
        document.body.style.overflow = 'hidden';

        if (lesson.bsky_uri) {
            this.loadCommunityFeed(lesson.bsky_uri, 'lesson-comments-stream');
        } else {
            const stream = document.getElementById('lesson-comments-stream');
            if (stream) stream.innerHTML = '<p class="feed-empty-note">Esta lección aún no tiene hilo de debate vinculado.</p>';
        }
    },

    closeLessonModal() {
        document.getElementById('lesson-modal')?.classList.remove('active');
        const content = document.getElementById('lesson-modal-content');
        if (content) content.innerHTML = '';
        document.body.style.overflow = '';
    },

    async completeLesson() {
        if (!this.activeLesson || !this.user) return;
        const btn = document.querySelector('.modal-footer-bar .btn-action');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Registrando progreso...';

        try {
            const { error } = await this.supabase.from('nooc_progress').insert([{
                user_id: this.user.id,
                lesson_id: this.activeLesson.id
            }]);

            if (error && error.code !== '23505') throw error;

            if (!error) {
                const { data: profile } = await this.supabase.from('profiles').select('xp_total').eq('id', this.user.id).maybeSingle();
                const newXp = (profile?.xp_total || 0) + (this.activeLesson.xp_reward || 20);
                await this.supabase.from('profiles').update({ xp_total: newXp }).eq('id', this.user.id);
                await this.updateSidebarUI();
                const xpDisplay = document.getElementById('progress-percent');
                if (xpDisplay) xpDisplay.textContent = newXp + ' XP';
            }

            this.closeLessonModal();
            alert(`¡Lección completada! Has ganado +${this.activeLesson.xp_reward || 20} XP. Sigue así.`);

        } catch (err) {
            console.error(err);
            alert('Hubo un problema al registrar tu progreso.');
            btn.disabled = false;
            btn.innerHTML = 'Reintentar';
        }
    },

    setupModalListeners() {
        document.getElementById('close-modal-btn')?.addEventListener('click', () => this.closeLessonModal());
        document.getElementById('lesson-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'lesson-modal') this.closeLessonModal();
        });
    },

    async loadCommunityFeed(threadUri, containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        try {
            const res = await this.supabase.functions.invoke('bsky-lexicon-api', {
                body: { action: 'get_post_thread', uri: threadUri }
            });

            if (res.error) throw res.error;
            const thread = res.data.thread;

            let validReplies = [];
            if (thread && thread.replies) {
                validReplies = thread.replies.filter((reply) => {
                    return reply?.post?.author?.handle !== 'cursos.epistecnologia.com';
                });
            }

            if (validReplies.length === 0) {
                container.innerHTML = '<p class="feed-empty-note">El foro está abierto. ¡Sé el primero en compartir tu perspectiva!</p>';
                return;
            }

            let html = '';
            validReplies.forEach((reply) => {
                const post = reply.post;
                const author = post.author || {};
                const avatarSrc = this.escapeAttr(author.avatar || 'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png');
                const displayName = this.escapeHtml(author.displayName || author.handle || 'Investigador');
                const handle = this.escapeHtml(author.handle || '');
                const text = this.escapeHtml(post.record?.text || '');

                html += `
                    <div class="comment-row">
                        <img src="${avatarSrc}" alt="${this.escapeAttr(author.displayName || author.handle || 'Avatar')}" class="comment-avatar">
                        <div class="comment-body">
                            <div class="comment-author-row">
                                <strong class="comment-author-name">${displayName}</strong>
                                <span class="comment-author-handle">@${handle}</span>
                            </div>
                            <p class="comment-text">${text}</p>
                        </div>
                    </div>
                `;
            });
            container.innerHTML = html;

        } catch (err) {
            console.error('Error cargando debate:', err);
            container.innerHTML = '<p class="feed-error-note">Error de sincronización con la red académica.</p>';
        }
    },

    async postComment(inputId, parentUri, parentCid, containerId) {
        const input = document.getElementById(inputId);
        const text = input?.value.trim() || '';
        if (!text) return;

        const btn = input.nextElementSibling;
        const originalIcon = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btn.disabled = true;

        if (!parentUri || parentUri === 'undefined' || parentUri === 'null') {
            alert('⚠️ Esta lección no tiene un hilo de debate generado. Contacta al creador del curso.');

            if (containerId === 'lesson-comments-stream') {
                const completeBtn = document.querySelector('.modal-footer-bar .btn-action');
                if (completeBtn && this.activeLesson) {
                    completeBtn.disabled = false;
                    completeBtn.style.opacity = '1';
                    completeBtn.style.background = 'var(--ept-accent, #b72a1e)';
                    completeBtn.style.cursor = 'pointer';
                    completeBtn.innerHTML = `<i class="fa-solid fa-check-double"></i> Completar Lección (+${this.activeLesson.xp_reward || 20} XP)`;
                }
            }
            input.value = '';
            btn.innerHTML = originalIcon;
            btn.disabled = false;
            return;
        }

        try {
            const rootUri = this.currentCourse.bsky_uri;
            const rootCid = this.currentCourse.bsky_cid;

            const res = await this.supabase.functions.invoke('bsky-lexicon-api', {
                body: {
                    action: 'create_reply',
                    text: text,
                    replyTo: {
                        rootUri: rootUri, rootCid: rootCid,
                        parentUri: parentUri, parentCid: parentCid
                    }
                }
            });

            if (res.error) throw res.error;
            if (res.data && res.data.error) throw new Error(res.data.error);

            input.value = '';
            await this.loadCommunityFeed(parentUri, containerId);

            if (containerId === 'lesson-comments-stream') {
                const completeBtn = document.querySelector('.modal-footer-bar .btn-action');
                if (completeBtn && this.activeLesson) {
                    completeBtn.disabled = false;
                    completeBtn.style.opacity = '1';
                    completeBtn.style.background = 'var(--ept-accent, #b72a1e)';
                    completeBtn.style.cursor = 'pointer';
                    completeBtn.innerHTML = `<i class="fa-solid fa-check-double"></i> Completar Lección (+${this.activeLesson.xp_reward || 20} XP)`;
                }
            }

        } catch (err) {
            console.error('Error en postComment:', err);
            if (err.message.includes('jwt') || err.message.includes('auth') || err.message.includes('Token')) {
                alert('Tu sesión de Bluesky expiró o fue revocada. Ve al Campus para reconectar.');
            } else {
                alert('Error al publicar: ' + err.message);
            }
        } finally {
            btn.innerHTML = originalIcon;
            btn.disabled = false;
        }
    },

    initPlexus() {
        // Fondo editorial limpio: conservamos el método vacío por compatibilidad
    },

    openCertificateModal() {
        const modal = document.getElementById('lesson-modal');
        const contentArea = document.getElementById('lesson-modal-content');

        contentArea.innerHTML = `
            <div class="cert-panel">
                <i class="fa-solid fa-graduation-cap" style="font-size: 3.5rem; color: var(--ept-warning); margin-bottom: 1rem;"></i>
                <h2 class="nooc-section-title" style="font-size: 1.85rem; margin-bottom: 0.5rem;">Emisión de Certificado</h2>
                <p class="nooc-muted-lead" style="margin-bottom: 1.5rem;">
                    Tu certificado se generará y se guardará en la red académica.
                    Por favor, ingresa tus datos reales para validar tu identidad.
                </p>

                <div class="cert-form-box">
                    <label for="cert-legal-name">Nombre Legal Completo:</label>
                    <input type="text" id="cert-legal-name" class="cert-input" placeholder="Ej: Juan Pérez García">

                    <div class="cert-grid-row">
                        <div>
                            <label for="cert-dob">Fecha de Nacimiento:</label>
                            <input type="date" id="cert-dob" class="cert-input">
                        </div>
                        <div>
                            <label for="cert-location">Ciudad y País:</label>
                            <input type="text" id="cert-location" class="cert-input" placeholder="Arequipa, Perú">
                        </div>
                    </div>

                    <button type="button" id="btn-claim-submit" onclick="NoocRoom.claimCertificate()" class="btn-action btn-action--success" style="width: 100%; margin-top: 0.5rem;">
                        <i class="fa-solid fa-stamp"></i> Firmar y Enviar a WhatsApp
                    </button>
                </div>
            </div>
        `;

        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    },

    async claimCertificate() {
        const nameInput = document.getElementById('cert-legal-name').value.trim();
        const dobInput = document.getElementById('cert-dob').value;
        const locationInput = document.getElementById('cert-location').value.trim();

        if (!nameInput || !dobInput || !locationInput) {
            return alert('Por favor, completa todos los campos para poder emitir tu certificado.');
        }

        const btn = document.getElementById('btn-claim-submit');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generando expediente...';

        const hashCode = 'EPT-' + Math.random().toString(36).substr(2, 9).toUpperCase();

        try {
            const { error } = await this.supabase.from('nooc_certificates').insert([{
                user_id: this.user.id,
                course_id: this.currentCourse.id,
                legal_name: nameInput,
                certificate_hash: hashCode,
                birth_date: dobInput,
                location: locationInput
            }]);

            if (error) throw error;

            this.closeLessonModal();
            await this.showView('cert', { autoDownload: true });

            setTimeout(() => {
                const phone = '51993118573';
                const message = `🎓 *Nuevo Certificado Emitido*\n\nHola Epistecnología, acabo de culminar y generar mi certificado digital del curso *${this.currentCourse.title}*.\n\n*Mis Datos de Expediente:*\n👤 Nombre: ${nameInput}\n🎂 Nacimiento: ${dobInput}\n📍 Ubicación: ${locationInput}\n🔖 ID Validación: ${hashCode}\n\n_Adjunto a este mensaje la imagen de mi certificado descargado._`;
                window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');

                if (window.EptCampus && typeof window.EptCampus.shootConfetti === 'function') {
                    window.EptCampus.shootConfetti(2);
                }
            }, 2000);

        } catch (err) {
            console.error('Error al generar certificado:', err);
            alert('Hubo un problema de conexión con la base de datos. Detalles en consola.');
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-stamp"></i> Firmar y Enviar a WhatsApp';
        }
    },

    async drawCertificateCanvas(legalName, hashCode, dateString, instructorName, autoDownload = false) {
        const canvas = document.getElementById('certificate-canvas');
        if (!canvas) return;

        canvas.width = 1920;
        canvas.height = 1080;
        const ctx = canvas.getContext('2d');

        const safeHash = hashCode || 'EPT-PENDIENTE-VERIFICACION';
        const safeDate = dateString ? new Date(dateString) : new Date();
        const cleanDate = safeDate.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });

        const loadImage = (url) => new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
        });

        const logoEdu = await loadImage('https://cdn.img.epistecnologia.com/assets/brand/logo-edu.png');
        const logoIcon = await loadImage('https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png');

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const nodes = [];
        const numNodes = 180;
        const maxDist = 180;
        for (let i = 0; i < numNodes; i++) {
            nodes.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                r: Math.random() * 2 + 0.5
            });
        }

        for (let i = 0; i < nodes.length; i++) {
            ctx.beginPath(); ctx.arc(nodes[i].x, nodes[i].y, nodes[i].r, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'; ctx.fill();
            for (let j = i + 1; j < nodes.length; j++) {
                const dist = Math.sqrt((nodes[i].x - nodes[j].x) ** 2 + (nodes[i].y - nodes[j].y) ** 2);
                if (dist < maxDist) {
                    const opacity = (1 - dist / maxDist) * 0.25;
                    ctx.beginPath(); ctx.moveTo(nodes[i].x, nodes[i].y); ctx.lineTo(nodes[j].x, nodes[j].y);
                    ctx.strokeStyle = `rgba(255, 255, 255, ${opacity})`;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                }
            }
        }

        ctx.strokeStyle = '#b72a1e'; ctx.lineWidth = 20; ctx.strokeRect(40, 40, canvas.width - 80, canvas.height - 80);
        ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4; ctx.strokeRect(70, 70, canvas.width - 140, canvas.height - 140);

        if (logoEdu) {
            const targetWidth = 200;
            const targetHeight = (logoEdu.height / logoEdu.width) * targetWidth;
            ctx.drawImage(logoEdu, canvas.width / 2 - targetWidth / 2, 90, targetWidth, targetHeight);
        }

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';

        ctx.font = '55px "Playfair Display", Georgia, serif';
        ctx.fillText('CERTIFICADO DE FINALIZACIÓN', canvas.width / 2, 340);

        ctx.font = '32px sans-serif';
        ctx.fillStyle = '#a0aab5';
        ctx.fillText('Epistecnología otorga el presente reconocimiento a:', canvas.width / 2, 440);

        ctx.font = 'bold 85px "Playfair Display", Georgia, serif';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(String(legalName || '').toUpperCase(), canvas.width / 2, 550);

        ctx.font = '32px sans-serif';
        ctx.fillStyle = '#a0aab5';
        ctx.fillText('Por haber superado con éxito la NLE del NOOC:', canvas.width / 2, 660);

        ctx.font = 'bold 55px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(this.currentCourse.title || '').toUpperCase(), canvas.width / 2, 740);

        ctx.font = 'italic 28px sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`Diseñado e impartido por: ${instructorName}`, canvas.width / 2, 800);

        if (logoIcon) ctx.drawImage(logoIcon, canvas.width / 2 - 40, 830, 80, 80);

        ctx.font = '22px monospace';
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'left';
        ctx.fillText(`ID VALIDACIÓN: ${safeHash}`, 110, 940);
        ctx.fillText(`FECHA DE EMISIÓN: ${cleanDate}`, 110, 980);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('epistecnologia.com/edu/verificar', canvas.width - 150, 940);

        ctx.beginPath(); ctx.arc(canvas.width - 110, 932, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8'; ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('✓', canvas.width - 110, 940);

        ctx.textAlign = 'center';
        ctx.font = '18px sans-serif';
        ctx.fillStyle = '#92a2b8';
        ctx.fillText('Epistecnología, revista de divulgación científica y cultural', canvas.width / 2, 930);
        ctx.fillText('Registrada y seriada internacionalmente por la Biblioteca Nacional del Perú', canvas.width / 2, 965);
        ctx.fillText('Depósito Legal N°: 2025-10424  |  ISSN: 3119-7108 (En línea) | E360 SAC', canvas.width / 2, 1000);

        if (autoDownload) {
            setTimeout(() => this.downloadCertificate(), 500);
        }
    },

    downloadCertificate() {
        const canvas = document.getElementById('certificate-canvas');
        if (!canvas) return;

        const imageURI = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `Certificado_EPT_${this.currentCourse.slug}.png`;
        link.href = imageURI;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
};

document.addEventListener('DOMContentLoaded', () => NoocRoom.init());
