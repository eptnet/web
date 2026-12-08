#!/usr/bin/env node
// =============================================================================
// Script 2: migrate-db-images.mjs
// Escanea las 9 tablas/columnas de Supabase buscando URLs de i.ibb.co
// (incluyendo búsqueda y reemplazo recursivo dentro de JSONB), guarda primero
// un backup JSON de las filas afectadas, sube cada imagen a R2 bajo
// migrated/<table>/<hash>.<ext> y actualiza los registros en Supabase.
// Uso:
//   node migrate-db-images.mjs --dry-run   (por defecto, solo lectura)
//   node migrate-db-images.mjs --execute   (backup + subida a R2 + UPDATE)
// =============================================================================

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const isExecute = process.argv.includes('--execute') && !process.argv.includes('--dry-run');
const cdnBase = (process.env.R2_PUBLIC_CDN_URL || 'https://cdn.img.epistecnologia.com').replace(/\/+$/, '');

// 9 tablas/columnas reales detectadas en el diagnóstico
const TABLE_TARGETS = [
    { table: 'profiles', idColumn: 'id', columns: ['avatar_url'] },
    { table: 'projects', idColumn: 'id', columns: ['microsite_content'] },
    { table: 'events', idColumn: 'id', columns: ['cover_url', 'main_content', 'registration_thank_you_message'] },
    { table: 'event_editions', idColumn: 'id', columns: ['speakers', 'program'] },
    { table: 'sessions', idColumn: 'id', columns: ['thumbnail_url'] },
    { table: 'posts', idColumn: 'id', columns: ['content'] },
    { table: 'nooc_courses', idColumn: 'id', columns: ['thumbnail_url', 'institution_logo'] },
    { table: 'nooc_lessons', idColumn: 'id', columns: ['content_payload'] },
    { table: 'knowledge_base', idColumn: 'id', columns: ['image_url'] },
];

const IBB_URL_REGEX = /https?:\/\/[^\s"'<>\\`)\]}]*ibb\.co[^\s"'<>\\`)\]}]+/gi;

const MIME_TO_EXT = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/svg+xml': 'svg',
};

function requireEnv(keys) {
    const missing = keys.filter((k) => !process.env[k]);
    if (missing.length > 0) {
        throw new Error(`Faltan variables de entorno en .env: ${missing.join(', ')}`);
    }
}

function createClients() {
    requireEnv(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });

    let r2Client = null;
    let r2Bucket = null;
    if (isExecute) {
        requireEnv(['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME']);
        r2Client = new S3Client({
            region: 'auto',
            endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            credentials: {
                accessKeyId: process.env.R2_ACCESS_KEY_ID,
                secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
            },
        });
        r2Bucket = process.env.R2_BUCKET_NAME;
    }

    return { supabase, r2Client, r2Bucket };
}

function extractIbbUrls(value, outSet = new Set()) {
    if (value == null) return outSet;
    if (typeof value === 'string') {
        const matches = value.match(IBB_URL_REGEX);
        if (matches) {
            for (const m of matches) {
                const cleaned = m.replace(/[.,;]+$/, '');
                outSet.add(cleaned);
            }
        }
        return outSet;
    }
    if (Array.isArray(value)) {
        for (const item of value) extractIbbUrls(item, outSet);
        return outSet;
    }
    if (typeof value === 'object') {
        for (const val of Object.values(value)) extractIbbUrls(val, outSet);
    }
    return outSet;
}

function replaceUrlsRecursively(value, urlMap) {
    if (value == null) return { changed: false, value };

    if (typeof value === 'string') {
        let changed = false;
        const replaced = value.replace(IBB_URL_REGEX, (match) => {
            const trailingMatch = match.match(/([.,;]+)$/);
            const trailing = trailingMatch ? trailingMatch[1] : '';
            const cleanUrl = trailing ? match.slice(0, -trailing.length) : match;
            const mapped = urlMap.get(cleanUrl);
            if (mapped) {
                changed = true;
                return `${mapped}${trailing}`;
            }
            return match;
        });
        return { changed, value: replaced };
    }

    if (Array.isArray(value)) {
        let changed = false;
        const nextArr = value.map((item) => {
            const res = replaceUrlsRecursively(item, urlMap);
            if (res.changed) changed = true;
            return res.value;
        });
        return { changed, value: changed ? nextArr : value };
    }

    if (typeof value === 'object') {
        let changed = false;
        const nextObj = {};
        for (const [k, v] of Object.entries(value)) {
            const res = replaceUrlsRecursively(v, urlMap);
            if (res.changed) changed = true;
            nextObj[k] = res.value;
        }
        return { changed, value: changed ? nextObj : value };
    }

    return { changed: false, value };
}

