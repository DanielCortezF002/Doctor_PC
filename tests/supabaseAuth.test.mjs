import test from "node:test";
import assert from "node:assert/strict";

import {
  signIn,
  signUp,
  signOut,
  refreshSession,
  getAuthenticatedUser
} from "../src/lib/supabaseAuth.ts";

process.env.NEXT_PUBLIC_SUPABASE_URL =
  "https://demo.supabase.co";

process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_test";

const uid = "00000000-0000-4000-8000-000000000001";

const user = {
  id: uid,
  email: "demo@doctorpc.example",
  app_metadata: { role: "doctor_pc_admin" }
};

const tokens = {
  access_token: "mock-access-token",
  refresh_token: "mock-refresh-token",
  expires_in: 3600
};

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

test("Login verifica identidad administrativa", async () => {
  let calls = 0;

  const result = await signIn(
    user.email,
    "password-demo",
    async (url, options) => {
      calls++;

      if (url.endsWith("grant_type=password")) {
        assert.equal(options.method, "POST");
        assert.equal(JSON.parse(options.body).email, user.email);
        return json(tokens);
      }

      assert.ok(url.endsWith("/auth/v1/user"));
      assert.equal(
        options.headers.Authorization,
        "Bearer mock-access-token"
      );

      return json(user);
    }
  );

  assert.equal(calls, 2);
  assert.equal(result.success, true);
  assert.equal(result.data.user.role, "doctor_pc_admin");
});

test("No concede admin desde metadata editable", async () => {
  const result = await getAuthenticatedUser(
    "mock-token",
    async () => json({
      ...user,
      app_metadata: {},
      user_metadata: { role: "doctor_pc_admin" }
    })
  );

  assert.equal(result.success, true);
  assert.equal(result.data.role, "doctor_pc_customer");
});

test("Credenciales invalidas no crean sesion", async () => {
  const result = await signIn(
    user.email,
    "incorrecta",
    async () => json({ message: "Invalid credentials" }, 400)
  );

  assert.equal(result.success, false);
  assert.equal(result.code, "AUTH_REJECTED");
});

test("Registro sin confirmacion no crea sesion", async () => {
  const result = await signUp(
    user.email,
    "password-demo",
    async (url, options) => {
      assert.ok(url.endsWith("/auth/v1/signup"));

      const body = JSON.parse(options.body);
      assert.equal(body.email, user.email);
      assert.equal("role" in body, false);
      assert.equal("data" in body, false);

      return json(user);
    }
  );

  assert.equal(result.success, true);
  assert.equal(result.data.session, null);
  assert.equal(result.data.confirmationRequired, true);
});

test("Renovacion obtiene nuevos tokens e identidad", async () => {
  const result = await refreshSession(
    "old-refresh",
    async (url, options) => {
      if (url.endsWith("grant_type=refresh_token")) {
        assert.equal(
          JSON.parse(options.body).refresh_token,
          "old-refresh"
        );

        return json({
          ...tokens,
          refresh_token: "new-refresh"
        });
      }

      return json(user);
    }
  );

  assert.equal(result.success, true);
  assert.equal(result.data.refreshToken, "new-refresh");
});

test("Cerrar sesion admite HTTP 204", async () => {
  const result = await signOut(
    "mock-access-token",
    async (url, options) => {
      assert.ok(url.endsWith("logout?scope=local"));
      assert.equal(
        options.headers.Authorization,
        "Bearer mock-access-token"
      );

      return new Response(null, { status: 204 });
    }
  );

  assert.equal(result.success, true);
});

test("Token rechazado no concede identidad", async () => {
  const result = await getAuthenticatedUser(
    "invalid-token",
    async () => json({ message: "Invalid JWT" }, 401)
  );

  assert.equal(result.success, false);
  assert.equal(result.code, "AUTH_REJECTED");
});