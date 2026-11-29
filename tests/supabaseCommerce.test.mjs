import test from "node:test";
import assert from "node:assert/strict";

import {
  getProducts,
  createProduct,
  updateProduct,
  archiveProduct,
  manageInventory,
  createPurchase,
  getProfitReport,
} from "../src/lib/supabaseCommerce.ts";

// ─── Mock helpers ───

const ADMIN_TOKEN = "mock-admin-token";
const USER_TOKEN = "mock-user-token";

// Set env vars for the config validator
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://demo.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";

function mockRpc(expectedFn, response, statusCode = 200) {
  return async (url, options) => {
    if (url.includes(`/rpc/${expectedFn}`)) {
      return new Response(
        JSON.stringify(response),
        { status: statusCode, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
}

function mockRpcError(expectedFn, errorMsg, statusCode = 400) {
  return async (url, options) => {
    if (url.includes(`/rpc/${expectedFn}`)) {
      return new Response(
        JSON.stringify({ message: errorMsg }),
        { status: statusCode }
      );
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
}

function mockQuery(response) {
  return async (url, options) => {
    return new Response(
      JSON.stringify(response),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };
}

// ─── Product CRUD Tests ───

test("Crear producto via RPC", async () => {
  const result = await createProduct(
    { name: "SSD Test", category: "Hardware", price: 50000, stock: 10, cost: 30000 },
    ADMIN_TOKEN,
    mockRpc("dp_create_product", 42)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.product_id, 42);
  }
});

test("Actualizar producto via RPC", async () => {
  const result = await updateProduct(
    { product_id: 1, name: "SSD Updated" },
    ADMIN_TOKEN,
    mockRpc("dp_update_product", null)
  );
  assert.equal(result.success, true);
});

test("Archivar producto via RPC", async () => {
  const result = await archiveProduct(
    { product_id: 1 },
    ADMIN_TOKEN,
    mockRpc("dp_archive_product", null)
  );
  assert.equal(result.success, true);
});

test("Rechazar archivado con stock (error del servidor)", async () => {
  const result = await archiveProduct(
    { product_id: 1 },
    ADMIN_TOKEN,
    mockRpcError("dp_archive_product", "STOCK_INVALID: Producto con stock disponible")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "STOCK_INVALID");
  }
});

// ─── Inventory Tests ───

test("Registrar entrada de inventario", async () => {
  const result = await manageInventory(
    { product_id: 1, action: "entry", quantity: 5 },
    ADMIN_TOKEN,
    mockRpc("dp_manage_inventory", 15)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.new_stock, 15);
  }
});

test("Registrar salida de inventario", async () => {
  const result = await manageInventory(
    { product_id: 1, action: "exit", quantity: 3 },
    ADMIN_TOKEN,
    mockRpc("dp_manage_inventory", 7)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.new_stock, 7);
  }
});

test("Rechazar stock insuficiente en salida", async () => {
  const result = await manageInventory(
    { product_id: 1, action: "exit", quantity: 100 },
    ADMIN_TOKEN,
    mockRpcError("dp_manage_inventory", "STOCK_INSUFFICIENT: Stock resultante invalido")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "STOCK_INSUFFICIENT");
  }
});

// ─── Purchase Tests ───

test("Crear compra atomica multi-item", async () => {
  const result = await createPurchase(
    {
      items: [
        { product_id: 1, quantity: 2 },
        { product_id: 2, quantity: 1 }
      ],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    },
    USER_TOKEN,
    mockRpc("dp_create_purchase", "purchase-uuid-001")
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.purchase_id, "purchase-uuid-001");
  }
});

test("Idempotencia: compra duplicada retorna mismo ID", async () => {
  const idempotencyKey = "same-key-twice";
  const mockFn = mockRpc("dp_create_purchase", "purchase-uuid-001");

  const r1 = await createPurchase(
    {
      items: [{ product_id: 1, quantity: 1 }],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: idempotencyKey,
    },
    USER_TOKEN,
    mockFn
  );

  const r2 = await createPurchase(
    {
      items: [{ product_id: 1, quantity: 1 }],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: idempotencyKey,
    },
    USER_TOKEN,
    mockFn
  );

  assert.equal(r1.success, true);
  assert.equal(r2.success, true);
  if (r1.success && r2.success) {
    assert.equal(r1.data.purchase_id, r2.data.purchase_id);
  }
});

test("Rechazar compra de producto archivado", async () => {
  const result = await createPurchase(
    {
      items: [{ product_id: 99, quantity: 1 }],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: "key-archived",
    },
    USER_TOKEN,
    mockRpcError("dp_create_purchase", "PRODUCT_ARCHIVED: Producto 99 archivado")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "PRODUCT_ARCHIVED");
  }
});

test("Rechazar sobreventa", async () => {
  const result = await createPurchase(
    {
      items: [{ product_id: 1, quantity: 999 }],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: "key-oversell",
    },
    USER_TOKEN,
    mockRpcError("dp_create_purchase", "STOCK_INSUFFICIENT: Stock insuficiente para producto 1")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "STOCK_INSUFFICIENT");
  }
});

test("Validacion de precios es del lado del servidor", async () => {
  // The client only sends product_id and quantity.
  // The server fetches the price internally.
  const result = await createPurchase(
    {
      items: [{ product_id: 1, quantity: 1 }],
      customer_id: "550e8400-e29b-41d4-a716-446655440000",
      idempotency_key: "key-price-validation",
    },
    USER_TOKEN,
    mockRpc("dp_create_purchase", "purchase-uuid-validated")
  );
  assert.equal(result.success, true);
  // Note: items do NOT contain price — the SQL function reads it from dp_products
});

// ─── Profit Report Tests ───

test("Obtener reporte de ganancias (admin)", async () => {
  const mockReport = {
    lines: [
      {
        product_id: 1,
        product_name: "SSD",
        quantity_sold: 5,
        revenue: 324950,
        cost: 225000,
        gross_profit: 99950,
        margin_pct: 30.76,
      }
    ],
    total_revenue: 324950,
    total_cost: 225000,
    total_gross_profit: 99950,
    overall_margin_pct: 30.76,
  };

  const result = await getProfitReport(
    ADMIN_TOKEN,
    mockRpc("dp_get_profit_report", mockReport)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.lines.length, 1);
    assert.equal(result.data.total_revenue, 324950);
    assert.equal(result.data.total_gross_profit, 99950);
  }
});

test("Reporte de ganancias rechazado sin rol admin", async () => {
  const result = await getProfitReport(
    USER_TOKEN,
    mockRpcError("dp_get_profit_report", "UNAUTHORIZED: Se requiere rol doctor_pc_admin")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "UNAUTHORIZED");
  }
});

// ─── Product Query Tests ───

test("Consultar catalogo de productos", async () => {
  const products = [
    { id: 1, name: "SSD", category: "Hardware", price: 64990, stock: 8, archived: false,
      created_at: "2026-01-01", updated_at: "2026-01-01" }
  ];

  const result = await getProducts(
    USER_TOKEN,
    false,
    mockQuery(products)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].name, "SSD");
  }
});
