#!/usr/bin/env node
// =============================================================================
// Script 1: migrate-static-assets.mjs
// Descarga los 24 activos estáticos fijos de i.ibb.co, los sube a Cloudflare R2
// bajo assets/<ruta-limpia> y genera static-assets-map.json.
// Uso:
//   node migrate-static-assets.mjs --dry-run   (por defecto)
//   node migrate-static-assets.mjs --execute
// =============================================================================

import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const STATIC_ASSETS = [
    // Identidad y Marca
    {
        sourceUrl: 'https://i.ibb.co/hFRyKrxY/logo-epist-v3-1x1-c.png',
        r2Key: 'assets/brand/logo-epist-v3-1x1-c.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/B2t5Fm4x/logo-epist-v3-1x1.png',
        r2Key: 'assets/brand/logo-epist-v3-1x1.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/DHyTWkH0/LOGO-EDU.png',
        r2Key: 'assets/brand/logo-edu.png',
        contentType: 'image/png',
    },

    // Portadas por defecto y RRSS
    {
        sourceUrl: 'https://i.ibb.co/BV0dKC2h/Portada-EPT-WEB.jpg',
        r2Key: 'assets/covers/portada-ept-web.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/ZRmgqZ6h/eptlive-rrss.jpg',
        r2Key: 'assets/covers/eptlive-rrss.jpg',
        contentType: 'image/jpeg',
    },

    // Home, fondos y módulos destacados
    {
        sourceUrl: 'https://i.ibb.co/F4H4zGvN/Hero-ept.jpg',
        r2Key: 'assets/home/hero-ept.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/xqP7mCzM/luke-tanis-y-EQ9-TOa-L5-FM-unsplash.jpg',
        r2Key: 'assets/home/bg-section-1.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/ymsYS3z4/CERN-202108-102-106.jpg',
        r2Key: 'assets/home/bg-cern.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/9kDJPK5K/Whisk-7b4dfc4406.jpg',
        r2Key: 'assets/home/video-featured-poster.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/x8JbV61H/a-futuristic-digital-artwork-depicting-a-k9-Jb0c-3-R0u8by-Ev-GGOrw-x-Ait-Jamg-RCat9-GLc-O810jg.jpg',
        r2Key: 'assets/home/community-feature.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/FL1LMXPK/7b4da18ac81f.jpg',
        r2Key: 'assets/home/card-feature-2.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/F42PGTLf/Leonardo-Phoenix-10-A-vibrant-ornate-podcast-artwork-with-a-pr-1.jpg',
        r2Key: 'assets/home/podcast-artwork.jpg',
        contentType: 'image/jpeg',
    },

    // Portadas de Revista
    {
        sourceUrl: 'https://i.ibb.co/sJzHXdqg/Rev-EPT-Edi-N02-A4.png',
        r2Key: 'assets/magazine/revista-n02.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/Xkz3V9PM/Portada-De-Revista-Epistecnologia-N1.jpg',
        r2Key: 'assets/magazine/revista-n01.jpg',
        contentType: 'image/jpeg',
    },

    // Aliados e Instituciones (10 logos)
    {
        sourceUrl: 'https://i.ibb.co/Lq8sLDW/CERN-logo-PNG1.png',
        r2Key: 'assets/partners/cern-logo.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/3V9MS9N/1024px-Universita-t-Potsdam-logo-svg.png',
        r2Key: 'assets/partners/universitat-potsdam.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/QF67Hyr9/BMZ-Logo.png',
        r2Key: 'assets/partners/bmz-logo.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/RpLcpmxT/Culture-logo.png',
        r2Key: 'assets/partners/culture-logo.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/Xr0YxR2g/DAAD-LOGO-100-an-os.png',
        r2Key: 'assets/partners/daad-logo-100.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/k2j629Mh/HRKEFM16.gif',
        r2Key: 'assets/partners/hrk-logo.gif',
        contentType: 'image/gif',
    },
    {
        sourceUrl: 'https://i.ibb.co/1YLf7HsJ/Logo-DIES-MOI-sin-10-an-os.png',
        r2Key: 'assets/partners/dies-moi-logo.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/NdGH67sg/NMT-Logo2021.jpg',
        r2Key: 'assets/partners/nmt-logo-2021.jpg',
        contentType: 'image/jpeg',
    },
    {
        sourceUrl: 'https://i.ibb.co/39j2mnth/U-Austral-de-Chile.png',
        r2Key: 'assets/partners/u-austral-chile.png',
        contentType: 'image/png',
    },
    {
        sourceUrl: 'https://i.ibb.co/4RYrHfSR/UCSP-en-letras-negras-Arequipa-1.png',
        r2Key: 'assets/partners/ucsp-arequipa.png',
        contentType: 'image/png',
    },
];

