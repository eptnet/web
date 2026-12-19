// =============================================================================
// Directorio Editorial de Investigadores — Epistecnología (/inv/js/directorio.js)
// =============================================================================

(function () {
    'use strict';

    let allProfiles = [];
    let currentFilter = 'all';
    let initialized = false;

    const CLASSIFICATION_META = {
        scientific: { label: 'Autor Científico', cls: 'researcher-classification-badge--scientific', icon: 'fa-solid fa-flask' },
        cultural: { label: 'Autor Cultural', cls: 'researcher-classification-badge--cultural', icon: 'fa-solid fa-landmark' },
        both: { label: 'Científico y Cultural', cls: 'researcher-classification-badge--both', icon: 'fa-solid fa-atom' },
    };

    const grid = document.getElementById('directory-grid');
    const searchInput = document.getElementById('search-input');
    const countEl = document.getElementById('directory-count');
    const rolePills = document.querySelectorAll('.category-pill');

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeOrcid(rawOrcid) {
        if (!rawOrcid) return '';
        const cleaned = String(rawOrcid).replace(/^https?:\/\/orcid\.org\//i, '').trim();
        if (!cleaned || cleaned === '0000') return '';
        return cleaned;
    }

    async function loadDirectory() {
        if (!grid) return;

        try {
            const client = window.supabaseClient;
            if (!client) throw new Error('Supabase Client no inicializado');

            const { data: profiles, error } = await client.rpc('get_curated_directory_authors');

            if (error) throw error;

            allProfiles = (Array.isArray(profiles) ? profiles : [])
                .filter((p) => p && p.display_name && p.display_name.trim() !== '');
            renderGrid(allProfiles);
        } catch (err) {
            console.error('[Directorio] Error cargando perfiles:', err);
            grid.innerHTML = `
                <div class="directory-state-box">
                    <i class="fa-solid fa-triangle-exclamation"></i>
                    <p>No se pudo cargar el directorio en este momento. Intenta recargar la página.</p>
                </div>
            `;
        }
    }

    function renderGrid(profilesList) {
        if (!grid) return;

        if (countEl) {
            countEl.textContent = String(profilesList.length);
        }

        if (!profilesList || profilesList.length === 0) {
            grid.innerHTML = `
                <div class="directory-state-box">
                    <i class="fa-solid fa-user-slash"></i>
                    <p>No se encontraron investigadores que coincidan con tu búsqueda.</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = profilesList.map((profile) => {
            const safeName = escapeHtml(profile.display_name || 'Investigador');
            const rawUsername = (profile.username || '').trim();
            const safeHandle = rawUsername ? `@${escapeHtml(rawUsername)}` : '';
            const profileUrl = rawUsername
                ? `/@${encodeURIComponent(rawUsername)}`
                : `/inv/profile.html?id=${encodeURIComponent(profile.id)}`;

            const seed = encodeURIComponent(rawUsername || profile.display_name || profile.id || 'ept');
            const avatar = escapeHtml(profile.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${seed}`);
            const roleBadge = escapeHtml(profile.role || 'Miembro');

            const rawBio = (profile.bio_short || profile.bio || '').trim();
            const safeBio = escapeHtml(rawBio || 'Investigador y colaborador de la red de divulgación científica y cultural Epistecnología.');

            const cleanOrcid = normalizeOrcid(profile.orcid);
            const orcidHtml = cleanOrcid
                ? `<a href="https://orcid.org/${encodeURIComponent(cleanOrcid)}" target="_blank" rel="noopener noreferrer" class="researcher-orcid-badge" title="Ver registro oficial en ORCID">
                       <i class="fa-brands fa-orcid"></i> ${escapeHtml(cleanOrcid)}
                   </a>`
                : `<span class="researcher-orcid-badge researcher-orcid-badge--empty">
                       <i class="fa-solid fa-user-check"></i> Miembro EPT
                   </span>`;

            const isVerifiedEpt = profile.is_verified_ept === true;
            const worksCount = Number(profile.ept_works_count || 0);
            const verifiedCheckHtml = isVerifiedEpt
                ? `<i class="fa-solid fa-circle-check ept-verified-check" title="Autor Verificado Epistecnología (${worksCount} obra${worksCount === 1 ? '' : 's'} publicada${worksCount === 1 ? '' : 's'})" aria-label="Autor Verificado Epistecnología"></i>`
                : '';

            const classMeta = CLASSIFICATION_META[profile.author_classification] || null;
            const classificationHtml = classMeta
                ? `<span class="researcher-classification-badge ${classMeta.cls}"><i class="${classMeta.icon}" aria-hidden="true"></i> ${escapeHtml(classMeta.label)}</span>`
                : '';
            const verifiedPillHtml = isVerifiedEpt
                ? `<span class="ept-verified-pill" title="Ha publicado obras o DOI verificados en Epistecnología"><i class="fa-solid fa-certificate" aria-hidden="true"></i> Verificado EPT${worksCount > 0 ? ` · ${worksCount}` : ''}</span>`
                : '';

            return `
                <article class="researcher-card">
                    <div class="researcher-card__top">
                        <a href="${profileUrl}" class="researcher-avatar-link" aria-label="Ver perfil de ${safeName}">
                            <img src="${avatar}" alt="${safeName}" class="researcher-avatar" loading="lazy" onerror="this.src='https://api.dicebear.com/9.x/shapes/svg?seed=${seed}'">
                        </a>
                        <div class="researcher-card__identity">
                            <div class="researcher-badges-row">
                                <span class="researcher-role">${roleBadge}</span>
                                ${classificationHtml}
                                ${verifiedPillHtml}
                            </div>
                            <h2 class="researcher-name">
                                <a href="${profileUrl}">${safeName}</a>${verifiedCheckHtml}
                            </h2>
                            ${safeHandle ? `<span class="researcher-handle">${safeHandle}</span>` : ''}
                        </div>
                    </div>

                    <p class="researcher-bio">${safeBio}</p>

                    <div class="researcher-card__meta">
                        ${orcidHtml}
                        <a href="${profileUrl}" class="researcher-profile-link">
                            Ver perfil <i class="fa-solid fa-arrow-right"></i>
                        </a>
                    </div>
                </article>
            `;
        }).join('');
    }

    function filterProfiles() {
        const term = (searchInput?.value || '').toLowerCase().trim();

        const filtered = allProfiles.filter((profile) => {
            const classLabel = CLASSIFICATION_META[profile.author_classification]?.label || '';
            const nameMatch = (profile.display_name || '').toLowerCase().includes(term);
            const bioShortMatch = (profile.bio_short || '').toLowerCase().includes(term);
            const bioMatch = (profile.bio || '').toLowerCase().includes(term);
            const userMatch = (profile.username || '').toLowerCase().includes(term);
            const orcidMatch = (profile.orcid || '').toLowerCase().includes(term);
            const classMatch = classLabel.toLowerCase().includes(term);
            const textMatch = !term || nameMatch || bioShortMatch || bioMatch || userMatch || orcidMatch || classMatch;

            let filterMatch = true;
            if (currentFilter === 'verified') {
                filterMatch = profile.is_verified_ept === true;
            } else if (currentFilter === 'scientific') {
                filterMatch = profile.author_classification === 'scientific' || profile.author_classification === 'both';
            } else if (currentFilter === 'cultural') {
                filterMatch = profile.author_classification === 'cultural' || profile.author_classification === 'both';
            } else if (currentFilter === 'orcid') {
                filterMatch = Boolean(normalizeOrcid(profile.orcid));
            }

            return textMatch && filterMatch;
        });

        filtered.sort((a, b) => {
            const av = a.is_verified_ept === true ? 1 : 0;
            const bv = b.is_verified_ept === true ? 1 : 0;
            if (bv !== av) return bv - av;
            const aw = Number(a.ept_works_count || 0);
            const bw = Number(b.ept_works_count || 0);
            if (bw !== aw) return bw - aw;
            return String(a.display_name || '').localeCompare(String(b.display_name || ''), 'es');
        });

        renderGrid(filtered);
    }

    if (searchInput) {
        searchInput.addEventListener('input', filterProfiles);
    }

    rolePills.forEach((pill) => {
        pill.addEventListener('click', () => {
            rolePills.forEach((p) => p.classList.remove('active'));
            pill.classList.add('active');
            currentFilter = pill.dataset.filter || 'all';
            filterProfiles();
        });
    });

    function revealDirectoryGated(showContent) {
        const loader = document.getElementById('directory-auth-loader');
        const wall = document.getElementById('directory-auth-wall');
        const gated = document.querySelectorAll('.ept-auth-gated');

        if (loader) loader.style.display = 'none';
        if (showContent) {
            if (wall) wall.style.display = 'none';
            gated.forEach((el) => el.classList.add('is-revealed'));
            document.body.classList.remove('ept-auth-denied');
            document.body.classList.add('ept-auth-ready');
        } else {
            gated.forEach((el) => el.classList.remove('is-revealed'));
            if (wall) wall.style.display = 'block';
            document.body.classList.remove('ept-auth-ready');
            document.body.classList.add('ept-auth-denied');
        }
    }

    async function enforceSessionAndLoad(client) {
        try {
            const { data: { session } } = await client.auth.getSession();
            if (!session?.user) {
                revealDirectoryGated(false);
                return;
            }
            revealDirectoryGated(true);
            await loadDirectory();
        } catch (err) {
            console.error('[Directorio] Error verificando sesión:', err);
            revealDirectoryGated(false);
        }
    }

    function bootstrap() {
        if (initialized) return;
        const client = window.supabaseClient;
        if (!client) return;
        initialized = true;

        enforceSessionAndLoad(client);

        client.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
                revealDirectoryGated(true);
                if (allProfiles.length === 0) {
                    loadDirectory();
                }
            } else {
                allProfiles = [];
                if (grid) grid.innerHTML = '';
                revealDirectoryGated(false);
            }
        });
    }

    document.addEventListener('mainReady', bootstrap);
    document.addEventListener('DOMContentLoaded', () => {
        bootstrap();
        setTimeout(() => {
            if (!initialized && window.supabaseClient) bootstrap();
        }, 600);
    });
})();
