// =============================================================================
// Navegación Contextual Unificada — Epistecnología (/inv/js/workspace-nav.js)
// - Sincroniza el tema claro/oscuro en todo el ecosistema autenticado
// - Renderiza una barra contextual coherente en editores secundarios y vistas
//   conectando Dashboard, Mi Perfil, Estudio, Comunidad, Campus EDU y Sitio Público
// - En el Dashboard hidrata la información contextual sin duplicar cabeceras
// =============================================================================

(function (global) {
    'use strict';

    const LOGO_URL = 'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png';
    const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';

    const NAV_ITEMS = [
        { key: 'dashboard', label: 'Dashboard', href: '/inv/dashboard.html', icon: 'fa-solid fa-table-columns' },
        { key: 'profile',   label: 'Mi Perfil', href: '/inv/profile.html', icon: 'fa-solid fa-id-card' },
        { key: 'editor',    label: 'Estudio', href: '/inv/editor.html', icon: 'fa-solid fa-pen-nib' },
        { key: 'comunidad', label: 'Comunidad', href: '/comunidad.html', icon: 'fa-solid fa-users' },
        { key: 'edu',       label: 'Campus EDU', href: '/edu/index.html', icon: 'fa-solid fa-graduation-cap' },
        { key: 'public',    label: 'Ver sitio público', href: '/', icon: 'fa-solid fa-arrow-up-right-from-square', external: true, isPublicLink: true },
    ];

    const SECONDARY_EDITORS = new Set([
        '/inv/microsite-editor.html',
        '/inv/event-editor.html',
        '/inv/configurar-sesion.html',
        '/inv/gen-imagen.html',
        '/inv/editor.html',
        '/edu/nooc-editor.html',
    ]);

    const DARK_ONLY_PAGES = new Set([
        '/inv/event-editor.html',
        '/inv/configurar-sesion.html',
        '/inv/gen-imagen.html',
        '/edu/nooc-editor.html',
    ]);

    function detectActiveKey(pathname) {
        if (pathname.includes('/dashboard')) return 'dashboard';
        if (pathname.includes('/profile')) return 'profile';
        if (pathname.includes('/editor.html') || pathname.includes('/gen-imagen')) return 'editor';
        if (pathname.includes('/edu/')) return 'edu';
        if (pathname.includes('/comunidad')) return 'comunidad';
        return 'dashboard';
    }

    function getThemePreference() {
        const saved = localStorage.getItem('theme');
        if (saved === 'dark' || saved === 'light') return saved;
        return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function syncThemeIcons(isDark) {
        document.querySelectorAll('.ept-ws-theme-icon').forEach((icon) => {
            icon.className = `ept-ws-theme-icon fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
        });
        const iconSelectors = [
            '#theme-switcher-dashboard i',
            '#theme-switcher-desktop i',
            '#theme-switcher-mobile i'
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
            document.body.classList.add('dark-theme');
            syncThemeIcons(true);
            return;
        }
        const isDark = theme === 'dark';
        document.body.classList.toggle('dark-theme', isDark);
        syncThemeIcons(isDark);
    }

    function toggleWorkspaceTheme() {
        const next = document.body.classList.contains('dark-theme') ? 'light' : 'dark';
        localStorage.setItem('theme', next);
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

    async function hydrateUserChip(barEl) {
        const supabase = getSupabase();
        if (!supabase) return;

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) return;

            const { data: profile } = await supabase
                .from('profiles')
                .select('display_name, username, avatar_url')
                .eq('id', session.user.id)
                .maybeSingle();

            const name = profile?.display_name || session.user.user_metadata?.full_name || 'Investigador';
            const username = profile?.username || '';
            const seed = encodeURIComponent(username || session.user.id);
            const avatar = profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`;

            const userChip = barEl.querySelector('.ept-ws-bar__user');
            if (userChip) {
                const img = userChip.querySelector('img');
                const span = userChip.querySelector('span');
                if (img) img.src = avatar;
                if (span) span.textContent = name.split(' ')[0];
                userChip.style.display = 'inline-flex';
            }

            if (username) {
                const publicLink = barEl.querySelector('[data-ws-public-link="true"]');
                if (publicLink) {
                    publicLink.href = `/@${username}`;
                    publicLink.title = `Ver perfil público (@${username})`;
                }
            }
        } catch (err) {
            console.warn('[WorkspaceNav] No se pudo hidratar usuario:', err);
        }
    }

    function renderWorkspaceBar(pathname) {
        if (document.getElementById('ept-workspace-bar')) return;

        const isSecondary = SECONDARY_EDITORS.has(pathname);
        const isDarkOnly = DARK_ONLY_PAGES.has(pathname);
        const activeKey = detectActiveKey(pathname);

        const navLinksHtml = NAV_ITEMS.map((item) => {
            const activeClass = item.key === activeKey ? 'is-active' : '';
            const targetAttrs = item.external ? 'target="_blank" rel="noopener noreferrer"' : '';
            const publicAttr = item.isPublicLink ? 'data-ws-public-link="true"' : '';
            return `
                <a href="${item.href}" class="ept-ws-bar__link ${activeClass}" ${targetAttrs} ${publicAttr}>
                    <i class="${item.icon}"></i>
                    <span>${item.label}</span>
                </a>
            `;
        }).join('');

        const leftHtml = isSecondary
            ? `<a href="/inv/dashboard.html" class="ept-ws-bar__back" title="Volver al Dashboard">
                   <i class="fa-solid fa-arrow-left"></i>
                   <span>Volver al Dashboard</span>
               </a>`
            : `<a href="/inv/dashboard.html" class="ept-ws-bar__brand" title="Ir al Dashboard">
                   <img src="${LOGO_URL}" alt="Epistecnología">
                   <span>Epistecnología</span>
               </a>`;

        const themeToggleHtml = isDarkOnly
            ? ''
            : `<button type="button" class="ept-ws-bar__icon-btn" id="ept-ws-theme-btn" title="Cambiar tema claro / oscuro">
                   <i class="ept-ws-theme-icon fa-solid fa-moon"></i>
               </button>`;

        const bar = document.createElement('div');
        bar.id = 'ept-workspace-bar';
        bar.className = `ept-ws-bar${isDarkOnly ? ' ept-ws-bar--dark' : ''}`;
        bar.setAttribute('role', 'navigation');
        bar.setAttribute('aria-label', 'Navegación del espacio de trabajo');

        bar.innerHTML = `
            <div class="ept-ws-bar__left">${leftHtml}</div>
            <div class="ept-ws-bar__nav">${navLinksHtml}</div>
            <div class="ept-ws-bar__right">
                ${themeToggleHtml}
                <a href="/inv/profile.html" class="ept-ws-bar__user" style="display:none;" title="Ir a Mi Perfil">
                    <img src="https://api.dicebear.com/9.x/shapes/svg?seed=user" alt="Avatar">
                    <span>Perfil</span>
                </a>
                <button type="button" class="ept-ws-bar__icon-btn ept-ws-bar__icon-btn--danger" id="ept-ws-logout-btn" title="Cerrar sesión">
                    <i class="fa-solid fa-right-from-bracket"></i>
                </button>
            </div>
        `;

        document.body.insertAdjacentElement('afterbegin', bar);
        document.body.classList.add('ept-has-ws-bar');

        // Ajustar el top sticky de cabeceras internas si existen para que no se solapen
        const internalSticky = document.querySelector('.editor-main-header, .studio-header, .builder-header, .desktop-nav');
        if (internalSticky && getComputedStyle(internalSticky).position === 'sticky') {
            internalSticky.style.top = 'var(--ept-nav-height)';
        }

        const themeBtn = bar.querySelector('#ept-ws-theme-btn');
        if (themeBtn) {
            themeBtn.addEventListener('click', toggleWorkspaceTheme);
        }

        const logoutBtn = bar.querySelector('#ept-ws-logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', async () => {
                const supabase = getSupabase();
                if (supabase) await supabase.auth.signOut();
                global.location.href = '/';
            });
        }

        hydrateUserChip(bar);
    }

    function init() {
        const pathname = global.location.pathname || '';
        const isDashboard = pathname.includes('/inv/dashboard');
        const isDarkOnly = DARK_ONLY_PAGES.has(pathname);

        // 1. Sincronizar tema claro/oscuro en páginas con soporte dual
        if (!isDarkOnly) {
            applyWorkspaceTheme(getThemePreference(), false);
        }

        // 2. El Dashboard ya integra su propia sidebar/topbar unificada; en el resto inyectamos la barra contextual
        if (!isDashboard) {
            renderWorkspaceBar(pathname);
            if (!isDarkOnly) {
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
