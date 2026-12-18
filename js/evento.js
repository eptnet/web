// =============================================================================
// Landing Editorial de Eventos — Epistecnología (/js/evento.js)
// - Navegación sticky dinámica conservando #nav-link-list
// - Parseo seguro YYYY-MM-DD sin corrimiento de zona horaria (-1 día)
// - Protección total contra RangeError en Google Calendar y Cuenta Regresiva
// - Orden editorial: Sobre + Ponentes -> Programa -> Sesiones LiveRoom -> CfP
// - Modal de Ponencia amplio, Modal de Ponente y Modal Post-Registro (?gracias=true)
// =============================================================================

document.addEventListener('DOMContentLoaded', () => {
    const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
    const supabase = window.supabaseClient || (window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));

    let countdownInterval = null;
    let toastTimer = null;

    function showEventToast(msg) {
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

    /**
     * Parseo seguro de fecha ISO YYYY-MM-DD en UTC sin desfase de zona horaria (-1 día).
     * Devuelve null si la fecha falta o no tiene formato válido.
     */
    function parseIsoDateSafe(dateString) {
        if (!dateString || typeof dateString !== 'string') return null;
        const match = dateString.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!match) return null;
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        const dt = new Date(Date.UTC(year, month - 1, day));
        if (Number.isNaN(dt.getTime())) return null;
        if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
        return dt;
    }

    function formatIsoDate(dateString, options) {
        const dt = parseIsoDateSafe(dateString);
        if (!dt) return '';
        return dt.toLocaleDateString('es-ES', { timeZone: 'UTC', ...options });
    }

    function normalizeTimeHHMMSS(timeStr) {
        if (!timeStr || typeof timeStr !== 'string') return null;
        const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        if (!match) return null;
        const hh = Number(match[1]);
        const mm = Number(match[2]);
        const ss = Number(match[3] || 0);
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    }

    function applySavedTheme() {
        const saved = localStorage.getItem('theme');
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        const isDark = saved ? saved === 'dark' : prefersDark;
        document.documentElement.classList.toggle('dark-theme', isDark);
        document.body.classList.toggle('dark-theme', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        syncThemeIcon();
    }

    function syncThemeIcon() {
        const btn = document.getElementById('theme-switcher-btn');
        if (!btn) return;
        const isDark = document.body.classList.contains('dark-theme');
        btn.innerHTML = isDark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    }

    function renderEmptyState(iconClass, title, message) {
        document.body.innerHTML = `
            <div class="evento-empty-page">
                <i class="${iconClass}" style="font-size: 2.8rem; color: var(--ev-accent);"></i>
                <h1>${escapeHtml(title)}</h1>
                <p style="color: var(--ev-text-secondary); max-width: 440px; margin: 0;">${escapeHtml(message)}</p>
                <a href="/" class="btn btn-primary" style="margin-top: 0.75rem;">Volver a Epistecnología</a>
            </div>
        `;
    }

    async function init() {
        applySavedTheme();

        const pathParts = window.location.pathname.split('/');
        const pathSlug = pathParts.includes('e') ? pathParts[pathParts.indexOf('e') + 1] : null;
        const urlParams = new URLSearchParams(window.location.search);
        const slug = (pathSlug || urlParams.get('slug') || '').trim();

        if (!slug) {
            renderEmptyState('fa-solid fa-calendar-xmark', 'Evento no encontrado', 'El enlace no contiene un identificador de evento válido.');
            return;
        }

        const { data: event, error } = await supabase
            .from('events')
            .select('*')
            .eq('slug', slug)
            .eq('is_public', true)
            .single();

        if (error || !event) {
            if (error?.code === 'PGRST116') {
                renderEmptyState('fa-solid fa-lock', 'Evento en borrador o privado', 'Este evento aún no está publicado públicamente.');
            } else {
                renderEmptyState('fa-solid fa-triangle-exclamation', 'No se pudo cargar el evento', 'Hubo un problema al conectar con la base de datos.');
            }
            return;
        }

        if (urlParams.has('gracias')) {
            const msg = event.registration_thank_you_message || '<p>Tu registro se completó correctamente. ¡Gracias por ser parte de este evento en Epistecnología!</p>';
            showThankYouModal(msg);
            const cleanUrl = pathSlug
                ? window.location.pathname
                : `${window.location.pathname}?slug=${encodeURIComponent(slug)}`;
            history.replaceState(null, '', cleanUrl);
        }

        let projectDoi = null;
        if (event.project_id) {
            const { data: project } = await supabase.from('projects').select('doi').eq('id', event.project_id).maybeSingle();
            if (project?.doi) projectDoi = project.doi;
        }

        const { data: editions } = await supabase.from('event_editions').select('*').eq('event_id', event.id);
        const sortedEditions = (editions || []).slice().sort((a, b) => {
            const da = parseIsoDateSafe(a.start_date)?.getTime() || 0;
            const db = parseIsoDateSafe(b.start_date)?.getTime() || 0;
            return db - da;
        });

        const urlEditionId = urlParams.get('edition');
        let currentEdition = sortedEditions[0] || null;
        if (urlEditionId) {
            const found = sortedEditions.find((e) => String(e.id) === String(urlEditionId));
            if (found) currentEdition = found;
        }

        if (sortedEditions.length > 1 && currentEdition) {
            const selectorContainer = document.getElementById('edition-selector-container');
            const selector = document.getElementById('edition-selector');
            if (selectorContainer && selector) {
                selectorContainer.style.display = 'inline-flex';
                selector.innerHTML = sortedEditions.map((ed) =>
                    `<option value="${escapeHtml(ed.id)}" ${ed.id === currentEdition.id ? 'selected' : ''}>${escapeHtml(ed.edition_name)}</option>`
                ).join('');
                selector.addEventListener('change', (e) => {
                    const url = new URL(window.location.href);
                    url.searchParams.set('edition', e.target.value);
                    window.location.href = url.toString();
                });
            }
        }

        let liveRoomSessions = [];
        if (currentEdition && Array.isArray(currentEdition.selected_sessions) && currentEdition.selected_sessions.length > 0) {
            const { data: selectedSessionsData } = await supabase
                .from('sessions')
                .select('*')
                .in('id', currentEdition.selected_sessions);
            liveRoomSessions = selectedSessionsData || [];
        }

        const navItems = [];

        renderCover(event, currentEdition, projectDoi);

        const hasAbout = renderAbout(event.main_content);
        if (hasAbout) navItems.push({ href: '#about-section', label: 'Sobre el Evento' });

        const hasSpeakers = renderSpeakers(currentEdition?.speakers);
        if (hasSpeakers) navItems.push({ href: '#speakers-section', label: 'Ponentes' });

        // Ajustar proporción 2 columnas (Sobre + Ponentes) o 12 columnas si solo hay uno
        const aboutEl = document.getElementById('about-section');
        const speakersEl = document.getElementById('speakers-section');
        if (hasAbout && !hasSpeakers && aboutEl) {
            aboutEl.classList.remove('span-7');
            aboutEl.classList.add('span-12');
        } else if (!hasAbout && hasSpeakers && speakersEl) {
            speakersEl.classList.remove('span-5');
            speakersEl.classList.add('span-12');
        }

        const hasProgram = renderProgram(currentEdition?.program, currentEdition?.speakers);
        if (hasProgram) navItems.push({ href: '#program-section', label: 'Programa' });

        const hasSessions = renderLiveRoomSessions(liveRoomSessions);
        if (hasSessions) navItems.push({ href: '#liveroom-sessions-section', label: 'Sesiones Live' });

        const hasCfp = renderCallForPapers(event.main_content);
        if (hasCfp) navItems.push({ href: '#call-for-papers-section', label: 'Call for Papers' });

        if (sortedEditions.length > 1) {
            renderEditionsArchive(sortedEditions, currentEdition?.id);
            navItems.push({ href: '#editions-archive-section', label: 'Ediciones' });
        }

        renderDynamicNav(navItems);
        setupScrollAnimations();
        setupEventListeners();
        setupStickyNav();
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
            .map((item) => `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a></li>`)
            .join('');
    }

    function renderCover(event, edition, projectDoi) {
        const title = event.title || 'Evento Epistecnología';
        const plainAbout = (event.main_content?.about || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        const ogImage = event.main_content?.seo?.imageUrl || event.cover_url || 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg';

        document.title = `${title} — Epistecnología`;
        document.getElementById('og-title')?.setAttribute('content', title);
        document.getElementById('og-description')?.setAttribute('content', plainAbout.substring(0, 160) || 'Evento oficial en Epistecnología.');
        document.getElementById('og-image')?.setAttribute('content', ogImage);
        document.getElementById('og-url')?.setAttribute('content', window.location.href);

        document.getElementById('nav-event-title').textContent = title;
        document.getElementById('event-title-cover').textContent = title;

        const coverSection = document.getElementById('cover-section');
        const coverUrl = (event.cover_url || '').trim();
        if (coverUrl) {
            coverSection.style.backgroundImage = `url("${coverUrl.replace(/"/g, '\\"')}")`;
            coverSection.classList.add('has-cover-image');
            coverSection.classList.remove('no-cover-image');
        } else {
            coverSection.style.backgroundImage = 'none';
            coverSection.classList.remove('has-cover-image');
            coverSection.classList.add('no-cover-image');
        }

        if (projectDoi) {
            const cleanDoi = String(projectDoi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
            const doiEl = document.getElementById('event-project-doi');
            if (doiEl && cleanDoi) {
                doiEl.innerHTML = `<i class="fa-solid fa-fingerprint"></i> DOI: ${escapeHtml(cleanDoi)}`;
                doiEl.style.display = 'inline-flex';
            }
        }

        // Cinta de metadatos de la edición (fechas sin desfase + lugar)
        const metaStrip = document.getElementById('event-meta-strip');
        if (metaStrip && edition) {
            const parts = [];
            if (edition.edition_name) {
                parts.push(`<span class="event-meta-item"><i class="fa-solid fa-bookmark"></i> ${escapeHtml(edition.edition_name)}</span>`);
            }
            const startLabel = formatIsoDate(edition.start_date, { day: 'numeric', month: 'long', year: 'numeric' });
            const endLabel = formatIsoDate(edition.end_date, { day: 'numeric', month: 'long', year: 'numeric' });
            if (startLabel) {
                const range = (endLabel && endLabel !== startLabel) ? `${startLabel} – ${endLabel}` : startLabel;
                parts.push(`<span class="event-meta-item"><i class="fa-regular fa-calendar"></i> ${escapeHtml(range)}</span>`);
            }
            if (edition.location) {
                parts.push(`<span class="event-meta-item"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(edition.location)}</span>`);
            }
            if (parts.length > 0) {
                metaStrip.innerHTML = parts.join('');
                metaStrip.style.display = 'flex';
            }
        }

        // Botón de registro principal (Hero + Navbar)
        const regUrl = (event.registration_url || '').trim();
        const regBtn = document.getElementById('main-registration-btn');
        const navRegBtn = document.getElementById('nav-register-btn');
        if (regUrl) {
            if (regBtn) { regBtn.href = regUrl; regBtn.style.display = 'inline-flex'; }
            if (navRegBtn) { navRegBtn.href = regUrl; navRegBtn.style.display = 'inline-flex'; }
        }

        // Cuenta regresiva configurable
        if (edition && edition.countdown_enabled && edition.start_date) {
            setupCountdown(edition.start_date, edition.countdown_time);
        }

        // Barra de Compartir
        const shareUrl = window.location.href;
        const shareText = `${title} — Evento en Epistecnología`;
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
                showEventToast('✅ Enlace del evento copiado');
            } catch {
                showEventToast(shareUrl);
            }
        });
    }

    function hasMeaningfulHtml(html) {
        if (!html || typeof html !== 'string') return false;
        const plain = html.replace(/<[^>]*>/g, '').trim();
        return plain.length > 0 || /<(img|iframe|video)/i.test(html);
    }

    function renderAbout(content = {}) {
        const container = document.getElementById('about-section');
        if (!container || !hasMeaningfulHtml(content.about)) return false;
        container.style.display = 'flex';
        container.innerHTML = `
            <div class="bento-header">
                <i class="fa-solid fa-book-open text-accent"></i>
                <h2>Sobre el Evento</h2>
            </div>
            <div class="prose">${ensureCredentiallessIframes(content.about)}</div>
        `;
        return true;
    }

    function renderCallForPapers(content = {}) {
        const container = document.getElementById('call-for-papers-section');
        if (!container || !hasMeaningfulHtml(content.callForPapers)) return false;
        container.style.display = 'flex';
        container.innerHTML = `
            <div class="bento-header">
                <i class="fa-solid fa-bullhorn text-accent"></i>
                <h2>Call for Papers / Convocatoria</h2>
            </div>
            <div class="prose">${ensureCredentiallessIframes(content.callForPapers)}</div>
        `;
        return true;
    }

    function renderSpeakers(speakers = []) {
        const container = document.getElementById('speakers-section');
        const validSpeakers = Array.isArray(speakers) ? speakers.filter((s) => s && s.name && s.name.trim()) : [];
        if (!container || validSpeakers.length === 0) return false;

        container.style.display = 'flex';
        container.innerHTML = `
            <div class="bento-header bento-header--split">
                <div class="bento-header__left">
                    <i class="fa-solid fa-users text-accent"></i>
                    <h2>Ponentes</h2>
                    <span class="section-count-pill">${validSpeakers.length}</span>
                </div>
            </div>
            <div class="speakers-grid">
                ${validSpeakers.map((s, idx) => {
                    const seed = encodeURIComponent(s.name);
                    const avatar = escapeHtml(s.avatarUrl || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`);
                    return `
                        <button type="button" class="speaker-card" data-speaker-index="${idx}">
                            <img src="${avatar}" alt="${escapeHtml(s.name)}" loading="lazy" onerror="this.src='https://api.dicebear.com/9.x/shapes/svg?seed=${seed}'">
                            <h3>${escapeHtml(s.name)}</h3>
                            <span>Ver biografía</span>
                        </button>
                    `;
                }).join('')}
            </div>
        `;

        container.querySelectorAll('.speaker-card').forEach((card) => {
            card.addEventListener('click', () => {
                const sp = validSpeakers[Number(card.dataset.speakerIndex)];
                if (sp) openSpeakerModal(sp);
            });
        });

        return true;
    }

    function renderProgram(programData = [], speakers = []) {
        const programSection = document.getElementById('program-section');
        const validItems = Array.isArray(programData) ? programData.filter((item) => item && item.title && item.title.trim()) : [];
        if (!programSection || validItems.length === 0) return false;

        programSection.style.display = 'flex';
        const totalBadge = document.getElementById('program-total-badge');
        if (totalBadge) totalBadge.textContent = String(validItems.length);

        const safeSpeakers = Array.isArray(speakers) ? speakers : [];
        const UNSCHEDULED_KEY = '__sin_fecha__';

        const days = validItems.reduce((acc, item) => {
            const validDate = parseIsoDateSafe(item.date) ? item.date.trim() : UNSCHEDULED_KEY;
            if (!acc[validDate]) acc[validDate] = [];
            acc[validDate].push(item);
            return acc;
        }, {});

        const sortedDates = Object.keys(days).sort((a, b) => {
            if (a === UNSCHEDULED_KEY) return 1;
            if (b === UNSCHEDULED_KEY) return -1;
            return parseIsoDateSafe(a).getTime() - parseIsoDateSafe(b).getTime();
        });

        const tabsContainer = document.getElementById('program-day-tabs');
        const contentContainer = document.getElementById('program-content');
        tabsContainer.innerHTML = '';
        contentContainer.innerHTML = '';

        const indexedItems = [];

        sortedDates.forEach((dateKey, index) => {
            const isActive = index === 0;
            let dayOfWeek = 'Agenda';
            let formattedDate = 'Por confirmar';

            if (dateKey !== UNSCHEDULED_KEY) {
                dayOfWeek = formatIsoDate(dateKey, { weekday: 'short' }).replace('.', '');
                formattedDate = formatIsoDate(dateKey, { day: 'numeric', month: 'short' });
            }

            const tabBtn = document.createElement('button');
            tabBtn.type = 'button';
            tabBtn.className = `program-day-tab${isActive ? ' active' : ''}`;
            tabBtn.dataset.day = dateKey;
            tabBtn.setAttribute('role', 'tab');
            tabBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            tabBtn.innerHTML = `<span>${escapeHtml(dayOfWeek)}</span><strong>${escapeHtml(formattedDate)}</strong>`;
            tabsContainer.appendChild(tabBtn);

            const dayPanel = document.createElement('div');
            dayPanel.className = `program-day-content${isActive ? ' active' : ''}`;
            dayPanel.id = `content-${dateKey}`;

            const sortedDayItems = days[dateKey].slice().sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
            dayPanel.innerHTML = sortedDayItems.map((item) => {
                const speaker = safeSpeakers.find((s) => s.name && item.speaker_name && s.name.trim() === item.speaker_name.trim()) || null;
                const itemIdx = indexedItems.length;
                indexedItems.push({ ...item, speaker_details: speaker });

                const hasSpeakerName = Boolean(item.speaker_name && item.speaker_name.trim());
                const speakerSeed = encodeURIComponent(item.speaker_name || item.title || 'speaker');
                const avatarUrl = speaker?.avatarUrl
                    || (hasSpeakerName ? `https://api.dicebear.com/9.x/shapes/svg?seed=${speakerSeed}` : '');
                const timeRange = [item.startTime, item.endTime].filter(Boolean).join(' – ') || 'Horario por confirmar';
                const plainDesc = (item.description || '').replace(/<[^>]*>/g, '').trim();

                return `
                    <article class="program-item-card" data-program-idx="${itemIdx}">
                        <div class="item-time">${escapeHtml(timeRange)}</div>
                        <div class="item-marker">
                            ${avatarUrl
                                ? `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(item.speaker_name || 'Ponente')}" class="item-speaker-avatar" loading="lazy">`
                                : '<div class="item-dot"></div>'}
                        </div>
                        <div class="item-details">
                            <h4 class="item-title">${escapeHtml(item.title)}</h4>
                            ${hasSpeakerName ? `<span class="item-speaker-tag"><i class="fa-solid fa-microphone"></i> ${escapeHtml(item.speaker_name)}</span>` : ''}
                            ${plainDesc ? `<p class="item-description-snippet">${escapeHtml(plainDesc)}</p>` : ''}
                        </div>
                        <span class="item-open-hint">Ver detalle <i class="fa-solid fa-chevron-right"></i></span>
                    </article>
                `;
            }).join('');

            contentContainer.appendChild(dayPanel);
        });

        tabsContainer.addEventListener('click', (e) => {
            const tab = e.target.closest('.program-day-tab');
            if (!tab) return;
            tabsContainer.querySelectorAll('.program-day-tab').forEach((t) => {
                const active = t === tab;
                t.classList.toggle('active', active);
                t.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            contentContainer.querySelectorAll('.program-day-content').forEach((c) => c.classList.remove('active'));
            document.getElementById(`content-${tab.dataset.day}`)?.classList.add('active');
        });

        contentContainer.addEventListener('click', (e) => {
            const card = e.target.closest('.program-item-card');
            if (!card) return;
            const data = indexedItems[Number(card.dataset.programIdx)];
            if (data) openProgramModal(data);
        });

        return true;
    }

    function renderLiveRoomSessions(sessions = []) {
        const section = document.getElementById('liveroom-sessions-section');
        const validSessions = Array.isArray(sessions) ? sessions.filter(Boolean) : [];
        if (!section || validSessions.length === 0) return false;

        // Ordenar por estado (EN VIVO -> PROGRAMADO -> más recientes)
        const now = Date.now();
        const sorted = validSessions.slice().sort((a, b) => {
            const rank = (s) => {
                const st = String(s.status || '').toUpperCase();
                const ts = s.scheduled_at ? new Date(s.scheduled_at).getTime() : 0;
                if (st === 'EN VIVO' || st === 'EN_VIVO' || st === 'LIVE') return 0;
                if (st === 'PROGRAMADO' || ts > now) return 1;
                return 2;
            };
            const ra = rank(a);
            const rb = rank(b);
            if (ra !== rb) return ra - rb;
            return new Date(b.scheduled_at || 0) - new Date(a.scheduled_at || 0);
        });

        section.style.display = 'flex';
        section.innerHTML = `
            <div class="bento-header bento-header--split">
                <div class="bento-header__left">
                    <i class="fa-solid fa-tower-broadcast text-accent"></i>
                    <h2>Sesiones EPT Live</h2>
                    <span class="section-count-pill">${sorted.length}</span>
                </div>
            </div>
            <div id="event-sessions-grid" class="card-grid"></div>
            <div id="event-sessions-more-wrap" class="load-more-wrap" style="display: none;">
                <button type="button" id="btn-event-sessions-more" class="btn-load-more"></button>
            </div>
        `;

        const PAGE_SIZE = 6;
        let limit = PAGE_SIZE;
        const gridEl = document.getElementById('event-sessions-grid');
        const moreWrap = document.getElementById('event-sessions-more-wrap');
        const moreBtn = document.getElementById('btn-event-sessions-more');

        const draw = () => {
            const slice = sorted.slice(0, limit);
            gridEl.innerHTML = slice.map((s) => {
                const thumb = escapeHtml(s.thumbnail_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(s.id || s.session_title || 'session')}`);
                const dateStr = s.scheduled_at
                    ? new Date(s.scheduled_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
                    : 'Sala disponible';
                return `
                    <a href="/l/${encodeURIComponent(s.slug || s.id)}" target="_blank" rel="noopener noreferrer" class="session-card">
                        <div class="session-card-thumb">
                            <img src="${thumb}" alt="${escapeHtml(s.session_title || 'Sesión Live')}" class="session-card-image" loading="lazy">
                        </div>
                        <div class="session-card-content">
                            <h3>${escapeHtml(s.session_title || 'Sesión en vivo')}</h3>
                            <p><i class="fa-regular fa-clock"></i> ${escapeHtml(dateStr)}</p>
                        </div>
                    </a>
                `;
            }).join('');

            const remaining = sorted.length - slice.length;
            if (remaining > 0) {
                moreWrap.style.display = 'flex';
                moreBtn.innerHTML = `<i class="fa-solid fa-plus"></i> Ver más sesiones (restan ${remaining})`;
            } else {
                moreWrap.style.display = 'none';
            }
        };

        moreBtn?.addEventListener('click', () => {
            limit += PAGE_SIZE;
            draw();
        });
        draw();
        return true;
    }

    function renderEditionsArchive(editions, activeId) {
        const section = document.getElementById('editions-archive-section');
        if (!section) return;
        section.style.display = 'flex';
        section.innerHTML = `
            <div class="bento-header">
                <i class="fa-solid fa-clock-rotate-left text-accent"></i>
                <h2>Ediciones del Evento</h2>
            </div>
            <div class="editions-archive-grid">
                ${editions.map((ed) => {
                    const url = new URL(window.location.href);
                    url.searchParams.set('edition', ed.id);
                    const dateTxt = formatIsoDate(ed.start_date, { month: 'long', year: 'numeric' }) || 'Edición oficial';
                    const isCurrent = String(ed.id) === String(activeId);
                    return `
                        <a href="${escapeHtml(url.toString())}" class="edition-archive-card${isCurrent ? ' is-current' : ''}">
                            <strong>${escapeHtml(ed.edition_name)}</strong>
                            <small>${escapeHtml(dateTxt)}${isCurrent ? ' · Viendo ahora' : ''}</small>
                        </a>
                    `;
                }).join('')}
            </div>
        `;
    }

    function openProgramModal(itemData) {
        const modal = document.getElementById('program-modal');
        const coverWrap = document.getElementById('modal-item-cover-wrap');
        const coverImg = document.getElementById('modal-item-cover');

        if (itemData.itemCoverUrl && itemData.itemCoverUrl.trim()) {
            coverImg.src = itemData.itemCoverUrl.trim();
            coverWrap.style.display = 'block';
        } else {
            coverImg.src = '';
            coverWrap.style.display = 'none';
        }

        document.getElementById('modal-item-title').textContent = itemData.title || 'Actividad';

        const localDate = formatIsoDate(itemData.date, { day: 'numeric', month: 'long', year: 'numeric' });
        const timeRange = [itemData.startTime, itemData.endTime].filter(Boolean).join(' – ');
        const timeParts = [];
        if (localDate) timeParts.push(`<i class="fa-regular fa-calendar"></i> ${escapeHtml(localDate)}`);
        if (timeRange) timeParts.push(`<i class="fa-regular fa-clock"></i> ${escapeHtml(timeRange)}`);
        document.getElementById('modal-item-time').innerHTML = timeParts.join(' &nbsp;·&nbsp; ') || '<i class="fa-regular fa-calendar"></i> Horario por confirmar';

        document.getElementById('modal-item-description').innerHTML = ensureCredentiallessIframes(itemData.description || '');

        const speakerContainer = document.getElementById('modal-item-speaker');
        if (itemData.speaker_details && itemData.speaker_details.name) {
            speakerContainer.classList.remove('hidden');
            const seed = encodeURIComponent(itemData.speaker_details.name);
            document.getElementById('modal-speaker-avatar').src = itemData.speaker_details.avatarUrl || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;
            document.getElementById('modal-speaker-name').textContent = itemData.speaker_details.name;
            document.getElementById('modal-speaker-bio').textContent = itemData.speaker_details.bio || '';
        } else if (itemData.speaker_name && itemData.speaker_name.trim()) {
            speakerContainer.classList.remove('hidden');
            const seed = encodeURIComponent(itemData.speaker_name);
            document.getElementById('modal-speaker-avatar').src = `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;
            document.getElementById('modal-speaker-name').textContent = itemData.speaker_name;
            document.getElementById('modal-speaker-bio').textContent = '';
        } else {
            speakerContainer.classList.add('hidden');
        }

        const linkBtn = document.getElementById('modal-item-link');
        if (itemData.linkUrl && itemData.linkUrl.trim()) {
            linkBtn.href = itemData.linkUrl.trim();
            linkBtn.innerHTML = `<i class="fa-solid fa-arrow-up-right-from-square"></i> ${escapeHtml(itemData.linkText || 'Más información / Inscribirse')}`;
            linkBtn.style.display = 'inline-flex';
        } else {
            linkBtn.style.display = 'none';
        }

        const calendarLink = createGoogleCalendarLink(itemData);
        document.getElementById('modal-calendar-container').innerHTML = calendarLink
            ? `<a href="${escapeHtml(calendarLink)}" target="_blank" rel="noopener noreferrer" class="btn-calendar"><i class="fa-regular fa-calendar-plus"></i> Agendar</a>`
            : '';

        modal.classList.add('is-visible');
        document.body.style.overflow = 'hidden';
    }

    function openSpeakerModal(speakerData) {
        const modal = document.getElementById('speaker-modal-overlay');
        const socials = [
            { url: speakerData.social1, icon: 'fa-solid fa-globe', label: 'Web / ORCID' },
            { url: speakerData.social2, icon: 'fa-brands fa-linkedin-in', label: 'LinkedIn' },
            { url: speakerData.social3, icon: 'fa-brands fa-x-twitter', label: 'X / Bluesky' },
        ].filter((s) => s.url && s.url.trim());

        const seed = encodeURIComponent(speakerData.name || 'speaker');
        const avatar = escapeHtml(speakerData.avatarUrl || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`);

        document.getElementById('modal-speaker-content').innerHTML = `
            <div class="profile-header">
                <img src="${avatar}" alt="${escapeHtml(speakerData.name)}">
                <h2>${escapeHtml(speakerData.name)}</h2>
                ${speakerData.email ? `<p><i class="fa-solid fa-envelope"></i> ${escapeHtml(speakerData.email)}</p>` : ''}
            </div>
            <div class="prose" style="text-align: left;">${escapeHtml(speakerData.bio || 'Ponente invitado en Epistecnología.')}</div>
            ${socials.length > 0 ? `<ul class="profile-socials">${socials.map((s) => `<li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${s.label}" aria-label="${s.label}"><i class="${s.icon}"></i></a></li>`).join('')}</ul>` : ''}
        `;

        modal.classList.add('is-visible');
        document.body.style.overflow = 'hidden';
    }

    function showThankYouModal(message) {
        const modal = document.getElementById('thank-you-modal');
        document.getElementById('thank-you-modal-content').innerHTML = ensureCredentiallessIframes(message);
        modal.classList.add('is-visible');
        document.body.style.overflow = 'hidden';
    }

    /**
     * Blindado contra RangeError: Invalid time value cuando falta fecha/hora o formato irregular.
     */
    function createGoogleCalendarLink(item) {
        try {
            const validDate = parseIsoDateSafe(item?.date);
            const normStart = normalizeTimeHHMMSS(item?.startTime);
            if (!validDate || !normStart) return null;

            const normEnd = normalizeTimeHHMMSS(item?.endTime);
            const startObj = new Date(`${item.date.trim()}T${normStart}`);
            if (Number.isNaN(startObj.getTime())) return null;

            let endObj = normEnd ? new Date(`${item.date.trim()}T${normEnd}`) : new Date(startObj.getTime() + 60 * 60 * 1000);
            if (Number.isNaN(endObj.getTime()) || endObj <= startObj) {
                endObj = new Date(startObj.getTime() + 60 * 60 * 1000);
            }

            const toGCalStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
            const title = encodeURIComponent(item.title || 'Evento Epistecnología');
            const desc = encodeURIComponent((item.description || '').replace(/<[^>]*>/g, '').trim());
            return `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${toGCalStamp(startObj)}/${toGCalStamp(endObj)}&details=${desc}`;
        } catch {
            return null;
        }
    }

    function setupCountdown(targetDate, targetTime) {
        const validDate = parseIsoDateSafe(targetDate);
        const timerEl = document.getElementById('countdown-timer');
        if (!validDate || !timerEl) return;

        const normTime = normalizeTimeHHMMSS(targetTime) || '00:00:00';
        const countDownTs = new Date(`${targetDate.trim()}T${normTime}`).getTime();
        if (Number.isNaN(countDownTs)) return;

        timerEl.style.display = 'inline-flex';

        const tick = () => {
            const distance = countDownTs - Date.now();
            if (distance <= 0) {
                if (countdownInterval) clearInterval(countdownInterval);
                timerEl.innerHTML = '<div class="countdown-finished-pill"><i class="fa-solid fa-circle-check text-accent"></i> Edición en curso o finalizada</div>';
                return;
            }

            const days = Math.floor(distance / (1000 * 60 * 60 * 24));
            const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const mins = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
            const secs = Math.floor((distance % (1000 * 60)) / 1000);

            timerEl.innerHTML = `
                <div class="countdown-item"><span>${days}</span><div>Días</div></div>
                <div class="countdown-item"><span>${String(hours).padStart(2, '0')}</span><div>Horas</div></div>
                <div class="countdown-item"><span>${String(mins).padStart(2, '0')}</span><div>Min</div></div>
                <div class="countdown-item"><span>${String(secs).padStart(2, '0')}</span><div>Seg</div></div>
            `;
        };

        tick();
        countdownInterval = setInterval(tick, 1000);
    }

    function setupEventListeners() {
        const closeAllModals = () => {
            document.querySelectorAll('.modal-overlay').forEach((m) => m.classList.remove('is-visible'));
            document.body.style.overflow = '';
        };

        document.body.addEventListener('click', (e) => {
            if (e.target.closest('.modal-close-btn') || e.target.closest('.modal-close-trigger') || e.target.classList.contains('modal-overlay')) {
                closeAllModals();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeAllModals();
        });

        document.getElementById('theme-switcher-btn')?.addEventListener('click', () => {
            const nextDark = !document.body.classList.contains('dark-theme');
            document.documentElement.classList.toggle('dark-theme', nextDark);
            document.body.classList.toggle('dark-theme', nextDark);
            document.documentElement.setAttribute('data-theme', nextDark ? 'dark' : 'light');
            localStorage.setItem('theme', nextDark ? 'dark' : 'light');
            syncThemeIcon();
        });
    }

    function setupStickyNav() {
        const nav = document.getElementById('site-nav');
        window.addEventListener('scroll', () => {
            nav?.classList.toggle('scrolled', window.scrollY > 24);
        }, { passive: true });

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
    }

    function setupScrollAnimations() {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((e) => {
                if (e.isIntersecting) {
                    e.target.classList.add('is-visible');
                    observer.unobserve(e.target);
                }
            });
        }, { threshold: 0.08 });
        document.querySelectorAll('.scroll-animate').forEach((el) => observer.observe(el));
    }

    init();
});
