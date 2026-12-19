// =============================================================================
// Cloudflare Worker — Enrutador de URLs Limpias y Metadatos Open Graph
// Epistecnología (epistecnologia.com)
//
// Rutas gestionadas:
//   - /l/<slug|id>      -> /sala-publica.html    (Ágora / Sesiones Live)
//   - /p/<slug>         -> /site.html            (Microsites de Proyectos)
//   - /e/<slug>         -> /evento.html          (Eventos y Congresos)
//   - /@<username>      -> /404.html             (Perfiles Públicos de Investigadores)
//   - /doi | /doi/      -> /doi.html             (Catálogo Público DOI)
//   - /doi/<slug>       -> /doi-articulo.html    (Fichas DOI y metadatos Google Scholar)
//   - /doi-pdf          -> Proxy stream PDF      (Visor inline de PDFs de Zenodo sin X-Frame-Options)
//   - /i/<token>        -> /invitacion-doi.html  (Invitaciones temporales de autores)
//
// Listo para copiar y pegar en Cloudflare Workers Dashboard (Module Syntax).
// Variables opcionales en Workers Settings: SUPABASE_URL, SUPABASE_ANON_KEY, SITE_ORIGIN
// =============================================================================

const DEFAULT_SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';

const DEFAULT_SITE_ORIGIN = 'https://epistecnologia.com';

// Fallbacks oficiales verificados en Cloudflare R2
const R2_FALLBACKS = {
    live: 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg',
    project: 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg',
    event: 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg',
    profile: 'https://cdn.img.epistecnologia.com/assets/brand/logo-epist-v3-1x1-c.png',
    doi: 'https://cdn.img.epistecnologia.com/assets/covers/portada-ept-web.jpg',
};

const ASSET_EXTENSION_RE = /\.(html?|css|mjs|js|json|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|xml|txt|webmanifest|map)$/i;
const DIRECT_TEMPLATE_PATHS = new Set([
    '/doi-articulo',
    '/doi-articulo/',
    '/invitacion-doi',
    '/invitacion-doi/',
    '/sala-publica',
    '/sala-publica/',
    '/site',
    '/site/',
    '/evento',
    '/evento/',
    '/bio',
    '/bio/',
]);

function shouldBypassRouter(url) {
    if (url.searchParams.has('__ept_raw')) return true;
    const p = url.pathname || '/';
    if (ASSET_EXTENSION_RE.test(p)) return true;
    if (DIRECT_TEMPLATE_PATHS.has(p)) return true;
    if (
        p.startsWith('/css/') ||
        p.startsWith('/js/') ||
        p.startsWith('/inv/') ||
        p.startsWith('/live/') ||
        p.startsWith('/edu/') ||
        p.startsWith('/cdn-cgi/')
    ) {
        return true;
    }
    return false;
}

const NAMED_HTML_ENTITIES = {
    nbsp: ' ',
    amp: '&',
    quot: '"',
    apos: "'",
    lt: '<',
    gt: '>',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
    ntilde: 'ñ', Ntilde: 'Ñ',
    uuml: 'ü', Uuml: 'Ü',
    agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
    Agrave: 'À', Egrave: 'È', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù',
    acirc: 'â', ecirc: 'ê', icirc: 'î', ocirc: 'ô', ucirc: 'û',
    Acirc: 'Â', Ecirc: 'Ê', Icirc: 'Î', Ocirc: 'Ô', Ucirc: 'Û',
    atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
    auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö', yuml: 'ÿ',
    Auml: 'Ä', Euml: 'Ë', Iuml: 'Ï', Ouml: 'Ö', Yuml: 'Ÿ',
    ccedil: 'ç', Ccedil: 'Ç',
    iquest: '¿', iexcl: '¡',
    ordf: 'ª', ordm: 'º',
    laquo: '«', raquo: '»',
    ldquo: '“', rdquo: '”',
    lsquo: '‘', rsquo: '’',
    sbquo: '‚', bdquo: '„',
    mdash: '—', ndash: '–',
    hellip: '…', middot: '·', bull: '•',
    copy: '©', reg: '®', trade: '™',
    deg: '°', plusmn: '±', times: '×', divide: '÷',
    euro: '€', cent: '¢', pound: '£',
    sect: '§', para: '¶',
};

