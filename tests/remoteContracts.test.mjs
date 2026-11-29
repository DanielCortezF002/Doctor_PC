import test from "node:test";
import assert from "node:assert/strict";

import {
  createProduct,
  createPurchase,
  updateProduct,
  archiveProduct
} from "../src/lib/supabaseCommerce.ts";

import {
  updateOrderStatus,
  addDiagnostic
} from "../src/lib/supabaseService.ts";

process.env.NEXT_PUBLIC_SUPABASE_URL =
  "https://demo.supabase.co";

process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_test";

const token = "mock-admin-token";

test("RPC actualizar producto acepta HTTP 204", async () => {
  const result = await updateProduct(
    { product_id: 1, price: 25000 },
    token,
    async () => new Response(null, { status: 204 })
  );

  assert.equal(result.success, true);
});

test("RPC archivar producto acepta HTTP 204", async () => {
  const result = await archiveProduct(
    { product_id: 1 },
    token,
    async () => new Response(null, { status: 204 })
  );

  assert.equal(result.success, true);
});

test("RPC servicio acepta HTTP 204 al avanzar estado", async () => {
  const result = await updateOrderStatus(
    { order_id: 1, target_status: "Diagnostico" },
    token,
    async () => new Response(null, { status: 204 })
  );

  assert.equal(result.success, true);
});

test("RPC diagnostico acepta HTTP 204", async () => {
  const result = await addDiagnostic(
    {
      order_id: 1,
      diagnosis: "Falla de ventilador",
      solution: "Reemplazo",
      parts_cost: 10000,
      labor_price: 15000
    },
    token,
    async () => new Response(null, { status: 204 })
  );

  assert.equal(result.success, true);
});

test("RPC que requiere ID rechaza HTTP 204", async () => {
  const result = await createProduct(
    {
      name: "Producto QA",
      category: "QA",
      price: 10000,
      stock: 2,
      cost: 6000
    },
    token,
    async () => new Response(null, { status: 204 })
  );

  assert.equal(result.success, false);
});

test("Venta manual envia descuento e identidad nula", async () => {
  let captured;

  const result = await createPurchase(
    {
      items: [
        {
          product_id: 1,
          quantity: 2,
          discount: 1000
        }
      ],
      customer_id: null,
      idempotency_key: "10000000-0000-4000-8000-000000000001"
    },
    token,
    async (url, options) => {
      captured = {
        url,
        method: options.method,
        headers: options.headers,
        body: JSON.parse(options.body)
      };

      return new Response(
        JSON.stringify("20000000-0000-4000-8000-000000000001"),
        { status: 200 }
      );
    }
  );

  assert.equal(result.success, true);
  assert.ok(captured.url.endsWith("/rpc/dp_create_purchase"));
  assert.equal(captured.method, "POST");
  assert.equal(captured.headers.Authorization, `Bearer ${token}`);
  assert.equal(captured.body.p_customer_id, null);
  assert.equal(captured.body.p_items[0].discount, 1000);
  assert.equal(
    captured.body.p_idempotency_key,
    "10000000-0000-4000-8000-000000000001"
  );
});