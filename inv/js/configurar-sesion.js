// ARCHIVO: /inv/js/configurar-sesion.js
// Actualizado con Integración API YouTube Dinámica y Soporte Twitch

const SessionConfigApp = {
    supabase: null,
    user: null,
    userProfile: null,
    currentProject: null,
    currentSession: null, // <-- NUEVO: Guarda la sesión actual para no duplicar eventos en YouTube
    addedParticipants: [],
    isEditMode: false,
    editSessionId: null,
    slugManuallyEdited: false,
    slugCheckTimer: null,
    isSlugAvailable: true,
    suggestedSlug: '',
    toastTimer: null,

    showToast(message) {
        const el = document.getElementById('global-toast');
        if (!el) return;
        el.textContent = message;
        el.className = 'toast-visible';
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            el.className = 'toast-hidden';
        }, 2800);
    },

    escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { window.location.href='/'; return; }
        this.user = session.user;

        const { data: profile } = await this.supabase.from('profiles')
            .select('orcid, display_name, username, avatar_url')
            .eq('id', this.user.id)
            .single();
            
        this.userProfile = profile || { orcid: '0000', display_name: 'Usuario', username: 'usuario' };

        const urlParams = new URLSearchParams(window.location.search);
        this.editSessionId = urlParams.get('edit');
        this.isEditMode = !!this.editSessionId;

        const activeProjectString = sessionStorage.getItem('activeProject');
        if (!activeProjectString && !this.isEditMode) { 
            alert('Selecciona un proyecto en el Dashboard primero.'); 
            window.location.href='/inv/dashboard.html'; 
            return; 
        }
        
        if (activeProjectString) {
            this.currentProject = JSON.parse(activeProjectString);
            document.getElementById('active-project-name').innerHTML = `<i class="fa-solid fa-folder-open"></i> ${this.currentProject.title}`;
        }

        this.setupEventListeners();
        this.setupRealtimePreview();

        if (this.isEditMode) {
            await this.loadSessionForEdit();
        } else {
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            document.getElementById('session-start').value = now.toISOString().slice(0,16);
        }
    },

    setupEventListeners() {
        document.querySelectorAll('input[name="platform"]').forEach(radio => {
            radio.addEventListener('change', (e) => this.handlePlatformChange(e.target.value));
        });
        document.getElementById('search-participant-btn').addEventListener('click', () => this.searchParticipants());
        document.getElementById('file-thumbnail').addEventListener('change', (e) => this.uploadThumbnailToR2(e));
        
        document.getElementById('btn-save-session').addEventListener('click', () => this.saveSession());
        document.getElementById('btn-enter-studio').addEventListener('click', () => {
            if (this.editSessionId) window.location.href = `/inv/sala-de-control.html?id=${this.editSessionId}`;
        });

        document.getElementById('btn-generate-ai')?.addEventListener('click', () => this.generateTextAI());
        document.getElementById('btn-generate-img-ai')?.addEventListener('click', () => this.generateImageAI());
    
        document.getElementById('btn-discard-img')?.addEventListener('click', () => {
            document.getElementById('ai-gallery').classList.add('hidden');
            document.getElementById('ai-gallery-img').src = '';
        });
        document.getElementById('btn-use-img')?.addEventListener('click', (e) => this.uploadGalleryImage(e));

        document.querySelectorAll('.btn-copy').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetId = e.currentTarget.dataset.target;
                const input = document.getElementById(targetId);
                if (!input) return;
                const val = input.value;
                if (navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(val).catch(() => {
                        input.select();
                        document.execCommand('copy');
                    });
                } else {
                    input.select();
                    document.execCommand('copy');
                }
                const originalIcon = e.currentTarget.innerHTML;
                e.currentTarget.innerHTML = '<i class="fa-solid fa-check" style="color:var(--ept-success);"></i>';
                this.showToast('✅ Enlace copiado al portapapeles');
                setTimeout(() => e.currentTarget.innerHTML = originalIcon, 2000);
            });
        });

        const btnObs = document.getElementById('btn-download-obs');
        if (btnObs) {
            btnObs.addEventListener('click', (e) => this.generateOBSCollection(e.currentTarget));
        }

        document.getElementById('broadcast-mode')?.addEventListener('change', (e) => this.handleBroadcastModeChange(e.target.value));

        // Listeners del slug personalizado
        const titleInput = document.getElementById('session-title');
        const slugInput = document.getElementById('session-slug');
        const suggestionBtn = document.getElementById('btn-use-slug-suggestion');

        if (titleInput && slugInput) {
            titleInput.addEventListener('input', () => {
                if (!this.slugManuallyEdited) {
                    const generated = this.slugify(titleInput.value, true);
                    slugInput.value = generated;
                    this.updateSlugPreview(generated);
                    this.scheduleSlugCheck(generated);
                }
            });

            slugInput.addEventListener('input', () => {
                this.slugManuallyEdited = slugInput.value.trim().length > 0;
                const cleaned = this.slugify(slugInput.value, false);
                this.updateSlugPreview(cleaned);
                this.scheduleSlugCheck(cleaned);
            });

            slugInput.addEventListener('blur', () => {
                const cleaned = this.slugify(slugInput.value, false);
                if (slugInput.value !== cleaned) {
                    slugInput.value = cleaned;
                    this.updateSlugPreview(cleaned);
                }
                if (cleaned) this.checkSlugAvailability(cleaned);
            });
        }

        if (suggestionBtn && slugInput) {
            suggestionBtn.addEventListener('click', () => {
                if (!this.suggestedSlug) return;
                slugInput.value = this.suggestedSlug;
                this.slugManuallyEdited = true;
                this.updateSlugPreview(this.suggestedSlug);
                this.checkSlugAvailability(this.suggestedSlug);
            });
        }
    },

    slugify(raw, ensurePrefixIfShort = false) {
        let slug = String(raw || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 80)
            .replace(/-$/g, '');

        if (ensurePrefixIfShort && slug) {
            if (/^\d+$/.test(slug) || slug.length < 3) {
                slug = `sesion-${slug}`.slice(0, 80);
            }
        }
        return slug;
    },

    validateSlugFormat(slug) {
        if (!slug) return { ok: false, message: 'Escribe un slug válido (mínimo 3 caracteres).' };
        if (slug.length < 3 || slug.length > 80) return { ok: false, message: 'El slug debe tener entre 3 y 80 caracteres.' };
        if (/^\d+$/.test(slug)) return { ok: false, message: 'El slug no puede ser solo números (añade al menos una letra).' };
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: 'Usa solo letras minúsculas, números y guiones.' };
        return { ok: true };
    },

    updateSlugPreview(slug) {
        const previewEl = document.getElementById('session-slug-preview');
        if (previewEl) {
            previewEl.textContent = slug
                ? `Vista previa: https://epistecnologia.com/l/${slug}`
                : 'Vista previa: https://epistecnologia.com/l/...';
        }
        const pill = document.getElementById('header-slug-pill');
        const pillText = document.getElementById('header-slug-text');
        if (pill && pillText) {
            if (slug) {
                pillText.textContent = `/l/${slug}`;
                pill.classList.remove('hidden');
            } else {
                pill.classList.add('hidden');
            }
        }
    },

    setSlugStatus(message, state = '', suggestion = '') {
        const statusEl = document.getElementById('session-slug-status');
        const sugBtn = document.getElementById('btn-use-slug-suggestion');
        if (statusEl) {
            statusEl.textContent = message;
            statusEl.className = `slug-status${state ? ' ' + state : ''}`;
        }
        this.suggestedSlug = suggestion || '';
        if (sugBtn) {
            if (suggestion) {
                sugBtn.textContent = `Usar "${suggestion}"`;
                sugBtn.classList.remove('hidden');
            } else {
                sugBtn.classList.add('hidden');
            }
        }
    },

    scheduleSlugCheck(slug) {
        clearTimeout(this.slugCheckTimer);
        if (!slug) {
            this.isSlugAvailable = true;
            this.setSlugStatus('Se genera automáticamente a partir del título.');
            return;
        }
        const fmt = this.validateSlugFormat(slug);
        if (!fmt.ok) {
            this.isSlugAvailable = false;
            this.setSlugStatus(`⚠️ ${fmt.message}`, 'is-error');
            return;
        }
        this.setSlugStatus('Verificando disponibilidad...', 'is-checking');
        this.slugCheckTimer = setTimeout(() => this.checkSlugAvailability(slug), 350);
    },

    async findAlternativeSlug(baseSlug) {
        const trimmedBase = baseSlug.slice(0, 68).replace(/-$/g, '');
        for (let i = 2; i <= 6; i++) {
            const candidate = `${trimmedBase}-${i}`;
            const { data } = await this.supabase.from('sessions').select('id').eq('slug', candidate).maybeSingle();
            if (!data) return candidate;
        }
        return `${trimmedBase}-${Math.floor(100 + Math.random() * 900)}`;
    },

    async checkSlugAvailability(slug) {
        const fmt = this.validateSlugFormat(slug);
        if (!fmt.ok) {
            this.isSlugAvailable = false;
            this.setSlugStatus(`⚠️ ${fmt.message}`, 'is-error');
            return false;
        }
        try {
            let query = this.supabase.from('sessions').select('id').eq('slug', slug);
            if (this.editSessionId) {
                query = query.neq('id', this.editSessionId);
            }
            const { data, error } = await query.maybeSingle();
            if (error) throw error;

            if (data) {
                const alt = await this.findAlternativeSlug(slug);
                this.isSlugAvailable = false;
                this.setSlugStatus('⚠️ Este enlace ya está en uso.', 'is-error', alt);
                return false;
            }
            this.isSlugAvailable = true;
            this.setSlugStatus('✓ Enlace disponible', 'is-ok');
            return true;
        } catch (err) {
            console.warn('No se pudo validar disponibilidad del slug:', err);
            this.isSlugAvailable = true;
            this.setSlugStatus('Se verificará al guardar.');
            return true;
        }
    },

    generateOBSCollection(btn) {
        const viewerUrl = btn.dataset.viewerUrl;
        const sessionTitle = btn.dataset.sessionTitle || "Evento_Epistecnologia";
        
        if (!viewerUrl) { alert("El enlace aún no está listo. Guarda la sesión primero."); return; }

        const safeTitle = sessionTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase();

        const obsJson = {
            "current_scene": "EPT Live - Escena Principal",
            "current_program_scene": "EPT Live - Escena Principal",
            "name": `EPT_${safeTitle}`,
            "scene_order": [{ "name": "EPT Live - Escena Principal" }],
            "sources": [
                {
                    "id": "scene",
                    "name": "EPT Live - Escena Principal",
                    "settings": {
                        "custom_size": false,
                        "id_counter": 1,
                        "items": [{ "id": 1, "name": "Cámara EPT Live (Navegador)", "visible": true }]
                    }
                },
                {
                    "id": "browser_source",
                    "name": "Cámara EPT Live (Navegador)",
                    "settings": {
                        "fps": 30, "height": 1080, "width": 1920,
                        "reroute_audio": true, "url": viewerUrl
                    }
                }
            ]
        };

        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(obsJson, null, 2));
        const downloadAnchorNode = document.createElement('a');
        downloadAnchorNode.setAttribute("href", dataStr);
        downloadAnchorNode.setAttribute("download", `OBS_${safeTitle}.json`);
        document.body.appendChild(downloadAnchorNode);
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
    },

    setupRealtimePreview() {
        const sync = (inputId, targetId, isImage = false, prefix = '') => {
            const input = document.getElementById(inputId);
            if(!input) return;
            input.addEventListener('input', (e) => {
                const val = e.target.value || (isImage ? 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg' : '...');
                if (isImage) document.getElementById(targetId).src = val;
                else document.getElementById(targetId).textContent = prefix + val;
            });
        };
        sync('session-title', 'preview-title');
        sync('session-description', 'preview-desc');
        sync('session-thumbnail', 'preview-image', true);
        
        document.getElementById('session-start').addEventListener('change', (e) => {
            const dateStr = new Date(e.target.value).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' });
            document.getElementById('preview-date').innerHTML = `<i class="fa-regular fa-calendar"></i> ${dateStr}`;
        });
    },

    handlePlatformChange(platform) {
        document.querySelectorAll('.platform-card').forEach(c => c.classList.remove('selected'));
        const activeRadio = document.querySelector(`input[name="platform"][value="${platform}"]`);
        if (activeRadio) activeRadio.closest('.platform-card').classList.add('selected');

        const externalOptions = document.getElementById('external-broadcast-options');
        const eptHint = document.getElementById('ept-live-hint');
        const badge = document.getElementById('preview-badge');
        
        // Elementos dinámicos
        const nameGroup = document.getElementById('platform-name-group');
        const urlGroup = document.getElementById('platform-url-group');
        const idContainer = document.getElementById('platform-id-container');
        const officialHint = document.getElementById('official-channel-hint'); // <-- Controlamos el texto verde
        const modeSelectContainer = document.getElementById('broadcast-mode-group'); // <-- Usamos el nuevo grupo

        if (platform === 'vdo_ninja') {
            if (externalOptions) externalOptions.classList.add('hidden');
            if (eptHint) eptHint.classList.remove('hidden');
            if (nameGroup) nameGroup.classList.add('hidden');
            if (urlGroup) urlGroup.classList.add('hidden');
            if (badge) { badge.innerHTML = '<i class="fa-solid fa-tower-broadcast"></i> EPT Live'; badge.style.background = 'var(--ept-accent)'; }
        } else {
            if (externalOptions) externalOptions.classList.remove('hidden');
            if (eptHint) eptHint.classList.add('hidden');
            
            if (platform === 'external') {
                // MODO ENLACE EXTERNO: Mostramos los nuevos campos
                if (nameGroup) nameGroup.classList.remove('hidden');
                if (urlGroup) urlGroup.classList.remove('hidden');
                
                // Ocultamos todo lo relacionado con YouTube/Twitch
                if (modeSelectContainer) modeSelectContainer.classList.add('hidden');
                if (idContainer) idContainer.classList.add('hidden');
                if (officialHint) officialHint.classList.add('hidden');

                if (badge) { badge.innerHTML = '<i class="fa-solid fa-link"></i> EXTERNO'; badge.style.background = '#334155'; }
            } else {
                // MODO YOUTUBE/TWITCH: Ocultamos los campos externos
                if (nameGroup) nameGroup.classList.add('hidden');
                if (urlGroup) urlGroup.classList.add('hidden');
                
                // Mostramos opciones de stream
                if (modeSelectContainer) modeSelectContainer.classList.remove('hidden');
                
                if (idContainer) {
                    idContainer.querySelector('label').innerHTML = 'ID de tu Transmisión / Video:';
                    idContainer.querySelector('input').placeholder = 'Ej: dQw4w9WgXcQ (YouTube) o tu-canal (Twitch)';
                }
                
                // Disparamos la función que decide si mostrar el campo ID o el Texto Verde oficial
                if (document.getElementById('broadcast-mode')) {
                    this.handleBroadcastModeChange(document.getElementById('broadcast-mode').value);
                }

                const icons = { 'youtube': 'fa-youtube', 'twitch': 'fa-twitch' };
                if (badge) {
                    badge.innerHTML = `<i class="fa-brands ${icons[platform] || 'fa-video'}"></i> ${platform.toUpperCase()}`;
                    badge.style.background = '#334155';
                }
            }
        }
    },

    handleBroadcastModeChange(mode) {
        const idContainer = document.getElementById('platform-id-container');
        const officialHint = document.getElementById('official-channel-hint');

        if (mode === 'own') {
            if (idContainer) idContainer.classList.remove('hidden');
            if (officialHint) officialHint.classList.add('hidden');
        } else {
            if (idContainer) idContainer.classList.add('hidden');
            if (officialHint) officialHint.classList.remove('hidden');
            const idInput = document.getElementById('platform-id');
            if (idInput) idInput.value = '';
        }
    },

    // ALGORITMO ORIGINAL DE PISCINA (Se conserva para Twitch y Substack)
    async assignStreamKey(platform, scheduledAt, endAt) {
        const { data: keys, error: keysError } = await this.supabase
            .from('stream_keys_pool').select('*').eq('platform', platform).eq('is_active', true);

        if (keysError || !keys || keys.length === 0) {
            throw new Error(`No hay claves configuradas en la piscina para ${platform.toUpperCase()}. Contacta a soporte.`);
        }

        const start = new Date(scheduledAt);
        const end = endAt ? new Date(endAt) : new Date(start.getTime() + 3 * 60 * 60 * 1000);
        const startOfDay = new Date(start); startOfDay.setHours(0,0,0,0);
        const endOfDay = new Date(start); endOfDay.setHours(23,59,59,999);

        const { data: overlappingSessions, error: sessionsError } = await this.supabase
            .from('sessions').select('id, stream_key, scheduled_at, end_at')
            .gte('scheduled_at', startOfDay.toISOString()).lte('scheduled_at', endOfDay.toISOString());

        if (sessionsError) throw new Error("Error al consultar disponibilidad de horarios.");

        const usedKeys = overlappingSessions.filter(s => {
            if (this.editSessionId && String(s.id) === String(this.editSessionId)) return false;
            if (!s.stream_key) return false;
            const sStart = new Date(s.scheduled_at);
            const sEnd = s.end_at ? new Date(s.end_at) : new Date(sStart.getTime() + 3 * 60 * 60 * 1000);
            return (start < sEnd && end > sStart);
        }).map(s => s.stream_key);

        const availableKey = keys.find(k => !usedKeys.includes(k.stream_key));

        if (!availableKey) {
            throw new Error(`Nuestros canales oficiales de ${platform.toUpperCase()} están llenos en ese horario. Por favor elige otra hora.`);
        }
        return availableKey.stream_key;
    },

    async generateTextAI() {
        const promptInput = document.getElementById('ai-prompt-input').value.trim();
        if (!promptInput) { alert("Cuéntale a la IA de qué deseas hablar primero."); return; }
        if (!this.currentProject) { alert("Selecciona un proyecto en el Dashboard primero para darle contexto a la IA."); return; }

        const btn = document.getElementById('btn-generate-ai');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pensando...';
        btn.disabled = true;

        const doiLink = this.currentProject.doi ? `https://doi.org/${this.currentProject.doi}` : `https://epistecnologia.com/@${this.userProfile.username}`;
        const systemPrompt = `Eres un experto en divulgación científica y cultural digital. 
        Tengo un proyecto titulado: "${this.currentProject.title}".
        El investigador quiere hacer una sesión en vivo sobre esto: "${promptInput}".
        
        Devuelve ÚNICAMENTE el siguiente formato exacto, sin saludos ni explicaciones extra:
        
        TÍTULO: [Un título muy atractivo y corto, máximo 8 palabras. Incluye 1 emoji al medio].
        DESCRIPCIÓN: [Gancho impactante de máximo 250 caracteres que despierte curiosidad, usa 1 o 2 emojis relevantes].\n\n[Desarrollo de la idea principal explicada de forma sencilla, empática y humana].\n\n📖 Lee el artículo completo aquí: ${doiLink}\n\n#Epistecnología #RevistEpistecnología #DivulgaciónCientífica`;

        try {
            const { data, error } = await this.supabase.functions.invoke('generate-text', { 
                body: { textContent: `Proyecto base: ${this.currentProject.title}`, promptType: 'generate_from_instructions', customPrompt: systemPrompt } 
            });
            if (error) throw error;

            const responseText = data.result;
            const titleMatch = responseText.match(/TÍTULO:\s*(.+)/i);
            const descMatch = responseText.match(/DESCRIPCIÓN:\s*([\s\S]+)/i);

            if (titleMatch && titleMatch[1]) {
                const titleInput = document.getElementById('session-title');
                titleInput.value = titleMatch[1].trim().replace(/["*]/g, '');
                titleInput.dispatchEvent(new Event('input')); 
            }
            if (descMatch && descMatch[1]) {
                const descInput = document.getElementById('session-description');
                descInput.value = descMatch[1].trim();
                descInput.dispatchEvent(new Event('input'));
            }
        } catch (error) {
            console.error("Error en IA de texto:", error);
            alert("Hubo un error al generar el texto. Intenta de nuevo.");
        } finally { btn.innerHTML = originalText; btn.disabled = false; }
    },

    async generateImageAI() {
        const title = document.getElementById('session-title').value.trim();
        const promptInput = document.getElementById('ai-prompt-input').value.trim();
        const style = document.getElementById('ai-image-style').value;
        const engine = document.getElementById('ai-image-engine').value;
        const thumbText = document.getElementById('thumbnail-text').value.trim(); 
        
        if (!title && !promptInput) { alert("Genera primero el título o escribe de qué tratará la sesión."); return; }

        const btn = document.getElementById('btn-generate-img-ai');
        const originalBtnHTML = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Pintando...';
        btn.disabled = true;

        try {
            // 1. SOLUCIÓN A LO ABSTRACTO: 
            // Eliminamos "Concept art for:" para que el modelo haga imágenes fotorrealistas.
            let finalStyle = style;
            let cleanPrompt = `${title}. ${promptInput}. No text, no watermarks`;
            
            // Si elige cómic, lo adaptamos al idioma que entiende tu Edge Function
            if (style === 'comic' || style === 'Cartoon & Comic Classic') {
                cleanPrompt += ", detailed comic book style, 2d illustration. No text, no watermarks";
                finalStyle = 'vector'; 
            }

            const { data: imgData, error: imgError } = await this.supabase.functions.invoke('generate-image', { 
                body: { prompt: cleanPrompt, style: finalStyle, ratio: '16:9', engine: engine } 
            });
            if (imgError) throw imgError;
            if (imgData?.error || !imgData?.image) throw new Error(imgData?.error || 'No se recibió imagen del servidor.');

            const finalBase64 = await new Promise((resolve, reject) => {
                const img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = 1280; canvas.height = 720;
                    const ctx = canvas.getContext('2d');
                    
                    // 2. LÓGICA DE RECORTE (Crop 16:9)
                    // Mantiene la imagen en proporción perfecta sin importar el tamaño que envíe FLUX
                    const sourceWidth = img.width; 
                    const sourceHeight = img.width * (9 / 16); 
                    const sourceY = (img.height - sourceHeight) / 2; 

                    ctx.drawImage(img, 0, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
                    
                    // Renderizado de las letras con el degradado
                    if (thumbText) {
                        const gradient = ctx.createLinearGradient(0, 0, canvas.width * 0.7, 0);
                        gradient.addColorStop(0, "rgba(0, 0, 0, 0.85)");
                        gradient.addColorStop(1, "transparent");
                        ctx.fillStyle = gradient;
                        ctx.fillRect(0, 0, canvas.width, canvas.height);

                        ctx.font = "bold 85px 'Arial Black', Impact, sans-serif";
                        ctx.fillStyle = "#ffffff";
                        ctx.textAlign = "left"; 
                        ctx.textBaseline = "middle";
                        ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
                        ctx.shadowBlur = 15; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 4;

                        const words = thumbText.split(' ');
                        let lines = [];
                        if (words.length > 1) {
                            lines.push(words[0].toUpperCase());
                            lines.push(words.slice(1).join(' ').toUpperCase());
                        } else { lines.push(words[0].toUpperCase()); }

                        let startY = canvas.height - (lines.length * 95) - 40;
                        const startX = 60; 

                        for(let i = 0; i < lines.length; i++) {
                            ctx.fillStyle = i === 0 ? "#facc15" : "#ffffff"; 
                            ctx.lineWidth = 6; ctx.strokeStyle = '#000000';
                            ctx.strokeText(lines[i], startX, startY + (i * 95));
                            ctx.fillText(lines[i], startX, startY + (i * 95));
                        }
                    }

                    ctx.font = "bold 24px Arial"; ctx.fillStyle = "#ffffff8f"; ctx.shadowBlur = 4;
                    ctx.textAlign = "right";
                    ctx.fillText("✨EPT Live", canvas.width - 40, 40);
                    resolve(canvas.toDataURL('image/jpeg', 0.85));
                };
                img.onerror = () => reject(new Error("Error en Canvas."));
                img.src = imgData.image;
            });

            document.getElementById('ai-gallery-img').src = finalBase64;
            document.getElementById('ai-gallery').classList.remove('hidden');

        } catch (error) {
            console.error(error);
            alert("No se pudo generar la imagen. Intenta de nuevo.");
        } finally { btn.innerHTML = originalBtnHTML; btn.disabled = false; }
    },

    async uploadGalleryImage(e) {
        const btn = e.target;
        const originalHTML = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...';
        btn.disabled = true;

        try {
            const imgSrc = document.getElementById('ai-gallery-img').src;
            const { url } = await window.R2Uploader.uploadFile(imgSrc, {
                folder: 'sessions',
                supabase: this.supabase,
                filename: 'sesion-portada-ia',
            });
            
            const thumbnailInput = document.getElementById('session-thumbnail');
            thumbnailInput.value = url;
            thumbnailInput.dispatchEvent(new Event('input')); 

            document.getElementById('ai-gallery').classList.add('hidden'); 
        } catch(err) {
            alert(err.message || "Error subiendo la imagen.");
        } finally { btn.innerHTML = originalHTML; btn.disabled = false; }
    },

    async loadSessionForEdit() {
        document.getElementById('btn-save-session').innerHTML = '<i class="fa-solid fa-save"></i> <span>Actualizar Sesión</span>';
        const modeBadge = document.getElementById('session-mode-badge');
        if (modeBadge) modeBadge.textContent = 'Editando Sesión Live';
        
        const { data: session, error } = await this.supabase.from('sessions').select('*').eq('id', this.editSessionId).single();
        if (error || !session) return alert('No se pudo cargar la sesión.');

        this.currentSession = session; // Guardamos en memoria para uso futuro

        if (!this.currentProject) {
            this.currentProject = { title: session.project_title, doi: session.project_doi };
            document.getElementById('active-project-name').innerHTML = `<i class="fa-solid fa-folder-open"></i> ${this.currentProject.title}`;
        }

        const platformRadio = document.querySelector(`input[name="platform"][value="${session.platform}"]`);
        if (platformRadio) {
            platformRadio.checked = true;
            this.handlePlatformChange(session.platform);
            
            if (session.platform !== 'vdo_ninja') {
                const modeSelect = document.getElementById('broadcast-mode');
                if (modeSelect) {
                    // Si el platform_id no es una URL rara de Supabase, significa que lo editó o lo conectó manual
                    // Inferimos si es suyo (texto corto como dQw4w9) o si lo pusimos nosotros.
                    // Para mantenerlo simple: si platform_id existe, es "own" o ya está configurado.
                    modeSelect.value = session.platform_id ? 'own' : 'official';
                    this.handleBroadcastModeChange(modeSelect.value);
                }
            }
        }
        
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
        const toLocalDatetime = (isoString) => {
            if (!isoString) return '';
            const d = new Date(isoString);
            d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
            return d.toISOString().slice(0, 16); 
        };

        setVal('platform-id', session.platform_id);
        setVal('session-platform-name', session.platform_name);
        setVal('session-platform-url', session.platform_url);
        setVal('session-title', session.session_title);
        if (session.slug) {
            setVal('session-slug', session.slug);
            this.slugManuallyEdited = true;
            this.updateSlugPreview(session.slug);
            this.setSlugStatus('✓ Enlace actual de la sesión', 'is-ok');
        } else {
            const fallbackSlug = this.slugify(session.session_title, true);
            setVal('session-slug', fallbackSlug);
            this.slugManuallyEdited = false;
            this.updateSlugPreview(fallbackSlug);
            if (fallbackSlug) this.scheduleSlugCheck(fallbackSlug);
        }
        setVal('session-start', toLocalDatetime(session.scheduled_at));
        setVal('session-end', toLocalDatetime(session.end_at));
        setVal('session-description', session.description);
        setVal('session-thumbnail', session.thumbnail_url);
        setVal('session-more-info', session.more_info_url);
        setVal('session-recording-url', session.recording_url);
        setVal('session-category', session.session_type || 'Otros');

        document.getElementById('session-title')?.dispatchEvent(new Event('input'));
        document.getElementById('session-description')?.dispatchEvent(new Event('input'));
        document.getElementById('session-thumbnail')?.dispatchEvent(new Event('input'));
        document.getElementById('session-start')?.dispatchEvent(new Event('change'));

        const { data: participants } = await this.supabase.from('event_participants').select('profiles(id, display_name, username, avatar_url)').eq('session_id', this.editSessionId);
        if (participants) {
            this.addedParticipants = []; 
            participants.forEach(p => {
                if (p.profiles) {
                    this.addedParticipants.push({
                        id: p.profiles.id,
                        name: p.profiles.display_name,
                        username: p.profiles.username || '',
                        avatar: p.profiles.avatar_url || ''
                    });
                }
            });
            this.renderParticipants();
        }

        this.showLinksPanel(session);
    },

    showLinksPanel(session) {
        document.getElementById('btn-enter-studio')?.classList.remove('hidden');
        const publicKey = encodeURIComponent(session.slug || session.id);
        const previewBtn = document.getElementById('btn-preview-agora');
        if (previewBtn) {
            previewBtn.href = `/l/${publicKey}`;
            previewBtn.classList.remove('hidden');
        }
        this.updateSlugPreview(session.slug || String(session.id));

        const panel = document.getElementById('session-links-panel');
        if (!panel) return;
        
        panel.classList.remove('hidden');
        
        document.getElementById('link-public').value = `https://epistecnologia.com/l/${session.slug || session.id}`;
        document.getElementById('link-guest').value = session.guest_url || 'Pendiente...';
        document.getElementById('link-viewer').value = session.viewer_url || 'Pendiente...';
        document.getElementById('link-director').value = session.director_url || 'Pendiente...';

        // Ocultar la guía de OBS si es una plataforma externa
        const obsBox = document.getElementById('obs-instructions-box');
        if (obsBox) {
            if (session.platform === 'external') {
                obsBox.classList.add('hidden');
            } else {
                obsBox.classList.remove('hidden');
            }
        }

        const btnObs = document.getElementById('btn-download-obs');
        if (btnObs) {
            btnObs.dataset.viewerUrl = session.viewer_url; 
            btnObs.dataset.sessionTitle = session.session_title; 
        }

        // GUÍA OBS DINÁMICA
        const step3 = document.getElementById('obs-step-3');
        const broadcastMode = document.getElementById('broadcast-mode')?.value;

        if (step3) {
            if (session.platform === 'vdo_ninja' || (['youtube', 'twitch'].includes(session.platform) && broadcastMode === 'official')) {
                const realStreamKey = session.stream_key || 'Clave-no-asignada';
                let rtmpUrl = 'rtmp://a.rtmp.youtube.com/live2';
                
                if (session.platform === 'twitch') rtmpUrl = 'rtmp://live.twitch.tv/app';
                else if (session.platform === 'vdo_ninja') rtmpUrl = 'Servidor Interno EPT (Automático)';

                step3.innerHTML = `
                    En Servicio elige <strong>"Personalizado"</strong> y pega estos datos oficiales de nuestra red:<br>
                    <div style="display:inline-block; margin-top:10px; background: #000; padding: 12px; border-radius: 6px; color: #10b981; border: 1px dashed #334155; width: 100%; font-family: monospace;">
                        <strong>Servidor:</strong> <span style="user-select: all; color: #94a3b8;">${rtmpUrl}</span><br>
                        <strong>Clave:</strong> <span style="user-select: all; filter: blur(5px); cursor: pointer; transition: 0.3s;" onclick="this.style.filter='none'" title="Haz clic para revelar la clave">${realStreamKey}</span>
                    </div>
                `;
            } else {
                const platformName = session.platform.charAt(0).toUpperCase() + session.platform.slice(1);
                step3.innerHTML = `En Servicio elige <strong>"${platformName}"</strong>, conecta tu cuenta o pega tu propia clave de transmisión proporcionada por tu canal.`;
            }
        }
    },

    generateVdoNinjaUrls() {
        const stableId = self.crypto.randomUUID().slice(0, 8);
        const orcidStr = this.userProfile.orcid || '0000';
        const roomName = `ept_2_${orcidStr.slice(-4)}_${stableId}`; 
        const directorKey = `dir_${orcidStr.slice(-4)}`;
        const vdoDomain = 'https://vdo.ninja/alpha';
        
        let directorParams = new URLSearchParams({ room: roomName, director: directorKey, record: 'auto' });
        
        const recordingParams = new URLSearchParams({
            scene: '0', layout: '', remote: '', clean: '', chroma: '000', ssar: 'landscape',
            nosettings: '', prefercurrenttab: '', selfbrowsersurface: 'include',
            displaysurface: 'browser', np: '', nopush: '', publish: '', record: '',
            screenshareaspectratio: '1.7777777777777777', locked: '1.7777777777777777', room: roomName
        });
        const recording_source_url = `${vdoDomain}/?${recordingParams.toString()}`;
        
        let guestParams = new URLSearchParams({ room: roomName });
        let viewerParams = new URLSearchParams({ scene: '0', showlabels: '0', room: roomName });
        
        if (this.addedParticipants.length > 4) {
            const meshcastUrl = `https://cae1.meshcast.io/whep/${roomName}`;
            directorParams.set('whepshare', meshcastUrl);
            guestParams.set('whepshare', meshcastUrl);
            viewerParams.set('meshcast', '1');
        }

        const director_url = `${vdoDomain}/mixer?${directorParams.toString()}&meshcast`;
        const guest_url = `${vdoDomain}/?${guestParams.toString()}`;
        const viewer_url = `${vdoDomain}/?${viewerParams.toString()}&layout&whepshare=https://use1.meshcast.io/whep/${roomName}&cleanoutput`;

        return { director_url, guest_url, viewer_url, recording_source_url };
    },

    
    async saveSession() {
        const btn = document.getElementById('btn-save-session');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        btn.disabled = true;

        const title = document.getElementById('session-title').value.trim();
        const start = document.getElementById('session-start').value;
        const platform = document.querySelector('input[name="platform"]:checked').value;
        const broadcastMode = document.getElementById('broadcast-mode')?.value;
        
        if (!title || !start) { 
            alert("Título y fecha son obligatorios."); 
            btn.disabled=false; btn.innerHTML=originalText; 
            return; 
        }

        const slugInput = document.getElementById('session-slug');
        let finalSlug = this.slugify(slugInput?.value || title, true);
        if (!finalSlug || finalSlug.length < 3) {
            finalSlug = `sesion-${Date.now().toString().slice(-6)}`;
        }
        if (slugInput) {
            slugInput.value = finalSlug;
            this.updateSlugPreview(finalSlug);
        }

        const slugOk = await this.checkSlugAvailability(finalSlug);
        if (!slugOk) {
            alert(this.suggestedSlug
                ? `El enlace "/l/${finalSlug}" ya está en uso. Puedes usar "${this.suggestedSlug}" o escribir otro.`
                : 'Revisa el formato del enlace personalizado (slug) antes de guardar.');
            slugInput?.focus();
            btn.disabled = false;
            btn.innerHTML = originalText;
            return;
        }

        // --- MAGIA: LÓGICA DE INTEGRACIÓN API DE YOUTUBE Y TWITCH ---
        let platformIdToSave = document.getElementById('platform-id')?.value || null;
        let generatedStreamKey = this.currentSession?.stream_key || null;

        // Solo buscamos claves oficiales si la plataforma es YouTube o Twitch
        if ((platform === 'youtube' || platform === 'twitch') && broadcastMode === 'official') {
            const alreadyHasOfficialKey = this.isEditMode && 
                                          this.currentSession?.platform === platform && 
                                          this.currentSession?.stream_key && 
                                          !this.currentSession?.platform_id?.includes('http');
            
            if (alreadyHasOfficialKey) {
                platformIdToSave = this.currentSession.platform_id;
                generatedStreamKey = this.currentSession.stream_key;
            } else {
                try {
                    if (platform === 'youtube') {
                        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creando en YouTube...';
                        
                        const { data, error } = await this.supabase.functions.invoke('create-youtube-live', {
                            body: {
                                title: title,
                                description: document.getElementById('session-description')?.value || '',
                                thumbnailUrl: document.getElementById('session-thumbnail')?.value || '' 
                            }
                        });
                        
                        if (error) throw error;
                        if (!data.success) throw new Error(data.error);
                        
                        platformIdToSave = data.videoId;
                        generatedStreamKey = data.streamKey;

                    } else if (platform === 'twitch') {
                        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Asignando clave Twitch...';
                        generatedStreamKey = await this.assignStreamKey(platform, start, document.getElementById('session-end')?.value);
                        platformIdToSave = 'epistecnologia'; 
                    } else {
                        generatedStreamKey = await this.assignStreamKey(platform, start, document.getElementById('session-end')?.value);
                    }
                } catch (err) {
                    alert(`Error al configurar transmisión oficial: ${err.message}`);
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                    return; 
                }
            }
        } else if (platform === 'vdo_ninja') {
            generatedStreamKey = this.currentSession?.stream_key || `ept-live-${self.crypto.randomUUID().slice(0, 8)}`;
            platformIdToSave = null;
        }

        // 👉 AQUÍ ESTABA EL ERROR: Hemos restaurado todos los campos que la Base de Datos exige
        let sessionData = {
            user_id: this.user.id,
            project_title: this.currentProject ? this.currentProject.title : null,
            project_doi: this.currentProject ? this.currentProject.doi : null,
            session_title: title,
            slug: finalSlug,
            session_type: document.getElementById('session-category').value,
            scheduled_at: new Date(start).toISOString(),
            end_at: document.getElementById('session-end')?.value ? new Date(document.getElementById('session-end').value).toISOString() : null,
            description: document.getElementById('session-description')?.value || '',
            thumbnail_url: document.getElementById('session-thumbnail')?.value || '',
            more_info_url: document.getElementById('session-more-info')?.value.trim() || null,
            recording_url: document.getElementById('session-recording-url')?.value.trim() || null,
            platform: platform,
            platform_id: platformIdToSave,
            platform_name: document.getElementById('session-platform-name') ? document.getElementById('session-platform-name').value.trim() : null,
            platform_url: document.getElementById('session-platform-url') ? document.getElementById('session-platform-url').value.trim() : null,
            stream_key: generatedStreamKey 
        };

        try {
            let savedSession;

            if (this.isEditMode) {
                // MODO EDICIÓN
                const { data, error } = await this.supabase.from('sessions').update(sessionData).eq('id', this.editSessionId).select().single();
                if (error) throw error;
                savedSession = data;
            } else {
                // MODO CREACIÓN
                sessionData.status = 'PROGRAMADO';
                sessionData.is_archived = false;
                
                const vdoUrls = this.generateVdoNinjaUrls();
                sessionData = { ...sessionData, ...vdoUrls };
                
                // LEEMOS EL SWITCHER DE FORMA SEGURA
                const notifyToggle = document.getElementById('notify-community-toggle');
                const shouldNotify = notifyToggle ? notifyToggle.checked : true; // Por defecto notifica

                if (shouldNotify) {
                    // MODO RUIDOSO: Lanza el anuncio a la comunidad mediante la Edge Function
                    const previewData = {
                        title: sessionData.session_title,
                        description: sessionData.description,
                        thumb: sessionData.thumbnail_url
                    };

                    const { data, error } = await this.supabase.functions.invoke('create-session-and-bsky-thread', {
                        body: { 
                            sessionData: sessionData, 
                            hostOrigin: window.location.origin, 
                            previewData: previewData 
                        }
                    });

                    if (error) throw error;
                    if (!data.success) throw new Error(data.error || "Error desconocido en el servidor");
                    savedSession = data.savedSession;
                } else {
                    // MODO SILENCIOSO: Guarda directo en la BD sin avisar a nadie
                    const { data, error } = await this.supabase.from('sessions')
                        .insert([sessionData]).select().single();
                    if (error) throw error;
                    savedSession = data;
                }

                this.isEditMode = true;
                this.editSessionId = savedSession.id;
                window.history.replaceState({}, '', `?edit=${savedSession.id}`);
            }

            this.currentSession = savedSession; 

            // Guardar participantes invitados
            if (this.addedParticipants && this.addedParticipants.length > 0) {
                await this.supabase.from('event_participants').delete().eq('session_id', savedSession.id);
                const participantsData = this.addedParticipants.map(p => ({ session_id: savedSession.id, user_id: p.id }));
                await this.supabase.from('event_participants').insert(participantsData);
            }

            btn.disabled = false; 
            btn.innerHTML = '<i class="fa-solid fa-check"></i> <span>¡Guardado!</span>';
            this.showToast('✅ Sesión guardada correctamente');
            const modeBadge = document.getElementById('session-mode-badge');
            if (modeBadge) modeBadge.textContent = 'Editando Sesión Live';
            setTimeout(() => btn.innerHTML = '<i class="fa-solid fa-save"></i> <span>Actualizar Sesión</span>', 2000);
            
            this.showLinksPanel(savedSession);

        } catch (err) {
            const rawMsg = String(err?.message || '');
            if (err?.code === '23505' || rawMsg.includes('sessions_slug_unique_idx') || rawMsg.includes('duplicate key')) {
                const alt = await this.findAlternativeSlug(finalSlug);
                this.setSlugStatus('⚠️ Este enlace acaba de ser tomado.', 'is-error', alt);
                alert(`El enlace "/l/${finalSlug}" ya existe. Prueba con "${alt}".`);
            } else {
                alert(`Error: ${err.message}`);
            }
            console.error('Error al guardar la sesión:', err);
            btn.disabled = false; 
            btn.innerHTML = originalText;
        }
    },

    async uploadThumbnailToR2(e) {
        const file = e.target.files[0];
        if (!file || !window.R2Uploader) return;
        
        const btn = e.target.nextElementSibling;
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btn.disabled = true;

        try {
            const { url } = await window.R2Uploader.uploadFile(file, {
                folder: 'sessions',
                supabase: this.supabase,
            });
            const urlInput = document.getElementById('session-thumbnail');
            urlInput.value = url;
            urlInput.dispatchEvent(new Event('input'));
            this.showToast('✅ Portada subida a Cloudflare R2');
        } catch (error) {
            alert(error.message || "Error al subir la imagen.");
        } finally {
            btn.innerHTML = originalText; 
            btn.disabled = false; 
            e.target.value = '';
        }
    },

    async searchParticipants() {
        const query = document.getElementById('participant-search').value.trim();
        if (!query) return;
        
        const { data, error } = await this.supabase.from('profiles')
            .select('id, display_name, username, avatar_url')
            .or(`display_name.ilike.%${query}%,username.ilike.%${query}%`)
            .limit(5);

        const resultsContainer = document.getElementById('participant-search-results');
        if (error || !data.length) { 
            resultsContainer.innerHTML = '<div class="result-item">No se encontraron investigadores.</div>'; 
            return; 
        }

        resultsContainer.innerHTML = data.map(user => {
            const avatar = user.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(user.username || user.id || 'user')}`;
            return `
            <div class="result-item" data-user-id="${this.escapeHtml(user.id)}" data-user-name="${this.escapeHtml(user.display_name || '')}" data-user-username="${this.escapeHtml(user.username || '')}" data-user-avatar="${this.escapeHtml(avatar)}">
                <img src="${this.escapeHtml(avatar)}" alt="${this.escapeHtml(user.display_name || 'Investigador')}">
                <span>${this.escapeHtml(user.display_name || 'Investigador')} ${user.username ? `(@${this.escapeHtml(user.username)})` : ''}</span>
            </div>`;
        }).join('');

        resultsContainer.querySelectorAll('.result-item[data-user-id]').forEach(item => {
            item.addEventListener('click', () => {
                this.addParticipant(
                    item.dataset.userId,
                    item.dataset.userName,
                    item.dataset.userUsername,
                    item.dataset.userAvatar
                );
            });
        });
    },

    addParticipant(id, name, username = '', avatar = '') {
        if (this.addedParticipants.some(p => p.id === id)) return;
        this.addedParticipants.push({ id, name, username, avatar });
        this.renderParticipants();
        document.getElementById('participant-search-results').innerHTML = '';
        document.getElementById('participant-search').value = '';
    },

    removeParticipant(id) {
        this.addedParticipants = this.addedParticipants.filter(p => p.id !== id);
        this.renderParticipants();
    },

    renderParticipants() {
        const ul = document.getElementById('added-participants-ul');
        if (!ul) return;
        if (!this.addedParticipants.length) {
            ul.innerHTML = '<li class="form-hint" style="margin:0;">Aún no has añadido investigadores invitados.</li>';
            return;
        }
        ul.innerHTML = this.addedParticipants.map(p => {
            const avatar = p.avatar || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(p.username || p.id || p.name || 'speaker')}`;
            return `
            <li class="participant-li">
                <span class="participant-li__info">
                    <img src="${this.escapeHtml(avatar)}" alt="${this.escapeHtml(p.name)}" class="participant-avatar">
                    <span>${this.escapeHtml(p.name)}${p.username ? ` <small style="color:var(--ept-text-muted);">@${this.escapeHtml(p.username)}</small>` : ''}</span>
                </span>
                <button type="button" class="remove-participant" data-remove-id="${this.escapeHtml(p.id)}" aria-label="Quitar participante"><i class="fa-solid fa-times"></i></button>
            </li>`;
        }).join('');

        ul.querySelectorAll('.remove-participant[data-remove-id]').forEach(btn => {
            btn.addEventListener('click', () => this.removeParticipant(btn.dataset.removeId));
        });
    }
};

document.addEventListener('DOMContentLoaded', () => SessionConfigApp.init());