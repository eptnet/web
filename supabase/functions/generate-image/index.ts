// =============================================================================
// Supabase Edge Function: generate-image (Epistecnología)
// Proveedor: Pollinations (https://gen.pollinations.ai/image/...)
// - Validación obligatoria de JWT contra Supabase Auth (401 si no autenticado)
// - Clave enviada exclusivamente en cabecera Authorization: Bearer (NUNCA en URL)
// - Lista blanca de motores + cadena de respaldo automática + timeout (45s)
// - Detección real de Content-Type y códigos HTTP reales en errores
// =============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_PROMPT_LENGTH = 1_500;
const REQUEST_TIMEOUT_MS = 45_000;

const ALLOWED_ENGINES = new Set([
  "flux",
  "z-image",
  "z-image-turbo",
  "zimage",
  "flux-klein",
  "klein",
  "turbo",
  "gptimage",
  "nanobanana",
]);

function isBalanceOrQuotaError(status: number, bodyText: string): boolean {
  if (status === 402 || status === 403) return true;
  const lower = (bodyText || "").toLowerCase();
  return lower.includes("paid balance") || lower.includes("balance") || lower.includes("insufficient") || lower.includes("quota");
}

const STYLE_MODIFIERS: Record<string, string> = {
  editorial:
    "award-winning professional editorial illustration, pristine composition, flawless proportions, high-end commercial art, masterpiece, visually stunning, no deformations",
  realistic:
    "ultra-realistic 8k photography, shot on 35mm lens, perfect anatomy, sharp focus, National Geographic standard, highly detailed, photorealistic, no anatomical anomalies",
  photographic:
    "ultra-realistic 8k photography, shot on 35mm lens, perfect anatomy, sharp focus, National Geographic standard, highly detailed, photorealistic, no anatomical anomalies",
  vector:
    "premium vector graphics, clean SVG style, flat colors, perfect geometry, professional corporate illustration, minimalist, white background, UI asset",
  comic:
    "detailed modern comic book illustration, clean ink lines, vibrant editorial color palette, crisp 2d artwork, no text",
  cinematic:
    "Hollywood cinematic lighting, epic establishing shot, rule of thirds, photorealistic, majestic composition, 8k resolution, flawless perspective",
};

interface ImageProviderConfig {
  baseUrl: string;
  apiKey: string;
  engines: string[];
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function authenticateRequest(req: Request): Promise<{ ok: true; userId: string } | { ok: false; response: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      response: jsonResponse({ success: false, error: "Autenticación requerida (Bearer token faltante)." }, 401),
    };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      response: jsonResponse({ success: false, error: "Configuración de Supabase incompleta en el servidor." }, 500),
    };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) {
    return {
      ok: false,
      response: jsonResponse({ success: false, error: "Sesión inválida o expirada." }, 401),
    };
  }

  return { ok: true, userId: data.user.id };
}

/**
 * Resuelve la configuración del proveedor de imágenes.
 * Encapsulado para facilitar soporte futuro de claves propias del investigador (BYOK).
 */
