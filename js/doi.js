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
        ringItems: [],
        centerRingIndex: 0,
        isCoverOpen: false,
        prevOffsets: new Map(),
        matchingPubKeys: null,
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

    function getPubKey(pub) {
        return String(pub?.slug || pub?.id || '');
    }

    function getDetailUrl(pub) {
        const isStaticLocalPort = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '5500';
        const key = encodeURIComponent(getPubKey(pub));
        return isStaticLocalPort ? `/doi-articulo.html?slug=${key}` : `/doi/${key}`;
    }

    function formatShortSpineCode(doi, year) {
        const raw = String(doi || '').trim();
        const zenodoMatch = raw.match(/zenodo\.(\d+)/i);
        if (zenodoMatch) return zenodoMatch[1];
        if (year) return String(year);
        if (raw) {
            const slashIdx = raw.lastIndexOf('/');
            const tail = slashIdx !== -1 ? raw.slice(slashIdx + 1) : raw;
            return tail.slice(0, 10);
        }
        return 'DOI';
    }

    function formatShortSpineAuthor(name) {
        const clean = String(name || 'Epistecnología').replace(/\s+/g, ' ').trim();
        if (!clean) return 'EPT';
        if (clean.includes(',')) {
            const surname = clean.split(',')[0].trim();
            return surname.slice(0, 14);
        }
        const parts = clean.split(' ');
        if (parts.length === 1) return parts[0].slice(0, 14);
        // Tomar primer apellido probable evitando iniciales sueltas al final
        const meaningful = parts.filter((p) => p.replace(/\./g, '').length > 1);
        const last = meaningful.length > 0 ? meaningful[meaningful.length - 1] : parts[parts.length - 1];
        const firstInitial = parts[0].charAt(0).toUpperCase();
        const compact = `${firstInitial}. ${last}`;
        return compact.length <= 15 ? compact : last.slice(0, 14);
    }

    function getCircularOffset(ringIdx, centerIdx, total) {
        if (total <= 1) return 0;
        let offset = (ringIdx - centerIdx + total) % total;
        const half = Math.floor(total / 2);
        if (offset > half) offset -= total;
        return offset;
    }

    function getDefaultShelfStatus(count) {
        if (!count) return 'Repositorio vacío por el momento.';
        return count === 1
            ? '1 obra preservada · Selecciona el ejemplar para abrir su portada'
            : `${count} obras preservadas · Desliza y selecciona un ejemplar para abrir su portada`;
    }

    function updateShelfControls() {
        const counterEl = document.getElementById('doi-shelf-counter');
        const prevBtn = document.getElementById('doi-shelf-prev');
        const nextBtn = document.getElementById('doi-shelf-next');
        const totalPubs = state.publications.length;
        const hasRing = state.ringItems.length > 0;

        if (!totalPubs || !hasRing || (state.matchingPubKeys && state.matchingPubKeys.size === 0)) {
            if (counterEl) counterEl.textContent = '0 / 0';
            if (prevBtn) prevBtn.disabled = true;
            if (nextBtn) nextBtn.disabled = true;
            return;
        }

        const currentSlot = state.ringItems[state.centerRingIndex];
        const displayIdx = currentSlot ? currentSlot.pubIndex + 1 : 1;

        if (state.matchingPubKeys && state.matchingPubKeys.size > 0) {
            const matchList = state.publications
                .map((p, i) => ({ key: getPubKey(p), idx: i }))
                .filter((x) => state.matchingPubKeys.has(x.key));
            const matchPos = currentSlot ? matchList.findIndex((x) => x.key === currentSlot.pubKey) : -1;
            if (counterEl) counterEl.textContent = `${matchPos >= 0 ? matchPos + 1 : 1} / ${matchList.length}`;
            const canMove = matchList.length > 1;
            if (prevBtn) prevBtn.disabled = !canMove;
            if (nextBtn) nextBtn.disabled = !canMove;
            return;
        }

        if (counterEl) counterEl.textContent = `${displayIdx} / ${totalPubs}`;
        const canCycle = totalPubs > 1;
        if (prevBtn) prevBtn.disabled = !canCycle;
        if (nextBtn) nextBtn.disabled = !canCycle;
    }

    function applyCoverFlowLayout() {
        const stage = document.getElementById('doi-shelf-stage');
        const track = document.getElementById('doi-shelf-track');
        if (!track) return;

        const items = Array.from(track.querySelectorAll('.doi-shelf-item'));
        const total = items.length;
        if (total === 0) {
            updateShelfControls();
            return;
        }

        const stageWidth = stage?.clientWidth || window.innerWidth;
        const isCompact = stageWidth <= 640;
        const centerHalf = isCompact ? 107 : 124;
        const gap = isCompact ? 24 : 38;
        const openStep = isCompact ? 42 : 52;
        const closedStep = isCompact ? 46 : 54;
        const maxSide = isCompact ? 4 : 9;
        const maxClosedSide = isCompact ? 5 : 10;
        const wrappedItems = [];

        items.forEach((item, ringIdx) => {
            const offset = getCircularOffset(ringIdx, state.centerRingIndex, total);
            const prevOffset = state.prevOffsets.get(ringIdx);
            const abs = Math.abs(offset);
            const spineBtn = item.querySelector('.doi-spine-btn');

            // Si saltó la costura circular, reposicionar sin transición para evitar cruzar la pantalla
            if (prevOffset !== undefined && Math.abs(offset - prevOffset) > 2) {
                item.classList.add('is-no-transition');
                wrappedItems.push(item);
            }
            state.prevOffsets.set(ringIdx, offset);

            if (state.isCoverOpen && offset === 0) {
                item.classList.add('is-active');
                item.classList.remove('is-far');
                item.style.setProperty('--cf-x', '0px');
                item.style.setProperty('--cf-z', '112px');
                item.style.setProperty('--cf-ry', '0deg');
                item.style.setProperty('--cf-scale', '1');
                item.style.setProperty('--cf-zindex', '80');
                spineBtn?.setAttribute('aria-expanded', 'true');
            } else if (state.isCoverOpen) {
                const sign = offset < 0 ? -1 : 1;
                const x = sign * (centerHalf + gap + (abs - 1) * openStep);
                const ry = -sign * Math.min(34, 20 + (abs - 1) * 3);
                const z = Math.max(4, 62 - abs * 6);
                const scale = Math.max(0.82, 1 - abs * 0.022);

                item.classList.remove('is-active');
                item.classList.toggle('is-far', abs > maxSide);
                item.style.setProperty('--cf-x', `${x}px`);
                item.style.setProperty('--cf-z', `${z}px`);
                item.style.setProperty('--cf-ry', `${ry}deg`);
                item.style.setProperty('--cf-scale', scale.toFixed(3));
                item.style.setProperty('--cf-zindex', String(Math.max(2, 60 - abs)));
                spineBtn?.setAttribute('aria-expanded', 'false');
            } else {
                const x = offset * closedStep;
                const ry = Math.max(-26, Math.min(26, -offset * 2.4));
                const z = Math.max(6, 56 - abs * 5);
                const scale = Math.max(0.88, 1 - abs * 0.012);

                item.classList.remove('is-active');
                item.classList.toggle('is-far', abs > maxClosedSide);
                item.style.setProperty('--cf-x', `${x}px`);
                item.style.setProperty('--cf-z', `${z}px`);
                item.style.setProperty('--cf-ry', `${ry}deg`);
                item.style.setProperty('--cf-scale', scale.toFixed(3));
                item.style.setProperty('--cf-zindex', String(Math.max(2, 60 - abs)));
                spineBtn?.setAttribute('aria-expanded', 'false');
            }
        });

        if (wrappedItems.length > 0) {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    wrappedItems.forEach((el) => el.classList.remove('is-no-transition'));
                });
            });
        }

        updateShelfControls();
    }

    function openShelfBook(ringIndex) {
        const total = state.ringItems.length;
        if (!total) return;
        state.centerRingIndex = ((ringIndex % total) + total) % total;
        state.isCoverOpen = true;
        applyCoverFlowLayout();
    }

    function closeShelfBook() {
        if (!state.isCoverOpen) return;
        state.isCoverOpen = false;
        applyCoverFlowLayout();
    }

    function findNearestRingIndexForKey(pubKey) {
        const total = state.ringItems.length;
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < total; i += 1) {
            if (state.ringItems[i].pubKey !== pubKey) continue;
            const dist = Math.abs(getCircularOffset(i, state.centerRingIndex, total));
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
        return bestIdx;
    }

    function stepShelf(delta) {
        const total = state.ringItems.length;
        if (total <= 1) return;

        if (state.matchingPubKeys && state.matchingPubKeys.size > 0) {
            const matchKeys = state.publications
                .map((p) => getPubKey(p))
                .filter((k) => state.matchingPubKeys.has(k));
            if (matchKeys.length === 0) return;
            const currentSlot = state.ringItems[state.centerRingIndex];
            const pos = currentSlot ? matchKeys.indexOf(currentSlot.pubKey) : -1;
            const nextPos = pos === -1
                ? 0
                : (pos + delta + matchKeys.length) % matchKeys.length;
            const targetSlot = findNearestRingIndexForKey(matchKeys[nextPos]);
            if (targetSlot >= 0) {
                state.centerRingIndex = targetSlot;
                applyCoverFlowLayout();
            }
            return;
        }

        state.centerRingIndex = (state.centerRingIndex + delta + total) % total;
        applyCoverFlowLayout();
    }

    function renderShelf(publications) {
        const track = document.getElementById('doi-shelf-track');
        const statusEl = document.getElementById('doi-shelf-status');
        if (!track) return;

        state.ringItems = [];
        state.prevOffsets.clear();
        state.matchingPubKeys = null;
        state.centerRingIndex = 0;
        state.isCoverOpen = false;

        if (!publications || publications.length === 0) {
            track.innerHTML = '<div class="doi-shelf-empty"><i class="fa-solid fa-book-open" aria-hidden="true"></i><span>Aún no hay obras preservadas en la colección.</span></div>';
            if (statusEl) statusEl.textContent = getDefaultShelfStatus(0);
            updateShelfControls();
            return;
        }

        // Construir anillo circular simétrico (>= 21 ítems cuando N > 1) para cero huecos laterales
        const minRing = publications.length > 1 ? 21 : 1;
        let idxCursor = 0;
        while (state.ringItems.length < minRing || state.ringItems.length % publications.length !== 0) {
            const pubIndex = idxCursor % publications.length;
            const pub = publications[pubIndex];
            state.ringItems.push({ pub, pubIndex, pubKey: getPubKey(pub) });
            idxCursor += 1;
            if (publications.length === 1) break;
        }

        const itemsHtml = state.ringItems.map(({ pub, pubIndex, pubKey }, ringIdx) => {
            const detailUrl = getDetailUrl(pub);
            const toneIdx = getCoverToneIndex(pubKey || pub.title);
            const hVariant = getCoverToneIndex(`${pubKey}:height`) % 3;
            const coverBadge = getCoverFormatLabel(pub);
            const year = pub.publication_year || (pub.published_at ? new Date(pub.published_at).getFullYear() : '');
            const spineCode = formatShortSpineCode(pub.doi, year);
            const authors = extractAuthors(pub);
            const leadAuthor = authors[0]?.name || 'Epistecnología';
            const spineAuthor = formatShortSpineAuthor(leadAuthor);
            const authorsLine = authors.length > 1 ? `${leadAuthor} +${authors.length - 1}` : leadAuthor;

            return `
                <div class="doi-shelf-item doi-shelf-item--h${hVariant}" role="listitem" data-ring-index="${ringIdx}" data-pub-index="${pubIndex}" data-shelf-key="${escapeAttr(pubKey)}">
                    <div class="doi-shelf-book">
                        <button type="button" class="doi-spine-btn ept-cover-tone-${toneIdx}" aria-expanded="false" aria-label="Abrir portada: ${escapeAttr(pub.title || 'Publicación')}">
                            <span class="doi-spine__sheen" aria-hidden="true"></span>
                            <span class="doi-spine__ribs" aria-hidden="true"></span>
                            <span class="doi-spine__code">${escapeHtml(spineCode)}</span>
                            <span class="doi-spine__title">${escapeHtml(pub.title || 'Publicación')}</span>
                            <span class="doi-spine__author">${escapeHtml(spineAuthor)}</span>
                        </button>

                        <div class="doi-cf-book">
                            <div class="doi-cf-book__spine ept-cover-tone-${toneIdx}" aria-hidden="true"></div>
                            <div class="doi-cf-book__face ept-cover-tone-${toneIdx}">
                                <div class="doi-shelf-cover__top">
                                    <span class="doi-shelf-cover__seal">EPISTECNOLOGÍA · REPOSITORIO</span>
                                    <div class="doi-shelf-cover__top-actions">
                                        <span class="doi-shelf-cover__badge">${escapeHtml(coverBadge)}</span>
                                        <button type="button" class="doi-shelf-cover__close" aria-label="Cerrar portada y volver al lomo">&times;</button>
                                    </div>
                                </div>
                                <div class="doi-shelf-cover__body">
                                    <h3 class="doi-shelf-cover__title">${escapeHtml(pub.title || 'Publicación')}</h3>
                                    <p class="doi-shelf-cover__authors">${escapeHtml(authorsLine)}</p>
                                </div>
                                <div class="doi-shelf-cover__bottom">
                                    <span class="doi-shelf-cover__doi">${escapeHtml(pub.doi || (year ? `Edición ${year}` : 'Zenodo · CERN'))}</span>
                                    <span class="doi-shelf-cover__issn">ISSN 3119-7108 · Acceso Abierto</span>
                                    <a href="${escapeAttr(detailUrl)}" class="doi-shelf-cover__cta">
                                        <span>Ver ficha completa</span>
                                        <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                                    </a>
                                </div>
                            </div>
                            <div class="doi-cf-book__pages" aria-hidden="true"></div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        track.innerHTML = `${itemsHtml}<div id="doi-shelf-empty-msg" class="doi-shelf-empty" style="display: none;"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><span>Sin coincidencias en la colección para esta búsqueda.</span></div>`;

        if (statusEl) statusEl.textContent = getDefaultShelfStatus(publications.length);
        requestAnimationFrame(applyCoverFlowLayout);
    }

    function syncShelfWithResults(filtered, isFiltering) {
        const track = document.getElementById('doi-shelf-track');
        const statusEl = document.getElementById('doi-shelf-status');
        const emptyMsg = document.getElementById('doi-shelf-empty-msg');
        if (!track) return;

        const items = Array.from(track.querySelectorAll('.doi-shelf-item'));
        if (!isFiltering) {
            state.matchingPubKeys = null;
            items.forEach((item) => {
                item.style.visibility = '';
                item.classList.remove('is-dimmed');
            });
            if (emptyMsg) emptyMsg.style.display = 'none';
            if (statusEl) statusEl.textContent = getDefaultShelfStatus(state.publications.length);
            applyCoverFlowLayout();
            return;
        }

        const matchKeySet = new Set(filtered.map((p) => getPubKey(p)));
        state.matchingPubKeys = matchKeySet;

        items.forEach((item) => {
            const matched = matchKeySet.has(item.dataset.shelfKey || '');
            item.classList.toggle('is-dimmed', !matched);
        });

        if (filtered.length === 0) {
            state.isCoverOpen = false;
            items.forEach((item) => {
                item.style.visibility = 'hidden';
            });
            if (emptyMsg) emptyMsg.style.display = 'flex';
            if (statusEl) statusEl.textContent = 'Sin coincidencias en la colección para esta búsqueda.';
            updateShelfControls();
            return;
        }

        items.forEach((item) => {
            item.style.visibility = '';
        });
        if (emptyMsg) emptyMsg.style.display = 'none';
        if (statusEl) {
            statusEl.textContent = filtered.length === 1
                ? '1 obra coincidente · Portada abierta en vitrina.'
                : `${filtered.length} obras coincidentes · Usa las flechas para recorrerlas.`;
        }

        const targetRingIdx = findNearestRingIndexForKey(getPubKey(filtered[0]));
        if (targetRingIdx >= 0) {
            openShelfBook(targetRingIdx);
        }
    }

    let searchMetricTimer = null;
    function scheduleSearchMetric(normalizedQuery) {
        if (searchMetricTimer) clearTimeout(searchMetricTimer);
        const term = String(normalizedQuery || '').trim();
        if (term.length < 3 || !window.supabaseClient) return;
        searchMetricTimer = setTimeout(() => {
            searchMetricTimer = null;
            const storageKey = `ept_search_logged_${term.slice(0, 64)}`;
            try {
                if (sessionStorage.getItem(storageKey)) return;
                sessionStorage.setItem(storageKey, '1');
            } catch {
                // Sin sessionStorage disponible, continuamos sin bloquear
            }
            window.supabaseClient.rpc('increment_platform_search').catch(() => {});
        }, 700);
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

        const isFiltering = Boolean(query) || typeFilter !== 'all' || originFilter !== 'all' || yearFilter !== 'all';
        syncShelfWithResults(filtered, isFiltering);
        scheduleSearchMetric(query);

        if (filtered.length === 0) {
            grid.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }

        if (emptyEl) emptyEl.style.display = 'none';

        grid.innerHTML = filtered.map((pub) => {
            const detailUrl = getDetailUrl(pub);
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
            renderShelf(state.publications);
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
            closeShelfBook();
            renderCatalog();
        });

        const shelfStage = document.getElementById('doi-shelf-stage');

        // Distinguir claramente un clic real de un drag (> 8px)
        let pointerActive = false;
        let dragMoved = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragAccumX = 0;
        let suppressClickUntil = 0;

        shelfStage?.addEventListener('pointerdown', (event) => {
            if (event.button !== 0 && event.pointerType === 'mouse') return;
            if (event.target.closest('.doi-shelf-cover__cta') || event.target.closest('.doi-shelf-cover__close')) return;
            pointerActive = true;
            dragMoved = false;
            dragStartX = event.clientX;
            dragStartY = event.clientY;
            dragAccumX = event.clientX;
        });

        shelfStage?.addEventListener('pointermove', (event) => {
            if (!pointerActive) return;
            const totalDx = event.clientX - dragStartX;
            const totalDy = event.clientY - dragStartY;
            if (!dragMoved && Math.abs(totalDx) > 8 && Math.abs(totalDx) > Math.abs(totalDy)) {
                dragMoved = true;
                shelfStage.classList.add('is-dragging');
            }
            if (dragMoved) {
                const stepDx = event.clientX - dragAccumX;
                if (Math.abs(stepDx) >= 54) {
                    stepShelf(stepDx < 0 ? 1 : -1);
                    dragAccumX = event.clientX;
                }
            }
        });

        const endPointerDrag = () => {
            if (!pointerActive) return;
            pointerActive = false;
            shelfStage?.classList.remove('is-dragging');
            if (dragMoved) {
                suppressClickUntil = Date.now() + 90;
                dragMoved = false;
            }
        };

        window.addEventListener('pointerup', endPointerDrag);
        window.addEventListener('pointercancel', endPointerDrag);

        shelfStage?.addEventListener('click', (event) => {
            if (Date.now() < suppressClickUntil) {
                event.preventDefault();
                return;
            }

            const closeBtn = event.target.closest('.doi-shelf-cover__close');
            if (closeBtn) {
                event.preventDefault();
                event.stopPropagation();
                closeShelfBook();
                return;
            }

            if (event.target.closest('.doi-shelf-cover__cta')) {
                return;
            }

            const spineBtn = event.target.closest('.doi-spine-btn');
            if (spineBtn) {
                const item = spineBtn.closest('.doi-shelf-item');
                const ringIdx = Number(item?.dataset.ringIndex);
                if (!Number.isFinite(ringIdx)) return;
                openShelfBook(ringIdx);
                return;
            }

            if (state.isCoverOpen && !event.target.closest('.doi-cf-book')) {
                closeShelfBook();
            }
        });

        document.getElementById('doi-shelf-prev')?.addEventListener('click', () => stepShelf(-1));
        document.getElementById('doi-shelf-next')?.addEventListener('click', () => stepShelf(1));

        shelfStage?.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                stepShelf(-1);
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                stepShelf(1);
            } else if (event.key === 'Escape' && state.isCoverOpen) {
                event.preventDefault();
                closeShelfBook();
            }
        });

        let resizeRaf = null;
        window.addEventListener('resize', () => {
            if (resizeRaf != null) cancelAnimationFrame(resizeRaf);
            resizeRaf = requestAnimationFrame(() => {
                resizeRaf = null;
                applyCoverFlowLayout();
            });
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
