export const Navigation = {
    init() {
        document.body.addEventListener('click', e => {
            const navLink = e.target.closest('.nav-link');
            if (navLink && navLink.dataset.section) {
                e.preventDefault();
                this.showSection(navLink.dataset.section);
            } else if (navLink && navLink.id === 'logout-btn') {
                e.preventDefault();
                window.App.supabase.auth.signOut().then(() => window.location.href = '/');
            }
        });
        this.showSection('home-section');
    },

    showSection(sectionId) {
        document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
        document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
        
        const container = document.getElementById(sectionId);
        const link = document.querySelector(`.nav-link[data-section="${sectionId}"]`);
        
        if (container) {
            // --- EL GUARDIÁN DE ACCESO (BOUNCER) ---
            const restrictedSections = ['studio-section', 'events-section', 'courses-section'];
            
            if (restrictedSections.includes(sectionId) && !window.App.isAdmin && !window.App.hasProjects) {
                // Si está bloqueado, le inyectamos una pantalla de advertencia elegante
                container.innerHTML = `
                    <div class="bento-box" style="text-align: center; padding: 60px 20px; margin-top: 20px;">
                        <i class="fa-solid fa-lock" style="font-size: 4rem; color: var(--color-accent); margin-bottom: 20px; opacity: 0.8;"></i>
                        <h2 style="font-size: 1.8rem; margin-bottom: 10px;">Herramienta Bloqueada</h2>
                        <p style="color: var(--color-text-secondary); max-width: 500px; margin: 0 auto 25px auto; line-height: 1.5;">
                            Para acceder a las herramientas de publicación (Cursos, Eventos, Estudio), necesitas registrar al menos un proyecto de investigación (DOI) en la plataforma.
                        </p>
                        <button class="btn-primary" onclick="window.location.href='/inv/profile.html?tab=tab-proyectos'" style="display: inline-flex; margin: 0 auto;">
                            <i class="fa-solid fa-cloud-arrow-up"></i> Registrar mi primer Proyecto
                        </button>
                    </div>
                `;
                container.classList.add('active');
                if(link) link.classList.add('active');
                return; // Cortamos la ejecución aquí para que no cargue los templates
            }
            // ----------------------------------------

            // Si pasa el filtro de seguridad, cargamos la sección normal
            const template = document.getElementById(`template-${sectionId}`);
            if (template && container.innerHTML.trim() === '') {
                container.appendChild(template.content.cloneNode(true));
            }
            container.classList.add('active');
            if(link) link.classList.add('active');
            this.initializeSectionLogic(sectionId);
        }
    },

    async initializeSectionLogic(sectionId) {
        if (sectionId === 'home-section') {
            const { Projects } = await import('./manager-proyectos.js');
            Projects.init();
        } else if (sectionId === 'studio-section') {
            const { Studio } = await import('./manager-estudio.js');
            Studio.init();
        } else if (sectionId === 'events-section') { // --- LÓGICA AÑADIDA ---
            const { EventsManager } = await import('./manager-eventos.js');
            EventsManager.init();
        } else if (sectionId === 'courses-section') {
            const { CoursesManager } = await import('./manager-cursos.js');
            CoursesManager.init();
        } else if (sectionId === 'content-section') {
            if (window.App.isAdmin || window.App.userProfile.role === 'admin' || window.App.userProfile.is_admin === true) {
                const { ContentManager } = await import('./manager-contenido.js');
                ContentManager.init();
            } else {
                document.getElementById('content-section').innerHTML = '<h2><i class="fas fa-lock"></i> Acceso Denegado</h2><p>Esta sección solo está disponible para administradores.</p>';
            }
        // --- AÑADE ESTO PARA LA COMUNIDAD ---
        } else if (sectionId === 'community-section') {
            if (window.App.isAdmin || window.App.userProfile.role === 'admin' || window.App.userProfile.is_admin === true) {
                const { CommunityManager } = await import('./manager-comunidad.js');
                CommunityManager.init(window.App.supabase, window.App.userProfile);
                CommunityManager.loadUsers(); // Cargamos la tabla al entrar
            }
        }
    }
};