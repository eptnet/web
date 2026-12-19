// =============================================================================
// Ficha Editorial y Metadatos Scholar / Citation — Epistecnología (/js/doi-articulo.js)
// =============================================================================

(() => {
    'use strict';

    const TYPE_LABELS = {
        article: 'Artículo de divulgación',
        divulgation: 'Ensayo / Divulgación',
        report: 'Informe técnico',
        presentation: 'Ponencia / Póster',
        other: 'Publicación abierta',
    };

    const ORIGIN_LABELS = {
        platform_editor: 'Revista Plataforma',
        substack_pdf: 'Edición en Revista + PDF',
        profile_direct: 'Depósito Directo de Autor',
        zenodo_sync: 'Archivo Comunidad Zenodo',
    };

    const LICENSE_INFO = {
        'cc-by-4.0': {
            label: 'Creative Commons Atribución 4.0 Internacional (CC BY 4.0)',
            url: 'https://creativecommons.org/licenses/by/4.0/',
        },
        'cc-by-sa-4.0': {
            label: 'Creative Commons Atribución-CompartirIgual 4.0 Internacional (CC BY-SA 4.0)',
            url: 'https://creativecommons.org/licenses/by-sa/4.0/',
        },
        'cc-by-nc-4.0': {
            label: 'Creative Commons Atribución-NoComercial 4.0 Internacional (CC BY-NC 4.0)',
            url: 'https://creativecommons.org/licenses/by-nc/4.0/',
        },
        'cc-zero': {
            label: 'Creative Commons Dedicación al Dominio Público (CC0 1.0)',
            url: 'https://creativecommons.org/publicdomain/zero/1.0/',
        },
    };

    const state = {
        pub: null,
        authors: [],
        citeMode: 'apa',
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
            // URL inválida ignorada
        }
        return '';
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
        const assetUrl = String(pub?.zenodo_pdf_url || pub?.preview_pdf_url || '').split('?')[0].toLowerCase();
        if (/\.(mp3|wav|ogg|m4a)$/.test(assetUrl)) return 'Audio';
        return TYPE_LABELS[pub?.publication_type] || 'Artículo';
    }

    function renderFallbackCover(coverFig, coverImg, pub) {
        if (!coverFig || !coverImg) return;
        coverImg.style.display = 'none';
        coverImg.removeAttribute('src');
        coverFig.querySelectorAll('.ept-editorial-cover').forEach((el) => el.remove());

        const toneIdx = getCoverToneIndex(pub?.slug || pub?.id || pub?.title);
        const badgeLabel = getCoverFormatLabel(pub);
        const banner = document.createElement('div');
        banner.className = `ept-editorial-cover ept-editorial-cover--hero ept-cover-tone-${toneIdx}`;
        banner.innerHTML = `
            <div class="ept-editorial-cover__top">
                <span class="ept-editorial-cover__badge">${escapeHtml(badgeLabel)}</span>
                <span class="ept-editorial-cover__stamp">Epistecnología · DOI</span>
            </div>
            <span class="ept-editorial-cover__title">${escapeHtml(pub?.title || 'Publicación')}</span>
        `;
        coverFig.appendChild(banner);
        coverFig.style.display = 'block';
    }

    function sanitizeInlineHtml(rawHtml) {
        const temp = document.createElement('div');
        temp.innerHTML = String(rawHtml ?? '');
        const allowedTags = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'A', 'CODE', 'BR', 'SUB', 'SUP']);

        const walk = (node) => {
            Array.from(node.childNodes).forEach((child) => {
                if (child.nodeType === Node.TEXT_NODE) return;
                if (child.nodeType !== Node.ELEMENT_NODE) {
                    child.remove();
                    return;
                }
                if (!allowedTags.has(child.tagName)) {
                    const textNode = document.createTextNode(child.textContent || '');
                    child.replaceWith(textNode);
                    return;
                }
                Array.from(child.attributes).forEach((attr) => {
                    if (child.tagName === 'A' && attr.name === 'href') {
                        const safe = safeHttpUrl(attr.value);
                        if (!safe) {
                            child.removeAttribute('href');
                        } else {
                            child.setAttribute('href', safe);
                            child.setAttribute('target', '_blank');
                            child.setAttribute('rel', 'noopener noreferrer');
                        }
                    } else {
                        child.removeAttribute(attr.name);
                    }
                });
                walk(child);
            });
        };
        walk(temp);
        return temp.innerHTML;
    }

    function resolveIdentifier() {
        const params = new URLSearchParams(window.location.search);
        const qSlug = (params.get('slug') || '').replace(/^\/+|\/+$/g, '').trim();
        const qId = (params.get('id') || '').trim();
        const qDoi = (params.get('doi') || '').trim();
        if (qId) return { kind: 'id', value: qId };
        if (qDoi) return { kind: 'doi', value: qDoi };
        if (qSlug) return { kind: 'slug', value: qSlug };

        const path = window.location.pathname.replace(/\/+$/, '');
        if (path.startsWith('/doi/')) {
            let raw = path.slice(5);
            try {
                raw = decodeURIComponent(raw);
            } catch {
                // Conservamos raw si ya venía sin codificar
            }
            raw = raw.replace(/^\/+|\/+$/g, '').trim();
            if (!raw) return null;
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) {
                return { kind: 'id', value: raw };
            }
            if (raw.startsWith('10.')) {
                return { kind: 'doi', value: raw };
            }
            return { kind: 'slug', value: raw };
        }
        return null;
    }

    function normalizeOrcidId(raw) {
        if (!raw) return '';
        const clean = String(raw).replace(/^https?:\/\/orcid\.org\//i, '').trim();
        return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(clean) ? clean : '';
    }

    function buildCitations(pub, authors) {
        const year = pub.publication_year || (pub.published_at ? new Date(pub.published_at).getFullYear() : new Date().getFullYear());
        const names = authors.map((a) => a.name).filter(Boolean);
        const apaAuthors = names.length > 0 ? names.join(', ') : 'Epistecnología';
        const doiPart = pub.doi ? `https://doi.org/${pub.doi}` : `https://epistecnologia.com/doi/${pub.slug}`;
        const apa = `${apaAuthors} (${year}). ${pub.title}. Epistecnología — Revista de divulgación científica y cultural (ISSN 3119-7108). ${doiPart}`;

        const firstWord = (names[0] || 'epistecnologia').split(/\s+/)[0].replace(/[^a-z0-9]/gi, '').toLowerCase() || 'autor';
        const citeKey = `${firstWord}${year}`;
        const bibAuthors = names.length > 0 ? names.join(' and ') : 'Epistecnologia';
        const bibtex = [
            `@article{${citeKey},`,
            `  author = {${bibAuthors}},`,
            `  title = {${pub.title}},`,
            `  journal = {Epistecnologia -- Revista de divulgacion cientifica y cultural},`,
            `  year = {${year}},`,
            `  issn = {3119-7108},`,
            pub.doi ? `  doi = {${pub.doi}},` : null,
            `  url = {${doiPart}}`,
            `}`,
        ].filter(Boolean).join('\n');

        return { apa, bibtex };
    }

    function renderCitationPreview() {
        const preview = document.getElementById('doi-cite-preview');
        if (!preview || !state.pub) return;
        const cites = buildCitations(state.pub, state.authors);
        preview.textContent = state.citeMode === 'bibtex' ? cites.bibtex : cites.apa;
    }

    function renderEditorBlocks(bodyContent) {
        const blocks = Array.isArray(bodyContent?.blocks) ? bodyContent.blocks : [];
        if (blocks.length === 0) return '';

        return blocks.map((block) => {
            if (!block || !block.type) return '';
            const data = block.data || {};
            switch (block.type) {
                case 'header': {
                    const level = Math.min(4, Math.max(2, Number(data.level) || 2));
                    return `<h${level}>${sanitizeInlineHtml(data.text || '')}</h${level}>`;
                }
                case 'paragraph':
                    return `<p>${sanitizeInlineHtml(data.text || '')}</p>`;
                case 'list': {
                    const tag = data.style === 'ordered' ? 'ol' : 'ul';
                    const items = (Array.isArray(data.items) ? data.items : []).map((item) => {
                        const text = typeof item === 'string' ? item : (item?.content || '');
                        return `<li>${sanitizeInlineHtml(text)}</li>`;
                    }).join('');
                    return `<${tag}>${items}</${tag}>`;
                }
                case 'quote':
                    return `<blockquote><p>${sanitizeInlineHtml(data.text || '')}</p>${data.caption ? `<cite>— ${escapeHtml(data.caption)}</cite>` : ''}</blockquote>`;
                case 'delimiter':
                    return '<hr>';
                case 'image': {
                    const url = safeHttpUrl(data.file?.url || data.url);
                    if (!url) return '';
                    const caption = data.caption ? `<figcaption>${escapeHtml(data.caption)}</figcaption>` : '';
                    return `<figure class="doi-body-figure"><img src="${escapeAttr(url)}" alt="${escapeAttr(data.caption || 'Ilustración del artículo')}" loading="lazy">${caption}</figure>`;
                }
                default:
                    if (data.text) return `<p>${sanitizeInlineHtml(data.text)}</p>`;
                    return '';
            }
        }).join('');
    }

    function updateDocumentHead(pub, authors) {
        const canonicalUrl = `${window.location.origin}/doi/${encodeURIComponent(pub.slug || pub.id)}`;
        document.title = `${pub.title} | Epistecnología`;

        const setMeta = (selector, attr, val, createTag) => {
            if (!val) return;
            let el = document.head.querySelector(selector);
            if (!el && createTag) {
                el = document.createElement('meta');
                Object.entries(createTag).forEach(([k, v]) => el.setAttribute(k, v));
                document.head.appendChild(el);
            }
            if (el) el.setAttribute(attr, val);
        };

        const desc = pub.summary || `Publicación científica y cultural con DOI en Epistecnología (ISSN 3119-7108).`;
        setMeta('meta[name="description"]', 'content', desc, { name: 'description' });
        setMeta('meta[property="og:title"]', 'content', `${pub.title} | Revista Epistecnología`, { property: 'og:title' });
        setMeta('meta[property="og:description"]', 'content', desc, { property: 'og:description' });
        setMeta('meta[property="og:url"]', 'content', canonicalUrl, { property: 'og:url' });
        if (pub.cover_url) setMeta('meta[property="og:image"]', 'content', pub.cover_url, { property: 'og:image' });

        let canonEl = document.head.querySelector('link[rel="canonical"]');
        if (!canonEl) {
            canonEl = document.createElement('link');
            canonEl.setAttribute('rel', 'canonical');
            document.head.appendChild(canonEl);
        }
        canonEl.setAttribute('href', canonicalUrl);

        document.head.querySelectorAll('meta[name^="citation_"], script[data-doi-jsonld="true"]').forEach((n) => n.remove());

        const pubDate = pub.published_at
            ? String(pub.published_at).slice(0, 10).replace(/-/g, '/')
            : `${pub.publication_year || new Date().getFullYear()}/01/01`;

        const scholarPairs = [
            ['citation_title', pub.title],
            ...authors.map((a) => ['citation_author', a.name]),
            pub.doi ? ['citation_doi', pub.doi] : null,
            ['citation_journal_title', 'Epistecnología — Revista de divulgación científica y cultural'],
            ['citation_issn', '3119-7108'],
            ['citation_publication_date', pubDate],
            pub.zenodo_pdf_url ? ['citation_pdf_url', pub.zenodo_pdf_url] : null,
            ['citation_public_url', canonicalUrl],
        ].filter(Boolean);

        scholarPairs.forEach(([name, content]) => {
            const m = document.createElement('meta');
            m.setAttribute('name', name);
            m.setAttribute('content', content);
            document.head.appendChild(m);
        });

        const ldScript = document.createElement('script');
        ldScript.type = 'application/ld+json';
        ldScript.dataset.doiJsonld = 'true';
        ldScript.textContent = JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'ScholarlyArticle',
            headline: pub.title,
            description: desc,
            url: canonicalUrl,
            sameAs: pub.doi ? `https://doi.org/${pub.doi}` : canonicalUrl,
            datePublished: pubDate.replace(/\//g, '-'),
            author: authors.map((a) => ({ '@type': 'Person', name: a.name })),
            isPartOf: {
                '@type': 'Periodical',
                name: 'Epistecnología — Revista de divulgación científica y cultural',
                issn: '3119-7108',
            },
        });
        document.head.appendChild(ldScript);
    }

    async function loadArticle() {
        const supabase = window.supabaseClient;
        const loadingEl = document.getElementById('doi-loading');
        const errorEl = document.getElementById('doi-error');
        const shellEl = document.getElementById('doi-article-shell');
        const identifier = resolveIdentifier();

        if (!supabase || !identifier || !identifier.value) {
            if (loadingEl) loadingEl.style.display = 'none';
            if (errorEl) errorEl.style.display = 'block';
            return;
        }

        try {
            let query = supabase.from('doi_publications').select('*');
            if (identifier.kind === 'id') query = query.eq('id', identifier.value);
            else if (identifier.kind === 'doi') query = query.eq('doi', identifier.value);
            else query = query.eq('slug', identifier.value);

            let { data: pub, error } = await query.maybeSingle();
            if ((!pub || error) && identifier.kind === 'slug' && identifier.value !== identifier.value.toLowerCase()) {
                const retry = await supabase
                    .from('doi_publications')
                    .select('*')
                    .eq('slug', identifier.value.toLowerCase())
                    .maybeSingle();
                pub = retry.data;
                error = retry.error;
            }
            if (error || !pub) throw error || new Error('No encontrado');

            pub = {
                ...pub,
                title: decodeHtmlEntities(pub.title || ''),
                summary: decodeHtmlEntities(pub.summary || ''),
                keywords: normalizeKeywords(pub.keywords),
            };
            state.pub = pub;

            // Resolver usernames asociados
            const authorsRaw = Array.isArray(pub.authors) && pub.authors.length > 0
                ? pub.authors.map((a) => (typeof a === 'string' ? { name: a } : { ...a }))
                : [{ name: pub.primary_author_name || 'Epistecnología', orcid: pub.primary_author_orcid || '', user_id: pub.primary_author_user_id || null }];

            const userIds = Array.from(new Set([
                pub.primary_author_user_id,
                ...authorsRaw.map((a) => a.user_id),
            ].filter(Boolean)));

            const usernameMap = new Map();
            if (userIds.length > 0) {
                const { data: profiles } = await supabase
                    .from('profiles')
                    .select('id, username')
                    .in('id', userIds);
                (profiles || []).forEach((pr) => {
                    if (pr?.id && pr?.username) usernameMap.set(pr.id, pr.username);
                });
            }

            state.authors = authorsRaw.map((a, idx) => ({
                name: decodeHtmlEntities(a.name || 'Autor'),
                affiliation: decodeHtmlEntities(a.affiliation || ''),
                orcid: normalizeOrcidId(a.orcid || (idx === 0 ? pub.primary_author_orcid : '')),
                username: a.username || usernameMap.get(a.user_id) || (idx === 0 ? usernameMap.get(pub.primary_author_user_id) : '') || '',
            }));

            renderPublication(pub, state.authors);
            updateDocumentHead(pub, state.authors);
            trackAndRenderMetrics(supabase, pub);

            if (loadingEl) loadingEl.style.display = 'none';
            if (shellEl) shellEl.style.display = 'block';
        } catch (err) {
            console.error('[doi-articulo.js] Error cargando publicación:', err);
            if (loadingEl) loadingEl.style.display = 'none';
            if (errorEl) errorEl.style.display = 'block';
        }
    }

    function renderPublication(pub, authors) {
        const statusBanner = document.getElementById('doi-status-banner');
        if (statusBanner) {
            if (pub.status !== 'published') {
                statusBanner.textContent = `Vista previa editorial — Estado actual: ${pub.status}. Esta ficha aún no aparece en el catálogo público.`;
                statusBanner.style.display = 'block';
            } else {
                statusBanner.style.display = 'none';
            }
        }

        document.getElementById('doi-crumb-title').textContent = pub.title || 'Artículo';
        document.getElementById('doi-type-badge').textContent = TYPE_LABELS[pub.publication_type] || 'Artículo';
        document.getElementById('doi-origin-badge').textContent = ORIGIN_LABELS[pub.origin] || 'Revista Epistecnología';
        document.getElementById('doi-article-title').textContent = pub.title || 'Sin título';

        const dateLabel = document.getElementById('doi-date-label');
        if (dateLabel) {
            const rawDate = pub.published_at || pub.created_at;
            dateLabel.textContent = rawDate
                ? new Date(rawDate).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' })
                : (pub.publication_year ? String(pub.publication_year) : '');
        }

        const authorsList = document.getElementById('doi-authors-list');
        if (authorsList) {
            authorsList.innerHTML = authors.map((a) => {
                const nameHtml = a.username
                    ? `<a class="doi-author-name" href="/@${encodeURIComponent(a.username)}">${escapeHtml(a.name)}</a>`
                    : `<strong>${escapeHtml(a.name)}</strong>`;
                const affHtml = a.affiliation ? `<span class="doi-author-aff">(${escapeHtml(a.affiliation)})</span>` : '';
                const orcidHtml = a.orcid
                    ? `<a class="doi-orcid-pill" href="https://orcid.org/${escapeAttr(a.orcid)}" target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-orcid"></i> ${escapeHtml(a.orcid)}</a>`
                    : '';
                return `<div class="doi-author-chip">${nameHtml}${affHtml}${orcidHtml}</div>`;
            }).join('');
        }

        const doiPill = document.getElementById('doi-official-link');
        const doiText = document.getElementById('doi-official-text');
        const copyDoiBtn = document.getElementById('doi-copy-id-btn');
        if (pub.doi && doiPill && doiText) {
            doiPill.href = `https://doi.org/${encodeURIComponent(pub.doi).replace(/%2F/g, '/')}`;
            doiText.textContent = pub.doi;
            doiPill.style.display = 'inline-flex';
            if (copyDoiBtn) copyDoiBtn.style.display = 'inline-flex';
        }

        const pdfUrl = safeHttpUrl(pub.zenodo_pdf_url);
        const zenodoUrl = safeHttpUrl(pub.zenodo_url);
        const substackUrl = safeHttpUrl(pub.substack_url);

        const pdfBtn = document.getElementById('doi-zenodo-pdf-btn');
        const recBtn = document.getElementById('doi-zenodo-record-btn');
        const subBtn = document.getElementById('doi-substack-btn');

        if (pdfBtn && pdfUrl) {
            pdfBtn.href = pdfUrl;
            pdfBtn.style.display = 'inline-flex';
        }
        if (recBtn && zenodoUrl) {
            recBtn.href = zenodoUrl;
            recBtn.style.display = 'inline-flex';
        }
        if (subBtn && substackUrl) {
            subBtn.href = substackUrl;
            subBtn.style.display = 'inline-flex';
        }

        const coverUrl = safeHttpUrl(pub.cover_url);
        const coverFig = document.getElementById('doi-cover-figure');
        const coverImg = document.getElementById('doi-cover-img');
        if (coverUrl && coverFig && coverImg) {
            coverFig.querySelectorAll('.ept-editorial-cover').forEach((el) => el.remove());
            coverImg.style.display = 'block';
            coverImg.alt = pub.title || 'Portada de la publicación';
            coverImg.addEventListener('error', () => renderFallbackCover(coverFig, coverImg, pub), { once: true });
            coverImg.src = coverUrl;
            coverFig.style.display = 'block';
        } else if (coverFig && coverImg) {
            renderFallbackCover(coverFig, coverImg, pub);
        }

        const srcDoi = (pub.source_doi || '').trim();
        const srcUrl = safeHttpUrl(pub.source_url);
        const sourceBox = document.getElementById('doi-source-box');
        const sourceLinks = document.getElementById('doi-source-links');
        if ((srcDoi || srcUrl) && sourceBox && sourceLinks) {
            const links = [];
            if (srcDoi) {
                const cleanDoi = srcDoi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
                links.push(`<a href="https://doi.org/${encodeURIComponent(cleanDoi).replace(/%2F/g, '/')}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-fingerprint"></i> DOI origen: ${escapeHtml(cleanDoi)}</a>`);
            }
            if (srcUrl) {
                links.push(`<a href="${escapeAttr(srcUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> Consultar fuente original</a>`);
            }
            sourceLinks.innerHTML = links.join('');
            sourceBox.style.display = 'flex';
        }

        document.getElementById('doi-summary-text').textContent = pub.summary || 'Obra divulgativa de acceso abierto en Epistecnología.';

        const bodySection = document.getElementById('doi-body-section');
        if (bodySection) {
            const renderedBlocks = pub.origin === 'platform_editor' ? renderEditorBlocks(pub.body_content) : '';
            if (renderedBlocks) {
                bodySection.innerHTML = renderedBlocks;
            } else if (pdfUrl) {
                const cleanAssetPath = pdfUrl.split('?')[0].toLowerCase();
                if (/\.(mp3|wav|ogg|m4a)$/.test(cleanAssetPath)) {
                    bodySection.innerHTML = `
                        <div class="doi-pdf-card">
                            <div class="doi-pdf-card__head">
                                <strong><i class="fa-solid fa-headphones" style="color: var(--ept-accent);"></i> Archivo de audio preservado en Zenodo (CERN)</strong>
                                <a href="${escapeAttr(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--primary ept-btn--sm">
                                    Descargar audio <i class="fa-solid fa-download"></i>
                                </a>
                            </div>
                            <audio controls preload="metadata" style="width:100%;margin-top:0.5rem;" src="${escapeAttr(pdfUrl)}"></audio>
                        </div>
                    `;
                } else if (/\.(jpg|jpeg|png|webp)$/.test(cleanAssetPath)) {
                    const inlineImgUrl = pdfUrl.replace(/\?download=1$/, '');
                    bodySection.innerHTML = `
                        <div class="doi-pdf-card">
                            <div class="doi-pdf-card__head">
                                <strong><i class="fa-regular fa-image" style="color: var(--ept-accent);"></i> Lámina o recurso visual en Zenodo (CERN)</strong>
                                <a href="${escapeAttr(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--primary ept-btn--sm">
                                    Descargar imagen <i class="fa-solid fa-download"></i>
                                </a>
                            </div>
                            <img src="${escapeAttr(inlineImgUrl)}" alt="${escapeAttr(pub.title || 'Recurso visual')}" loading="lazy" style="width:100%;max-height:560px;object-fit:contain;border-radius:8px;border:1px solid var(--ept-border);">
                        </div>
                    `;
                } else {
                    const toneIdx = getCoverToneIndex(pub.slug || pub.id || pub.title);
                    const typeLabel = TYPE_LABELS[pub.publication_type] || 'Artículo de divulgación';
                    const authorNames = authors.map((a) => a.name).filter(Boolean);
                    const authorsLine = authorNames.length > 2
                        ? `${authorNames.slice(0, 2).join(', ')} et al.`
                        : (authorNames.join(', ') || 'Epistecnología');
                    const yearLabel = pub.publication_year
                        || (pub.published_at ? new Date(pub.published_at).getFullYear() : '');
                    const licInfo = LICENSE_INFO[pub.license] || LICENSE_INFO['cc-by-4.0'];
                    const licShort = (pub.license || 'cc-by-4.0').toUpperCase().replace(/-/g, ' ');
                    const doiLabel = pub.doi || 'Zenodo · CERN';

                    bodySection.innerHTML = `
                        <div class="doi-issue-showcase">
                            <a href="${escapeAttr(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="doi-issue-mockup-link" aria-label="Leer o descargar documento en Zenodo: ${escapeAttr(pub.title || 'Publicación')}">
                                <div class="doi-issue-book">
                                    <div class="doi-issue-book__spine ept-cover-tone-${toneIdx}" aria-hidden="true"></div>
                                    <div class="doi-issue-book__cover ept-cover-tone-${toneIdx}">
                                        <div class="doi-issue-book__top">
                                            <span class="doi-issue-book__seal">EPISTECNOLOGÍA · REPOSITORIO</span>
                                            <span class="doi-issue-book__format-icon"><i class="fa-regular fa-file-pdf" aria-hidden="true"></i> PDF</span>
                                        </div>
                                        <div class="doi-issue-book__body">
                                            <span class="doi-issue-book__type">${escapeHtml(typeLabel)}</span>
                                            <h3 class="doi-issue-book__title">${escapeHtml(pub.title || 'Publicación')}</h3>
                                            <p class="doi-issue-book__authors">${escapeHtml(authorsLine)}</p>
                                        </div>
                                        <div class="doi-issue-book__bottom">
                                            <div class="doi-issue-book__doi">
                                                <i class="fa-solid fa-fingerprint" aria-hidden="true"></i>
                                                <span>${escapeHtml(doiLabel)}</span>
                                            </div>
                                            <div class="doi-issue-book__foot">ISSN 3119-7108 · Depósito Legal 2025-10424</div>
                                        </div>
                                    </div>
                                    <div class="doi-issue-book__pages" aria-hidden="true"></div>
                                </div>
                            </a>

                            <div class="doi-issue-meta-panel">
                                <span class="doi-issue-meta-panel__kicker">
                                    <i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Edición Preservada · Acceso Abierto
                                </span>
                                <h3>Documento preservado en Zenodo (CERN)</h3>
                                <p>Este ejemplar digital se abre directamente en su fuente oficial de preservación para garantizar lectura nítida en escritorio y móvil, sin bloqueos de incrustación.</p>
                                <div class="doi-issue-meta-pills">
                                    <span class="doi-issue-meta-pill"><i class="fa-regular fa-file-pdf" aria-hidden="true"></i> PDF</span>
                                    ${yearLabel ? `<span class="doi-issue-meta-pill"><i class="fa-regular fa-calendar" aria-hidden="true"></i> ${escapeHtml(yearLabel)}</span>` : ''}
                                    <span class="doi-issue-meta-pill" title="${escapeAttr(licInfo.label)}"><i class="fa-solid fa-scale-balanced" aria-hidden="true"></i> ${escapeHtml(licShort)}</span>
                                </div>
                                <div class="doi-issue-meta-actions">
                                    <a href="${escapeAttr(pdfUrl)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--primary">
                                        <i class="fa-solid fa-file-pdf" aria-hidden="true"></i> Leer / Descargar documento en Zenodo
                                    </a>
                                    ${zenodoUrl ? `<a href="${escapeAttr(zenodoUrl)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--secondary"><i class="fa-solid fa-landmark" aria-hidden="true"></i> Ver ficha en Zenodo</a>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                }
            } else if (substackUrl) {
                bodySection.innerHTML = `
                    <div class="doi-pdf-card">
                        <div class="doi-pdf-card__head">
                            <strong><i class="fa-solid fa-newspaper" style="color: var(--ept-accent);"></i> Ediciones en Revista Epistecnología</strong>
                            <a href="${escapeAttr(substackUrl)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--primary ept-btn--sm">
                                Leer publicación completa en la Revista <i class="fa-solid fa-arrow-up-right-from-square"></i>
                            </a>
                        </div>
                        <p style="margin: 0; color: var(--ept-text-secondary);">Este artículo fue publicado originalmente en nuestra Revista digital y está registrado en Epistecnología para citación permanente.</p>
                    </div>
                `;
            }
        }

        const keywords = Array.isArray(pub.keywords) ? pub.keywords.filter(Boolean) : [];
        const kwSection = document.getElementById('doi-keywords-section');
        const kwList = document.getElementById('doi-keywords-list');
        if (keywords.length > 0 && kwSection && kwList) {
            kwList.innerHTML = keywords.map((k) => `<span class="doi-keyword-pill">${escapeHtml(k)}</span>`).join('');
            kwSection.style.display = 'block';
        }

        const lic = LICENSE_INFO[pub.license] || LICENSE_INFO['cc-by-4.0'];
        const licEl = document.getElementById('doi-license-text');
        if (licEl) {
            licEl.innerHTML = `Esta obra se distribuye bajo licencia <a href="${escapeAttr(lic.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(lic.label)}</a>, autorizando su lectura abierta, cita y republicación citando a sus autores y a Epistecnología.`;
        }

        renderCitationPreview();
    }

    function bindEvents() {
        document.getElementById('doi-cite-toggle-btn')?.addEventListener('click', () => {
            const panel = document.getElementById('doi-cite-panel');
            if (!panel) return;
            panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
            renderCitationPreview();
        });

        document.querySelectorAll('.doi-cite-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.doi-cite-tab').forEach((b) => b.classList.remove('is-active'));
                btn.classList.add('is-active');
                state.citeMode = btn.dataset.citeTab || 'apa';
                renderCitationPreview();
            });
        });

        document.getElementById('doi-copy-citation-btn')?.addEventListener('click', async () => {
            const text = document.getElementById('doi-cite-preview')?.textContent || '';
            if (!text) return;
            try {
                await navigator.clipboard.writeText(text);
                if (window.showToast) window.showToast('✅ Cita copiada al portapapeles.');
            } catch {
                if (window.showToast) window.showToast('No se pudo copiar la cita.');
            }
        });

        document.getElementById('doi-copy-id-btn')?.addEventListener('click', async () => {
            if (!state.pub?.doi) return;
            try {
                await navigator.clipboard.writeText(`https://doi.org/${state.pub.doi}`);
                if (window.showToast) window.showToast('✅ Enlace DOI copiado.');
            } catch {
                if (window.showToast) window.showToast('No se pudo copiar el DOI.');
            }
        });

        document.getElementById('doi-share-btn')?.addEventListener('click', async () => {
            const url = `${window.location.origin}/doi/${encodeURIComponent(state.pub?.slug || state.pub?.id || '')}`;
            const title = state.pub?.title || 'Publicación en Epistecnología';
            if (navigator.share) {
                try {
                    await navigator.share({ title, url });
                    return;
                } catch {
                    // Fallback a copiar
                }
            }
            try {
                await navigator.clipboard.writeText(url);
                if (window.showToast) window.showToast('🔗 Enlace canónico copiado para compartir.');
            } catch {
                if (window.showToast) window.showToast(url);
            }
        });

        // Conteo honesto de descarga/lectura en Zenodo (máx. 1 por sesión por obra)
        const registerDownload = () => {
            const pub = state.pub;
            const supabase = window.supabaseClient;
            if (!pub?.id || pub.status !== 'published' || !supabase) return;
            const key = `ept_doi_dl_${pub.id}`;
            try {
                if (sessionStorage.getItem(key)) return;
                sessionStorage.setItem(key, '1');
            } catch {
                // Continuar sin sessionStorage
            }
            supabase.rpc('increment_doi_metric', {
                p_publication_id: pub.id,
                p_metric: 'download',
            }).then(() => {
                pub.downloads_count = Number(pub.downloads_count || 0) + 1;
                renderMetricsPill(pub);
            }).catch(() => {});
        };

        document.getElementById('doi-zenodo-pdf-btn')?.addEventListener('click', registerDownload);
        document.getElementById('doi-body-section')?.addEventListener('click', (event) => {
            const trigger = event.target.closest('.doi-issue-mockup-link, .doi-issue-meta-actions .ept-btn--primary, .doi-pdf-card__head .ept-btn--primary');
            if (trigger) registerDownload();
        });
    }

    function renderMetricsPill(pub) {
        const pill = document.getElementById('doi-metrics-pill');
        if (!pill || !pub) return;
        const views = Number(pub.views_count || 0);
        const downloads = Number(pub.downloads_count || 0);
        if (views <= 0 && downloads <= 0) {
            pill.style.display = 'none';
            return;
        }
        const parts = [];
        if (views > 0) {
            parts.push(`<span title="Lecturas registradas"><i class="fa-regular fa-eye" aria-hidden="true"></i> ${views.toLocaleString('es-ES')} lectura${views === 1 ? '' : 's'}</span>`);
        }
        if (downloads > 0) {
            parts.push(`<span title="Descargas o lecturas en Zenodo"><i class="fa-solid fa-download" aria-hidden="true"></i> ${downloads.toLocaleString('es-ES')} descarga${downloads === 1 ? '' : 's'}</span>`);
        }
        pill.innerHTML = parts.join('');
        pill.style.display = 'inline-flex';
    }

    function trackAndRenderMetrics(supabase, pub) {
        renderMetricsPill(pub);
        if (!supabase || !pub?.id || pub.status !== 'published') return;
        const viewKey = `ept_doi_view_${pub.id}`;
        try {
            if (sessionStorage.getItem(viewKey)) return;
            sessionStorage.setItem(viewKey, '1');
        } catch {
            // Continuar sin sessionStorage
        }
        supabase.rpc('increment_doi_metric', {
            p_publication_id: pub.id,
            p_metric: 'view',
        }).then(() => {
            pub.views_count = Number(pub.views_count || 0) + 1;
            renderMetricsPill(pub);
        }).catch(() => {});
    }

    let initialized = false;
    function boot() {
        if (initialized) return;
        initialized = true;
        bindEvents();
        loadArticle();
    }

    if (window.supabaseClient) {
        boot();
    } else {
        document.addEventListener('mainReady', boot, { once: true });
    }
})();