function inferExtension(urlString, contentType) {
    const cleanMime = (contentType || '').toLowerCase().split(';')[0].trim();
    if (MIME_TO_EXT[cleanMime]) return MIME_TO_EXT[cleanMime];

    try {
        const pathname = new URL(urlString).pathname.toLowerCase();
        const match = pathname.match(/\.([a-z0-9]{2,5})$/);
        if (match && ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].includes(match[1])) {
            return match[1] === 'jpeg' ? 'jpg' : match[1];
        }
    } catch {
        // ignore
    }
    return 'jpg';
}

async function fetchAllRows(supabase, table, selectCols) {
    const pageSize = 500;
    const rows = [];
    let from = 0;

    while (true) {
        const { data, error } = await supabase
            .from(table)
            .select(selectCols)
            .range(from, from + pageSize - 1);

        if (error) {
            throw new Error(`Error leyendo tabla "${table}": ${error.message}`);
        }
        if (!data || data.length === 0) break;

        rows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
    }

    return rows;
}

async function loadStaticAssetsMap() {
    const mapPath = path.join(__dirname, 'static-assets-map.json');
    try {
        const raw = await fs.readFile(mapPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.mode === 'execute' && parsed.mapping) {
            return new Map(Object.entries(parsed.mapping));
        }
    } catch {
        // Sin mapa previo; todas las URLs se migrarán bajo migrated/<table>/
    }
    return new Map();
}

async function objectExistsInR2(client, bucket, key) {
    try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
    } catch {
        return false;
    }
}

async function migrateSingleUrl(url, table, r2Client, r2Bucket, sharedUrlCache, staticMap) {
    if (staticMap.has(url)) {
        return { ok: true, newUrl: staticMap.get(url), status: 'reused_static_asset' };
    }
    if (sharedUrlCache.has(url)) {
        return { ok: true, newUrl: sharedUrlCache.get(url), status: 'reused_cache' };
    }

    const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);

    if (!isExecute) {
        const ext = inferExtension(url, '');
        const plannedUrl = `${cdnBase}/migrated/${table}/${hash}.${ext}`;
        sharedUrlCache.set(url, plannedUrl);
        return { ok: true, newUrl: plannedUrl, status: 'planned' };
    }

    try {
        const res = await fetch(url);
        if (!res.ok) {
            return { ok: false, error: `HTTP ${res.status} al descargar desde ImgBB` };
        }

        const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
        if (!contentType.startsWith('image/')) {
            return { ok: false, error: `Content-Type inesperado: ${contentType}` };
        }

        const ext = inferExtension(url, contentType);
        const key = `migrated/${table}/${hash}.${ext}`;
        const newUrl = `${cdnBase}/${key}`;

        const exists = await objectExistsInR2(r2Client, r2Bucket, key);
        if (!exists) {
            const buffer = Buffer.from(await res.arrayBuffer());
            await r2Client.send(
                new PutObjectCommand({
                    Bucket: r2Bucket,
                    Key: key,
                    Body: buffer,
                    ContentType: contentType,
                    CacheControl: 'public, max-age=31536000, immutable',
                })
            );
        }

        sharedUrlCache.set(url, newUrl);
        return { ok: true, newUrl, key, status: exists ? 'reused_r2_existing' : 'uploaded' };
    } catch (err) {
        return { ok: false, error: err.message };
    }
}

