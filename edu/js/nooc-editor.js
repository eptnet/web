// =================================================================
// /edu/js/nooc-editor.js - CEREBRO SAAS (Workspace Editorial Claro/Oscuro)
// =================================================================

const NoocApp = {
    supabase: null,
    user: null,
    userProfile: null,

    courseData: { thumbnail_url: null, is_published: false },
    modules: [],
    editorInstances: {},
    collapsedModules: {},
    activeLessonId: null,
    slugTouched: false,
    toastTimer: null,

    isEditing: false,
    editingCourseId: null,
    bsky_uri: null,
    bsky_cid: null,
    rawImageBlob: null,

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

    slugify(text) {
        return String(text || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, '')
            .trim()
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 72);
    },

    ensureCredentiallessIframe(html) {
        return String(html || '').replace(/<iframe\b([^>]*)>/gi, (match, attrs) => {
            return /\bcredentialless\b/i.test(attrs) ? match : `<iframe credentialless="true"${attrs}>`;
        });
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
        }, 3800);
    },

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { window.location.href = '/'; return; }
        this.user = session.user;

        const { data: profile } = await this.supabase
            .from('profiles')
            .select('display_name, username')
            .eq('id', this.user.id)
            .single();
        this.userProfile = profile;

        this.setupListeners();
        this.setupMobileTabs();

        const loadedFromUrl = await this.tryLoadCourseFromUrl();
        if (!loadedFromUrl) {
            const activeCourseData = sessionStorage.getItem('activeCourse');
            if (activeCourseData) {
                try {
                    await this.loadExistingCourse(JSON.parse(activeCourseData));
                } catch (err) {
                    console.warn('No se pudo leer activeCourse de sessionStorage:', err);
                }
            }
        }

        this.syncHeaderMeta();
        this.updateCurriculumSummary();
        this.calculateXP();
    },

    async tryLoadCourseFromUrl() {
        const params = new URLSearchParams(window.location.search);
        const courseId = params.get('id') || params.get('courseId');
        const slug = params.get('c') || params.get('slug');
        if (!courseId && !slug) return false;

        try {
            let query = this.supabase.from('nooc_courses').select('*');
            query = courseId ? query.eq('id', courseId) : query.eq('slug', slug);
            const { data: course, error } = await query.maybeSingle();

            if (error || !course) return false;
            if (course.created_by && course.created_by !== this.user.id) {
                this.showToast('No tienes permisos para editar este curso.', 'error');
                return false;
            }

            await this.loadExistingCourse(course);
            return true;
        } catch (err) {
            console.warn('Error cargando curso desde URL:', err);
            return false;
        }
    },

    setupMobileTabs() {
        const layout = document.getElementById('nooc-builder-layout');
        const tabs = document.querySelectorAll('.nooc-mobile-tab');
        if (!layout || !tabs.length) return;

        tabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const panel = tab.dataset.panel || 'canvas';
                layout.dataset.activePanel = panel;
                tabs.forEach((t) => t.classList.toggle('is-active', t === tab));
            });
        });
    },

    setupListeners() {
        const uploadBox = document.getElementById('thumbnail-upload-box');
        uploadBox?.addEventListener('click', () => this.uploadCourseThumbnail());
        uploadBox?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.uploadCourseThumbnail();
            }
        });

        const titleInput = document.getElementById('course-title');
        const slugInput = document.getElementById('course-slug');

        titleInput?.addEventListener('input', (e) => {
            if (!this.isEditing && !this.slugTouched && slugInput) {
                slugInput.value = this.slugify(e.target.value);
            }
            this.syncHeaderMeta();
        });

        slugInput?.addEventListener('input', (e) => {
            this.slugTouched = true;
            const cleaned = this.slugify(e.target.value);
            if (cleaned !== e.target.value && e.target.value.endsWith(' ')) {
                e.target.value = cleaned;
            }
            this.syncHeaderMeta();
        });

        slugInput?.addEventListener('blur', (e) => {
            e.target.value = this.slugify(e.target.value);
            this.syncHeaderMeta();
        });

        document.getElementById('course-thumbnail-url')?.addEventListener('input', async (e) => {
            const url = e.target.value.trim();
            const isValid = window.R2Uploader
                ? window.R2Uploader.validateImageUrl(url).valid
                : url.startsWith('http');
            if (isValid) {
                this.courseData.thumbnail_url = url;
                this.renderThumbnailPreview(url);
                this.rawImageBlob = url;
                const galleryImg = document.getElementById('ai-gallery-img');
                const gallery = document.getElementById('ai-gallery');
                if (galleryImg) galleryImg.src = url;
                if (gallery) gallery.style.display = 'flex';
            }
        });

        document.getElementById('btn-ai-optimize')?.addEventListener('click', () => this.callAIAssistant());
        document.getElementById('btn-generate-img-ai')?.addEventListener('click', () => this.generateCourseImageAI());
        document.getElementById('btn-apply-ept-style')?.addEventListener('click', () => this.applyEptBranding());
        document.getElementById('btn-use-img')?.addEventListener('click', (e) => this.uploadGeneratedImage(e));
        document.getElementById('btn-ai-optimize-lesson')?.addEventListener('click', () => this.optimizeActiveLessonAI());

        document.getElementById('btn-save-draft')?.addEventListener('click', () => this.saveCourseData(false, false));
        document.getElementById('btn-save-course')?.addEventListener('click', () => this.saveCourseData(true, false));
        document.getElementById('btn-preview-course')?.addEventListener('click', () => this.saveCourseData(false, true));
        document.getElementById('btn-toggle-all-modules')?.addEventListener('click', () => this.toggleAllModules());

        document.getElementById('modules-container')?.addEventListener('focusin', (e) => {
            const card = e.target.closest('.lesson-card[data-lesson-id]');
            if (card) this.activeLessonId = card.dataset.lessonId;
        });
    },

    renderThumbnailPreview(url) {
        const box = document.getElementById('thumbnail-upload-box');
        if (!box) return;
        box.classList.add('has-image');
        box.innerHTML = `<img src="${this.escapeAttr(url)}" alt="Portada del curso">`;
    },

    syncHeaderMeta() {
        const title = document.getElementById('course-title')?.value.trim() || '';
        const slug = document.getElementById('course-slug')?.value.trim() || '';

        const barTitle = document.getElementById('nooc-bar-title');
        if (barTitle) barTitle.textContent = title || 'Nuevo Curso NOOC';

        const statusBadge = document.getElementById('nooc-status-badge');
        if (statusBadge) {
            const isPub = Boolean(this.courseData?.is_published);
            statusBadge.textContent = isPub ? 'Publicado' : 'Borrador';
            statusBadge.classList.toggle('status-published', isPub);
            statusBadge.classList.toggle('status-draft', !isPub);
        }

        const slugPill = document.getElementById('nooc-slug-pill');
        if (slugPill) {
            if (slug) {
                slugPill.textContent = `/edu/nooc.html?c=${slug}`;
                slugPill.hidden = false;
            } else {
                slugPill.hidden = true;
            }
        }

        const analyticsBtn = document.getElementById('btn-course-analytics');
        if (analyticsBtn) {
            if (this.isEditing && slug) {
                analyticsBtn.href = `/edu/course-analytics.html?c=${encodeURIComponent(slug)}`;
                analyticsBtn.hidden = false;
            } else {
                analyticsBtn.hidden = true;
            }
        }

        const publicBtn = document.getElementById('btn-view-public');
        if (publicBtn) {
            if (this.isEditing && slug) {
                publicBtn.href = `/edu/nooc.html?c=${encodeURIComponent(slug)}`;
                publicBtn.hidden = false;
            } else {
                publicBtn.hidden = true;
            }
        }
    },

    updateCurriculumSummary() {
        const modCount = this.modules.length;
        const lesCount = this.modules.reduce((acc, m) => acc + (m.lessons?.length || 0), 0);

        const summary = document.getElementById('curriculum-summary');
        if (summary) {
            const modLabel = modCount === 1 ? 'módulo' : 'módulos';
            const lesLabel = lesCount === 1 ? 'lección' : 'lecciones';
            summary.textContent = `${modCount} ${modLabel} · ${lesCount} ${lesLabel}`;
        }

        const mobileCount = document.getElementById('mobile-modules-count');
        if (mobileCount) mobileCount.textContent = String(modCount);

        const toggleAllBtn = document.getElementById('btn-toggle-all-modules');
        if (toggleAllBtn) {
            toggleAllBtn.hidden = modCount < 2;
            const allCollapsed = modCount > 0 && this.modules.every((m) => this.collapsedModules[m.id]);
            toggleAllBtn.innerHTML = allCollapsed
                ? '<i class="fa-solid fa-expand"></i> Expandir todos'
                : '<i class="fa-solid fa-compress"></i> Contraer todos';
        }

        const emptyState = document.getElementById('empty-canvas-state');
        if (emptyState) {
            emptyState.style.display = modCount === 0 ? 'flex' : 'none';
        }
    },

    // --- 1. IA CONSULTORA PEDAGÓGICA ---
    async callAIAssistant() {
        const promptInput = document.getElementById('ai-course-prompt')?.value.trim();
        if (!promptInput) return this.showToast('Escribe de qué tratará tu curso.', 'error');

        const btn = document.getElementById('btn-ai-optimize');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Diseñando...';
        btn.disabled = true;

        const systemPrompt = `Eres un experto diseñador instruccional asesorando a un creador de cursos.
        Crea la estructura de un nano-curso (NOOC) de autoformación sobre: "${promptInput}".
        Devuelve ÚNICAMENTE un JSON válido con esta estructura exacta:
        {
          "title": "Título del curso (MUY CORTO: Máximo 4 a 5 palabras, atractivo y memorable)",
          "description": "Párrafo persuasivo",
          "image_prompt": "Prompt en INGLÉS, hiperdetallado, fotorrealista para generar la portada del curso. Sin texto.",
          "modules": [
            { "title": "Nombre Módulo 1", "lessons": [
                { "title": "Lección 1", "tips": [
                    "💡 **TIPS PARA LA LECCIÓN (Borra esto antes de publicar):**",
                    "👉 En este módulo sugerido deberías crear las secciones: 1. Introducción a X, 2. Ejemplo Práctico de Y.",
                    "👉 Recomendación: Graba un video corto o incrusta un diseño de Canva para ilustrar el contenido."
                ] }
            ]}
          ]
        }`;

        try {
            const { data, error } = await this.supabase.functions.invoke('generate-text', {
                body: { textContent: 'Temática: ' + promptInput, promptType: 'generate_from_instructions', customPrompt: systemPrompt }
            });
            if (error) throw error;
            if (!data?.result) throw new Error('Respuesta vacía de la IA.');

            const jsonString = data.result.replace(/```json/gi, '').replace(/```/g, '').trim();
            const courseDesign = JSON.parse(jsonString);

            if (courseDesign.title) {
                document.getElementById('course-title').value = courseDesign.title;
                if (!this.isEditing && !this.slugTouched) {
                    document.getElementById('course-slug').value = this.slugify(courseDesign.title);
                }
            }
            if (courseDesign.description) document.getElementById('course-description').value = courseDesign.description;
            if (courseDesign.image_prompt) document.getElementById('ai-image-prompt').value = courseDesign.image_prompt;

            if (courseDesign.modules && courseDesign.modules.length > 0) {
                this.modules = [];
                this.editorInstances = {};
                this.collapsedModules = {};

                courseDesign.modules.forEach((modData) => {
                    const modId = 'mod_' + this.generateId();
                    const newMod = { id: modId, title: modData.title, lessons: [] };

                    if (modData.lessons) {
                        modData.lessons.forEach((lesData) => {
                            const lessonId = 'les_' + this.generateId();
                            const lessonBlocks = [];
                            if (lesData.tips) {
                                lesData.tips.forEach((tip) => {
                                    const formattedTip = tip.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
                                    lessonBlocks.push({ type: 'paragraph', data: { text: formattedTip } });
                                });
                            }
                            newMod.lessons.push({
                                id: lessonId,
                                title: lesData.title,
                                type: 'texto',
                                content_payload: { time: Date.now(), blocks: lessonBlocks, version: '2.28.2' }
                            });
                        });
                    }
                    this.modules.push(newMod);
                });

                this.renderCanvas();
                this.calculateXP();
            }
            this.syncHeaderMeta();
            this.showToast('Diseño instruccional completado. Revisa los módulos generados.', 'success');

        } catch (err) {
            console.error(err);
            this.showToast('La IA tuvo un problema de formato. Intenta acortar tu instrucción.', 'error');
        } finally {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    },

    // --- 1B. ASISTENTE IA DE OPTIMIZACIÓN DE LECCIÓN ACTIVA ---
    async optimizeActiveLessonAI() {
        await this.saveAllEditors();

        let targetLesson = null;
        for (const mod of this.modules) {
            const found = mod.lessons.find((l) => l.id === this.activeLessonId && l.type === 'texto');
            if (found) { targetLesson = found; break; }
        }
        if (!targetLesson) {
            for (const mod of this.modules) {
                const firstText = mod.lessons.find((l) => l.type === 'texto');
                if (firstText) { targetLesson = firstText; break; }
            }
        }

        const responseArea = document.getElementById('ai-response-area');
        if (!targetLesson) {
            this.showToast('Añade al menos una lección de texto para optimizarla con IA.', 'error');
            return;
        }

        const rawBlocks = targetLesson.content_payload?.blocks || [];
        const plainText = rawBlocks
            .map((b) => {
                if (b.type === 'paragraph' || b.type === 'header') return b.data?.text || '';
                if (b.type === 'list' && Array.isArray(b.data?.items)) return b.data.items.join('\n');
                return '';
            })
            .filter(Boolean)
            .join('\n')
            .replace(/<[^>]+>/g, '')
            .trim();

        const btn = document.getElementById('btn-ai-optimize-lesson');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Analizando lección...';
        btn.disabled = true;

        try {
            const promptText = plainText
                ? `Lección: "${targetLesson.title}"\nContenido actual:\n${plainText}`
                : `Lección sin redactar aún: "${targetLesson.title}" del curso "${document.getElementById('course-title')?.value || 'NOOC'}".`;

            const customPrompt = 'Eres un asesor pedagógico de Epistecnología. Analiza esta lección de un curso NOOC y entrega en español, de forma concisa (máximo 160 palabras), 3 mejoras concretas de claridad didáctica y 1 idea breve de actividad práctica o pregunta detonadora para el foro.';

            const { data, error } = await this.supabase.functions.invoke('generate-text', {
                body: { textContent: promptText, promptType: 'generate_from_instructions', customPrompt }
            });
            if (error) throw error;
            if (!data?.result) throw new Error('Sin sugerencias disponibles.');

            if (responseArea) {
                const safeParagraphs = String(data.result)
                    .split(/\n{2,}/)
                    .map((p) => `<p>${this.escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
                    .join('');
                responseArea.innerHTML = `<p><strong>Sugerencias para «${this.escapeHtml(targetLesson.title)}»:</strong></p>${safeParagraphs}`;
            }
            this.showToast('Sugerencias pedagógicas generadas.', 'success');
        } catch (err) {
            console.error(err);
            this.showToast('No se pudo analizar la lección en este momento.', 'error');
        } finally {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    },

    // --- 2. IA VISUAL ---
    async generateCourseImageAI() {
        const promptInput = document.getElementById('ai-image-prompt').value.trim();
        if (!promptInput) return this.showToast('Describe la imagen o usa la IA Diseñadora primero.', 'error');

        const btn = document.getElementById('btn-generate-img-ai');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pintando...';
        btn.disabled = true;

        try {
            const cleanPrompt = `${promptInput}, cinematic, highly detailed, 4k, no text, no watermarks`;
            const { data: imgData, error } = await this.supabase.functions.invoke('generate-image', {
                body: { prompt: cleanPrompt, style: 'realistic', ratio: '16:9', engine: 'flux' }
            });

            if (error) throw error;
            if (imgData && imgData.error) throw new Error(imgData.error);

            let imageSrc = null;
            if (typeof imgData === 'string') imageSrc = imgData;
            else if (imgData?.image) imageSrc = imgData.image;
            else if (imgData?.result) imageSrc = imgData.result;
            else if (imgData?.url) imageSrc = imgData.url;

            if (!imageSrc) throw new Error('Estructura de API desconocida.');

            if (!imageSrc.startsWith('http') && !imageSrc.startsWith('data:')) {
                imageSrc = 'data:image/jpeg;base64,' + imageSrc;
            }

            this.rawImageBlob = imageSrc;
            document.getElementById('ai-gallery-img').src = this.rawImageBlob;
            document.getElementById('ai-gallery').style.display = 'flex';
            this.showToast('Imagen base generada. Puedes aplicar estilo EPT o guardarla en R2.', 'success');

        } catch (err) {
            console.error(err);
            this.showToast(err.message || 'Error generando la imagen.', 'error');
        } finally {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    },

    // --- 3. ESTILIZADOR DE PORTADA (ESTILO EPT EDU - DISEÑO EXACTO) ---
    async applyEptBranding() {
        if (!this.rawImageBlob) return this.showToast('Genera o pega una imagen primero.', 'error');
        const title = document.getElementById('course-title').value.trim() || 'CURSO SIN TÍTULO';
        const isInstActive = document.getElementById('toggle-institutional')?.checked;
        const instName = document.getElementById('inst-name')?.value || '';

        const btn = document.getElementById('btn-apply-ept-style');
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Maquetando Estilo...';
        btn.disabled = true;

        try {
            const loadImage = (url) => new Promise((resolve) => {
                const img = new Image();
                img.crossOrigin = 'Anonymous';
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = url;
            });

            const baseImg = await loadImage(this.rawImageBlob);
            const logoEdu = await loadImage('https://cdn.img.epistecnologia.com/assets/brand/logo-edu.png');

            const canvas = document.createElement('canvas');
            canvas.width = 1280; canvas.height = 720;
            const ctx = canvas.getContext('2d');

            if (baseImg) {
                const sourceHeight = baseImg.width * (9 / 16);
                const sourceY = (baseImg.height - sourceHeight) / 2;
                ctx.drawImage(baseImg, 0, sourceY, baseImg.width, sourceHeight, 0, 0, canvas.width, canvas.height);
            } else {
                ctx.fillStyle = '#070a13'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            ctx.fillStyle = 'rgba(4, 21, 63, 0.95)';
            ctx.fillRect(0, 0, canvas.width / 2, canvas.height);

            for (let i = 0; i < 60; i++) {
                ctx.beginPath();
                ctx.arc(Math.random() * (canvas.width / 2), Math.random() * canvas.height, Math.random() * 2, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255,255,255,0.1)';
                ctx.fill();
            }

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'left';

            if (logoEdu) {
                const targetWidth = 140;
                const targetHeight = (logoEdu.height / logoEdu.width) * targetWidth;
                ctx.drawImage(logoEdu, 60, 50, targetWidth, targetHeight);
            }

            if (isInstActive && instName) {
                ctx.font = 'italic 18px Arial';
                ctx.fillStyle = '#f59e0b';
                ctx.fillText(`En colaboración con: ${instName}`, 60, 160);
            }

            ctx.shadowColor = 'rgba(0,0,0,0.5)';
            ctx.shadowBlur = 4;
            ctx.font = "bold 55px 'Arial Black', Impact, sans-serif";

            const words = title.split(' ');
            const lines = [];
            let currentLine = '';

            words.forEach((word) => {
                if ((currentLine + word).length < 16) {
                    currentLine += (currentLine === '' ? '' : ' ') + word;
                } else {
                    lines.push(currentLine);
                    currentLine = word;
                }
            });
            lines.push(currentLine);

            const startY = 250;
            lines.slice(0, 4).forEach((line, i) => {
                ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#ffffff';
                ctx.fillText(line, 60, startY + (i * 65));
            });

            ctx.shadowBlur = 0;
            ctx.font = '18px Arial'; ctx.fillStyle = '#e2e8f0';
            const creatorName = this.userProfile?.display_name || this.userProfile?.username || 'Investigador';
            ctx.fillText('Diseñado por', 60, canvas.height - 180);

            ctx.font = 'bold 22px Arial'; ctx.fillStyle = '#ffffff';
            ctx.fillText(creatorName, 60, canvas.height - 150);

            ctx.font = 'bold 28px Arial'; ctx.fillStyle = '#ffffff';
            ctx.fillText('REGÍSTRATE EN:', 60, canvas.height - 85);
            ctx.font = '24px Arial'; ctx.fillStyle = '#e2e8f0';
            ctx.fillText('epistecnologia.com/edu', 60, canvas.height - 50);

            document.getElementById('ai-gallery-img').src = canvas.toDataURL('image/jpeg', 0.92);
            this.showToast('Estilo EPT aplicado. Pulsa «Guardar Portada en R2» para fijarla.', 'success');

        } catch (e) {
            console.error(e);
            this.showToast('Error aplicando el diseño EPT EDU.', 'error');
        } finally {
            btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Aplicar Estilo EPT';
            btn.disabled = false;
        }
    },

    // --- 4. SUBIR PORTADA A CLOUDFLARE R2 ---
    async uploadGeneratedImage(e) {
        const btn = e.currentTarget || e.target;
        const originalHTML = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo a R2...';
        btn.disabled = true;

        try {
            const imgSrc = document.getElementById('ai-gallery-img').src;
            const { url } = await window.R2Uploader.uploadFile(imgSrc, {
                folder: 'nooc',
                supabase: this.supabase,
                filename: 'nooc-portada-ia',
            });

            const urlInput = document.getElementById('course-thumbnail-url');
            if (urlInput) urlInput.value = url;

            this.courseData.thumbnail_url = url;
            this.renderThumbnailPreview(url);

            document.getElementById('ai-gallery').style.display = 'none';
            this.showToast('Portada guardada en Cloudflare R2.', 'success');
        } catch (err) {
            this.showToast(err.message || 'Error subiendo la imagen.', 'error');
        } finally {
            btn.innerHTML = originalHTML;
            btn.disabled = false;
        }
    },

    // --- 5. LÓGICA MAESTRA DE GUARDADO (SAAS: BORRADOR, PUBLICAR, PREVIEW) ---
    async saveCourseData(isPublished, isPreview = false) {
        const title = document.getElementById('course-title').value.trim();
        const slugInput = document.getElementById('course-slug');
        const slug = this.slugify(slugInput.value);
        slugInput.value = slug;

        if (!title || !slug) return this.showToast('El título y el slug son obligatorios.', 'error');
        if (this.modules.length === 0) return this.showToast('Debes añadir al menos un módulo.', 'error');

        await this.saveAllEditors();

        const activeBtn = isPreview
            ? document.getElementById('btn-preview-course')
            : (isPublished ? document.getElementById('btn-save-course') : document.getElementById('btn-save-draft'));
        const originalText = activeBtn.innerHTML;
        activeBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        activeBtn.disabled = true;

        try {
            let bskyUri = this.bsky_uri;
            let bskyCid = this.bsky_cid;

            // 1. BLUESKY: Crear el Tronco si se publica y NO existe aún
            if (isPublished && !bskyUri) {
                const courseUrl = `https://epistecnologia.com/edu/nooc.html?c=${slug}`;
                const { data: tronco, error: troncoError } = await this.supabase.functions.invoke('bot-create-post', {
                    body: {
                        postText: `🏫 NUEVO CURSO: ${title}\n\n¡Te damos oficialmente la bienvenida! 🎓\n\n#EPTedu`,
                        authorInfo: { displayName: 'Motor EPT' },
                        botType: 'cursos',
                        postLink: courseUrl,
                        linkTitle: `NOOC: ${title}`,
                        linkDescription: document.getElementById('course-description')?.value || 'Inscríbete, aprende y valida tu conocimiento.',
                        linkThumb: this.courseData?.thumbnail_url || 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg'
                    }
                });
                if (troncoError || !tronco?.success) throw new Error('Error con Bluesky al crear el Tronco.');
                bskyUri = tronco.uri;
                bskyCid = tronco.cid;
            }

            const isInstActive = document.getElementById('toggle-institutional')?.checked;
            const coursePayload = {
                title: title,
                slug: slug,
                description: document.getElementById('course-description')?.value || null,
                institution_name: isInstActive ? document.getElementById('inst-name')?.value : null,
                institution_logo: isInstActive ? document.getElementById('inst-logo')?.value : null,
                thumbnail_url: this.courseData?.thumbnail_url || 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg',
                created_by: this.user.id,
                is_published: isPublished,
                bsky_uri: bskyUri,
                bsky_cid: bskyCid,
                enable_live_room: document.getElementById('toggle-live-room')?.checked || false
            };

            if (this.isEditing) coursePayload.id = this.editingCourseId;

            const { data: savedCourse, error: courseError } = await this.supabase
                .from('nooc_courses')
                .upsert([coursePayload])
                .select()
                .single();
            if (courseError) throw new Error('Error DB Curso: ' + courseError.message);

            this.editingCourseId = savedCourse.id;
            this.isEditing = true;
            this.courseData.is_published = savedCourse.is_published;
            this.bsky_uri = bskyUri;
            this.bsky_cid = bskyCid;

            // 2. MÓDULOS Y LECCIONES
            for (let i = 0; i < this.modules.length; i++) {
                const mod = this.modules[i];
                const modPayload = {
                    course_id: savedCourse.id,
                    order_index: i + 1,
                    title: mod.title,
                    content_type: 'modulo',
                    xp_reward: isInstActive ? 200 : 100
                };
                if (mod.isFromDB) modPayload.id = mod.id;

                const { data: savedMod, error: modError } = await this.supabase
                    .from('nooc_modules')
                    .upsert([modPayload])
                    .select()
                    .single();
                if (modError) throw new Error('Error DB Módulo: ' + modError.message);

                mod.id = savedMod.id;
                mod.isFromDB = true;

                for (let j = 0; j < mod.lessons.length; j++) {
                    const les = mod.lessons[j];
                    let lesBsUri = les.bsky_uri;
                    let lesBsCid = les.bsky_cid;

                    if (isPublished && !lesBsUri && bskyUri) {
                        try {
                            const { data: rama } = await this.supabase.functions.invoke('bot-create-post', {
                                body: {
                                    postText: `📖 Lección 0${j + 1}: ${les.title}\n\nUsa este espacio para debatir los contenidos de este bloque.`,
                                    authorInfo: { displayName: 'Motor EPT' },
                                    botType: 'cursos',
                                    replyTo: { rootUri: bskyUri, rootCid: bskyCid, parentUri: bskyUri, parentCid: bskyCid }
                                }
                            });
                            if (rama?.success) {
                                lesBsUri = rama.uri;
                                lesBsCid = rama.cid;
                                les.bsky_uri = lesBsUri;
                                les.bsky_cid = lesBsCid;
                            }
                        } catch (e) { console.warn('Fallo hilo Bluesky para:', les.title); }
                    }

                    const normalizedPayload = les.type === 'iframe'
                        ? this.ensureCredentiallessIframe(les.content_payload)
                        : les.content_payload;

                    const lesPayload = {
                        module_id: savedMod.id,
                        order_index: j + 1,
                        title: les.title,
                        content_type: les.type,
                        content_payload: normalizedPayload,
                        bsky_uri: lesBsUri,
                        bsky_cid: lesBsCid,
                        xp_reward: 20
                    };
                    if (les.isFromDB) lesPayload.id = les.id;

                    const { data: savedLes } = await this.supabase
                        .from('nooc_lessons')
                        .upsert([lesPayload])
                        .select('id')
                        .maybeSingle();

                    if (savedLes?.id) {
                        les.id = savedLes.id;
                        les.isFromDB = true;
                    }
                }
            }

            sessionStorage.setItem('activeCourse', JSON.stringify(savedCourse));
            if (window.history && window.history.replaceState) {
                window.history.replaceState(null, '', `/edu/nooc-editor.html?c=${encodeURIComponent(slug)}`);
            }
            this.syncHeaderMeta();

            if (isPreview) {
                window.open(`/edu/nooc.html?c=${encodeURIComponent(slug)}`, '_blank', 'noopener');
                this.showToast('Borrador guardado. Abriendo vista previa...', 'success');
            } else {
                this.showToast(
                    isPublished
                        ? 'Curso publicado exitosamente en Campus EDU.'
                        : 'Borrador guardado correctamente.',
                    'success'
                );
            }

        } catch (err) {
            console.error(err);
            this.showToast('Fallo al guardar: ' + err.message, 'error');
        } finally {
            activeBtn.innerHTML = originalText;
            activeBtn.disabled = false;
        }
    },

    // --- CARGA Y RENDERIZADO ---
    async loadExistingCourse(course) {
        this.isEditing = true;
        this.editingCourseId = course.id;
        this.slugTouched = true;
        this.courseData.is_published = Boolean(course.is_published);
        this.bsky_uri = course.bsky_uri;
        this.bsky_cid = course.bsky_cid;

        document.getElementById('course-title').value = course.title || '';
        document.getElementById('course-slug').value = course.slug || '';

        if (document.getElementById('course-description')) {
            document.getElementById('course-description').value = course.description || '';
        }

        const toggleInst = document.getElementById('toggle-institutional');
        const instFields = document.getElementById('inst-fields');
        if (toggleInst && course.institution_name) {
            toggleInst.checked = true;
            if (instFields) instFields.style.display = 'flex';
            document.getElementById('inst-name').value = course.institution_name;
            document.getElementById('inst-logo').value = course.institution_logo || '';
        }

        if (document.getElementById('toggle-live-room')) {
            document.getElementById('toggle-live-room').checked = course.enable_live_room || false;
        }

        if (course.thumbnail_url) {
            this.courseData.thumbnail_url = course.thumbnail_url;
            if (document.getElementById('course-thumbnail-url')) {
                document.getElementById('course-thumbnail-url').value = course.thumbnail_url;
            }
            this.renderThumbnailPreview(course.thumbnail_url);
        }

        this.syncHeaderMeta();

        document.getElementById('empty-canvas-state').style.display = 'none';
        const container = document.getElementById('modules-container');
        container.innerHTML = '<p class="canvas-loading"><i class="fa-solid fa-spinner fa-spin"></i> Cargando estructura del curso...</p>';

        try {
            const { data: modulesData, error } = await this.supabase
                .from('nooc_modules')
                .select('*, nooc_lessons(*)')
                .eq('course_id', course.id)
                .order('order_index', { ascending: true });

            if (error) throw error;

            if (modulesData && modulesData.length > 0) {
                this.modules = modulesData.map((m) => ({
                    id: m.id,
                    title: m.title,
                    isFromDB: true,
                    lessons: (m.nooc_lessons || [])
                        .sort((a, b) => a.order_index - b.order_index)
                        .map((l) => ({
                            id: l.id,
                            title: l.title,
                            type: l.content_type,
                            content_payload: l.content_payload,
                            bsky_uri: l.bsky_uri,
                            bsky_cid: l.bsky_cid,
                            isFromDB: true
                        }))
                }));
            }
            this.renderCanvas();
        } catch (err) {
            console.error(err);
            container.innerHTML = '';
            this.showToast('Error al descargar los módulos del curso.', 'error');
        }
    },

    calculateXP() {
        const isInst = document.getElementById('toggle-institutional-xp')?.checked;
        const baseModuleXP = isInst ? 200 : 100;
        let totalXP = 0;
        if (document.getElementById('toggle-start-feed')?.checked) totalXP += 50;
        if (document.getElementById('toggle-end-feed')?.checked) totalXP += 50;
        this.modules.forEach((mod) => {
            totalXP += baseModuleXP;
            mod.lessons.forEach(() => { totalXP += 20; });
        });
        const xpSpan = document.getElementById('xp-value');
        if (xpSpan) xpSpan.innerText = totalXP;
    },

    async saveAllEditors() {
        const keys = Object.keys(this.editorInstances);
        for (let i = 0; i < keys.length; i++) {
            const lessonId = keys[i];
            const editor = this.editorInstances[lessonId];
            try {
                if (editor && typeof editor.save === 'function') {
                    const savedData = await editor.save();
                    this.modules.forEach((m) => {
                        const les = m.lessons.find((l) => String(l.id) === String(lessonId));
                        if (les && les.type === 'texto') les.content_payload = savedData;
                    });
                }
            } catch (e) {}
        }
    },

    generateId() { return Math.random().toString(36).substr(2, 9); },

    toggleModuleCollapse(moduleId) {
        const isCollapsed = !this.collapsedModules[moduleId];
        this.collapsedModules[moduleId] = isCollapsed;
        const card = document.querySelector(`.module-card[data-module-id="${moduleId}"]`);
        if (card) {
            card.classList.toggle('is-collapsed', isCollapsed);
            const btn = card.querySelector('.module-collapse-btn');
            if (btn) btn.setAttribute('aria-expanded', String(!isCollapsed));
        }
        this.updateCurriculumSummary();
    },

    toggleAllModules() {
        const allCollapsed = this.modules.every((m) => this.collapsedModules[m.id]);
        const nextState = !allCollapsed;
        this.modules.forEach((m) => {
            this.collapsedModules[m.id] = nextState;
            const card = document.querySelector(`.module-card[data-module-id="${m.id}"]`);
            if (card) {
                card.classList.toggle('is-collapsed', nextState);
                const btn = card.querySelector('.module-collapse-btn');
                if (btn) btn.setAttribute('aria-expanded', String(!nextState));
            }
        });
        this.updateCurriculumSummary();
    },

    async moveModule(moduleId, direction) {
        const idx = this.modules.findIndex((m) => String(m.id) === String(moduleId));
        const nextIdx = idx + direction;
        if (idx < 0 || nextIdx < 0 || nextIdx >= this.modules.length) return;
        await this.saveAllEditors();
        const [moved] = this.modules.splice(idx, 1);
        this.modules.splice(nextIdx, 0, moved);
        this.renderCanvas();
    },

    async moveLesson(moduleId, lessonId, direction) {
        const mod = this.modules.find((m) => String(m.id) === String(moduleId));
        if (!mod) return;
        const idx = mod.lessons.findIndex((l) => String(l.id) === String(lessonId));
        const nextIdx = idx + direction;
        if (idx < 0 || nextIdx < 0 || nextIdx >= mod.lessons.length) return;
        await this.saveAllEditors();
        const [moved] = mod.lessons.splice(idx, 1);
        mod.lessons.splice(nextIdx, 0, moved);
        this.renderCanvas();
    },

    async addModule() {
        await this.saveAllEditors();
        const newId = 'mod_' + this.generateId();
        this.modules.push({ id: newId, title: `Módulo ${this.modules.length + 1}`, lessons: [] });
        this.collapsedModules[newId] = false;
        this.renderCanvas();
        this.calculateXP();
    },

    async deleteModule(moduleId) {
        if (confirm('¿Borrar todo el módulo? Se perderán sus lecciones.')) {
            await this.saveAllEditors();
            const mod = this.modules.find((m) => String(m.id) === String(moduleId));
            if (mod && mod.isFromDB) {
                await this.supabase.from('nooc_modules').delete().eq('id', mod.id);
            }
            this.modules = this.modules.filter((m) => String(m.id) !== String(moduleId));
            delete this.collapsedModules[moduleId];
            this.renderCanvas();
            this.calculateXP();
        }
    },

    async addLesson(moduleId) {
        await this.saveAllEditors();
        const mod = this.modules.find((m) => String(m.id) === String(moduleId));
        if (!mod) return;
        this.collapsedModules[moduleId] = false;
        const newLesId = 'les_' + this.generateId();
        mod.lessons.push({
            id: newLesId,
            title: `Lección ${mod.lessons.length + 1}`,
            type: 'texto',
            content_payload: { time: Date.now(), blocks: [], version: '2.28.2' }
        });
        this.activeLessonId = newLesId;
        this.renderCanvas();
        this.calculateXP();
    },

    async deleteLesson(moduleId, lessonId) {
        if (!confirm('¿Borrar lección?')) return;
        await this.saveAllEditors();
        const mod = this.modules.find((m) => String(m.id) === String(moduleId));
        if (!mod) return;
        const les = mod.lessons.find((l) => String(l.id) === String(lessonId));
        if (les && les.isFromDB) {
            await this.supabase.from('nooc_lessons').delete().eq('id', les.id);
        }
        mod.lessons = mod.lessons.filter((l) => String(l.id) !== String(lessonId));
        delete this.editorInstances[lessonId];
        this.renderCanvas();
        this.calculateXP();
    },

    renderCanvas() {
        const container = document.getElementById('modules-container');
        if (!container) return;
        container.innerHTML = '';

        this.modules.forEach((mod, index) => {
            const modIdEsc = this.escapeAttr(mod.id);
            const isCollapsed = Boolean(this.collapsedModules[mod.id]);
            const modNumber = String(index + 1).padStart(2, '0');
            const lessonCount = mod.lessons.length;
            const countLabel = `${lessonCount} ${lessonCount === 1 ? 'lección' : 'lecciones'}`;

            container.insertAdjacentHTML('beforeend', `
                <div class="module-card ${isCollapsed ? 'is-collapsed' : ''}" data-module-id="${modIdEsc}">
                    <div class="module-header">
                        <div class="module-header__left">
                            <button type="button" class="btn-icon module-collapse-btn" onclick="NoocApp.toggleModuleCollapse('${modIdEsc}')" aria-expanded="${String(!isCollapsed)}" title="Plegar o desplegar módulo">
                                <i class="fa-solid fa-chevron-down"></i>
                            </button>
                            <span class="module-index-pill">M${modNumber}</span>
                            <input type="text" class="module-title-input" value="${this.escapeAttr(mod.title)}" aria-label="Título del módulo ${modNumber}" onchange="NoocApp.updateModTitle('${modIdEsc}', this.value)">
                            <span class="module-count-pill">${countLabel}</span>
                        </div>
                        <div class="module-header__actions">
                            <button type="button" class="btn-icon" onclick="NoocApp.moveModule('${modIdEsc}', -1)" ${index === 0 ? 'disabled' : ''} title="Subir módulo">
                                <i class="fa-solid fa-arrow-up"></i>
                            </button>
                            <button type="button" class="btn-icon" onclick="NoocApp.moveModule('${modIdEsc}', 1)" ${index === this.modules.length - 1 ? 'disabled' : ''} title="Bajar módulo">
                                <i class="fa-solid fa-arrow-down"></i>
                            </button>
                            <button type="button" onclick="NoocApp.addLesson('${modIdEsc}')" class="btn-add-module btn-sm">
                                <i class="fa-solid fa-plus"></i> Lección
                            </button>
                            <button type="button" onclick="NoocApp.deleteModule('${modIdEsc}')" class="btn-delete" title="Eliminar módulo">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                    <div class="module-body">
                        ${lessonCount === 0 ? '<p class="module-empty-msg">Este módulo aún no tiene lecciones. Pulsa «+ Lección» para empezar.</p>' : ''}
                        ${mod.lessons.map((les, i) => this.generateLessonHTML(mod.id, les, i, lessonCount)).join('')}
                    </div>
                </div>
            `);
        });

        this.modules.forEach((mod) => mod.lessons.forEach((les) => {
            if (les.type === 'texto') this.initEditorJs(les.id, les.content_payload);
        }));

        this.updateCurriculumSummary();
    },

    generateLessonHTML(modId, les, index, totalLessons = 1) {
        const modIdEsc = this.escapeAttr(modId);
        const lesIdEsc = this.escapeAttr(les.id);
        const savedContent = (les.type !== 'texto' && les.type !== 'masterclass' && typeof les.content_payload === 'string')
            ? les.content_payload
            : '';
        const mcData = les.type === 'masterclass' ? (les.content_payload || { url: '', date: '', time: '' }) : {};
        const lessonNum = String(index + 1).padStart(2, '0');

        let bodyHtml = '';
        if (les.type === 'texto') {
            bodyHtml = `<div id="editor_${lesIdEsc}" class="editor-container"></div>`;
        } else if (les.type === 'video') {
            bodyHtml = `
                <input type="url" class="lesson-input" value="${this.escapeAttr(savedContent)}" placeholder="Pega el enlace de YouTube (https://www.youtube.com/watch?v=...)" onchange="NoocApp.updateLessonContent('${modIdEsc}', '${lesIdEsc}', this.value)">
                <p class="lesson-helper-hint">El video se incrustará automáticamente con <code>credentialless="true"</code> en el aula del estudiante.</p>
            `;
        } else if (les.type === 'iframe') {
            bodyHtml = `
                <textarea class="lesson-textarea" placeholder="Pega aquí código <iframe> (ej. Canva, Genially, H5P, PDF)..." onchange="NoocApp.updateLessonContent('${modIdEsc}', '${lesIdEsc}', this.value)">${this.escapeHtml(savedContent)}</textarea>
                <p class="lesson-helper-hint">Al guardar, se asegurará automáticamente <code>credentialless="true"</code> para compatibilidad COEP.</p>
            `;
        } else {
            bodyHtml = `
                <div class="masterclass-panel">
                    <div class="masterclass-grid">
                        <div class="masterclass-field">
                            <label for="mc_url_${lesIdEsc}">Enlace de la sala (Meet, Zoom, Ágora)</label>
                            <input type="url" class="lesson-input" id="mc_url_${lesIdEsc}" value="${this.escapeAttr(mcData.url || '')}" placeholder="https://..." onchange="NoocApp.updateMasterclassContent('${modIdEsc}', '${lesIdEsc}')">
                        </div>
                        <div class="masterclass-field">
                            <label for="mc_date_${lesIdEsc}">Fecha</label>
                            <input type="date" class="lesson-input" id="mc_date_${lesIdEsc}" value="${this.escapeAttr(mcData.date || '')}" onchange="NoocApp.updateMasterclassContent('${modIdEsc}', '${lesIdEsc}')">
                        </div>
                        <div class="masterclass-field">
                            <label for="mc_time_${lesIdEsc}">Hora</label>
                            <input type="time" class="lesson-input" id="mc_time_${lesIdEsc}" value="${this.escapeAttr(mcData.time || '')}" onchange="NoocApp.updateMasterclassContent('${modIdEsc}', '${lesIdEsc}')">
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            <div class="lesson-card" data-lesson-id="${lesIdEsc}">
                <div class="lesson-header">
                    <span class="lesson-num-badge">${lessonNum}</span>
                    <select aria-label="Tipo de lección" onchange="NoocApp.updateLessonType('${modIdEsc}', '${lesIdEsc}', this.value)">
                        <option value="texto" ${les.type === 'texto' ? 'selected' : ''}>Texto (Editor.js)</option>
                        <option value="video" ${les.type === 'video' ? 'selected' : ''}>Video (YouTube)</option>
                        <option value="iframe" ${les.type === 'iframe' ? 'selected' : ''}>Iframe / HTML Puro</option>
                        <option value="masterclass" ${les.type === 'masterclass' ? 'selected' : ''}>Clase en Vivo (Masterclass)</option>
                    </select>
                    <input type="text" value="${this.escapeAttr(les.title)}" placeholder="Título de la lección" aria-label="Título de la lección ${lessonNum}" onchange="NoocApp.updateLessonTitle('${modIdEsc}', '${lesIdEsc}', this.value)">
                    <div class="lesson-header__actions">
                        <button type="button" class="btn-icon" onclick="NoocApp.moveLesson('${modIdEsc}', '${lesIdEsc}', -1)" ${index === 0 ? 'disabled' : ''} title="Subir lección">
                            <i class="fa-solid fa-arrow-up"></i>
                        </button>
                        <button type="button" class="btn-icon" onclick="NoocApp.moveLesson('${modIdEsc}', '${lesIdEsc}', 1)" ${index === totalLessons - 1 ? 'disabled' : ''} title="Bajar lección">
                            <i class="fa-solid fa-arrow-down"></i>
                        </button>
                        <button type="button" class="btn-delete" onclick="NoocApp.deleteLesson('${modIdEsc}', '${lesIdEsc}')" title="Eliminar Lección">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
                ${bodyHtml}
            </div>
        `;
    },

    async updateLessonType(mId, lId, val) {
        await this.saveAllEditors();
        const lesson = this.modules.find((m) => String(m.id) === String(mId))?.lessons.find((l) => String(l.id) === String(lId));
        if (!lesson) return;
        lesson.type = val;

        if (val === 'texto') lesson.content_payload = { time: Date.now(), blocks: [], version: '2.28.2' };
        else if (val === 'masterclass') lesson.content_payload = { url: '', date: '', time: '' };
        else lesson.content_payload = '';

        if (val !== 'texto') delete this.editorInstances[lId];
        this.renderCanvas();
    },

    updateLessonContent(mId, lId, val) {
        const lesson = this.modules.find((m) => String(m.id) === String(mId))?.lessons.find((l) => String(l.id) === String(lId));
        if (!lesson) return;
        lesson.content_payload = lesson.type === 'iframe' ? this.ensureCredentiallessIframe(val) : val;
    },

    updateModTitle(id, val) {
        const mod = this.modules.find((m) => String(m.id) === String(id));
        if (mod) mod.title = val;
    },

    updateLessonTitle(mId, lId, val) {
        const lesson = this.modules.find((m) => String(m.id) === String(mId))?.lessons.find((l) => String(l.id) === String(lId));
        if (lesson) lesson.title = val;
    },

    updateMasterclassContent(mId, lId) {
        const url = document.getElementById(`mc_url_${lId}`)?.value || '';
        const date = document.getElementById(`mc_date_${lId}`)?.value || '';
        const time = document.getElementById(`mc_time_${lId}`)?.value || '';
        const lesson = this.modules.find((m) => String(m.id) === String(mId))?.lessons.find((l) => String(l.id) === String(lId));
        if (lesson) lesson.content_payload = { url, date, time };
    },

    initEditorJs(lessonId, existingData = { blocks: [] }) {
        if (this.editorInstances[lessonId] && typeof this.editorInstances[lessonId].destroy === 'function') {
            try { this.editorInstances[lessonId].destroy(); } catch (e) {}
        }
        this.editorInstances[lessonId] = new EditorJS({
            holder: `editor_${lessonId}`,
            placeholder: 'Escribe tu lección aquí. Usa "/" para añadir encabezados, listas o imágenes.',
            data: existingData,
            inlineToolbar: ['link', 'bold', 'italic'],
            tools: {
                header: { class: Header, inlineToolbar: true, config: { levels: [2, 3, 4], defaultLevel: 2 } },
                list: { class: EditorjsList, inlineToolbar: true },
                raw: { class: RawTool },
                image: {
                    class: ImageTool,
                    config: {
                        uploader: {
                            uploadByFile: async (file) => {
                                try {
                                    const { url } = await window.R2Uploader.uploadFile(file, {
                                        folder: 'nooc',
                                        supabase: this.supabase,
                                    });
                                    return { success: 1, file: { url } };
                                } catch (err) {
                                    console.error('Error subiendo imagen de lección a R2:', err);
                                    this.showToast(err.message || 'Error al subir la imagen.', 'error');
                                    return { success: 0, file: { url: null } };
                                }
                            }
                        }
                    }
                }
            }
        });
    },

    async uploadCourseThumbnail() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/jpeg,image/png,image/webp,image/gif,image/avif';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file || !window.R2Uploader) return;
            const box = document.getElementById('thumbnail-upload-box');
            box.classList.remove('has-image');
            box.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Subiendo a Cloudflare R2...</span>';
            try {
                const { url } = await window.R2Uploader.uploadFile(file, {
                    folder: 'nooc',
                    supabase: this.supabase,
                });
                this.courseData.thumbnail_url = url;
                if (document.getElementById('course-thumbnail-url')) {
                    document.getElementById('course-thumbnail-url').value = url;
                }
                this.renderThumbnailPreview(url);

                this.rawImageBlob = url;
                const galleryImg = document.getElementById('ai-gallery-img');
                const gallery = document.getElementById('ai-gallery');
                if (galleryImg) galleryImg.src = url;
                if (gallery) gallery.style.display = 'flex';
                this.showToast('Portada subida a Cloudflare R2.', 'success');
            } catch (err) {
                this.showToast(err.message || 'Error al subir imagen.', 'error');
                box.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i><span>Reintentar subida (16:9 · R2)</span>';
            }
        };
        input.click();
    }
};

document.addEventListener('DOMContentLoaded', () => NoocApp.init());
