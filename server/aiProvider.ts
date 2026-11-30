import { ENV } from "./_core/env";

/**
 * Penyedia AI yang kompatibel dengan API chat completions OpenAI (OpenRouter, Neosantara, dan lainnya).
 *
 * - Teks: AI_BASE_URL, AI_API_KEY, AI_MODEL (nama lama OPENROUTER_* tetap dibaca).
 * - Gambar (baca KTP, dokumen, rekening koran, foto survei): AI_VISION_BASE_URL, AI_VISION_API_KEY,
 *   AI_VISION_MODEL. Bila kosong, memakai pengaturan teks. Isi AI_VISION_MODEL=off untuk mematikan
 *   fitur gambar, misalnya bila model teks yang dipakai tidak bisa membaca gambar.
 */

export type AiKind = "text" | "vision";
export type AiConfig = { baseUrl: string; apiKey: string; model: string; enabled: boolean };

const trimSlash = (value: string) => value.replace(/\/+$/, "");

export function aiConfig(kind: AiKind): AiConfig {
  const text = { baseUrl: trimSlash(ENV.openRouterBaseUrl), apiKey: ENV.openRouterApiKey, model: ENV.aiModel };
  if (kind === "text") return { ...text, enabled: !!text.apiKey };
  const model = ENV.aiVisionModel || text.model;
  const apiKey = ENV.aiVisionApiKey || text.apiKey;
  return {
    baseUrl: ENV.aiVisionBaseUrl ? trimSlash(ENV.aiVisionBaseUrl) : text.baseUrl,
    apiKey,
    model,
    enabled: !!apiKey && model.toLowerCase() !== "off",
  };
}

export class AiHttpError extends Error {
  constructor(readonly status: number) {
    super(`Permintaan ke layanan AI gagal (HTTP ${status})`);
  }
}

type ChatPayload = {
  messages: Array<{ role: string; content: unknown }>;
  response_format?: { type: string; json_schema?: { schema?: unknown; [key: string]: unknown } };
  [key: string]: unknown;
};

/**
 * Mengirim permintaan chat completions dan mengembalikan isi pesan jawaban.
 * Tidak semua penyedia mendukung response_format json_schema. Bila penyedia menolak permintaan
 * (HTTP 400, 404, 415, 422), permintaan diulang dengan json_object, lalu tanpa response_format,
 * dengan skema JSON ditambahkan ke instruksi sistem.
 */
export async function chatCompletion(
  kind: AiKind,
  payload: ChatPayload,
  options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<{ content: string; model: string }> {
  const config = aiConfig(kind);
  if (!config.enabled) throw new AiHttpError(0);
  const fetchImpl = options.fetch ?? fetch;
  const send = (body: ChatPayload) =>
    fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://ssci-sinergi.id",
        "X-Title": "SSCI Sinergi",
      },
      body: JSON.stringify({ ...body, model: config.model }),
      signal: options.signal,
    });

  const schema = payload.response_format?.json_schema?.schema;
  const attempts: ChatPayload[] = [payload];
  if (payload.response_format) {
    const withSchemaHint = schema ? withInstruction(payload, `Jawab hanya dengan satu objek JSON yang sesuai skema berikut, tanpa teks lain:\n${JSON.stringify(schema)}`) : withInstruction(payload, "Jawab hanya dengan satu objek JSON, tanpa teks lain.");
    if (payload.response_format.type === "json_schema") attempts.push({ ...withSchemaHint, response_format: { type: "json_object" } });
    const { response_format: _omit, ...plain } = withSchemaHint;
    attempts.push(plain);
  }

  let lastStatus = 0;
  for (const attempt of attempts) {
    const response = await send(attempt);
    if (response.ok) {
      const data = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new AiHttpError(response.status);
      return { content, model: config.model };
    }
    lastStatus = response.status;
    if (![400, 404, 415, 422].includes(response.status)) break;
  }
  throw new AiHttpError(lastStatus);
}

function withInstruction(payload: ChatPayload, instruction: string): ChatPayload {
  const messages = [...payload.messages];
  const systemIndex = messages.findIndex(m => m.role === "system" && typeof m.content === "string");
  if (systemIndex >= 0) messages[systemIndex] = { ...messages[systemIndex]!, content: `${messages[systemIndex]!.content}\n\n${instruction}` };
  else messages.unshift({ role: "system", content: instruction });
  return { ...payload, messages };
}

/** Mengambil objek JSON dari jawaban model, termasuk bila dibungkus ```json ... ``` atau diberi teks pengantar. */
export function parseJsonContent(content: string): unknown {
  const trimmed = content.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1]!.trim());
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("Jawaban model bukan JSON");
  }
}
