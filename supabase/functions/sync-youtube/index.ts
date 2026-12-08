import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parse } from 'https://deno.land/x/xml@2.1.3/mod.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const YOUTUBE_CHANNEL_ID = 'UCg3ms3gecQ-2cjMhJwaPAig';
const YOUTUBE_XML_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`;
const RSS2JSON_FALLBACK_URL = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(YOUTUBE_XML_URL)}&api_key=rmd6o3ot92w3dujs1zgxaj8b0dfbg6tqizykdrua`;

interface FeedEntry {
  videoId: string;
  title: string;
  description: string;
  link: string;
}

function normalizeArray<T>(val: T | T[] | null | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && '#text' in val) {
    return String((val as Record<string, unknown>)['#text'] ?? '');
  }
  return String(val);
}

function extractVideoIdFromLink(link: string): string | null {
  if (!link) return null;
  const shortsMatch = link.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
  if (shortsMatch) return shortsMatch[1];
  const watchMatch = link.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch) return watchMatch[1];
  const shortHostMatch = link.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortHostMatch) return shortHostMatch[1];
  return null;
}

async function fetchYouTubeEntries(): Promise<FeedEntry[]> {
  // 1. Fuente primaria: XML nativo de YouTube (expone /shorts/<id> en <link href="...">)
  try {
    const res = await fetch(YOUTUBE_XML_URL, {
      headers: { 'User-Agent': 'EpistecnologiaBot/2.0 (+https://epistecnologia.com)' },
    });
    if (res.ok) {
      const xml = await res.text();
      const parsed: any = parse(xml);
      const entries = normalizeArray(parsed?.feed?.entry);
      const mapped: FeedEntry[] = [];

      for (const entry of entries) {
        const links = normalizeArray(entry?.link);
        const altLink = links.find((l: any) => l?.['@rel'] === 'alternate')?.['@href']
          || links[0]?.['@href']
          || '';
        const rawId = extractText(entry?.['yt:videoId']).trim()
          || extractVideoIdFromLink(String(altLink));
        if (!rawId) continue;

        const title = extractText(entry?.title).trim() || 'Video Epistecnología';
        const rawDesc = extractText(entry?.['media:group']?.['media:description'] || '');
        const description = rawDesc.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim().slice(0, 600) || 'Sin descripción';

        mapped.push({
          videoId: rawId,
          title,
          description,
          link: String(altLink || `https://www.youtube.com/watch?v=${rawId}`),
        });
      }

      if (mapped.length > 0) return mapped;
    }
  } catch (err) {
    console.warn('⚠️ Falló XML directo de YouTube, usando fallback rss2json:', err);
  }

  // 2. Fallback: rss2json
  const res = await fetch(RSS2JSON_FALLBACK_URL);
  if (!res.ok) throw new Error(`Error contactando YouTube/rss2json (HTTP ${res.status})`);
  const data = await res.json();
  if (data.status !== 'ok' || !Array.isArray(data.items)) {
    throw new Error(`rss2json devolvió error: ${data.message || 'sin items'}`);
  }

  const fallbackEntries: FeedEntry[] = [];
  for (const item of data.items) {
    let videoId: string | null = null;
    if (item.guid && String(item.guid).includes('yt:video:')) {
      videoId = String(item.guid).split('yt:video:')[1]?.trim() || null;
    }
    if (!videoId && item.link) {
      videoId = extractVideoIdFromLink(String(item.link));
    }
    if (!videoId || !item.title) continue;

    const cleanDesc = String(item.description || 'Sin descripción')
      .replace(/<[^>]*>?/gm, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);

    fallbackEntries.push({
      videoId,
      title: String(item.title).trim(),
      description: cleanDesc,
      link: String(item.link || `https://www.youtube.com/watch?v=${videoId}`),
    });
  }
  return fallbackEntries;
}

/**
 * Clasifica con certeza si un video de YouTube es Short vertical (9:16) o video horizontal (16:9):
 * 1) Link directo `/shorts/` en el feed XML.
 * 2) oEmbed de YouTube (`height > width`).
 * 3) Comprobación HEAD sin redirección en `/shorts/<id>` (200 = Short, 303 = video horizontal).
 */
