import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { validateRuntimeEnvironment } from "./env";
import { assertDatabaseConnectivity } from "../db";
import { ensurePilotAdmin } from "../passwordAuth";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  validateRuntimeEnvironment();
  if (process.env.NODE_ENV === "production") {
    await assertDatabaseConnectivity();
    await ensurePilotAdmin();
  }
  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  // Berkas dikirim sebagai base64 (sepertiga lebih besar). Satu dokumen maksimal 5MB menjadi sekitar
  // 6,7MB; pembacaan rekening koran bisa membawa sampai 6 halaman gambar.
  app.use(express.json({ limit: "45mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));
  app.get("/api/health", (_req, res) => res.status(200).json({ ok: true }));
  const uploadDir = process.env.UPLOAD_DIR || "/data/uploads";
  app.use("/uploads", express.static(uploadDir));
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
