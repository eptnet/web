// ARCHIVO: supabase/functions/render-public-room/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function escapeAttr(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

serve(async (req) => {
  try {
    // 1. Obtener identificador híbrido: ?id=251 o ?slug=mi-sesion (o ?id=mi-sesion)
    const url = new URL(req.url);
    const rawParam = (url.searchParams.get('slug') || url.searchParams.get('id') || '').trim();

    if (!rawParam) {
      return new Response("Identificador de sesión no proporcionado", { status: 400 });
    }

    // 2. Conectar a Supabase usando credenciales de Admin
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 3. Buscar los datos de la sesión de forma híbrida (numérico -> id, texto -> slug)
    const isNumeric = /^\d+$/.test(rawParam);
    let query = supabase
      .from('sessions')
      .select('id, slug, session_title, description, thumbnail_url');

    query = isNumeric ? query.eq('id', Number(rawParam)) : query.eq('slug', rawParam);
    const { data: session, error } = await query.single();

    if (error || !session) {
      return new Response("Sesión no encontrada", { status: 404 });
    }

    // 4. Preparar los Metadatos escapados y URL canónica
    const title = escapeAttr(session.session_title || 'Evento en vivo de Epistecnología');
    const description = escapeAttr(session.description || 'Únete a nuestro evento en vivo y participa en el debate.');
    const image = escapeAttr(session.thumbnail_url || 'https://cdn.img.epistecnologia.com/assets/covers/eptlive-rrss.jpg');
    const canonicalSlugOrId = encodeURIComponent(session.slug || String(session.id));
    const urlPage = `https://epistecnologia.com/l/${canonicalSlugOrId}`;

    // 5. Construir el HTML con metadatos Open Graph y redirección canónica
    const html = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${title} - Epistecnología</title>
        
        <meta property="og:title" content="${title}" />
        <meta property="og:description" content="${description}" />
        <meta property="og:image" content="${image}" />
        <meta property="og:url" content="${urlPage}" />
        <meta property="og:type" content="website" />
        
        <meta name="twitter:card" content="summary_large_image">
        <meta name="twitter:title" content="${title}">
        <meta name="twitter:description" content="${description}">
        <meta name="twitter:image" content="${image}">

        <script>
            window.location.replace(${JSON.stringify(urlPage)});
        </script>
    </head>
    <body style="background: #0f172a; color: white; font-family: sans-serif; text-align: center; padding-top: 50px;">
        <p>Cargando la sala pública de Epistecnología...</p>
        <p>Si no eres redirigido, <a href="${urlPage}" style="color: #38bdf8;">haz clic aquí</a>.</p>
    </body>
    </html>
    `;

    // 6. Enviar el HTML como respuesta oficial
    return new Response(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });

  } catch (err) {
    console.error(err);
    return new Response("Error interno del servidor", { status: 500 });
  }
})