function decodeHtmlEntities(raw) {
    if (raw == null) return '';
    let str = String(raw);
    for (let pass = 0; pass < 2; pass += 1) {
        const next = str
            .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
                const cp = parseInt(hex, 16);
                if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return match;
                try { return String.fromCodePoint(cp); } catch { return match; }
            })
            .replace(/&#(\d+);/g, (match, dec) => {
                const cp = parseInt(dec, 10);
                if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return match;
                try { return String.fromCodePoint(cp); } catch { return match; }
            })
            .replace(/&([a-zA-Z]+);/g, (match, name) => (
                Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, name)
                    ? NAMED_HTML_ENTITIES[name]
                    : match
            ));
        if (next === str) break;
        str = next;
    }
    return str.replace(/\u00A0/g, ' ');
}

function escapeAttr(val) {
    return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function stripHtmlAndTruncate(raw, maxLen = 200) {
    const stripped = String(raw ?? '').replace(/<[^>]*>/g, ' ');
    const clean = decodeHtmlEntities(stripped)
        .replace(/\u00A0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function validateZenodoPdfParams(recordRaw, fileRaw) {
    const record = String(recordRaw || '').trim();
    const file = String(fileRaw || '').trim();
    if (!/^\d+$/.test(record)) return null;
    if (!file || file.length > 255) return null;
    if (file.includes('..') || file.includes('/') || file.includes('\\') || /[\r\n\0]/.test(file)) {
        return null;
    }
    if (!/\.pdf$/i.test(file)) return null;
    return { record, file };
}

async function handleDoiPdfProxy(request, url) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405 });
    }

    const params = validateZenodoPdfParams(
        url.searchParams.get('record'),
        url.searchParams.get('file')
    );
    if (!params) {
        return new Response('Parámetros de PDF inválidos.', { status: 400 });
    }

    const zenodoFileUrl = `https://zenodo.org/records/${params.record}/files/${encodeURIComponent(params.file)}?download=1`;
    const upstreamHeaders = new Headers({ Accept: 'application/pdf' });
    const rangeHeader = request.headers.get('Range');
    if (rangeHeader) upstreamHeaders.set('Range', rangeHeader);

    let upstreamRes;
    try {
        upstreamRes = await fetch(zenodoFileUrl, {
            method: request.method,
            headers: upstreamHeaders,
            redirect: 'follow',
        });
    } catch (err) {
        console.error('[seo-og-router] Error /doi-pdf upstream:', err);
        return new Response('No se pudo conectar con Zenodo.', { status: 502 });
    }

    if (!upstreamRes.ok) {
        return new Response(
            upstreamRes.status === 404 ? 'Archivo PDF no encontrado en Zenodo.' : 'Error al obtener PDF desde Zenodo.',
            { status: upstreamRes.status === 404 ? 404 : 502 }
        );
    }

    const safeAsciiName = params.file.replace(/[^a-zA-Z0-9._-]/g, '_');
    const headers = new Headers();
    headers.set('Content-Type', 'application/pdf');
    headers.set('Content-Disposition', `inline; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(params.file)}`);
    headers.set('Cache-Control', 'public, max-age=86400');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    headers.set(
        'Content-Security-Policy',
        "frame-ancestors 'self' https://epistecnologia.com https://www.epistecnologia.com http://127.0.0.1:5500 http://localhost:8788"
    );

    ['Content-Length', 'Accept-Ranges', 'Content-Range', 'ETag'].forEach((h) => {
        const val = upstreamRes.headers.get(h);
        if (val) headers.set(h, val);
    });

    return new Response(request.method === 'HEAD' ? null : upstreamRes.body, {
        status: upstreamRes.status,
        headers,
    });
}

