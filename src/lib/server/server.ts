import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { readFileSync } from "fs";
import { existsSync } from "fs";
import path from "path";
import { scanApi } from "./api/scan";
import { runMigrations } from "./db/migrations";
import { seedEmployees } from "./db/seed";
import { connectMQTT, disconnectMQTT } from "./mqtt";

const app = new Hono();

// Configurar CORS
app.use("*", async (c, next) => {
  c.header("Access-Control-Allow-Origin", "http://localhost:5173");
  c.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  c.header("Access-Control-Allow-Headers", "Content-Type");
  
  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }
  
  await next();
});

// Middleware para logging
app.use("*", async (c, next) => {
  console.log(`${c.req.method} ${c.req.url}`);
  await next();
});

// Montar APIs
app.route("/api", scanApi);

// Servir archivos estáticos de build/ para SPA (Single Page App)
const BUILD_DIR = path.resolve(process.cwd(), "build/client");
const BUILD_EXISTS = existsSync(BUILD_DIR);

if (!BUILD_EXISTS) {
  console.warn("⚠️ Carpeta build/client no encontrada. Solo la API estará disponible.");
}

app.use("*", async (c) => {
  if (!BUILD_EXISTS) {
    // Si build no existe, solo servir API
    return c.json({ 
      error: "Frontend no construido", 
      message: "Solo la API está disponible en /api/",
      endpoints: {
        health: "/api/health",
        scan: "POST /api/scan",
        recent: "/api/recent"
      }
    }, 503);
  }

  try {
    const pathname = new URL(c.req.url).pathname;
    const filePath = path.join(BUILD_DIR, pathname === "/" ? "index.html" : pathname);
    
    // Prevenir directory traversal
    if (!filePath.startsWith(BUILD_DIR)) {
      return c.text("Forbidden", 403);
    }
    
    if (existsSync(filePath)) {
      const content = readFileSync(filePath, "binary");
      const ext = path.extname(filePath);
      const mimeTypes: { [key: string]: string } = {
        ".html": "text/html; charset=utf-8",
        ".js": "application/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".gif": "image/gif",
        ".woff": "font/woff",
        ".woff2": "font/woff2",
      };
      const contentType = mimeTypes[ext] || "application/octet-stream";
      return c.body(content, 200, { "Content-Type": contentType });
    }
    
    // Para rutas SPA, devolver index.html (permitir que Svelte maneje el routing)
    if (!pathname.startsWith("/api")) {
      const indexPath = path.join(BUILD_DIR, "index.html");
      if (existsSync(indexPath)) {
        const content = readFileSync(indexPath, "binary");
        return c.body(content, 200, { "Content-Type": "text/html; charset=utf-8" });
      }
    }
    
    return c.text("Not Found", 404);
  } catch (error) {
    console.error("Error sirviendo archivo:", error);
    return c.text("Internal Server Error", 500);
  }
});

// Inicializar
async function init() {
  console.log("🚀 Iniciando servidor...");
  await runMigrations();
  await seedEmployees();
  console.log("📦 Base de datos lista");
  
  // Conectar MQTT
  await connectMQTT();
}

// Iniciar servidor
init().then(() => {
  const port = Number(process.env.PORT ?? 3000);

  serve({
    fetch: app.fetch,
    port,
  });
  console.log(`✨ Servidor corriendo en http://localhost:${port}`);
  console.log(`   Health check: http://localhost:${port}/api/health`);
  console.log(`   Escaneo: POST http://localhost:${port}/api/scan`);
});

// Manejar cierre limpio
process.on('SIGINT', async () => {
  console.log('\n🛑 Cerrando servidor...');
  await disconnectMQTT();
  process.exit(0);
});