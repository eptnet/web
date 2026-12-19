import { Navigation } from './manager-navegacion.js';

// Objeto global para compartir datos como supabase y userProfile
const App = {
    supabase: null,
    userId: null,
    userProfile: null,

    async init() {
        // ==========================================
        // Usamos el cliente global de main.js
        // ==========================================
        if (window.supabaseClient) {
            this.supabase = window.supabaseClient;
        } else {
            // Fallback por si acaso el dashboard carga aislado
            const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
            const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
            this.supabase = window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        }

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) {
            document.body.classList.remove('ept-auth-pending', 'ept-auth-ready');
            document.body.classList.add('ept-auth-denied');
            return;
        }
        this.userId = session.user.id;
        
        // 👉 AÑADE ESTA LÍNEA AQUÍ PARA ATRAPAR EL RETORNO DE BLUESKY
        await checkForBlueskyCallback();
        
        // 1. Hacemos una consulta simple y segura solo para el perfil
        const { data: profile, error } = await this.supabase
            .from('profiles')
            .select('*')
            .eq('id', this.userId)
            .single();

        if (error) {
            console.error("Error cargando perfil:", error);
            UI.showAlert("Error cargando tu perfil. Por favor, recarga la página.", "error");
            return;
        }

        this.userProfile = profile;
        console.log("Perfil cargado correctamente en Dashboard:", profile);

        // --- NUEVO: EL ESCÁNER DE PERMISOS ---
        // Consultamos cuántos proyectos tiene el usuario (sin descargar toda la data, solo contando)
        const { count, error: projError } = await this.supabase
            .from('projects')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', this.userId);
            
        this.projectsCount = count || 0;
        this.hasProjects = this.projectsCount > 0;
        this.isAdmin = this.userProfile.role === 'admin' || this.userProfile.is_admin === true;
        // -------------------------------------

        // --- MOSTRAR U OCULTAR BOTONES DE ADMINISTRADOR (ocultos por defecto en CSS) ---
        const adminGroup = document.getElementById('sidebar-admin-group');
        if (this.isAdmin) {
            if (adminGroup) adminGroup.style.display = 'flex';
        } else {
            const commLink = document.querySelector('.nav-link[data-section="community-section"]');
            const contLink = document.querySelector('.nav-link[data-section="content-section"]');
            const editLink = document.querySelector('.nav-link[data-section="editorial-section"]');
            if (adminGroup) adminGroup.style.display = 'none';
            if (commLink) commLink.style.display = 'none';
            if (contLink) contLink.style.display = 'none';
            if (editLink) editLink.style.display = 'none';
        }
        // -----------------------------------------------

        document.body.classList.remove('ept-auth-pending', 'ept-auth-denied');
        document.body.classList.add('ept-auth-ready');

        // Exponer globalmente
        window.App = this;
        window.UI = UI;

        // Inicializar UI General
        Header.init(this.userProfile);
        Navigation.init(); // Esto renderiza el home-section y bsky-status-container
        DashboardWorkspace.hydrate(this.userProfile, this.projectsCount);

        // CAMBIO: Agregamos el await para que espere la respuesta de la red social
        await BlueskyIntegration.init(); 
    }
};

// Objeto global para utilidades de Interfaz (Modales, Alertas, Loaders)
const UI = {
    showModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.add('active');
    },
    
    closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.remove('active');
    },
    
    closeAllModals() {
        document.querySelectorAll('.modal-overlay-container.active').forEach(m => m.classList.remove('active'));
    },
    
    showAlert(message, type = 'info') {
        // Usa la alerta global del main.js si existe, si no, usa un alert nativo
        if (window.showToast) {
            window.showToast(message);
        } else {
            alert(message);
        }
    },
    
    setLoading(btnElement, isLoading) {
        if (!btnElement) return;
        if (isLoading) {
            btnElement.dataset.originalText = btnElement.innerHTML;
            btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
            btnElement.disabled = true;
        } else {
            btnElement.innerHTML = btnElement.dataset.originalText;
            btnElement.disabled = false;
        }
    },

    populateForm(formId, data) {
        const form = document.getElementById(formId);
        if (!form || !data) return;
        Object.keys(data).forEach(key => {
            const input = form.elements[key];
            if (input) {
                if (input.type === 'checkbox') input.checked = data[key];
                else input.value = data[key];
            }
        });
    }
};