function safeSegment(raw) {
    try {
        return decodeURIComponent(String(raw || '')).replace(/^\/+|\/+$/g, '').trim();
    } catch {
        return String(raw || '').replace(/^\/+|\/+$/g, '').trim();
    }
}

async function querySupabaseFirst(env, restPath) {
    const supabaseUrl = env?.SUPABASE_URL || DEFAULT_SUPABASE_URL;
    const supabaseKey = env?.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

    const res = await fetch(`${supabaseUrl}/rest/v1/${restPath}`, {
        headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
            Accept: 'application/json',
        },
    });

    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

function buildMetaBlock({ title, description, image, url, type = 'website', twitterCard = 'summary_large_image', extraHeadHtml = '' }) {
    const safeTitle = escapeAttr(title);
    const safeDesc = escapeAttr(description);
    const safeImg = escapeAttr(image);
    const safeUrl = escapeAttr(url);
    const safeType = escapeAttr(type);
    const safeCard = escapeAttr(twitterCard);

    return `
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}">
    <link rel="canonical" href="${safeUrl}">
    <meta property="og:type" content="${safeType}">
    <meta property="og:site_name" content="Epistecnología">
    <meta property="og:title" content="${safeTitle}">
    <meta property="og:description" content="${safeDesc}">
    <meta property="og:image" content="${safeImg}">
    <meta property="og:url" content="${safeUrl}">
    <meta name="twitter:card" content="${safeCard}">
    <meta name="twitter:title" content="${safeTitle}">
    <meta name="twitter:description" content="${safeDesc}">
    <meta name="twitter:image" content="${safeImg}">
    ${extraHeadHtml}
    `;
}

async function fetchTemplateResponse(originUrl, targetPath) {
    const tryPaths = [targetPath];
    if (targetPath.endsWith('.html') && targetPath !== '/404.html') {
        tryPaths.push(targetPath.slice(0, -5));
    }

    let lastRes = null;
    for (const candidate of tryPaths) {
        const templateUrl = new URL(candidate, originUrl);
        templateUrl.searchParams.set('__ept_raw', '1');
        const res = await fetch(templateUrl.toString(), {
            headers: { Accept: 'text/html' },
            redirect: 'follow',
        });
        lastRes = res;
        if (res.ok) return res;
    }
    return lastRes;
}

