// =============================================================================
// Workspace Shell Unificado — Epistecnología (/inv/js/workspace-nav.js)
// - Sincroniza el tema claro/oscuro en todo el ecosistema autenticado
// - Monta el Workspace Shell (Sidebar izquierda + Topbar minimalista) idéntico
//   al diseño oficial de /inv/dashboard.html en todas las vistas autenticadas:
//     * mode="expanded": Sidebar fija en escritorio (>1024px) y drawer en móvil
//       (inv/profile.html)
//     * mode="drawer": Topbar minimalista + Sidebar overlay plegable al pulsar [≡]
//       (editores enfocados: editor, microsite-editor, event-editor,
//        configurar-sesion, gen-imagen, podcast-studio, nooc-editor)
// - En /inv/dashboard.html solo sincroniza el tema y deja intacto su Shell nativo
// =============================================================================

(function (global) {
    'use strict';

    const LOGO_URL = 'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png';
    const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';

    const PAGE_CONFIG = {
        '/inv/profile.html':           { key: 'profile',           title: 'Mi Perfil',             mode: 'expanded', darkOnly: false, ctaHref: '/inv/dashboard.html', ctaLabel: 'Ir al Dashboard',     ctaIcon: 'fa-solid fa-table-columns' },
        '/inv/editor.html':            { key: 'editor',            title: 'Estudio de Creación',   mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html', ctaLabel: 'Volver al Dashboard', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/microsite-editor.html':  { key: 'microsite-editor',  title: 'Editor de Microsite',   mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html', ctaLabel: 'Volver al Dashboard', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/event-editor.html':      { key: 'event-editor',      title: 'Editor de Evento',      mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html?section=events-section', ctaLabel: 'Volver a Eventos', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/configurar-sesion.html': { key: 'configurar-sesion', title: 'Configurar Sesión Live', mode: 'drawer',  darkOnly: false, ctaHref: '/inv/dashboard.html?section=studio-section', ctaLabel: 'Volver a Sesiones', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/gen-imagen.html':        { key: 'gen-imagen',        title: 'Estudio Visual IA',     mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html', ctaLabel: 'Volver al Dashboard', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/podcast-studio.html':    { key: 'podcast-studio',    title: 'Estudio de Podcast',    mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html', ctaLabel: 'Volver al Dashboard', ctaIcon: 'fa-solid fa-arrow-left' },
        '/inv/sala-de-control.html':   { key: 'sala-de-control',   title: 'Sala de Control Live',  mode: 'drawer',   darkOnly: false, defaultTheme: 'dark', themeStorageKey: 'ept_control_room_theme', ctaHref: '/inv/dashboard.html?section=studio-section', ctaLabel: 'Volver a Sesiones', ctaIcon: 'fa-solid fa-arrow-left' },
        '/edu/nooc-editor.html':       { key: 'nooc-editor',       title: 'Constructor de NOOC',   mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html?section=courses-section', ctaLabel: 'Volver a Cursos', ctaIcon: 'fa-solid fa-arrow-left' },
        '/edu/course-analytics.html':  { key: 'course-analytics',  title: 'Analíticas del Curso',  mode: 'drawer',   darkOnly: false, ctaHref: '/inv/dashboard.html?section=courses-section', ctaLabel: 'Volver a Cursos', ctaIcon: 'fa-solid fa-arrow-left' },
    };

    const SIDEBAR_GROUPS = [
        {
            label: 'Mi Espacio',
            items: [
                { key: 'dashboard', label: 'Dashboard',           href: '/inv/dashboard.html',                        icon: 'fa-solid fa-table-columns' },
                { key: 'profile',   label: 'Mi Perfil',           href: '/inv/profile.html',                          icon: 'fa-solid fa-id-card', badgeAttr: 'data-ws-inbox-badge="true"' },
                { key: 'studio',    label: 'Sesiones Live',       href: '/inv/dashboard.html?section=studio-section', icon: 'fa-solid fa-podcast' },
                { key: 'events',    label: 'Eventos',             href: '/inv/dashboard.html?section=events-section', icon: 'fa-solid fa-calendar-day' },
                { key: 'courses',   label: 'Cursos NOOC',         href: '/inv/dashboard.html?section=courses-section', icon: 'fa-solid fa-graduation-cap' },
                { key: 'editor',    label: 'Estudio de Creación', href: '/inv/editor.html',                           icon: 'fa-solid fa-pen-nib' },
            ],
        },
        {
            label: 'Herramientas',
            items: [
                { key: 'gen-imagen',     label: 'Estudio Visual IA',  href: '/inv/gen-imagen.html',     icon: 'fa-solid fa-wand-magic-sparkles' },
                { key: 'podcast-studio', label: 'Estudio de Podcast', href: '/inv/podcast-studio.html', icon: 'fa-solid fa-microphone-lines' },
            ],
        },
        {
            label: 'Ecosistema',
            items: [
                { key: 'comunidad',  label: 'Comunidad',         href: '/comunidad.html',      icon: 'fa-solid fa-users' },
                { key: 'edu',        label: 'Campus EDU',        href: '/edu/index.html',      icon: 'fa-solid fa-book-open-reader' },
                { key: 'directorio', label: 'Directorio',        href: '/inv/directorio.html', icon: 'fa-solid fa-address-book' },
                { key: 'public',     label: 'Ver sitio público', href: '/',                    icon: 'fa-solid fa-arrow-up-right-from-square', external: true, isPublicLink: true },
            ],
        },
        {
            label: 'Administración',
            adminOnly: true,
            id: 'ept-ws-admin-group',
            items: [
                { key: 'admin-editorial', label: 'Mesa Editorial DOI', href: '/inv/dashboard.html?section=editorial-section', icon: 'fa-solid fa-fingerprint' },
                { key: 'admin-community', label: 'Comunidad Admin', href: '/inv/dashboard.html?section=community-section', icon: 'fa-solid fa-users-gear' },
                { key: 'admin-content',   label: 'Contenido Admin', href: '/inv/dashboard.html?section=content-section',   icon: 'fa-solid fa-photo-film' },
            ],
        },
    ];

    function resolvePageConfig(pathname) {
        const normalized = pathname.replace(/\/+$/, '');
        if (PAGE_CONFIG[normalized]) return PAGE_CONFIG[normalized];
        for (const [path, cfg] of Object.entries(PAGE_CONFIG)) {
            if (normalized.endsWith(path)) return cfg;
        }
        return {
            key: 'dashboard',
            title: 'Workspace',
            mode: 'drawer',
            darkOnly: false,
            ctaHref: '/inv/dashboard.html',
            ctaLabel: 'Volver al Dashboard',
            ctaIcon: 'fa-solid fa-arrow-left',
        };
    }

    function getThemePreference(cfg) {
        const storageKey = cfg && cfg.themeStorageKey ? cfg.themeStorageKey : 'theme';
        const saved = localStorage.getItem(storageKey);
        if (saved === 'dark' || saved === 'light') return saved;
        if (cfg && (cfg.defaultTheme === 'dark' || cfg.defaultTheme === 'light')) return cfg.defaultTheme;
        return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function syncThemeIcons(isDark) {
        document.querySelectorAll('.ept-ws-theme-icon').forEach((icon) => {
            icon.className = `ept-ws-theme-icon fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
        });
        const iconSelectors = [
            '#theme-switcher-dashboard i',
            '#theme-switcher-desktop i',
            '#theme-switcher-mobile i',
        ];
        iconSelectors.forEach((sel) => {
            const el = document.querySelector(sel);
            if (el) el.className = `fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
        });
        const studioBtn = document.getElementById('theme-switcher-studio');
        if (studioBtn) studioBtn.innerHTML = isDark ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    }

    function applyWorkspaceTheme(theme, forceDarkOnly) {
        if (forceDarkOnly) {
            document.documentElement.classList.add('dark-theme');
            document.body.classList.add('dark-theme');
            document.documentElement.setAttribute('data-theme', 'dark');
            syncThemeIcons(true);
            document.dispatchEvent(new CustomEvent('ept-theme-changed', { detail: { theme: 'dark' } }));
            return;
        }
        const isDark = theme === 'dark';
        document.documentElement.classList.toggle('dark-theme', isDark);
        document.body.classList.toggle('dark-theme', isDark);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        syncThemeIcons(isDark);
        document.dispatchEvent(new CustomEvent('ept-theme-changed', { detail: { theme: isDark ? 'dark' : 'light' } }));
    }

    function toggleWorkspaceTheme(cfg) {
        const activeCfg = cfg || resolvePageConfig(global.location.pathname || '');
        const storageKey = activeCfg && activeCfg.themeStorageKey ? activeCfg.themeStorageKey : 'theme';
        const next = document.body.classList.contains('dark-theme') ? 'light' : 'dark';
        localStorage.setItem(storageKey, next);
        applyWorkspaceTheme(next, false);
    }

    function getSupabase() {
        if (global.supabaseClient) return global.supabaseClient;
        if (global.App && global.App.supabase) return global.App.supabase;
        if (global.supabase && typeof global.supabase.createClient === 'function') {
            global.supabaseClient = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            return global.supabaseClient;
        }
        return null;
    }

    async function hydrateShellUser(sidebarEl) {
        const supabase = getSupabase();
        if (!supabase) return;

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) return;

            const { data: profile } = await supabase
                .from('profiles')
                .select('display_name, username, avatar_url, role, is_admin')
                .eq('id', session.user.id)
                .maybeSingle();

            const name = profile?.display_name || session.user.user_metadata?.full_name || 'Investigador';
            const username = profile?.username || '';
            const seed = encodeURIComponent(username || session.user.id);
            const avatar = profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;
            const isAdmin = profile?.is_admin === true || profile?.role === 'admin';

            const imgEl = sidebarEl.querySelector('#ept-ws-user-avatar');
            const nameEl = sidebarEl.querySelector('#ept-ws-user-name');
            const handleEl = sidebarEl.querySelector('#ept-ws-user-handle');

            if (imgEl) imgEl.src = avatar;
            if (nameEl) nameEl.textContent = name;
            if (handleEl) handleEl.textContent = username ? `@${username}` : 'Ver mi perfil';

            if (username) {
                const publicLink = sidebarEl.querySelector('[data-ws-public-link="true"]');
                if (publicLink) {
                    publicLink.href = `/@${encodeURIComponent(username)}`;
                    publicLink.title = `Ver sitio público (@${username})`;
                }
            }

            const adminGroup = sidebarEl.querySelector('#ept-ws-admin-group');
            if (adminGroup) {
                adminGroup.style.display = isAdmin ? 'flex' : 'none';
            }

            if (global.AuthorInbox && typeof global.AuthorInbox.getUnreadCount === 'function') {
                global.AuthorInbox.getUnreadCount(supabase, session.user.id);
            }
        } catch (err) {
            console.warn('[WorkspaceNav] No se pudo hidratar usuario:', err);
        }
    }

    function renderWorkspaceShell(pathname) {
        if (document.getElementById('ept-ws-sidebar')) return;

        const cfg = resolvePageConfig(pathname);
        const bodyMode = document.body.dataset.workspaceMode;
        const mode = (bodyMode === 'expanded' || bodyMode === 'drawer') ? bodyMode : cfg.mode;
        const title = document.body.dataset.workspaceTitle || cfg.title;
        const isDarkOnly = cfg.darkOnly;
        const darkClass = isDarkOnly ? ' ept-ws-shell--dark' : '';

        document.body.classList.add('ept-has-ws-shell', `ept-ws-mode-${mode}`);
        if (pathname.includes('podcast-studio')) {
            document.body.classList.add('podcast-studio-body');
        }

        // 1. Construir grupos de la Sidebar (1:1 con Dashboard)
        const navGroupsHtml = SIDEBAR_GROUPS.map((group) => {
            const hiddenStyle = group.adminOnly ? ' style="display:none;"' : '';
            const idAttr = group.id ? ` id="${group.id}"` : '';
            const linksHtml = group.items.map((item) => {
                const isActive = item.key === cfg.key;
                const activeClass = isActive ? ' is-active' : '';
                const targetAttrs = item.external ? ' target="_blank" rel="noopener noreferrer"' : '';
                const publicAttr = item.isPublicLink ? ' data-ws-public-link="true"' : '';
                const badgeHtml = item.badgeAttr ? ` <span class="ept-badge ept-badge--accent" ${item.badgeAttr} style="display:none;margin-left:auto;font-size:0.7rem;padding:1px 6px;">0</span>` : '';
                return `
                    <a href="${item.href}" class="ept-ws-link${activeClass}" title="${item.label}"${targetAttrs}${publicAttr}>
                        <i class="${item.icon}"></i>
                        <span>${item.label}</span>${badgeHtml}
                    </a>
                `;
            }).join('');

            return `
                <div class="ept-ws-group"${idAttr}${hiddenStyle}>
                    <span class="ept-ws-group__label">${group.label}</span>
                    ${linksHtml}
                </div>
            `;
        }).join('');

        // 2. Backdrop
        const backdrop = document.createElement('div');
        backdrop.id = 'ept-ws-backdrop';
        backdrop.className = 'ept-ws-backdrop';
        backdrop.setAttribute('aria-hidden', 'true');

        // 3. Sidebar
        const sidebar = document.createElement('aside');
        sidebar.id = 'ept-ws-sidebar';
        sidebar.className = `ept-ws-sidebar${darkClass}`;
        sidebar.setAttribute('aria-label', 'Navegación del espacio de trabajo');
        sidebar.innerHTML = `
            <div class="ept-ws-sidebar__header">
                <a href="/inv/dashboard.html" class="ept-ws-brand" title="Ir al Dashboard">
                    <img src="${LOGO_URL}" alt="Epistecnología">
                    <div class="ept-ws-brand__copy">
                        <span class="ept-ws-brand__name">Epistecnología</span>
                        <span class="ept-ws-brand__sub">Workspace</span>
                    </div>
                </a>
                <button type="button" id="ept-ws-close-btn" class="ept-ws-close-btn" aria-label="Cerrar menú lateral">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <nav class="ept-ws-nav">
                ${navGroupsHtml}
            </nav>

            <div class="ept-ws-sidebar__footer">
                <a href="/inv/profile.html" class="ept-ws-user-card" title="Ir a Mi Perfil">
                    <img id="ept-ws-user-avatar" src="https://api.dicebear.com/9.x/shapes/svg?seed=ept" alt="Avatar">
                    <div class="ept-ws-user-card__meta">
                        <strong id="ept-ws-user-name">Investigador</strong>
                        <span id="ept-ws-user-handle">Ver mi perfil</span>
                    </div>
                </a>
                <button type="button" id="ept-ws-logout-btn" class="ept-ws-link ept-ws-link--danger" title="Cerrar sesión">
                    <i class="fa-solid fa-right-from-bracket"></i>
                    <span>Cerrar sesión</span>
                </button>
            </div>
        `;

        // 4. Topbar minimalista
        const themeToggleHtml = isDarkOnly
            ? ''
            : `<button type="button" class="ept-ws-icon-btn" id="ept-ws-theme-btn" title="Cambiar tema claro / oscuro" aria-label="Cambiar tema">
                   <i class="ept-ws-theme-icon fa-solid fa-moon"></i>
               </button>`;

        const topbar = document.createElement('header');
        topbar.id = 'ept-ws-topbar';
        topbar.className = `ept-ws-topbar${darkClass}`;
        topbar.innerHTML = `
            <div class="ept-ws-topbar__left">
                <button type="button" id="ept-ws-menu-btn" class="ept-ws-menu-btn" aria-label="Abrir menú del Workspace" aria-expanded="false">
                    <i class="fa-solid fa-bars"></i>
                </button>
                <h1 class="ept-ws-topbar__title">${title}</h1>
            </div>
            <div class="ept-ws-topbar__right">
                <a href="${cfg.ctaHref}" class="ept-ws-pill-btn" title="${cfg.ctaLabel}">
                    <i class="${cfg.ctaIcon}"></i>
                    <span>${cfg.ctaLabel}</span>
                </a>
                ${themeToggleHtml}
            </div>
        `;

        // Insertar al inicio del body en orden limpio: backdrop, sidebar, topbar
        document.body.insertAdjacentElement('afterbegin', topbar);
        document.body.insertAdjacentElement('afterbegin', sidebar);
        document.body.insertAdjacentElement('afterbegin', backdrop);

        // Ajustar cabeceras sticky internas en editores para que no se solapen con la topbar
        const internalStickies = document.querySelectorAll('.editor-main-header, .studio-header, .builder-header');
        internalStickies.forEach((el) => {
            if (getComputedStyle(el).position === 'sticky') {
                el.style.top = 'var(--ept-ws-topbar-h)';
            }
        });

        // Control unificado de Sidebar / Drawer (Escritorio >1024px vs Móvil/Tablet <=1024px)
        const menuBtn = topbar.querySelector('#ept-ws-menu-btn');
        const closeBtn = sidebar.querySelector('#ept-ws-close-btn');
        const mobileMq = global.matchMedia('(max-width: 1024px)');

        const isDrawerContext = () => mode === 'drawer' || mobileMq.matches;

        const syncAriaExpanded = () => {
            if (!menuBtn) return;
            if (isDrawerContext()) {
                menuBtn.setAttribute('aria-expanded', sidebar.classList.contains('is-open') ? 'true' : 'false');
            } else {
                menuBtn.setAttribute('aria-expanded', document.body.classList.contains('ept-ws-collapsed') ? 'false' : 'true');
            }
        };

        const setDrawerOpen = (open) => {
            sidebar.classList.toggle('is-open', open);
            backdrop.classList.toggle('is-open', open);
            document.body.classList.toggle('ept-ws-drawer-open', open);
            syncAriaExpanded();
        };

        const toggleSidebar = () => {
            if (isDrawerContext()) {
                setDrawerOpen(!sidebar.classList.contains('is-open'));
            } else {
                // Escritorio (>1024px) en modo expanded: colapsar/expandir suavemente SIN backdrop
                setDrawerOpen(false);
                document.body.classList.toggle('ept-ws-collapsed');
                syncAriaExpanded();
            }
        };

        menuBtn?.addEventListener('click', toggleSidebar);
        closeBtn?.addEventListener('click', () => setDrawerOpen(false));
        backdrop.addEventListener('click', () => setDrawerOpen(false));

        // Cerrar drawer automáticamente al elegir una opción en móvil/tablet o modo drawer
        sidebar.querySelectorAll('.ept-ws-link').forEach((link) => {
            link.addEventListener('click', () => {
                if (isDrawerContext()) setDrawerOpen(false);
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sidebar.classList.contains('is-open')) {
                setDrawerOpen(false);
            }
        });

        // Limpieza segura al cruzar el umbral de 1024px (evita backdrop atrapado)
        const handleViewportChange = () => {
            setDrawerOpen(false);
            syncAriaExpanded();
        };
        if (typeof mobileMq.addEventListener === 'function') {
            mobileMq.addEventListener('change', handleViewportChange);
        } else if (typeof mobileMq.addListener === 'function') {
            mobileMq.addListener(handleViewportChange);
        }

        syncAriaExpanded();

        // Tema claro / oscuro
        const themeBtn = topbar.querySelector('#ept-ws-theme-btn');
        themeBtn?.addEventListener('click', () => toggleWorkspaceTheme(cfg));

        // Cerrar sesión
        const logoutBtn = sidebar.querySelector('#ept-ws-logout-btn');
        logoutBtn?.addEventListener('click', async () => {
            const supabase = getSupabase();
            if (supabase) await supabase.auth.signOut();
            global.location.href = '/';
        });

        // Hidratar usuario + estado admin
        hydrateShellUser(sidebar);
        document.addEventListener('mainReady', () => hydrateShellUser(sidebar), { once: true });
    }

    function init() {
        const pathname = global.location.pathname || '';
        const isDashboard = pathname.includes('/inv/dashboard');
        const cfg = resolvePageConfig(pathname);

        // 1. Sincronizar tema claro/oscuro en páginas con soporte dual
        if (!isDashboard && cfg.darkOnly) {
            applyWorkspaceTheme('dark', true);
        } else {
            applyWorkspaceTheme(getThemePreference(cfg), false);
        }

        // 2. El Dashboard ya integra su propia Sidebar/Topbar oficial; en el resto inyectamos el Shell
        if (!isDashboard) {
            renderWorkspaceShell(pathname);
            if (!cfg.darkOnly) {
                syncThemeIcons(document.body.classList.contains('dark-theme'));
            }
        }
    }

    global.WorkspaceNav = {
        init,
        toggleTheme: toggleWorkspaceTheme,
        applyTheme: applyWorkspaceTheme,
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
