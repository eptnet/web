// =============================================================================
// Wrapper reutilizable de Quill.js v2 (Tema Snow) — Epistecnología
// Archivo: /inv/js/quill-helper.js
// - Toolbar clásica y limpia (H2/H3, negrita, cursiva, subrayado, listas,
//   citas, alineación, enlaces, imagen y limpiar formato)
// - Subida de imágenes integrada directamente con window.R2Uploader (Cloudflare R2)
//   sin Base64 en HTML ni uso de Supabase Storage
// - Compatibilidad total con HTML heredado de editores previos
// =============================================================================

(function (global) {
    'use strict';

    const DEFAULT_TOOLBAR = [
        [{ header: [2, 3, false] }],
        ['bold', 'italic', 'underline'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['blockquote'],
        [{ align: [] }],
        ['link', 'image'],
        ['clean'],
    ];

    const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

    function resolveElement(target) {
        if (!target) return null;
        if (typeof target === 'string') {
            return document.querySelector(target);
        }
        return target;
    }

    function normalizeEmptyHtml(html) {
        const cleaned = String(html || '').trim();
        if (
            !cleaned ||
            cleaned === '<p><br></p>' ||
            cleaned === '<p></p>' ||
            cleaned === '<p>&nbsp;</p>'
        ) {
            return '';
        }
        return cleaned;
    }

    function insertImageUrl(quill, url) {
        const range = quill.getSelection(true);
        const index = range ? range.index : quill.getLength();
        quill.insertEmbed(index, 'image', url, 'user');
        quill.setSelection(index + 1, 0, 'silent');
    }

    async function uploadAndInsertImage(quill, file, { folder, supabase, imageButton }) {
        if (!global.R2Uploader || typeof global.R2Uploader.uploadFile !== 'function') {
            alert('El módulo de subida a Cloudflare R2 (/js/r2-uploader.js) no está disponible.');
            return;
        }

        const prevOpacity = imageButton ? imageButton.style.opacity : '';
        if (imageButton) {
            imageButton.disabled = true;
            imageButton.style.opacity = '0.45';
            imageButton.title = 'Subiendo imagen a Cloudflare R2...';
        }

        try {
            const { url } = await global.R2Uploader.uploadFile(file, {
                folder: folder || 'general',
                supabase: supabase || null,
            });
            insertImageUrl(quill, url);
        } catch (err) {
            console.error('[QuillHelper] Error subiendo imagen a R2:', err);
            alert(err.message || 'No se pudo subir la imagen a Cloudflare R2.');
        } finally {
            if (imageButton) {
                imageButton.disabled = false;
                imageButton.style.opacity = prevOpacity;
                imageButton.title = 'Insertar imagen';
            }
        }
    }

    function create(containerOrSelector, options = {}) {
        if (typeof global.Quill === 'undefined') {
            throw new Error('Quill.js v2 no cargó correctamente desde el CDN.');
        }

        const hostEl = resolveElement(containerOrSelector);
        if (!hostEl) {
            throw new Error(`Contenedor de editor no encontrado: ${containerOrSelector}`);
        }

        const {
            placeholder = 'Escribe aquí...',
            folder = 'general',
            supabase = null,
            minHeight = '240px',
            toolbar = DEFAULT_TOOLBAR,
            onChange = null,
        } = options;

        // Si ya existía una instancia en este wrapper, limpiar toolbar previa
        const parent = hostEl.parentElement;
        if (parent && hostEl.previousElementSibling && hostEl.previousElementSibling.classList.contains('ql-toolbar')) {
            hostEl.previousElementSibling.remove();
        }
        hostEl.innerHTML = '';

        const quill = new global.Quill(hostEl, {
            theme: 'snow',
            placeholder,
            modules: {
                toolbar: {
                    container: toolbar,
                    handlers: {
                        image: function () {
                            const toolbarModule = quill.getModule('toolbar');
                            const imageBtn = toolbarModule?.container?.querySelector('button.ql-image') || null;
                            const input = document.createElement('input');
                            input.type = 'file';
                            input.accept = IMAGE_ACCEPT;
                            input.onchange = () => {
                                const file = input.files && input.files[0];
                                if (file) {
                                    uploadAndInsertImage(quill, file, { folder, supabase, imageButton: imageBtn });
                                }
                            };
                            input.click();
                        },
                    },
                },
            },
        });

        // Altura mínima cómoda para edición
        if (minHeight && quill.root) {
            quill.root.style.minHeight = typeof minHeight === 'number' ? `${minHeight}px` : minHeight;
        }

        // Interceptar pegado o arrastrado de archivos de imagen para subir siempre a R2 (CERO Base64)
        const toolbarContainer = quill.getModule('toolbar')?.container || null;
        const imageBtn = toolbarContainer ? toolbarContainer.querySelector('button.ql-image') : null;

        quill.root.addEventListener('paste', (event) => {
            const items = event.clipboardData?.items;
            if (!items) return;
            for (const item of items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                        event.preventDefault();
                        event.stopPropagation();
                        uploadAndInsertImage(quill, file, { folder, supabase, imageButton: imageBtn });
                        return;
                    }
                }
            }
        }, true);

        quill.root.addEventListener('drop', (event) => {
            const files = event.dataTransfer?.files;
            if (!files || files.length === 0) return;
            const imageFile = Array.from(files).find((f) => f.type && f.type.startsWith('image/'));
            if (imageFile) {
                event.preventDefault();
                event.stopPropagation();
                uploadAndInsertImage(quill, imageFile, { folder, supabase, imageButton: imageBtn });
            }
        }, true);

        // Evitar que imágenes Base64 pegadas desde HTML externo queden incrustadas
        quill.clipboard.addMatcher('IMG', (node, delta) => {
            const src = (node.getAttribute('src') || '').trim();
            if (src.startsWith('data:image/')) {
                try {
                    if (global.R2Uploader && typeof global.R2Uploader.dataUrlToFile === 'function') {
                        const file = global.R2Uploader.dataUrlToFile(src, 'pegada');
                        uploadAndInsertImage(quill, file, { folder, supabase, imageButton: imageBtn });
                    }
                } catch (err) {
                    console.warn('[QuillHelper] Imagen Base64 ignorada:', err);
                }
                const Delta = global.Quill.import('delta');
                return new Delta();
            }
            return delta;
        });

        if (typeof onChange === 'function') {
            quill.on('text-change', (_delta, _oldDelta, source) => {
                onChange(getHTML(), source);
            });
        }

        function getHTML() {
            const raw = typeof quill.getSemanticHTML === 'function'
                ? quill.getSemanticHTML()
                : quill.root.innerHTML;
            return normalizeEmptyHtml(raw);
        }

        function getText() {
            return quill.getText().trim();
        }

        function setHTML(html) {
            const clean = String(html || '').trim();
            if (!clean) {
                quill.setText('', 'silent');
                return;
            }
            try {
                const delta = quill.clipboard.convert({ html: clean });
                quill.setContents(delta, 'silent');
            } catch {
                quill.clipboard.dangerouslyPasteHTML(clean, 'silent');
            }
        }

        return {
            quill,
            getHTML,
            getText,
            setHTML,
            focus: () => quill.focus(),
        };
    }

    global.QuillHelper = {
        DEFAULT_TOOLBAR,
        create,
    };
})(window);