// Objeto para manejar la integración con Bluesky (Versión EPT Bot Logic)
const BlueskyIntegration = {
    // Restauramos init para que App.init() no se rompa
    async init() {
        await this.checkStatus();
    },

    async checkStatus() {
        // Asegúrate de que este ID coincida con el del HTML
        const container = document.getElementById('bsky-status-container');
        if (!container) {
            console.warn("No se encontró el contenedor #bsky-status-container");
            return;
        }

        try {
            // Verificamos el estado real en Bluesky vía OAuth 2.0
            const { data, error } = await App.supabase.functions.invoke('bsky-check-status');
            
            if (error) throw error;

            if (data && data.connected) {
                // ESTADO: INVESTIGADOR CONECTADO
                container.innerHTML = `
                    <div class="status-badge connected">
                        <i class="fa-solid fa-circle-check"></i>
                        <span>Conectado como <strong>@${data.handle}</strong></span>
                    </div>
                    <p class="status-msg">Tus hilos y eventos se publicarán con tu identidad real.</p>
                `;
            } else {
                // ESTADO: MODO BOT (FALLBACK)
                container.innerHTML = `
                    <div class="status-badge disconnected">
                        <i class="fa-solid fa-robot"></i>
                        <span>Modo <strong>EPT Bot</strong> activo</span>
                    </div>
                    <p class="status-msg">Tus publicaciones serán realizadas por 🤖EPT Bot</p>
                    <button class="btn-secondary btn-sm" id="open-bsky-modal" style="margin-top:10px;">Conectar mi Bluesky</button>
                `;
            }
        } catch (error) {
            console.error("Error al verificar Bluesky:", error);
            container.innerHTML = `
                <div class="status-badge error">
                    <i class="fa-solid fa-circle-exclamation"></i>
                    <span>Error de verificación</span>
                </div>
                <button class="btn-secondary btn-sm" id="open-bsky-modal" style="margin-top:10px;">Reintentar Conexión</button>
            `;
        }
    },

    openConnectModal() {
        const template = document.getElementById('bsky-connect-template');
        if (!template) {
            console.error("No se encontró el template bsky-connect-template en el HTML.");
            return;
        }

        // 1. Creamos un contenedor flotante infalible inyectado directamente en el Body
        let modalContainer = document.getElementById('ept-global-modal');
        if (!modalContainer) {
            modalContainer = document.createElement('div');
            modalContainer.id = 'ept-global-modal';
            document.body.appendChild(modalContainer);
        }

        // 2. Dibujamos la ventana oscura con estilos nativos
        modalContainer.innerHTML = `
            <div class="modal-overlay is-visible" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.75); z-index:99999; display:flex; align-items:center; justify-content:center; backdrop-filter: blur(5px);">
                <div class="modal-content" style="background:var(--color-surface, #1e293b); padding:2.5rem; border-radius:16px; border:1px solid var(--color-border, rgba(255,255,255,0.1)); position:relative; width:90%; max-width:420px; box-shadow: 0 15px 40px rgba(0,0,0,0.6);">
                    <button class="modal-close-btn" style="position:absolute; top:15px; right:15px; background:none; border:none; font-size:1.8rem; color:var(--color-text-secondary, #94a3b8); cursor:pointer; transition:0.2s;">&times;</button>
                    <div id="modal-template-injection-zone"></div>
                </div>
            </div>
        `;

        // 3. Inyectamos el contenido de tu Template
        const injectionZone = modalContainer.querySelector('#modal-template-injection-zone');
        injectionZone.appendChild(template.content.cloneNode(true));

        // 4. Lógica para cerrar la ventana
        const closeModal = () => { modalContainer.innerHTML = ''; };
        modalContainer.querySelector('.modal-close-btn').addEventListener('click', closeModal);
        modalContainer.querySelector('.modal-overlay').addEventListener('click', (e) => {
            if (e.target.classList.contains('modal-overlay')) closeModal();
        });
    },

    async handleConnectSubmit(e) {
        e.preventDefault();
        const btn = e.target?.closest?.('#bsky-oauth-start-btn') || document.getElementById('bsky-oauth-start-btn');
        if (!btn || btn.disabled) return;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Redirigiendo...';

        try {
            const redirectUri = window.location.origin + window.location.pathname;
            const { data, error } = await App.supabase.functions.invoke('bsky-oauth-init', {
                body: { redirect_uri: redirectUri }
            });

            if (error) throw error;
            if (data?.auth_url) {
                window.location.href = data.auth_url;
            }
        } catch (error) {
            console.error("Error iniciando OAuth:", error);
            alert("No se pudo iniciar la conexión segura.");
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-brands fa-bluesky"></i> Autorizar con Bluesky';
        }
    }
};

