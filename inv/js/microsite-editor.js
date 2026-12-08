// =============================================================================
// Editor de Microsites — Epistecnología (/inv/js/microsite-editor.js)
// 4 pasos guiados, barra sticky de publicación, Quill v2, R2, IA y tarjetas visuales
// =============================================================================

const MicrositeEditorApp = {
    supabase: null,
    user: null,
    currentProject: null,
    summaryEditor: null,
    toastTimer: null,
    syncState: {
        researchers: { items: [], expanded: false, query: '' },
        sessions: { items: [], expanded: false, query: '' },
        posts: { items: [], expanded: false, query: '' },
    },

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { alert('Debes iniciar sesión.'); window.location.href = '/'; return; }
        this.user = session.user;

        const activeProjectString = sessionStorage.getItem('activeProject');
        if (!activeProjectString) { alert('Selecciona un proyecto primero.'); window.location.href = '/inv/dashboard.html'; return; }
        this.currentProject = JSON.parse(activeProjectString);

        this.renderProjectHeaderMeta();
        this.setupStepNavigation();
        this.setupVisualPickers();
        this.initializeEditor();
        await this.loadMicrositeData();
        await this.loadRelatedData();
        await this.populateEventSelector();

        this.setupEventListeners();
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

    renderProjectHeaderMeta() {
        const titleEl = document.getElementById('editor-project-title');
        if (titleEl) {
            titleEl.textContent = this.currentProject?.title || 'Microsite de Proyecto';
            titleEl.title = this.currentProject?.title || '';
        }
        const doiBadge = document.getElementById('editor-project-doi');
        if (doiBadge && this.currentProject?.doi) {
            const span = doiBadge.querySelector('span');
            if (span) span.textContent = this.currentProject.doi.replace(/^https?:\/\/doi\.org\//i, '');
            doiBadge.style.display = 'inline-flex';
        }
    },

    setupStepNavigation() {
        const tabs = document.querySelectorAll('.stepper-tab');
        const steps = document.querySelectorAll('.editor-step');

        const activateStep = (stepId) => {
            tabs.forEach((t) => {
                const isActive = t.dataset.step === stepId;
                t.classList.toggle('active', isActive);
                t.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            steps.forEach((s) => s.classList.toggle('active', s.id === stepId));
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };

        tabs.forEach((tab) => {
            tab.addEventListener('click', () => activateStep(tab.dataset.step));
        });

        document.querySelectorAll('[data-goto]').forEach((btn) => {
            btn.addEventListener('click', () => activateStep(btn.dataset.goto));
        });
    },

    setupVisualPickers() {
        const templateSelect = document.getElementById('template-style-select');
        const paletteSelect = document.getElementById('color-palette-select');

        document.querySelectorAll('.visual-choice-card[data-picker="template"]').forEach((card) => {
            card.addEventListener('click', () => {
                if (templateSelect) templateSelect.value = card.dataset.value;
                this.syncVisualPickers();
            });
        });

        document.querySelectorAll('.visual-choice-card[data-picker="palette"]').forEach((card) => {
            card.addEventListener('click', () => {
                if (paletteSelect) paletteSelect.value = card.dataset.value;
                this.syncVisualPickers();
            });
        });
    },

    syncVisualPickers() {
        const tplVal = document.getElementById('template-style-select')?.value || 'modern';
        const palVal = document.getElementById('color-palette-select')?.value || 'dark';

        document.querySelectorAll('.visual-choice-card[data-picker="template"]').forEach((card) => {
            const active = card.dataset.value === tplVal;
            card.classList.toggle('is-selected', active);
            card.setAttribute('aria-checked', active ? 'true' : 'false');
        });

        document.querySelectorAll('.visual-choice-card[data-picker="palette"]').forEach((card) => {
            const active = card.dataset.value === palVal;
            card.classList.toggle('is-selected', active);
            card.setAttribute('aria-checked', active ? 'true' : 'false');
        });
    },

    updateImagePreview(url, imgId, emptyId) {
        const img = document.getElementById(imgId);
        const empty = document.getElementById(emptyId);
        if (!img || !empty) return;
        const cleanUrl = (url || '').trim();
        if (cleanUrl) {
            img.src = cleanUrl;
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

    async loadRelatedData() {
        const [researchers, sessions, posts] = await Promise.all([
            this.fetchResearchers(), this.fetchSessions(), this.fetchPosts()
        ]);
        this.renderResearchers(researchers);
        this.renderSessions(sessions);
        this.renderPosts(posts);
    },

    async fetchResearchers() {
        if (!this.currentProject.authors || this.currentProject.authors.length === 0) return [];
        const { data } = await this.supabase.from('profiles').select('display_name, avatar_url').in('display_name', this.currentProject.authors);
        return data || [];
    },

    async fetchSessions() {
        const { data } = await this.supabase
            .from('sessions')
            .select('id, session_title, scheduled_at, status')
            .eq('project_title', this.currentProject.title)
            .order('scheduled_at', { ascending: false });
        return data || [];
    },

    async fetchPosts() {
        const { data, error } = await this.supabase.from('posts')
            .select('id, title, status, updated_at')
            .eq('project_id', this.currentProject.id)
            .eq('status', 'published')
            .order('updated_at', { ascending: false });

        if (error) console.error('Error al cargar artículos:', error);
        return data || [];
    },

    renderPaginatedSyncColumn(key, config) {
        const state = this.syncState[key];
        const container = document.getElementById(config.containerId);
        const countBadge = document.getElementById(config.countId);
        const searchWrap = document.getElementById(config.searchWrapId);
        const toggleBtn = document.getElementById(config.toggleBtnId);
        if (!container) return;

        const allItems = state.items || [];
        if (countBadge) countBadge.textContent = String(allItems.length);
        if (searchWrap) searchWrap.style.display = allItems.length > 5 ? 'block' : 'none';

        const q = (state.query || '').toLowerCase().trim();
        const filtered = q
            ? allItems.filter((item) => config.getSearchText(item).toLowerCase().includes(q))
            : allItems;

        if (filtered.length === 0) {
            container.innerHTML = `<p class="form-hint" style="margin:0;">${q ? 'Sin coincidencias para tu filtro.' : config.emptyMessage}</p>`;
            if (toggleBtn) toggleBtn.style.display = 'none';
            return;
        }

        const visible = state.expanded ? filtered : filtered.slice(0, 5);
        container.innerHTML = visible.map(config.renderItem).join('');

        if (toggleBtn) {
            if (filtered.length > 5) {
                toggleBtn.style.display = 'block';
                toggleBtn.textContent = state.expanded
                    ? 'Mostrar menos'
                    : `Ver todas (${filtered.length})`;
            } else {
                toggleBtn.style.display = 'none';
            }
        }
    },

    renderResearchers(profiles) {
        const authorNames = Array.isArray(this.currentProject.authors)
            ? this.currentProject.authors.filter(Boolean)
            : [];
        this.syncState.researchers.items = authorNames.map((name) => {
            const profile = (profiles || []).find((p) => p.display_name === name);
            return {
                name,
                avatarUrl: profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(name || 'researcher')}`,
            };
        });
        this.drawResearchersColumn();
    },

    drawResearchersColumn() {
        this.renderPaginatedSyncColumn('researchers', {
            containerId: 'researchers-preview-container',
            countId: 'researchers-count',
            searchWrapId: 'researchers-search-wrap',
            toggleBtnId: 'researchers-toggle-btn',
            emptyMessage: 'Sin autores vinculados aún.',
            getSearchText: (item) => item.name || '',
            renderItem: (item) => `
                <div class="preview-card">
                    <img src="${item.avatarUrl}" alt="Avatar">
                    <div class="preview-card__copy">
                        <h5 title="${item.name}">${item.name}</h5>
                    </div>
                </div>
            `,
        });
    },

    renderSessions(sessions) {
        this.syncState.sessions.items = Array.isArray(sessions) ? sessions : [];
        this.drawSessionsColumn();
    },

    drawSessionsColumn() {
        this.renderPaginatedSyncColumn('sessions', {
            containerId: 'sessions-preview-container',
            countId: 'sessions-count',
            searchWrapId: 'sessions-search-wrap',
            toggleBtnId: 'sessions-toggle-btn',
            emptyMessage: 'No hay sesiones LiveRoom vinculadas.',
            getSearchText: (s) => `${s.session_title || ''} ${s.status || ''}`,
            renderItem: (s) => {
                const dateLabel = s.scheduled_at
                    ? new Date(s.scheduled_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'Sin fecha';
                return `
                    <div class="preview-card">
                        <i class="fa-solid fa-video text-accent"></i>
                        <div class="preview-card__copy">
                            <h5 title="${s.session_title || 'Sesión'}">${s.session_title || 'Sesión Live'}</h5>
                            <small>${dateLabel}${s.status ? ` · ${s.status}` : ''}</small>
                        </div>
                    </div>
                `;
            },
        });
    },

    renderPosts(posts) {
        this.syncState.posts.items = Array.isArray(posts) ? posts : [];
        this.drawPostsColumn();
    },

    drawPostsColumn() {
        this.renderPaginatedSyncColumn('posts', {
            containerId: 'posts-preview-container',
            countId: 'posts-count',
            searchWrapId: 'posts-search-wrap',
            toggleBtnId: 'posts-toggle-btn',
            emptyMessage: 'No hay artículos publicados todavía.',
            getSearchText: (p) => p.title || '',
            renderItem: (p) => {
                const dateLabel = p.updated_at
                    ? new Date(p.updated_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'Publicado';
                return `
                    <div class="preview-card">
                        <i class="fa-solid fa-file-lines text-accent"></i>
                        <div class="preview-card__copy">
                            <h5 title="${p.title}">${p.title}</h5>
                            <small>${dateLabel}</small>
                        </div>
                    </div>
                `;
            },
        });
    },

    async populateEventSelector() {
        const select = document.getElementById('associated-event-select');
        if (!select) return;

        select.innerHTML = '<option value="">-- Ningún evento asociado --</option>';

        const { data: events, error } = await this.supabase.from('events')
            .select('id, title')
            .eq('user_id', this.user.id);

        if (error) console.error('Error al cargar eventos:', error);

        if (events && events.length > 0) {
            events.forEach((event) => {
                const option = document.createElement('option');
                option.value = event.id.toString();
                option.textContent = event.title;
                select.appendChild(option);
            });
        }

        if (this.currentProject && this.currentProject.associated_event_id) {
            select.value = this.currentProject.associated_event_id.toString();
        }
    },

    async loadMicrositeData() {
        const { data, error } = await this.supabase
            .from('projects')
            .select('microsite_content, microsite_is_public, associated_event_id, template_style, color_palette, slug')
            .eq('id', this.currentProject.id)
            .single();

        if (error) return alert('Error cargando datos del microsite.');

        this.currentProject.microsite_content = data.microsite_content;
        this.currentProject.microsite_is_public = data.microsite_is_public;
        this.currentProject.associated_event_id = data.associated_event_id;
        this.currentProject.slug = data.slug;
        this.currentProject.template_style = data.template_style;
        this.currentProject.color_palette = data.color_palette;
        this.populateForm();
    },

    populateForm() {
        const content = this.currentProject.microsite_content || {};
        const coverUrl = content.cover?.imageUrl || '';
        const seoUrl = content.seo?.imageUrl || '';

        document.getElementById('cover-headline').value = content.cover?.headline || '';
        document.getElementById('cover-image-url').value = coverUrl;
        document.getElementById('seo-image-url').value = seoUrl;
        document.getElementById('microsite-is-public').checked = this.currentProject.microsite_is_public || false;
        document.getElementById('template-style-select').value = this.currentProject.template_style || 'modern';
        document.getElementById('color-palette-select').value = this.currentProject.color_palette || 'dark';
        document.getElementById('project-slug').value = this.currentProject.slug || '';

        this.updateImagePreview(coverUrl, 'cover-preview-img', 'cover-preview-empty');
        this.updateImagePreview(seoUrl, 'seo-preview-img', 'seo-preview-empty');
        this.syncVisualPickers();

        if (this.currentProject.associated_event_id) {
            const evSel = document.getElementById('associated-event-select');
            if (evSel) evSel.value = this.currentProject.associated_event_id.toString();
        }

        const modulesContainer = document.getElementById('custom-modules-container');
        modulesContainer.innerHTML = '';
        if (content.custom_modules && Array.isArray(content.custom_modules) && content.custom_modules.length > 0) {
            content.custom_modules.forEach((moduleData) => this.createModule(moduleData.type, moduleData));
        } else {
            this.refreshModulesEmptyState();
        }

        if (!this.summaryEditor) this.initializeEditor();
        this.summaryEditor?.setHTML(content.summary?.content || '');
        this.updatePublicStatusText();
    },

    updatePublicStatusText() {
        const checkbox = document.getElementById('microsite-is-public');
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

    initializeEditor() {
        if (this.summaryEditor) return;
        if (!window.QuillHelper) {
            console.error('QuillHelper no cargó correctamente.');
            return;
        }
        this.summaryEditor = window.QuillHelper.create('#summary-content', {
            placeholder: 'Desarrolla el contenido central de tu investigación...',
            folder: 'microsites',
            supabase: this.supabase,
            minHeight: '240px',
        });
    },

    getPublicUrl(slug) {
        const clean = (slug || '').trim();
        if (!clean) return '';
        return `${window.location.origin}/site.html?slug=${encodeURIComponent(clean)}`;
    },

    setupEventListeners() {
        const saveBtn = document.getElementById('save-btn-header');
        const saveBtnFooter = document.getElementById('save-btn-footer');
        saveBtn?.addEventListener('click', (e) => this.handleFormSubmit(e));
        saveBtnFooter?.addEventListener('click', (e) => this.handleFormSubmit(e));

        const copyBtn = document.getElementById('copy-microsite-url-btn');
        copyBtn?.addEventListener('click', async () => {
            const slug = document.getElementById('project-slug').value.trim();
            if (!slug) {
                this.showNotice('⚠️ Asigna primero un Slug en el Paso 1 y guarda el microsite.');
                return;
            }
            const shareUrl = `https://epistecnologia.com/p/${encodeURIComponent(slug)}`;
            try {
                await navigator.clipboard.writeText(shareUrl);
                this.showNotice('✅ URL copiada: ' + shareUrl);
            } catch {
                this.showNotice('URL del microsite: ' + shareUrl);
            }
        });

        const previewBtn = document.getElementById('preview-btn-header');
        previewBtn?.addEventListener('click', (e) => {
            e.preventDefault();
            const slug = document.getElementById('project-slug').value.trim();
            if (!slug) {
                this.showNotice('⚠️ Asigna un Slug en el Paso 1 y guarda antes de ver la página pública.');
                return;
            }
            window.open(`/site.html?slug=${encodeURIComponent(slug)}`, '_blank', 'noopener,noreferrer');
        });

        document.getElementById('microsite-is-public')?.addEventListener('change', () => this.updatePublicStatusText());

        // Previsualización en vivo al pegar/editar URLs de portada y SEO
        document.getElementById('cover-image-url')?.addEventListener('input', (e) => {
            this.updateImagePreview(e.target.value, 'cover-preview-img', 'cover-preview-empty');
        });
        document.getElementById('seo-image-url')?.addEventListener('input', (e) => {
            this.updateImagePreview(e.target.value, 'seo-preview-img', 'seo-preview-empty');
        });

        document.querySelectorAll('.btn-add-mod').forEach((btn) => {
            btn.addEventListener('click', (e) => this.createModule(e.target.closest('button').dataset.type));
        });

        this.setupImageUploads();

        document.querySelectorAll('.ai-button, .ai-button-text').forEach((btn) => {
            btn.addEventListener('click', (e) => this.handleAIGeneration(e));
        });

        // Controles de Paso 3 (Conexiones: filtros, expandir/colapsar y accesos directos con activeProject)
        const syncBindings = [
            { key: 'researchers', inputId: 'researchers-search-input', toggleId: 'researchers-toggle-btn', draw: () => this.drawResearchersColumn() },
            { key: 'sessions', inputId: 'sessions-search-input', toggleId: 'sessions-toggle-btn', draw: () => this.drawSessionsColumn() },
            { key: 'posts', inputId: 'posts-search-input', toggleId: 'posts-toggle-btn', draw: () => this.drawPostsColumn() },
        ];

        syncBindings.forEach(({ key, inputId, toggleId, draw }) => {
            document.getElementById(inputId)?.addEventListener('input', (e) => {
                this.syncState[key].query = e.target.value;
                draw();
            });
            document.getElementById(toggleId)?.addEventListener('click', () => {
                this.syncState[key].expanded = !this.syncState[key].expanded;
                draw();
            });
        });

        const persistActiveProject = () => {
            if (!this.currentProject) return;
            sessionStorage.setItem('activeProject', JSON.stringify({
                ...this.currentProject,
                id: this.currentProject.id,
                title: this.currentProject.title,
                doi: this.currentProject.doi || null,
            }));
        };

        document.getElementById('btn-create-session-from-microsite')?.addEventListener('click', () => {
            persistActiveProject();
            window.location.href = '/inv/configurar-sesion.html';
        });

        document.getElementById('btn-write-post-from-microsite')?.addEventListener('click', () => {
            persistActiveProject();
            window.location.href = '/inv/editor.html';
        });
    },

    setupImageUploads() {
        const fileInputs = [
            { id: 'file-cover-image', target: 'cover-image-url', imgId: 'cover-preview-img', emptyId: 'cover-preview-empty' },
            { id: 'file-seo-image', target: 'seo-image-url', imgId: 'seo-preview-img', emptyId: 'seo-preview-empty' },
        ];

        fileInputs.forEach(({ id, target, imgId, emptyId }) => {
            const el = document.getElementById(id);
            const urlInput = document.getElementById(target);
            if (el && window.R2Uploader) {
                window.R2Uploader.bindInputUploader({
                    fileInput: el,
                    urlInput: urlInput,
                    folder: 'microsites',
                    supabase: this.supabase,
                    onSuccess: (url) => this.updateImagePreview(url, imgId, emptyId),
                });
                urlInput?.addEventListener('change', () => this.updateImagePreview(urlInput.value, imgId, emptyId));
            }
        });
    },

    async handleSponsorLogoUpload(inputEl) {
        const file = inputEl.files?.[0];
        if (!file || !window.R2Uploader) return;
        const uploadBtn = inputEl.nextElementSibling;
        const textInput = inputEl.previousElementSibling;
        const originalHtml = uploadBtn.innerHTML;
        uploadBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        uploadBtn.disabled = true;
        try {
            const { url } = await window.R2Uploader.uploadFile(file, {
                folder: 'microsites',
                supabase: this.supabase,
            });
            textInput.value = url;
            this.showNotice('✅ Logo subido a Cloudflare R2.');
        } catch (err) {
            alert(err.message || 'Error al subir el logo.');
        } finally {
            uploadBtn.innerHTML = originalHtml;
            uploadBtn.disabled = false;
            inputEl.value = '';
        }
    },

    async handleAIGeneration(e) {
        const btn = e.target.closest('button');
        const targetId = btn?.dataset?.target;
        if (!targetId) return;

        const originalHtml = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btn.disabled = true;

        try {
            const projectTitle = this.currentProject?.title || 'Proyecto científico';
            const projectDesc = this.currentProject?.description || '';
            const currentValue = targetId === 'summary-content'
                ? (this.summaryEditor?.getText() || '')
                : (document.getElementById(targetId)?.value || '');
            const textContent = `Proyecto: ${projectTitle}. ${projectDesc}${currentValue ? `\nTexto actual: ${currentValue}` : ''}`.trim();

            let customPrompt;
            if (targetId === 'cover-headline') {
                customPrompt = 'Genera un titular principal breve, atractivo y riguroso para la portada de este proyecto científico (máximo 10 palabras). Devuelve ÚNICAMENTE el titular, sin comillas ni explicaciones.';
            } else {
                customPrompt = 'Redacta o mejora el resumen divulgativo de este proyecto en HTML limpio (usando <p>, <strong>, <ul> si ayuda). Tono claro, cercano y riguroso. Devuelve ÚNICAMENTE el HTML sin bloques markdown.';
            }

            const { data, error } = await this.supabase.functions.invoke('generate-text', {
                body: {
                    textContent,
                    promptType: 'generate_from_instructions',
                    customPrompt,
                },
            });

            if (error) throw error;
            if (data?.error) throw new Error(data.error);

            const aiResult = (data?.result || '').trim();
            if (!aiResult) throw new Error('La IA devolvió una respuesta vacía.');

            if (targetId === 'summary-content') {
                const cleanHtml = aiResult.replace(/^```html\s*/i, '').replace(/```$/i, '').trim();
                this.summaryEditor?.setHTML(cleanHtml);
            } else {
                const targetEl = document.getElementById(targetId);
                if (targetEl) targetEl.value = aiResult.replace(/^["'«]|["'»]$/g, '').trim();
            }
            this.showNotice('✨ Contenido generado con IA.');
        } catch (error) {
            console.error('AI Error:', error);
            this.showNotice('⚠️ El servicio de IA no está disponible en este momento.');
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    },

    refreshModulesEmptyState() {
        const container = document.getElementById('custom-modules-container');
        if (!container) return;
        const hasCards = container.querySelectorAll('.module-card').length > 0;
        const existingEmpty = container.querySelector('.modules-empty-hint');
        if (!hasCards && !existingEmpty) {
            container.innerHTML = '<div class="modules-empty-hint">Aún no has añadido módulos personalizados. Usa los botones inferiores para insertar Texto, Video, Suscripción, Patrocinadores o Timeline.</div>';
        } else if (hasCards && existingEmpty) {
            existingEmpty.remove();
        }
    },

    createModule(type, initialData = null) {
        const modulesContainer = document.getElementById('custom-modules-container');
        const emptyHint = modulesContainer.querySelector('.modules-empty-hint');
        if (emptyHint) emptyHint.remove();

        const moduleId = initialData ? initialData.id : `module-${Date.now()}`;
        const moduleCard = document.createElement('div');
        moduleCard.classList.add('module-card');
        moduleCard.setAttribute('data-module-id', moduleId);
        moduleCard.setAttribute('data-module-type', type);

        let contentHtml = '';
        let headerTitle = 'Módulo';
        let iconHtml = '';
        const data = initialData || {};

        if (type === 'text') {
            headerTitle = 'Bloque de Texto';
            iconHtml = '<i class="fa-solid fa-align-left text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de la sección</label><input type="text" class="module-title" value="${data.title || ''}" placeholder="Ej: Metodología o Hallazgos clave"></div>
                <div class="form-group mb-0"><label>Contenido (texto o HTML limpio)</label><textarea class="module-content" placeholder="Desarrolla esta sección...">${data.content || ''}</textarea></div>
            `;
        } else if (type === 'embed') {
            headerTitle = 'Video / Embed';
            iconHtml = '<i class="fa-solid fa-play text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título</label><input type="text" class="module-title" value="${data.title || ''}" placeholder="Ej: Video-abstract del proyecto"></div>
                <div class="form-group mb-0"><label>URL de YouTube o Vimeo</label><input type="text" class="module-content" value="${data.content || ''}" placeholder="https://www.youtube.com/watch?v=..."></div>
            `;
        } else if (type === 'subscription') {
            headerTitle = 'Suscripción / Newsletter';
            iconHtml = '<i class="fa-solid fa-envelope text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título principal</label><input type="text" class="module-title" value="${data.title || ''}" placeholder="Ej: Sigue las novedades del proyecto"></div>
                <div class="form-group mb-2"><label>Mensaje motivador</label><input type="text" class="module-text" value="${data.text || ''}" placeholder="Recibe avances, datasets y nuevas publicaciones..."></div>
                <div class="form-group mb-0"><label>Enlace externo (Substack, Mailchimp o formulario)</label><input type="text" class="module-url" value="${data.url || ''}" placeholder="https://..."></div>
            `;
        } else if (type === 'sponsors') {
            headerTitle = 'Patrocinadores / Apoyos';
            iconHtml = '<i class="fa-solid fa-handshake text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de sección</label><input type="text" class="module-title" value="${data.title || 'Con el apoyo de'}"></div>
                <div class="sponsors-list-editor"></div>
                <button type="button" class="btn-add-item"><i class="fa-solid fa-plus"></i> Añadir Patrocinador</button>
            `;
        } else if (type === 'timeline') {
            headerTitle = 'Timeline (Hitos)';
            iconHtml = '<i class="fa-solid fa-stream text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de sección</label><input type="text" class="module-title" value="${data.title || 'Hitos del Proyecto'}"></div>
                <div class="timeline-list-editor"></div>
                <button type="button" class="btn-add-item"><i class="fa-solid fa-plus"></i> Añadir Hito</button>
            `;
        }

        const customLabel = data.title ? `${headerTitle}: ${data.title}` : headerTitle;

        moduleCard.innerHTML = `
            <div class="module-header" onclick="MicrositeEditorApp.toggleModuleCollapse(this)">
                <h4 style="pointer-events:none;"><i class="fa-solid fa-chevron-down toggle-collapse-icon"></i> ${iconHtml} <span class="module-header-label">${customLabel}</span></h4>
                <div class="module-card-actions" onclick="event.stopPropagation();">
                    <button type="button" class="mod-btn" onclick="MicrositeEditorApp.moveModule(this, 'up')" title="Subir"><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="mod-btn" onclick="MicrositeEditorApp.moveModule(this, 'down')" title="Bajar"><i class="fa-solid fa-arrow-down"></i></button>
                    <button type="button" class="mod-btn delete" onclick="MicrositeEditorApp.removeModule(this)" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
            <div class="module-body">
                ${contentHtml}
            </div>
        `;

        modulesContainer.appendChild(moduleCard);

        const titleInput = moduleCard.querySelector('.module-title');
        const labelSpan = moduleCard.querySelector('.module-header-label');
        titleInput?.addEventListener('input', () => {
            const v = titleInput.value.trim();
            if (labelSpan) labelSpan.textContent = v ? `${headerTitle}: ${v}` : headerTitle;
        });

        if (type === 'sponsors') {
            const listContainer = moduleCard.querySelector('.sponsors-list-editor');
            moduleCard.querySelector('.btn-add-item').addEventListener('click', () => this.addSponsorFields(listContainer));
            if (data.sponsors) data.sponsors.forEach((s) => this.addSponsorFields(listContainer, s));
        } else if (type === 'timeline') {
            const listContainer = moduleCard.querySelector('.timeline-list-editor');
            moduleCard.querySelector('.btn-add-item').addEventListener('click', () => this.addTimelineFields(listContainer));
            if (data.milestones) data.milestones.forEach((m) => this.addTimelineFields(listContainer, m));
        }
    },

    removeModule(btn) {
        btn.closest('.module-card')?.remove();
        this.refreshModulesEmptyState();
    },

    toggleModuleCollapse(headerElement) {
        const card = headerElement.closest('.module-card');
        if (card) card.classList.toggle('collapsed');
    },

    moveModule(btn, direction) {
        const card = btn.closest('.module-card');
        const container = card.parentNode;
        if (direction === 'up' && card.previousElementSibling) {
            container.insertBefore(card, card.previousElementSibling);
        } else if (direction === 'down' && card.nextElementSibling) {
            container.insertBefore(card.nextElementSibling, card);
        }
    },

    addSponsorFields(container, data = {}) {
        const div = document.createElement('div');
        div.className = 'item-fieldset';
        div.innerHTML = `
            <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()" aria-label="Eliminar patrocinador">&times;</button>
            <div class="form-group mb-2">
                <label>Logo del Patrocinador</label>
                <div class="input-with-upload">
                    <input type="text" class="sponsor-logo-url" placeholder="Sube un logo o pega una URL..." value="${data.logoUrl || ''}">
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" style="display:none;" onchange="MicrositeEditorApp.handleSponsorLogoUpload(this)">
                    <button type="button" class="btn-upload" onclick="this.previousElementSibling.click()"><i class="fa-solid fa-cloud-arrow-up"></i> Subir</button>
                </div>
            </div>
            <div class="form-group mb-0"><label>Enlace Web</label><input type="text" class="sponsor-site-url" placeholder="https://..." value="${data.siteUrl || ''}"></div>
        `;
        container.appendChild(div);
    },

    addTimelineFields(container, data = {}) {
        const div = document.createElement('div');
        div.className = 'item-fieldset';
        div.innerHTML = `
            <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()" aria-label="Eliminar hito">&times;</button>
            <div class="form-group mb-2"><label>Fecha (Ej: Mayo 2025)</label><input type="text" class="milestone-date" value="${data.date || ''}"></div>
            <div class="form-group mb-2"><label>Título del hito</label><input type="text" class="milestone-title" value="${data.title || ''}"></div>
            <div class="form-group mb-0"><label>Descripción</label><textarea class="milestone-description" style="min-height:60px;">${data.description || ''}</textarea></div>
        `;
        container.appendChild(div);
    },

    async handleFormSubmit(event) {
        if (event) event.preventDefault();

        const saveBtn = document.getElementById('save-btn-header');
        const saveBtnFooter = document.getElementById('save-btn-footer');
        const originalText = saveBtn ? saveBtn.innerHTML : '';
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Guardando...</span>';
        }
        if (saveBtnFooter) saveBtnFooter.disabled = true;

        let slugInput = document.getElementById('project-slug').value.trim();
        slugInput = slugInput.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
        document.getElementById('project-slug').value = slugInput;

        if (window.R2Uploader) {
            const urlsToCheck = [
                { val: document.getElementById('cover-image-url').value, label: 'Imagen de Portada' },
                { val: document.getElementById('seo-image-url').value, label: 'Miniatura SEO' },
            ];
            for (const item of urlsToCheck) {
                const check = window.R2Uploader.validateImageUrl(item.val, { allowEmpty: true });
                if (!check.valid) {
                    alert(`${item.label}: ${check.error}`);
                    if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = originalText; }
                    if (saveBtnFooter) saveBtnFooter.disabled = false;
                    return;
                }
            }
        }

        const micrositeData = {
            cover: { headline: document.getElementById('cover-headline').value, imageUrl: document.getElementById('cover-image-url').value.trim() },
            seo: { imageUrl: document.getElementById('seo-image-url').value.trim() },
            summary: { content: this.summaryEditor ? this.summaryEditor.getHTML() : '' },
            custom_modules: [],
        };

        document.querySelectorAll('#custom-modules-container .module-card').forEach((moduleEl) => {
            const type = moduleEl.dataset.moduleType;
            const moduleData = { id: moduleEl.dataset.moduleId, type, title: moduleEl.querySelector('.module-title').value };

            if (type === 'text' || type === 'embed') {
                moduleData.content = moduleEl.querySelector('.module-content').value;
            } else if (type === 'subscription') {
                moduleData.text = moduleEl.querySelector('.module-text').value;
                moduleData.url = moduleEl.querySelector('.module-url').value;
            } else if (type === 'sponsors') {
                moduleData.sponsors = Array.from(moduleEl.querySelectorAll('.item-fieldset')).map((el) => ({
                    logoUrl: el.querySelector('.sponsor-logo-url').value,
                    siteUrl: el.querySelector('.sponsor-site-url').value,
                }));
            } else if (type === 'timeline') {
                moduleData.milestones = Array.from(moduleEl.querySelectorAll('.item-fieldset')).map((el) => ({
                    date: el.querySelector('.milestone-date').value,
                    title: el.querySelector('.milestone-title').value,
                    description: el.querySelector('.milestone-description').value,
                }));
            }
            micrositeData.custom_modules.push(moduleData);
        });

        const updates = {
            microsite_content: micrositeData,
            microsite_is_public: document.getElementById('microsite-is-public').checked,
            template_style: document.getElementById('template-style-select').value,
            color_palette: document.getElementById('color-palette-select').value,
            associated_event_id: document.getElementById('associated-event-select').value || null,
            slug: slugInput,
        };

        const { error } = await this.supabase.from('projects').update(updates).eq('id', this.currentProject.id);

        if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = originalText; }
        if (saveBtnFooter) saveBtnFooter.disabled = false;

        if (error) {
            console.error('Error al guardar:', error);
            this.showNotice('❌ Error al guardar los cambios. Revisa la consola.');
        } else {
            this.currentProject.slug = slugInput;
            this.currentProject.microsite_is_public = updates.microsite_is_public;
            this.currentProject.template_style = updates.template_style;
            this.currentProject.color_palette = updates.color_palette;
            this.currentProject.associated_event_id = updates.associated_event_id;
            sessionStorage.setItem('activeProject', JSON.stringify(this.currentProject));
            this.showNotice('✅ Microsite guardado y actualizado.');
        }
    },
};

document.addEventListener('DOMContentLoaded', () => MicrositeEditorApp.init());
