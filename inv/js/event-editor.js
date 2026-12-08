// =============================================================================
// Editor de Eventos — Epistecnología (/inv/js/event-editor.js)
// Flujo guiado en 4 pasos, Quill v2 (3 instancias), R2, IA, checkboxes LiveRoom,
// sincronización en vivo Ponentes -> Programa y tarjetas plegables con contadores.
// =============================================================================

export const EventEditorApp = {
    supabase: null,
    user: null,
    editMode: false,
    currentEvent: null,
    currentEditions: [],
    activeEditionId: null,
    editors: {},
    toastTimer: null,

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { window.location.href = '/'; return; }
        this.user = session.user;

        this.setupTabEvents();
        this.addEventListeners();
        this.setupImageUploads();
        this.initializeEditors();

        const activeEventString = sessionStorage.getItem('activeEvent');
        if (activeEventString) {
            this.editMode = true;
            this.currentEvent = JSON.parse(activeEventString);
            await this.loadEventData();
        } else {
            this.updatePublicStatusText();
            this.syncSlugDerivedUI();
        }
    },

    showNotice(message, durationMs = 3600) {
        const toast = document.getElementById('global-toast');
        if (!toast) {
            if (window.showToast) window.showToast(message);
            return;
        }
        if (this.toastTimer) clearTimeout(this.toastTimer);
        toast.textContent = message;
        toast.classList.remove('toast-hidden');
        toast.onclick = () => toast.classList.add('toast-hidden');
        this.toastTimer = setTimeout(() => {
            toast.classList.add('toast-hidden');
            this.toastTimer = null;
        }, durationMs);
    },

    escapeAttr(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    initializeEditors() {
        if (!window.QuillHelper) {
            console.error('QuillHelper no cargó correctamente.');
            return;
        }
        const configs = [
            { id: 'event-about', placeholder: 'Describe de qué trata el evento, objetivos y público...', minHeight: '220px' },
            { id: 'event-call-for-papers', placeholder: 'Detalla ejes temáticos, fechas clave y requisitos para ponencias...', minHeight: '220px' },
            { id: 'event-thank-you-message', placeholder: 'Escribe un mensaje de bienvenida tras completar el registro...', minHeight: '180px' },
        ];
        configs.forEach(({ id, placeholder, minHeight }) => {
            if (!this.editors[id]) {
                this.editors[id] = window.QuillHelper.create(`#${id}`, {
                    placeholder,
                    folder: 'events',
                    supabase: this.supabase,
                    minHeight,
                });
            }
        });
    },

    updateImagePreview(url, imgId, emptyId) {
        const img = document.getElementById(imgId);
        const empty = document.getElementById(emptyId);
        if (!img || !empty) return;
        const clean = (url || '').trim();
        if (clean) {
            img.src = clean;
            img.style.display = 'block';
            empty.style.display = 'none';
            img.onerror = () => {
                img.style.display = 'none';
                empty.style.display = 'flex';
            };
        } else {
            img.src = '';
            img.style.display = 'none';
            empty.style.display = 'flex';
        }
    },

    syncSlugDerivedUI() {
        const slugVal = (document.getElementById('event-slug')?.value || this.currentEvent?.slug || '').trim();
        const slugBadge = document.getElementById('event-slug-badge');
        if (slugBadge) {
            if (slugVal) {
                const span = slugBadge.querySelector('span');
                if (span) span.textContent = `/e/${slugVal}`;
                slugBadge.style.display = 'inline-flex';
            } else {
                slugBadge.style.display = 'none';
            }
        }

        const returnUrlInput = document.getElementById('postreg-return-url');
        if (returnUrlInput) {
            const origin = window.location.origin.includes('localhost')
                ? window.location.origin
                : 'https://epistecnologia.com';
            const effectiveSlug = slugVal || 'tu-evento';
            returnUrlInput.value = `${origin}/evento.html?slug=${encodeURIComponent(effectiveSlug)}&gracias=true`;
        }
    },

    async loadEventData() {
        document.getElementById('event-main-title').textContent = this.currentEvent.title || 'Evento sin título';
        document.getElementById('event-title').value = this.currentEvent.title || '';
        document.getElementById('event-slug').value = this.currentEvent.slug || '';
        document.getElementById('event-cover-url').value = this.currentEvent.cover_url || '';
        document.getElementById('event-registration-url').value = this.currentEvent.registration_url || '';
        document.getElementById('event-is-public').checked = Boolean(this.currentEvent.is_public);

        const content = this.currentEvent.main_content || {};
        const seoUrl = content.seo?.imageUrl || '';
        document.getElementById('event-seo-image-url').value = seoUrl;

        this.updateImagePreview(this.currentEvent.cover_url || '', 'event-cover-preview-img', 'event-cover-preview-empty');
        this.updateImagePreview(seoUrl, 'event-seo-preview-img', 'event-seo-preview-empty');

        this.initializeEditors();
        this.editors['event-about']?.setHTML(content.about || '');
        this.editors['event-call-for-papers']?.setHTML(content.callForPapers || '');
        this.editors['event-thank-you-message']?.setHTML(this.currentEvent.registration_thank_you_message || '');

        this.updatePublicStatusText();
        this.updatePreviewButton();
        this.syncSlugDerivedUI();

        const { data: editions, error } = await this.supabase.from('event_editions').select('*').eq('event_id', this.currentEvent.id);
        if (error) { console.error('Error fetching editions:', error); return; }
        this.currentEditions = editions || [];
        this.renderEditionsList();
    },

    updatePreviewButton() {
        const viewPageBtn = document.getElementById('view-page-btn');
        if (!viewPageBtn) return;
        const slug = (document.getElementById('event-slug')?.value || this.currentEvent?.slug || '').trim();
        if (slug) {
            viewPageBtn.style.display = 'inline-flex';
            viewPageBtn.onclick = (e) => {
                e.preventDefault();
                const currentSlug = (document.getElementById('event-slug')?.value || this.currentEvent?.slug || '').trim();
                if (!currentSlug) return;
                window.open(`/evento.html?slug=${encodeURIComponent(currentSlug)}`, '_blank', 'noopener,noreferrer');
            };
        } else {
            viewPageBtn.style.display = 'none';
        }
    },

    updatePublicStatusText() {
        const checkbox = document.getElementById('event-is-public');
        const text = document.getElementById('public-status-text');
        if (!checkbox || !text) return;
        if (checkbox.checked) {
            text.textContent = 'Público';
            text.className = 'status-text public';
        } else {
            text.textContent = 'Privado';
            text.className = 'status-text';
        }
    },

    setupTabEvents() {
        const tabLinks = document.querySelectorAll('.tab-link');
        const tabContents = document.querySelectorAll('.tab-content');

        const activateStep = (stepId) => {
            tabLinks.forEach((l) => {
                const isActive = l.dataset.tab === stepId;
                l.classList.toggle('active', isActive);
                l.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            tabContents.forEach((content) => content.classList.toggle('active', content.id === stepId));
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };

        tabLinks.forEach((link) => {
            link.addEventListener('click', () => activateStep(link.dataset.tab));
        });

        document.querySelectorAll('[data-goto]').forEach((btn) => {
            btn.addEventListener('click', () => activateStep(btn.dataset.goto));
        });
    },

    setupImageUploads() {
        const uploaders = [
            { btnId: 'file-event-cover', targetId: 'event-cover-url', imgId: 'event-cover-preview-img', emptyId: 'event-cover-preview-empty' },
            { btnId: 'file-event-seo', targetId: 'event-seo-image-url', imgId: 'event-seo-preview-img', emptyId: 'event-seo-preview-empty' },
        ];

        uploaders.forEach(({ btnId, targetId, imgId, emptyId }) => {
            const fileInput = document.getElementById(btnId);
            const urlInput = document.getElementById(targetId);
            if (fileInput && window.R2Uploader) {
                window.R2Uploader.bindInputUploader({
                    fileInput,
                    urlInput,
                    folder: 'events',
                    supabase: this.supabase,
                    onSuccess: (url) => this.updateImagePreview(url, imgId, emptyId),
                });
                urlInput?.addEventListener('change', () => this.updateImagePreview(urlInput.value, imgId, emptyId));
            }
        });
    },

    addEventListeners() {
        const titleInput = document.getElementById('event-title');
        const slugInput = document.getElementById('event-slug');

        titleInput?.addEventListener('input', () => {
            const headerTitle = document.getElementById('event-main-title');
            if (headerTitle) headerTitle.textContent = titleInput.value.trim() || 'Nuevo Evento';
        });

        titleInput?.addEventListener('blur', (e) => {
            if (!slugInput.value.trim() && e.target.value.trim()) {
                slugInput.value = e.target.value
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .replace(/[^a-z0-9-]/g, '-')
                    .replace(/-+/g, '-')
                    .replace(/^-|-$/g, '');
                this.syncSlugDerivedUI();
                this.updatePreviewButton();
            }
        });

        slugInput?.addEventListener('input', () => {
            this.syncSlugDerivedUI();
            this.updatePreviewButton();
        });

        document.getElementById('event-cover-url')?.addEventListener('input', (e) => {
            this.updateImagePreview(e.target.value, 'event-cover-preview-img', 'event-cover-preview-empty');
        });
        document.getElementById('event-seo-image-url')?.addEventListener('input', (e) => {
            this.updateImagePreview(e.target.value, 'event-seo-preview-img', 'event-seo-preview-empty');
        });

        document.getElementById('event-is-public')?.addEventListener('change', () => this.updatePublicStatusText());
        document.getElementById('save-event-btn')?.addEventListener('click', () => this.handleSave());
        document.getElementById('save-event-btn-footer')?.addEventListener('click', () => this.handleSave());
        document.getElementById('add-edition-btn')?.addEventListener('click', () => this.openEditionEditor(null));

        document.getElementById('copy-event-url-btn')?.addEventListener('click', async () => {
            const slug = (slugInput?.value || this.currentEvent?.slug || '').trim();
            if (!slug) {
                this.showNotice('⚠️ Asigna primero un Slug y guarda el evento.');
                return;
            }
            const shareUrl = `https://epistecnologia.com/e/${encodeURIComponent(slug)}`;
            try {
                await navigator.clipboard.writeText(shareUrl);
                this.showNotice('✅ URL copiada: ' + shareUrl);
            } catch {
                this.showNotice(shareUrl);
            }
        });

        document.getElementById('copy-postreg-url-btn')?.addEventListener('click', async () => {
            const val = document.getElementById('postreg-return-url')?.value || '';
            if (!val) return;
            try {
                await navigator.clipboard.writeText(val);
                this.showNotice('✅ URL de retorno post-registro copiada.');
            } catch {
                this.showNotice(val);
            }
        });

        document.getElementById('editions-nav-list')?.addEventListener('click', (e) => {
            const navItem = e.target.closest('.edition-nav-item');
            if (!navItem) return;
            const editionId = navItem.dataset.editionId;
            const edition = this.currentEditions.find((ed) => ed.id === editionId);
            this.openEditionEditor(edition);
        });

        document.querySelectorAll('.ai-button, .btn-ai-text, .ai-button-text').forEach((btn) => {
            btn.addEventListener('click', (e) => this.handleAIClick(e.currentTarget));
        });
    },

    async handleAIClick(btn) {
        const targetId = btn.dataset.target;
        const isRichText = btn.classList.contains('btn-ai-text') || btn.classList.contains('ai-button-text') || Boolean(this.editors[targetId]);
        const currentContent = isRichText ? (this.editors[targetId]?.getText() || '') : (document.getElementById(targetId)?.value || '');
        const projectContext = document.getElementById('event-title').value.trim();

        if (!projectContext) {
            this.showNotice('⚠️ Escribe primero el Título del Evento para darle contexto a la IA.');
            return;
        }

        const originalHtml = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btn.disabled = true;

        let systemInstruction = 'Eres un asistente experto en divulgación científica y organización de eventos.';
        if (targetId === 'event-title') {
            systemInstruction += ' Mejora este título de evento para que sea muy atractivo e impactante. Devuelve SOLO EL TÍTULO SIN COMILLAS, máximo 8 palabras.';
        } else if (targetId === 'event-about') {
            systemInstruction += ' Redacta un texto persuasivo en HTML limpio (usando <p>, <strong>) sobre este evento. Hazlo empático e invita a participar. Máximo 2 párrafos cortos. Devuelve SOLO el HTML sin bloques markdown.';
        } else if (targetId === 'event-call-for-papers') {
            systemInstruction += ' Redacta un llamado a ponencias (Call for Papers) en HTML limpio para este evento. Sé claro, profesional y motivador. Usa viñetas <ul> si es necesario. Devuelve SOLO el HTML sin bloques markdown.';
        }

        try {
            const { data, error } = await this.supabase.functions.invoke('generate-text', {
                body: {
                    textContent: `Evento: ${projectContext}. Texto actual: ${currentContent || 'Ninguno'}`,
                    promptType: 'generate_from_instructions',
                    customPrompt: systemInstruction,
                },
            });
            if (error) throw error;
            if (data?.error) throw new Error(data.error);

            const rawResult = (data?.result || '').trim();
            if (!rawResult) throw new Error('La IA devolvió una respuesta vacía.');

            const result = rawResult.replace(/^```html\s*/i, '').replace(/```$/i, '').replace(/^["'«]|["'»]$/g, '').trim();
            if (isRichText) this.editors[targetId]?.setHTML(result);
            else document.getElementById(targetId).value = result;
            this.showNotice('✨ Contenido generado con IA.');
        } catch (error) {
            console.error('AI Error:', error);
            this.showNotice(`⚠️ ${error.message || 'No se pudo conectar con la IA.'}`);
        } finally {
            btn.innerHTML = originalHtml;
            btn.disabled = false;
        }
    },

    renderEditionsList() {
        const container = document.getElementById('editions-nav-list');
        const welcomeScreen = document.getElementById('edition-welcome');
        const editorScreen = document.getElementById('edition-editor-container');
        const countBadge = document.getElementById('editions-count-badge');

        if (!container) return;
        if (countBadge) countBadge.textContent = String(this.currentEditions.length);

        if (this.currentEditions.length === 0 && this.activeEditionId !== 'new') {
            container.innerHTML = '<p class="form-hint" style="text-align:center; margin: 0.5rem 0;">Aún no has creado ediciones.</p>';
            welcomeScreen.style.display = 'block';
            editorScreen.style.display = 'none';
            return;
        }

        container.innerHTML = this.currentEditions.map((edition) => `
            <button type="button" class="edition-nav-item ${edition.id === this.activeEditionId ? 'active' : ''}" data-edition-id="${edition.id}">
                <span>${this.escapeAttr(edition.edition_name)}</span>
                <i class="fa-solid fa-chevron-right"></i>
            </button>
        `).join('');

        if (this.activeEditionId) {
            welcomeScreen.style.display = 'none';
            editorScreen.style.display = 'flex';
        } else {
            welcomeScreen.style.display = 'block';
            editorScreen.style.display = 'none';
        }
    },

    updateEditionBlockCounts() {
        const spCount = document.querySelectorAll('#speakers-list-container .item-fieldset').length;
        const prCount = document.querySelectorAll('#program-items-container .item-fieldset').length;
        const sesCount = document.querySelectorAll('input[name="associated_session"]:checked').length;

        const spBadge = document.getElementById('speakers-count-badge');
        const prBadge = document.getElementById('program-count-badge');
        const sesBadge = document.getElementById('selected-sessions-badge');

        if (spBadge) spBadge.textContent = String(spCount);
        if (prBadge) prBadge.textContent = String(prCount);
        if (sesBadge) sesBadge.textContent = `${sesCount} seleccionadas`;
    },

    async openEditionEditor(editionData = null) {
        this.activeEditionId = editionData ? editionData.id : 'new';
        this.renderEditionsList();

        const container = document.getElementById('edition-editor-container');
        container.style.display = 'flex';

        const { data: allSessions } = await this.supabase
            .from('sessions')
            .select('id, session_title, scheduled_at')
            .eq('user_id', this.user.id)
            .order('scheduled_at', { ascending: false });

        const sessionsList = allSessions || [];
        const sessionsSearchHtml = sessionsList.length > 5
            ? `<div class="sessions-search-bar">
                   <i class="fa-solid fa-magnifying-glass"></i>
                   <input type="text" id="edition-sessions-search" placeholder="Filtrar sesiones LiveRoom...">
               </div>`
            : '';

        const sessionsCheckboxesHTML = sessionsList.map((session) => `
            <div class="checkbox-item" data-session-search="${this.escapeAttr((session.session_title || '').toLowerCase())}">
                <input type="checkbox" id="session-${session.id}" name="associated_session" value="${session.id}">
                <label for="session-${session.id}">${this.escapeAttr(session.session_title || 'Sesión sin título')}</label>
            </div>
        `).join('');

        container.innerHTML = `
            <fieldset class="builder-section">
                <div class="section-head">
                    <div>
                        <span class="section-kicker">Configuración de Edición</span>
                        <h3>${editionData ? `Editando: ${this.escapeAttr(editionData.edition_name)}` : 'Nueva Edición'}</h3>
                    </div>
                    ${editionData ? `<button type="button" class="btn-danger-outline" onclick="EventEditorApp.deleteEdition('${editionData.id}')"><i class="fa-solid fa-trash"></i> Eliminar Edición</button>` : ''}
                </div>

                <div class="form-group">
                    <label for="edition-name">Nombre de la edición *</label>
                    <input type="text" id="edition-name" value="${this.escapeAttr(editionData?.edition_name || '')}" placeholder="Ej: Edición 2026 — Ciencia Abierta" required>
                </div>

                <div class="form-group-grid mb-3">
                    <div>
                        <label for="edition-start-date">Fecha de inicio</label>
                        <input type="date" id="edition-start-date" value="${this.escapeAttr(editionData?.start_date || '')}">
                    </div>
                    <div>
                        <label for="edition-end-date">Fecha de fin</label>
                        <input type="date" id="edition-end-date" value="${this.escapeAttr(editionData?.end_date || '')}">
                    </div>
                </div>

                <div class="form-group">
                    <label for="edition-location">Lugar / Modalidad</label>
                    <input type="text" id="edition-location" value="${this.escapeAttr(editionData?.location || '')}" placeholder="Ej: Híbrido — Lima / Transmisión en EPT Live">
                </div>

                <div class="countdown-config-row">
                    <label class="visibility-toggle" style="background: var(--ept-surface);">
                        <span class="switch modern-switch">
                            <input type="checkbox" id="edition-countdown-enabled">
                            <span class="slider round"></span>
                        </span>
                        <span style="font-size: 0.85rem; font-weight: 600;">Activar cuenta regresiva en portada</span>
                    </label>
                    <div id="countdown-time-wrapper" style="display: none; min-width: 190px;">
                        <label for="edition-countdown-time" style="font-size: 0.78rem; margin-bottom: 4px; display: block;">Hora de inicio (cuenta atrás)</label>
                        <input type="time" id="edition-countdown-time" value="${this.escapeAttr(editionData?.countdown_time || '')}">
                    </div>
                </div>
            </fieldset>

            <!-- 1. PONENTES (Sincronizan en vivo los desplegables del Programa) -->
            <fieldset class="builder-section">
                <div class="section-head">
                    <div>
                        <div class="section-head__title-row">
                            <h3><i class="fa-solid fa-users text-accent"></i> Ponentes</h3>
                            <span id="speakers-count-badge" class="sync-count-badge">0</span>
                        </div>
                        <p class="form-hint">Añade primero a los ponentes para asignarlos al instante en las sesiones del Programa.</p>
                    </div>
                </div>
                <div id="speakers-list-container" class="item-list-editor"></div>
                <button type="button" class="btn-add-item" id="add-speaker-btn"><i class="fa-solid fa-plus"></i> Añadir Ponente</button>
            </fieldset>

            <!-- 2. PROGRAMA DEL EVENTO -->
            <fieldset class="builder-section">
                <div class="section-head">
                    <div>
                        <div class="section-head__title-row">
                            <h3><i class="fa-solid fa-list-check text-accent"></i> Programa del Evento</h3>
                            <span id="program-count-badge" class="sync-count-badge">0</span>
                        </div>
                        <p class="form-hint">Agrupa ponencias por fecha y hora. Puedes incluir portada y enlace CTA externo (ej. Tally o inscripción por mesa).</p>
                    </div>
                </div>
                <div id="program-items-container" class="item-list-editor"></div>
                <button type="button" class="btn-add-item" id="add-program-item-btn"><i class="fa-solid fa-plus"></i> Añadir al Programa</button>
            </fieldset>

            <!-- 3. SESIONES LIVEROOM ASOCIADAS (Checkboxes) -->
            <fieldset class="builder-section">
                <div class="section-head">
                    <div>
                        <div class="section-head__title-row">
                            <h3><i class="fa-solid fa-podcast text-accent"></i> Sesiones LiveRoom Asociadas</h3>
                            <span id="selected-sessions-badge" class="sync-count-badge">0 seleccionadas</span>
                        </div>
                        <p class="form-hint">Marca las transmisiones de EPT Live que pertenecen a esta edición.</p>
                    </div>
                </div>
                ${sessionsSearchHtml}
                <div class="checkbox-list-container" id="edition-sessions-checkboxes">
                    ${sessionsCheckboxesHTML || '<p class="form-hint" style="margin:0;">Aún no tienes sesiones en EPT Live.</p>'}
                </div>
            </fieldset>
        `;

        const countdownToggle = container.querySelector('#edition-countdown-enabled');
        const countdownTimeWrapper = container.querySelector('#countdown-time-wrapper');
        countdownToggle.checked = editionData?.countdown_enabled ?? true;
        const toggleTimeVisibility = () => {
            countdownTimeWrapper.style.display = countdownToggle.checked ? 'block' : 'none';
        };
        toggleTimeVisibility();
        countdownToggle.addEventListener('change', toggleTimeVisibility);

        if (editionData?.selected_sessions) {
            editionData.selected_sessions.forEach((sessionId) => {
                const checkbox = container.querySelector(`input[name="associated_session"][value="${sessionId}"]`);
                if (checkbox) checkbox.checked = true;
            });
        }

        container.querySelectorAll('input[name="associated_session"]').forEach((cb) => {
            cb.addEventListener('change', () => this.updateEditionBlockCounts());
        });

        container.querySelector('#edition-sessions-search')?.addEventListener('input', (e) => {
            const q = e.target.value.toLowerCase().trim();
            container.querySelectorAll('#edition-sessions-checkboxes .checkbox-item').forEach((row) => {
                const hay = row.dataset.sessionSearch || '';
                row.style.display = (!q || hay.includes(q)) ? 'flex' : 'none';
            });
        });

        // Cargar Ponentes primero para poblar opciones del Programa (plegados si ya hay >3 para evitar scroll infinito)
        const speakersList = editionData?.speakers || [];
        const programList = editionData?.program || [];
        const collapseExistingSpeakers = speakersList.length > 3;
        const collapseExistingProgram = programList.length > 3;

        speakersList.forEach((speaker) => this.addSpeakerFields(container.querySelector('#speakers-list-container'), speaker, collapseExistingSpeakers));
        programList.forEach((item) => this.addProgramItemFields(container.querySelector('#program-items-container'), item, collapseExistingProgram));

        container.querySelector('#add-speaker-btn').addEventListener('click', () => this.addSpeakerFields(container.querySelector('#speakers-list-container'), {}, false));
        container.querySelector('#add-program-item-btn').addEventListener('click', () => this.addProgramItemFields(container.querySelector('#program-items-container'), {}, false));

        this.updateEditionBlockCounts();
    },

    addSpeakerFields(container, data = {}, startCollapsed = false) {
        const fieldset = document.createElement('div');
        fieldset.className = `item-fieldset collapsible-item${startCollapsed ? ' collapsed' : ''}`;
        const seed = encodeURIComponent(data.name || 'ponente');
        const avatarSrc = this.escapeAttr(data.avatarUrl || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`);
        const displayName = this.escapeAttr(data.name || 'Nuevo ponente');

        fieldset.innerHTML = `
            <div class="collapsible-item__header">
                <div class="collapsible-item__summary">
                    <i class="fa-solid fa-chevron-down chevron-icon"></i>
                    <img src="${avatarSrc}" class="collapsible-item__avatar" alt="Avatar">
                    <div style="min-width:0;">
                        <div class="collapsible-item__title">${displayName}</div>
                        <div class="collapsible-item__sub">${this.escapeAttr(data.email || 'Haz clic para editar datos del ponente')}</div>
                    </div>
                </div>
                <button type="button" class="btn-remove-item" title="Eliminar ponente"><i class="fa-solid fa-trash"></i></button>
            </div>
            <div class="collapsible-item__body">
                <div class="form-group-grid mb-2">
                    <div>
                        <label>Nombre completo *</label>
                        <input type="text" class="speaker-name" placeholder="Dra. Ana Pérez" value="${this.escapeAttr(data.name || '')}">
                    </div>
                    <div>
                        <label>Correo (Opcional)</label>
                        <input type="email" class="speaker-email" placeholder="ana@universidad.edu" value="${this.escapeAttr(data.email || '')}">
                    </div>
                </div>
                <div class="form-group mb-2">
                    <label>Foto de perfil (Avatar vía R2)</label>
                    <div class="input-with-upload">
                        <input type="text" class="speaker-avatar" placeholder="Sube una foto o pega URL (si vacío, usa DiceBear)" value="${this.escapeAttr(data.avatarUrl || '')}">
                        <input type="file" accept="image/*" style="display:none;" onchange="EventEditorApp.handleNestedUpload(this)">
                        <button type="button" class="btn-upload" onclick="this.previousElementSibling.click()"><i class="fa-solid fa-cloud-arrow-up"></i> Subir</button>
                    </div>
                </div>
                <div class="form-group mb-2">
                    <label>Biografía corta</label>
                    <textarea class="speaker-bio" style="min-height:64px;" placeholder="Especialidad, institución y trayectoria...">${this.escapeAttr(data.bio || '')}</textarea>
                </div>
                <div class="form-group mb-0">
                    <label>Redes sociales / ORCID</label>
                    <div class="form-group-grid-3-col">
                        <input type="text" class="speaker-social1" placeholder="Web / ORCID" value="${this.escapeAttr(data.social1 || '')}">
                        <input type="text" class="speaker-social2" placeholder="LinkedIn" value="${this.escapeAttr(data.social2 || '')}">
                        <input type="text" class="speaker-social3" placeholder="X / Bluesky" value="${this.escapeAttr(data.social3 || '')}">
                    </div>
                </div>
            </div>
        `;
        container.appendChild(fieldset);

        const header = fieldset.querySelector('.collapsible-item__header');
        header.addEventListener('click', (e) => {
            if (e.target.closest('.btn-remove-item')) return;
            fieldset.classList.toggle('collapsed');
        });

        const nameInput = fieldset.querySelector('.speaker-name');
        const avatarInput = fieldset.querySelector('.speaker-avatar');
        const emailInput = fieldset.querySelector('.speaker-email');
        const titleLabel = fieldset.querySelector('.collapsible-item__title');
        const subLabel = fieldset.querySelector('.collapsible-item__sub');
        const avatarImg = fieldset.querySelector('.collapsible-item__avatar');

        nameInput.addEventListener('input', () => {
            titleLabel.textContent = nameInput.value.trim() || 'Nuevo ponente';
            if (!avatarInput.value.trim()) {
                avatarImg.src = `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(nameInput.value.trim() || 'ponente')}`;
            }
            this.updateSpeakerOptionsInProgram();
        });

        emailInput.addEventListener('input', () => {
            subLabel.textContent = emailInput.value.trim() || 'Ponente invitado';
        });

        const syncAvatarThumb = () => {
            const url = avatarInput.value.trim();
            avatarImg.src = url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(nameInput.value.trim() || 'ponente')}`;
        };
        avatarInput.addEventListener('input', syncAvatarThumb);
        avatarInput.addEventListener('change', syncAvatarThumb);

        fieldset.querySelector('.btn-remove-item').addEventListener('click', () => {
            fieldset.remove();
            this.updateSpeakerOptionsInProgram();
            this.updateEditionBlockCounts();
        });

        this.updateEditionBlockCounts();
    },

    addProgramItemFields(container, data = {}, startCollapsed = false) {
        const fieldset = document.createElement('div');
        fieldset.className = `item-fieldset collapsible-item${startCollapsed ? ' collapsed' : ''}`;
        const speakerNames = Array.from(document.querySelectorAll('.speaker-name')).map((i) => i.value.trim()).filter(Boolean);
        const opts = '<option value="">Seleccionar ponente...</option>' + speakerNames.map((n) => `<option value="${this.escapeAttr(n)}">${this.escapeAttr(n)}</option>`).join('');

        const summaryTitle = this.escapeAttr(data.title || 'Nueva ponencia / actividad');
        const summaryMeta = [data.date, data.startTime ? `${data.startTime}${data.endTime ? `–${data.endTime}` : ''}` : '', data.speaker_name].filter(Boolean).join(' · ') || 'Sin horario asignado';

        fieldset.innerHTML = `
            <div class="collapsible-item__header">
                <div class="collapsible-item__summary">
                    <i class="fa-solid fa-chevron-down chevron-icon"></i>
                    <div style="min-width:0;">
                        <div class="collapsible-item__title">${summaryTitle}</div>
                        <div class="collapsible-item__sub">${this.escapeAttr(summaryMeta)}</div>
                    </div>
                </div>
                <button type="button" class="btn-remove-item" title="Eliminar del programa"><i class="fa-solid fa-trash"></i></button>
            </div>
            <div class="collapsible-item__body">
                <div class="form-group-grid-3-col mb-2">
                    <div><label>Fecha</label><input type="date" class="program-item-date" value="${this.escapeAttr(data.date || '')}"></div>
                    <div><label>Hora Inicio</label><input type="time" class="program-item-start-time" value="${this.escapeAttr(data.startTime || '')}"></div>
                    <div><label>Hora Fin</label><input type="time" class="program-item-end-time" value="${this.escapeAttr(data.endTime || '')}"></div>
                </div>
                <div class="form-group-grid mb-2">
                    <div><label>Título de la ponencia / mesa *</label><input type="text" class="program-item-title" placeholder="Ej: Conferencia inaugural" value="${this.escapeAttr(data.title || '')}"></div>
                    <div><label>Ponente asignado</label><select class="modern-select program-item-speaker">${opts}</select></div>
                </div>
                <div class="form-group mb-2">
                    <label>Portada de ponencia (R2 — Opcional)</label>
                    <div class="input-with-upload">
                        <input type="text" class="program-item-cover-url" placeholder="URL imagen o sube archivo..." value="${this.escapeAttr(data.itemCoverUrl || '')}">
                        <input type="file" accept="image/*" style="display:none;" onchange="EventEditorApp.handleNestedUpload(this)">
                        <button type="button" class="btn-upload" onclick="this.previousElementSibling.click()"><i class="fa-solid fa-cloud-arrow-up"></i> Subir</button>
                    </div>
                </div>
                <div class="form-group mb-2">
                    <label>Descripción</label>
                    <textarea class="program-item-description" style="min-height:64px;" placeholder="Resumen de la ponencia o mesa...">${this.escapeAttr(data.description || '')}</textarea>
                </div>
                <div class="form-group-grid mb-0">
                    <div><label>Texto botón externo (Opcional)</label><input type="text" class="program-item-link-text" placeholder="Ej: Inscribirse en Tally / Ver material" value="${this.escapeAttr(data.linkText || '')}"></div>
                    <div><label>Enlace botón externo (Opcional)</label><input type="url" class="program-item-link-url" placeholder="https://tally.so/r/..." value="${this.escapeAttr(data.linkUrl || '')}"></div>
                </div>
            </div>
        `;

        if (data.speaker_name) fieldset.querySelector('.program-item-speaker').value = data.speaker_name;
        container.appendChild(fieldset);

        const header = fieldset.querySelector('.collapsible-item__header');
        header.addEventListener('click', (e) => {
            if (e.target.closest('.btn-remove-item')) return;
            fieldset.classList.toggle('collapsed');
        });

        const titleInput = fieldset.querySelector('.program-item-title');
        const dateInput = fieldset.querySelector('.program-item-date');
        const startInput = fieldset.querySelector('.program-item-start-time');
        const endInput = fieldset.querySelector('.program-item-end-time');
        const speakerSel = fieldset.querySelector('.program-item-speaker');
        const titleLabel = fieldset.querySelector('.collapsible-item__title');
        const subLabel = fieldset.querySelector('.collapsible-item__sub');

        const refreshSummary = () => {
            titleLabel.textContent = titleInput.value.trim() || 'Nueva ponencia / actividad';
            const timePart = startInput.value ? `${startInput.value}${endInput.value ? `–${endInput.value}` : ''}` : '';
            subLabel.textContent = [dateInput.value, timePart, speakerSel.value].filter(Boolean).join(' · ') || 'Sin horario asignado';
        };
        [titleInput, dateInput, startInput, endInput, speakerSel].forEach((el) => el.addEventListener('input', refreshSummary));
        speakerSel.addEventListener('change', refreshSummary);

        fieldset.querySelector('.btn-remove-item').addEventListener('click', () => {
            fieldset.remove();
            this.updateEditionBlockCounts();
        });

        this.updateEditionBlockCounts();
    },

    async handleNestedUpload(inputEl) {
        const file = inputEl.files?.[0];
        if (!file || !window.R2Uploader) return;
        const uploadBtn = inputEl.nextElementSibling;
        const textInput = inputEl.previousElementSibling;
        const originalHTML = uploadBtn.innerHTML;
        uploadBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        uploadBtn.disabled = true;

        try {
            const { url } = await window.R2Uploader.uploadFile(file, {
                folder: 'events',
                supabase: this.supabase,
            });
            textInput.value = url;
            textInput.dispatchEvent(new Event('change'));
            this.showNotice('✅ Imagen subida a Cloudflare R2.');
        } catch (e) {
            alert(e.message || 'Error al subir imagen.');
        } finally {
            uploadBtn.innerHTML = originalHTML;
            uploadBtn.disabled = false;
            inputEl.value = '';
        }
    },

    updateSpeakerOptionsInProgram() {
        const speakerNames = Array.from(document.querySelectorAll('.speaker-name')).map((i) => i.value.trim()).filter(Boolean);
        const opts = '<option value="">Seleccionar ponente...</option>' + speakerNames.map((n) => `<option value="${this.escapeAttr(n)}">${this.escapeAttr(n)}</option>`).join('');
        document.querySelectorAll('.program-item-speaker').forEach((s) => {
            const val = s.value;
            s.innerHTML = opts;
            s.value = val;
        });
    },

    async deleteEdition(editionId) {
        if (!confirm('¿Estás seguro de que quieres borrar esta edición?')) return;
        const { error } = await this.supabase.from('event_editions').delete().eq('id', editionId);
        if (!error) {
            this.currentEditions = this.currentEditions.filter((ed) => ed.id !== editionId);
            this.activeEditionId = null;
            this.renderEditionsList();
            this.showNotice('🗑️ Edición eliminada.');
        }
    },

    async handleSave() {
        const saveButton = document.getElementById('save-event-btn');
        const saveFooterBtn = document.getElementById('save-event-btn-footer');
        const originalText = saveButton ? saveButton.innerHTML : '';
        if (saveButton) {
            saveButton.disabled = true;
            saveButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Guardando...</span>';
        }
        if (saveFooterBtn) saveFooterBtn.disabled = true;

        const titleVal = document.getElementById('event-title').value.trim();
        if (!titleVal) {
            this.showNotice('⚠️ Ingresa un título para el evento antes de guardar.');
            if (saveButton) { saveButton.disabled = false; saveButton.innerHTML = originalText; }
            if (saveFooterBtn) saveFooterBtn.disabled = false;
            return;
        }

        let slugInput = document.getElementById('event-slug').value.trim();
        if (!slugInput) slugInput = titleVal;
        slugInput = slugInput
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9-]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '');
        document.getElementById('event-slug').value = slugInput;

        if (window.R2Uploader) {
            const urlsToCheck = [
                { val: document.getElementById('event-cover-url').value, label: 'Imagen de Portada' },
                { val: document.getElementById('event-seo-image-url').value, label: 'Miniatura SEO' },
            ];
            for (const item of urlsToCheck) {
                const check = window.R2Uploader.validateImageUrl(item.val, { allowEmpty: true });
                if (!check.valid) {
                    alert(`${item.label}: ${check.error}`);
                    if (saveButton) { saveButton.disabled = false; saveButton.innerHTML = originalText; }
                    if (saveFooterBtn) saveFooterBtn.disabled = false;
                    return;
                }
            }
        }

        const eventUpdates = {
            title: titleVal,
            slug: slugInput,
            cover_url: document.getElementById('event-cover-url').value.trim(),
            registration_url: document.getElementById('event-registration-url').value.trim(),
            is_public: document.getElementById('event-is-public').checked,
            main_content: {
                about: this.editors['event-about']?.getHTML() || '',
                callForPapers: this.editors['event-call-for-papers']?.getHTML() || '',
                seo: { imageUrl: document.getElementById('event-seo-image-url').value.trim() },
            },
            registration_thank_you_message: this.editors['event-thank-you-message']?.getHTML() || '',
            user_id: this.user.id,
        };

        const { data: savedEvent, error: eventError } = await this.supabase
            .from('events')
            .upsert(this.editMode ? { id: this.currentEvent.id, ...eventUpdates } : eventUpdates)
            .select()
            .single();

        if (eventError) {
            console.error('Error al guardar evento:', eventError);
            this.showNotice('❌ Error al guardar el evento. Revisa el slug o los permisos.');
            if (saveButton) { saveButton.disabled = false; saveButton.innerHTML = originalText; }
            if (saveFooterBtn) saveFooterBtn.disabled = false;
            return;
        }

        this.currentEvent = savedEvent;
        this.editMode = true;
        sessionStorage.setItem('activeEvent', JSON.stringify(savedEvent));

        const editionEditor = document.getElementById('edition-editor-container');
        if (editionEditor && editionEditor.style.display !== 'none' && this.activeEditionId) {
            const program = Array.from(document.querySelectorAll('#program-items-container .item-fieldset')).map((el) => ({
                date: el.querySelector('.program-item-date').value || null,
                startTime: el.querySelector('.program-item-start-time').value,
                endTime: el.querySelector('.program-item-end-time').value,
                title: el.querySelector('.program-item-title').value,
                speaker_name: el.querySelector('.program-item-speaker').value,
                itemCoverUrl: el.querySelector('.program-item-cover-url').value.trim(),
                description: el.querySelector('.program-item-description').value,
                linkText: el.querySelector('.program-item-link-text')?.value.trim() || '',
                linkUrl: el.querySelector('.program-item-link-url')?.value.trim() || '',
            }));

            const speakers = Array.from(document.querySelectorAll('#speakers-list-container .item-fieldset')).map((el) => ({
                name: el.querySelector('.speaker-name').value.trim(),
                email: el.querySelector('.speaker-email')?.value.trim() || '',
                avatarUrl: el.querySelector('.speaker-avatar').value.trim(),
                bio: el.querySelector('.speaker-bio').value,
                social1: el.querySelector('.speaker-social1').value.trim(),
                social2: el.querySelector('.speaker-social2').value.trim(),
                social3: el.querySelector('.speaker-social3').value.trim(),
            }));

            const selectedSessions = Array.from(document.querySelectorAll('input[name="associated_session"]:checked')).map((cb) => Number(cb.value));

            const editionDataToSave = {
                event_id: this.currentEvent.id,
                edition_name: document.getElementById('edition-name').value.trim() || 'Edición Principal',
                start_date: document.getElementById('edition-start-date').value || null,
                end_date: document.getElementById('edition-end-date').value || null,
                location: document.getElementById('edition-location').value.trim(),
                program,
                speakers,
                selected_sessions: selectedSessions,
                countdown_enabled: document.getElementById('edition-countdown-enabled').checked,
                countdown_time: document.getElementById('edition-countdown-time').value || null,
            };
            if (this.activeEditionId !== 'new') editionDataToSave.id = this.activeEditionId;
            const { data: savedEdition } = await this.supabase.from('event_editions').upsert([editionDataToSave]).select().maybeSingle();
            if (savedEdition?.id) this.activeEditionId = savedEdition.id;
        }

        if (saveButton) {
            saveButton.disabled = false;
            saveButton.innerHTML = '<i class="fa-solid fa-check"></i> <span>¡Guardado!</span>';
            setTimeout(() => { saveButton.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> <span>Guardar cambios</span>'; }, 2000);
        }
        if (saveFooterBtn) saveFooterBtn.disabled = false;

        this.showNotice('✅ Evento guardado y actualizado.');
        await this.loadEventData();
    },
};

window.EventEditorApp = EventEditorApp;
document.addEventListener('DOMContentLoaded', () => EventEditorApp.init());