// Objeto para manejar el encabezado
const Header = {
    init(user) {
        const el = document.getElementById('user-name-header');
        // Usa display_name si existe, si no, usa nombre completo o email.
        const nombre = user.display_name || user.full_name || 'Investigador';
        if (el) el.textContent = `Panel de ${nombre}`;
    }
};

// Hidratación contextual del Bento Summary Header y Sidebar Footer
const DashboardWorkspace = {
    hydrate(profile, projectsCount) {
        const displayName = profile.display_name || profile.full_name || 'Investigador';
        const username = (profile.username || '').trim();
        const seed = encodeURIComponent(username || profile.id || 'ept');
        const avatarUrl = profile.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;
        const publicHref = username ? `/@${username}` : '/';

        // Sidebar footer & public link
        const avatarEl = document.getElementById('sidebar-user-avatar');
        const nameEl = document.getElementById('sidebar-user-name');
        const handleEl = document.getElementById('sidebar-user-handle');
        const publicSidebarLink = document.getElementById('sidebar-public-profile-link');

        if (avatarEl) avatarEl.src = avatarUrl;
        if (nameEl) nameEl.textContent = displayName;
        if (handleEl) handleEl.textContent = username ? `@${username}` : 'Completar perfil';
        if (publicSidebarLink) {
            publicSidebarLink.href = publicHref;
            publicSidebarLink.title = username ? `Ver perfil público (@${username})` : 'Ver sitio público';
        }

        // Bento Summary Header pills
        const projectsCountEl = document.getElementById('dashboard-projects-count');
        if (projectsCountEl) projectsCountEl.textContent = String(projectsCount || 0);

        const publicPill = document.getElementById('dashboard-public-pill');
        if (publicPill) {
            publicPill.href = publicHref;
            publicPill.innerHTML = username
                ? `<i class="fa-solid fa-globe"></i> /@${username}`
                : '<i class="fa-solid fa-globe"></i> Sitio público';
        }

        const orcidPill = document.getElementById('dashboard-orcid-pill');
        if (orcidPill) {
            const orcidId = (profile.orcid || profile.orcid_id || '').trim();
            if (orcidId) {
                orcidPill.className = 'ept-badge ept-badge--success';
                orcidPill.innerHTML = `<i class="fa-brands fa-orcid"></i> ORCID ${orcidId}`;
            } else {
                orcidPill.className = 'ept-badge ept-badge--warning';
                orcidPill.innerHTML = '<i class="fa-brands fa-orcid"></i> ORCID sin vincular';
            }
        }
    },

    syncSidebarAria() {
        const toggleBtn = document.getElementById('mobile-sidebar-toggle');
        const sidebar = document.getElementById('dashboard-sidebar');
        if (!toggleBtn || !sidebar) return;
        const isMobile = window.matchMedia('(max-width: 1024px)').matches;
        if (isMobile) {
            toggleBtn.setAttribute('aria-expanded', sidebar.classList.contains('is-open') ? 'true' : 'false');
        } else {
            toggleBtn.setAttribute('aria-expanded', document.body.classList.contains('ept-ws-collapsed') ? 'false' : 'true');
        }
    },

    closeMobileSidebar() {
        const sidebar = document.getElementById('dashboard-sidebar');
        const backdrop = document.getElementById('sidebar-backdrop');
        if (sidebar) sidebar.classList.remove('is-open');
        if (backdrop) backdrop.classList.remove('is-open');
        document.body.classList.remove('ept-ws-drawer-open');
        this.syncSidebarAria();
    },

    toggleMobileSidebar() {
        const sidebar = document.getElementById('dashboard-sidebar');
        const backdrop = document.getElementById('sidebar-backdrop');
        if (!sidebar) return;

        const isMobile = window.matchMedia('(max-width: 1024px)').matches;
        if (!isMobile) {
            // Escritorio (>1024px): colapsar/expandir Sidebar suavemente SIN backdrop
            this.closeMobileSidebar();
            document.body.classList.toggle('ept-ws-collapsed');
            this.syncSidebarAria();
            return;
        }

        // Móvil y Tablet (<=1024px): abrir/cerrar como drawer sobre backdrop desenfocado
        const willOpen = !sidebar.classList.contains('is-open');
        sidebar.classList.toggle('is-open', willOpen);
        if (backdrop) backdrop.classList.toggle('is-open', willOpen);
        document.body.classList.toggle('ept-ws-drawer-open', willOpen);
        this.syncSidebarAria();
    }
};

