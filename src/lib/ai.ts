/**
 * AI provider abstraction for receipt OCR extraction and classification.
 * - Z.ai sandbox: z-ai-web-dev-sdk (config in /etc/.z-ai-config)
 * - External hosts (e.g. Vercel): OpenRouter with a vision-capable model
 *
 * AI output is ALWAYS a suggestion with provenance (model + confidence + note).
 * It never mutates authoritative financial data and never fabricates values.
 */

export type AiResult<T> = { ok: true; data: T; model: string } | { ok: false; error: string; model: string };

let sdkPromise: Promise<any> | null = null;
async function getZai(): Promise<any | null> {
  if (!sdkPromise) {
    sdkPromise = (async () => {
      try {
        const mod = await import("z-ai-web-dev-sdk");
        const ZAI = mod.default ?? mod;
        if (process.env.ZAI_CONFIG_JSON) {
          return new ZAI(JSON.parse(Buffer.from(process.env.ZAI_CONFIG_JSON, "base64").toString("utf-8")));
        }
        return await ZAI.create();
      } catch {
        return null;
      }
    })();
  }
  return sdkPromise;
}

async function chat(messages: unknown[], maxTokens = 700): Promise<{ text: string; model: string } | null> {
  const zai = await getZai();
  if (zai) {
    try {
      const completion = await zai.chat.completions.create({
        messages,
        thinking: { type: "disabled" },
      });
      const text = completion.choices?.[0]?.message?.content ?? "";
      if (text.trim()) return { text, model: "GLM" };
    } catch {
      /* fall through to OpenRouter */
    }
  }
  const orKey = process.env.OPENROUTER_API_KEY;
  if (orKey) {
    const model = process.env.OPENROUTER_VISION_MODEL || process.env.OPENROUTER_MODEL || "google/gemini-2.0-flash-exp:free";
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${orKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(45000),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        const text = data.choices?.[0]?.message?.content ?? "";
        if (text.trim()) return { text, model: `openrouter/${model}` };
      }
    } catch {
      /* fall through */
    }
  }
  return null;
}

function extractJson(text: string): unknown {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

export async function extractReceiptFields(
  imageBase64: string,
  mime: string,
): Promise<AiResult<Record<string, unknown>>> {
  const prompt = `You are assisting a Ghanaian construction company's receipt control system. Extract from this receipt/invoice photo the following fields. Respond with ONLY a JSON object, no prose: {"supplier_name": string|null, "invoice_number": string|null, "receipt_number": string|null, "date": "YYYY-MM-DD"|null, "currency": string|null, "amount": number|null, "vat_amount": number|null, "vat_rate": string|null, "supplier_tin": string|null, "items": [{description: string, qty: string|null, price: number|null}]|null, "is_handwritten": boolean, "readability": "clear"|"partial"|"illegible", "notes": string}. If a field is not visible use null. Never invent values.`;
  const messages = [
    {
      role: "user",
      content: [
        { type: "image_url", image_url: { url: `data:${mime};base64,${imageBase64}` } },
        { type: "text", text: prompt },
      ],
    },
  ];
  const result = await chat(messages, 900);
  if (!result) return { ok: false, error: "No vision-capable AI provider available in this environment", model: "none" };
  const data = extractJson(result.text);
  if (!data || typeof data !== "object") {
    return { ok: false, error: "AI response could not be parsed as JSON", model: result.model };
  }
  return { ok: true, data: data as Record<string, unknown>, model: result.model };
}

export async function suggestCategory(
  description: string,
  categories: { code: string; name: string }[],
): Promise<AiResult<{ category_code: string; reason: string; confidence: number }>> {
  const prompt = `A Ghanaian construction company records an expense: "${description}".
Pick the best accounting category from: ${categories.map((c) => `${c.code} (${c.name})`).join(", ")}.
Respond with ONLY JSON: {"category_code": string, "reason": string (one sentence), "confidence": number between 0 and 1}.`;
  const result = await chat([{ role: "user", content: prompt }], 200);
  if (!result) return { ok: false, error: "No AI provider available", model: "none" };
  const data = extractJson(result.text) as { category_code?: string; reason?: string; confidence?: number } | null;
  if (!data?.category_code) return { ok: false, error: "AI response could not be parsed", model: result.model };
  return {
    ok: true,
    model: result.model,
    data: {
      category_code: String(data.category_code),
      reason: String(data.reason ?? ""),
      confidence: Math.min(Math.max(Number(data.confidence ?? 0.5), 0), 1),
    },
  };
}
