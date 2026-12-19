/**
 * =========================================================================
 * Script Principal de la Aplicación (main.js) - VERSIÓN 3.2 UNIFICADA
 * - Mantiene la inicialización segura de Supabase para evitar errores.
 * - Integra el Menú Móvil Inteligente (Dashboard/Perfil para usuarios logueados).
 * - Mantiene Banner PWA y Notificaciones en tiempo real.
 * =========================================================================
 */
document.addEventListener('DOMContentLoaded', () => {

    const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';

    // Función que se ejecutará solo cuando la librería de Supabase esté lista
    const initializeApp = () => {
        // Se crea el cliente de Supabase y se asigna a la ventana global
        window.supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        console.log("main.js: Supabase client creado y disponible globalmente.");

        // --- Selección de elementos del DOM ---
        const themeSwitcherDesktop = document.getElementById('theme-switcher-desktop');
        const themeSwitcherMobile = document.getElementById('theme-switcher-mobile');
        const userView = document.getElementById('user-view');
        const guestView = document.getElementById('guest-view');
        const avatarLink = document.getElementById('user-avatar-link');
        const logoutBtn = document.getElementById('logout-btn-header');
        const loginMenuTrigger = document.getElementById('login-menu-trigger');
        const loginPopover = document.getElementById('login-popover');
        const liveIconDesktop = document.getElementById('nav-live-desktop');

        // --- INICIO: LÓGICA DE NOTIFICACIONES EN TIEMPO REAL ---
        const notificationsIcon = document.getElementById('notifications-bell-icon');
        const notificationsModal = document.createElement('div');
        notificationsModal.className = 'notifications-modal';
        document.body.appendChild(notificationsModal);

        const showNotificationAlert = () => {
            if (notificationsIcon) {
                notificationsIcon.classList.add('has-notifications');
            }
        };

        const openNotificationsModal = async () => {
            if (!window.supabaseClient) return;

            notificationsIcon.classList.remove('has-notifications');
            notificationsModal.innerHTML = '<div class="notifications-content"><p>Cargando...</p></div>';
            notificationsModal.classList.add('is-visible');

            const { data, error } = await window.supabaseClient
                .from('notifications')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(5);

            if (error || !data || data.length === 0) {
                notificationsModal.innerHTML = '<div class="notifications-content"><p>No hay notificaciones nuevas.</p></div>';
                return;
            }

            localStorage.setItem('lastSeenNotificationTimestamp', data[0].created_at);

            const notificationsHTML = data.map(notif => {
                const timeAgo = new Date(notif.created_at).toLocaleString('es-ES');
                return `
                    <a href="${notif.link || '#'}" class="notification-item">
                        <p>${notif.message}</p>
                        <span>${timeAgo}</span>
                    </a>
                `;
            }).join('');

            notificationsModal.innerHTML = `
                <div class="notifications-content">
                    <h3>Últimas Novedades</h3>
                    ${notificationsHTML}
                </div>
            `;
        };  

        const checkForUnreadNotifications = async () => {
            if (!window.supabaseClient) return;

            const { data: latestNotification, error } = await window.supabaseClient
                .from('notifications')
                .select('created_at')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (error || !latestNotification) return;

            const lastSeenTimestamp = localStorage.getItem('lastSeenNotificationTimestamp');

            if (!lastSeenTimestamp || new Date(latestNotification.created_at) > new Date(lastSeenTimestamp)) {
                showNotificationAlert();
            }
        };

        notificationsIcon?.addEventListener('click', (e) => {
            e.preventDefault();
            openNotificationsModal();
        });

        document.addEventListener('click', (e) => {
            if (notificationsModal && !notificationsModal.contains(e.target)) {
                // Comprobamos de forma segura si el icono existe en esta página
                const isIconClick = notificationsIcon ? notificationsIcon.contains(e.target) : false;
                if (!isIconClick) {
                    notificationsModal.classList.remove('is-visible');
                }
            }
        });

        window.supabaseClient
            .channel('public:notifications')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, payload => {
                console.log('¡Nueva notificación recibida!', payload.new);
                showNotificationAlert();
            })
            .subscribe();
        // --- FIN: LÓGICA DE NOTIFICACIONES ---

        // =========================================================================
        // LÓGICA DEL MENÚ MÓVIL INTELIGENTE (PWA)
        // =========================================================================
        const updateMobileMenuForUser = (user, profileData) => {
            const authSection = document.getElementById('mobile-auth-section');
            if (!authSection) return;

            if (user) {
                // El usuario ESTÁ logueado
                const avatar = profileData?.avatar_url || user.user_metadata?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(user.id || 'user')}`;
                const name = profileData?.display_name || user.user_metadata?.full_name || 'Investigador';
                
                authSection.innerHTML = `
                    <div style="padding: 10px 16px; display: flex; align-items: center; gap: 15px; margin-bottom: 10px; background: rgba(183, 42, 30, 0.05); border-radius: 12px; border: 1px solid rgba(183, 42, 30, 0.1);">
                        <img src="${avatar}" style="width: 45px; height: 45px; border-radius: 50%; object-fit: cover; border: 2px solid var(--color-surface);">
                        <div>
                            <p style="margin: 0; font-weight: bold; font-size: 1rem; color: var(--color-text-primary); line-height: 1.2;">${name}</p>
                            <span style="font-size: 0.75rem; color: var(--color-accent); font-weight: 600;"><i class="fa-solid fa-circle-check"></i> Cuenta Activa</span>
                        </div>
                    </div>
                    
                    <a href="/inv/dashboard.html" class="mobile-more-menu__item" style="color: var(--color-primary);">
                        <i class="fa-solid fa-chart-line"></i><span>Mi Panel (Dashboard)</span>
                    </a>
                    <a href="/inv/profile.html" class="mobile-more-menu__item" style="color: var(--color-primary);">
                        <i class="fa-solid fa-user-pen"></i><span>Editar Mi Perfil</span>
                    </a>
                    <button id="mobile-logout-btn" class="mobile-more-menu__item" style="color: #ef4444; width: 100%; text-align: left; background: none; border: none; font-family: inherit; font-size: 1rem; cursor: pointer;">
                        <i class="fa-solid fa-right-from-bracket"></i><span>Cerrar Sesión</span>
                    </button>
                    <hr>
                `;

                // Lógica de logout móvil
                document.getElementById('mobile-logout-btn')?.addEventListener('click', async (e) => {
                    e.preventDefault();
                    await window.supabaseClient.auth.signOut();
                    window.location.href = '/'; 
                });

            } else {
                // El usuario NO ESTÁ logueado (Restauramos vista de invitado)
                authSection.innerHTML = `
                    <a href="#" data-provider="google" class="mobile-more-menu__item login-provider-btn"><i class="fa-brands fa-google"></i><span>Iniciar con Google</span></a>
                    <a href="#" data-provider="github" class="mobile-more-menu__item login-provider-btn"><i class="fa-brands fa-github"></i><span>Iniciar con GitHub</span></a>
                    <a href="#" data-provider="orcid" class="mobile-more-menu__item login-provider-btn"><i class="fa-brands fa-orcid" style="color: var(--ept-orcid);"></i><span>Iniciar con ORCID</span></a>
                    <a href="#" class="mobile-more-menu__item trigger-login-modal"><i class="fa-regular fa-envelope"></i><span>Acceder con correo</span></a>
                    <hr>
                `;
            }
        };

        // --- Modal de Acceso Unificado (Google, GitHub, ORCID y Correo) ---
        const upgradeLoginModal = () => {
            const modalBody = document.querySelector('#login-modal-overlay .modal-content');
            if (!modalBody || modalBody.dataset.eptAuthUpgraded === 'true') return;
            modalBody.dataset.eptAuthUpgraded = 'true';

            modalBody.innerHTML = `
                <p>Usa tu cuenta preferida para continuar. Al iniciar sesión podrás acceder a tu panel de investigador, validar tu ORCID y reclamar tus publicaciones DOI.</p>
                <div class="login-options">
                    <a href="#" class="login-provider-btn" data-provider="google">
                        <i class="fa-brands fa-google"></i> Continuar con Google
                    </a>
                    <a href="#" class="login-provider-btn" data-provider="github">
                        <i class="fa-brands fa-github"></i> Continuar con GitHub
                    </a>
                    <a href="#" class="login-provider-btn login-provider-btn--orcid" data-provider="orcid">
                        <i class="fa-brands fa-orcid"></i> Continuar con ORCID
                    </a>
                </div>

                <div class="ept-auth-divider">o accede con tu correo</div>

                <div class="ept-auth-tabs" role="tablist">
                    <button type="button" class="ept-auth-tab is-active" data-auth-mode="signin">Iniciar sesión</button>
                    <button type="button" class="ept-auth-tab" data-auth-mode="signup">Crear cuenta</button>
                    <button type="button" class="ept-auth-tab" data-auth-mode="magic">Enlace mágico</button>
                </div>

                <form id="ept-email-auth-form" class="ept-auth-email-form">
                    <input type="text" id="ept-auth-name" placeholder="Nombre completo" style="display:none;">
                    <input type="email" id="ept-auth-email" required placeholder="tu-correo@universidad.edu" autocomplete="email">
                    <input type="password" id="ept-auth-password" placeholder="Contraseña (mín. 6 caracteres)" autocomplete="current-password">
                    <button type="button" id="ept-auth-forgot-btn" class="ept-auth-forgot-link">¿Olvidaste tu contraseña?</button>
                    <div id="ept-auth-feedback" class="ept-auth-feedback"></div>
                    <button type="submit" id="ept-auth-submit-btn" class="ept-btn ept-btn--primary" style="width:100%;">Iniciar sesión</button>
                </form>
            `;

            let authMode = 'signin';
            const form = modalBody.querySelector('#ept-email-auth-form');
            const nameInput = modalBody.querySelector('#ept-auth-name');
            const emailInput = modalBody.querySelector('#ept-auth-email');
            const passInput = modalBody.querySelector('#ept-auth-password');
            const forgotBtn = modalBody.querySelector('#ept-auth-forgot-btn');
            const submitBtn = modalBody.querySelector('#ept-auth-submit-btn');
            const feedbackEl = modalBody.querySelector('#ept-auth-feedback');

            const setFeedback = (msg, kind = '') => {
                if (!feedbackEl) return;
                feedbackEl.className = `ept-auth-feedback${kind ? ` ${kind}` : ''}`;
                feedbackEl.textContent = msg || '';
            };

            modalBody.querySelectorAll('.ept-auth-tab').forEach((tab) => {
                tab.addEventListener('click', () => {
                    modalBody.querySelectorAll('.ept-auth-tab').forEach((t) => t.classList.remove('is-active'));
                    tab.classList.add('is-active');
                    authMode = tab.dataset.authMode || 'signin';
                    setFeedback('');

                    if (authMode === 'signup') {
                        nameInput.style.display = 'block';
                        passInput.style.display = 'block';
                        passInput.required = true;
                        passInput.autocomplete = 'new-password';
                        forgotBtn.style.display = 'none';
                        submitBtn.textContent = 'Crear cuenta';
                    } else if (authMode === 'magic') {
                        nameInput.style.display = 'none';
                        passInput.style.display = 'none';
                        passInput.required = false;
                        forgotBtn.style.display = 'none';
                        submitBtn.textContent = 'Enviar enlace mágico';
                    } else {
                        nameInput.style.display = 'none';
                        passInput.style.display = 'block';
                        passInput.required = true;
                        passInput.autocomplete = 'current-password';
                        forgotBtn.style.display = 'inline-block';
                        submitBtn.textContent = 'Iniciar sesión';
                    }
                });
            });

            forgotBtn?.addEventListener('click', async () => {
                const email = emailInput?.value.trim() || '';
                if (!email) {
                    setFeedback('Escribe primero tu correo para enviarte el enlace de recuperación.', 'is-error');
                    return;
                }
                setFeedback('Enviando correo de recuperación...');
                try {
                    const { error } = await window.supabaseClient.auth.resetPasswordForEmail(email, {
                        redirectTo: `${window.location.origin}/inv/profile.html`,
                    });
                    if (error) throw error;
                    setFeedback('✅ Revisa tu correo para restablecer tu contraseña.', 'is-ok');
                } catch (err) {
                    setFeedback(err?.message || 'No se pudo enviar el correo de recuperación.', 'is-error');
                }
            });

            form?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = emailInput?.value.trim() || '';
                const password = passInput?.value || '';
                const fullName = nameInput?.value.trim() || '';
                if (!email) return;

                submitBtn.disabled = true;
                const origLabel = submitBtn.textContent;
                submitBtn.textContent = 'Procesando...';
                setFeedback('');

                try {
                    const redirectTo = window.location.pathname.startsWith('/i/')
                        ? window.location.href
                        : `${window.location.origin}/inv/profile.html`;

                    if (authMode === 'signup') {
                        if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
                        const { data, error } = await window.supabaseClient.auth.signUp({
                            email,
                            password,
                            options: {
                                emailRedirectTo: redirectTo,
                                data: fullName ? { full_name: fullName } : undefined,
                            },
                        });
                        if (error) throw error;
                        if (data?.session) {
                            setFeedback('✅ ¡Cuenta creada! Iniciando sesión...', 'is-ok');
                            setTimeout(() => { window.location.href = '/inv/profile.html'; }, 500);
                        } else {
                            setFeedback('✅ Revisa tu bandeja de entrada para confirmar tu correo.', 'is-ok');
                        }
                    } else if (authMode === 'magic') {
                        const { error } = await window.supabaseClient.auth.signInWithOtp({
                            email,
                            options: { emailRedirectTo: redirectTo },
                        });
                        if (error) throw error;
                        setFeedback('✅ Te enviamos un enlace mágico a tu correo.', 'is-ok');
                    } else {
                        const { error } = await window.supabaseClient.auth.signInWithPassword({ email, password });
                        if (error) throw error;
                        setFeedback('✅ Sesión iniciada. Redirigiendo...', 'is-ok');
                        document.getElementById('login-modal-overlay')?.classList.remove('is-visible');
                        const postLoginRedirect = sessionStorage.getItem('ept_post_login_redirect');
                        if (postLoginRedirect) {
                            sessionStorage.removeItem('ept_post_login_redirect');
                            window.location.href = postLoginRedirect;
                        } else if (document.body.hasAttribute('data-auth-gate-wall') && document.body.classList.contains('ept-auth-denied')) {
                            window.location.reload();
                        } else if (!window.location.pathname.startsWith('/inv/')) {
                            window.location.href = '/inv/profile.html';
                        }
                    }
                } catch (err) {
                    setFeedback(err?.message || 'No se pudo completar el acceso.', 'is-error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.textContent = origLabel;
                }
            });
        };

        upgradeLoginModal();

        // Helper seguro para abrir el modal de acceso (sin depender de #login-modal-trigger)
        const openLoginModal = () => {
            const modalOverlay = document.getElementById('login-modal-overlay');
            if (modalOverlay) {
                modalOverlay.classList.add('is-visible');
                return;
            }
            document.getElementById('login-modal-trigger')?.click();
        };
        window.openLoginModal = openLoginModal;

        // --- Funciones de UI Principales ---
        const showUserUI = async (user) => {
            const guestView = document.getElementById('guest-view');
            const userView = document.getElementById('user-view');
            if (guestView) guestView.style.display = 'none';
            if (userView) userView.style.display = 'flex';

            const dropdownContainer = document.getElementById('create-dropdown-container');
            if (dropdownContainer && document.body.classList.contains('ept-public-page')) {
                dropdownContainer.style.display = 'inline-flex';
            }

            // 1. Renderizar Avatar en la cabecera de PC
            const avatarBtn = document.getElementById('user-avatar-link');
            if (avatarBtn && user) {
                const avatarUrl = user.user_metadata?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(user.id || 'user')}`;
                avatarBtn.innerHTML = `<img src="${avatarUrl}" alt="Perfil">`;
            }

            // 2. Traer info del Perfil para Gamificación y Menú Móvil
            try {
                const { data: profile } = await window.supabaseClient
                    .from('profiles')
                    .select('orcid, display_name, avatar_url, username')
                    .eq('id', user.id)
                    .single();

                if (avatarBtn && profile?.avatar_url) {
                    avatarBtn.innerHTML = `<img src="${profile.avatar_url}" alt="Perfil">`;
                }

                const publicProfileLink = document.getElementById('header-public-profile-link');
                if (publicProfileLink && profile?.username) {
                    publicProfileLink.href = `/@${encodeURIComponent(profile.username)}`;
                }

                // Actualiza el menú móvil inteligentemente
                updateMobileMenuForUser(user, profile);

                const btnCreate = document.getElementById('btn-global-create');
                const createIcon = document.getElementById('create-icon');

                if (btnCreate && dropdownContainer) {
                    if (profile && profile.orcid && profile.orcid !== '0000') {
                        // ROL: AUTOR (Desbloqueado)
                        btnCreate.classList.remove('create-locked');
                        btnCreate.classList.add('create-unlocked');
                        if (createIcon) createIcon.className = 'fa-solid fa-circle-plus';
                        btnCreate.onclick = null;
                        dropdownContainer.style.pointerEvents = 'auto';
                    } else {
                        // ROL: USUARIO/PARTICIPANTE (Bloqueado)
                        dropdownContainer.style.pointerEvents = 'none';
                        btnCreate.style.pointerEvents = 'auto';
                        btnCreate.onclick = () => showToast("💡 Solo autores con ORCID validado pueden crear contenido. Ve a tu perfil para activarlo.");
                    }
                }
            } catch (e) { console.error("Error validando perfil:", e); }
        };

        const showGuestUI = () => {
            const guestView = document.getElementById('guest-view');
            const userView = document.getElementById('user-view');
            if (userView) userView.style.display = 'none';
            if (guestView) guestView.style.display = 'flex';

            // Limpia el menú móvil
            updateMobileMenuForUser(null, null);

            const btnCreate = document.getElementById('btn-global-create');
            const dropdownContainer = document.getElementById('create-dropdown-container');

            if (dropdownContainer && document.body.classList.contains('ept-public-page')) {
                dropdownContainer.style.display = 'none';
                return;
            }

            if (btnCreate && dropdownContainer) {
                dropdownContainer.style.pointerEvents = 'none';
                btnCreate.style.pointerEvents = 'auto';
                btnCreate.onclick = () => {
                    showToast("🔑 Inicia sesión para comenzar a crear contenido.");
                    setTimeout(openLoginModal, 1200);
                };
            }
        };

        // MULTI-TRIGGER GLOBAL PARA EL MODAL DE ACCESO
        document.addEventListener('click', (e) => {
            if (e.target.closest('.trigger-login-modal')) {
                e.preventDefault();
                openLoginModal();
            }
        });

        // --- Desplegable accesible de Revista en el Header ---
        const closeAllNavDropdowns = (exceptEl = null) => {
            document.querySelectorAll('.ept-nav-dropdown.is-open').forEach((dd) => {
                if (dd === exceptEl) return;
                dd.classList.remove('is-open');
                dd.querySelector('.ept-nav-dropdown-trigger')?.setAttribute('aria-expanded', 'false');
            });
        };

        document.addEventListener('click', (e) => {
            const trigger = e.target.closest('.ept-nav-dropdown-trigger');
            if (trigger) {
                e.preventDefault();
                e.stopPropagation();
                const dd = trigger.closest('.ept-nav-dropdown');
                if (!dd) return;
                const willOpen = !dd.classList.contains('is-open');
                closeAllNavDropdowns(dd);
                dd.classList.toggle('is-open', willOpen);
                trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
                return;
            }
            if (!e.target.closest('.ept-nav-dropdown')) {
                closeAllNavDropdowns();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeAllNavDropdowns();
            }
        });

        // --- CTA Inteligente: "Publicar en Repositorio" ---
        document.addEventListener('click', async (e) => {
            const cta = e.target.closest('.js-publish-repositorio-cta');
            if (!cta) return;
            e.preventDefault();
            const targetUrl = cta.getAttribute('href') || '/inv/profile.html#tab-proyectos';
            try {
                const { data: { session } } = await window.supabaseClient.auth.getSession();
                if (session?.user) {
                    window.location.href = targetUrl;
                } else {
                    sessionStorage.setItem('ept_post_login_redirect', targetUrl);
                    openLoginModal();
                }
            } catch {
                sessionStorage.setItem('ept_post_login_redirect', targetUrl);
                openLoginModal();
            }
        });

        // FUNCIÓN PARA LA NOTIFICACIÓN FLOTANTE (TOAST)
        let globalToastTimer = null;
        window.showToast = (msg, durationMs = 3800) => {
            const toast = document.getElementById('global-toast');
            if (!toast) return;
            if (globalToastTimer) clearTimeout(globalToastTimer);
            toast.innerHTML = msg;
            toast.classList.remove('toast-hidden');
            toast.onclick = () => toast.classList.add('toast-hidden');
            globalToastTimer = setTimeout(() => {
                toast.classList.add('toast-hidden');
                globalToastTimer = null;
            }, durationMs);
        };
        
        const applyTheme = (theme) => {
            const isDark = theme === "dark";
            document.documentElement.classList.toggle("dark-theme", isDark);
            document.body.classList.toggle("dark-theme", isDark);
            document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
            const iconClass = isDark ? "fa-sun" : "fa-moon";
            const desktopIcon = themeSwitcherDesktop?.querySelector('i');
            const mobileIcon = themeSwitcherMobile?.querySelector('i');
            if (desktopIcon) desktopIcon.className = `fa-solid ${iconClass}`;
            if (mobileIcon) mobileIcon.className = `fa-solid ${iconClass}`;
        };
        
        const toggleTheme = () => {
            const newTheme = document.body.classList.contains("dark-theme") ? "light" : "dark";
            localStorage.setItem("theme", newTheme);
            applyTheme(newTheme);
        };
        
        const handleOAuthLogin = async (provider) => {
            const pendingTarget = sessionStorage.getItem('ept_post_login_redirect');
            const redirectTo = pendingTarget
                ? `${window.location.origin}${pendingTarget.startsWith('/') ? pendingTarget : '/' + pendingTarget}`
                : `${window.location.origin}/inv/profile.html`;
            if (provider === 'orcid') {
                const ORCID_CLIENT_ID = 'APP-U2XLNHUBU73BN0VY';
                const nonce = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
                const state = `orcid_login:${nonce}`;
                sessionStorage.setItem('orcid_login_state', state);
                if (!window.location.pathname.startsWith('/inv/')) {
                    sessionStorage.setItem('orcid_login_return_to', pendingTarget ? redirectTo : window.location.href);
                }
                const redirectUri = `${window.location.origin}/inv/profile.html`;
                const authUrl = `https://orcid.org/oauth/authorize?client_id=${ORCID_CLIENT_ID}&response_type=code&scope=/authenticate&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
                window.location.href = authUrl;
                return;
            }
            if (pendingTarget) sessionStorage.removeItem('ept_post_login_redirect');
            await window.supabaseClient.auth.signInWithOAuth({ provider, options: { redirectTo } });
        };
        window.startAuthProvider = handleOAuthLogin;

        const runAuthorClaimCheck = async (user) => {
            if (!user?.id || !window.supabaseClient) return null;
            const pendingToken = sessionStorage.getItem('pending_doi_token') || null;
            const sessionFlag = `ept_claim_checked_${user.id}`;
            if (!pendingToken && sessionStorage.getItem(sessionFlag)) return null;

            try {
                const { data, error } = await window.supabaseClient.rpc('claim_pending_author_records', {
                    p_token: pendingToken,
                });
                if (error) return null;
                sessionStorage.setItem(sessionFlag, '1');
                if (pendingToken) sessionStorage.removeItem('pending_doi_token');

                const pubCount = Number(data?.claimed_publications || 0);
                const invCount = Number(data?.claimed_invitations || 0);
                if (pubCount > 0 || invCount > 0) {
                    sessionStorage.setItem('ept_recent_claim', JSON.stringify(data));
                    if (window.showToast) {
                        window.showToast(`🎉 Se vincularon ${pubCount || invCount} publicación(es) DOI a tu perfil de investigador.`, 6000);
                    }
                }
                return data;
            } catch (err) {
                console.warn('[main.js] No se pudo verificar reclamo de autoría:', err);
                return null;
            }
        };
        window.runAuthorClaimCheck = runAuthorClaimCheck;

        const promptOrcidEmailCompletion = (orcid, name, proof) => {
            return new Promise((resolve) => {
                const backdrop = document.createElement('div');
                backdrop.style.cssText = 'position:fixed;inset:0;z-index:2200;background:rgba(15,16,18,0.72);display:flex;align-items:center;justify-content:center;padding:16px;';
                backdrop.innerHTML = `
                    <div style="width:100%;max-width:440px;background:var(--ept-surface,#fff);color:var(--ept-text,#141413);border:1px solid var(--ept-border-strong,#ccc);border-radius:16px;padding:1.4rem;box-shadow:0 20px 44px rgba(0,0,0,0.35);">
                        <h3 style="margin:0 0 0.45rem;font-family:var(--ept-font-serif,Georgia,serif);">Completa tu acceso con ORCID</h3>
                        <p style="margin:0 0 1rem;font-size:0.88rem;color:var(--ept-text-secondary,#4a4845);">
                            Tu ORCID <strong>${orcid}</strong> no tiene un correo público visible. Ingresa el correo con el que deseas activar tu cuenta en Epistecnología.
                        </p>
                        <form id="orcid-email-prompt-form" style="display:flex;flex-direction:column;gap:0.75rem;">
                            <input type="email" id="orcid-email-override-input" required placeholder="tu-correo@universidad.edu" style="padding:0.7rem 0.85rem;border:1px solid var(--ept-border-strong,#ccc);border-radius:8px;background:var(--ept-bg,#faf8f5);color:var(--ept-text,#141413);font-size:0.92rem;">
                            <div id="orcid-email-prompt-err" style="font-size:0.82rem;color:#dc2626;"></div>
                            <button type="submit" id="orcid-email-prompt-btn" class="ept-btn ept-btn--primary" style="width:100%;">Continuar con ORCID</button>
                        </form>
                    </div>
                `;
                document.body.appendChild(backdrop);

                const form = backdrop.querySelector('#orcid-email-prompt-form');
                form?.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const email = backdrop.querySelector('#orcid-email-override-input')?.value.trim();
                    const errEl = backdrop.querySelector('#orcid-email-prompt-err');
                    const btn = backdrop.querySelector('#orcid-email-prompt-btn');
                    if (!email) return;
                    btn.disabled = true;
                    btn.textContent = 'Validando...';
                    try {
                        const { data, error } = await window.supabaseClient.functions.invoke('orcid-auth-login', {
                            body: {
                                orcid_session_proof: proof,
                                email_override: email,
                                pending_doi_token: sessionStorage.getItem('pending_doi_token') || null,
                            },
                        });
                        if (error || data?.error || !data?.hashed_token) {
                            throw new Error(data?.error || error?.message || 'No se pudo completar el acceso.');
                        }
                        backdrop.remove();
                        resolve(data);
                    } catch (err) {
                        if (errEl) errEl.textContent = err?.message || 'Error al continuar.';
                        btn.disabled = false;
                        btn.textContent = 'Continuar con ORCID';
                    }
                });
            });
        };

        const handleOrcidLoginCallback = async () => {
            const params = new URLSearchParams(window.location.search);
            const code = params.get('code');
            const state = params.get('state') || '';
            if (!code || !state.startsWith('orcid_login:')) return false;

            window.__eptOrcidLoginInProgress = true;
            window.history.replaceState({}, document.title, window.location.pathname);
            if (window.showToast) window.showToast('⏳ Validando acceso con ORCID...');

            try {
                const { data, error } = await window.supabaseClient.functions.invoke('orcid-auth-login', {
                    body: {
                        authorization_code: code,
                        redirect_uri: `${window.location.origin}${window.location.pathname}`,
                        pending_doi_token: sessionStorage.getItem('pending_doi_token') || null,
                    },
                });
                if (error || data?.error) throw new Error(data?.error || error?.message || 'Error autenticando con ORCID.');

                let finalData = data;
                if (data?.needs_email && data?.orcid_session_proof) {
                    finalData = await promptOrcidEmailCompletion(data.orcid, data.name, data.orcid_session_proof);
                }

                if (!finalData?.hashed_token) throw new Error('No se recibió token de sesión de ORCID.');

                const { data: verifyData, error: verifyErr } = await window.supabaseClient.auth.verifyOtp({
                    token_hash: finalData.hashed_token,
                    type: 'magiclink',
                });
                if (verifyErr) throw verifyErr;

                const userObj = verifyData?.user || verifyData?.session?.user;
                if (userObj) await runAuthorClaimCheck(userObj);
                sessionStorage.removeItem('orcid_login_state');
                sessionStorage.setItem('ept_auto_sync_orcid', '1');
                if (window.showToast) window.showToast('✅ Sesión iniciada con ORCID.');
                window.dispatchEvent(new CustomEvent('eptOrcidLoginDone', { detail: { ok: true } }));
                return true;
            } catch (err) {
                console.error('[main.js] Error en callback orcid_login:', err);
                if (window.showToast) window.showToast(`❌ ${err?.message || 'No se pudo iniciar sesión con ORCID.'}`, 6000);
                window.dispatchEvent(new CustomEvent('eptOrcidLoginDone', { detail: { ok: false, error: err?.message } }));
                return false;
            } finally {
                window.__eptOrcidLoginInProgress = false;
            }
        };

        // --- Asignación de eventos ---
        if (themeSwitcherDesktop) themeSwitcherDesktop.addEventListener("click", toggleTheme);
        if (themeSwitcherMobile) themeSwitcherMobile.addEventListener("click", toggleTheme);
        if (logoutBtn) logoutBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            await window.supabaseClient.auth.signOut();
        });
        
        const loginModalTrigger = document.getElementById('login-modal-trigger');
        const loginModalOverlay = document.getElementById('login-modal-overlay');
        const loginModalCloseBtn = document.getElementById('login-modal-close-btn');

        loginModalTrigger?.addEventListener('click', () => { loginModalOverlay?.classList.add('is-visible'); });
        loginModalCloseBtn?.addEventListener('click', () => { loginModalOverlay?.classList.remove('is-visible'); });
        loginModalOverlay?.addEventListener('click', (e) => {
            if (e.target === loginModalOverlay) loginModalOverlay.classList.remove('is-visible');
        });

        // --- Lógica para el menú móvil de "Más Opciones" ---
        const mobileMoreBtn = document.getElementById('mobile-more-btn');
        const mobileMoreMenu = document.getElementById('mobile-more-menu');
        const mobileMoreMenuClose = document.getElementById('mobile-more-menu-close');
        const overlay = document.getElementById('overlay');

        const openMobileMenu = (e) => {
            if (e) e.preventDefault(); 
            mobileMoreMenu?.classList.add('is-visible');
            overlay?.classList.add('is-visible');
            document.body.style.overflow = 'hidden'; 
        };

        const closeMobileMenu = () => {
            mobileMoreMenu?.classList.remove('is-visible');
            overlay?.classList.remove('is-visible');
            document.body.style.overflow = '';
        };

        mobileMoreBtn?.addEventListener('click', openMobileMenu);
        mobileMoreMenuClose?.addEventListener('click', closeMobileMenu);
        overlay?.addEventListener('click', closeMobileMenu);
        
        // Cierre automático al tocar enlaces dentro del menú
        mobileMoreMenu?.querySelectorAll('a, button').forEach(el => {
            el.addEventListener('click', (e) => {
                // No cerramos si tocan los inputs de login, el evento delegado lo maneja
                if (!e.target.closest('.login-provider-btn')) {
                    closeMobileMenu();
                }
            });
        });

        // Evento delegado Global para Login Social (Incluso en el menú móvil dinámico)
        document.body.addEventListener('click', (e) => {
            const providerBtn = e.target.closest('.login-provider-btn');
            if (providerBtn && providerBtn.dataset.provider) {
                e.preventDefault();
                handleOAuthLogin(providerBtn.dataset.provider);
            }
        });

        // --- Inicialización ---
        const savedTheme = localStorage.getItem('theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        applyTheme(savedTheme);
        if (liveIconDesktop) liveIconDesktop.classList.add("is-live");

        // Lanzamos el callback ORCID login antes de escuchar redirecciones
        const orcidLoginPromise = handleOrcidLoginCallback();

        window.supabaseClient.auth.onAuthStateChange(async (_event, session) => {
             if (session?.user) {
                showUserUI(session.user);
                await runAuthorClaimCheck(session.user);

                const pendingToken = sessionStorage.getItem('invitation_token');
                if (pendingToken) {
                    try {
                        await window.supabaseClient.functions.invoke('accept-invitation', {
                            body: { token: pendingToken },
                        });
                        sessionStorage.removeItem('invitation_token');
                    } catch (error) {
                        sessionStorage.removeItem('invitation_token');
                    }
                }
            } else {
                showGuestUI();
                if (
                    window.location.pathname.startsWith('/inv/') &&
                    !window.__eptOrcidLoginInProgress &&
                    !document.body.hasAttribute('data-auth-gate-wall')
                ) {
                    const pendingOrcidCallback = new URLSearchParams(window.location.search).get('state')?.startsWith('orcid_login:');
                    if (!pendingOrcidCallback) {
                        window.location.href = '/';
                    }
                }
            }
        });

        (async () => {
            await orcidLoginPromise;
            const { data: { session } } = await window.supabaseClient.auth.getSession();
            if (session?.user) {
                showUserUI(session.user);
                await runAuthorClaimCheck(session.user);
            } else {
                showGuestUI();
            }
            checkForUnreadNotifications();
        })();

        // --- Lógica de Comunidad ---
        const handleCommunityClick = async (event) => {
            event.preventDefault();
            const communityUrl = event.currentTarget.dataset.url;
            const { data: { session } } = await window.supabaseClient.auth.getSession();

            if (session) {
                window.open(communityUrl, '_blank');
            } else {
                openLoginModal();
            }
        };

        document.getElementById('community-btn-desktop')?.addEventListener('click', handleCommunityClick);
        document.getElementById('community-btn-mobile')?.addEventListener('click', handleCommunityClick);

        // --- Parámetros URL (Invitación y Login Directo) ---
        const urlParams = new URLSearchParams(window.location.search);
        const invitationToken = urlParams.get('invitation_token');
        const authAction = urlParams.get('auth');

        if (invitationToken) {
            sessionStorage.setItem('invitation_token', invitationToken);
            window.history.replaceState({}, document.title, window.location.pathname);
            openLoginModal();
        } else if (authAction === 'open') {
            openLoginModal();
            window.history.replaceState({}, document.title, window.location.pathname);
        }

        document.dispatchEvent(new CustomEvent('mainReady'));
        console.log("main.js: Evento 'mainReady' disparado. Base unificada y lista.");
    };

    // Verificador de carga de Supabase
    const checkSupabase = setInterval(() => {
        if (window.supabase) {
            clearInterval(checkSupabase);
            initializeApp();
        }
    }, 100);
});

// ==========================================
// CONTROL DEL MENÚ MÓVIL PWA
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    const mobileToggleBtn = document.getElementById('mobile-menu-toggle-btn');
    const mobileMoreMenu = document.getElementById('mobile-more-menu');
    const mobileCloseBtn = document.getElementById('mobile-more-menu-close');

    if (mobileToggleBtn && mobileMoreMenu) {
        mobileToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            mobileMoreMenu.classList.add('is-visible');
        });
    }

    if (mobileCloseBtn && mobileMoreMenu) {
        mobileCloseBtn.addEventListener('click', (e) => {
            e.preventDefault();
            mobileMoreMenu.classList.remove('is-visible');
        });
    }

    if (mobileMoreMenu) {
        mobileMoreMenu.addEventListener('click', (e) => {
            if (e.target === mobileMoreMenu) {
                mobileMoreMenu.classList.remove('is-visible');
            }
        });
    }
});

// ==========================================
// INSTALACIÓN MANUAL DE PWA (Con opción de cerrar)
// ==========================================
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    
    // Si ya corre instalada como PWA o el usuario lo cerró en esta sesión, no lo mostramos
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalone || sessionStorage.getItem('pwa-banner-dismissed') === 'true') {
        return;
    }
    
    if (!document.getElementById('pwa-install-banner')) {
        const banner = document.createElement('div');
        banner.id = 'pwa-install-banner';
        banner.innerHTML = `
            <div style="position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%); background: var(--ept-surface, var(--color-surface, #ffffff)); border: 1px solid var(--ept-border-strong, var(--color-border, #cfc8bc)); padding: 10px 14px; border-radius: 999px; box-shadow: 0 12px 28px rgba(0,0,0,0.18); z-index: 1050; display: flex; align-items: center; justify-content: space-between; width: 92%; max-width: 390px; gap: 10px;">
                
                <div style="display: flex; align-items: center; gap: 10px; flex-grow: 1; overflow: hidden;">
                    <img src="https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png" alt="Epistecnología" style="width: 32px; height: 32px; border-radius: 8px; object-fit: cover; flex-shrink: 0;">
                    <div style="text-align: left; line-height: 1.2; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">
                        <p style="margin: 0; font-weight: 700; font-size: 0.88rem; color: var(--ept-text, var(--color-text-primary, #141413));">Instalar App</p>
                        <p style="margin: 0; font-size: 0.74rem; color: var(--ept-text-secondary, var(--color-text-secondary, #4a4845));">Acceso rápido EPT</p>
                    </div>
                </div>
                
                <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                    <button id="btn-install-pwa" style="background: var(--ept-accent, var(--color-accent, #b72a1e)); color: #ffffff; border: none; padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 0.82rem; cursor: pointer; transition: 0.2s;">Instalar</button>
                    <button id="btn-close-pwa-banner" style="background: transparent; border: none; color: var(--ept-text-secondary, var(--color-text-secondary, #4a4845)); font-size: 1.15rem; cursor: pointer; padding: 4px; display: flex; align-items: center; justify-content: center;" aria-label="Cerrar"><i class="fa-solid fa-xmark"></i></button>
                </div>
                
            </div>
        `;
        document.body.appendChild(banner);

        // Evento para el botón de instalar
        document.getElementById('btn-install-pwa').addEventListener('click', async () => {
            banner.style.display = 'none';
            deferredPrompt.prompt(); 
            const { outcome } = await deferredPrompt.userChoice;
            deferredPrompt = null;
        });

        // Evento para el botón de cerrar (X)
        document.getElementById('btn-close-pwa-banner').addEventListener('click', () => {
            banner.style.display = 'none';
            // Guardamos en memoria que el usuario lo cerró para no molestarlo más
            sessionStorage.setItem('pwa-banner-dismissed', 'true');
        });
    }
});