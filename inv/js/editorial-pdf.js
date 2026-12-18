// =============================================================================
// Generador de PDF Editorial — Epistecnología (/inv/js/editorial-pdf.js)
// Usa jsPDF UMD cargado en inv/dashboard.html para maquetar artículos nacidos
// en Editor.js antes de emitir DOI en Zenodo (CERN).
// =============================================================================

function cleanHtmlText(raw) {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(raw || '');
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

function getLicenseText(code) {
    const map = {
        'cc-by-4.0': 'Creative Commons Atribución 4.0 Internacional (CC BY 4.0)',
        'cc-by-sa-4.0': 'Creative Commons Atribución-CompartirIgual 4.0 Internacional (CC BY-SA 4.0)',
        'cc-by-nc-4.0': 'Creative Commons Atribución-NoComercial 4.0 Internacional (CC BY-NC 4.0)',
        'cc-zero': 'Creative Commons Dedicación al Dominio Público (CC0 1.0)',
    };
    return map[code] || map['cc-by-4.0'];
}

export function generateEditorialPdfBlob(publication) {
    const jspdfNs = window.jspdf;
    if (!jspdfNs || typeof jspdfNs.jsPDF !== 'function') {
        throw new Error('La librería jsPDF no está disponible. Recarga el Dashboard.');
    }

    const { jsPDF } = jspdfNs;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 52;
    const maxW = pageW - marginX * 2;
    let y = 56;

    const drawFooterOnAllPages = () => {
        const total = doc.getNumberOfPages();
        for (let i = 1; i <= total; i += 1) {
            doc.setPage(i);
            doc.setDrawColor(215, 210, 202);
            doc.line(marginX, pageH - 54, pageW - marginX, pageH - 54);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(105, 102, 96);
            doc.text(
                'Epistecnología — Revista de divulgación científica y cultural · ISSN 3119-7108 (En línea) · Depósito Legal N° 2025-10424 (BNP)',
                marginX,
                pageH - 40
            );
            doc.text(
                `Preservación en Zenodo (CERN) · OpenAIRE · Pág. ${i} / ${total}`,
                marginX,
                pageH - 28
            );
        }
    };

    const ensureSpace = (needed = 24) => {
        if (y + needed > pageH - 72) {
            doc.addPage();
            y = 54;
        }
    };

    const writeWrapped = (text, { font = 'helvetica', style = 'normal', size = 10.5, color = [30, 30, 29], lineHeight = 15, spaceAfter = 8 } = {}) => {
        const clean = String(text || '').trim();
        if (!clean) return;
        doc.setFont(font, style);
        doc.setFontSize(size);
        doc.setTextColor(...color);
        const lines = doc.splitTextToSize(clean, maxW);
        lines.forEach((line) => {
            ensureSpace(lineHeight);
            doc.text(line, marginX, y);
            y += lineHeight;
        });
        y += spaceAfter;
    };

    // Membrete institucional superior
    doc.setFillColor(183, 42, 30);
    doc.rect(marginX, y - 14, maxW, 3, 'F');
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(183, 42, 30);
    doc.text('EPISTECNOLOGÍA — REVISTA DE DIVULGACIÓN CIENTÍFICA Y CULTURAL', marginX, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(95, 92, 86);
    doc.text('ISSN 3119-7108 (En línea) · Depósito Legal N° 2025-10424 (Biblioteca Nacional del Perú)', marginX, y);
    y += 20;

    // Título principal
    writeWrapped(publication.title || 'Publicación en Epistecnología', {
        font: 'times',
        style: 'bold',
        size: 20,
        color: [20, 20, 19],
        lineHeight: 25,
        spaceAfter: 10,
    });

    // Autores y ORCID
    const authorsRaw = Array.isArray(publication.authors) && publication.authors.length > 0
        ? publication.authors
        : [{ name: publication.primary_author_name || 'Epistecnología', orcid: publication.primary_author_orcid || '' }];

    const authorLine = authorsRaw.map((a) => {
        if (typeof a === 'string') return a;
        const parts = [a.name || 'Autor'];
        if (a.affiliation) parts.push(`(${a.affiliation})`);
        if (a.orcid) parts.push(`[ORCID: ${String(a.orcid).replace(/^https?:\/\/orcid\.org\//i, '')}]`);
        return parts.join(' ');
    }).join(' · ');

    writeWrapped(`Autores: ${authorLine}`, {
        font: 'helvetica',
        style: 'bold',
        size: 10,
        color: [60, 58, 55],
        lineHeight: 14,
        spaceAfter: 6,
    });

    const pubYear = publication.publication_year || new Date().getFullYear();
    writeWrapped(`Año: ${pubYear} · Licencia: ${getLicenseText(publication.license)}`, {
        font: 'helvetica',
        style: 'normal',
        size: 9,
        color: [100, 96, 90],
        lineHeight: 13,
        spaceAfter: 14,
    });

    // Obra original vinculada si aplica
    if (publication.source_doi || publication.source_url) {
        const refParts = [];
        if (publication.source_doi) refParts.push(`DOI fuente: ${publication.source_doi}`);
        if (publication.source_url) refParts.push(`URL fuente: ${publication.source_url}`);
        writeWrapped(`Investigación / Publicación original: ${refParts.join(' | ')}`, {
            font: 'helvetica',
            style: 'italic',
            size: 9.2,
            color: [150, 34, 24],
            lineHeight: 13,
            spaceAfter: 12,
        });
    }

    // Resumen
    if (publication.summary) {
        writeWrapped('RESUMEN', {
            font: 'helvetica',
            style: 'bold',
            size: 10,
            color: [183, 42, 30],
            lineHeight: 14,
            spaceAfter: 4,
        });
        writeWrapped(publication.summary, {
            font: 'helvetica',
            style: 'normal',
            size: 10,
            color: [45, 44, 42],
            lineHeight: 14.5,
            spaceAfter: 16,
        });
    }

    doc.setDrawColor(225, 220, 212);
    ensureSpace(16);
    doc.line(marginX, y - 4, pageW - marginX, y - 4);
    y += 12;

    // Cuerpo del artículo (Editor.js blocks)
    const blocks = Array.isArray(publication.body_content?.blocks) ? publication.body_content.blocks : [];
    blocks.forEach((block) => {
        if (!block || !block.type) return;
        const data = block.data || {};
        if (block.type === 'header') {
            y += 4;
            writeWrapped(cleanHtmlText(data.text), {
                font: 'times',
                style: 'bold',
                size: Number(data.level) <= 2 ? 14 : 12,
                color: [20, 20, 19],
                lineHeight: 18,
                spaceAfter: 6,
            });
        } else if (block.type === 'paragraph') {
            writeWrapped(cleanHtmlText(data.text), {
                font: 'helvetica',
                style: 'normal',
                size: 10.5,
                color: [32, 31, 29],
                lineHeight: 15.5,
                spaceAfter: 9,
            });
        } else if (block.type === 'list') {
            const items = Array.isArray(data.items) ? data.items : [];
            items.forEach((item, idx) => {
                const prefix = data.style === 'ordered' ? `${idx + 1}. ` : '• ';
                const text = typeof item === 'string' ? item : (item?.content || '');
                writeWrapped(`${prefix}${cleanHtmlText(text)}`, {
                    font: 'helvetica',
                    style: 'normal',
                    size: 10.2,
                    color: [32, 31, 29],
                    lineHeight: 14.5,
                    spaceAfter: 4,
                });
            });
            y += 5;
        } else if (block.type === 'quote') {
            writeWrapped(`“${cleanHtmlText(data.text)}”`, {
                font: 'times',
                style: 'italic',
                size: 11,
                color: [75, 72, 68],
                lineHeight: 15,
                spaceAfter: 9,
            });
        }
    });

    // Descargo legal final
    y += 8;
    ensureSpace(46);
    doc.setDrawColor(225, 220, 212);
    doc.line(marginX, y, pageW - marginX, y);
    y += 14;
    writeWrapped(
        'Descargo de responsabilidad: El contenido, datos y opiniones expresadas en esta obra son responsabilidad exclusiva de su autor o autores. Distribuido bajo licencia ' + getLicenseText(publication.license) + '.',
        {
            font: 'helvetica',
            style: 'italic',
            size: 8.5,
            color: [105, 102, 96],
            lineHeight: 12,
            spaceAfter: 4,
        }
    );

    drawFooterOnAllPages();
    return doc.output('blob');
}