function resolveImageProviderConfig(_userId: string, requestedEngineRaw: string): ImageProviderConfig {
  const apiKey = (Deno.env.get("POLLINATIONS_API_KEY") || "").trim();
  const normalizedRequested = requestedEngineRaw.trim().toLowerCase();
  const requestedEngine = ALLOWED_ENGINES.has(normalizedRequested) ? normalizedRequested : "flux";

  const envFallbacks = (Deno.env.get("POLLINATIONS_IMAGE_FALLBACKS") || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => ALLOWED_ENGINES.has(e));

  // Catálogo verificado en capa gratuita (paid_only: false en gen.pollinations.ai/image/models)
  const fallbackChain = envFallbacks.length > 0 ? envFallbacks : ["flux", "z-image", "flux-klein"];
  const engines = Array.from(new Set([requestedEngine, ...fallbackChain]));

  return {
    baseUrl: "https://gen.pollinations.ai/image",
    apiKey,
    engines,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Método no permitido. Usa POST." }, 405);
  }

  // 1. Validación JWT obligatoria
  const auth = await authenticateRequest(req);
  if (!auth.ok) return auth.response;

  // 2. Parsear y validar payload
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ success: false, error: "Cuerpo JSON inválido." }, 400);
  }

  const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
  const style = typeof payload.style === "string" ? payload.style.trim().toLowerCase() : "";
  const ratio = typeof payload.ratio === "string" ? payload.ratio.trim() : "1:1";
  const engine = typeof payload.engine === "string" ? payload.engine : "flux";

  if (!prompt) {
    return jsonResponse({ success: false, error: "No se recibió texto para generar la imagen." }, 400);
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return jsonResponse(
      { success: false, error: `El prompt supera el límite máximo de ${MAX_PROMPT_LENGTH} caracteres.` },
      400
    );
  }

  const styleModifier = STYLE_MODIFIERS[style] || "";
  let width = 1024;
  let height = 1024;
  if (ratio === "16:9") {
    width = 1024;
    height = 576;
  } else if (ratio === "9:16") {
    width = 576;
    height = 1024;
  }

  const combinedPrompt = styleModifier ? `${prompt}, ${styleModifier}` : prompt;
  const encodedPrompt = encodeURIComponent(combinedPrompt);
  const randomSeed = Math.floor(Math.random() * 1_000_000);

  const provider = resolveImageProviderConfig(auth.userId, engine);
  if (!provider.apiKey) {
    console.error("[generate-image] POLLINATIONS_API_KEY no configurada.");
    return jsonResponse({ success: false, error: "Servicio de imágenes IA no configurado en el servidor." }, 500);
  }

  // 3. Intentar motores en cascada enviando API key solo en Authorization: Bearer
  let lastError = "No se pudo generar la imagen con ningún motor.";
  let sawBalanceError = false;

  for (const currentEngine of provider.engines) {
    const imageUrl = `${provider.baseUrl}/${encodedPrompt}?width=${width}&height=${height}&model=${encodeURIComponent(currentEngine)}&seed=${randomSeed}`;
    try {
      const response = await fetchWithTimeout(
        imageUrl,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${provider.apiKey}`,
            Accept: "image/*",
          },
        },
        REQUEST_TIMEOUT_MS
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        if (isBalanceOrQuotaError(response.status, errBody)) {
          sawBalanceError = true;
        }
        lastError = `Motor "${currentEngine}" respondió HTTP ${response.status} (${response.statusText}): ${errBody.slice(0, 160)}`;
        console.warn(`[generate-image] ${lastError}`);
        continue;
      }

      const rawContentType = (response.headers.get("content-type") || "image/jpeg")
        .split(";")[0]
        .trim()
        .toLowerCase();

      if (!rawContentType.startsWith("image/")) {
        lastError = `Motor "${currentEngine}" devolvió Content-Type inesperado: ${rawContentType}`;
        console.warn(`[generate-image] ${lastError}`);
        continue;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0) {
        lastError = `Motor "${currentEngine}" devolvió un archivo vacío.`;
        console.warn(`[generate-image] ${lastError}`);
        continue;
      }

      const base64 = uint8ArrayToBase64(new Uint8Array(arrayBuffer));
      return jsonResponse(
        {
          success: true,
          image: `data:${rawContentType};base64,${base64}`,
          engineUsed: currentEngine,
        },
        200
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastError = `Fallo con motor "${currentEngine}": ${msg}`;
      console.warn(`[generate-image] ${lastError}`);
    }
  }

  console.error("[generate-image] Todos los motores fallaron:", lastError);
  const userMessage = sawBalanceError
    ? "La cuota gratuita del generador de imágenes IA se agotó temporalmente o el motor elegido requiere saldo. Intenta nuevamente con Flux o más tarde."
    : "No se pudo generar la imagen en este momento. Intenta nuevamente.";
  return jsonResponse({ success: false, error: userMessage }, 502);
});
