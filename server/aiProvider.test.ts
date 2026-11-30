import { afterEach, describe, expect, it } from "vitest";
import { ENV } from "./_core/env";
import { aiConfig, chatCompletion, parseJsonContent } from "./aiProvider";

const original = { ...ENV };
afterEach(() => Object.assign(ENV, original));

function setProvider() {
  Object.assign(ENV, {
    openRouterApiKey: "kunci-teks",
    openRouterBaseUrl: "https://api.neosantara.xyz/v1/",
    aiModel: "sahabatai-lion-9b-ties-v1",
    aiVisionBaseUrl: "",
    aiVisionApiKey: "",
    aiVisionModel: "",
  });
}

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

describe("aiProvider", () => {
  it("memakai model dan alamat dari pengaturan, vision ikut teks bila kosong", () => {
    setProvider();
    expect(aiConfig("text")).toEqual({ baseUrl: "https://api.neosantara.xyz/v1", apiKey: "kunci-teks", model: "sahabatai-lion-9b-ties-v1", enabled: true });
    expect(aiConfig("vision").model).toBe("sahabatai-lion-9b-ties-v1");
    ENV.aiVisionModel = "off";
    expect(aiConfig("vision").enabled).toBe(false);
    ENV.aiVisionModel = "openai/gpt-6-luna";
    ENV.aiVisionBaseUrl = "https://openrouter.ai/api/v1";
    ENV.aiVisionApiKey = "kunci-gambar";
    expect(aiConfig("vision")).toEqual({ baseUrl: "https://openrouter.ai/api/v1", apiKey: "kunci-gambar", model: "openai/gpt-6-luna", enabled: true });
  });

  it("mengulang tanpa json_schema bila penyedia menolaknya", async () => {
    setProvider();
    const bodies: any[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.neosantara.xyz/v1/chat/completions");
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      return bodies.length < 3 ? new Response("{}", { status: 400 }) : ok('```json\n{"a":1}\n```');
    }) as unknown as typeof fetch;
    const result = await chatCompletion("text", {
      response_format: { type: "json_schema", json_schema: { name: "x", schema: { type: "object" } } },
      messages: [{ role: "system", content: "S" }, { role: "user", content: "U" }],
    }, { fetch: fetchImpl });
    expect(bodies.map(b => b.response_format?.type)).toEqual(["json_schema", "json_object", undefined]);
    expect(bodies.every(b => b.model === "sahabatai-lion-9b-ties-v1")).toBe(true);
    expect(bodies[2].messages[0].content).toContain('{"type":"object"}');
    expect(parseJsonContent(result.content)).toEqual({ a: 1 });
  });

  it("tidak mengulang bila kunci ditolak", async () => {
    setProvider();
    let calls = 0;
    const fetchImpl = (async () => { calls++; return new Response("{}", { status: 401 }); }) as unknown as typeof fetch;
    await expect(chatCompletion("text", { response_format: { type: "json_object" }, messages: [] }, { fetch: fetchImpl })).rejects.toThrow("HTTP 401");
    expect(calls).toBe(1);
  });

  it("mengambil JSON dari jawaban yang diberi teks pengantar", () => {
    expect(parseJsonContent('Berikut hasilnya: {"ok": true} semoga membantu')).toEqual({ ok: true });
    expect(() => parseJsonContent("tidak ada")).toThrow();
  });
});
