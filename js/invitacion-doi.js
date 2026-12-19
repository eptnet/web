// =============================================================================
// Landing Temporal de Invitación de Autor /i/<token> (/js/invitacion-doi.js)
// =============================================================================

(() => {
    'use strict';

    const TYPE_LABELS = {
        article: 'Artículo',
        divulgation: 'Divulgación',
        report: 'Informe',
        presentation: 'Ponencia',
        other: 'Recurso',
    };

    const state = {
        token: '',
        invitation: null,
        publication: null,
    };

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

    function renderInvitationFallbackCover(coverLink, coverImg, pub) {
        if (!coverLink) return;
        if (coverImg) {
            coverImg.style.display = 'none';
            coverImg.removeAttribute('src');
        }
        coverLink.querySelectorAll('.ept-editorial-cover').forEach((el) => el.remove());

        const toneIdx = getCoverToneIndex(pub?.slug || pub?.id || pub?.title);
        const badgeLabel = getCoverFormatLabel(pub);
        const coverEl = document.createElement('div');
        coverEl.className = `ept-editorial-cover ept-editorial-cover--compact ept-cover-tone-${toneIdx}`;
        coverEl.innerHTML = `
            <div class="ept-editorial-cover__top">
                <span class="ept-editorial-cover__badge">${escapeHtml(badgeLabel)}</span>
                <span class="ept-editorial-cover__stamp">Epistecnología · DOI</span>
            </div>
            <span class="ept-editorial-cover__title">${escapeHtml(pub?.title || 'Publicación')}</span>
        `;
        const cta = coverLink.querySelector('.inv-preview-media__cta');
        coverLink.insertBefore(coverEl, cta || null);
    }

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
            if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
        } catch {
            // URL inválida
        }
        return '';
    }

    function normalizeOrcid(raw) {
        return String(raw || '')
            .replace(/^https?:\/\/orcid\.org\//i, '')
            .replace(/\s+/g, '')
            .trim()
            .toUpperCase();
    }

    function isValidOrcid(raw) {
        const clean = normalizeOrcid(raw);
        if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(clean)) return false;
        const digits = clean.replace(/-/g, '');
        let total = 0;
        for (let i = 0; i < 15; i += 1) {
            total = (total + Number(digits[i])) * 2;
        }
        const remainder = total % 11;
        const result = (12 - remainder) % 11;
        const expected = result === 10 ? 'X' : String(result);
        return digits[15] === expected;
    }

    function resolveToken() {
        const params = new URLSearchParams(window.location.search);
        if (params.get('token')) return params.get('token').trim();
        const path = window.location.pathname.replace(/\/+$/, '');
        if (path.startsWith('/i/')) return decodeURIComponent(path.slice(3).split('/')[0]).trim();
        return '';
    }

    function updateOrcidStatusUI() {
        const input = document.getElementById('inv-author-orcid');
        const statusEl = document.getElementById('inv-orcid-status');
        if (!input || !statusEl) return;

        const val = input.value.trim();
        if (!val) {
            statusEl.className = 'inv-hint';
            statusEl.innerHTML = '<a href="https://orcid.org/register" target="_blank" rel="noopener noreferrer">¿No tienes ORCID? Créalo gratis aquí en 2 minutos</a>';
            return;
        }

        const clean = normalizeOrcid(val);
        if (isValidOrcid(clean)) {
            statusEl.className = 'inv-hint is-valid';
            statusEl.innerHTML = `<i class="fa-solid fa-circle-check"></i> Formato ORCID válido (${escapeHtml(clean)})`;
        } else {
            statusEl.className = 'inv-hint is-invalid';
            statusEl.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ORCID inválido. Debe tener 16 caracteres (ej. 0000-0002-1825-0097) y dígito verificador válido.';
        }
    }

    async function verifyOrcidPublicProfile() {
        const input = document.getElementById('inv-author-orcid');
        const statusEl = document.getElementById('inv-orcid-status');
        const nameInput = document.getElementById('inv-author-name');
        const btn = document.getElementById('inv-verify-orcid-btn');
        const clean = normalizeOrcid(input?.value || '');

        if (!clean) {
            // Si no ingresó ninguno, ofrecemos abrir registro o login ORCID directo
            window.open('https://orcid.org/register', '_blank', 'noopener,noreferrer');
            return;
        }

        if (!isValidOrcid(clean)) {
            updateOrcidStatusUI();
            return;
        }

        input.value = clean;
        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Validando...';

        try {
            const res = await fetch(`https://pub.orcid.org/v3.0/${encodeURIComponent(clean)}/person`, {
                headers: { Accept: 'application/json' },
            });
            if (!res.ok) throw new Error('No se encontró ese registro público en ORCID.');
            const person = await res.json();
            const given = person?.name?.['given-names']?.value || '';
            const family = person?.name?.['family-name']?.value || '';
            const fullName = `${given} ${family}`.trim() || person?.name?.['credit-name']?.value || '';

            statusEl.className = 'inv-hint is-valid';
            statusEl.innerHTML = fullName
                ? `<i class="fa-solid fa-circle-check"></i> Verificado en ORCID: <strong>${escapeHtml(fullName)}</strong>`
                : `<i class="fa-solid fa-circle-check"></i> Registro verificado en ORCID (${escapeHtml(clean)})`;

            if (fullName && nameInput && (!nameInput.value.trim() || confirm(`En ORCID figuras como "${fullName}". ¿Deseas usar esa firma en tu artículo?`))) {
                nameInput.value = fullName;
            }
        } catch (err) {
            statusEl.className = 'inv-hint is-invalid';
            statusEl.textContent = err?.message || 'No se pudo consultar ORCID en este momento.';
        } finally {
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    }

    function openArticlePreview() {
        const pub = state.publication;
        if (!pub) return;

        const targetUrl = safeHttpUrl(pub.zenodo_pdf_url || pub.preview_pdf_url || pub.substack_url);
        if (targetUrl && pub.origin !== 'platform_editor') {
            window.open(targetUrl, '_blank', 'noopener,noreferrer');
            return;
        }

        const modal = document.getElementById('inv-reader-modal');
        const titleEl = document.getElementById('inv-reader-title');
        const bodyEl = document.getElementById('inv-reader-body');
        if (!modal || !bodyEl) return;

        if (titleEl) titleEl.textContent = decodeHtmlEntities(pub.title || 'Vista previa del artículo');

        const blocks = Array.isArray(pub.body_content?.blocks) ? pub.body_content.blocks : [];
        if (blocks.length > 0) {
            bodyEl.innerHTML = blocks.map((b) => {
                const txt = decodeHtmlEntities(String(b?.data?.text || '').replace(/<[^>]*>/g, ''));
                if (b.type === 'header') return `<h3>${escapeHtml(txt)}</h3>`;
                if (b.type === 'list') {
                    const items = (b.data?.items || []).map((i) => `<li>${escapeHtml(decodeHtmlEntities(typeof i === 'string' ? i : i?.content || ''))}</li>`).join('');
                    return `<ul>${items}</ul>`;
                }
                return `<p>${escapeHtml(txt)}</p>`;
            }).join('');
        } else if (targetUrl) {
            window.open(targetUrl, '_blank', 'noopener,noreferrer');
            return;
        } else {
            bodyEl.innerHTML = `<p>${escapeHtml(decodeHtmlEntities(pub.summary || 'Resumen pendiente.'))}</p>`;
        }

        modal.style.display = 'flex';
    }

    function renderInvitationUI() {
        const inv = state.invitation;
        const pub = state.publication;
        if (!inv || !pub) return;

        const cleanTitle = decodeHtmlEntities(pub.title || 'Artículo sin título');
        const cleanSummary = decodeHtmlEntities(pub.summary || 'Publicación en Epistecnología lista para preservación abierta con DOI.');
        const cleanAuthorName = decodeHtmlEntities(inv.author_name || pub.primary_author_name || 'Autor/a');
        const displayPub = { ...pub, title: cleanTitle, summary: cleanSummary };

        document.getElementById('inv-greeting-title').textContent = `Hola, ${cleanAuthorName}`;

        const coverLink = document.getElementById('inv-article-cover-link');
        const coverImg = document.getElementById('inv-article-cover');
        const safeCover = safeHttpUrl(pub.cover_url);
        if (coverLink && coverImg && safeCover) {
            coverLink.querySelectorAll('.ept-editorial-cover').forEach((el) => el.remove());
            coverImg.style.display = 'block';
            coverImg.alt = cleanTitle;
            coverImg.addEventListener('error', () => renderInvitationFallbackCover(coverLink, coverImg, displayPub), { once: true });
            coverImg.src = safeCover;
        } else if (coverLink) {
            renderInvitationFallbackCover(coverLink, coverImg, displayPub);
        }

        document.getElementById('inv-article-title').textContent = cleanTitle;
        document.getElementById('inv-article-summary').textContent = cleanSummary;
        document.getElementById('inv-future-doi-url').textContent = `epistecnologia.com/doi/${pub.slug || pub.id}`;
        document.getElementById('inv-origin-tag').textContent = pub.doi ? `DOI emitido: ${pub.doi}` : 'En flujo editorial hacia Zenodo (CERN)';

        document.getElementById('inv-author-name').value = decodeHtmlEntities(inv.author_name || pub.primary_author_name || '');
        document.getElementById('inv-author-affiliation').value = inv.author_affiliation || '';
        document.getElementById('inv-author-orcid').value = inv.author_orcid || pub.primary_author_orcid || '';
        document.getElementById('inv-consent-license').value = inv.consent_license || pub.license || 'cc-by-4.0';
        document.getElementById('inv-consent-checkbox').checked = Boolean(inv.consent_accepted);
        updateOrcidStatusUI();

        const step1 = document.getElementById('inv-step-1');
        const step2 = document.getElementById('inv-step-2');
        const step3 = document.getElementById('inv-step-3');
        const step1Num = document.getElementById('inv-step1-num');
        const step2Num = document.getElementById('inv-step2-num');
        const step3Num = document.getElementById('inv-step3-num');
        const step2Body = document.getElementById('inv-step2-body');
        const claimedCard = document.getElementById('inv-claimed-card');

        const isConfirmed = Boolean(inv.consent_accepted);
        const hasDoi = Boolean(pub.doi);
        const isClaimed = Boolean(inv.claimed_by_user_id || inv.status === 'claimed');

        step1.className = `inv-step ${isConfirmed ? 'is-done' : 'is-active'}`;
        step1Num.innerHTML = isConfirmed ? '<i class="fa-solid fa-check"></i>' : '1';

        step2.className = `inv-step ${hasDoi ? 'is-done' : (isConfirmed ? 'is-active' : '')}`;
        step2Num.innerHTML = hasDoi ? '<i class="fa-solid fa-check"></i>' : '2';

        step3.className = `inv-step ${isClaimed ? 'is-done' : (isConfirmed ? 'is-active' : '')}`;
        step3Num.innerHTML = isClaimed ? '<i class="fa-solid fa-check"></i>' : '3';

        if (hasDoi) {
            const safeDoi = escapeHtml(pub.doi);
            const doiHref = `https://doi.org/${encodeURIComponent(pub.doi).replace(/%2F/g, '/')}`;
            const zenodoHref = safeHttpUrl(pub.zenodo_url) || doiHref;
            const publicHref = `/doi/${encodeURIComponent(pub.slug || pub.id)}`;
            step2Body.innerHTML = `
                <p style="margin:0 0 0.65rem;color:var(--ept-success);font-weight:700;"><i class="fa-solid fa-circle-check"></i> ¡DOI Oficial Emitido!</p>
                <p style="margin:0 0 0.75rem;">Tu obra ya cuenta con identificador permanente: <a href="${escapeAttr(doiHref)}" target="_blank" rel="noopener noreferrer"><strong>${safeDoi}</strong></a></p>
                <div style="display:flex;flex-wrap:wrap;gap:0.55rem;">
                    <a href="${escapeAttr(publicHref)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--primary ept-btn--sm">Ver ficha en Epistecnología</a>
                    <a href="${escapeAttr(zenodoHref)}" target="_blank" rel="noopener noreferrer" class="ept-btn ept-btn--secondary ept-btn--sm">Ver registro en Zenodo</a>
                </div>
            `;
        } else if (isConfirmed) {
            step2Body.innerHTML = '<p style="margin:0;"><i class="fa-solid fa-hourglass-half" style="color:var(--ept-accent);"></i> <strong>Confirmación recibida.</strong> Nuestro equipo editorial emitirá tu DOI oficial en Zenodo (CERN) a la brevedad. Mientras tanto ya puedes activar tu perfil en el Paso 3.</p>';
        } else {
            step2Body.innerHTML = '<p style="margin:0;color:var(--ept-text-muted);">Completa el Paso 1 para habilitar la emisión de tu DOI oficial.</p>';
        }

        if (isClaimed && claimedCard) {
            claimedCard.style.display = 'block';
            const profLink = document.getElementById('inv-claimed-profile-link');
            const doiLink = document.getElementById('inv-claimed-doi-link');
            if (profLink) {
                profLink.href = inv.claimed_username
                    ? `/@${encodeURIComponent(inv.claimed_username)}`
                    : '/inv/profile.html';
            }
            if (doiLink) {
                doiLink.href = `/doi/${encodeURIComponent(pub.slug || pub.id)}`;
            }
        }
    }

    async function loadInvitation() {
        const loadingEl = document.getElementById('inv-loading');
        const errorEl = document.getElementById('inv-error');
        const errorMsg = document.getElementById('inv-error-msg');
        const shellEl = document.getElementById('inv-shell');

        state.token = resolveToken();
        if (!state.token || !window.supabaseClient) {
            if (loadingEl) loadingEl.style.display = 'none';
            if (errorEl) errorEl.style.display = 'block';
            return;
        }

        try {
            const { data, error } = await window.supabaseClient.functions.invoke('doi-invitation-api', {
                body: { action: 'get', token: state.token },
            });
            if (error || data?.error || !data?.invitation || !data?.publication) {
                throw new Error(data?.error || error?.message || 'Invitación no encontrada.');
            }
            if (data.expired) {
                throw new Error('Esta invitación ha expirado. Solicita un nuevo enlace al equipo editorial.');
            }

            state.invitation = data.invitation;
            state.publication = data.publication;
            renderInvitationUI();

            if (loadingEl) loadingEl.style.display = 'none';
            if (shellEl) shellEl.style.display = 'flex';
        } catch (err) {
            if (loadingEl) loadingEl.style.display = 'none';
            if (errorMsg) errorMsg.textContent = err?.message || 'No se pudo cargar la invitación.';
            if (errorEl) errorEl.style.display = 'block';
        }
    }

    async function handleConfirmSubmit(e) {
        e.preventDefault();
        const btn = document.getElementById('inv-confirm-submit-btn');
        const feedback = document.getElementById('inv-confirm-feedback');

        const authorName = document.getElementById('inv-author-name').value.trim();
        const authorAff = document.getElementById('inv-author-affiliation').value.trim();
        const rawOrcid = document.getElementById('inv-author-orcid').value.trim();
        const license = document.getElementById('inv-consent-license').value;
        const consent = document.getElementById('inv-consent-checkbox').checked;

        if (rawOrcid && !isValidOrcid(rawOrcid)) {
            updateOrcidStatusUI();
            return;
        }

        btn.disabled = true;
        const prev = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        if (feedback) feedback.textContent = '';

        try {
            const { data, error } = await window.supabaseClient.functions.invoke('doi-invitation-api', {
                body: {
                    action: 'confirm',
                    token: state.token,
                    author_name: authorName,
                    author_affiliation: authorAff,
                    author_orcid: rawOrcid ? normalizeOrcid(rawOrcid) : '',
                    consent_accepted: consent,
                    consent_license: license,
                },
            });

            if (error || data?.error) throw new Error(data?.error || error?.message || 'No se pudo confirmar.');

            state.invitation = { ...state.invitation, ...data.invitation };
            renderInvitationUI();
            if (feedback) {
                feedback.style.color = 'var(--ept-success)';
                feedback.textContent = '✅ Datos confirmados con éxito. Ya puedes continuar con el Paso 3 o esperar la notificación de emisión de DOI.';
            }
            if (window.showToast) window.showToast('✅ Autoría y licencia confirmadas.');
        } catch (err) {
            if (feedback) {
                feedback.style.color = 'var(--ept-danger)';
                feedback.textContent = `❌ ${err?.message || 'Error al guardar.'}`;
            }
        } finally {
            btn.disabled = false;
            btn.innerHTML = prev;
        }
    }

    function bindEvents() {
        document.getElementById('inv-author-orcid')?.addEventListener('input', updateOrcidStatusUI);
        document.getElementById('inv-verify-orcid-btn')?.addEventListener('click', verifyOrcidPublicProfile);
        document.getElementById('inv-confirm-form')?.addEventListener('submit', handleConfirmSubmit);
        document.getElementById('inv-open-article-btn')?.addEventListener('click', openArticlePreview);
        document.getElementById('inv-article-cover-link')?.addEventListener('click', (e) => {
            e.preventDefault();
            openArticlePreview();
        });
        document.getElementById('inv-reader-close')?.addEventListener('click', () => {
            const m = document.getElementById('inv-reader-modal');
            if (m) m.style.display = 'none';
        });

        document.querySelectorAll('.inv-auth-trigger').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (state.token) sessionStorage.setItem('pending_doi_token', state.token);
                const provider = btn.dataset.authProvider;
                if (typeof window.startAuthProvider === 'function') {
                    window.startAuthProvider(provider);
                } else {
                    window.openLoginModal?.();
                }
            });
        });

        document.getElementById('inv-open-email-auth-btn')?.addEventListener('click', () => {
            if (state.token) sessionStorage.setItem('pending_doi_token', state.token);
            window.openLoginModal?.();
        });
    }

    let initialized = false;
    function boot() {
        if (initialized) return;
        initialized = true;
        bindEvents();
        loadInvitation();
    }

    if (window.supabaseClient) {
        boot();
    } else {
        document.addEventListener('mainReady', boot, { once: true });
    }
})();
