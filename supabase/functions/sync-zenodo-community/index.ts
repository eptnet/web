// En: supabase/functions/sync-zenodo-community/index.ts
// Sincroniza registros existentes de la comunidad "epistecnologia" en Zenodo hacia public.doi_publications.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { corsHeaders } from '../_shared/cors.ts'

function slugify(raw: string): string {
  const base = String(raw || 'zenodo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
  return base || 'zenodo-record'
}

function mapResourceType(meta: Record<string, any>): string {
  const raw = String(
    meta?.resource_type?.subtype ||
    meta?.resource_type?.type ||
    meta?.publication_type ||
    ''
  ).toLowerCase().trim()

  if (['article', 'journalarticle', 'preprint', 'publication-article'].includes(raw)) return 'article'
  if (['conferencepaper', 'presentation', 'poster', 'lecture'].includes(raw)) return 'presentation'
  if (['report', 'technicalnote', 'deliverable', 'workingpaper'].includes(raw)) return 'report'
  if (['book', 'section', 'thesis', 'essay'].includes(raw)) return 'divulgation'
  return 'other'
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ',
  uuml: 'ü', Uuml: 'Ü',
  agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
  Agrave: 'À', Egrave: 'È', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù',
  acirc: 'â', ecirc: 'ê', icirc: 'î', ocirc: 'ô', ucirc: 'û',
  Acirc: 'Â', Ecirc: 'Ê', Icirc: 'Î', Ocirc: 'Ô', Ucirc: 'Û',
  atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö', yuml: 'ÿ',
  Auml: 'Ä', Euml: 'Ë', Iuml: 'Ï', Ouml: 'Ö', Yuml: 'Ÿ',
  ccedil: 'ç', Ccedil: 'Ç',
  iquest: '¿', iexcl: '¡',
  ordf: 'ª', ordm: 'º',
  laquo: '«', raquo: '»',
  ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’',
  sbquo: '‚', bdquo: '„',
  mdash: '—', ndash: '–',
  hellip: '…', middot: '·', bull: '•',
  copy: '©', reg: '®', trade: '™',
  deg: '°', plusmn: '±', times: '×', divide: '÷',
  euro: '€', cent: '¢', pound: '£',
  sect: '§', para: '¶',
}

function decodeHtmlEntities(raw: unknown): string {
  if (raw == null) return ''
  let str = String(raw)
  for (let pass = 0; pass < 2; pass += 1) {
    const next = str
      .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
        const cp = parseInt(hex, 16)
        if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return match
        try { return String.fromCodePoint(cp) } catch { return match }
      })
      .replace(/&#(\d+);/g, (match, dec) => {
        const cp = parseInt(dec, 10)
        if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return match
        try { return String.fromCodePoint(cp) } catch { return match }
      })
      .replace(/&([a-zA-Z]+);/g, (match, name) => (
        Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, name)
          ? NAMED_HTML_ENTITIES[name]
          : match
      ))
    if (next === str) break
    str = next
  }
  return str.replace(/\u00A0/g, ' ')
}

function normalizeKeywords(rawKeywords: unknown): string[] {
  const source = Array.isArray(rawKeywords)
    ? rawKeywords
    : (typeof rawKeywords === 'string' ? [rawKeywords] : [])
  const seen = new Set<string>()
  const result: string[] = []
  for (const entry of source) {
    const decoded = decodeHtmlEntities(entry)
    for (const part of decoded.split(/[;,]+/)) {
      const clean = part.replace(/\s+/g, ' ').trim()
      if (!clean) continue
      const key = clean.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      result.push(clean)
    }
  }
  return result
}

