// =============================================================================
// Catálogo Público DOI — Epistecnología (/js/doi.js)
// =============================================================================

(() => {
    'use strict';

    const TYPE_LABELS = {
        article: 'Artículo',
        divulgation: 'Divulgación',
        report: 'Informe',
        presentation: 'Ponencia',
        other: 'Recurso',
    };

    const ORIGIN_LABELS = {
        platform_editor: 'Revista Plataforma',
        substack_pdf: 'Edición en Revista',
        profile_direct: 'Depósito Directo',
        zenodo_sync: 'Archivo Zenodo',
    };

    const state = {
        publications: [],
        usernameByUserId: new Map(),
    };

    let htmlEntityDecoder = null;
    function decodeHtmlEntities(raw) {
        if (raw == null) return '';
        let str = String(raw);
        if (!str.includes('&')) return str.replace(/\u00A0/g, ' ');
        if (!htmlEntityDecoder && typeof document !== 'undefined') {
            htmlEntityDecoder = document.createElement('textarea');
        }
        if (htmlEntityDecoder) {
            for (let pass = 0; pass < 2; pass += 1) {
                htmlEntityDecoder.innerHTML = str;
                const next = htmlEntityDecoder.value;
                if (next === str) break;
                str = next;
                if (!str.includes('&')) break;
            }
        }
        return str.replace(/\u00A0/g, ' ');
    }

    function normalizeKeywords(rawKeywords) {
        const source = Array.isArray(rawKeywords)
            ? rawKeywords
            : (typeof rawKeywords === 'string' ? [rawKeywords] : []);
        const seen = new Set();
        const result = [];
        for (const entry of source) {
            const decoded = decodeHtmlEntities(entry);
            for (const part of decoded.split(/[;,]+/)) {
                const clean = part.replace(/\s+/g, ' ').trim();
                if (!clean) continue;
                const key = clean.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                result.push(clean);
            }
        }
        return result;
    }

    function escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeAttr(val) {
        return escapeHtml(val);
    }

    function safeHttpUrl(raw) {
        if (!raw) return '';
        try {
            const url = new URL(String(raw), window.location.origin);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
                return url.toString();
            }
        } catch {
            // Ignoramos URLs inválidas
        }
        return '';
    }

    function normalizeText(raw) {
        return String(raw || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
    }

    function getCoverToneIndex(seed) {
        const str = String(seed || 'ept-doi');
        let hash = 2166136261;
        for (let i = 0; i < str.length; i += 1) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0) % 6;
    }

    function getCoverFormatLabel(pub) {
        const assetUrl = String(pub?.zenodo_pdf_url || '').split('?')[0].toLowerCase();
        if (/\.(mp3|wav|ogg|m4a)$/.test(assetUrl)) return 'Audio';
        return TYPE_LABELS[pub?.publication_type] || 'Artículo';
    }

    function buildEditorialCoverInnerHtml(badgeLabel, title) {
        return `
            <div class="ept-editorial-cover__top">
                <span class="ept-editorial-cover__badge">${escapeHtml(badgeLabel || 'Artículo')}</span>
                <span class="ept-editorial-cover__stamp">Epistecnología · DOI</span>
            </div>
            <span class="ept-editorial-cover__title">${escapeHtml(title || 'Publicación')}</span>
        `;
    }

    function extractAuthors(pub) {
        if (Array.isArray(pub.authors) && pub.authors.length > 0) {
            return pub.authors.map((item) => {
                if (typeof item === 'string') return { name: item };
                return {
                    name: item?.name || 'Autor',
                    orcid: item?.orcid || '',
                    user_id: item?.user_id || null,
                    username: item?.username || '',
                };
            });
        }
        if (pub.primary_author_name) {
            return [{
                name: pub.primary_author_name,
                orcid: pub.primary_author_orcid || '',
                user_id: pub.primary_author_user_id || null,
            }];
        }
        return [{ name: 'Epistecnología' }];
    }

    function formatOrcidUrl(raw) {
        if (!raw) return '';
        const clean = String(raw).replace(/^https?:\/\/orcid\.org\//i, '').trim();
        if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(clean)) return '';
        return `https://orcid.org/${clean}`;
    }

    function populateYearFilter(publications) {
        const yearSelect = document.getElementById('doi-filter-year');
        if (!yearSelect) return;

        const years = Array.from(new Set(
            publications
                .map((p) => p.publication_year || (p.published_at ? new Date(p.published_at).getFullYear() : null))
                .filter((y) => Number.isFinite(y))
        )).sort((a, b) => b - a);

        yearSelect.innerHTML = '<option value="all">Todos los años</option>' +
            years.map((y) => `<option value="${escapeAttr(y)}">${escapeHtml(y)}</option>`).join('');
    }

    function renderCatalog() {
        const grid = document.getElementById('doi-catalog-grid');
        const emptyEl = document.getElementById('doi-empty-state');
        const countEl = document.getElementById('doi-results-count');
        if (!grid) return;

        const query = normalizeText(document.getElementById('doi-search-input')?.value || '');
        const typeFilter = document.getElementById('doi-filter-type')?.value || 'all';
        const originFilter = document.getElementById('doi-filter-origin')?.value || 'all';
        const yearFilter = document.getElementById('doi-filter-year')?.value || 'all';

        const filtered = state.publications.filter((pub) => {
            if (typeFilter !== 'all' && (pub.publication_type || 'article') !== typeFilter) return false;
            if (originFilter !== 'all' && pub.origin !== originFilter) return false;

            const pubYear = String(
                pub.publication_year || (pub.published_at ? new Date(pub.published_at).getFullYear() : '')
            );
            if (yearFilter !== 'all' && pubYear !== yearFilter) return false;

            if (query) {
                const authors = extractAuthors(pub).map((a) => a.name).join(' ');
                const keywords = Array.isArray(pub.keywords) ? pub.keywords.join(' ') : '';
                const haystack = normalizeText(`${pub.title || ''} ${pub.summary || ''} ${pub.doi || ''} ${authors} ${keywords}`);
                if (!haystack.includes(query)) return false;
            }

            return true;
        });

        if (countEl) {
            countEl.textContent = filtered.length === 1
                ? '1 publicación citable encontrada'
                : `${filtered.length} publicaciones citables encontradas`;
        }

        if (filtered.length === 0) {
            grid.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }

        if (emptyEl) emptyEl.style.display = 'none';

        const isStaticLocalPort = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '5500';

        grid.innerHTML = filtered.map((pub) => {
            const key = encodeURIComponent(pub.slug || pub.id);
            const detailUrl = isStaticLocalPort ? `/doi-articulo.html?slug=${key}` : `/doi/${key}`;
            const safeCover = safeHttpUrl(pub.cover_url);
            const typeLabel = TYPE_LABELS[pub.publication_type] || 'Artículo';
            const originLabel = ORIGIN_LABELS[pub.origin] || 'Revista';
            const year = pub.publication_year || (pub.published_at ? new Date(pub.published_at).getFullYear() : '');

            const authors = extractAuthors(pub);
            const leadAuthor = authors[0];
            const extraCount = authors.length > 1 ? ` +${authors.length - 1}` : '';
            const resolvedUsername = leadAuthor.username || (leadAuthor.user_id ? state.usernameByUserId.get(leadAuthor.user_id) : '') || (pub.primary_author_user_id ? state.usernameByUserId.get(pub.primary_author_user_id) : '');
            const orcidUrl = formatOrcidUrl(leadAuthor.orcid || pub.primary_author_orcid);

            const authorHtml = resolvedUsername
                ? `<a class="doi-author-link" href="/@${encodeURIComponent(resolvedUsername)}">${escapeHtml(leadAuthor.name)}${escapeHtml(extraCount)}</a>`
                : `<span><strong>${escapeHtml(leadAuthor.name)}${escapeHtml(extraCount)}</strong></span>`;

            const orcidHtml = orcidUrl
                ? `<a class="doi-orcid-mini" href="${escapeAttr(orcidUrl)}" target="_blank" rel="noopener noreferrer" title="Perfil ORCID verificado"><i class="fa-brands fa-orcid"></i></a>`
                : '';

            const toneIdx = getCoverToneIndex(pub.slug || pub.id || pub.title);
            const coverBadge = getCoverFormatLabel(pub);
            const mediaHtml = safeCover
                ? `<a href="${escapeAttr(detailUrl)}" class="doi-card-media-link" data-cover-tone="${toneIdx}" data-cover-badge="${escapeAttr(coverBadge)}" data-cover-title="${escapeAttr(pub.title || 'Publicación')}"><img src="${escapeAttr(safeCover)}" alt="${escapeAttr(pub.title || 'Publicación DOI')}" loading="lazy"></a>`
                : `<a href="${escapeAttr(detailUrl)}" class="ept-editorial-cover ept-cover-tone-${toneIdx}">${buildEditorialCoverInnerHtml(coverBadge, pub.title)}</a>`;

            const doiUrl = pub.doi ? `https://doi.org/${encodeURIComponent(pub.doi).replace(/%2F/g, '/')}` : '';

            return `
                <article class="doi-card">
                    <div class="doi-card-media">${mediaHtml}</div>
                    <div class="doi-card-body">
                        <div class="doi-card-badges">
                            <span class="doi-badge doi-badge--accent">${escapeHtml(typeLabel)}</span>
                            <span class="doi-badge">${escapeHtml(originLabel)}</span>
                            ${year ? `<span class="doi-badge">${escapeHtml(year)}</span>` : ''}
                        </div>
                        <h2 class="doi-card-title">
                            <a href="${escapeAttr(detailUrl)}">${escapeHtml(pub.title || 'Sin título')}</a>
                        </h2>
                        <p class="doi-card-summary">${escapeHtml(pub.summary || 'Publicación científica y cultural preservada en Zenodo (CERN).')}</p>
                        <div class="doi-card-authors">
                            <i class="fa-regular fa-user"></i>
                            ${authorHtml}
                            ${orcidHtml}
                        </div>
                    </div>
                    <div class="doi-card-footer">
                        ${doiUrl
                            ? `<a href="${escapeAttr(doiUrl)}" target="_blank" rel="noopener noreferrer" class="doi-pill-link" title="DOI oficial">${escapeHtml(pub.doi)}</a>`
                            : `<span class="doi-pill-link">En preservación</span>`
                        }
                        <a href="${escapeAttr(detailUrl)}" class="doi-read-link">
                            Abrir ficha <i class="fa-solid fa-arrow-right"></i>
                        </a>
                    </div>
                </article>
            `;
        }).join('');
    }

    async function loadCatalog() {
        const supabase = window.supabaseClient;
        const grid = document.getElementById('doi-catalog-grid');
        const countEl = document.getElementById('doi-results-count');
        if (!supabase) return;

        try {
            const { data, error } = await supabase
                .from('doi_publications')
                .select('id, slug, origin, title, summary, cover_url, publication_type, keywords, license, authors, primary_author_user_id, primary_author_name, primary_author_orcid, doi, zenodo_url, zenodo_pdf_url, substack_url, published_at, publication_year')
                .eq('status', 'published')
                .order('published_at', { ascending: false, nullsFirst: false })
                .order('created_at', { ascending: false });

            if (error) throw error;

            state.publications = (Array.isArray(data) ? data : []).map((pub) => ({
                ...pub,
                title: decodeHtmlEntities(pub.title || ''),
                summary: decodeHtmlEntities(pub.summary || ''),
                keywords: normalizeKeywords(pub.keywords),
            }));

            const authorIds = Array.from(new Set(
                state.publications
                    .map((p) => p.primary_author_user_id)
                    .filter(Boolean)
            ));

            if (authorIds.length > 0) {
                const { data: profiles } = await supabase
                    .from('profiles')
                    .select('id, username')
                    .in('id', authorIds);
                (profiles || []).forEach((prof) => {
                    if (prof?.id && prof?.username) {
                        state.usernameByUserId.set(prof.id, prof.username);
                    }
                });
            }

            populateYearFilter(state.publications);
            renderCatalog();
        } catch (err) {
            console.error('[doi.js] Error cargando catálogo DOI:', err);
            if (countEl) countEl.textContent = 'No se pudo cargar el catálogo en este momento.';
            if (grid) {
                grid.innerHTML = '<div class="doi-empty-state" style="grid-column: 1 / -1;"><i class="fa-solid fa-triangle-exclamation"></i><h3>Error al consultar el catálogo</h3><p>Intenta recargar la página en unos segundos.</p></div>';
            }
        }
    }

    function bindEvents() {
        document.getElementById('doi-search-input')?.addEventListener('input', renderCatalog);
        document.getElementById('doi-filter-type')?.addEventListener('change', renderCatalog);
        document.getElementById('doi-filter-origin')?.addEventListener('change', renderCatalog);
        document.getElementById('doi-filter-year')?.addEventListener('change', renderCatalog);

        document.getElementById('doi-reset-filters-btn')?.addEventListener('click', () => {
            const search = document.getElementById('doi-search-input');
            const type = document.getElementById('doi-filter-type');
            const origin = document.getElementById('doi-filter-origin');
            const year = document.getElementById('doi-filter-year');
            if (search) search.value = '';
            if (type) type.value = 'all';
            if (origin) origin.value = 'all';
            if (year) year.value = 'all';
            renderCatalog();
        });

        document.getElementById('doi-catalog-grid')?.addEventListener('error', (event) => {
            const img = event.target;
            if (!img || img.tagName !== 'IMG') return;
            const link = img.closest('.doi-card-media-link');
            if (!link) return;
            const toneIdx = Number(link.dataset.coverTone) || 0;
            link.className = `ept-editorial-cover ept-cover-tone-${toneIdx}`;
            link.innerHTML = buildEditorialCoverInnerHtml(
                link.dataset.coverBadge || 'Artículo',
                link.dataset.coverTitle || 'Publicación'
            );
        }, true);
    }

    let initialized = false;
    function boot() {
        if (initialized) return;
        initialized = true;
        bindEvents();
        loadCatalog();
    }

    if (window.supabaseClient) {
        boot();
    } else {
        document.addEventListener('mainReady', boot, { once: true });
    }
})();
