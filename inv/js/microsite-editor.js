// =================================================================
// ARCHIVO ACTUALIZADO: /inv/js/microsite-editor.js (Constructor SaaS)
// Funciones: Drag&Drop (Flechas), Subida R2, IA y Gestor de Slug.
// =================================================================

const MicrositeEditorApp = {
    supabase: null,
    user: null,
    currentProject: null,
    summaryEditor: null,

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { alert('Debes iniciar sesión.'); window.location.href='/'; return; }
        this.user = session.user;

        const activeProjectString = sessionStorage.getItem('activeProject');
        if (!activeProjectString) { alert('Selecciona un proyecto primero.'); window.location.href='/inv/dashboard.html'; return; }
        this.currentProject = JSON.parse(activeProjectString);

        this.initializeEditor();
        await this.loadMicrositeData();
        await this.loadRelatedData();
        await this.populateEventSelector();

        this.setupEventListeners();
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
        const { data } = await this.supabase.from('sessions').select('id, session_title').eq('project_title', this.currentProject.title);
        return data || [];
    },

    async fetchPosts() {
        const { data, error } = await this.supabase.from('posts')
            .select('title, status')
            .eq('project_id', this.currentProject.id)
            .eq('status', 'published');
        
        if (error) console.error("Error al cargar artículos:", error);
        return data || [];
    },

    renderResearchers(profiles) {
        const container = document.getElementById('researchers-preview-container');
        const authorNames = this.currentProject.authors || [];
        if (authorNames.length === 0) { container.innerHTML = '<p>No hay autores.</p>'; return; }
        container.innerHTML = authorNames.map(name => {
            const profile = profiles.find(p => p.display_name === name);
            const avatarUrl = profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(name || 'researcher')}`;
            return `<div class="preview-card"><img src="${avatarUrl}" alt="Avatar"><h5>${name}</h5></div>`;
        }).join('');
    },

    renderSessions(sessions) {
        const container = document.getElementById('sessions-preview-container');
        if (!container) return; // <-- Este es el seguro de vida que evita el cuelgue
        
        if (!sessions || sessions.length === 0) { 
            container.innerHTML = '<p class="form-hint" style="margin:0;">No hay sesiones grabadas.</p>'; 
            return; 
        }
        container.innerHTML = `
            <div class="preview-card">
                <i class="fa-solid fa-video text-accent" style="font-size: 1.2rem;"></i> 
                <h5 style="margin:0; font-size:0.85rem;">${sessions.length} sesión(es) detectada(s)</h5>
            </div>
        `;
    },

    renderPosts(posts) {
        const container = document.getElementById('posts-preview-container');
        if (!container) return;

        if (!posts || posts.length === 0) { 
            container.innerHTML = '<p class="form-hint" style="margin:0;">No hay artículos publicados.</p>'; 
            return; 
        }
        // Dibuja tarjetitas hermosas por cada artículo encontrado
        container.innerHTML = posts.map(p => `
            <div class="preview-card">
                <i class="fa-solid fa-file-lines text-accent" style="font-size: 1.2rem;"></i> 
                <h5 style="margin:0; font-size:0.85rem;">${p.title}</h5>
            </div>
        `).join('');
    },

    // 1. SELECTOR DE EVENTOS (Blindaje de tipos de datos)
    async populateEventSelector() {
        const select = document.getElementById('associated-event-select');
        if (!select) return;
        
        select.innerHTML = '<option value="">-- Ningún evento asociado --</option>'; 
        
        const { data: events, error } = await this.supabase.from('events')
            .select('id, title')
            .eq('user_id', this.user.id);
            
        if (error) console.error("Error al cargar eventos:", error);

        if (events && events.length > 0) {
            events.forEach(event => {
                const option = document.createElement('option'); 
                option.value = event.id.toString(); 
                option.textContent = event.title; 
                select.appendChild(option);
            });
        }

        // Si el proyecto ya tenía un evento guardado, lo seleccionamos
        if (this.currentProject && this.currentProject.associated_event_id) {
            select.value = this.currentProject.associated_event_id.toString();
        }
    },

    async loadMicrositeData() {
        // Traemos también el slug para editarlo
        const { data, error } = await this.supabase.from('projects').select('microsite_content, microsite_is_public, associated_event_id, template_style, color_palette, slug').eq('id', this.currentProject.id).single();
        if (error) return alert("Error cargando datos.");
        
        this.currentProject.microsite_content = data.microsite_content;
        this.currentProject.microsite_is_public = data.microsite_is_public;
        this.currentProject.associated_event_id = data.associated_event_id;
        this.currentProject.slug = data.slug;
        this.currentProject.template_style = data.template_style;
        this.currentProject.color_palette = data.color_palette;
        this.populateForm();
    },

    // 2. POBLAR FORMULARIO (Evitamos inyecciones nulas y marcamos el select)
    populateForm() {
        const content = this.currentProject.microsite_content || {};
        document.getElementById('cover-headline').value = content.cover?.headline || '';
        document.getElementById('cover-image-url').value = content.cover?.imageUrl || '';
        document.getElementById('seo-image-url').value = content.seo?.imageUrl || '';
        document.getElementById('microsite-is-public').checked = this.currentProject.microsite_is_public || false; 
        document.getElementById('template-style-select').value = this.currentProject.template_style || 'modern';
        document.getElementById('color-palette-select').value = this.currentProject.color_palette || 'dark';
        document.getElementById('project-slug').value = this.currentProject.slug || '';
        
        // Selección de Evento Segura
        if (this.currentProject.associated_event_id) {
            document.getElementById('associated-event-select').value = this.currentProject.associated_event_id.toString();
        }

        // Cargar módulos personalizados
        const modulesContainer = document.getElementById('custom-modules-container');
        modulesContainer.innerHTML = '';
        if (content.custom_modules && Array.isArray(content.custom_modules)) {
            content.custom_modules.forEach(moduleData => this.createModule(moduleData.type, moduleData));
        }

        // Poblar contenido enriquecido en Quill.js (compatible con HTML previo)
        if (!this.summaryEditor) this.initializeEditor();
        this.summaryEditor?.setHTML(content.summary?.content || '');
        this.updatePublicStatusText();
    },

    updatePublicStatusText() {
        const checkbox = document.getElementById('microsite-is-public');
        const text = document.getElementById('public-status-text');
        if (checkbox.checked) { text.textContent = "Público y Visible"; text.className = "status-text public"; } 
        else { text.textContent = "Borrador Privado"; text.className = "status-text"; }
    },

    // 3. INICIO DE QUILL.JS v2 (Tema Snow + Subida R2)
    initializeEditor() {
        if (this.summaryEditor) return;
        if (!window.QuillHelper) {
            console.error("QuillHelper no cargó correctamente.");
            return;
        }
        this.summaryEditor = window.QuillHelper.create('#summary-content', {
            placeholder: 'Desarrolla el contenido central de tu investigación...',
            folder: 'microsites',
            supabase: this.supabase,
            minHeight: '260px',
        });
    },

    setupEventListeners() {
        // --- BOTÓN PUBLICAR / GUARDAR ---
        const saveBtn = document.getElementById('save-btn-header');
        if (saveBtn) {
            saveBtn.addEventListener('click', (e) => this.handleFormSubmit(e));
        }

        // --- BOTÓN PREVISUALIZAR ---
        const previewBtn = document.getElementById('preview-btn-header');
        if (previewBtn) {
            previewBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const slug = document.getElementById('project-slug').value.trim();
                if (!slug) {
                    alert("⚠️ Por favor, asigna un enlace (Slug) y guarda el proyecto antes de previsualizar.");
                    return;
                }
                // ¡AQUÍ ESTÁ EL CAMBIO! Ahora usa la ruta limpia
                window.open(`/p/${encodeURIComponent(slug)}`, '_blank');
            });
        }

        document.getElementById('microsite-is-public')?.addEventListener('change', () => this.updatePublicStatusText());

        // Botones Agregar Módulos
        document.querySelectorAll('.btn-add-mod').forEach(btn => {
            btn.addEventListener('click', (e) => this.createModule(e.target.closest('button').dataset.type));
        });

        // Eventos para subida de imágenes (Cloudflare R2)
        this.setupImageUploads();

        // Eventos de IA (Simulada para Texto/Títulos)
        document.querySelectorAll('.ai-button, .ai-button-text').forEach(btn => {
            btn.addEventListener('click', (e) => this.handleAIGeneration(e));
        });
    },

    // --- SUBIDA DE IMÁGENES A CLOUDFLARE R2 ---
    setupImageUploads() {
        const fileInputs = [
            { id: 'file-cover-image', target: 'cover-image-url' },
            { id: 'file-seo-image', target: 'seo-image-url' }
        ];

        fileInputs.forEach(inputObj => {
            const el = document.getElementById(inputObj.id);
            const urlInput = document.getElementById(inputObj.target);
            if (el && window.R2Uploader) {
                window.R2Uploader.bindInputUploader({
                    fileInput: el,
                    urlInput: urlInput,
                    folder: 'microsites',
                    supabase: this.supabase,
                });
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
        } catch (err) {
            alert(err.message || 'Error al subir el logo.');
        } finally {
            uploadBtn.innerHTML = originalHtml;
            uploadBtn.disabled = false;
            inputEl.value = '';
        }
    },

    // --- MAGIA 2: ASISTENCIA IA ---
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
        } catch (error) {
            console.error("AI Error:", error);
            alert("El servicio de IA no está disponible en este momento.");
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    },

    // --- MAGIA 3: DRAG & DROP Y CONSTRUCTOR DE MÓDULOS ---
    createModule(type, initialData = null) {
        const modulesContainer = document.getElementById('custom-modules-container');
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
            headerTitle = 'Módulo de Texto'; iconHtml = '<i class="fa-solid fa-align-left text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de la Sección:</label><input type="text" class="module-title" value="${data.title || ''}"></div>
                <div class="form-group"><label>Contenido HTML:</label><textarea class="module-content">${data.content || ''}</textarea></div>
            `;
        } else if (type === 'embed') {
            headerTitle = 'Módulo de Video / Enlace'; iconHtml = '<i class="fa-solid fa-play text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título:</label><input type="text" class="module-title" value="${data.title || ''}"></div>
                <div class="form-group"><label>URL (YouTube, Vimeo):</label><input type="text" class="module-content" value="${data.content || ''}"></div>
            `;
        } else if (type === 'subscription') {
            headerTitle = 'Módulo de Suscripción'; iconHtml = '<i class="fa-solid fa-envelope text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título principal:</label><input type="text" class="module-title" value="${data.title || ''}"></div>
                <div class="form-group mb-2"><label>Mensaje motivador:</label><input type="text" class="module-text" value="${data.text || ''}"></div>
                <div class="form-group"><label>Enlace externo (Substack, Mailchimp):</label><input type="text" class="module-url" value="${data.url || ''}"></div>
            `;
        } else if (type === 'sponsors') {
            headerTitle = 'Módulo de Apoyos / Patrocinadores'; iconHtml = '<i class="fa-solid fa-handshake text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de sección:</label><input type="text" class="module-title" value="${data.title || 'Con el apoyo de'}"></div>
                <div class="sponsors-list-editor"></div>
                <button type="button" class="btn-add-item"><i class="fa-solid fa-plus"></i> Añadir Patrocinador</button>
            `;
        } else if (type === 'timeline') {
            headerTitle = 'Módulo de Línea de Tiempo (Hitos)'; iconHtml = '<i class="fa-solid fa-stream text-accent"></i>';
            contentHtml = `
                <div class="form-group mb-2"><label>Título de sección:</label><input type="text" class="module-title" value="${data.title || 'Hitos del Proyecto'}"></div>
                <div class="timeline-list-editor"></div>
                <button type="button" class="btn-add-item"><i class="fa-solid fa-plus"></i> Añadir Hito</button>
            `;
        }

        // Estructura del card con botones de orden, ACORDEÓN y cuerpo separado
        moduleCard.innerHTML = `
            <div class="module-header" onclick="MicrositeEditorApp.toggleModuleCollapse(this)">
                <h4 style="pointer-events:none;"><i class="fa-solid fa-chevron-down toggle-collapse-icon"></i> ${iconHtml} ${headerTitle}</h4>
                <div class="module-card-actions" onclick="event.stopPropagation();"> <button type="button" class="mod-btn" onclick="MicrositeEditorApp.moveModule(this, 'up')" title="Subir"><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" class="mod-btn" onclick="MicrositeEditorApp.moveModule(this, 'down')" title="Bajar"><i class="fa-solid fa-arrow-down"></i></button>
                    <div style="width:1px; background:#e5e7eb; margin:0 5px;"></div>
                    <button type="button" class="mod-btn delete" onclick="this.closest('.module-card').remove()" title="Eliminar"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
            <div class="module-body">
                ${contentHtml}
            </div>
        `;
        
        modulesContainer.appendChild(moduleCard);
        
        // Inicializar sub-ítems si aplica
        if (type === 'sponsors') {
            const listContainer = moduleCard.querySelector('.sponsors-list-editor');
            moduleCard.querySelector('.btn-add-item').addEventListener('click', () => this.addSponsorFields(listContainer));
            if (data.sponsors) data.sponsors.forEach(s => this.addSponsorFields(listContainer, s));
        } else if (type === 'timeline') {
            const listContainer = moduleCard.querySelector('.timeline-list-editor');
            moduleCard.querySelector('.btn-add-item').addEventListener('click', () => this.addTimelineFields(listContainer));
            if (data.milestones) data.milestones.forEach(m => this.addTimelineFields(listContainer, m));
        }
    },

    // --- NUEVA FUNCIÓN PARA COLAPSAR MÓDULOS ---
    toggleModuleCollapse(headerElement) {
        const card = headerElement.closest('.module-card');
        if (card) {
            card.classList.toggle('collapsed');
        }
    },

    // Funciones de Reordenamiento Visual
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
        const id = `sp-${Date.now()}`;
        const div = document.createElement('div'); div.className = 'item-fieldset';
        div.innerHTML = `
            <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()">&times;</button>
            <div class="form-group mb-2">
                <label>Logo del Patrocinador:</label>
                <div class="input-with-upload">
                    <input type="text" class="sponsor-logo-url" placeholder="Sube un logo o pega una URL..." value="${data.logoUrl || ''}">
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" style="display:none;" onchange="MicrositeEditorApp.handleSponsorLogoUpload(this)">
                    <button type="button" class="btn-upload" onclick="this.previousElementSibling.click()"><i class="fa-solid fa-cloud-arrow-up"></i> Subir</button>
                </div>
            </div>
            <div class="form-group"><label>Enlace Web:</label><input type="text" class="sponsor-site-url" value="${data.siteUrl || ''}"></div>
        `;
        container.appendChild(div);
    },

    addTimelineFields(container, data = {}) {
        const id = `tm-${Date.now()}`;
        const div = document.createElement('div'); div.className = 'item-fieldset';
        div.innerHTML = `
            <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()">&times;</button>
            <div class="form-group mb-2"><label>Fecha (Ej: Mayo 2024):</label><input type="text" class="milestone-date" value="${data.date || ''}"></div>
            <div class="form-group mb-2"><label>Título:</label><input type="text" class="milestone-title" value="${data.title || ''}"></div>
            <div class="form-group"><label>Descripción:</label><textarea class="milestone-description" style="min-height:60px;">${data.description || ''}</textarea></div>
        `;
        container.appendChild(div);
    },

    // --- GUARDADO FINAL ---
    async handleFormSubmit(event) {
        event.preventDefault();
        
        const saveBtn = document.getElementById('save-btn-header');
        const originalText = saveBtn.innerHTML;
        saveBtn.disabled = true; saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        
        // Validar Slug (Regex básico para URLs limpias)
        let slugInput = document.getElementById('project-slug').value.trim();
        slugInput = slugInput.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
        document.getElementById('project-slug').value = slugInput;

        if (window.R2Uploader) {
            const urlsToCheck = [
                { val: document.getElementById('cover-image-url').value, label: 'Imagen de Fondo' },
                { val: document.getElementById('seo-image-url').value, label: 'Miniatura SEO' },
            ];
            for (const item of urlsToCheck) {
                const check = window.R2Uploader.validateImageUrl(item.val, { allowEmpty: true });
                if (!check.valid) {
                    alert(`${item.label}: ${check.error}`);
                    saveBtn.disabled = false; saveBtn.innerHTML = originalText;
                    return;
                }
            }
        }

        const micrositeData = {
            cover: { headline: document.getElementById('cover-headline').value, imageUrl: document.getElementById('cover-image-url').value.trim() },
            seo: { imageUrl: document.getElementById('seo-image-url').value.trim() },
            summary: { content: this.summaryEditor ? this.summaryEditor.getHTML() : '' },
            custom_modules: []
        };

        // Recorrer los módulos en el orden visual actual
        document.querySelectorAll('#custom-modules-container .module-card').forEach(moduleEl => {
            const type = moduleEl.dataset.moduleType;
            let moduleData = { id: moduleEl.dataset.moduleId, type: type, title: moduleEl.querySelector('.module-title').value };

            if (type === 'text' || type === 'embed') { moduleData.content = moduleEl.querySelector('.module-content').value; } 
            else if (type === 'subscription') {
                moduleData.text = moduleEl.querySelector('.module-text').value; moduleData.url = moduleEl.querySelector('.module-url').value;
            } 
            else if (type === 'sponsors') {
                moduleData.sponsors = Array.from(moduleEl.querySelectorAll('.item-fieldset')).map(el => ({
                    logoUrl: el.querySelector('.sponsor-logo-url').value, siteUrl: el.querySelector('.sponsor-site-url').value
                }));
            } 
            else if (type === 'timeline') {
                moduleData.milestones = Array.from(moduleEl.querySelectorAll('.item-fieldset')).map(el => ({
                    date: el.querySelector('.milestone-date').value, title: el.querySelector('.milestone-title').value, description: el.querySelector('.milestone-description').value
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
            slug: slugInput
        };

        const { error } = await this.supabase.from('projects').update(updates).eq('id', this.currentProject.id);
        
        saveBtn.disabled = false; saveBtn.innerHTML = originalText;
        if (error) { console.error("Error al guardar:", error); alert("Hubo un error al guardar. Revisa la consola."); } 
        else { 
            this.currentProject.slug = slugInput; // Actualizamos memoria local
            alert("¡Microsite publicado y guardado con éxito!"); 
        }
    }
};

document.addEventListener('DOMContentLoaded', () => MicrositeEditorApp.init());