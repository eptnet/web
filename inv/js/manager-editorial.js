// =============================================================================
// Mesa Editorial DOI (Admin) — Epistecnología (/inv/js/manager-editorial.js)
// Gestiona cola editorial, creación bidireccional Substack/PDF, invitaciones /i/<token>,
// emisión oficial de DOI en Zenodo (CERN), sync de comunidad y envíos a bandeja.
// =============================================================================

import { generateEditorialPdfBlob } from './editorial-pdf.js';
import { generateAndUploadInvitationOg } from './invitation-og-card.js';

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

function slugify(raw) {
    const base = String(raw || 'articulo')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 70);
    return base || 'articulo-ept';
}

const STATUS_BADGES = {
    draft: { label: 'Borrador', cls: 'ept-badge--neutral' },
    pending_review: { label: 'En revisión', cls: 'ept-badge--warning' },
    author_confirmed: { label: 'Autor confirmado', cls: 'ept-badge--info' },
    published: { label: 'DOI publicado', cls: 'ept-badge--success' },
    archived: { label: 'Archivado', cls: 'ept-badge--neutral' },
};

export const EditorialManager = {
    initialized: false,
    publications: [],
    invitationsByPubId: new Map(),
    filterStatus: 'all',

    init() {
        if (!this.initialized) {
            this.bindEvents();
            this.initialized = true;
        }
        this.loadAll();
    },

    get supabase() {
        return window.App?.supabase || window.supabaseClient;
    },

    toast(msg) {
        if (window.showToast) window.showToast(msg);
        else alert(msg);
    },

    bindEvents() {
        const root = document.getElementById('editorial-section');
        if (!root) return;

        root.addEventListener('click', (e) => {
            const tabBtn = e.target.closest('.editorial-subtab-btn');
            if (tabBtn) {
                const target = tabBtn.dataset.edTab;
                root.querySelectorAll('.editorial-subtab-btn').forEach((b) => b.classList.remove('active'));
                root.querySelectorAll('.editorial-subtab-panel').forEach((p) => p.classList.remove('active'));
                tabBtn.classList.add('active');
                document.getElementById(target)?.classList.add('active');
                return;
            }

            const filterBtn = e.target.closest('.editorial-filter-pill');
            if (filterBtn) {
                root.querySelectorAll('.editorial-filter-pill').forEach((b) => b.classList.remove('active'));
                filterBtn.classList.add('active');
                this.filterStatus = filterBtn.dataset.status || 'all';
                this.renderQueue();
                return;
            }

            const actionBtn = e.target.closest('[data-ed-action]');
            if (actionBtn) {
                const action = actionBtn.dataset.edAction;
                const pubId = actionBtn.dataset.pubId;
                if (action === 'emit-doi') this.handleEmitDoi(pubId, actionBtn);
                else if (action === 'create-invite') this.handleCreateInvitation(pubId, actionBtn);
                else if (action === 'regenerate-invite-og') this.handleRegenerateInviteOg(pubId, actionBtn.dataset.token, actionBtn);
                else if (action === 'send-invite-email') this.handleSendInviteEmail(actionBtn.dataset.token, actionBtn);
                else if (action === 'copy-invite') this.handleCopyInvite(actionBtn.dataset.token);
                else if (action === 'edit-pub') this.openEditIntoForm(pubId);
                else if (action === 'preview-pdf') this.handlePreviewPdf(pubId);
            }
        });

        // Auto-slug en formulario bidireccional
        const titleInput = document.getElementById('ed-pub-title');
        const slugInput = document.getElementById('ed-pub-slug');
        if (titleInput && slugInput) {
            titleInput.addEventListener('input', () => {
                if (!slugInput.dataset.manualEdited && !document.getElementById('ed-pub-id')?.value) {
                    slugInput.value = slugify(titleInput.value);
                }
            });
            slugInput.addEventListener('input', () => {
                slugInput.dataset.manualEdited = slugInput.value.trim() ? '1' : '';
            });
        }

        // Subida portada a Cloudflare R2
        if (window.R2Uploader) {
            window.R2Uploader.bindInputUploader({
                fileInput: document.getElementById('ed-pub-cover-file'),
                urlInput: document.getElementById('ed-pub-cover-url'),
                triggerBtn: document.getElementById('ed-pub-cover-upload-btn'),
                folder: 'covers',
                supabase: this.supabase,
            });
        }

        document.getElementById('ed-bidirectional-form')?.addEventListener('submit', (e) => this.handleSavePublication(e));
        document.getElementById('ed-form-reset-btn')?.addEventListener('click', () => this.resetBidirectionalForm());
        document.getElementById('ed-sync-zenodo-btn')?.addEventListener('click', (e) => this.handleSyncZenodo(e.currentTarget));
        document.getElementById('ed-inbox-compose-form')?.addEventListener('submit', (e) => this.handleSendInboxMessage(e));
        document.getElementById('ed-inbox-scope')?.addEventListener('change', (e) => {
            const wrap = document.getElementById('ed-inbox-recipient-wrap');
            if (wrap) wrap.style.display = e.target.value === 'global' ? 'none' : 'block';
        });
        document.getElementById('ed-impact-metrics-form')?.addEventListener('submit', (e) => this.handleSaveImpactMetrics(e));
    },

    async loadAll() {
        const listEl = document.getElementById('editorial-queue-list');
        if (listEl) listEl.innerHTML = '<p class="ed-loading"><i class="fa-solid fa-spinner fa-spin"></i> Cargando fichas editoriales...</p>';

        try {
            const [pubsRes, invsRes, authorsRes] = await Promise.all([
                this.supabase
                    .from('doi_publications')
                    .select('*')
                    .order('created_at', { ascending: false }),
                this.supabase
                    .from('doi_author_invitations')
                    .select('*')
                    .order('created_at', { ascending: false }),
                this.supabase
                    .from('profiles')
                    .select('id, display_name, username, orcid')
                    .order('display_name', { ascending: true }),
            ]);

            if (pubsRes.error) throw pubsRes.error;
            this.publications = pubsRes.data || [];

            this.invitationsByPubId.clear();
            (invsRes.data || []).forEach((inv) => {
                if (!this.invitationsByPubId.has(inv.publication_id)) {
                    this.invitationsByPubId.set(inv.publication_id, inv);
                }
            });

            this.populateRecipientsSelect(authorsRes.data || []);
            this.renderQueue();
            this.loadImpactMetrics();
        } catch (err) {
            console.error('[EditorialManager] Error cargando Mesa Editorial:', err);
            if (listEl) {
                listEl.innerHTML = `<p style="color:var(--ept-danger);">Error cargando fichas: ${escapeHtml(err.message)}</p>`;
            }
        }
    },

    populateRecipientsSelect(profiles) {
        const sel = document.getElementById('ed-inbox-recipient');
        if (!sel) return;
        sel.innerHTML = '<option value="">Selecciona un investigador...</option>' +
            profiles.map((p) => {
                const label = `${p.display_name || 'Investigador'}${p.username ? ` (@${p.username})` : ''}${p.orcid ? ' · ORCID' : ''}`;
                return `<option value="${escapeAttr(p.id)}">${escapeHtml(label)}</option>`;
            }).join('');
    },

    renderQueue() {
        const listEl = document.getElementById('editorial-queue-list');
        if (!listEl) return;

        const filtered = this.publications.filter((pub) => {
            if (this.filterStatus === 'all') return true;
            return pub.status === this.filterStatus;
        });

        if (filtered.length === 0) {
            listEl.innerHTML = '<div class="ed-empty">No hay publicaciones en esta categoría todavía.</div>';
            return;
        }

        listEl.innerHTML = filtered.map((pub) => {
            const st = STATUS_BADGES[pub.status] || STATUS_BADGES.draft;
            const inv = this.invitationsByPubId.get(pub.id);
            const authorLabel = pub.primary_author_name || 'Sin autor principal';
            const orcidLabel = pub.primary_author_orcid ? ` · ORCID ${pub.primary_author_orcid}` : '';
            const hasPdf = Boolean(pub.pdf_storage_path || pub.origin === 'platform_editor');
            const isStaticLocalPort = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') && window.location.port === '5500';
            const detailUrl = isStaticLocalPort
                ? `/doi-articulo.html?slug=${encodeURIComponent(pub.slug || pub.id)}`
                : `/doi/${encodeURIComponent(pub.slug || pub.id)}`;

            let inviteHtml = '';
            if (inv) {
                const inviteUrl = `https://epistecnologia.com/i/${inv.token}`;
                const ogThumbHtml = inv.og_image_url
                    ? `<a href="${escapeAttr(inv.og_image_url)}" target="_blank" rel="noopener noreferrer" class="ed-invite-og-thumb" title="Abrir portada OG 1200×630">
                            <img src="${escapeAttr(inv.og_image_url)}" alt="Portada OG invitación">
                       </a>`
                    : '';
                inviteHtml = `
                    <div class="ed-invite-strip">
                        <div class="ed-invite-main">
                            ${ogThumbHtml}
                            <span><i class="fa-solid fa-link"></i> Invitación: <strong>${escapeHtml(inv.status)}</strong> · <code>/i/${escapeHtml(inv.token.slice(0, 10))}…</code></span>
                        </div>
                        <div class="ed-invite-actions">
                            <button type="button" class="btn-secondary btn-xs" data-ed-action="regenerate-invite-og" data-pub-id="${escapeAttr(pub.id)}" data-token="${escapeAttr(inv.token)}">
                                <i class="fa-solid fa-image"></i> ${inv.og_image_url ? 'Regenerar portada OG' : 'Generar portada OG'}
                            </button>
                            <button type="button" class="btn-secondary btn-xs" data-ed-action="copy-invite" data-token="${escapeAttr(inv.token)}">
                                <i class="fa-regular fa-copy"></i> Copiar msg WhatsApp
                            </button>
                            ${inv.author_email ? `<button type="button" class="btn-secondary btn-xs" data-ed-action="send-invite-email" data-token="${escapeAttr(inv.token)}"><i class="fa-solid fa-envelope"></i> Enviar email</button>` : ''}
                            <a href="${escapeAttr(inviteUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-xs">Abrir /i/</a>
                        </div>
                    </div>
                `;
            }

            return `
                <article class="ed-pub-card ept-bento-card">
                    <div class="ed-pub-card__top">
                        <div class="ed-pub-badges">
                            <span class="ept-badge ${st.cls}">${escapeHtml(st.label)}</span>
                            <span class="ept-badge ept-badge--neutral">${escapeHtml(pub.origin)}</span>
                            ${pub.doi ? `<a href="https://doi.org/${escapeAttr(pub.doi)}" target="_blank" rel="noopener noreferrer" class="ept-badge ept-badge--accent">${escapeHtml(pub.doi)}</a>` : ''}
                        </div>
                        <span class="ed-pub-date">${new Date(pub.created_at).toLocaleDateString('es-ES')}</span>
                    </div>

                    <h3 class="ed-pub-title">${escapeHtml(pub.title)}</h3>
                    <p class="ed-pub-meta">
                        <strong>Autor:</strong> ${escapeHtml(authorLabel)}${escapeHtml(orcidLabel)}
                        ${pub.primary_author_email ? ` · ${escapeHtml(pub.primary_author_email)}` : ''}
                    </p>
                    <p class="ed-pub-summary">${escapeHtml((pub.summary || '').slice(0, 220))}</p>

                    ${inviteHtml}

                    <div class="ed-pub-actions">
                        <button type="button" class="btn-secondary btn-sm" data-ed-action="edit-pub" data-pub-id="${escapeAttr(pub.id)}">
                            <i class="fa-solid fa-pen"></i> Editar ficha
                        </button>
                        ${!inv ? `
                            <button type="button" class="btn-secondary btn-sm" data-ed-action="create-invite" data-pub-id="${escapeAttr(pub.id)}">
                                <i class="fa-solid fa-user-plus"></i> Generar link /i/
                            </button>
                        ` : ''}
                        ${pub.origin === 'platform_editor' && pub.body_content ? `
                            <button type="button" class="btn-secondary btn-sm" data-ed-action="preview-pdf" data-pub-id="${escapeAttr(pub.id)}">
                                <i class="fa-solid fa-file-pdf"></i> Vista previa PDF
                            </button>
                        ` : ''}
                        ${pub.status !== 'published' ? `
                            <button type="button" class="btn-primary btn-sm" data-ed-action="emit-doi" data-pub-id="${escapeAttr(pub.id)}" ${!hasPdf ? 'disabled title="Sube primero un PDF desde Editar ficha"' : ''}>
                                <i class="fa-solid fa-fingerprint"></i> Aprobar y Emitir DOI (Zenodo)
                            </button>
                        ` : `
                            <a href="${escapeAttr(detailUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-sm">
                                <i class="fa-solid fa-arrow-up-right-from-square"></i> Ver en /doi
                            </a>
                        `}
                    </div>
                </article>
            `;
        }).join('');
    },

    resetBidirectionalForm() {
        const form = document.getElementById('ed-bidirectional-form');
        form?.reset();
        const idEl = document.getElementById('ed-pub-id');
        if (idEl) idEl.value = '';
        const slugEl = document.getElementById('ed-pub-slug');
        if (slugEl) slugEl.dataset.manualEdited = '';
        const pdfStatus = document.getElementById('ed-pub-pdf-status');
        if (pdfStatus) pdfStatus.textContent = '';
    },

    openEditIntoForm(pubId) {
        const pub = this.publications.find((p) => p.id === pubId);
        if (!pub) return;

        document.getElementById('ed-pub-id').value = pub.id;
        document.getElementById('ed-pub-title').value = pub.title || '';
        const slugEl = document.getElementById('ed-pub-slug');
        slugEl.value = pub.slug || '';
        slugEl.dataset.manualEdited = '1';
        document.getElementById('ed-pub-origin').value = pub.origin || 'substack_pdf';
        document.getElementById('ed-pub-type').value = pub.publication_type || 'article';
        document.getElementById('ed-pub-license').value = pub.license || 'cc-by-4.0';
        document.getElementById('ed-pub-summary').value = pub.summary || '';
        document.getElementById('ed-pub-substack-url').value = pub.substack_url || '';
        document.getElementById('ed-pub-cover-url').value = pub.cover_url || '';
        document.getElementById('ed-pub-source-doi').value = pub.source_doi || '';
        document.getElementById('ed-pub-source-url').value = pub.source_url || '';
        document.getElementById('ed-pub-keywords').value = Array.isArray(pub.keywords) ? pub.keywords.join(', ') : '';
        document.getElementById('ed-pub-author-name').value = pub.primary_author_name || '';
        document.getElementById('ed-pub-author-email').value = pub.primary_author_email || '';
        document.getElementById('ed-pub-author-orcid').value = pub.primary_author_orcid || '';

        const leadAff = Array.isArray(pub.authors) && pub.authors[0]?.affiliation ? pub.authors[0].affiliation : '';
        document.getElementById('ed-pub-author-aff').value = leadAff;

        const pdfStatus = document.getElementById('ed-pub-pdf-status');
        if (pdfStatus) {
            pdfStatus.textContent = pub.pdf_storage_path
                ? `PDF ya cargado en zenodo-uploads (${pub.pdf_storage_path.split('/').pop()}). Puedes reemplazarlo subiendo otro.`
                : (pub.origin === 'platform_editor' ? 'El PDF se generará automáticamente desde Editor.js al emitir el DOI.' : 'Aún no hay PDF cargado para Zenodo.');
        }

        // Cambiar a la pestaña del formulario
        document.querySelector('.editorial-subtab-btn[data-ed-tab="ed-tab-create"]')?.click();
    },

    async handleSavePublication(e) {
        e.preventDefault();
        const btn = document.getElementById('ed-pub-save-btn');
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';

        try {
            const existingId = document.getElementById('ed-pub-id').value.trim();
            const existingPub = existingId ? this.publications.find((p) => p.id === existingId) : null;
            const title = document.getElementById('ed-pub-title').value.trim();
            const slug = slugify(document.getElementById('ed-pub-slug').value.trim() || title);
            const origin = document.getElementById('ed-pub-origin').value || 'substack_pdf';
            const authorName = document.getElementById('ed-pub-author-name').value.trim();
            const authorEmail = document.getElementById('ed-pub-author-email').value.trim().toLowerCase() || null;
            const authorAff = document.getElementById('ed-pub-author-aff').value.trim();
            const authorOrcid = document.getElementById('ed-pub-author-orcid').value.trim().replace(/^https?:\/\/orcid\.org\//i, '') || null;

            let pdfStoragePath = existingPub?.pdf_storage_path || null;
            const pdfFile = document.getElementById('ed-pub-pdf-file')?.files?.[0];
            if (pdfFile) {
                if (pdfFile.size > 50 * 1024 * 1024) {
                    throw new Error('El PDF supera el límite de 50 MB.');
                }
                const cleanExt = pdfFile.name.split('.').pop() || 'pdf';
                const path = `editorial/${Date.now()}-${slug}.${cleanExt}`;
                const { error: upErr } = await this.supabase.storage
                    .from('zenodo-uploads')
                    .upload(path, pdfFile, { upsert: true });
                if (upErr) throw upErr;
                pdfStoragePath = path;
            }

            const coauthorsRaw = document.getElementById('ed-pub-coauthors')?.value.trim() || '';
            const coauthors = coauthorsRaw
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((line) => {
                    const [name, aff, orcid] = line.split('|').map((s) => (s || '').trim());
                    return { name, affiliation: aff || '', orcid: (orcid || '').replace(/^https?:\/\/orcid\.org\//i, '') };
                });

            const authors = [
                {
                    name: authorName,
                    email: authorEmail || '',
                    affiliation: authorAff,
                    orcid: authorOrcid || '',
                    user_id: existingPub?.primary_author_user_id || null,
                },
                ...coauthors,
            ];

            const keywords = (document.getElementById('ed-pub-keywords').value || '')
                .split(',')
                .map((k) => k.trim())
                .filter(Boolean);

            const payload = {
                slug,
                origin,
                status: existingPub?.status || 'pending_review',
                title,
                summary: document.getElementById('ed-pub-summary').value.trim(),
                cover_url: document.getElementById('ed-pub-cover-url').value.trim() || null,
                publication_type: document.getElementById('ed-pub-type').value || 'article',
                keywords,
                license: document.getElementById('ed-pub-license').value || 'cc-by-4.0',
                authors,
                primary_author_name: authorName,
                primary_author_email: authorEmail,
                primary_author_orcid: authorOrcid,
                substack_url: document.getElementById('ed-pub-substack-url').value.trim() || null,
                source_doi: document.getElementById('ed-pub-source-doi').value.trim() || null,
                source_url: document.getElementById('ed-pub-source-url').value.trim() || null,
                pdf_storage_path: pdfStoragePath,
                submitted_by: existingPub?.submitted_by || window.App.userId,
            };

            if (existingId) {
                const { error } = await this.supabase.from('doi_publications').update(payload).eq('id', existingId);
                if (error) throw error;
            } else {
                const { error } = await this.supabase.from('doi_publications').insert(payload);
                if (error) throw error;
            }

            this.toast('✅ Ficha editorial guardada.');
            this.resetBidirectionalForm();
            await this.loadAll();
            document.querySelector('.editorial-subtab-btn[data-ed-tab="ed-tab-queue"]')?.click();
        } catch (err) {
            console.error('[EditorialManager] Error guardando ficha:', err);
            this.toast(`❌ Error: ${err.message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Ficha Editorial';
        }
    },

    async handleCreateInvitation(pubId, btn) {
        const pub = this.publications.find((p) => p.id === pubId);
        if (!pub) return;

        btn.disabled = true;
        const origHtml = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generando invitación y portada OG...';
        try {
            const bytes = new Uint8Array(18);
            crypto.getRandomValues(bytes);
            const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

            let ogImageUrl = null;
            try {
                const uploaded = await generateAndUploadInvitationOg({
                    title: pub.title,
                    authorName: pub.primary_author_name || 'Autor/a',
                    slug: pub.slug,
                    id: pub.id,
                    token,
                    supabase: this.supabase,
                });
                ogImageUrl = uploaded?.url || null;
            } catch (ogErr) {
                console.warn('[EditorialManager] No se pudo generar portada OG automática:', ogErr);
            }

            const { error } = await this.supabase.from('doi_author_invitations').insert({
                token,
                publication_id: pub.id,
                author_name: pub.primary_author_name || 'Autor/a',
                author_email: pub.primary_author_email || null,
                author_affiliation: Array.isArray(pub.authors) && pub.authors[0]?.affiliation ? pub.authors[0].affiliation : null,
                author_orcid: pub.primary_author_orcid || null,
                consent_license: pub.license || 'cc-by-4.0',
                og_image_url: ogImageUrl,
                status: 'pending_confirmation',
                invited_by: window.App.userId,
            });
            if (error) throw error;

            await this.loadAll();
            this.handleCopyInvite(token);
            if (ogImageUrl) {
                this.toast('✅ Invitación y portada OG (1200×630) generadas en R2.');
            }
        } catch (err) {
            this.toast(`❌ No se pudo crear la invitación: ${err.message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    },

    async handleRegenerateInviteOg(pubId, token, btn) {
        const pub = this.publications.find((p) => p.id === pubId);
        if (!pub || !token) return;

        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Generando...';
        try {
            const uploaded = await generateAndUploadInvitationOg({
                title: pub.title,
                authorName: pub.primary_author_name || 'Autor/a',
                slug: pub.slug,
                id: pub.id,
                token,
                supabase: this.supabase,
            });
            if (!uploaded?.url) throw new Error('No se obtuvo la URL de la portada OG.');

            const { error } = await this.supabase
                .from('doi_author_invitations')
                .update({ og_image_url: uploaded.url })
                .eq('token', token);
            if (error) throw error;

            await this.loadAll();
            this.toast('✅ Portada OG 1200×630 actualizada en Cloudflare R2.');
        } catch (err) {
            this.toast(`❌ Error generando portada OG: ${err.message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    },

    async handleCopyInvite(token) {
        const url = `https://epistecnologia.com/i/${token}`;
        const msg = `Hola, te compartimos el enlace oficial de Epistecnología (ISSN 3119-7108 · Depósito Legal N° 2025-10424) para confirmar tus datos y emitir el DOI de tu artículo en Zenodo (CERN) sin costo:\n${url}`;
        try {
            await navigator.clipboard.writeText(msg);
            this.toast('🔗 Mensaje e invitación /i/ copiados para WhatsApp.');
        } catch {
            this.toast(url);
        }
    },

    async handleSendInviteEmail(token, btn) {
        if (!token) return;
        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        try {
            const { data, error } = await this.supabase.functions.invoke('doi-invitation-api', {
                body: { action: 'send_email', token },
            });
            if (error || data?.error) throw new Error(data?.error || error?.message || 'Error enviando correo');
            this.toast('📧 Correo de invitación enviado con éxito.');
        } catch (err) {
            this.toast(`❌ Error enviando correo: ${err.message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    },

    handlePreviewPdf(pubId) {
        const pub = this.publications.find((p) => p.id === pubId);
        if (!pub) return;
        try {
            const blob = generateEditorialPdfBlob(pub);
            const url = URL.createObjectURL(blob);
            window.open(url, '_blank', 'noopener,noreferrer');
        } catch (err) {
            this.toast(`❌ ${err.message}`);
        }
    },

    async handleEmitDoi(pubId, btn) {
        const pub = this.publications.find((p) => p.id === pubId);
        if (!pub) return;
        if (!confirm(`¿Emitir DOI oficial en Zenodo (CERN) para "${pub.title}"? Esta acción es permanente.`)) return;

        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Minteando DOI...';

        try {
            let filePath = pub.pdf_storage_path;

            if (!filePath && pub.origin === 'platform_editor') {
                const pdfBlob = generateEditorialPdfBlob(pub);
                filePath = `editorial/auto-${pub.slug || pub.id}-${Date.now()}.pdf`;
                const { error: upErr } = await this.supabase.storage
                    .from('zenodo-uploads')
                    .upload(filePath, pdfBlob, { contentType: 'application/pdf', upsert: true });
                if (upErr) throw upErr;
            }

            if (!filePath) {
                throw new Error('No existe un archivo PDF cargado para enviar a Zenodo.');
            }

            const authorsPayload = Array.isArray(pub.authors) && pub.authors.length > 0
                ? pub.authors
                : [{ name: pub.primary_author_name || 'Autor', orcid: pub.primary_author_orcid || '' }];

            const { data, error } = await this.supabase.functions.invoke('create-zenodo-doi', {
                body: {
                    filePath,
                    publicationId: pub.id,
                    metadata: {
                        title: pub.title,
                        description: pub.summary || pub.title,
                        authors: authorsPayload,
                        keywords: pub.keywords || [],
                        license: pub.license || 'cc-by-4.0',
                        publicationType: pub.publication_type || 'article',
                        sourceDoi: pub.source_doi || '',
                        sourceUrl: pub.source_url || '',
                        substackUrl: pub.substack_url || '',
                        slug: pub.slug,
                    },
                },
            });

            if (error || data?.error) throw new Error(data?.error || error?.message || 'Error en Zenodo');

            this.toast(`✅ DOI emitido con éxito: ${data.doi}`);
            await this.loadAll();
        } catch (err) {
            console.error('[EditorialManager] Error emitiendo DOI:', err);
            this.toast(`❌ ${err.message}`);
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    },

    async handleSyncZenodo(btn) {
        const resultEl = document.getElementById('ed-sync-zenodo-result');
        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando...';
        if (resultEl) resultEl.textContent = '';

        try {
            const { data, error } = await this.supabase.functions.invoke('sync-zenodo-community', { body: {} });
            if (error || data?.error) throw new Error(data?.error || error?.message || 'Fallo al sincronizar');
            if (resultEl) {
                resultEl.innerHTML = `✅ Sincronización completada: <strong>${data.total}</strong> registros leídos · <strong>${data.inserted}</strong> nuevos · <strong>${data.updated}</strong> actualizados.`;
            }
            await this.loadAll();
        } catch (err) {
            if (resultEl) resultEl.textContent = `❌ ${err.message}`;
        } finally {
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    },

    async handleSendInboxMessage(e) {
        e.preventDefault();
        const btn = document.getElementById('ed-inbox-send-btn');
        const scope = document.getElementById('ed-inbox-scope').value;
        const recipientId = document.getElementById('ed-inbox-recipient').value;
        const category = document.getElementById('ed-inbox-category').value;
        const title = document.getElementById('ed-inbox-title').value.trim();
        const body = document.getElementById('ed-inbox-body').value.trim();
        const actionLabel = document.getElementById('ed-inbox-action-label').value.trim() || null;
        const actionUrl = document.getElementById('ed-inbox-action-url').value.trim() || null;

        if (scope === 'direct' && !recipientId) {
            this.toast('Selecciona un investigador destinatario.');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Enviando...';
        try {
            const { error } = await this.supabase.from('author_inbox_messages').insert({
                recipient_user_id: scope === 'global' ? null : recipientId,
                sender_user_id: window.App.userId,
                is_global: scope === 'global',
                category,
                title,
                body,
                action_label: actionLabel,
                action_url: actionUrl,
            });
            if (error) throw error;

            this.toast('📬 Mensaje enviado a la Bandeja de Autores.');
            e.target.reset();
            const wrap = document.getElementById('ed-inbox-recipient-wrap');
            if (wrap) wrap.style.display = 'block';
        } catch (err) {
            this.toast(`❌ Error enviando mensaje: ${err.message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Enviar Mensaje a Bandeja';
        }
    },

    async loadImpactMetrics() {
        try {
            const { data, error } = await this.supabase.rpc('get_public_impact_stats');
            if (error || !data) return;

            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = Number(val || 0).toLocaleString('es-ES');
            };
            setText('ed-impact-doi-works', data.total_doi_works);
            setText('ed-impact-verified-authors', data.verified_authors_count);
            setText('ed-impact-doi-views', data.total_doi_views);
            setText('ed-impact-doi-downloads', data.total_doi_downloads);
            setText('ed-impact-searches', data.searches_count);

            const setInput = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.value = val ?? '';
            };
            setInput('ed-metric-magazine-readers', data.magazine_readers ?? 0);
            setInput('ed-metric-social-followers', data.social_followers ?? 0);
            setInput('ed-metric-youtube-subs', data.youtube_subscribers ?? 0);
            setInput('ed-metric-monthly-reach', data.monthly_reach ?? 0);
            setInput('ed-metric-custom-note', data.custom_note || '');
        } catch (err) {
            console.warn('[EditorialManager] Error cargando métricas de impacto:', err);
        }
    },

    async handleSaveImpactMetrics(e) {
        e.preventDefault();
        const btn = document.getElementById('ed-impact-save-btn');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        }
        try {
            const toInt = (id) => Math.max(0, parseInt(document.getElementById(id)?.value || '0', 10) || 0);
            const payload = {
                id: 1,
                magazine_readers: toInt('ed-metric-magazine-readers'),
                social_followers: toInt('ed-metric-social-followers'),
                youtube_subscribers: toInt('ed-metric-youtube-subs'),
                monthly_reach: toInt('ed-metric-monthly-reach'),
                custom_note: document.getElementById('ed-metric-custom-note')?.value.trim() || null,
                updated_at: new Date().toISOString(),
            };
            const { error } = await this.supabase
                .from('platform_impact_metrics')
                .upsert(payload, { onConflict: 'id' });
            if (error) throw error;

            this.toast('✅ Métricas de alcance e impacto actualizadas.');
            await this.loadImpactMetrics();
        } catch (err) {
            this.toast(`❌ No se pudieron guardar las métricas: ${err.message}`);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Métricas de Alcance';
            }
        }
    },
};
