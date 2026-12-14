// =================================================================
// ARCHIVO: /inv/js/live2.0.js (Catálogo Stream TV con Inteligencia de Tiempo)
// =================================================================

const LiveAppV2 = {
    supabase: null,
    allSessions: [],
    featuredSession: null,
    currentSearchQuery: '', // <-- NUEVO
    currentCategory: 'Todos', // <-- NUEVO

    async init() {
        // Retrocompatibilidad para enlaces históricos con query param ?sesion=
        const legacySession = new URLSearchParams(window.location.search).get('sesion');
        if (legacySession && legacySession.trim()) {
            window.location.replace(`/l/${encodeURIComponent(legacySession.trim())}`);
            return;
        }

        if (window.supabaseClient) {
            this.supabase = window.supabaseClient;
        } else {
            const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
            const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
            this.supabase = window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        }

        this.setupEventListeners();
        await this.handleAuthUI(); // <-- AÑADIMOS ESTA LÍNEA AQUÍ
        await this.fetchSessions();
    },

    pauseRadioIfPlaying() {
        if (window.EPTRadio?.audio && !window.EPTRadio.audio.paused) {
            window.EPTRadio.audio.pause();
        }
    },

    openSessionRoom(sessionKey) {
        this.pauseRadioIfPlaying();
        window.open(`/l/${encodeURIComponent(sessionKey)}`, '_blank', 'noopener');
    },

    // ====================================================================
    // Auth UI compatible con header global unificado (main.js)
    // ====================================================================
    async handleAuthUI() {
        const { data: { session } } = await this.supabase.auth.getSession();

        const guestView = document.getElementById('guest-view');
        const userView = document.getElementById('user-view');
        const avatarLink = document.getElementById('user-avatar-link');
        const logoutBtn = document.getElementById('logout-btn-header');
        const loginBtn = document.getElementById('login-modal-trigger-desktop');

        if (session) {
            if (guestView) guestView.style.display = 'none';
            if (userView) userView.style.display = 'flex';

            const { data: profile } = await this.supabase
                .from('profiles')
                .select('avatar_url, username')
                .eq('id', session.user.id)
                .single();

            const avatarUrl = profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(profile?.username || session.user.id)}`;
            if (avatarLink) {
                avatarLink.innerHTML = `<img src="${avatarUrl}" alt="Mi Perfil">`;
            }

            const publicLink = document.getElementById('header-public-profile-link');
            if (publicLink && profile?.username) {
                publicLink.href = `/@${encodeURIComponent(profile.username)}`;
            }

            if (logoutBtn) {
                logoutBtn.onclick = async (e) => {
                    e.preventDefault();
                    await this.supabase.auth.signOut();
                    window.location.reload();
                };
            }
        } else {
            if (guestView) guestView.style.display = 'flex';
            if (userView) userView.style.display = 'none';

            if (loginBtn) {
                loginBtn.onclick = (e) => {
                    e.preventDefault();
                    if (typeof window.openLoginModal === 'function') {
                        window.openLoginModal();
                    } else {
                        document.getElementById('login-modal-overlay')?.classList.add('is-visible');
                    }
                };
            }
        }
    },
    // ====================================================================
    // 👆 HASTA AQUÍ 👆
    // ====================================================================

    setupEventListeners() {
        const searchInput = document.getElementById('global-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.currentSearchQuery = e.target.value;
                this.applyFilters(); // <-- Llama a nuestra nueva función
            });
        }

        const categoryPills = document.querySelectorAll('.category-pill');
        categoryPills.forEach(pill => {
            pill.addEventListener('click', (e) => {
                // Actualiza los colores de los botones
                categoryPills.forEach(p => p.classList.remove('active'));
                e.target.classList.add('active');
                
                // Guarda la categoría seleccionada y filtra
                this.currentCategory = e.target.dataset.category || 'Todos';
                this.applyFilters(); // <-- Llama a nuestra nueva función
            });
        });

        // --- EVENTOS DEL MODAL DE LOGIN LOCAL ---
        const loginOverlay = document.getElementById('login-modal-overlay');
        const loginClose = document.getElementById('login-modal-close-btn');
        
        // Cerrar modal con la X
        if (loginClose) {
            loginClose.addEventListener('click', () => loginOverlay.classList.remove('is-visible'));
        }
        // Cerrar modal al hacer clic afuera
        if (loginOverlay) {
            loginOverlay.addEventListener('click', (e) => {
                if (e.target === loginOverlay) loginOverlay.classList.remove('is-visible');
            });
        }

        // Lógica de inicio de sesión con Supabase OAuth
        document.body.addEventListener('click', (e) => {
            const providerBtn = e.target.closest('.login-provider-btn');
            if (providerBtn && providerBtn.dataset.provider) {
                e.preventDefault();
                const provider = providerBtn.dataset.provider;
                // Inicia sesión y luego lo redirige a la misma página de Live o al Perfil, como prefieras
                this.supabase.auth.signInWithOAuth({ 
                    provider, 
                    options: { redirectTo: `${window.location.origin}/inv/profile.html` } 
                });
            }
        });
    },

    async fetchSessions() {
        try {
            const { data, error } = await this.supabase
                .from('sessions')
                .select('*, profiles(display_name, avatar_url)')
                .eq('is_archived', false)
                // Obtenemos todo y luego lo ordenamos con JS para aplicar la inteligencia
                .order('scheduled_at', { ascending: false });

            if (error) throw error;

            this.processAndSortSessions(data || []);
        } catch (error) {
            console.error("Error al cargar las sesiones:", error);
            const list = document.getElementById('schedule-list');
            if(list) list.innerHTML = '<p>Error al cargar el contenido.</p>';
        }
    },

    // --- MAGIA: PROCESAR ESTADOS Y ORDENAR ---
    processAndSortSessions(data) {
        const now = new Date().getTime();
        const MARGIN_MS = 2 * 60 * 60 * 1000; // 2 horas de margen

        const processed = data.map(s => {
            let effectiveStatus = s.status;
            const scheduled = new Date(s.scheduled_at).getTime();

            // Solo auto-finalizamos si dice PROGRAMADO, ya pasaron más de 2 horas Y tiene link de grabación.
            // ELIMINADA LA REGLA DE 12 HORAS. ¡Los EN VIVO se quedan EN VIVO hasta que tú los cambies!
            if (effectiveStatus === 'PROGRAMADO' && now > (scheduled + MARGIN_MS) && s.recording_url) {
                effectiveStatus = 'FINALIZADO';
            }
            
            return { ...s, effectiveStatus };
        });

        this.allSessions = processed;
        this.distributeContent();
    },

    distributeContent() {
        if (this.allSessions.length === 0) {
            const heroContainer = document.getElementById('hero-tv-container');
            if (heroContainer) heroContainer.style.display = 'none';
            return;
        }

        // 1. EN VIVO: Ordenados por fecha (el más reciente primero)
        const liveSessions = this.allSessions
            .filter(s => s.effectiveStatus === 'EN VIVO')
            .sort((a, b) => new Date(b.scheduled_at) - new Date(a.scheduled_at));
        
        // 2. PROGRAMADOS (Próximamente): Ordenados del más cercano a iniciar al más lejano
        const scheduledSessions = this.allSessions
            .filter(s => s.effectiveStatus === 'PROGRAMADO')
            .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)); 

        // 3. FINALIZADOS (Grabaciones): Ordenados del más reciente al más antiguo
        const vodSessions = this.allSessions
            .filter(s => s.effectiveStatus === 'FINALIZADO')
            .sort((a, b) => new Date(b.scheduled_at) - new Date(a.scheduled_at));

        // SELECCIÓN DEL HERO: 
        // Primero el EN VIVO más nuevo. Si no hay, el PRÓXIMO más cercano. Si no, la última GRABACIÓN.
        if (liveSessions.length > 0) this.featuredSession = liveSessions[0];
        else if (scheduledSessions.length > 0) this.featuredSession = scheduledSessions[0];
        else if (vodSessions.length > 0) this.featuredSession = vodSessions[0];

        this.renderFeaturedContent();
        
        // Pasamos las listas para que la primera sección tenga (En Vivo + Próximamente) y la segunda (VOD)
        this.renderGrids(null, { liveSessions, scheduledSessions, vodSessions });
    },

    renderFeaturedContent() {
        const heroContainer = document.getElementById('hero-tv-container');
        if (!heroContainer || !this.featuredSession) return;

        const mainEvent = this.featuredSession;
        const isLive = mainEvent.effectiveStatus === 'EN VIVO';
        const isVOD = mainEvent.effectiveStatus === 'FINALIZADO';
        
        heroContainer.style.backgroundImage = 'none';
        const existingVideo = heroContainer.querySelector('.hero-video-wrapper');
        if (existingVideo) existingVideo.remove();

        if (isLive || isVOD) {
            const videoWrapper = document.createElement('div');
            videoWrapper.className = 'hero-video-wrapper';
            videoWrapper.style.cssText = 'position:absolute; top:0; left:0; width:100%; height:100%; z-index:1; background: #000; overflow:hidden; pointer-events:none;';
            
            videoWrapper.innerHTML = this.createPlayerIframe(mainEvent);
            heroContainer.insertBefore(videoWrapper, heroContainer.firstChild);
        } else {
            // Usamos DiceBear con el ID del evento para generar una portada abstracta única
            const defaultThumb = `https://api.dicebear.com/9.x/shapes/svg?seed=${mainEvent.id}`;
            heroContainer.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.7)), url('${mainEvent.thumbnail_url || defaultThumb}')`;
        }
        
        // --- AQUÍ ESTABA EL BUG: Ahora validamos los 3 estados correctamente ---
        let badgeHtml = '';
        if (isLive) {
            badgeHtml = `<span class="badge live" id="hero-badge" style="padding:6px 12px; border-radius:4px;"><i class="fa-solid fa-tower-broadcast"></i> EN VIVO AHORA</span>`;
        } else if (isVOD) {
            badgeHtml = `<span class="badge vod" id="hero-badge" style="background:rgba(255,255,255,0.2); backdrop-filter:blur(5px); color:white; padding:6px 12px; border-radius:4px;"><i class="fa-solid fa-play-circle"></i> GRABACIÓN</span>`;
        } else {
            badgeHtml = `<span class="badge upcoming" id="hero-badge" style="background:rgba(255,255,255,0.2); backdrop-filter:blur(5px); color:white; padding:6px 12px; border-radius:4px;"><i class="fa-regular fa-calendar"></i> PRÓXIMAMENTE • ${new Date(mainEvent.scheduled_at).toLocaleDateString('es-ES', {month: 'short', day:'numeric', hour:'2-digit', minute:'2-digit'})}</span>`;
        }
        
        const badgeEl = document.getElementById('hero-badge');
        if (badgeEl) badgeEl.outerHTML = badgeHtml;
        
        const titleEl = document.getElementById('hero-title');
        if(titleEl) titleEl.textContent = mainEvent.title || mainEvent.session_title;
        
        const descEl = document.getElementById('hero-desc');
        if(descEl) descEl.textContent = mainEvent.description || 'Únete a esta sesión especial de divulgación.';
        
        const actionsContainer = document.getElementById('hero-actions');
        if(actionsContainer) {
            const heroRoomKey = encodeURIComponent(mainEvent.slug || mainEvent.id);
            if (isLive || isVOD) {
                actionsContainer.innerHTML = `<button onclick="LiveAppV2.openSessionRoom('${heroRoomKey}')" class="btn-tv-primary"><i class="fa-solid fa-play"></i> ${isLive ? 'Ver Transmisión' : 'Ver Grabación'}</button>`;
            } else {
                actionsContainer.innerHTML = `<button onclick="LiveAppV2.openSessionRoom('${heroRoomKey}')" class="btn-tv-secondary"><i class="fa-regular fa-clock"></i> Ir a Sala de Espera</button>`;
            }
        }
    },

    renderGrids(filteredSessions = null, preSorted = null) {
        const scheduleContainer = document.getElementById('schedule-list');
        const recordingsContainer = document.getElementById('recordings-list');
        
        if (scheduleContainer) scheduleContainer.innerHTML = '';
        if (recordingsContainer) recordingsContainer.innerHTML = '';

        // Si es una búsqueda, mostramos los filtrados. Si no, usamos las listas ordenadas.
        let toRenderUpcoming = [];
        let toRenderVOD = [];

        if (filteredSessions) {
            toRenderUpcoming = filteredSessions.filter(s => s.effectiveStatus !== 'FINALIZADO');
            toRenderVOD = filteredSessions.filter(s => s.effectiveStatus === 'FINALIZADO');
        } else if (preSorted) {
            toRenderUpcoming = [...preSorted.liveSessions, ...preSorted.scheduledSessions];
            toRenderVOD = preSorted.vodSessions;
        }

        // --- MAGIA UX: Ocultar o mostrar la sección completa ---
        const scheduleSection = scheduleContainer ? scheduleContainer.closest('.tv-section') : null;
        
        if (toRenderUpcoming.length === 0) {
            // Si no hay eventos próximos/en vivo, ocultamos TODA la sección (título incluido)
            if (scheduleSection) scheduleSection.style.display = 'none';
        } else {
            // Si hay eventos, nos aseguramos de que la sección sea visible
            if (scheduleSection) scheduleSection.style.display = 'block';
        }

        const renderCards = (sessions, container) => {
            sessions.forEach(item => {
                const isLive = item.effectiveStatus === 'EN VIVO';
                const isVOD = item.effectiveStatus === 'FINALIZADO';
                
                let badgeHtml = '';
                if (isLive) badgeHtml = `<span class="badge live" style="position:absolute; top:10px; left:10px; font-size:0.7rem; padding:5px 10px; border-radius: 6px;"><i class="fa-solid fa-tower-broadcast"></i> EN VIVO</span>`;
                else if (!isVOD) badgeHtml = `<span class="badge upcoming" style="position:absolute; top:10px; left:10px; font-size:0.7rem; padding:5px 10px; border-radius: 6px; background: rgba(0,0,0,0.6); color: white; backdrop-filter: blur(4px);"><i class="fa-regular fa-calendar"></i> PRÓXIMAMENTE</span>`;

                const dateString = new Date(item.scheduled_at).toLocaleDateString('es-ES', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                const creatorName = item.profiles?.display_name || 'Investigador';
                
                // 1. Placeholder del Avatar basado en el nombre del creador
                const avatarUrl = item.profiles?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(creatorName)}`;
                // 2. Placeholder de la Portada basado en el ID del evento
                const thumbUrl = item.thumbnail_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${item.id}`;

                const roomKey = encodeURIComponent(item.slug || item.id);
                const cardHTML = `
                    <div class="tv-card" onclick="LiveAppV2.openSessionRoom('${roomKey}')" style="display: flex; flex-direction: column; height: 100%; cursor: pointer;">
                        <div class="tv-card-img" style="aspect-ratio: 16/9; position: relative; background: #000;">
                            <img src="${thumbUrl}" alt="Thumb" loading="lazy" style="width: 100%; height: 100%; object-fit: cover; opacity: 0.8;">
                            ${badgeHtml}
                        </div>
                        <div class="tv-card-content" style="padding: 1.2rem; flex-grow: 1; display: flex; flex-direction: column;">
                            <h3 class="tv-card-title" style="margin: 0 0 12px 0; font-size: 1.1rem; line-height: 1.3;">${item.title || item.session_title}</h3>
                            <div class="tv-card-meta" style="display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; color: var(--color-secondary); margin-bottom: 12px; font-weight: 500;">
                                <div style="display: flex; align-items: center; gap: 8px;">
                                    <img src="${avatarUrl}" alt="${creatorName}" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover; border: 1px solid var(--border-color);">
                                    <span style="color: var(--color-text-primary); font-weight: 600;">${creatorName}</span>
                                </div>
                                <span><i class="fa-regular fa-clock"></i> ${dateString}</span>
                            </div>
                            <p class="tv-card-desc" style="font-size: 0.85rem; color: var(--color-secondary); margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.5;">
                                ${item.description || 'Haz clic para ver los detalles de esta sesión y acceder a la transmisión.'}
                            </p>
                        </div>
                    </div>
                `;
                if (container) container.insertAdjacentHTML('beforeend', cardHTML);
            });
        };

        renderCards(toRenderUpcoming, scheduleContainer);
        renderCards(toRenderVOD, recordingsContainer);

        // Para la sección On-Demand sí mantenemos el mensaje de vacío, por si en el futuro se quedan sin videos que mostrar.
        if (recordingsContainer && recordingsContainer.innerHTML === '') recordingsContainer.innerHTML = '<p class="text-muted" style="grid-column: 1/-1;">No hay grabaciones disponibles.</p>';
    },

    createPlayerIframe(session) {
        const platform = session.platform || 'vdo_ninja';
        if (platform === 'youtube' && session.platform_id) {
            return `<iframe src="https://www.youtube.com/embed/${session.platform_id}?autoplay=1&mute=1&controls=0&modestbranding=1&showinfo=0&rel=0&loop=1" credentialless="true" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
        }
        if (platform === 'twitch' && session.platform_id) {
            const domain = window.location.hostname;
            return `<iframe src="https://player.twitch.tv/?channel=${session.platform_id}&parent=${domain}&muted=true&autoplay=true" credentialless="true" allowfullscreen></iframe>`;
        }
        if (platform === 'vdo_ninja' && session.viewer_url) {
            const cleanUrl = session.viewer_url + '&automute=1&transparent=1';
            return `<iframe src="${cleanUrl}" credentialless="true" allow="autoplay; camera; microphone; fullscreen; picture-in-picture"></iframe>`;
        }
        return '';
    },

    applyFilters() {
        // 1. Si no hay texto de búsqueda Y estamos en la categoría "Todos", mostramos la vista normal
        if ((!this.currentSearchQuery || this.currentSearchQuery.trim() === '') && this.currentCategory === 'Todos') {
            const heroContainer = document.getElementById('hero-tv-container');
            if(heroContainer && this.featuredSession) heroContainer.style.display = 'flex'; // Restauramos el Hero
            this.distributeContent(); 
            return;
        }

        // 2. Ocultar el "Hero" (Video grande) porque el usuario está buscando/filtrando en catálogo
        const heroContainer = document.getElementById('hero-tv-container');
        if(heroContainer) heroContainer.style.display = 'none';

        const lowerQuery = (this.currentSearchQuery || '').toLowerCase();
        
        // 3. Filtrado combinado (Categoría + Texto)
        const filtered = this.allSessions.filter(s => {
            // Filtro por Categoría
            const matchCategory = this.currentCategory === 'Todos' || s.session_type === this.currentCategory;
            
            // Filtro por Búsqueda de texto
            let matchSearch = true;
            if (lowerQuery !== '') {
                const title = (s.title || s.session_title || '').toLowerCase();
                const desc = (s.description || '').toLowerCase();
                const project = (s.project_title || '').toLowerCase();
                const creator = (s.profiles?.display_name || '').toLowerCase();
                const type = (s.session_type || '').toLowerCase();
                
                matchSearch = title.includes(lowerQuery) || desc.includes(lowerQuery) || project.includes(lowerQuery) || creator.includes(lowerQuery) || type.includes(lowerQuery);
            }
            
            return matchCategory && matchSearch; // Deben cumplirse ambos
        });

        // 4. Renderizamos las grillas con los resultados (El Hero ya está oculto)
        this.renderGrids(filtered);
    }
};

document.addEventListener('DOMContentLoaded', () => LiveAppV2.init());