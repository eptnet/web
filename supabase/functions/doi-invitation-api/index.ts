// En: supabase/functions/doi-invitation-api/index.ts
// Desplegar con: npx supabase functions deploy doi-invitation-api --no-verify-jwt
// Acciones:
//   - get (pública por token secreto)
//   - confirm (pública por token secreto, valida checksum ORCID ISO 7064 MOD 11-2)
//   - send_email (requiere JWT de admin en profiles)

import { createClient } from 'npm:@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { corsHeaders } from '../_shared/cors.ts'

function normalizeOrcid(raw?: string | null): string {
  if (!raw) return ''
  return String(raw)
    .replace(/^https?:\/\/orcid\.org\//i, '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase()
}

function isValidOrcid(raw?: string | null): boolean {
  const clean = normalizeOrcid(raw)
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(clean)) return false
  const digits = clean.replace(/-/g, '')
  let total = 0
  for (let i = 0; i < 15; i += 1) {
    total = (total + Number(digits[i])) * 2
  }
  const remainder = total % 11
  const result = (12 - remainder) % 11
  const expected = result === 10 ? 'X' : String(result)
  return digits[15] === expected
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

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

    const body = await req.json()
    const action = String(body?.action || 'get').trim()
    const token = String(body?.token || '').trim()

    if (!token || token.length < 8) {
      return new Response(JSON.stringify({ error: 'Token de invitación inválido.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      })
    }

    const { data: inv, error: invErr } = await supabaseAdmin
      .from('doi_author_invitations')
      .select('*')
      .eq('token', token)
      .maybeSingle()

    if (invErr || !inv) {
      return new Response(JSON.stringify({ error: 'Invitación no encontrada o expirada.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 404,
      })
    }

    const { data: pub, error: pubErr } = await supabaseAdmin
      .from('doi_publications')
      .select('id, slug, origin, status, title, summary, body_content, cover_url, publication_type, keywords, license, authors, primary_author_user_id, primary_author_name, primary_author_orcid, source_doi, source_url, substack_url, pdf_storage_path, doi, zenodo_record_id, zenodo_url, zenodo_pdf_url, published_at, publication_year')
      .eq('id', inv.publication_id)
      .maybeSingle()

    if (pubErr || !pub) {
      return new Response(JSON.stringify({ error: 'Publicación asociada no encontrada.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 404,
      })
    }

    if (action === 'get') {
      let claimedUsername = ''
      const targetProfileId = inv.claimed_by_user_id || pub.primary_author_user_id
      if (targetProfileId) {
        const { data: prof } = await supabaseAdmin
          .from('profiles')
          .select('username')
          .eq('id', targetProfileId)
          .maybeSingle()
        if (prof?.username) claimedUsername = prof.username
      }

      let previewPdfUrl = pub.zenodo_pdf_url || ''
      if (!previewPdfUrl && pub.pdf_storage_path) {
        const { data: signed } = await supabaseAdmin.storage
          .from('zenodo-uploads')
          .createSignedUrl(pub.pdf_storage_path, 900)
        if (signed?.signedUrl) previewPdfUrl = signed.signedUrl
      }

      const isExpired = Boolean(
        inv.expires_at &&
        new Date(inv.expires_at).getTime() < Date.now() &&
        inv.status === 'pending_confirmation'
      )

      const safePub = { ...pub }
      delete (safePub as any).pdf_storage_path

      return new Response(JSON.stringify({
        ok: true,
        expired: isExpired,
        invitation: {
          id: inv.id,
          token: inv.token,
          author_name: inv.author_name,
          author_affiliation: inv.author_affiliation,
          author_orcid: inv.author_orcid,
          consent_accepted: inv.consent_accepted,
          consent_accepted_at: inv.consent_accepted_at,
          consent_license: inv.consent_license,
          status: inv.status,
          claimed_by_user_id: inv.claimed_by_user_id,
          claimed_username: claimedUsername || null,
          og_image_url: inv.og_image_url || null,
          expires_at: inv.expires_at,
        },
        publication: {
          ...safePub,
          preview_pdf_url: previewPdfUrl || null,
        },
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (action === 'confirm') {
      if (inv.status === 'revoked') {
        throw new Error('Esta invitación fue revocada por el equipo editorial.')
      }

      const authorName = String(body?.author_name || '').trim()
      const authorAffiliation = String(body?.author_affiliation || '').trim() || null
      const rawOrcid = String(body?.author_orcid || '').trim()
      const consentAccepted = body?.consent_accepted === true
      const consentLicense = String(body?.consent_license || inv.consent_license || pub.license || 'cc-by-4.0')

      if (!consentAccepted) {
        throw new Error('Debes aceptar la autorización Creative Commons y el descargo de autoría para continuar.')
      }
      if (authorName.length < 2) {
        throw new Error('Ingresa tu nombre completo como autor(a) de la publicación.')
      }

      let cleanOrcid: string | null = null
      if (rawOrcid) {
        if (!isValidOrcid(rawOrcid)) {
          throw new Error('El ORCID iD ingresado no tiene formato o dígito verificador válido (ISO 7064).')
        }
        cleanOrcid = normalizeOrcid(rawOrcid)
      }

      const nextInvStatus = inv.status === 'pending_confirmation' ? 'confirmed' : inv.status
      const nowIso = new Date().toISOString()

      const { data: updatedInv, error: upInvErr } = await supabaseAdmin
        .from('doi_author_invitations')
        .update({
          author_name: authorName,
          author_affiliation: authorAffiliation,
          author_orcid: cleanOrcid,
          consent_accepted: true,
          consent_accepted_at: nowIso,
          consent_license: consentLicense,
          status: nextInvStatus,
        })
        .eq('id', inv.id)
        .select('*')
        .single()

      if (upInvErr) throw upInvErr

      const authorsList = Array.isArray(pub.authors) && pub.authors.length > 0
        ? [...pub.authors]
        : [{}]
      authorsList[0] = {
        ...(typeof authorsList[0] === 'object' ? authorsList[0] : {}),
        name: authorName,
        affiliation: authorAffiliation || '',
        orcid: cleanOrcid || '',
      }

      const nextPubStatus = (pub.status === 'pending_review' || pub.status === 'draft')
        ? 'author_confirmed'
        : pub.status

      await supabaseAdmin
        .from('doi_publications')
        .update({
          primary_author_name: authorName,
          primary_author_orcid: cleanOrcid,
          license: consentLicense,
          authors: authorsList,
          status: nextPubStatus,
        })
        .eq('id', pub.id)

      return new Response(JSON.stringify({
        ok: true,
        invitation: {
          ...updatedInv,
          author_email: undefined,
        },
        publication_status: nextPubStatus,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    if (action === 'send_email') {
      const authHeader = req.headers.get('Authorization')
      if (!authHeader) {
        return new Response(JSON.stringify({ error: 'Se requiere sesión de administrador.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 401,
        })
      }

      const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      })
      const { data: { user } } = await supabaseClient.auth.getUser()
      if (!user) throw new Error('Sesión inválida.')

      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('is_admin, role')
        .eq('id', user.id)
        .maybeSingle()

      if (!(prof?.is_admin === true || prof?.role === 'admin')) {
        return new Response(JSON.stringify({ error: 'Solo administradores pueden enviar correos de invitación.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 403,
        })
      }

      if (!inv.author_email) {
        throw new Error('Esta invitación no tiene correo registrado para el autor.')
      }

      const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
      if (!RESEND_API_KEY) {
        throw new Error('RESEND_API_KEY no está configurada en Supabase Secrets.')
      }

      const inviteUrl = `https://epistecnologia.com/i/${encodeURIComponent(token)}`
      const emailHtml = `
        <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#141413;">
          <p style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#b72a1e;font-weight:700;margin:0 0 8px;">Epistecnología — Revista de divulgación científica y cultural</p>
          <h1 style="font-family:Georgia,serif;font-size:24px;margin:0 0 12px;">Confirma tus datos y obtén tu DOI oficial sin costo</h1>
          <p>Hola <strong>${escapeHtml(inv.author_name || 'autor/a')}</strong>,</p>
          <p>Tu artículo <strong>"${escapeHtml(pub.title)}"</strong> está listo para su preservación permanente y emisión de <strong>DOI oficial gratuito</strong> en nuestra comunidad de <strong>Zenodo (CERN)</strong>, con indexación en OpenAIRE bajo <strong>ISSN 3119-7108 (En línea)</strong> y <strong>Depósito Legal N° 2025-10424 (BNP)</strong>.</p>
          <p style="margin:24px 0;">
            <a href="${inviteUrl}" style="display:inline-block;padding:13px 24px;background:#b72a1e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">Confirmar autoría y licencia CC</a>
          </p>
          <p style="font-size:13px;color:#6e6b65;">Si el botón no abre, copia y pega este enlace:<br>${inviteUrl}</p>
        </div>
      `

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'invitaciones@notifications.epistecnologia.com',
          to: inv.author_email,
          subject: `Confirmación de autoría y DOI oficial: ${pub.title}`,
          html: emailHtml,
        }),
      })

      if (!resendRes.ok) {
        const errTxt = await resendRes.text()
        console.error('Resend error:', errTxt)
        throw new Error('No se pudo enviar el correo vía Resend.')
      }

      await supabaseAdmin
        .from('doi_author_invitations')
        .update({ email_sent_at: new Date().toISOString() })
        .eq('id', inv.id)

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      })
    }

    throw new Error('Acción no soportada.')
  } catch (err: any) {
    console.error('[doi-invitation-api] Error:', err)
    return new Response(JSON.stringify({ error: err?.message || 'Error procesando invitación.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
