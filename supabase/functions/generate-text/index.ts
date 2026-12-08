// =============================================================================
// Supabase Edge Function: generate-text (Epistecnología)
// Proveedor: Pollinations (OpenAI-compatible /v1/chat/completions)
// - Validación obligatoria de JWT contra Supabase Auth (401 si no autenticado)
// - Cadena resiliente de modelos con reintento automático y timeout (25s)
// - Límites seguros de entrada y encapsulación lista para futuro BYOK
// =============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_TEXT_CONTENT_LENGTH = 12_000;
const MAX_CUSTOM_PROMPT_LENGTH = 4_000;
const REQUEST_TIMEOUT_MS = 25_000;
const RETRYABLE_STATUSES = new Set([402, 403, 404, 408, 429, 500, 502, 503, 504]);

function isBalanceOrQuotaError(status: number, bodyText: string): boolean {
  if (status === 402 || status === 403) return true;
  const lower = (bodyText || "").toLowerCase();
  return lower.includes("paid balance") || lower.includes("balance") || lower.includes("insufficient") || lower.includes("quota");
}

interface TextProviderConfig {
  endpointUrl: string;
  apiKey: string;
  models: string[];
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

async function authenticateRequest(req: Request): Promise<{ ok: true; userId: string } | { ok: false; response: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, response: jsonResponse({ error: "Autenticación requerida (Bearer token faltante)." }, 401) };
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, response: jsonResponse({ error: "Configuración de Supabase incompleta en el servidor." }, 500) };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) {
    return { ok: false, response: jsonResponse({ error: "Sesión inválida o expirada." }, 401) };
  }

  return { ok: true, userId: data.user.id };
}

/**
 * Resuelve la configuración del proveedor compatible con OpenAI.
 * Encapsulado para facilitar soporte futuro de claves propias del investigador (BYOK).
 */
