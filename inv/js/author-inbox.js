// =============================================================================
// Bandeja de Entrada Exclusiva para Autores — Epistecnología (/inv/js/author-inbox.js)
// =============================================================================

(function (global) {
    'use strict';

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

    function safeUrl(raw) {
        if (!raw) return '';
        try {
            const url = new URL(String(raw), global.location.origin);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
                return url.toString();
            }
        } catch {
            // URL inválida
        }
        return '';
    }

    const CATEGORY_META = {
        doi_issued: { label: 'DOI Emitido', icon: 'fa-solid fa-fingerprint', cls: 'inbox-cat--doi' },
        editorial: { label: 'Mesa Editorial', icon: 'fa-solid fa-newspaper', cls: 'inbox-cat--editorial' },
        announcement: { label: 'Anuncio Oficial', icon: 'fa-solid fa-bullhorn', cls: 'inbox-cat--announce' },
        system: { label: 'Sistema', icon: 'fa-solid fa-circle-info', cls: 'inbox-cat--system' },
    };

    const AuthorInbox = {
        async fetchMessagesAndReads(supabase, userId) {
            const [msgRes, readRes] = await Promise.all([
                supabase
                    .from('author_inbox_messages')
                    .select('id, recipient_user_id, is_global, category, title, body, action_label, action_url, created_at')
                    .order('created_at', { ascending: false })
                    .limit(60),
                supabase
                    .from('author_inbox_reads')
                    .select('message_id')
                    .eq('user_id', userId),
            ]);

            if (msgRes.error) throw msgRes.error;
            const messages = msgRes.data || [];
            const readSet = new Set((readRes.data || []).map((r) => r.message_id));
            return { messages, readSet };
        },

        updateBadgeUI(unreadCount) {
            const badges = [
                document.getElementById('profile-inbox-badge'),
                ...document.querySelectorAll('[data-ws-inbox-badge="true"]'),
            ].filter(Boolean);

            badges.forEach((badge) => {
                if (unreadCount > 0) {
                    badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
                    badge.style.display = 'inline-flex';
                } else {
                    badge.textContent = '0';
                    badge.style.display = 'none';
                }
            });
        },

        async getUnreadCount(supabase, userId) {
            if (!supabase || !userId) return 0;
            try {
                const { messages, readSet } = await this.fetchMessagesAndReads(supabase, userId);
                const unread = messages.filter((m) => !readSet.has(m.id)).length;
                this.updateBadgeUI(unread);
                return unread;
            } catch (err) {
                console.warn('[AuthorInbox] Error consultando bandeja:', err);
                return 0;
            }
        },

        async markRead(supabase, userId, messageIds) {
            if (!supabase || !userId || !messageIds.length) return;
            const rows = messageIds.map((id) => ({
                message_id: id,
                user_id: userId,
                read_at: new Date().toISOString(),
            }));
            await supabase
                .from('author_inbox_reads')
                .upsert(rows, { onConflict: 'message_id,user_id' });
        },

        async renderInbox(containerEl, supabase, userId) {
            if (!containerEl || !supabase || !userId) return;
            containerEl.innerHTML = '<p class="form-hint"><i class="fa-solid fa-spinner fa-spin"></i> Cargando mensajes editoriales...</p>';

            try {
                const { messages, readSet } = await this.fetchMessagesAndReads(supabase, userId);
                const unreadIds = messages.filter((m) => !readSet.has(m.id)).map((m) => m.id);
                this.updateBadgeUI(unreadIds.length);

                if (messages.length === 0) {
                    containerEl.innerHTML = `
                        <div class="inbox-empty-state">
                            <i class="fa-regular fa-envelope-open"></i>
                            <h3>Tu bandeja editorial está al día</h3>
                            <p>Aquí recibirás avisos de emisión de DOI, notificaciones editoriales y comunicados exclusivos para autores de Epistecnología.</p>
                        </div>
                    `;
                    return;
                }

                const toolbarHtml = unreadIds.length > 0
                    ? `<div class="inbox-toolbar">
                            <span><strong>${unreadIds.length}</strong> mensaje(s) sin leer</span>
                            <button type="button" id="inbox-mark-all-btn" class="btn btn-secondary btn-sm">
                                <i class="fa-solid fa-check-double"></i> Marcar todo como leído
                            </button>
                       </div>`
                    : `<div class="inbox-toolbar"><span>Todos tus mensajes están leídos</span></div>`;

                const listHtml = messages.map((msg) => {
                    const isUnread = !readSet.has(msg.id);
                    const cat = CATEGORY_META[msg.category] || CATEGORY_META.editorial;
                    const safeHref = safeUrl(msg.action_url);
                    const dateStr = new Date(msg.created_at).toLocaleDateString('es-ES', {
                        year: 'numeric', month: 'short', day: 'numeric',
                    });

                    return `
                        <article class="inbox-item ${isUnread ? 'is-unread' : ''}" data-msg-id="${escapeAttr(msg.id)}">
                            <div class="inbox-item__top">
                                <div class="inbox-item__badges">
                                    <span class="inbox-cat-pill ${cat.cls}"><i class="${cat.icon}"></i> ${escapeHtml(cat.label)}</span>
                                    ${msg.is_global ? '<span class="inbox-scope-pill">Comunicado Global</span>' : '<span class="inbox-scope-pill">Mensaje Directo</span>'}
                                    ${isUnread ? '<span class="inbox-unread-dot">Nuevo</span>' : ''}
                                </div>
                                <span class="inbox-item__date">${escapeHtml(dateStr)}</span>
                            </div>
                            <h4 class="inbox-item__title">${escapeHtml(msg.title)}</h4>
                            <p class="inbox-item__body">${escapeHtml(msg.body)}</p>
                            <div class="inbox-item__actions">
                                ${safeHref ? `<a href="${escapeAttr(safeHref)}" class="btn btn-primary btn-sm">${escapeHtml(msg.action_label || 'Abrir enlace')}</a>` : ''}
                                ${isUnread ? `<button type="button" class="btn btn-secondary btn-sm inbox-mark-one-btn" data-id="${escapeAttr(msg.id)}">Marcar leído</button>` : ''}
                            </div>
                        </article>
                    `;
                }).join('');

                containerEl.innerHTML = `${toolbarHtml}<div class="inbox-list">${listHtml}</div>`;

                containerEl.querySelector('#inbox-mark-all-btn')?.addEventListener('click', async () => {
                    await this.markRead(supabase, userId, unreadIds);
                    this.renderInbox(containerEl, supabase, userId);
                });

                containerEl.querySelectorAll('.inbox-mark-one-btn').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const msgId = btn.dataset.id;
                        if (!msgId) return;
                        await this.markRead(supabase, userId, [msgId]);
                        this.renderInbox(containerEl, supabase, userId);
                    });
                });
            } catch (err) {
                console.error('[AuthorInbox] Error renderizando bandeja:', err);
                containerEl.innerHTML = '<p class="form-hint" style="color:var(--ept-danger);">No se pudo cargar tu bandeja en este momento.</p>';
            }
        },
    };

    global.AuthorInbox = AuthorInbox;
})(window);