async function detectIsShort(entry: FeedEntry): Promise<boolean> {
  if (/\/shorts\//i.test(entry.link)) {
    return true;
  }

  // Señal 1: YouTube oEmbed (sin API key, muy rápido)
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${entry.videoId}`)}&format=json`;
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const meta = await res.json();
      if (typeof meta.height === 'number' && typeof meta.width === 'number' && meta.height > meta.width) {
        return true;
      }
    }
  } catch {
    // Continuar a señal 2
  }

  // Señal 2: HEAD manual a /shorts/<id> (YouTube responde 200 solo si es Short; 303 si es horizontal)
  try {
    const headRes = await fetch(`https://www.youtube.com/shorts/${entry.videoId}`, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EpistecnologiaBot/2.0)' },
      signal: AbortSignal.timeout(4000),
    });
    if (headRes.status === 200) return true;
    if (headRes.status >= 300 && headRes.status < 400) return false;
  } catch {
    // Fallback por hashtags en título
  }

  return /#shorts?\b/i.test(entry.title);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    console.log('🚀 Iniciando sincronización clasificada de YouTube (16:9 vs Shorts 9:16)...');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const entries = await fetchYouTubeEntries();

    // Clasificar en paralelo con límite razonable (el feed de YouTube trae ~15 entradas)
    const classified = await Promise.all(
      entries.map(async (entry) => ({
        entry,
        isShort: await detectIsShort(entry),
      }))
    );

    const horizontalVideos: Array<{ youtube_video_id: string; title: string; description: string }> = [];
    const shortVideos: Array<{ youtube_video_id: string; thumbnail_url: string }> = [];

    const seenHorizontal = new Set<string>();
    const seenShorts = new Set<string>();

    for (const { entry, isShort } of classified) {
      if (isShort) {
        if (seenShorts.has(entry.videoId)) continue;
        seenShorts.add(entry.videoId);
        shortVideos.push({
          youtube_video_id: entry.videoId,
          thumbnail_url: `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg`,
        });
      } else {
        if (seenHorizontal.has(entry.videoId)) continue;
        seenHorizontal.add(entry.videoId);
        horizontalVideos.push({
          youtube_video_id: entry.videoId,
          title: entry.title,
          description: entry.description,
        });
      }
    }

    // 1. Upsert de videos horizontales en public.ondemand_videos
    if (horizontalVideos.length > 0) {
      const { error: videoErr } = await supabase
        .from('ondemand_videos')
        .upsert(horizontalVideos, { onConflict: 'youtube_video_id' });
      if (videoErr) throw videoErr;
    }

    // 2. Upsert de Shorts en public.shorts (con fallback sin duplicados si aún no existe UNIQUE constraint)
    let savedShortsCount = 0;
    if (shortVideos.length > 0) {
      const { error: upsertErr } = await supabase
        .from('shorts')
        .upsert(shortVideos, { onConflict: 'youtube_video_id' });

      if (!upsertErr) {
        savedShortsCount = shortVideos.length;
      } else {
        console.warn('⚠️ Upsert directo en public.shorts falló (posible falta de UNIQUE en youtube_video_id). Aplicando deduplicación segura:', upsertErr.message);
        const ids = shortVideos.map((s) => s.youtube_video_id);
        const { data: existingRows, error: fetchErr } = await supabase
          .from('shorts')
          .select('youtube_video_id')
          .in('youtube_video_id', ids);

        if (fetchErr) throw fetchErr;
        const existingSet = new Set((existingRows || []).map((r: any) => r.youtube_video_id));
        const newShorts = shortVideos.filter((s) => !existingSet.has(s.youtube_video_id));

        if (newShorts.length > 0) {
          const { error: insertErr } = await supabase.from('shorts').insert(newShorts);
          if (insertErr) throw insertErr;
        }
        savedShortsCount = newShorts.length;
      }
    }

    console.log(`✅ Sincronización completa: ${horizontalVideos.length} videos 16:9 en ondemand_videos, ${savedShortsCount} shorts 9:16 en shorts.`);

    return new Response(
      JSON.stringify({
        success: true,
        horizontal_count: horizontalVideos.length,
        shorts_count: savedShortsCount,
        shorts_detected: shortVideos.length,
        total_processed: entries.length,
      }),
      {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('❌ Error en sync-youtube:', error?.message || error);
    return new Response(
      JSON.stringify({ error: error?.message || 'Error interno en sync-youtube' }),
      {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