async function main() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    console.log('\n=== Migración de Imágenes en Supabase (ImgBB -> Cloudflare R2) ===');
    console.log(`Modo: ${isExecute ? 'EXECUTE (backup + R2 + UPDATE en Supabase)' : 'DRY-RUN (solo lectura)'}`);
    console.log(`CDN destino: ${cdnBase}\n`);

    const { supabase, r2Client, r2Bucket } = createClients();
    const staticMap = await loadStaticAssetsMap();
    if (staticMap.size > 0) {
        console.log(`Mapa de activos estáticos cargado (${staticMap.size} entradas reutilizables).\n`);
    }

    const sharedUrlCache = new Map();
    const backupPayload = {
        createdAt: new Date().toISOString(),
        supabaseUrl: process.env.SUPABASE_URL,
        tables: {},
    };
    const report = {
        createdAt: new Date().toISOString(),
        mode: isExecute ? 'execute' : 'dry-run',
        cdnBase,
        summary: {
            tablesScanned: 0,
            rowsAffected: 0,
            uniqueUrlsFound: 0,
            urlsMigrated: 0,
            urlsFailed: 0,
            rowsUpdated: 0,
            rowsUpdateFailed: 0,
        },
        tables: {},
        failedUrls: [],
    };

    const allUniqueUrls = new Set();
    const pendingTablePlans = [];

    // FASE 1: Escaneo completo y preparación de backup
    for (const target of TABLE_TARGETS) {
        const selectCols = [target.idColumn, ...target.columns].join(', ');
        console.log(`Escaneando tabla "${target.table}" (${target.columns.join(', ')})...`);

        let rows;
        try {
            rows = await fetchAllRows(supabase, target.table, selectCols);
        } catch (err) {
            console.warn(`  [AVISO] ${err.message}`);
            report.tables[target.table] = { error: err.message };
            continue;
        }

        report.summary.tablesScanned++;
        const affectedRows = [];
        const tableUrls = new Set();

        for (const row of rows) {
            const rowUrls = new Set();
            for (const col of target.columns) {
                extractIbbUrls(row[col], rowUrls);
            }
            if (rowUrls.size > 0) {
                affectedRows.push(row);
                for (const u of rowUrls) {
                    tableUrls.add(u);
                    allUniqueUrls.add(u);
                }
            }
        }

        console.log(`  Filas totales: ${rows.length} | Con URLs de ImgBB: ${affectedRows.length} | URLs únicas: ${tableUrls.size}`);

        if (affectedRows.length > 0) {
            backupPayload.tables[target.table] = affectedRows;
            pendingTablePlans.push({ target, affectedRows, tableUrls });
            report.summary.rowsAffected += affectedRows.length;
        }

        report.tables[target.table] = {
            totalRows: rows.length,
            affectedRows: affectedRows.length,
            uniqueUrls: tableUrls.size,
            updatedRows: 0,
            failedRows: 0,
        };
    }

    report.summary.uniqueUrlsFound = allUniqueUrls.size;

    // FASE 2: Guardar respaldo JSON ANTES de tocar R2 o Supabase
    const backupsDir = path.join(__dirname, 'backups');
    const reportsDir = path.join(__dirname, 'reports');
    await fs.mkdir(backupsDir, { recursive: true });
    await fs.mkdir(reportsDir, { recursive: true });

    if (isExecute && report.summary.rowsAffected > 0) {
        const backupPath = path.join(backupsDir, `db-backup-${timestamp}.json`);
        await fs.writeFile(backupPath, JSON.stringify(backupPayload, null, 2), 'utf8');
        console.log(`\nBackup completo guardado ANTES de actualizar: ${backupPath}\n`);
    }

    // FASE 3: Migración de URLs y actualización por fila
    for (const plan of pendingTablePlans) {
        const { target, affectedRows, tableUrls } = plan;
        const tableUrlMap = new Map();

        console.log(`\nProcesando "${target.table}" (${tableUrls.size} URLs únicas)...`);
        for (const oldUrl of tableUrls) {
            const result = await migrateSingleUrl(
                oldUrl,
                target.table,
                r2Client,
                r2Bucket,
                sharedUrlCache,
                staticMap
            );

            if (result.ok) {
                tableUrlMap.set(oldUrl, result.newUrl);
                report.summary.urlsMigrated++;
                console.log(`  [${result.status}] ${oldUrl} -> ${result.newUrl}`);
            } else {
                report.summary.urlsFailed++;
                report.failedUrls.push({ table: target.table, url: oldUrl, error: result.error });
                console.warn(`  [FALLO] ${oldUrl} -> ${result.error}`);
            }
        }

        if (!isExecute) continue;

        for (const row of affectedRows) {
            const updatePayload = {};
            let rowChanged = false;

            for (const col of target.columns) {
                const { changed, value } = replaceUrlsRecursively(row[col], tableUrlMap);
                if (changed) {
                    updatePayload[col] = value;
                    rowChanged = true;
                }
            }

            if (!rowChanged) continue;

            const { error: updateError } = await supabase
                .from(target.table)
                .update(updatePayload)
                .eq(target.idColumn, row[target.idColumn]);

            if (updateError) {
                console.error(`  [ERROR UPDATE] ${target.table} id=${row[target.idColumn]}: ${updateError.message}`);
                report.tables[target.table].failedRows++;
                report.summary.rowsUpdateFailed++;
            } else {
                report.tables[target.table].updatedRows++;
                report.summary.rowsUpdated++;
            }
        }
    }

    const reportPath = path.join(reportsDir, `db-migration-report-${timestamp}.json`);
    await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');

    console.log('\n=== Resumen Final ===');
    console.log(`Tablas escaneadas:  ${report.summary.tablesScanned}`);
    console.log(`Filas afectadas:    ${report.summary.rowsAffected}`);
    console.log(`URLs únicas ImgBB:  ${report.summary.uniqueUrlsFound}`);
    console.log(`URLs migradas:      ${report.summary.urlsMigrated}`);
    console.log(`URLs fallidas:      ${report.summary.urlsFailed}`);
    if (isExecute) {
        console.log(`Filas actualizadas: ${report.summary.rowsUpdated}`);
        console.log(`Errores UPDATE:     ${report.summary.rowsUpdateFailed}`);
    }
    console.log(`Reporte guardado en: ${reportPath}\n`);
}

main().catch((err) => {
    console.error('Error fatal:', err.message);
    process.exit(1);
});
