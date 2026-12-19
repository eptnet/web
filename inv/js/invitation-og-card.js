// =============================================================================
// Generador de Portada OG 1200×630 para Invitaciones DOI (/i/<token>)
// Epistecnología — inv/js/invitation-og-card.js (Vanilla ES Module, cero deps)
// =============================================================================

const EDITORIAL_TONES = [
    ['#9f251b', '#8f2017', '#69150f'], // Carmesí EPT
    ['#25436e', '#1d3557', '#13243c'], // Azul tinta
    ['#2b5f52', '#234e43', '#16342c'], // Verde botánico
    ['#9d681e', '#8a5a19', '#654010'], // Ocre cálido
    ['#6e3763', '#5b2c52', '#401d39'], // Ciruela editorial
    ['#374457', '#2c3645', '#1d242f'], // Pizarra profunda
];

function getToneIndex(seed) {
    const str = String(seed || 'ept-doi');
    let hash = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) % EDITORIAL_TONES.length;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 3) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (words.length === 0) return ['Publicación en Epistecnología'];

    const lines = [];
    let current = '';

    for (let i = 0; i < words.length; i += 1) {
        const word = words[i];
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
            continue;
        }
        if (current) {
            lines.push(current);
            if (lines.length === maxLines) {
                lines[maxLines - 1] = truncateToWidth(ctx, `${lines[maxLines - 1]} ${word}`, maxWidth);
                return lines;
            }
            current = word;
        } else {
            lines.push(truncateToWidth(ctx, word, maxWidth));
            if (lines.length === maxLines) return lines;
            current = '';
        }
    }

    if (current && lines.length < maxLines) {
        lines.push(current);
    }
    return lines;
}

function truncateToWidth(ctx, text, maxWidth) {
    let str = String(text || '').trim();
    if (ctx.measureText(str).width <= maxWidth) return str;
    while (str.length > 1 && ctx.measureText(`${str}…`).width > maxWidth) {
        str = str.slice(0, -1).trimEnd();
    }
    return `${str}…`;
}

export async function renderInvitationOgCanvas({ title, authorName, slug, id }) {
    const width = 1200;
    const height = 630;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el lienzo 2D.');

    const tone = EDITORIAL_TONES[getToneIndex(slug || id || title)];

    // Fondo degradado editorial
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, tone[0]);
    bgGrad.addColorStop(0.56, tone[1]);
    bgGrad.addColorStop(1, tone[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Brillo radial sutil superior derecho
    const glow = ctx.createRadialGradient(width * 0.86, height * 0.14, 20, width * 0.86, height * 0.14, 520);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.20)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Sombra lateral tipo lomo de ejemplar editorial
    const spineGrad = ctx.createLinearGradient(0, 0, 56, 0);
    spineGrad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
    spineGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    spineGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, 56, height);

    // Marco fino editorial interior
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 40, 36, width - 80, height - 72, 16);
    ctx.stroke();

    // Cabecera institucional
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.font = '700 18px Inter, system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText('EPISTECNOLOGÍA  ·  REVISTA DE DIVULGACIÓN CIENTÍFICA Y CULTURAL', 84, 76);

    // Línea divisoria superior
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, 114);
    ctx.lineTo(width - 84, 114);
    ctx.stroke();

    // Etiqueta pill superior
    const pillText = 'INVITACIÓN EDITORIAL  ·  INDEXACIÓN CON DOI SIN COSTO';
    ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
    const pillW = ctx.measureText(pillText).width + 44;
    drawRoundedRect(ctx, 84, 146, pillW, 42, 21);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, 106, 167);

    // Titular principal con salto de línea elegante
    const cleanTitle = String(title || 'Publicación en Epistecnología').replace(/\s+/g, ' ').trim();
    const fontSize = cleanTitle.length > 95 ? 46 : (cleanTitle.length > 62 ? 52 : 58);
    const lineHeight = Math.round(fontSize * 1.18);
    ctx.font = `700 ${fontSize}px "Playfair Display", Georgia, "Times New Roman", serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'top';
    const maxTitleWidth = width - 168;
    const titleLines = wrapTextLines(ctx, cleanTitle, maxTitleWidth, 3);

    const titleStartY = titleLines.length === 1 ? 254 : (titleLines.length === 2 ? 236 : 216);
    titleLines.forEach((line, idx) => {
        ctx.fillText(line, 84, titleStartY + idx * lineHeight);
    });

    // Subtítulo personalizado para el autor
    const subtitleY = Math.min(468, titleStartY + titleLines.length * lineHeight + 28);
    const cleanAuthor = String(authorName || 'Autor/a').replace(/\s+/g, ' ').trim();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = '500 26px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateToWidth(ctx, `Invitación para ${cleanAuthor}`, maxTitleWidth), 84, subtitleY);

    // Separador inferior
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, height - 108);
    ctx.lineTo(width - 84, height - 108);
    ctx.stroke();

    // Pie institucional
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.font = '600 18px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText(
        'ISSN: 3119-7108 (En línea)  ·  Depósito Legal N°: 2025-10424  ·  Zenodo (CERN)  ·  OpenAIRE',
        84,
        height - 84
    );

    return canvas;
}

export async function generateAndUploadInvitationOg({ title, authorName, slug, id, token, supabase }) {
    if (!window.R2Uploader || typeof window.R2Uploader.uploadFile !== 'function') {
        throw new Error('R2Uploader no está disponible para subir la portada OG.');
    }

    const canvas = await renderInvitationOgCanvas({ title, authorName, slug, id });
    const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('No se pudo exportar la portada OG.'))),
            'image/jpeg',
            0.9
        );
    });

    const safeSlug = String(slug || id || token || 'obra')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .slice(0, 40) || 'obra';
    const fileName = `inv-og-${safeSlug}.jpg`;
    const file = new File([blob], fileName, { type: 'image/jpeg' });

    const { url, key } = await window.R2Uploader.uploadFile(file, {
        folder: 'covers',
        supabase,
    });

    return { url, key };
}
