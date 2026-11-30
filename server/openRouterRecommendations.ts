import {
  SSCI_RECOMMENDATION_PROMPT_VERSION,
  type SSCIClassification,
} from "@shared/ssciMethodology";
import { z } from "zod";
import { aiConfig, chatCompletion, parseJsonContent } from "./aiProvider";
import type { ScoreBreakdown } from "./scoring";

export const OPENROUTER_RECOMMENDATION_MODEL = "openai/gpt-6-luna";

type NarrativeInput = {
  classification: SSCIClassification;
  totalScore: number;
  sustainableFinanceScore: number;
  shariaScore: number;
  legalScore: number;
  scoreBreakdown: ScoreBreakdown;
  strengths: string;
  riskFactors: string;
  fallbackRecommendation: string;
};

const narrativeSchema = z.object({
  recommendation: z.string().trim().min(1).max(3000),
});

export type NarrativeResult = {
  recommendation: string;
  status: "generated" | "rule_fallback";
  model: string | null;
  promptVersion: string;
};

export async function generateNarrativeRecommendation(
  input: NarrativeInput,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {}
): Promise<NarrativeResult> {
  if (!aiConfig("text").enabled) {
    return fallback(input);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);

  try {
    const { content, model } = await chatCompletion("text", {
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Anda membantu analis BPRS menyusun narasi rekomendasi SSCI dalam Bahasa Indonesia. Skor, klasifikasi, risiko, dan kekuatan sudah final serta tidak boleh diubah. Jangan menyatakan keputusan persetujuan final. Jika riskFactors memuat \"Temuan pemeriksaan data\", sebutkan temuan tersebut secara eksplisit dan nyatakan perlu diverifikasi. Kembalikan JSON dengan satu properti recommendation.",
          },
          {
            role: "user",
            content: JSON.stringify(input),
          },
        ],
    }, { fetch: options.fetch, signal: controller.signal });
    const parsedNarrative = narrativeSchema.parse(parseJsonContent(content));

    return {
      recommendation: parsedNarrative.recommendation,
      status: "generated",
      model,
      promptVersion: SSCI_RECOMMENDATION_PROMPT_VERSION,
    };
  } catch (error) {
    console.warn(
      "[AI] Narrative unavailable; using deterministic fallback:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return fallback(input);
  } finally {
    clearTimeout(timeout);
  }
}

function fallback(input: NarrativeInput): NarrativeResult {
  return {
    recommendation: input.fallbackRecommendation,
    status: "rule_fallback",
    model: null,
    promptVersion: SSCI_RECOMMENDATION_PROMPT_VERSION,
  };
}
