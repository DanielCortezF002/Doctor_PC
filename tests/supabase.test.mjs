import test from "node:test";
import assert from "node:assert/strict";

import {
  validateConfig,
  getRemoteProducts
} from "../src/lib/supabase.ts";

const config = {
  url: "https://demo.supabase.co",
  key: "sb_publishable_test"
};

const product = {
  id: 1,
  name: "SSD",
  category: "Hardware",
  price: 64990,
  stock: 8,
  archived: false
};

test("Validar configuracion Supabase", () => {
  assert.doesNotThrow(() => validateConfig(config));
});

test("Rechazar URL invalida", () => {
  assert.throws(() =>
    validateConfig({ ...config, url: "http://demo" })
  );
});

test("Rechazar clave secreta", () => {
  assert.throws(() =>
    validateConfig({ ...config, key: "sb_secret_test" })
  );
});

test("Consultar catalogo remoto", async () => {
  const request = async (url, options) => {
    assert.ok(url.includes("/rest/v1/dp_products"));
    assert.equal(options.headers.apikey, config.key);

    return new Response(JSON.stringify([product]), {
      status: 200
    });
  };

  const result = await getRemoteProducts(config, request);

  assert.deepEqual(result, [product]);
});

test("Gestionar error HTTP remoto", async () => {
  const request = async () =>
    new Response("Forbidden", { status: 403 });

  await assert.rejects(
    () => getRemoteProducts(config, request),
    /HTTP 403/
  );
});

test("Rechazar stock remoto negativo", async () => {
  const request = async () =>
    new Response(
      JSON.stringify([{ ...product, stock: -1 }])
    );

  await assert.rejects(
    () => getRemoteProducts(config, request),
    /Producto remoto invalido/
  );
});

test("Rechazar respuesta con formato invalido", async () => {
  const request = async () =>
    new Response(JSON.stringify({ error: true }));

  await assert.rejects(
    () => getRemoteProducts(config, request),
    /Respuesta de productos invalida/
  );
});