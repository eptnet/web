// =============================================================================
// Franja Editorial de Impacto y Alcance — Epistecnología (/js/impact-strip.js)
// Consume la RPC pública get_public_impact_stats() y muestra solo métricas > 0.
// =============================================================================

(() => {
    'use strict';

    let statsPromise = null;

    function formatCompact(value) {
        const num = Number(value || 0);
        if (!Number.isFinite(num) || num <= 0) return '0';
        if (num >= 1000000) return `${(num / 1000000).toFixed(num >= 10000000 ? 0 : 1).replace(/\.0$/, '')}M`;
        if (num >= 1000) return `${(num / 1000).toFixed(num >= 10000 ? 0 : 1).replace(/\.0$/, '')}K`;
        return num.toLocaleString('es-ES');
    }

    function escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fetchStats() {
        if (statsPromise) return statsPromise;
        const client = window.supabaseClient;
        if (!client) return Promise.resolve(null);
        statsPromise = client
            .rpc('get_public_impact_stats')
            .then(({ data, error }) => {
                if (error || !data) return null;
                return data;
            })
            .catch(() => null);
        return statsPromise;
    }

    function buildItems(stats) {
        const candidates = [
            { value: stats.total_doi_works, label: 'obras en Zenodo (CERN)', icon: 'fa-solid fa-fingerprint' },
            { value: stats.verified_authors_count, label: 'autores verificados', icon: 'fa-solid fa-circle-check' },
            { value: stats.magazine_readers, label: 'lectores de la Revista', icon: 'fa-solid fa-book-open-reader' },
            { value: stats.monthly_reach, label: 'alcance mensual', icon: 'fa-solid fa-earth-americas' },
            { value: stats.social_followers, label: 'seguidores en red', icon: 'fa-solid fa-users' },
            { value: stats.youtube_subscribers, label: 'suscriptores en YouTube', icon: 'fa-brands fa-youtube' },
            { value: stats.total_doi_views, label: 'lecturas en Repositorio', icon: 'fa-regular fa-eye' },
            { value: stats.total_doi_downloads, label: 'descargas preservadas', icon: 'fa-solid fa-download' },
        ];
        return candidates.filter((item) => Number(item.value) > 0);
    }

    async function hydrateMounts() {
        const mounts = Array.from(document.querySelectorAll('[data-ept-impact-strip]'));
        if (mounts.length === 0) return;

        const stats = await fetchStats();
        if (!stats) return;

        const items = buildItems(stats);
        if (items.length === 0) return;

        mounts.forEach((mount) => {
            const variant = mount.dataset.eptImpactStrip || 'default';
            const maxItems = variant === 'compact' ? 5 : 6;
            const visible = items.slice(0, maxItems);
            const heading = variant === 'invite'
                ? 'Respaldo y alcance del ecosistema Epistecnología'
                : (variant === 'authors' ? 'Comunidad e impacto vivo' : '');

            const itemsHtml = visible.map((item) => `
                <div class="ept-impact-item">
                    <span class="ept-impact-value">
                        <i class="${escapeHtml(item.icon)}" aria-hidden="true"></i>
                        <strong>${escapeHtml(formatCompact(item.value))}</strong>
                    </span>
                    <span class="ept-impact-label">${escapeHtml(item.label)}</span>
                </div>
            `).join('');

            const noteHtml = stats.custom_note && variant !== 'compact'
                ? `<p class="ept-impact-note">${escapeHtml(stats.custom_note)}</p>`
                : '';

            mount.innerHTML = `
                <div class="ept-impact-strip ept-impact-strip--${escapeHtml(variant)}" role="region" aria-label="Indicadores de alcance de Epistecnología">
                    ${heading ? `<span class="ept-impact-kicker">${escapeHtml(heading)}</span>` : ''}
                    <div class="ept-impact-grid">${itemsHtml}</div>
                    ${noteHtml}
                </div>
            `;
            mount.classList.add('is-ready');
        });
    }

    let started = false;
    function boot() {
        if (started) return;
        if (!window.supabaseClient) return;
        started = true;
        hydrateMounts();
    }

    if (window.supabaseClient) {
        boot();
    } else {
        document.addEventListener('mainReady', boot, { once: true });
        document.addEventListener('DOMContentLoaded', () => {
            boot();
            setTimeout(boot, 600);
        });
    }
})();
