export const ENV = {
  appId: process.env.VITE_APP_ID ?? "ssci-pilot",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  // Penyedia AI (kompatibel OpenAI). AI_* lebih diutamakan; nama lama OPENROUTER_* tetap dibaca.
  openRouterApiKey: process.env.AI_API_KEY || process.env.OPENROUTER_API_KEY || "",
  openRouterBaseUrl:
    process.env.AI_BASE_URL || process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1",
  aiModel: process.env.AI_MODEL || "openai/gpt-6-luna",
  // Untuk fitur yang membaca gambar. Kosong berarti sama dengan pengaturan teks; AI_VISION_MODEL=off mematikannya.
  aiVisionBaseUrl: process.env.AI_VISION_BASE_URL || "",
  aiVisionApiKey: process.env.AI_VISION_API_KEY || "",
  aiVisionModel: process.env.AI_VISION_MODEL || "",
  pilotAdminEmail: process.env.PILOT_ADMIN_EMAIL ?? "",
  pilotAdminPassword: process.env.PILOT_ADMIN_PASSWORD ?? "",
  enforceTwoFactor: process.env.ENFORCE_TWO_FACTOR !== "false",
  // Tombol "Isi contoh dokumen" (uji coba dan demo). Matikan dengan DEMO_TOOLS=false.
  demoTools: process.env.DEMO_TOOLS !== "false",
  resetPilotAdminPassword: process.env.RESET_PILOT_ADMIN_PASSWORD === "true",
  resetPilotAdminTwoFactor: process.env.RESET_PILOT_ADMIN_2FA === "true",
  superAdminEmails: (process.env.SUPERADMIN_EMAILS || process.env.PILOT_ADMIN_EMAIL || "")
    .split(",")
    .map(email => email.trim().toLowerCase())
    .filter(Boolean),
};

export function validateRuntimeEnvironment() {
  if (!ENV.isProduction) return;

  const missing = [
    ["DATABASE_URL", ENV.databaseUrl],
    ["JWT_SECRET", ENV.cookieSecret],
    ["PILOT_ADMIN_EMAIL", ENV.pilotAdminEmail],
    ["PILOT_ADMIN_PASSWORD", ENV.pilotAdminPassword],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  if (ENV.cookieSecret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }
  new URL(ENV.databaseUrl);
  if (ENV.oAuthServerUrl) new URL(ENV.oAuthServerUrl);
  new URL(ENV.openRouterBaseUrl);
  if (ENV.aiVisionBaseUrl) new URL(ENV.aiVisionBaseUrl);
}
