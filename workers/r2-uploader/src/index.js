// =============================================================================
// Cloudflare Worker: r2-uploader (Epistecnología)
// Subida segura de imágenes a Cloudflare R2 vía R2 Binding nativo.
// - Valida JWT de Supabase Auth (/auth/v1/user)
// - Valida MIME, firma binaria (magic bytes), extensión y peso máximo (5 MB)
// - Sanitiza carpeta contra path traversal mediante lista blanca estricta
// =============================================================================

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_FOLDERS = new Set([
    'avatars',
    'covers',
    'microsites',
    'events',
    'posts',
    'nooc',
    'sessions',
    'general',
]);

const ALLOWED_MIME_TO_EXT = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
};

const VALID_EXT_FOR_MIME = {
    'image/jpeg': new Set(['jpg', 'jpeg']),
    'image/png': new Set(['png']),
    'image/webp': new Set(['webp']),
    'image/gif': new Set(['gif']),
    'image/avif': new Set(['avif']),
};

function isAllowedOrigin(origin) {
    if (!origin) return false;
    try {
        const url = new URL(origin);
        const { protocol, hostname } = url;

        if (protocol === 'https:') {
            if (hostname === 'epistecnologia.com') return true;
            if (hostname.endsWith('.epistecnologia.com')) return true;
            if (hostname.endsWith('.pages.dev')) return true;
        }
        if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
            return true;
        }
        return false;
    } catch {
        return false;
    }
}

function buildHeaders(origin, extra = {}) {
    const headers = new Headers({
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-Content-Type-Options': 'nosniff',
        'Vary': 'Origin',
        ...extra,
    });

    if (origin && isAllowedOrigin(origin)) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        headers.set('Access-Control-Max-Age', '86400');
    }

    return headers;
}

function jsonResponse(payload, status, origin) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: buildHeaders(origin, { 'Content-Type': 'application/json; charset=utf-8' }),
    });
}

function detectMimeFromMagicBytes(bytes) {
    if (!bytes || bytes.length < 12) return null;

    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    ) {
        return 'image/png';
    }
    // GIF: GIF87a / GIF89a
    if (
        bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
    ) {
        return 'image/gif';
    }
    // WebP: RIFF....WEBP
    if (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
        return 'image/webp';
    }
    // AVIF: ....ftypavif or ....ftypavis
    if (
        bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70 &&
        bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 &&
        (bytes[11] === 0x66 || bytes[11] === 0x73)
    ) {
        return 'image/avif';
    }

    return null;
}

async function verifySupabaseJwt(authHeader, env) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return { ok: false, status: 401, error: 'Falta token Authorization Bearer.' };
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
        return { ok: false, status: 401, error: 'Token Bearer vacío.' };
    }

    const supabaseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
    const supabaseAnonKey = env.SUPABASE_ANON_KEY || '';
    if (!supabaseUrl || !supabaseAnonKey) {
        return { ok: false, status: 500, error: 'Configuración de Supabase incompleta en el Worker.' };
    }

    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
            apikey: supabaseAnonKey,
        },
    });

    if (!res.ok) {
        return { ok: false, status: 401, error: 'Sesión inválida o expirada.' };
    }

    const user = await res.json();
    if (!user || !user.id) {
        return { ok: false, status: 401, error: 'No se pudo identificar al usuario autenticado.' };
    }

    return { ok: true, user };
}

