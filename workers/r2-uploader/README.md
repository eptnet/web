# Cloudflare Worker: `epistecnologia-r2-uploader`

Worker oficial de Epistecnología para subir imágenes de forma segura a **Cloudflare R2** usando **R2 Binding nativo** (cero claves S3 expuestas) y validación de sesión JWT contra **Supabase Auth**.

## Requisitos previos

1. Tener instalado Node.js 18+ y Wrangler CLI:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Tener creado tu bucket de Cloudflare R2 y conectado al dominio público personalizado **`https://cdn.img.epistecnologia.com`**.
3. Configurar CORS en el bucket de Cloudflare R2 (Dashboard de Cloudflare → R2 → tu bucket → **Settings → CORS Policy**) para que `<canvas>` (`gen-imagen.html`, `nooc.js`, `nooc-editor.js`) y COEP puedan cargar los activos sin error:
   ```json
   [
     {
       "AllowedOrigins": [
         "https://epistecnologia.com",
         "https://www.epistecnologia.com",
         "http://localhost:8788",
         "http://127.0.0.1:8788"
       ],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag", "Content-Length", "Content-Type"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```
   > Recomendación adicional: añade una **Transform Rule** en Cloudflare para el host `cdn.img.epistecnologia.com` agregando la cabecera de respuesta `Cross-Origin-Resource-Policy: cross-origin`.

## Despliegue paso a paso

1. Entra en la carpeta del Worker:
   ```bash
   cd workers/r2-uploader
   ```
2. Edita `wrangler.toml` y reemplaza `REEMPLAZAR_CON_NOMBRE_DEL_BUCKET_R2` por el nombre exacto de tu bucket R2.
3. Configura la clave pública `SUPABASE_ANON_KEY` como secreto del Worker:
   ```bash
   wrangler secret put SUPABASE_ANON_KEY
   ```
4. Prueba localmente antes de desplegar:
   ```bash
   wrangler dev
   ```
   Comprueba el estado:
   ```bash
   curl http://127.0.0.1:8787/health
   ```
5. Despliega a Cloudflare:
   ```bash
   wrangler deploy
   ```
6. *(Recomendado)* Asocia un dominio personalizado al Worker (ej. `https://upload.epistecnologia.com`) en Cloudflare Dashboard → Workers → `epistecnologia-r2-uploader` → **Settings → Domains & Routes**, y actualiza `R2_UPLOAD_ENDPOINT` en `/js/r2-uploader.js` si usas una URL distinta a `https://upload.epistecnologia.com`.

## Contrato de API

- **Endpoint:** `POST /`
- **Cabeceras:** `Authorization: Bearer <supabase_access_token>`
- **Body (`multipart/form-data`):**
  - `file`: archivo de imagen (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif`, máx. `5 MB`)
  - `folder` *(opcional)*: `avatars | covers | microsites | events | posts | nooc | sessions | general` (por defecto `general`)
- **Respuesta `200 OK`:**
  ```json
  {
    "ok": true,
    "url": "https://cdn.img.epistecnologia.com/uploads/avatars/<userId>/<timestamp>-<uuid>.webp",
    "key": "uploads/avatars/<userId>/<timestamp>-<uuid>.webp"
  }
  ```

## Prueba rápida con `curl`

1. Sin token (debe devolver `401`):
   ```bash
   curl -i -X POST https://upload.epistecnologia.com/ \
     -F "folder=general" \
     -F "file=@./test.jpg"
   ```
2. Con token JWT válido de Supabase (debe devolver `200` con `ok: true` y la URL en `cdn.img.epistecnologia.com`):
   ```bash
   curl -i -X POST https://upload.epistecnologia.com/ \
     -H "Authorization: Bearer TU_JWT_DE_SUPABASE" \
     -H "Origin: https://epistecnologia.com" \
     -F "folder=avatars" \
     -F "file=@./test.jpg"
   ```
