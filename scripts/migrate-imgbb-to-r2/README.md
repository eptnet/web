# Scripts de Migración ImgBB → Cloudflare R2

Subproyecto local en Node.js (ESM) para migrar de forma segura, idempotente y auditable:
1. Los **24 activos estáticos fijos** del repositorio (`migrate-static-assets.mjs`).
2. Las URLs de `i.ibb.co` almacenadas en las **9 tablas de Supabase** (`migrate-db-images.mjs`), incluyendo búsqueda y reemplazo recursivo dentro de columnas JSONB.

> **Seguridad:** El archivo `.env`, la carpeta `backups/`, `reports/` y `static-assets-map.json` están excluidos en el `.gitignore` raíz para evitar filtrar secretos o respaldos de producción.

## Instalación

```bash
cd scripts/migrate-imgbb-to-r2
npm install
cp .env.example .env
```

Completa tu archivo `.env` con:
- Token S3 de Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`).
- `SUPABASE_SERVICE_ROLE_KEY` (necesaria únicamente para `migrate-db-images.mjs`).

## 1. Migrar los 24 activos estáticos

Primero ejecuta en modo simulación (`--dry-run`):
```bash
npm run static:dry
```

Cuando confirmes la lista, ejecuta la subida real a R2:
```bash
npm run static:run
```

Esto subirá los 24 archivos a `https://cdn.img.epistecnologia.com/assets/...` y generará `static-assets-map.json` con el mapeo exacto `urlVieja -> urlNueva` para la **Etapa B.2**.

## 2. Migrar imágenes en Supabase (9 tablas)

Por defecto el script corre en **`--dry-run`** (no modifica R2 ni la base de datos):
```bash
npm run db:dry
```

Para ejecutar la migración real:
```bash
npm run db:run
```

Qué hace `migrate-db-images.mjs --execute`:
1. Escanea de forma paginada las 9 tablas (`profiles`, `projects`, `events`, `event_editions`, `sessions`, `posts`, `nooc_courses`, `nooc_lessons`, `knowledge_base`).
2. Guarda primero un respaldo JSON íntegro de todas las filas afectadas en `backups/db-backup-<timestamp>.json`.
3. Descarga cada URL única de `i.ibb.co` y la sube a `migrated/<table>/<sha256>.<ext>` (si el objeto ya existe en R2, lo reutiliza sin volver a subirlo).
4. Reemplaza recursivamente las URLs en campos texto y JSONB y aplica `UPDATE` por `id`.
5. Escribe un reporte detallado en `reports/db-migration-report-<timestamp>.json` listando éxitos y enlaces caídos (404 en ImgBB) sin abortar el lote.
