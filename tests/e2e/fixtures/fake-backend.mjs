// A fake skymail-backend and Keycloak token endpoint for the browser tests
// (playwright.config.ts starts it). Only the SkyMail server calls it.
//  - GET /v1/me answers from the bearer's claims as skymail-backend does once
//    Keycloak has accepted the token: 401 without a token, with another aud or
//    past its exp; 403 without a SkyMail role.
//  - POST /realms/e2e/protocol/openid-connect/token refreshes: the client must
//    be skymail with the e2e secret; a refresh token `refresh.<claims>` gets a
//    new access token for those claims, `revoked` gets invalid_grant.
//  - GET /healthz answers 204. Nothing else exists.
import { createServer } from "node:http";

const port = Number(process.argv[2]);
const ROLES = ["skymail:use", "skymail:manage", "skymail:read"];
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function claims(header) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

function me(req, res) {
  const c = claims(req.headers.authorization);
  const aud = Array.isArray(c?.aud) ? c.aud : [c?.aud];
  if (!c?.sub || !aud.includes("skymail") || (typeof c.exp === "number" && c.exp * 1000 < Date.now())) {
    json(res, 401, { code: "server.unauthorized", status: 401 });
    return;
  }
  const roles = ROLES.filter((role) => c.resource_access?.skymail?.roles?.includes(role));
  if (roles.length === 0) {
    json(res, 403, { code: "server.forbidden", status: 403 });
    return;
  }
  json(res, 200, { sub: c.sub, name: c.name, roles });
}

function token(req, res) {
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    const form = new URLSearchParams(raw);
    if (form.get("client_id") !== "skymail" || form.get("client_secret") !== "e2e-only") {
      json(res, 401, { error: "invalid_client" });
      return;
    }
    const refresh = form.get("refresh_token") ?? "";
    if (form.get("grant_type") !== "refresh_token" || !refresh.startsWith("refresh.")) {
      json(res, 400, { error: "invalid_grant" });
      return;
    }
    const person = JSON.parse(Buffer.from(refresh.slice("refresh.".length), "base64url").toString("utf8"));
    const exp = Math.floor(Date.now() / 1000) + 300;
    json(res, 200, {
      access_token: `${b64({ alg: "none", typ: "JWT" })}.${b64({ ...person, exp })}.`,
      refresh_token: refresh,
      expires_in: 300,
      token_type: "Bearer",
    });
  });
}

createServer((req, res) => {
  if (req.method === "GET" && req.url === "/healthz") return void res.writeHead(204).end();
  if (req.method === "GET" && req.url === "/v1/me") return me(req, res);
  if (req.method === "POST" && req.url === "/realms/e2e/protocol/openid-connect/token") return token(req, res);
  res.writeHead(404).end();
}).listen(port, "127.0.0.1");
