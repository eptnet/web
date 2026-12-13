export const Studio = {
    init() {
        this.fetchSessions();
        this.fetchAllPublicSessions();
        this.setupTabEvents();
        this.addEventListeners(); 
    },

    setupTabEvents() {
        const tabLinks = document.querySelectorAll('.studio-tab-link');
        const tabContents = document.querySelectorAll('.studio-tab-content');
        if (!tabLinks.length || tabLinks[0].dataset.initialized) return; 

        tabLinks.forEach(button => {
            button.dataset.initialized = 'true';
            button.addEventListener('click', () => {
                const tabId = button.dataset.tab;
                tabLinks.forEach(btn => btn.classList.remove('active'));
                button.classList.add('active');
                tabContents.forEach(content => content.classList.toggle('active', content.id === tabId));
            });
        });
    },

    addEventListeners() {
        const container = document.getElementById('my-sessions-tab');
        if (!container || container.dataset.listenerAttached) return;
        container.dataset.listenerAttached = 'true';

        container.addEventListener('click', (e) => {
            const button = e.target.closest('button[data-action]');
            if (!button) return;

            e.preventDefault();
            const action = button.dataset.action;
            const sessionData = button.dataset.session;
            const sessionId = button.dataset.sessionId;

            if (action === 'open-session') this.openSession(sessionData);
            else if (action === 'edit-session') {
                // Obtenemos el ID de manera segura y redirigimos a la nueva página de configuración
                const id = sessionId || (sessionData ? JSON.parse(decodeURIComponent(sessionData)).id : null);
                if (id) {
                    window.location.href = `/inv/configurar-sesion.html?edit=${id}`;
                } else {
                    alert('No se pudo encontrar el ID de la sesión para editar.');
                }
            }
            else if (action === 'delete-session') this.deleteSession(sessionId);
            else if (action === 'save-recording-url') this.saveRecordingUrl(sessionId);
            else if (action === 'copy-guest-link') {
                const guestUrl = button.dataset.url;
                navigator.clipboard.writeText(guestUrl).then(() => {
                    alert('¡Enlace para invitados copiado al portapapeles!');
                });
            }
            else if (action === 'copy-recording-link') {
                const recordingUrl = button.dataset.url;
                navigator.clipboard.writeText(recordingUrl).then(() => {
                    alert('¡Enlace de grabación remota copiado al portapapeles!');
                });
            }
            else if (action === 'copy-direct-link') {
                const directUrl = button.dataset.url;
                navigator.clipboard.writeText(directUrl).then(() => {
                    alert('¡Enlace directo para la audiencia copiado!');
                }).catch(err => {
                    console.error('Error al copiar enlace:', err);
                    alert('No se pudo copiar el enlace.');
                });
            }
            else if (action === 'archive-session') this.archiveSession(sessionId);
            else if (action === 'unarchive-session') this.unarchiveSession(sessionId);
        });
    },

    async archiveSession(sessionId) {
        const confirmed = confirm("¿Archivar esta sesión? Desaparecerá de las vistas públicas pero no se borrará. Podrás seguir viéndola en esta sección.");
        if (!confirmed) return;

        const { error } = await App.supabase
            .from('sessions')
            .update({ is_archived: true })
            .eq('id', sessionId);

        if (error) {
            alert("Hubo un error al archivar la sesión.");
            console.error('Error archiving session:', error);
        } else {
            alert("Sesión archivada con éxito.");
            this.fetchSessions(); // Refrescamos la vista
        }
    },

    async unarchiveSession(sessionId) {
        const confirmed = confirm("¿Volver a mostrar esta sesión en las vistas públicas?");
        if (!confirmed) return;

        const { error } = await App.supabase
            .from('sessions')
            .update({ is_archived: false }) // Cambiamos el valor a false
            .eq('id', sessionId);

        if (error) {
            alert("Hubo un error al desarchivar la sesión.");
            console.error('Error unarchiving session:', error);
        } else {
            alert("Sesión restaurada con éxito. Ahora es visible públicamente.");
            this.fetchSessions();
        }
    },

    // REEMPLAZA ESTA FUNCIÓN EN manager-estudio.js

    async fetchSessions() {
        const container = document.getElementById('sessions-container');
        if (!container) return;
        container.innerHTML = `<p>Cargando tus sesiones...</p>`;

        const { data: sessions, error } = await App.supabase
            .from('sessions')
            .select(`*, participants: event_participants(profiles(id, avatar_url, display_name))`)
            // .eq('is_archived', false) // <-- HEMOS ELIMINADO ESTA LÍNEA
            .eq('user_id', App.userId)
            .order('created_at', { ascending: false });

        if (error) {
            console.error("Error fetching sessions:", error);
            container.innerHTML = `<p>Error al cargar las sesiones.</p>`;
        } else {
            this.renderSessions(sessions);
        }
    },

    renderSessions(sessions) {
        const container = document.getElementById('sessions-container');
        if (!container) return;
        if (!sessions || sessions.length === 0) {
            container.innerHTML = `<p>Aún no has agendado ninguna sesión.</p>`;
            return;
        }

        container.innerHTML = sessions.map(session => {
            const sessionData = encodeURIComponent(JSON.stringify(session));
            const startTime = new Date(session.scheduled_at);
            const formattedDate = startTime.toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
            const formattedStartTime = startTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
            const participantsHTML = session.participants.map(p => 
                `<img src="${p.profiles.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(p.profiles.id || p.profiles.display_name || 'user')}`}" alt="${p.profiles.display_name}" title="${p.profiles.display_name}" class="participant-avatar">`
            ).join('');
            
            const directLink = `${window.location.origin}/l/${encodeURIComponent(session.slug || session.id)}`;
            
            const archiveButtonHTML = session.is_archived
                ? `<button class="btn-secondary" data-action="unarchive-session" data-session-id="${session.id}" title="Restaurar"><i class="fas fa-box-open"></i><span>Restaurar</span></button>`
                : `<button class="btn-secondary" data-action="archive-session" data-session-id="${session.id}" title="Archivar"><i class="fas fa-box-archive"></i><span>Archivar</span></button>`;
            
            return `
            <div class="session-card ${session.is_archived ? 'is-archived' : ''}" id="${session.id}">
                <div class="session-card__header">
                    ${session.is_archived ? '<span class="archived-badge">Archivado</span>' : ''}
                    <span class="session-card__meta">${session.platform}</span>
                    <h4>${session.session_title}</h4>
                    <p>${session.project_title}</p>
                </div>
                <div class="avatar-group">${participantsHTML}</div>
                <div class="session-card__schedule">
                    <p><i class="fas fa-calendar-alt"></i> ${formattedDate}</p>
                    <p><i class="fas fa-clock"></i> ${formattedStartTime}</p>
                </div>
                
                <div class="recording-url-adder">
                    <label for="recording-url-${session.id}">URL de Grabación Final</label>
                    <div class="input-group">
                        <input type="url" id="recording-url-${session.id}" value="${session.recording_url || ''}" placeholder="Pega el enlace aquí...">
                        <button class="btn-secondary" data-action="save-recording-url" data-session-id="${session.id}">
                            <i class="fas fa-save"></i>
                        </button>
                    </div>
                </div>
                <div class="session-card-actions icon-text-buttons">
                    <button class="btn-primary" data-action="open-session" data-session='${sessionData}'>
                        <i class="fa-solid fa-arrow-up-right-from-square"></i>
                        <span>Sala de control</span>
                    </button>
                    <button class="btn-secondary" data-action="copy-direct-link" data-url="${directLink}" title="Copiar enlace directo para el público">
                        <i class="fa-solid fa-share-nodes"></i>
                        <span>Compartir evento</span>
                    </button>
                    <a href="${session.viewer_url}" target="_blank" class="btn-secondary" title="Ver como espectador">
                        <i class="fa-solid fa-eye"></i>
                        <span>Solo Ver</span>
                    </a>
                    <button class="btn-secondary" data-action="copy-guest-link" data-url="${session.guest_url}">
                        <i class="fas fa-copy"></i>
                        <span>Link invitados</span>
                    </button>
                    ${session.recording_source_url ? `
                    <button class="btn-secondary" data-action="copy-recording-link" data-url="${session.recording_source_url}">
                        <i class="fas fa-video"></i>
                        <span>Copiar Link Grab.</span>
                    </button>` : ''}
                    <button class="btn-secondary" data-action="edit-session" data-session='${sessionData}' style="margin-left: auto;">
                        <i class="fas fa-pencil-alt"></i>
                        <span>Editar</span>
                    </button>
                    ${archiveButtonHTML}
                    <button class="btn-secondary" data-action="delete-session" data-session-id="${session.id}" title="Borrar">
                        <i class="fas fa-trash"></i>
                        <span>Borrar</span>
                    </button>
                </div>
            </div>`;
        }).join('');
    },

    // --- CAMBIO 3: NUEVA FUNCIÓN PARA GUARDAR LA URL DE GRABACIÓN ---
    async saveRecordingUrl(sessionId) {
        const inputEl = document.getElementById(`recording-url-${sessionId}`);
        if (!inputEl) return;
        
        const recordingUrl = inputEl.value.trim();
        // Permite guardar un campo vacío para borrar la URL si es necesario
        if (recordingUrl && !recordingUrl.startsWith('http')) {
            alert("Por favor, introduce una URL válida.");
            return;
        }

        const { error } = await App.supabase
            .from('sessions')
            .update({ recording_url: recordingUrl })
            .eq('id', sessionId);

        if (error) {
            alert("Hubo un error al guardar la URL.");
            console.error(error);
        } else {
            alert("¡URL de grabación guardada con éxito!");
        }
    },

    async fetchAllPublicSessions() {
        const container = document.getElementById('global-schedule-container');
        if (!container) return;
        container.innerHTML = `<p>Cargando agenda global...</p>`;

        const { data: sessions, error: sessionsError } = await App.supabase
            .from('sessions')
            .select('*')
            .in('status', ['PROGRAMADO', 'EN VIVO', 'FINALIZADO']) 
            .eq('is_archived', false) 
            .order('scheduled_at', { ascending: false });
            
        if (sessionsError) {
            container.innerHTML = `<p>Error al cargar la agenda.</p>`;
            return;
        }
        if (!sessions || sessions.length === 0) {
            this.renderAllSessions([]);
            return;
        }
        
        const userIds = [...new Set(sessions.map(s => s.user_id).filter(id => id))];
        let profilesMap = new Map();
        
        if (userIds.length > 0) {
            // MEJORA: Ahora también traemos el avatar_url del organizador
            const { data: profiles } = await App.supabase
                .from('profiles')
                .select('id, display_name, avatar_url')
                .in('id', userIds);
                
            if (profiles) {
                profiles.forEach(p => profilesMap.set(p.id, p));
            }
        }
        const fullSessionData = sessions.map(session => ({ ...session, profiles: profilesMap.get(session.user_id) }));
        this.renderAllSessions(fullSessionData);
    },

    renderAllSessions(sessions) {
        const container = document.getElementById('global-schedule-container');
        if (!container) return;
        if (!sessions || sessions.length === 0) {
            container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; background: var(--color-surface); border-radius: 12px; border: 1px dashed var(--color-border);">
                    <i class="fa-regular fa-calendar-xmark" style="font-size: 3rem; color: var(--color-text-secondary); opacity: 0.5; margin-bottom: 1rem;"></i>
                    <h4 style="margin: 0; color: var(--color-text-primary);">No hay eventos programados</h4>
                    <p style="color: var(--color-text-secondary); font-size: 0.9rem;">Sé el primero en agendar una sesión pública.</p>
                </div>`;
            return;
        }

        container.innerHTML = sessions.map(session => {
            const startTime = new Date(session.scheduled_at);
            const endTime = session.end_at ? new Date(session.end_at) : null;
            const day = startTime.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
            const formattedStartTime = startTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
            const formattedEndTime = endTime ? endTime.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
            
            const organizer = session.profiles?.display_name || 'Investigador';
            const avatar = session.profiles?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(session.profiles?.id || organizer)}`;
            
            let platformIcon = 'fas fa-satellite-dish';
            let platformColor = 'var(--color-text-secondary)';
            if (session.platform === 'youtube') { platformIcon = 'fab fa-youtube'; platformColor = '#ef4444'; }
            if (session.platform === 'twitch') { platformIcon = 'fab fa-twitch'; platformColor = '#a855f7'; }
            if (session.platform === 'substack') { platformIcon = 'fas fa-bookmark'; platformColor = '#f97316'; }

            const platformNames = { 'vdo_ninja': 'EPT Live', 'youtube': 'YouTube', 'twitch': 'Twitch', 'substack': 'Substack' };
            const displayName = platformNames[session.platform] || session.platform;
            
            return `
            <div class="global-event-card ${session.status === 'EN VIVO' ? 'is-live' : ''}">
                <div class="global-platform-badge">
                    <i class="${platformIcon}" style="color: ${platformColor}"></i> ${displayName}
                </div>
                
                <div style="padding-right: 90px;">
                    <h5>${session.session_title}</h5>
                </div>
                
                <div style="display: flex; flex-direction: column; gap: 6px; margin-top: 5px;">
                    <p><i class="fa-solid fa-calendar-day"></i> <span style="text-transform: capitalize;">${day}</span></p>
                    <p><i class="fa-solid fa-clock"></i> ${formattedStartTime} ${endTime ? '- ' + formattedEndTime : ''}</p>
                </div>
                
                <div style="margin-top: auto; padding-top: 15px;">
                    <div class="global-organizer">
                        <img src="${avatar}" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover; border: 1px solid var(--color-border);">
                        ${organizer}
                    </div>
                </div>
            </div>`;
        }).join('');
    },

    openSession(sessionData) {
        const session = JSON.parse(decodeURIComponent(sessionData));

        // Verificamos que la sesión tenga un ID.
        if (!session.id) {
            alert("Esta sesión no tiene un ID válido.");
            return;
        }

        // Ahora, TODAS las plataformas abren la sala de control de Epistecnología.
        window.open(`/inv/sala-de-control.html?id=${session.id}`, '_blank');
    },

    async savePlatformId(sessionId) {
        const inputEl = document.getElementById(`id-input-${sessionId}`);
        if (!inputEl) return;
        
        const platformId = inputEl.value.trim();
        if (!platformId) {
            alert("Por favor, introduce un ID válido.");
            return;
        }

        const { error } = await App.supabase
            .from('sessions')
            .update({ platform_id: platformId })
            .eq('id', sessionId);

        if (error) {
            alert("Hubo un error al guardar el ID.");
        } else {
            alert("¡ID guardado con éxito!");
            this.fetchSessions(); // Refrescamos la lista para que desaparezca el campo
        }
    },
    
    // REEMPLAZA ESTA FUNCIÓN

    async deleteSession(sessionId) {
        const confirmed = confirm("¿Estás seguro de que quieres borrar esta sesión? Esta acción es irreversible.");
        if (!confirmed) return;

        // --- INICIO DEL CAMBIO ---
        // 1. Primero, borramos los participantes asociados a la sesión.
        const { error: participantsError } = await App.supabase
            .from('event_participants')
            .delete()
            .eq('session_id', sessionId);

        if (participantsError) {
            alert("Hubo un error al borrar los participantes asociados. No se pudo completar la eliminación.");
            console.error('Error deleting participants:', participantsError);
            return;
        }

        // 2. Si lo anterior tuvo éxito, ahora sí borramos la sesión.
        const { error: sessionError } = await App.supabase
            .from('sessions')
            .delete()
            .eq('id', sessionId);

        if (sessionError) { 
            alert("Hubo un error al borrar la sesión."); 
            console.error('Error deleting session:', sessionError);
        } else {
            alert("Sala y participantes borrados con éxito.");
            this.fetchSessions();
        }
        // --- FIN DEL CAMBIO ---
    }
};