function stripHtml(raw: string): string {
  const stripped = String(raw || '').replace(/<[^>]*>/g, ' ')
  return decodeHtmlEntities(stripped)
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeOrcid(raw?: string | null): string {
  if (!raw) return ''
  const clean = String(raw).replace(/^https?:\/\/orcid\.org\//i, '').trim().toUpperCase()
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(clean) ? clean : ''
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'No autenticado.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user } } = await supabaseClient.auth.getUser()
    if (!user) {
      return new Response(JSON.stringify({ error: 'No autenticado.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)
    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('is_admin, role')
      .eq('id', user.id)
      .maybeSingle()

    if (!(callerProfile?.is_admin === true || callerProfile?.role === 'admin')) {
      return new Response(JSON.stringify({ error: 'Acceso restringido a administradores.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 403,
      })
    }

    const ZENODO_API_TOKEN = Deno.env.get('ZENODO_API_TOKEN')
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (ZENODO_API_TOKEN) headers['Authorization'] = `Bearer ${ZENODO_API_TOKEN}`

    const zenodoRes = await fetch('https://zenodo.org/api/communities/epistecnologia/records?size=100&sort=newest', {
      headers,
    })
    if (!zenodoRes.ok) {
      const txt = await zenodoRes.text()
      throw new Error(`Zenodo API respondió ${zenodoRes.status}: ${txt.slice(0, 180)}`)
    }

    const zenodoJson = await zenodoRes.json()
    const hits = Array.isArray(zenodoJson?.hits?.hits) ? zenodoJson.hits.hits : []

    let inserted = 0
    let updated = 0
    const errors: string[] = []

    for (const hit of hits) {
      const recordId = String(hit?.id || '')
      const meta = hit?.metadata || {}
      const doi = String(hit?.doi || meta?.doi || '').trim()
      if (!recordId || !doi) continue

      const title = decodeHtmlEntities(String(meta.title || 'Publicación en Epistecnología'))
        .replace(/\s+/g, ' ')
        .trim()
      const description = stripHtml(meta.description || '')
      const keywords = normalizeKeywords(meta.keywords)
      const pubType = mapResourceType(meta)
      const creatorsRaw = Array.isArray(meta.creators) ? meta.creators : []
      const creators = creatorsRaw.map((c: any) => ({
        name: String(c?.name || 'Autor').trim(),
        affiliation: String(c?.affiliation || '').trim(),
        orcid: normalizeOrcid(c?.orcid),
      }))
      const lead = creators[0] || { name: 'Epistecnología', affiliation: '', orcid: '' }

      const related = Array.isArray(meta.related_identifiers) ? meta.related_identifiers : []
      const derivedDoiObj = related.find((r: any) => r?.relation === 'isDerivedFrom' && r?.scheme === 'doi')
      const derivedUrlObj = related.find((r: any) => r?.relation === 'isDerivedFrom' && r?.scheme === 'url')
      const identicalUrlObj = related.find((r: any) => r?.relation === 'isIdenticalTo' && r?.scheme === 'url')

      const files = Array.isArray(hit?.files) ? hit.files : []
      const pdfFile = files.find((f: any) => String(f?.key || '').toLowerCase().endsWith('.pdf')) || files[0]
      const zenodoUrl = hit?.links?.self_html || hit?.links?.html || `https://zenodo.org/records/${recordId}`
      const zenodoPdfUrl = pdfFile?.key
        ? `https://zenodo.org/records/${recordId}/files/${encodeURIComponent(pdfFile.key)}?download=1`
        : (pdfFile?.links?.download || pdfFile?.links?.self || zenodoUrl)

      const pubDateRaw = meta.publication_date || hit?.created || null
      const pubYear = pubDateRaw ? new Date(pubDateRaw).getFullYear() : new Date().getFullYear()
      const licenseId = typeof meta.license === 'string'
        ? meta.license
        : String(meta.license?.id || 'cc-by-4.0')

      // Buscar usuario local por ORCID si existe
      let matchedUserId: string | null = null
      if (lead.orcid) {
        const { data: prof } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .or(`orcid.eq.${lead.orcid},orcid.eq.https://orcid.org/${lead.orcid}`)
          .maybeSingle()
        if (prof?.id) matchedUserId = prof.id
      }

      const { data: existing } = await supabaseAdmin
        .from('doi_publications')
        .select('id, slug, status, origin, publication_type, primary_author_user_id, source_doi, source_url, substack_url')
        .or(`zenodo_record_id.eq.${recordId},doi.eq.${doi}`)
        .maybeSingle()

      if (existing) {
        const patch: Record<string, any> = {
          zenodo_record_id: recordId,
          zenodo_url: zenodoUrl,
          zenodo_pdf_url: zenodoPdfUrl,
          doi,
        }
        if (existing.origin === 'zenodo_sync') {
          patch.title = title
          patch.summary = description || null
          patch.keywords = keywords
          if (existing.status !== 'published') {
            patch.status = 'published'
          }
        }
        if (!existing.slug || existing.slug.includes('/')) {
          patch.slug = `${slugify(title)}-${recordId.slice(-5)}`
        }
        if (!existing.publication_type || existing.publication_type === 'article') {
          patch.publication_type = pubType
        }
        if (!existing.primary_author_user_id && matchedUserId) patch.primary_author_user_id = matchedUserId
        if (!existing.source_doi && derivedDoiObj?.identifier) patch.source_doi = derivedDoiObj.identifier
        if (!existing.source_url && derivedUrlObj?.identifier) patch.source_url = derivedUrlObj.identifier
        if (!existing.substack_url && identicalUrlObj?.identifier?.includes('epistecnologia.com')) {
          patch.substack_url = identicalUrlObj.identifier
        }
        const { error: updErr } = await supabaseAdmin.from('doi_publications').update(patch).eq('id', existing.id)
        if (updErr) errors.push(`${doi}: ${updErr.message}`)
        else updated += 1
      } else {
        const slug = `${slugify(title)}-${recordId.slice(-5)}`
        const { error: insErr } = await supabaseAdmin.from('doi_publications').insert({
          slug,
          origin: 'zenodo_sync',
          status: 'published',
          title,
          summary: description || null,
          publication_type: pubType,
          keywords,
          license: licenseId || 'cc-by-4.0',
          authors: creators,
          primary_author_user_id: matchedUserId,
          primary_author_name: lead.name,
          primary_author_orcid: lead.orcid || null,
          source_doi: derivedDoiObj?.identifier || null,
          source_url: derivedUrlObj?.identifier || null,
          substack_url: identicalUrlObj?.identifier || null,
          doi,
          zenodo_record_id: recordId,
          zenodo_url: zenodoUrl,
          zenodo_pdf_url: zenodoPdfUrl,
          published_at: pubDateRaw ? new Date(pubDateRaw).toISOString() : new Date().toISOString(),
          publication_year: Number.isFinite(pubYear) ? pubYear : new Date().getFullYear(),
          approved_by: user.id,
        })
        if (insErr) {
          console.error('[sync-zenodo-community] Insert error:', doi, insErr.message)
          errors.push(`${doi}: ${insErr.message}`)
        } else {
          inserted += 1
        }
      }
    }

    return new Response(JSON.stringify({
      ok: true,
      total: hits.length,
      inserted,
      updated,
      errors,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    console.error('[sync-zenodo-community] Error:', err)
    return new Response(JSON.stringify({ error: err?.message || 'Error sincronizando Zenodo.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
