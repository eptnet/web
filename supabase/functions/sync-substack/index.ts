import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { parse } from 'https://deno.land/x/xml@2.1.3/mod.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const FEEDS = [
  {
    name: 'Revista',
    url: 'https://eptnews.substack.com/feed',
    forcedType: 'publicación',
    channelPrefix: '',
  },
  {
    name: 'DiCiencia',
    url: 'https://api.substack.com/feed/podcast/2867518/s/186951.rss',
    forcedType: 'podcast',
    channelPrefix: 'DiCiencia',
  },
  {
    name: 'EPT Talk',
    url: 'https://api.substack.com/feed/podcast/2867518/s/143649.rss',
    forcedType: 'podcast',
    channelPrefix: 'EPT Talk',
  },
];

const BLOCKED_AUDIO_EXT_RE = /\.(rss|xml|html?|php|aspx?|jpe?g|png|gif|webp|svg|pdf|txt)$/i;
const VALID_AUDIO_EXT_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|$)/i;

function normalizeArray<T>(data: T | T[] | null | undefined): T[] {
  if (!data) return [];
  return Array.isArray(data) ? data : [data];
}

function isValidPlayableAudioUrl(rawUrl: unknown, mimeType?: unknown): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  const pathLower = (parsed.pathname || '').toLowerCase();
  if (BLOCKED_AUDIO_EXT_RE.test(pathLower)) return false;
  if (pathLower === '/feed' || pathLower === '/feed/') return false;

  const mime = typeof mimeType === 'string' ? mimeType.toLowerCase() : '';
  if (mime.startsWith('audio/')) return true;
  if (VALID_AUDIO_EXT_RE.test(pathLower)) return true;

  if (/substackcdn\.com|substack-post-media|api\.substack\.com\/(api\/v1\/audio|feed\/podcast\/)/i.test(url)) {
    return !BLOCKED_AUDIO_EXT_RE.test(pathLower);
  }

  return false;
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && '#text' in val) {
    return String((val as Record<string, unknown>)['#text'] ?? '');
  }
  return String(val);
}

function extractEnclosureAudio(item: any): string | null {
  const enclosures = normalizeArray(item?.enclosure);
  for (const enc of enclosures) {
    const url = enc?.['@url'] || enc?.url;
    const type = enc?.['@type'] || enc?.type || '';
    if (isValidPlayableAudioUrl(url, type)) {
      return String(url).trim();
    }
  }

  const mediaContents = normalizeArray(item?.['media:content']);
  for (const mc of mediaContents) {
    const url = mc?.['@url'] || mc?.url;
    const type = mc?.['@type'] || mc?.type || '';
    if (isValidPlayableAudioUrl(url, type)) {
      return String(url).trim();
    }
  }

  return null;
}

function extractImage(item: any, channelFallbackImg: string | null): string | null {
  const enclosures = normalizeArray(item?.enclosure);
  for (const enc of enclosures) {
    const url = enc?.['@url'] || enc?.url;
    const type = String(enc?.['@type'] || enc?.type || '').toLowerCase();
    if (url && type.startsWith('image/')) return String(url).trim();
  }

  const mediaContents = normalizeArray(item?.['media:content']);
  for (const mc of mediaContents) {
    const url = mc?.['@url'] || mc?.url;
    const type = String(mc?.['@type'] || mc?.type || '').toLowerCase();
    if (url && (!type || type.startsWith('image/'))) return String(url).trim();
  }

  if (item?.['itunes:image']?.['@href']) {
    return String(item['itunes:image']['@href']).trim();
  }

  return channelFallbackImg;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    console.log('⏳ Iniciando sincronización multipunto con Substack (Revista + DiCiencia + EPT Talk)...');

    const feedResults = await Promise.all(
      FEEDS.map(async (feed) => {
        try {
          const response = await fetch(feed.url, {
            headers: { 'User-Agent': 'EpistecnologiaBot/2.0 (+https://epistecnologia.com)' },
          });
          if (!response.ok) {
            console.warn(`⚠️ Feed ${feed.name} respondió HTTP ${response.status}`);
            return { feed, items: [], channelImage: null };
          }
          const xml = await response.text();
          const parsed: any = parse(xml);
          const channel = parsed?.rss?.channel;
          const items = normalizeArray(channel?.item);
          const channelImage =
            channel?.['itunes:image']?.['@href'] ||
            channel?.image?.url ||
            null;
          return { feed, items, channelImage };
        } catch (err) {
          console.warn(`⚠️ Error leyendo feed ${feed.name}:`, err);
          return { feed, items: [], channelImage: null };
        }
      })
    );

    // Deduplicamos por URL combinando metadatos:
    // Si un episodio existe en el feed de revista y en un feed de podcast, conservamos su audio_url real.
    const recordsByUrl = new Map<string, any>();

    for (const { feed, items, channelImage } of feedResults) {
      for (const item of items) {
        const rawUrl = extractText(item?.link).trim();
        if (!rawUrl) continue;

        let authorName = 'Epistecnología';
        if (item?.['dc:creator']) authorName = extractText(item['dc:creator']);
        else if (item?.['itunes:author']) authorName = extractText(item['itunes:author']);
        if (authorName.includes('Henry') || authorName.includes('Epistec')) {
          authorName = 'Henry Adolfo Márquez Mercado';
        }

        let title = extractText(item?.title).trim() || 'Sin título';
        if (feed.channelPrefix && !title.toLowerCase().startsWith(feed.channelPrefix.toLowerCase())) {
          title = `${feed.channelPrefix} | ${title}`;
        }

        let desc = extractText(item?.description || item?.['itunes:summary'] || '');
        desc = desc.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
        if (desc.length > 260) desc = desc.substring(0, 260) + '...';

        const img = extractImage(item, channelImage);
        const audioUrl = extractEnclosureAudio(item);
        const publishedAt = item?.pubDate ? new Date(extractText(item.pubDate)) : new Date();
        const isoDate = isNaN(publishedAt.getTime()) ? new Date().toISOString() : publishedAt.toISOString();

        const existing = recordsByUrl.get(rawUrl);
        if (existing) {
          // Conservamos el audio real si este feed lo trae, y mantenemos portada/descripción más rica
          if (audioUrl && !existing.audio_url) {
            existing.audio_url = audioUrl;
          }
          if (feed.forcedType === 'podcast' && audioUrl) {
            existing.source_type = 'podcast';
            existing.title = title;
          }
          if (!existing.image_url && img) {
            existing.image_url = img;
          }
        } else {
          recordsByUrl.set(rawUrl, {
            title,
            url: rawUrl,
            author_name: authorName,
            published_at: isoDate,
            description: desc,
            image_url: img,
            source_type: feed.forcedType,
            audio_url: audioUrl, // URL reproducible real o null (nunca .rss)
            created_at: new Date().toISOString(),
          });
        }
      }
    }

    const records = Array.from(recordsByUrl.values());
    const withAudioCount = records.filter((r) => Boolean(r.audio_url)).length;
    console.log(`✅ Procesados ${records.length} registros únicos (${withAudioCount} con audio reproducible).`);

    if (records.length > 0) {
      const { error } = await supabase
        .from('knowledge_base')
        .upsert(records, { onConflict: 'url' });

      if (error) throw error;
    }

    return new Response(
      JSON.stringify({
        success: true,
        count: records.length,
        audio_count: withAudioCount,
      }),
      {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (err: any) {
    console.error('❌ Error en sync-substack:', err);
    return new Response(
      JSON.stringify({ error: err?.message || 'Error interno en sync-substack' }),
      {
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
