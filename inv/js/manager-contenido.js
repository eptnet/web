export const ContentManager = {
    listenersAttached: false,

    init() {
        if (!this.listenersAttached) {
            this.addEventListeners();
            this.listenersAttached = true;
        }
        this.fetchOnDemandVideos();
        this.fetchShorts();
    },

    addEventListeners() {
        document.getElementById('add-ondemand-form').addEventListener('submit', e => this.handleAddContent(e, 'ondemand'));
        document.getElementById('add-short-form').addEventListener('submit', e => this.handleAddContent(e, 'short'));
        document.getElementById('ondemand-list-container').addEventListener('click', e => this.handleDeleteClick(e, 'ondemand'));
        document.getElementById('shorts-list-container').addEventListener('click', e => this.handleDeleteClick(e, 'short'));
    },

    parseYouTubeInput(rawInput) {
        const raw = String(rawInput || '').trim();
        if (!raw) return { id: null, isShortUrl: false, isLongUrl: false };

        const isShortUrl = /youtube\.com\/shorts\//i.test(raw);
        const isLongUrl = /(youtube\.com\/watch\?|youtu\.be\/|youtube\.com\/live\/)/i.test(raw);

        // Si ya es un ID limpio de 11 caracteres
        if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
            return { id: raw, isShortUrl: false, isLongUrl: false };
        }

        const patterns = [
            /\/shorts\/([a-zA-Z0-9_-]{11})/i,
            /[?&]v=([a-zA-Z0-9_-]{11})/i,
            /youtu\.be\/([a-zA-Z0-9_-]{11})/i,
            /\/embed\/([a-zA-Z0-9_-]{11})/i,
            /\/live\/([a-zA-Z0-9_-]{11})/i
        ];

        for (const re of patterns) {
            const match = raw.match(re);
            if (match && match[1]) {
                return { id: match[1], isShortUrl, isLongUrl };
            }
        }

        return { id: null, isShortUrl, isLongUrl };
    },

    async handleAddContent(e, type) {
        e.preventDefault();
        const form = e.target;
        const parsed = this.parseYouTubeInput(form.youtube_video_id.value);

        if (!parsed.id) {
            alert('No se pudo reconocer un ID válido de YouTube. Pega la URL completa o el ID de 11 caracteres.');
            return;
        }

        let targetType = type;

        // Validación inteligente 1: Short pegado en Videos On-Demand (16:9)
        if (type === 'ondemand' && parsed.isShortUrl) {
            const redirectToShorts = confirm(
                '⚠️ Detectamos un enlace de YouTube Shorts (/shorts/...).\n\n' +
                'La sección "Videos On-Demand" es solo para videos horizontales 16:9.\n' +
                '¿Quieres guardarlo directamente en "Shorts / Minuto Cultural (9:16)"?'
            );
            if (!redirectToShorts) return;
            targetType = 'short';
        }

        // Validación inteligente 2: Video largo pegado en Shorts (9:16)
        if (type === 'short' && parsed.isLongUrl) {
            const proceedAnyway = confirm(
                '⚠️ El enlace pegado parece corresponder a un video horizontal estándar de YouTube (/watch o youtu.be).\n\n' +
                'La sección "Shorts / Minuto Cultural" está pensada solo para videos verticales 9:16.\n' +
                'Pulsa Aceptar solo si confirmas que este video es vertical 9:16, o Cancelar para agregarlo en Videos On-Demand.'
            );
            if (!proceedAnyway) return;
        }

        const tableName = targetType === 'ondemand' ? 'ondemand_videos' : 'shorts';
        const dataToInsert = targetType === 'ondemand'
            ? {
                youtube_video_id: parsed.id,
                title: (form.title?.value || '').trim() || `Video ${parsed.id}`
            }
            : {
                youtube_video_id: parsed.id,
                thumbnail_url: `https://i.ytimg.com/vi/${parsed.id}/hqdefault.jpg`
            };

        // Evitar duplicados antes de insertar
        const { data: existing } = await App.supabase
            .from(tableName)
            .select('id')
            .eq('youtube_video_id', parsed.id)
            .limit(1);

        if (existing && existing.length > 0) {
            alert(`Este video (${parsed.id}) ya existe en ${targetType === 'ondemand' ? 'Videos On-Demand' : 'Shorts / Minuto Cultural'}.`);
            return;
        }

        const { error } = await App.supabase.from(tableName).insert(dataToInsert);
        if (error) {
            console.error(`Error al añadir en ${tableName}:`, error);
            alert(`Error al añadir el ${targetType === 'ondemand' ? 'video' : 'Short'}.`);
        } else {
            form.reset();
            if (window.showToast) {
                window.showToast(
                    targetType === 'short' && type === 'ondemand'
                        ? '✅ Redirigido y guardado correctamente en Shorts / Minuto Cultural.'
                        : '✅ Contenido añadido correctamente.'
                );
            }
            this.fetchOnDemandVideos();
            this.fetchShorts();
        }
    },

    async handleDeleteClick(e, type) {
        if (!e.target.matches('.delete-btn')) return;
        const id = e.target.dataset.id;
        const tableName = type === 'ondemand' ? 'ondemand_videos' : 'shorts';

        if (confirm(`¿Estás seguro de que quieres borrar este ${type === 'ondemand' ? 'video' : 'Short'}?`)) {
            const { error } = await App.supabase.from(tableName).delete().eq('id', id);
            if (error) alert(`Error al borrar el ${type}.`);
            else type === 'ondemand' ? this.fetchOnDemandVideos() : this.fetchShorts();
        }
    },

    async fetchOnDemandVideos() {
        const { data } = await App.supabase.from('ondemand_videos').select('*').order('created_at', { ascending: false });
        this.renderVideoList(data, 'ondemand-list-container');
    },

    async fetchShorts() {
        const { data } = await App.supabase.from('shorts').select('*').order('created_at', { ascending: false });
        this.renderVideoList(data, 'shorts-list-container');
    },

    renderVideoList(videos, containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        if (!videos || videos.length === 0) {
            container.innerHTML = '<p style="font-size: 0.85rem; color: var(--color-text-secondary);">No hay elementos añadidos.</p>';
            return;
        }
        container.innerHTML = videos.map(video => `
            <div class="video-list-item">
                <img src="${video.thumbnail_url || `https://i.ytimg.com/vi/${video.youtube_video_id}/mqdefault.jpg`}" alt="miniatura" style="width: 64px; height: 36px; object-fit: cover; border-radius: 6px; flex-shrink: 0;">
                <span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${video.title || video.youtube_video_id}</span>
                <button class="delete-btn" data-id="${video.id}" title="Eliminar">&times;</button>
            </div>
        `).join('');
    }
};