// Limpieza de drawer/backdrop al cruzar 1024px y tecla Escape
(() => {
    const mobileMq = window.matchMedia('(max-width: 1024px)');
    const handleViewportChange = () => DashboardWorkspace.closeMobileSidebar();
    if (typeof mobileMq.addEventListener === 'function') {
        mobileMq.addEventListener('change', handleViewportChange);
    } else if (typeof mobileMq.addListener === 'function') {
        mobileMq.addListener(handleViewportChange);
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') DashboardWorkspace.closeMobileSidebar();
    });
    document.addEventListener('DOMContentLoaded', () => DashboardWorkspace.syncSidebarAria());
})();

// ==========================================
// TEMA Y EVENTOS GLOBALES
// ==========================================
const applyTheme = (theme) => {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark-theme", isDark);
    document.body.classList.toggle("dark-theme", isDark);
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    const themeIcon = document.querySelector('#theme-switcher-dashboard i');
    if (themeIcon) {
        themeIcon.className = `fa-solid ${isDark ? "fa-sun" : "fa-moon"}`;
    }
};

const toggleTheme = () => {
    const newTheme = document.body.classList.contains("dark-theme") ? "light" : "dark";
    localStorage.setItem("theme", newTheme);
    applyTheme(newTheme);
};

// Cerrar modales al hacer clic fuera
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay-container')) {
        UI.closeAllModals();
    }
    // Switcher de tema
    if (e.target.closest('#theme-switcher-dashboard')) {
        toggleTheme();
    }
});

// Inicialización del Dashboard (Esperamos un poco para que main.js termine de cargar Supabase)
document.addEventListener('DOMContentLoaded', () => {
    // TEMA AUTOMÁTICO: Revisa si el usuario ya eligió un tema. 
    // Si no, detecta si su Windows/Mac está en Modo Oscuro.
    let savedTheme = localStorage.getItem("theme");
    if (!savedTheme) {
        savedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    
    applyTheme(savedTheme);
    setTimeout(() => { App.init(); }, 150);
});

// Añadir esta función dentro de App o al final del archivo dashboard-main.js
async function checkForBlueskyCallback() {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const state = urlParams.get('state');

    if (code && state) {
        // Limpiamos la URL de inmediato para una experiencia limpia
        window.history.replaceState({}, document.title, window.location.pathname);
        
        if (window.showToast) window.showToast("⏳ Finalizando conexión con Bluesky...");

        try {
            const { data, error } = await App.supabase.functions.invoke('bsky-oauth-callback', {
                body: { 
                    code: code, 
                    state: state, 
                    redirect_uri: window.location.origin + window.location.pathname 
                }
            });

            if (error) throw error;
            if (window.showToast) window.showToast(`✅ ¡Cuenta conectada como @${data.handle}!`);
            
            // Actualizamos la interfaz
            await BlueskyIntegration.checkStatus();
        } catch (error) {
            console.error("Error en callback de Bluesky:", error);
            alert("Hubo un problema al autorizar tu cuenta. Por favor, intenta de nuevo.");
        }
    }
}

// DELEGACIÓN DE EVENTOS GLOBAL PARA EL DASHBOARD
document.addEventListener('click', (e) => {
    // 1. Detectar clic en el botón de conectar Bluesky (incluso si se acaba de crear)
    if (e.target.id === 'open-bsky-modal' || e.target.closest('#open-bsky-modal')) {
        console.log("Abriendo modal de Bluesky...");
        BlueskyIntegration.openConnectModal();
    }
    
    // 2. Detectar clic en el botón de autorizar dentro del modal
    if (e.target.id === 'bsky-oauth-start-btn' || e.target.closest('#bsky-oauth-start-btn')) {
        BlueskyIntegration.handleConnectSubmit(e);
    }

    // 3. Drawer móvil del sidebar
    if (e.target.closest('#mobile-sidebar-toggle')) {
        DashboardWorkspace.toggleMobileSidebar();
    }
    if (e.target.closest('#mobile-sidebar-close') || e.target.id === 'sidebar-backdrop') {
        DashboardWorkspace.closeMobileSidebar();
    }
    if (e.target.closest('#dashboard-sidebar .nav-link')) {
        DashboardWorkspace.closeMobileSidebar();
    }

    // 4. Accesos rápidos del Bento Header hacia secciones del Dashboard
    const quickBtn = e.target.closest('[data-quick-section]');
    if (quickBtn) {
        const targetSection = quickBtn.dataset.quickSection;
        const navLink = document.querySelector(`.nav-link[data-section="${targetSection}"]`);
        if (navLink) navLink.click();
    }
});