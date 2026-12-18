// En: supabase/functions/create-zenodo-doi/index.ts
// Soporta:
//   - Modo A (publicationId presente, admin): aprueba y emite DOI sobre una ficha en doi_publications,
//     actualiza invitaciones/proyectos espejo y notifica en author_inbox_messages (+ email Resend opcional).
//   - Modo B (subida directa desde inv/profile.html): guarda en projects y crea ficha pública en doi_publications.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { corsHeaders } from '../_shared/cors.ts'

function slugify(raw: string): string {
  const base = String(raw || 'publicacion')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
  return base || 'publicacion-ept'
}

function normalizeOrcidId(raw?: string | null): string {
  if (!raw) return ''
  const clean = String(raw).replace(/^https?:\/\/orcid\.org\//i, '').trim().toUpperCase()
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(clean) ? clean : ''
}

function normalizeDoi(raw?: string | null): string {
  if (!raw) return ''
  return String(raw).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim()
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  let uploadedFilePathToRemove: string | null = null
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Usuario no autenticado.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 401,
      })
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    const { data: { user } } = await supabaseClient.auth.getUser()
    if (!user) throw new Error('Usuario no autenticado.')

    const body = await req.json()
    const { filePath, metadata, publicationId } = body || {}
    if (!filePath || !metadata) throw new Error('Faltan datos esenciales (filePath y metadata).')

    uploadedFilePathToRemove = String(filePath)
    const ZENODO_API_TOKEN = Deno.env.get('ZENODO_API_TOKEN')
    if (!ZENODO_API_TOKEN) throw new Error('El token de API de Zenodo no está configurado.')

    // Si es aprobación editorial, verificamos rol admin y cargamos ficha existente
    let existingPublication: Record<string, any> | null = null
    if (publicationId) {
      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('is_admin, role')
        .eq('id', user.id)
        .maybeSingle()

      const isAdmin = callerProfile?.is_admin === true || callerProfile?.role === 'admin'
      if (!isAdmin) {
        return new Response(JSON.stringify({ error: 'Solo administradores editoriales pueden emitir DOI sobre fichas en revisión.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 403,
        })
      }

      const { data: pubRow, error: pubErr } = await supabaseAdmin
        .from('doi_publications')
        .select('*')
        .eq('id', publicationId)
        .maybeSingle()

      if (pubErr || !pubRow) throw new Error('Publicación editorial no encontrada.')
      existingPublication = pubRow
    }

    // 1. Crear borrador en Zenodo
    const depositionResponse = await fetch('https://zenodo.org/api/deposit/depositions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ZENODO_API_TOKEN}`,
      },
      body: JSON.stringify({}),
    })
    if (!depositionResponse.ok) {
      const txt = await depositionResponse.text()
      console.error('Error creando depósito Zenodo:', txt)
      throw new Error('No se pudo crear la deposición en Zenodo.')
    }
    const depositionData = await depositionResponse.json()
    const { id: depositionId, links: { bucket: bucketUrl } } = depositionData

    // 2. Descargar archivo temporal de Supabase Storage (bucket dedicado zenodo-uploads)
    const { data: fileData, error: downloadError } = await supabaseAdmin.storage
      .from('zenodo-uploads')
      .download(uploadedFilePathToRemove)

    if (downloadError || !fileData) {
      throw new Error(`No se pudo leer el archivo desde zenodo-uploads: ${downloadError?.message || 'vacío'}`)
    }

    // 3. Subir archivo a Zenodo
    const fileName = uploadedFilePathToRemove.split('/').pop() || 'epistecnologia-publicacion.pdf'
    const uploadResponse = await fetch(`${bucketUrl}/${encodeURIComponent(fileName)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Authorization': `Bearer ${ZENODO_API_TOKEN}`,
      },
      body: fileData,
    })
    if (!uploadResponse.ok) {
      const errTxt = await uploadResponse.text()
      console.error('Error subiendo archivo a Zenodo:', errTxt)
      throw new Error('La subida del archivo a Zenodo falló.')
    }

    // 4. Normalizar creadores y metadatos para Zenodo
    const rawAuthors = Array.isArray(metadata.authors)
      ? metadata.authors
      : [{ name: String(metadata.authors || 'Epistecnología') }]

    const creators = rawAuthors
      .map((item: unknown) => {
        if (typeof item === 'string') {
          const cleanName = item.trim()
          return cleanName ? { name: cleanName, affiliation: metadata.affiliations || '' } : null
        }
        if (item && typeof item === 'object') {
          const obj = item as Record<string, string>
          const cleanName = (obj.name || '').trim()
          if (!cleanName) return null
          const creator: Record<string, string> = {
            name: cleanName,
            affiliation: (obj.affiliation || metadata.affiliations || '').trim(),
          }
          const orcid = normalizeOrcidId(obj.orcid)
          if (orcid) creator.orcid = orcid
          return creator
        }
        return null
      })
      .filter(Boolean)

    if (creators.length === 0) {
      creators.push({ name: 'Autor Epistecnología', affiliation: 'Epistecnología' })
    }

    const relatedIdentifiers: Array<{ scheme: string; identifier: string; relation: string }> = []
    const cleanSourceDoi = normalizeDoi(metadata.sourceDoi || metadata.source_doi)
    const cleanSourceUrl = String(metadata.sourceUrl || metadata.source_url || '').trim()
    const cleanSubstackUrl = String(metadata.substackUrl || metadata.substack_url || '').trim()
    const cleanRelatedLink = String(metadata.relatedLink || '').trim()
    const effectiveSlug = String(metadata.slug || existingPublication?.slug || '').trim()

    if (cleanSourceDoi) {
      relatedIdentifiers.push({
        scheme: 'doi',
        identifier: cleanSourceDoi,
        relation: 'isDerivedFrom',
      })
    }
    if (cleanSourceUrl) {
      relatedIdentifiers.push({
        scheme: 'url',
        identifier: cleanSourceUrl,
        relation: 'isDerivedFrom',
      })
    }
    if (cleanSubstackUrl) {
      relatedIdentifiers.push({
        scheme: 'url',
        identifier: cleanSubstackUrl,
        relation: 'isIdenticalTo',
      })
    }
    if (cleanRelatedLink) {
      relatedIdentifiers.push({
        scheme: 'url',
        identifier: cleanRelatedLink,
        relation: 'references',
      })
    }
    if (effectiveSlug) {
      relatedIdentifiers.push({
        scheme: 'url',
        identifier: `https://epistecnologia.com/doi/${effectiveSlug}`,
        relation: 'isSupplementedBy',
      })
    }

    const keywordsArray = Array.isArray(metadata.keywords)
      ? metadata.keywords.map((k: string) => String(k).trim()).filter(Boolean)
      : []

    const licenseCode = String(metadata.license || existingPublication?.license || 'cc-by-4.0')
    const publicationType = String(metadata.publicationType || existingPublication?.publication_type || 'article')

    const metadataPayload = {
      metadata: {
        title: metadata.title,
        upload_type: 'publication',
        publication_type: publicationType === 'divulgation' ? 'article' : (['article', 'report', 'other'].includes(publicationType) ? publicationType : 'other'),
        description: metadata.description || 'Publicación científica y cultural de acceso abierto en Epistecnología (ISSN 3119-7108).',
        creators,
        keywords: keywordsArray,
        access_right: 'open',
        license: licenseCode,
        communities: [{ identifier: 'epistecnologia' }],
        journal_title: 'Epistecnología — Revista de divulgación científica y cultural',
        related_identifiers: relatedIdentifiers,
      },
    }

    const putRes = await fetch(`https://zenodo.org/api/deposit/depositions/${depositionId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${ZENODO_API_TOKEN}`,
      },
      body: JSON.stringify(metadataPayload),
    })
    if (!putRes.ok) {
      const putErr = await putRes.text()
      console.error('Error guardando metadatos Zenodo:', putErr)
      throw new Error('Zenodo rechazó los metadatos de la publicación.')
    }

    // 5. Publicar en Zenodo para obtener el DOI oficial
    const publishResponse = await fetch(`https://zenodo.org/api/deposit/depositions/${depositionId}/actions/publish`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${ZENODO_API_TOKEN}` },
    })
    if (!publishResponse.ok) {
      const errorBody = await publishResponse.text()
      console.error('Error al publicar en Zenodo:', errorBody)
      throw new Error('No se pudo publicar la deposición en Zenodo. Revisa los metadatos.')
    }
    const publishedData = await publishResponse.json()
    const newDoi = String(publishedData.doi || '')
    const zenodoRecordId = String(publishedData.id || publishedData.record_id || depositionId)
    const zenodoUrl = publishedData.links?.record_html || publishedData.links?.html || `https://zenodo.org/records/${zenodoRecordId}`
    const firstFile = Array.isArray(publishedData.files) && publishedData.files.length > 0 ? publishedData.files[0] : null
    const zenodoPdfUrl = firstFile?.links?.download
      || (firstFile?.key ? `https://zenodo.org/records/${zenodoRecordId}/files/${encodeURIComponent(firstFile.key)}?download=1` : zenodoUrl)

    const nowIso = new Date().toISOString()
    const pubYear = new Date().getFullYear()
    let finalSlug = effectiveSlug

    if (existingPublication) {
      // MODO A: Aprobación Editorial sobre public.doi_publications
      finalSlug = existingPublication.slug || `${slugify(metadata.title)}-${zenodoRecordId.slice(-4)}`

      const { error: updatePubErr } = await supabaseAdmin
        .from('doi_publications')
        .update({
          doi: newDoi,
          zenodo_record_id: zenodoRecordId,
          zenodo_url: zenodoUrl,
          zenodo_pdf_url: zenodoPdfUrl,
          status: 'published',
          published_at: nowIso,
          publication_year: pubYear,
          approved_by: user.id,
          pdf_storage_path: null,
          license: licenseCode,
          source_doi: cleanSourceDoi || existingPublication.source_doi || null,
          source_url: cleanSourceUrl || existingPublication.source_url || null,
        })
        .eq('id', existingPublication.id)

      if (updatePubErr) throw updatePubErr

      if (existingPublication.source_post_id) {
        await supabaseAdmin
          .from('posts')
          .update({ editorial_status: 'published', source_doi: cleanSourceDoi || null, source_url: cleanSourceUrl || null })
          .eq('id', existingPublication.source_post_id)
      }

      // Actualizar invitaciones pendientes vinculadas
      await supabaseAdmin
        .from('doi_author_invitations')
        .update({ status: 'doi_issued' })
        .eq('publication_id', existingPublication.id)
        .is('claimed_by_user_id', null)
        .in('status', ['pending_confirmation', 'confirmed'])

      // Reflejar en projects si el autor principal ya tiene cuenta en la plataforma
      const ownerId = existingPublication.primary_author_user_id
      if (ownerId) {
        const authorNames = creators.map((c: any) => c.name)
        const { data: mirroredProject } = await supabaseAdmin
          .from('projects')
          .upsert({
            user_id: ownerId,
            doi: newDoi,
            title: metadata.title,
            authors: authorNames,
            description: metadata.description,
            publication_year: pubYear,
            created_via_platform: true,
            source_doi: cleanSourceDoi || existingPublication.source_doi || null,
            source_url: cleanSourceUrl || existingPublication.source_url || null,
            zenodo_record_id: zenodoRecordId,
            zenodo_pdf_url: zenodoPdfUrl,
            license: licenseCode,
            keywords: keywordsArray,
          }, { onConflict: 'doi, user_id' })
          .select('id')
          .maybeSingle()

        if (mirroredProject?.id && !existingPublication.project_id) {
          await supabaseAdmin
            .from('doi_publications')
            .update({ project_id: mirroredProject.id })
            .eq('id', existingPublication.id)
        }

        await supabaseAdmin.from('author_inbox_messages').insert({
          recipient_user_id: ownerId,
          sender_user_id: user.id,
          is_global: false,
          category: 'doi_issued',
          title: `¡DOI oficial emitido: ${metadata.title}!`,
          body: `Tu publicación ha sido preservada en Zenodo (CERN) con el DOI ${newDoi} bajo ISSN 3119-7108 (En línea). Ya se encuentra indexada en el catálogo público.`,
          action_label: 'Ver ficha DOI',
          action_url: `/doi/${finalSlug}`,
          publication_id: existingPublication.id,
        })
      }

      // Correo opcional por Resend si existe correo del autor
      const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
      const authorEmail = existingPublication.primary_author_email
      if (RESEND_API_KEY && authorEmail) {
        try {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${RESEND_API_KEY}`,
            },
            body: JSON.stringify({
              from: 'invitaciones@notifications.epistecnologia.com',
              to: authorEmail,
              subject: `✅ DOI Oficial emitido para "${metadata.title}" — Epistecnología`,
              html: `
                <h2>¡Tu publicación ya tiene DOI oficial!</h2>
                <p>Hola ${escapeHtml(existingPublication.primary_author_name || 'autor/a')},</p>
                <p>Tu artículo <strong>${escapeHtml(metadata.title)}</strong> ha sido publicado oficialmente en <strong>Epistecnología — Revista de divulgación científica y cultural</strong> (ISSN 3119-7108 · Depósito Legal N° 2025-10424) y preservado en Zenodo (CERN).</p>
                <p><strong>DOI oficial:</strong> <a href="https://doi.org/${escapeHtml(newDoi)}">https://doi.org/${escapeHtml(newDoi)}</a></p>
                <p><a href="https://epistecnologia.com/doi/${encodeURIComponent(finalSlug)}" style="display:inline-block;padding:12px 22px;background:#b72a1e;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Ver ficha citable en Epistecnología</a></p>
              `,
            }),
          })
        } catch (emailErr) {
          console.warn('No se pudo enviar correo de DOI emitido:', emailErr)
        }
      }
    } else {
      // MODO B: Subida directa desde inv/profile.html
      const authorNames = creators.map((c: any) => c.name)
      const { data: insertedProj } = await supabaseAdmin
        .from('projects')
        .insert({
          user_id: user.id,
          doi: newDoi,
          title: metadata.title,
          authors: authorNames,
          description: metadata.description,
          publication_year: pubYear,
          created_via_platform: true,
          source_doi: cleanSourceDoi || null,
          source_url: cleanSourceUrl || null,
          zenodo_record_id: zenodoRecordId,
          zenodo_pdf_url: zenodoPdfUrl,
          license: licenseCode,
          keywords: keywordsArray,
        })
        .select('id')
        .maybeSingle()

      finalSlug = `${slugify(metadata.title)}-${zenodoRecordId.slice(-5)}`
      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('display_name, orcid, username')
        .eq('id', user.id)
        .maybeSingle()

      const leadOrcid = normalizeOrcidId(callerProfile?.orcid)
      const authorsJson = creators.map((c: any, idx: number) => ({
        name: c.name,
        affiliation: c.affiliation || '',
        orcid: idx === 0 ? (c.orcid || leadOrcid) : (c.orcid || ''),
        user_id: idx === 0 ? user.id : null,
        username: idx === 0 ? (callerProfile?.username || '') : '',
      }))

      await supabaseAdmin.from('doi_publications').upsert({
        slug: finalSlug,
        origin: 'profile_direct',
        status: 'published',
        title: metadata.title,
        summary: metadata.description,
        publication_type: publicationType,
        keywords: keywordsArray,
        license: licenseCode,
        authors: authorsJson,
        primary_author_user_id: user.id,
        primary_author_name: authorNames[0] || callerProfile?.display_name || 'Autor',
        primary_author_orcid: leadOrcid || null,
        source_doi: cleanSourceDoi || null,
        source_url: cleanSourceUrl || cleanRelatedLink || null,
        doi: newDoi,
        zenodo_record_id: zenodoRecordId,
        zenodo_url: zenodoUrl,
        zenodo_pdf_url: zenodoPdfUrl,
        published_at: nowIso,
        publication_year: pubYear,
        submitted_by: user.id,
        approved_by: user.id,
        project_id: insertedProj?.id || null,
      }, { onConflict: 'doi' })
    }

    return new Response(JSON.stringify({
      doi: newDoi,
      zenodo_record_id: zenodoRecordId,
      zenodo_url: zenodoUrl,
      zenodo_pdf_url: zenodoPdfUrl,
      slug: finalSlug,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    console.error('Error en la Edge Function create-zenodo-doi:', err)
    return new Response(JSON.stringify({ error: err?.message || 'Error generando DOI en Zenodo.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  } finally {
    if (uploadedFilePathToRemove) {
      await supabaseAdmin.storage.from('zenodo-uploads').remove([uploadedFilePathToRemove]).catch(() => {})
    }
  }
})
