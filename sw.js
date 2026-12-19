// =============================================================================
// Service Worker — Epistecnología PWA (/sw.js)
// - Versión: ept-cache-v9-coverflow-vitrina (purga inmediata de cachés anteriores)
// - Estrategia Network-First para documentos HTML, CSS y JS del mismo origen
// - Nunca cachea Supabase, APIs externas, OAuth, /doi-pdf, invitaciones /i/* ni peticiones no-GET
// - Cero interceptores legados de proxy de imágenes externas
// =============================================================================

const CACHE_NAME = 'ept-cache-v9-coverflow-vitrina';

// 1. Instalación: activación inmediata sin esperar cierre de pestañas previas
self.addEventListener('install', () => {
    self.skipWaiting();
});

// 2. Activación: borra todas las cachés obsoletas y toma control inmediato
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

function shouldBypassCache(request) {
    if (request.method !== 'GET') return true;

    let url;
    try {
        url = new URL(request.url);
    } catch {
        return true;
    }

    // Nunca interceptar otros orígenes (Supabase, Pollinations, R2, CDNs, OAuth, YouTube, etc.)
    if (url.origin !== self.location.origin) return true;

    // Nunca cachear callbacks de autenticación ni endpoints dinámicos
    if (
        url.searchParams.has('code') ||
        url.searchParams.has('state') ||
        url.searchParams.has('access_token') ||
        url.pathname.startsWith('/api/') ||
        url.pathname.startsWith('/functions/') ||
        url.pathname.startsWith('/i/') ||
        url.pathname === '/doi-pdf' ||
        url.pathname.startsWith('/doi-pdf/')
    ) {
        return true;
    }

    return false;
}

// 3. Estrategia Network-First segura con fallback limpio a caché offline
self.addEventListener('fetch', (event) => {
    if (shouldBypassCache(event.request)) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((networkResponse) => {
                // Solo almacenamos respuestas válidas y completas del propio origen
                if (
                    networkResponse &&
                    networkResponse.ok &&
                    networkResponse.type === 'basic'
                ) {
                    const responseToCache = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseToCache).catch(() => {});
                    });
                }
                return networkResponse;
            })
            .catch(async () => {
                const cached = await caches.match(event.request);
                if (cached) return cached;

                if (event.request.mode === 'navigate') {
                    const fallbackHub = await caches.match('/app.html');
                    if (fallbackHub) return fallbackHub;
                    const fallbackHome = await caches.match('/');
                    if (fallbackHome) return fallbackHome;

                    return new Response(
                        '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión — Epistecnología</title></head><body style="font-family:Inter,system-ui,sans-serif;background:#faf8f5;color:#141413;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;"><div><h1 style="margin:0 0 8px;">Sin conexión a internet</h1><p style="color:#4a4845;margin:0 0 16px;">Reconéctate para cargar el contenido actualizado de Epistecnología.</p><button onclick="location.reload()" style="background:#b72a1e;color:#fff;border:none;padding:10px 18px;border-radius:999px;font-weight:600;cursor:pointer;">Reintentar</button></div></body></html>',
                        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                    );
                }

                return new Response('', { status: 504 });
            })
    );
});