async function serveRewrittenHtml(
    originUrl,
    targetPath,
    meta,
    {
        cacheControl = 'public, max-age=120, s-maxage=300',
        removeCitationTags = false,
        allow404Template = false,
    } = {}
) {
    const originRes = await fetchTemplateResponse(originUrl, targetPath);

    if (!originRes) {
        return new Response('Upstream template error', { status: 502 });
    }
    if (!originRes.ok && !allow404Template) {
        return originRes;
    }

    const headers = new Headers(originRes.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Cache-Control', cacheControl);

    // Forzamos HTTP 200 (necesario al servir /404.html para /@username ante bots OG)
    const baseResponse = new Response(originRes.body, {
        status: 200,
        statusText: 'OK',
        headers,
    });

    const metaHtml = buildMetaBlock(meta);
    const removeSelector = removeCitationTags
        ? 'title, meta[name="description"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"], meta[name^="citation_"], script[type="application/ld+json"]'
        : 'title, meta[name="description"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]';

    return new HTMLRewriter()
        .on(removeSelector, {
            element(el) {
                el.remove();
            },
        })
        .on('head', {
            element(el) {
                el.append(metaHtml, { html: true });
            },
        })
        .transform(baseResponse);
}

async function resolveDoiPublication(env, rawParam) {
    const cleaned = safeSegment(rawParam);
    if (!cleaned) return null;

    const selectCols = 'id,slug,title,summary,cover_url,doi,zenodo_pdf_url,published_at,publication_year,authors,primary_author_name,license,keywords';

    let filter = '';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cleaned)) {
        filter = `id=eq.${encodeURIComponent(cleaned)}`;
    } else if (cleaned.startsWith('10.')) {
        filter = `doi=eq.${encodeURIComponent(cleaned)}`;
    } else {
        filter = `slug=eq.${encodeURIComponent(cleaned)}`;
    }

    let pub = await querySupabaseFirst(
        env,
        `doi_publications?${filter}&status=eq.published&select=${selectCols}`
    );

    if (!pub && !cleaned.startsWith('10.') && cleaned !== cleaned.toLowerCase()) {
        pub = await querySupabaseFirst(
            env,
            `doi_publications?slug=eq.${encodeURIComponent(cleaned.toLowerCase())}&status=eq.published&select=${selectCols}`
        );
    }

    return pub;
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (shouldBypassRouter(url)) {
            return fetch(request);
        }

        const path = url.pathname;
        if (path === '/doi-pdf' || path === '/doi-pdf/') {
            return handleDoiPdfProxy(request, url);
        }

        const siteOrigin = (env?.SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/+$/, '');
        const templateOrigin = url.origin || siteOrigin;

        // ---------------------------------------------------------------------
        // 1. ÁGORA / SESIONES LIVE: /l/<slug|id>
        // ---------------------------------------------------------------------
        if (path.startsWith('/l/')) {
            const rawParam = safeSegment(path.slice(3).split('/')[0]);
            if (!rawParam) return fetch(request);

            let meta = {
                title: 'Ágora — Epistecnología',
                description: 'Únete a la conversación en esta transmisión científica y cultural de Epistecnología.',
                image: R2_FALLBACKS.live,
                url: `${siteOrigin}/l/${encodeURIComponent(rawParam)}`,
                type: 'website',
            };

            try {
                const isNumeric = /^\d+$/.test(rawParam);
                const filter = isNumeric
                    ? `id=eq.${rawParam}`
                    : `slug=eq.${encodeURIComponent(rawParam)}`;
                const session = await querySupabaseFirst(
                    env,
                    `sessions?${filter}&select=id,slug,session_title,description,thumbnail_url`
                );

                if (session) {
                    const canonicalKey = encodeURIComponent(session.slug || String(session.id));
                    meta = {
                        title: `${session.session_title || 'Sesión en Vivo'} | EPT Live`,
                        description: stripHtmlAndTruncate(
                            session.description || 'Únete a la conversación en este evento en vivo de Epistecnología.',
                            200
                        ),
                        image: session.thumbnail_url || R2_FALLBACKS.live,
                        url: `${siteOrigin}/l/${canonicalKey}`,
                        type: 'article',
                    };
                }
            } catch (err) {
                console.error('[seo-og-router] Error /l/:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/sala-publica.html', meta);
        }

        // ---------------------------------------------------------------------
        // 2. MICROSITES DE PROYECTOS: /p/<slug>
        // ---------------------------------------------------------------------
        if (path.startsWith('/p/')) {
            const slug = safeSegment(path.slice(3).split('/')[0]);
            if (!slug) return fetch(request);

            let meta = {
                title: 'Proyecto de Investigación — Epistecnología',
                description: 'Explora este proyecto de divulgación científica y cultural en Epistecnología.',
                image: R2_FALLBACKS.project,
                url: `${siteOrigin}/p/${encodeURIComponent(slug)}`,
                type: 'article',
            };

            try {
                const project = await querySupabaseFirst(
                    env,
                    `projects?slug=eq.${encodeURIComponent(slug)}&select=title,slug,microsite_content`
                );

                if (project) {
                    const mc = project.microsite_content || {};
                    const img = mc.seo?.imageUrl
                        || mc.cover?.imageUrl
                        || mc.seo_thumbnail_url
                        || mc.cover_image_url
                        || mc.coverImageUrl
                        || R2_FALLBACKS.project;
                    const desc = stripHtmlAndTruncate(
                        mc.cover?.headline || mc.headline || mc.summary || 'Proyecto de divulgación científica y cultural en Epistecnología.',
                        200
                    );

                    meta = {
                        title: `${project.title || 'Proyecto'} | Epistecnología`,
                        description: desc,
                        image: img,
                        url: `${siteOrigin}/p/${encodeURIComponent(project.slug || slug)}`,
                        type: 'article',
                    };
                }
            } catch (err) {
                console.error('[seo-og-router] Error /p/:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/site.html', meta);
        }

        // ---------------------------------------------------------------------
        // 3. EVENTOS Y CONGRESOS: /e/<slug>
        // ---------------------------------------------------------------------
        if (path.startsWith('/e/')) {
            const slug = safeSegment(path.slice(3).split('/')[0]);
            if (!slug) return fetch(request);

            let meta = {
                title: 'Evento — Epistecnología',
                description: 'Congresos, simposios y encuentros de ciencia abierta en Epistecnología.',
                image: R2_FALLBACKS.event,
                url: `${siteOrigin}/e/${encodeURIComponent(slug)}`,
                type: 'website',
            };

            try {
                const event = await querySupabaseFirst(
                    env,
                    `events?slug=eq.${encodeURIComponent(slug)}&select=title,slug,cover_url,main_content`
                );

                if (event) {
                    const mc = event.main_content || {};
                    const img = mc.seo?.imageUrl
                        || mc.og_image_url
                        || mc.thumbnail_url
                        || event.cover_url
                        || R2_FALLBACKS.event;
                    const desc = stripHtmlAndTruncate(
                        mc.about || mc.description || 'Un evento de divulgación científica y cultural en Epistecnología.',
                        200
                    );

                    meta = {
                        title: `${event.title || 'Evento'} | Epistecnología`,
                        description: desc,
                        image: img,
                        url: `${siteOrigin}/e/${encodeURIComponent(event.slug || slug)}`,
                        type: 'website',
                    };
                }
            } catch (err) {
                console.error('[seo-og-router] Error /e/:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/evento.html', meta);
        }

        // ---------------------------------------------------------------------
        // 4. PERFILES PÚBLICOS DE INVESTIGADORES: /@<username>
        // ---------------------------------------------------------------------
        if (path.startsWith('/@')) {
            const username = safeSegment(path.slice(2).split('/')[0]);
            if (!username) return fetch(request);

            let meta = {
                title: `@${username} | Epistecnología`,
                description: 'Perfil de investigador y divulgador en Epistecnología.',
                image: R2_FALLBACKS.profile,
                url: `${siteOrigin}/@${encodeURIComponent(username)}`,
                type: 'profile',
                twitterCard: 'summary',
            };

            try {
                const profile = await querySupabaseFirst(
                    env,
                    `profiles?username=eq.${encodeURIComponent(username)}&select=username,display_name,bio_short,bio,avatar_url`
                );

                if (profile) {
                    const displayName = profile.display_name || `@${profile.username || username}`;
                    const desc = stripHtmlAndTruncate(
                        profile.bio_short || profile.bio || `Perfil académico de ${displayName} en Epistecnología.`,
                        200
                    );

                    meta = {
                        title: `${displayName} (@${profile.username || username}) | Epistecnología`,
                        description: desc,
                        image: profile.avatar_url || R2_FALLBACKS.profile,
                        url: `${siteOrigin}/@${encodeURIComponent(profile.username || username)}`,
                        type: 'profile',
                        twitterCard: profile.avatar_url ? 'summary_large_image' : 'summary',
                    };
                }
            } catch (err) {
                console.error('[seo-og-router] Error /@:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/404.html', meta, { allow404Template: true });
        }

        // ---------------------------------------------------------------------
        // 5A. CATÁLOGO OFICIAL DOI: /doi y /doi/
        // ---------------------------------------------------------------------
        if (path === '/doi' || path === '/doi/') {
            const catalogMeta = {
                title: 'Catálogo DOI | Epistecnología — Revista de divulgación científica y cultural',
                description: 'Archivo citable con DOI oficial sin costo vía Zenodo (CERN) e interoperabilidad OpenAIRE. ISSN 3119-7108 (En línea) · Depósito Legal N° 2025-10424 (BNP).',
                image: R2_FALLBACKS.doi,
                url: `${siteOrigin}/doi`,
                type: 'website',
            };
            return serveRewrittenHtml(templateOrigin, '/doi.html', catalogMeta);
        }

        // ---------------------------------------------------------------------
        // 5B. FICHAS DOI Y METADATOS GOOGLE SCHOLAR: /doi/<slug|id|doi>
        // ---------------------------------------------------------------------
        if (path.startsWith('/doi/')) {
            const rawIdentifier = safeSegment(path.slice(5));
            if (!rawIdentifier) {
                return serveRewrittenHtml(templateOrigin, '/doi.html', {
                    title: 'Catálogo DOI | Epistecnología',
                    description: 'Archivo citable de Epistecnología (ISSN 3119-7108 · Depósito Legal N° 2025-10424).',
                    image: R2_FALLBACKS.doi,
                    url: `${siteOrigin}/doi`,
                    type: 'website',
                });
            }

            let meta = {
                title: 'Publicación con DOI — Epistecnología',
                description: 'Epistecnología — Revista de divulgación científica y cultural (ISSN 3119-7108 · Depósito Legal N° 2025-10424).',
                image: R2_FALLBACKS.doi,
                url: `${siteOrigin}/doi/${encodeURIComponent(rawIdentifier)}`,
                type: 'article',
                extraHeadHtml: '',
            };

            try {
                const pub = await resolveDoiPublication(env, rawIdentifier);

                if (pub) {
                    const cleanTitle = decodeHtmlEntities(pub.title || 'Publicación Epistecnología').replace(/\s+/g, ' ').trim();
                    const canonicalUrl = `${siteOrigin}/doi/${encodeURIComponent(pub.slug || rawIdentifier)}`;
                    const authorsList = Array.isArray(pub.authors) && pub.authors.length > 0
                        ? pub.authors.map((a) => decodeHtmlEntities(typeof a === 'string' ? a : a?.name)).filter(Boolean)
                        : (pub.primary_author_name ? [decodeHtmlEntities(pub.primary_author_name)] : ['Epistecnología']);
                    const pubDate = pub.published_at
                        ? String(pub.published_at).slice(0, 10)
                        : (pub.publication_year ? `${pub.publication_year}/01/01` : '');
                    const desc = stripHtmlAndTruncate(
                        pub.summary || `Artículo divulgativo en Epistecnología (ISSN 3119-7108). DOI: ${pub.doi || 'En emisión'}.`,
                        200
                    );
                    const scholarTags = [
                        `<meta name="citation_title" content="${escapeAttr(cleanTitle)}">`,
                        ...authorsList.map((name) => `<meta name="citation_author" content="${escapeAttr(name)}">`),
                        pub.doi ? `<meta name="citation_doi" content="${escapeAttr(pub.doi)}">` : '',
                        `<meta name="citation_journal_title" content="Epistecnología — Revista de divulgación científica y cultural">`,
                        `<meta name="citation_issn" content="3119-7108">`,
                        pubDate ? `<meta name="citation_publication_date" content="${escapeAttr(pubDate.replace(/-/g, '/'))}">` : '',
                        pub.zenodo_pdf_url ? `<meta name="citation_pdf_url" content="${escapeAttr(pub.zenodo_pdf_url)}">` : '',
                        `<meta name="citation_public_url" content="${escapeAttr(canonicalUrl)}">`,
                    ].filter(Boolean).join('\n    ');

                    const jsonLdObj = {
                        '@context': 'https://schema.org',
                        '@type': 'ScholarlyArticle',
                        headline: cleanTitle,
                        description: desc,
                        image: pub.cover_url || R2_FALLBACKS.doi,
                        url: canonicalUrl,
                        sameAs: pub.doi ? `https://doi.org/${pub.doi}` : canonicalUrl,
                        identifier: pub.doi || pub.slug,
                        datePublished: pubDate || undefined,
                        inLanguage: 'es',
                        author: authorsList.map((name) => ({ '@type': 'Person', name })),
                        isPartOf: {
                            '@type': 'Periodical',
                            name: 'Epistecnología — Revista de divulgación científica y cultural',
                            issn: '3119-7108',
                        },
                        publisher: {
                            '@type': 'Organization',
                            name: 'Epistecnología',
                            url: siteOrigin,
                        },
                    };
                    const safeJsonLd = JSON.stringify(jsonLdObj).replace(/</g, '\\u003c');

                    meta = {
                        title: `${cleanTitle} | Revista Epistecnología`,
                        description: desc,
                        image: pub.cover_url || R2_FALLBACKS.doi,
                        url: canonicalUrl,
                        type: 'article',
                        extraHeadHtml: `${scholarTags}\n    <script type="application/ld+json">${safeJsonLd}</script>`,
                    };
                }
            } catch (err) {
                console.error('[seo-og-router] Error /doi/:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/doi-articulo.html', meta, { removeCitationTags: true });
        }

        // ---------------------------------------------------------------------
        // 6. INVITACIONES TEMPORALES DE AUTORES: /i/<token>
        // ---------------------------------------------------------------------
        if (path.startsWith('/i/')) {
            const token = safeSegment(path.slice(3).split('/')[0]);
            if (!token) return fetch(request);

            let meta = {
                title: 'Confirmación de Autoría y DOI Oficial | Epistecnología',
                description: 'Confirma tus datos y licencia para emitir tu DOI oficial sin costo vía Zenodo (CERN) · ISSN 3119-7108 · Depósito Legal N° 2025-10424.',
                image: R2_FALLBACKS.doi,
                url: `${siteOrigin}/i/${encodeURIComponent(token)}`,
                type: 'website',
                extraHeadHtml: '<meta name="robots" content="noindex, nofollow">',
            };

            try {
                const supabaseUrl = env?.SUPABASE_URL || DEFAULT_SUPABASE_URL;
                const supabaseKey = env?.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
                const fnRes = await fetch(`${supabaseUrl}/functions/v1/doi-invitation-api`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        apikey: supabaseKey,
                        Authorization: `Bearer ${supabaseKey}`,
                    },
                    body: JSON.stringify({ action: 'get', token }),
                });
                if (fnRes.ok) {
                    const data = await fnRes.json();
                    const pub = data?.publication;
                    const inv = data?.invitation;
                    if (pub) {
                        const cleanTitle = decodeHtmlEntities(pub.title || 'Tu artículo en Epistecnología').replace(/\s+/g, ' ').trim();
                        const authorHint = inv?.author_name ? `${decodeHtmlEntities(inv.author_name)}, confirma ` : 'Confirma ';
                        meta = {
                            title: 'Invitación a indexar tu obra con DOI — Epistecnología',
                            description: stripHtmlAndTruncate(
                                `${authorHint}tu autoría para «${cleanTitle}» con DOI oficial sin costo en Zenodo (CERN) · ISSN 3119-7108 · Depósito Legal 2025-10424.`,
                                200
                            ),
                            image: inv?.og_image_url || pub.cover_url || R2_FALLBACKS.project,
                            url: `${siteOrigin}/i/${encodeURIComponent(token)}`,
                            type: 'article',
                            twitterCard: 'summary_large_image',
                            extraHeadHtml: '<meta name="robots" content="noindex, nofollow">',
                        };
                    }
                }
            } catch (err) {
                console.error('[seo-og-router] Error /i/:', err);
            }

            return serveRewrittenHtml(templateOrigin, '/invitacion-doi.html', meta, {
                cacheControl: 'private, no-store, max-age=0',
            });
        }

        // Resto de rutas: flujo normal de Cloudflare Pages
        return fetch(request);
    },
};