const isExecute = process.argv.includes('--execute') && !process.argv.includes('--dry-run');
const cdnBase = (process.env.R2_PUBLIC_CDN_URL || 'https://cdn.img.epistecnologia.com').replace(/\/+$/, '');

function createR2Client() {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME } = process.env;
    const missing = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'].filter(
        (k) => !process.env[k]
    );
    if (missing.length > 0) {
        throw new Error(`Faltan variables de entorno en .env: ${missing.join(', ')}`);
    }

    const client = new S3Client({
        region: 'auto',
        endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
            accessKeyId: R2_ACCESS_KEY_ID,
            secretAccessKey: R2_SECRET_ACCESS_KEY,
        },
    });

    return { client, bucket: R2_BUCKET_NAME };
}

async function objectExistsInR2(client, bucket, key) {
    try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
    } catch {
        return false;
    }
}

async function main() {
    console.log(`\n=== Migración de Activos Estáticos (${STATIC_ASSETS.length} imágenes) ===`);
    console.log(`Modo: ${isExecute ? 'EXECUTE (subida real a R2)' : 'DRY-RUN (simulación sin escritura)'}`);
    console.log(`CDN destino: ${cdnBase}\n`);

    const mapOutput = {
        generatedAt: new Date().toISOString(),
        mode: isExecute ? 'execute' : 'dry-run',
        cdnBase,
        total: STATIC_ASSETS.length,
        succeeded: 0,
        skippedExisting: 0,
        failed: 0,
        mapping: {},
        details: [],
    };

    let r2 = null;
    if (isExecute) {
        r2 = createR2Client();
    }

    for (let i = 0; i < STATIC_ASSETS.length; i++) {
        const asset = STATIC_ASSETS[i];
        const targetUrl = `${cdnBase}/${asset.r2Key}`;
        const label = `[${String(i + 1).padStart(2, '0')}/${STATIC_ASSETS.length}]`;

        if (!isExecute) {
            console.log(`${label} [DRY-RUN] ${asset.sourceUrl} -> ${targetUrl}`);
            mapOutput.mapping[asset.sourceUrl] = targetUrl;
            mapOutput.details.push({ ...asset, targetUrl, status: 'planned' });
            mapOutput.succeeded++;
            continue;
        }

        try {
            const exists = await objectExistsInR2(r2.client, r2.bucket, asset.r2Key);
            if (exists) {
                console.log(`${label} [YA EXISTE] ${asset.r2Key} -> ${targetUrl}`);
                mapOutput.mapping[asset.sourceUrl] = targetUrl;
                mapOutput.details.push({ ...asset, targetUrl, status: 'skipped_existing' });
                mapOutput.skippedExisting++;
                mapOutput.succeeded++;
                continue;
            }

            const res = await fetch(asset.sourceUrl);
            if (!res.ok) {
                throw new Error(`HTTP ${res.status} descargando ${asset.sourceUrl}`);
            }

            const detectedContentType = (res.headers.get('content-type') || asset.contentType).split(';')[0].trim();
            const buffer = Buffer.from(await res.arrayBuffer());

            await r2.client.send(
                new PutObjectCommand({
                    Bucket: r2.bucket,
                    Key: asset.r2Key,
                    Body: buffer,
                    ContentType: detectedContentType,
                    CacheControl: 'public, max-age=31536000, immutable',
                })
            );

            console.log(`${label} [OK ${(buffer.length / 1024).toFixed(1)} KB] ${asset.r2Key}`);
            mapOutput.mapping[asset.sourceUrl] = targetUrl;
            mapOutput.details.push({
                ...asset,
                targetUrl,
                contentType: detectedContentType,
                bytes: buffer.length,
                status: 'uploaded',
            });
            mapOutput.succeeded++;
        } catch (err) {
            console.error(`${label} [ERROR] ${asset.sourceUrl}: ${err.message}`);
            mapOutput.details.push({ ...asset, targetUrl, status: 'error', error: err.message });
            mapOutput.failed++;
        }
    }

    const outputPath = path.join(__dirname, 'static-assets-map.json');
    await fs.writeFile(outputPath, JSON.stringify(mapOutput, null, 2), 'utf8');

    console.log('\n=== Resumen ===');
    console.log(`Exitosos: ${mapOutput.succeeded} (ya existentes: ${mapOutput.skippedExisting})`);
    console.log(`Fallidos: ${mapOutput.failed}`);
    console.log(`Mapa guardado en: ${outputPath}\n`);

    if (mapOutput.failed > 0) {
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error('Error fatal:', err.message);
    process.exit(1);
});
