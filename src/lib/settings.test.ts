import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { accountUrl, backendUrl, keycloakSettings, missingEnv, sessionCookieName } from "./settings";

const NAMES = ["AUTH_SECRET", "KEYCLOAK_ISSUER", "KEYCLOAK_CLIENT_ID", "KEYCLOAK_CLIENT_SECRET", "API_URL", "AUTH_URL", "AUTH_TRUST_HOST", "ACCOUNT_URL"];
const saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));

afterEach(() => {
  for (const name of NAMES) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

function set(env: Record<string, string>) {
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, env);
}

describe("the runtime settings", () => {
  it("names every variable a sign-in or a backend call needs", () => {
    set({});
    assert.deepEqual(missingEnv(), ["AUTH_SECRET", "KEYCLOAK_ISSUER", "KEYCLOAK_CLIENT_SECRET", "API_URL"]);
  });

  it("signs in with the skymail client unless told otherwise, and trims trailing slashes", () => {
    set({ KEYCLOAK_ISSUER: "https://e.yildizskylab.com/realms/e-skylab/", KEYCLOAK_CLIENT_SECRET: "s", API_URL: "http://skymail-backend:3000/" });
    assert.deepEqual(keycloakSettings(), { issuer: "https://e.yildizskylab.com/realms/e-skylab", clientId: "skymail", clientSecret: "s" });
    assert.equal(backendUrl(), "http://skymail-backend:3000");
  });

  it("refuses to sign in without the client secret", () => {
    set({ KEYCLOAK_ISSUER: "https://e.yildizskylab.com/realms/e-skylab" });
    assert.throws(() => keycloakSettings(), /KEYCLOAK_CLIENT_SECRET/);
  });

  it("links the account center only from an absolute http(s) ACCOUNT_URL", () => {
    set({});
    assert.equal(accountUrl(), undefined);
    set({ ACCOUNT_URL: " https://my.yildizskylab.com " });
    assert.equal(accountUrl(), "https://my.yildizskylab.com/");
    for (const bad of ["javascript:alert(1)", "my.yildizskylab.com", "   "]) {
      set({ ACCOUNT_URL: bad });
      assert.equal(accountUrl(), undefined, bad);
    }
  });

  it("names the session cookie with the __Host- prefix over https only", () => {
    assert.equal(sessionCookieName("https://mail.yildizskylab.com"), "__Host-authjs.session-token");
    assert.equal(sessionCookieName("http://localhost:3023"), "authjs.session-token");
    assert.equal(sessionCookieName(undefined), "authjs.session-token");
  });
});
