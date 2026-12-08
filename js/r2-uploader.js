// =============================================================================
// Módulo Unificado de Imágenes — Epistecnología (/js/r2-uploader.js)
// Vanilla ES6+ sin dependencias externas.
// - Subida directa a Cloudflare R2 vía Worker autenticado con JWT de Supabase
// - Compresión/redimensionado opcional en navegador (>1920px o >1.5MB)
// - Validación de URLs externas para campos con pegado manual
// =============================================================================

(function (global) {
    'use strict';

    // Endpoint centralizado del Cloudflare Worker (permite override en local con window.EPT_R2_UPLOAD_ENDPOINT)
    const R2_UPLOAD_ENDPOINT = global.EPT_R2_UPLOAD_ENDPOINT || 'https://upload.epistecnologia.com';

    const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB (sincronizado con Worker)
    const OPTIMIZE_MAX_DIMENSION = 1920;
    const OPTIMIZE_SIZE_THRESHOLD = 1.5 * 1024 * 1024; // 1.5 MB

    const ALLOWED_MIME_TYPES = new Set([
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/avif',
    ]);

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

    const MIME_TO_EXT = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/avif': 'avif',
    };

    function sanitizeFolder(folder) {
        const normalized = String(folder || 'general').trim().toLowerCase();
        return ALLOWED_FOLDERS.has(normalized) ? normalized : 'general';
    }

    function normalizeFileName(baseName, mimeType) {
        const ext = MIME_TO_EXT[mimeType] || 'jpg';
        const cleanBase = String(baseName || 'imagen')
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .slice(0, 60) || 'imagen';
        return `${cleanBase}.${ext}`;
    }

    function dataUrlToFile(dataUrl, baseName = 'imagen') {
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
            throw new Error('Formato data URL de imagen no válido.');
        }

        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx === -1) {
            throw new Error('Data URL incompleto.');
        }

        const header = dataUrl.slice(0, commaIdx);
        const base64 = dataUrl.slice(commaIdx + 1);
        const mimeMatch = header.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/i);
        if (!mimeMatch) {
            throw new Error('Solo se admiten data URLs de imagen en Base64.');
        }

        const mimeType = mimeMatch[1].toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
            throw new Error(`Formato de imagen no soportado (${mimeType}).`);
        }

        const binaryStr = atob(base64);
        const len = binaryStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
        }

        return new File([bytes], normalizeFileName(baseName, mimeType), { type: mimeType });
    }

    function loadImageFromFile(file) {
        return new Promise((resolve, reject) => {
            const objectUrl = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(objectUrl);
                resolve(img);
            };
            img.onerror = () => {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('No se pudo leer la imagen seleccionada.'));
            };
            img.src = objectUrl;
        });
    }

    function canvasHasTransparency(ctx, width, height) {
        try {
            const sampleW = Math.min(width, 256);
            const sampleH = Math.min(height, 256);
            const sampleCanvas = document.createElement('canvas');
            sampleCanvas.width = sampleW;
            sampleCanvas.height = sampleH;
            const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
            sampleCtx.drawImage(ctx.canvas, 0, 0, sampleW, sampleH);
            const data = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] < 255) return true;
            }
            return false;
        } catch {
            return true; // En caso de duda con PNG, preservar transparencia
        }
    }

    function canvasToBlob(canvas, mimeType, quality) {
        return new Promise((resolve) => {
            canvas.toBlob((blob) => resolve(blob), mimeType, quality);
        });
    }

    async function optimizeImage(file, options = {}) {
        const maxDimension = options.maxDimension || OPTIMIZE_MAX_DIMENSION;
        const sizeThreshold = options.sizeThreshold ?? OPTIMIZE_SIZE_THRESHOLD;
        const quality = options.quality || 0.85;

        // No tocar GIFs (pueden ser animados) ni AVIF ya altamente comprimidos si no exceden límite
        if (file.type === 'image/gif' || (file.type === 'image/avif' && file.size <= sizeThreshold)) {
            return file;
        }

        let img;
        try {
            img = await loadImageFromFile(file);
        } catch {
            return file;
        }

        const needsResize = img.width > maxDimension || img.height > maxDimension;
        const needsCompress = file.size > sizeThreshold;

        if (!needsResize && !needsCompress) {
            return file;
        }

        let targetW = img.width;
        let targetH = img.height;
        if (needsResize) {
            const ratio = Math.min(maxDimension / img.width, maxDimension / img.height);
            targetW = Math.max(1, Math.round(img.width * ratio));
            targetH = Math.max(1, Math.round(img.height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const isPng = file.type === 'image/png';
        const hasAlpha = isPng ? canvasHasTransparency(ctx, targetW, targetH) : false;

        let candidateBlob = null;
        let targetMime = file.type;

        if (hasAlpha) {
            // PNG con transparencia: intentar WebP (preserva alfa) o mantener PNG
            const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.88);
            const pngBlob = await canvasToBlob(canvas, 'image/png');
            if (webpBlob && webpBlob.type === 'image/webp' && (!pngBlob || webpBlob.size < pngBlob.size)) {
                candidateBlob = webpBlob;
                targetMime = 'image/webp';
            } else if (pngBlob) {
                candidateBlob = pngBlob;
                targetMime = 'image/png';
            }
        } else {
            // Imagen opaca: preferir WebP si el navegador lo soporta y resulta más ligero que JPEG
            const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
            const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
            if (webpBlob && webpBlob.type === 'image/webp' && (!jpegBlob || webpBlob.size <= jpegBlob.size)) {
                candidateBlob = webpBlob;
                targetMime = 'image/webp';
            } else if (jpegBlob) {
                candidateBlob = jpegBlob;
                targetMime = 'image/jpeg';
            }
        }

        if (!candidateBlob) return file;

        // Solo reemplazar si se redimensionó o si efectivamente redujo el peso
        if (!needsResize && candidateBlob.size >= file.size) {
            return file;
        }

        return new File([candidateBlob], normalizeFileName(file.name, targetMime), {
            type: targetMime,
            lastModified: Date.now(),
        });
    }

    async function getAccessToken(supabaseClient) {
        const client =
            supabaseClient ||
            global.supabaseClient ||
            (global.App && global.App.supabase) ||
            null;

        if (!client || !client.auth || typeof client.auth.getSession !== 'function') {
            throw new Error('No se encontró un cliente de Supabase activo para autenticar la subida.');
        }

        const { data, error } = await client.auth.getSession();
        if (error || !data || !data.session || !data.session.access_token) {
            throw new Error('Debes iniciar sesión para subir imágenes.');
        }

        return data.session.access_token;
    }

    function validateImageUrl(rawUrl, options = {}) {
        const { allowEmpty = false } = options;
        const trimmed = String(rawUrl || '').trim();

        if (!trimmed) {
            return allowEmpty
                ? { valid: true, url: '' }
                : { valid: false, url: '', error: 'Introduce una URL de imagen válida.' };
        }

        if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed)) {
            return { valid: false, url: '', error: 'Esquema de URL no permitido.' };
        }

        let parsed;
        try {
            parsed = new URL(trimmed);
        } catch {
            return { valid: false, url: '', error: 'La URL ingresada no tiene un formato válido.' };
        }

        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return { valid: false, url: '', error: 'La URL debe comenzar con https:// o http://.' };
        }

        if (!parsed.hostname || !parsed.hostname.includes('.')) {
            return { valid: false, url: '', error: 'El dominio de la URL no es válido.' };
        }

        return { valid: true, url: parsed.toString() };
    }

    async function uploadFile(fileOrDataUrl, options = {}) {
        const {
            folder = 'general',
            supabase = null,
            optimize = true,
            filename = 'imagen',
            endpoint = R2_UPLOAD_ENDPOINT,
        } = options;

        let file;
        if (typeof fileOrDataUrl === 'string') {
            file = dataUrlToFile(fileOrDataUrl, filename);
        } else if (fileOrDataUrl instanceof File) {
            file = fileOrDataUrl;
        } else if (fileOrDataUrl instanceof Blob) {
            const mime = (fileOrDataUrl.type || 'image/jpeg').toLowerCase();
            file = new File([fileOrDataUrl], normalizeFileName(filename, mime), { type: mime });
        } else {
            throw new Error('Archivo de imagen inválido.');
        }

        const mime = (file.type || '').toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(mime)) {
            throw new Error('Formato no permitido. Usa JPG, PNG, WebP, GIF o AVIF.');
        }

        if (optimize) {
            file = await optimizeImage(file, options);
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
            const mb = (file.size / (1024 * 1024)).toFixed(2);
            throw new Error(`La imagen pesa ${mb} MB y supera el máximo permitido de 5 MB.`);
        }

        // Asegurar extensión coherente con MIME real antes de enviar al Worker
        const safeFile = new File([file], normalizeFileName(file.name, file.type), {
            type: file.type,
            lastModified: file.lastModified || Date.now(),
        });

        const token = await getAccessToken(supabase);
        const formData = new FormData();
        formData.append('file', safeFile);
        formData.append('folder', sanitizeFolder(folder));

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
            },
            body: formData,
        });

        let data = null;
        try {
            data = await response.json();
        } catch {
            // Respuesta no JSON
        }

        if (!response.ok || !data || !data.ok || !data.url) {
            const errMsg = (data && data.error) || `Error al subir imagen (HTTP ${response.status}).`;
            throw new Error(errMsg);
        }

        return { url: data.url, key: data.key };
    }

    function bindInputUploader({
        fileInput,
        urlInput,
        triggerBtn = null,
        previewImg = null,
        folder = 'general',
        supabase = null,
        onSuccess = null,
        onError = null,
    }) {
        if (!fileInput) return;
        if (fileInput.dataset.r2Bound === 'true') return;
        fileInput.dataset.r2Bound = 'true';

        if (triggerBtn) {
            triggerBtn.addEventListener('click', () => fileInput.click());
        }

        fileInput.addEventListener('change', async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;

            const btn = triggerBtn || fileInput.nextElementSibling;
            const originalHtml = btn ? btn.innerHTML : null;
            if (btn) {
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
                btn.disabled = true;
            }

            try {
                const { url, key } = await uploadFile(file, { folder, supabase });
                if (urlInput) {
                    urlInput.value = url;
                    urlInput.dispatchEvent(new Event('input', { bubbles: true }));
                }
                if (previewImg) {
                    previewImg.src = url;
                }
                if (typeof onSuccess === 'function') {
                    onSuccess({ url, key });
                }
            } catch (err) {
                console.error('[R2Uploader] Error en subida:', err);
                if (typeof onError === 'function') {
                    onError(err);
                } else {
                    alert(err.message || 'Hubo un error subiendo la imagen.');
                }
            } finally {
                if (btn && originalHtml !== null) {
                    btn.innerHTML = originalHtml;
                    btn.disabled = false;
                }
                fileInput.value = '';
            }
        });
    }

    const R2Uploader = {
        R2_UPLOAD_ENDPOINT,
        MAX_FILE_SIZE_BYTES,
        ALLOWED_MIME_TYPES: Array.from(ALLOWED_MIME_TYPES),
        ALLOWED_FOLDERS: Array.from(ALLOWED_FOLDERS),
        uploadFile,
        optimizeImage,
        dataUrlToFile,
        validateImageUrl,
        bindInputUploader,
    };

    global.R2Uploader = R2Uploader;
})(window);
