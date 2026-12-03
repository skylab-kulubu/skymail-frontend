// A fake skymail-backend for the browser tests (playwright.config.ts starts
// it). GET /v1/me answers from the bearer's claims as the real one does once
// Keycloak has accepted the token: 401 without a token or with another aud,
// 403 without a SkyMail role. GET /healthz answers 204. Nothing else exists.
import { createServer } from "node:http";

const port = Number(process.argv[2]);
const ROLES = ["skymail:use", "skymail:manage", "skymail:read"];

function claims(header) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    res.writeHead(204).end();
    return;
  }
  if (req.method === "GET" && req.url === "/v1/me") {
    const c = claims(req.headers.authorization);
    const aud = Array.isArray(c?.aud) ? c.aud : [c?.aud];
    if (!c?.sub || !aud.includes("skymail")) {
      res.writeHead(401, { "Content-Type": "application/problem+json" }).end(JSON.stringify({ code: "server.unauthorized", status: 401 }));
      return;
    }
    const roles = ROLES.filter((role) => c.resource_access?.skymail?.roles?.includes(role));
    if (roles.length === 0) {
      res.writeHead(403, { "Content-Type": "application/problem+json" }).end(JSON.stringify({ code: "server.forbidden", status: 403 }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ sub: c.sub, name: c.name, roles }));
    return;
  }
  res.writeHead(404).end();
}).listen(port, "127.0.0.1");
