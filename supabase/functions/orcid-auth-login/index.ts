// En: supabase/functions/orcid-auth-login/index.ts
// Desplegar con: npx supabase functions deploy orcid-auth-login --no-verify-jwt
// Autentica o registra un investigador vía ORCID OAuth y devuelve un magiclink hashed_token
// para iniciar sesión nativa con supabase.auth.verifyOtp({ token_hash, type: 'magiclink' }).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'

const ALLOWED_ORIGINS = [
  'https://epistecnologia.com',
  'https://www.epistecnologia.com',
  'http://localhost:8788',
  'http://127.0.0.1:8788',
  'http://127.0.0.1:5500',
]

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || ''
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : 'https://epistecnologia.com'
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

async function signProof(payload: Record<string, unknown>, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const jsonB64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(jsonB64))
  const sigHex = Array.from(new Uint8Array(sigBuf), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${jsonB64}.${sigHex}`
}

async function verifyProof(proof: string, secret: string): Promise<Record<string, any> | null> {
  const parts = String(proof || '').split('.')
  if (parts.length !== 2) return null
  const [jsonB64, sigHex] = parts
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  )
  const sigBytes = new Uint8Array(sigHex.match(/.{1,2}/g)?.map((h) => parseInt(h, 16)) || [])
  const ok = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(jsonB64))
  if (!ok) return null
  const parsed = JSON.parse(decodeURIComponent(escape(atob(jsonB64))))
  if (!parsed?.exp || Date.now() > parsed.exp) return null
  return parsed
}

async function fetchPublicOrcidEmail(orcid: string): Promise<string> {
  try {
    const res = await fetch(`https://pub.orcid.org/v3.0/${encodeURIComponent(orcid)}/email`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return ''
    const data = await res.json()
    const emails = Array.isArray(data?.email) ? data.email : []
    const primary = emails.find((e: any) => e?.primary && e?.email) || emails.find((e: any) => e?.email)
    return String(primary?.email || '').trim().toLowerCase()
  } catch {
    return ''
  }
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const ORCID_CLIENT_ID = Deno.env.get('ORCID_CLIENT_ID') ?? ''
    const ORCID_CLIENT_SECRET = Deno.env.get('ORCID_CLIENT_SECRET') ?? ''

    if (!ORCID_CLIENT_ID || !ORCID_CLIENT_SECRET) {
      throw new Error('Las credenciales de ORCID no están configuradas en el servidor.')
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)
    const body = await req.json()
    const { authorization_code, redirect_uri, email_override, pending_doi_token, orcid_session_proof } = body || {}

    let orcidId = ''
    let fullName = ''

    if (orcid_session_proof) {
      const verified = await verifyProof(orcid_session_proof, ORCID_CLIENT_SECRET)
      if (!verified?.orcid) throw new Error('La sesión temporal de ORCID expiró. Vuelve a intentarlo.')
      orcidId = String(verified.orcid)
      fullName = String(verified.name || '')
    } else {
      if (!authorization_code || !redirect_uri) {
        throw new Error('Faltan authorization_code o redirect_uri.')
      }

      const tokenResponse = await fetch('https://orcid.org/oauth/token', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: ORCID_CLIENT_ID,
          client_secret: ORCID_CLIENT_SECRET,
          grant_type: 'authorization_code',
          code: String(authorization_code),
          redirect_uri: String(redirect_uri),
        }),
      })

      if (!tokenResponse.ok) {
        const errBody = await tokenResponse.text()
        console.error('[orcid-auth-login] Error ORCID:', errBody)
        throw new Error('Código de autorización de ORCID inválido o expirado.')
      }

      const tokenData = await tokenResponse.json()
      orcidId = String(tokenData.orcid || '').trim()
      fullName = String(tokenData.name || '').trim()
    }

    if (!orcidId) throw new Error('ORCID no devolvió un identificador válido.')

    const orcidUrl = `https://orcid.org/${orcidId}`

    // 1. Buscar perfil existente vinculado a este ORCID
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('id, display_name, username')
      .or(`orcid.eq.${orcidUrl},orcid.eq.${orcidId}`)
      .maybeSingle()

    let targetEmail = ''
    let targetUserId = existingProfile?.id || ''
    let isNewUser = false

    if (targetUserId) {
      const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(targetUserId)
      if (userErr || !userRes?.user?.email) {
        throw new Error('No se pudo recuperar el correo de la cuenta vinculada a este ORCID.')
      }
      targetEmail = userRes.user.email
    } else {
      // 2. Resolver email desde override -> invitación DOI -> perfil público ORCID
      const cleanOverride = String(email_override || '').trim().toLowerCase()
      if (cleanOverride && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanOverride)) {
        targetEmail = cleanOverride
      }

      if (!targetEmail && pending_doi_token) {
        const { data: inv } = await supabaseAdmin
          .from('doi_author_invitations')
          .select('author_email, author_name')
          .eq('token', String(pending_doi_token))
          .maybeSingle()
        if (inv?.author_email) targetEmail = String(inv.author_email).trim().toLowerCase()
        if (!fullName && inv?.author_name) fullName = String(inv.author_name).trim()
      }

      if (!targetEmail) {
        targetEmail = await fetchPublicOrcidEmail(orcidId)
      }

      if (!targetEmail) {
        const proof = await signProof(
          { orcid: orcidId, name: fullName, exp: Date.now() + 10 * 60 * 1000 },
          ORCID_CLIENT_SECRET
        )
        return new Response(JSON.stringify({
          needs_email: true,
          orcid: orcidId,
          name: fullName || 'Investigador/a',
          orcid_session_proof: proof,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 200,
        })
      }

      // Intentar generar link primero (si el email ya existía en auth.users)
      const { data: existingLink } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: targetEmail,
      })

      if (existingLink?.user?.id) {
        targetUserId = existingLink.user.id
      } else {
        const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: targetEmail,
          email_confirm: true,
          user_metadata: {
            full_name: fullName || targetEmail.split('@')[0],
            orcid: orcidUrl,
          },
        })
        if (createErr || !created?.user?.id) {
          throw new Error(createErr?.message || 'No se pudo crear el usuario con ORCID.')
        }
        targetUserId = created.user.id
        isNewUser = true
      }

      // Asegurar perfil actualizado con ORCID y rol investigador
      const safeName = fullName || targetEmail.split('@')[0]
      await supabaseAdmin
        .from('profiles')
        .update({
          orcid: orcidUrl,
          role: 'researcher',
          display_name: safeName,
        })
        .eq('id', targetUserId)
    }

    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
    })

    if (linkErr || !linkData?.properties?.hashed_token) {
      throw new Error(linkErr?.message || 'No se pudo emitir token de sesión.')
    }

    return new Response(JSON.stringify({
      ok: true,
      hashed_token: linkData.properties.hashed_token,
      email: targetEmail,
      orcid: orcidId,
      name: fullName || targetEmail.split('@')[0],
      is_new_user: isNewUser,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (err: any) {
    console.error('[orcid-auth-login] Error:', err)
    return new Response(JSON.stringify({ error: err?.message || 'Error en inicio de sesión ORCID.' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
