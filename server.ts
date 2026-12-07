import express from "express";
import { createServer as createViteServer } from "vite";
import http from "http";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getNetworkIps() {
  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    for (const iface of ifaceList || []) {
      if (iface.family === "IPv4" && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3005;
  const isProduction = process.env.NODE_ENV === "production";
  const httpServer = http.createServer(app);

  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    if (isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      res.setHeader(
        "Content-Security-Policy",
        [
          "default-src 'self'",
          "base-uri 'self'",
          "object-src 'none'",
          "script-src 'self' 'unsafe-inline' https://accounts.google.com",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob: https:",
          "connect-src 'self' https: wss:",
          "frame-src 'self' https://accounts.google.com https://checkout.infinitepay.io",
          "media-src 'self' blob:",
          "worker-src 'self' blob:",
          "form-action 'self' https://checkout.infinitepay.io",
        ].join("; ")
      );
    }

    next();
  });

  app.use(express.json());

  // API routes FIRST
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Compatibility endpoint: delegate authorization, contract ownership, amount,
  // persisted disconnection and charge history to the canonical Edge Function.
  app.post("/api/infinitepay/checkout", async (req, res) => {
    const authorization = req.get("authorization") || "";
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ok:false,error:"Solicitação inválida."});
    }
    if (!authorization.startsWith("Bearer ") && !(body.portal_token && body.portal_code)) {
      return res.status(401).json({ok:false,error:"Sessão necessária.",code:"UNAUTHORIZED"});
    }
    const origin = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
    const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
    if (!origin || !key) return res.status(503).json({ok:false,error:"Serviço de cobrança indisponível.",code:"CONFIG_UNAVAILABLE"});
    try {
      const url = new URL("/functions/v1/infinitepay-create-checkout", origin);
      if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname))) {
        return res.status(503).json({ok:false,error:"Configuração de cobrança inválida.",code:"CONFIG_UNAVAILABLE"});
      }
      const { handle: _untrustedHandle, ...payload } = body;
      const upstream = await fetch(url, {
        method:"POST", headers:{"Content-Type":"application/json",apikey:key,...(authorization?{Authorization:authorization}:{})},
        body:JSON.stringify(payload),signal:AbortSignal.timeout(20000),redirect:"error"
      });
      const result = await upstream.json().catch(()=>null);
      if (!result || typeof result !== "object") return res.status(502).json({ok:false,error:"Resposta de cobrança não confirmada. Confira o histórico antes de tentar novamente."});
      return res.status(upstream.status).json(result);
    } catch {
      return res.status(502).json({ok:false,error:"Não foi possível confirmar a cobrança. Confira o histórico antes de tentar novamente."});
    }
  });

  // Vite middleware for development
  if (!isProduction) {
    app.use((_req, res, next) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      next();
    });

    app.get("/service-worker.js", (_req, res) => {
      res.type("application/javascript").send(`
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (key) { return caches.delete(key); }));
    await self.registration.unregister();
    await self.clients.claim();
  })());
});
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: "0.0.0.0",
        hmr: {
          server: httpServer,
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production static file serving
    app.use(express.static(path.resolve(__dirname, "dist")));

    // SPA fallback for production
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(__dirname, "dist", "index.html"));
    });
  }

  let currentPort = PORT;
  const startListen = (port: number) => {
    currentPort = port;
    httpServer.listen(port, "0.0.0.0", () => {
      const ips = getNetworkIps();
      console.log(`\n======================================================`);
      console.log(`🚀 CapitalFlow Server rodando em modo ${isProduction ? 'PRODUÇÃO' : 'DESENVOLVIMENTO'}`);
      console.log(`------------------------------------------------------`);
      console.log(`➜ Local:            http://localhost:${port}`);
      if (ips.length > 0) {
        ips.forEach((ip) => {
          console.log(`➜ Rede (Wi-Fi/LAN):  http://${ip}:${port}`);
        });
      }
      console.log(`------------------------------------------------------`);
      console.log(`🌐 Para acesso externo via Internet:`);
      console.log(`   Execute em outro terminal: npm run dev:tunnel -- --port ${port}`);
      console.log(`======================================================\n`);
    });
  };

  httpServer.on("error", (err: any) => {
    if ((err.code === "EACCES" || err.code === "EADDRINUSE") && !process.env.PORT && currentPort < 3010) {
      const nextPort = currentPort + 1;
      console.warn(`⚠️ Porta ${currentPort} ocupada ou sem permissão (${err.code}). Tentando porta ${nextPort}...`);
      startListen(nextPort);
      return;
    }
    throw err;
  });

  startListen(PORT);
}

startServer();