function sanitizeUserId(rawId) {
    return String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function sanitizeFolder(rawFolder) {
    if (!rawFolder) return 'general';
    const normalized = String(rawFolder).trim().toLowerCase();
    if (!ALLOWED_FOLDERS.has(normalized)) return null;
    return normalized;
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            if (origin && !isAllowedOrigin(origin)) {
                return new Response(null, { status: 403 });
            }
            return new Response(null, { status: 204, headers: buildHeaders(origin) });
        }

        if (request.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
            return jsonResponse({ ok: true, service: 'epistecnologia-r2-uploader' }, 200, origin);
        }

        if (request.method !== 'POST') {
            return jsonResponse({ ok: false, error: 'Método no permitido. Usa POST.' }, 405, origin);
        }

        if (origin && !isAllowedOrigin(origin)) {
            return jsonResponse({ ok: false, error: 'Origen CORS no autorizado.' }, 403, origin);
        }

        if (!env.R2_BUCKET) {
            return jsonResponse({ ok: false, error: 'Binding R2_BUCKET no configurado.' }, 500, origin);
        }

        try {
            // 1. Validar sesión JWT con Supabase Auth
            const auth = await verifySupabaseJwt(request.headers.get('Authorization'), env);
            if (!auth.ok) {
                return jsonResponse({ ok: false, error: auth.error }, auth.status, origin);
            }

            const safeUserId = sanitizeUserId(auth.user.id);
            if (!safeUserId) {
                return jsonResponse({ ok: false, error: 'Identificador de usuario inválido.' }, 401, origin);
            }

            // 2. Parsear multipart/form-data
            const contentType = request.headers.get('Content-Type') || '';
            if (!contentType.toLowerCase().includes('multipart/form-data')) {
                return jsonResponse({ ok: false, error: 'Content-Type debe ser multipart/form-data.' }, 400, origin);
            }

            const formData = await request.formData();
            const file = formData.get('file');
            const rawFolder = formData.get('folder');

            const folder = sanitizeFolder(rawFolder);
            if (!folder) {
                return jsonResponse(
                    {
                        ok: false,
                        error: `Carpeta no permitida. Valores válidos: ${Array.from(ALLOWED_FOLDERS).join(', ')}.`,
                    },
                    400,
                    origin
                );
            }

            if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
                return jsonResponse({ ok: false, error: 'Falta el archivo en el campo "file".' }, 400, origin);
            }

            // 3. Validar peso máximo (5 MB)
            if (file.size <= 0) {
                return jsonResponse({ ok: false, error: 'El archivo está vacío.' }, 400, origin);
            }
            if (file.size > MAX_FILE_SIZE_BYTES) {
                return jsonResponse(
                    { ok: false, error: 'La imagen supera el límite máximo permitido de 5 MB.' },
                    413,
                    origin
                );
            }

            // 4. Validar MIME declarado, magic bytes reales y extensión coherente
            const declaredMime = (file.type || '').toLowerCase().split(';')[0].trim();
            if (!ALLOWED_MIME_TO_EXT[declaredMime]) {
                return jsonResponse(
                    {
                        ok: false,
                        error: 'Tipo MIME no permitido. Solo JPEG, PNG, WebP, GIF o AVIF.',
                    },
                    415,
                    origin
                );
            }

            const arrayBuffer = await file.arrayBuffer();
            if (arrayBuffer.byteLength > MAX_FILE_SIZE_BYTES) {
                return jsonResponse(
                    { ok: false, error: 'La imagen supera el límite máximo permitido de 5 MB.' },
                    413,
                    origin
                );
            }

            const detectedMime = detectMimeFromMagicBytes(new Uint8Array(arrayBuffer.slice(0, 16)));
            if (!detectedMime || detectedMime !== declaredMime) {
                return jsonResponse(
                    { ok: false, error: 'El contenido del archivo no coincide con una imagen válida del tipo declarado.' },
                    415,
                    origin
                );
            }

            const fileName = String(file.name || '');
            const extMatch = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
            if (extMatch && !VALID_EXT_FOR_MIME[detectedMime].has(extMatch[1])) {
                return jsonResponse(
                    { ok: false, error: 'La extensión del archivo no coincide con su tipo MIME real.' },
                    400,
                    origin
                );
            }

            const canonicalExt = ALLOWED_MIME_TO_EXT[detectedMime];
            const timestamp = Date.now();
            const uuid = crypto.randomUUID();
            const key = `uploads/${folder}/${safeUserId}/${timestamp}-${uuid}.${canonicalExt}`;

            // 5. Subir a Cloudflare R2 vía Binding nativo
            await env.R2_BUCKET.put(key, arrayBuffer, {
                httpMetadata: {
                    contentType: detectedMime,
                    cacheControl: 'public, max-age=31536000, immutable',
                },
                customMetadata: {
                    uploadedBy: safeUserId,
                    folder,
                },
            });

            const cdnBase = (env.PUBLIC_CDN_URL || 'https://cdn.img.epistecnologia.com').replace(/\/+$/, '');
            const publicUrl = `${cdnBase}/${key}`;

            return jsonResponse({ ok: true, url: publicUrl, key }, 200, origin);
        } catch (err) {
            console.error('[r2-uploader] Error procesando subida:', err);
            return jsonResponse({ ok: false, error: 'Error interno procesando la imagen.' }, 500, origin);
        }
    },
};