function resolveTextProviderConfig(_userId: string): TextProviderConfig {
  const apiKey = (Deno.env.get("POLLINATIONS_API_KEY") || "").trim();
  const primaryModel = (Deno.env.get("POLLINATIONS_TEXT_MODEL") || "").trim();
  const envFallbacks = (Deno.env.get("POLLINATIONS_TEXT_FALLBACKS") || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  // Catálogo verificado en capa gratuita (paid_only: false en gen.pollinations.ai/text/models)
  const defaultChain = ["openai", "openai-fast", "deepseek", "llama"];
  const rawChain = [
    ...(primaryModel ? [primaryModel] : []),
    ...(envFallbacks.length > 0 ? envFallbacks : defaultChain),
  ];

  // Deduplicar preservando el orden
  const models = Array.from(new Set(rawChain));

  return {
    endpointUrl: "https://gen.pollinations.ai/v1/chat/completions",
    apiKey,
    models,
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

async function callOpenAICompatibleWithFallback(
  provider: TextProviderConfig,
  systemMessage: string,
  userPrompt: string
): Promise<{ text: string; modelUsed: string }> {
  let lastError = "No se pudo obtener respuesta de ningún modelo de IA.";
  let sawBalanceError = false;

  for (const model of provider.models) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (provider.apiKey) {
        headers["Authorization"] = `Bearer ${provider.apiKey}`;
      }

      const response = await fetchWithTimeout(
        provider.endpointUrl,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemMessage },
              { role: "user", content: userPrompt },
            ],
          }),
        },
        REQUEST_TIMEOUT_MS
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        const balanceIssue = isBalanceOrQuotaError(response.status, errBody);
        if (balanceIssue) sawBalanceError = true;

        lastError = `Modelo "${model}" respondió HTTP ${response.status}: ${errBody.slice(0, 200)}`;
        console.warn(`[generate-text] ${lastError}`);
        if (RETRYABLE_STATUSES.has(response.status) || balanceIssue) {
          continue;
        }
        throw new Error(lastError);
      }

      const data = await response.json();
      const aiText = data?.choices?.[0]?.message?.content;
      if (typeof aiText === "string" && aiText.trim().length > 0) {
        return { text: aiText, modelUsed: model };
      }

      lastError = `Modelo "${model}" devolvió una respuesta vacía.`;
      console.warn(`[generate-text] ${lastError}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isBalanceOrQuotaError(0, msg)) sawBalanceError = true;
      lastError = `Fallo con modelo "${model}": ${msg}`;
      console.warn(`[generate-text] ${lastError}`);
    }
  }

  const finalErr = new Error(lastError) as Error & { isBalanceError?: boolean };
  finalErr.isBalanceError = sawBalanceError;
  throw finalErr;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido. Usa POST." }, 405);
  }

  // 1. Validación JWT obligatoria
  const auth = await authenticateRequest(req);
  if (!auth.ok) return auth.response;

  // 2. Parsear y validar payload
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
  }

  const textContent = typeof payload.textContent === "string" ? payload.textContent.trim() : "";
  const promptType = typeof payload.promptType === "string" ? payload.promptType.trim() : "";
  const customPrompt = typeof payload.customPrompt === "string" ? payload.customPrompt.trim() : "";

  if (textContent.length > MAX_TEXT_CONTENT_LENGTH) {
    return jsonResponse(
      { error: `textContent excede el límite máximo de ${MAX_TEXT_CONTENT_LENGTH} caracteres.` },
      400
    );
  }
  if (customPrompt.length > MAX_CUSTOM_PROMPT_LENGTH) {
    return jsonResponse(
      { error: `customPrompt excede el límite máximo de ${MAX_CUSTOM_PROMPT_LENGTH} caracteres.` },
      400
    );
  }

  const baseInstruction = customPrompt || "Sigue las instrucciones generales.";
  let prompt = "";

  if (promptType === "suggest_titles") {
    if (!textContent) return jsonResponse({ error: "Se requiere 'textContent' para sugerir títulos." }, 400);
    prompt = `Actúa como un editor experto en divulgación científica. Basado en el siguiente artículo, sugiere 5 títulos atractivos y concisos. Devuelve solo una lista numerada, sin introducciones. ${baseInstruction}. Artículo: "${textContent}"`;
  } else if (promptType === "create_summary") {
    if (!textContent) return jsonResponse({ error: "Se requiere 'textContent' para crear un resumen." }, 400);
    prompt = `Actúa como un comunicador científico. Crea un resumen conciso (máximo 100 palabras) del siguiente texto. ${baseInstruction}. Texto: "${textContent}"`;
  } else if (promptType === "generate_from_instructions") {
    if (!customPrompt) {
      return jsonResponse({ error: "Para 'generate_from_instructions', se requiere un 'customPrompt'." }, 400);
    }
    prompt = `${customPrompt}\n\nEl texto base sobre el que debes trabajar es el siguiente: "${textContent}"`;
  } else {
    return jsonResponse({ error: "Tipo de prompt no válido." }, 400);
  }

  // 3. Llamar a Pollinations con cadena de respaldo resiliente
  const provider = resolveTextProviderConfig(auth.userId);
  if (!provider.apiKey) {
    console.error("[generate-text] POLLINATIONS_API_KEY no configurada.");
    return jsonResponse({ error: "Servicio de IA no configurado en el servidor." }, 500);
  }

  try {
    const { text: aiText } = await callOpenAICompatibleWithFallback(
      provider,
      "Eres un asistente experto en comunicación científica.",
      prompt
    );

    return jsonResponse({ result: aiText }, 200);
  } catch (error) {
    const typedErr = error as Error & { isBalanceError?: boolean };
    const message = typedErr instanceof Error ? typedErr.message : "Error desconocido en proveedor de IA.";
    console.error("[generate-text] Todos los modelos fallaron:", message);
    const userMessage = typedErr?.isBalanceError
      ? "La cuota gratuita del asistente de IA se agotó temporalmente o los modelos activos requieren saldo. Intenta nuevamente en unos minutos."
      : "El servicio de IA no respondió a tiempo. Intenta nuevamente.";
    return jsonResponse({ error: userMessage }, 502);
  }
});
