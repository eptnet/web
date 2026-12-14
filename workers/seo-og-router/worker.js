// =============================================================================
// Cloudflare Worker — Enrutador de URLs Limpias y Metadatos Open Graph
// Epistecnología (epistecnologia.com)
//
// Rutas gestionadas:
//   - /l/<slug|id>  -> /sala-publica.html (Ágora / Sesiones Live)
//   - /p/<slug>     -> /site.html         (Microsites de Proyectos)
//   - /e/<slug>     -> /evento.html       (Eventos y Congresos)
//   - /@<username>  -> /404.html          (Perfiles Públicos de Investigadores)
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
};

function escapeAttr(val) {
    return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function stripHtmlAndTruncate(raw, maxLen = 200) {
    const clean = String(raw ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/\s+/g, ' ')
        .trim();
    if (clean.length <= maxLen) return clean;
    return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function safeSegment(raw) {
    try {
        return decodeURIComponent(String(raw || '')).replace(/\/+$/, '').trim();
    } catch {
        return String(raw || '').replace(/\/+$/, '').trim();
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

function buildMetaBlock({ title, description, image, url, type = 'website', twitterCard = 'summary_large_image' }) {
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
    `;
}

async function serveRewrittenHtml(originUrl, targetPath, meta) {
    const templateUrl = new URL(targetPath, originUrl);
    const originRes = await fetch(templateUrl.toString(), {
        headers: { Accept: 'text/html' },
    });

    // Forzamos HTTP 200 (crítico al servir /404.html para /@username ante bots OG)
    const headers = new Headers(originRes.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Cache-Control', 'public, max-age=120, s-maxage=300');

    const baseResponse = new Response(originRes.body, {
        status: 200,
        statusText: 'OK',
        headers,
    });

    const metaHtml = buildMetaBlock(meta);

    return new HTMLRewriter()
        .on('title, meta[name="description"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]', {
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

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;
        const siteOrigin = (env?.SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/+$/, '');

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

            return serveRewrittenHtml(url.origin, '/sala-publica.html', meta);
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

            return serveRewrittenHtml(url.origin, '/site.html', meta);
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

            return serveRewrittenHtml(url.origin, '/evento.html', meta);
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

            return serveRewrittenHtml(url.origin, '/404.html', meta);
        }

        // Resto de rutas: flujo normal de Cloudflare Pages
        return fetch(request);
    },
};
