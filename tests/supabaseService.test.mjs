import test from "node:test";
import assert from "node:assert/strict";

import {
  createServiceOrder,
  updateOrderStatus,
  addDiagnostic,
  approveBudget,
  getOrderHistory,
  getOrders,
  getServiceMetrics,
} from "../src/lib/supabaseService.ts";

// ─── Mock helpers ───

const ADMIN_TOKEN = "mock-admin-token";
const USER_TOKEN = "mock-user-token";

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

// ─── Order sample ───

const sampleOrder = {
  id: 1,
  customer_id: "550e8400-e29b-41d4-a716-446655440000",
  client: "Cliente Demo",
  phone: "912345678",
  device: "Notebook HP",
  serial: "DEMO-001",
  accessories: null,
  issue: "Sobrecalentamiento",
  diagnosis: null,
  solution: null,
  status: "Recibido",
  parts_cost: null,
  labor_price: null,
  total_quote: null,
  history: [{ status: "Recibido", date: "2026-01-01T00:00:00Z" }],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

// ─── Create Order Tests ───

test("Crear orden de servicio", async () => {
  const result = await createServiceOrder(
    {
      client: "Cliente Demo",
      device: "Notebook HP",
      issue: "Sobrecalentamiento",
      phone: "912345678",
      serial: "DEMO-001",
    },
    ADMIN_TOKEN,
    mockRpc("dp_create_service_order", 1)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.order_id, 1);
  }
});

test("Rechazar orden sin cliente", async () => {
  const result = await createServiceOrder(
    { client: " ", device: "Notebook", issue: "Falla" },
    ADMIN_TOKEN,
    mockRpcError("dp_create_service_order", "FIELDS_REQUIRED: Cliente obligatorio")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "FIELDS_REQUIRED");
  }
});

test("Rechazar orden sin equipo", async () => {
  const result = await createServiceOrder(
    { client: "Demo", device: " ", issue: "Falla" },
    ADMIN_TOKEN,
    mockRpcError("dp_create_service_order", "FIELDS_REQUIRED: Equipo obligatorio")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "FIELDS_REQUIRED");
  }
});

// ─── State Transition Tests ───

test("Avanzar a Diagnostico", async () => {
  const result = await updateOrderStatus(
    { order_id: 1, target_status: "Diagnostico" },
    ADMIN_TOKEN,
    mockRpc("dp_update_order_status", null)
  );
  assert.equal(result.success, true);
});

test("Rechazar salto de estado invalido", async () => {
  const result = await updateOrderStatus(
    { order_id: 1, target_status: "Entregado" },
    ADMIN_TOKEN,
    mockRpcError("dp_update_order_status", "INVALID_TRANSITION: Transicion invalida de Recibido a Entregado")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "INVALID_TRANSITION");
  }
});

test("Rechazar Presupuesto emitido sin diagnostico", async () => {
  const result = await updateOrderStatus(
    { order_id: 1, target_status: "Presupuesto emitido" },
    ADMIN_TOKEN,
    mockRpcError("dp_update_order_status", "DIAGNOSIS_REQUIRED: Registrar diagnostico y presupuesto con dp_issue_quote")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "DIAGNOSIS_REQUIRED");
  }
});

// ─── Diagnostic & Budget Tests ───

test("Registrar diagnostico y presupuesto", async () => {
  const result = await addDiagnostic(
    {
      order_id: 1,
      diagnosis: "Refrigeracion obstruida",
      solution: "Limpieza y cambio de pasta termica",
      parts_cost: 10000,
      labor_price: 25000,
    },
    ADMIN_TOKEN,
    mockRpc("dp_issue_quote", null)
  );
  assert.equal(result.success, true);
});

test("Rechazar diagnostico con montos negativos", async () => {
  const result = await addDiagnostic(
    {
      order_id: 1,
      diagnosis: "Falla",
      solution: "Solucion",
      parts_cost: -1,
      labor_price: 5000,
    },
    ADMIN_TOKEN,
    mockRpcError("dp_issue_quote", "AMOUNT_INVALID: Costo de repuestos no puede ser negativo")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "AMOUNT_INVALID");
  }
});

test("Rechazar diagnostico en estado incorrecto", async () => {
  const result = await addDiagnostic(
    {
      order_id: 1,
      diagnosis: "Falla",
      solution: "Solucion",
      parts_cost: 1000,
      labor_price: 5000,
    },
    ADMIN_TOKEN,
    mockRpcError("dp_issue_quote", "INVALID_TRANSITION: La orden debe estar en Diagnostico")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "INVALID_TRANSITION");
  }
});

// ─── Approve Budget Tests ───

test("Aprobar presupuesto", async () => {
  const result = await approveBudget(
    { order_id: 1 },
    USER_TOKEN,
    mockRpc("dp_update_order_status", null)
  );
  assert.equal(result.success, true);
});

// ─── History Tests ───

test("Obtener historial de orden", async () => {
  const orderWithHistory = {
    ...sampleOrder,
    status: "Presupuesto emitido",
    history: [
      { status: "Recibido", date: "2026-01-01T00:00:00Z" },
      { status: "Diagnostico", date: "2026-01-02T00:00:00Z" },
      { status: "Presupuesto emitido", date: "2026-01-03T00:00:00Z" },
    ]
  };

  const result = await getOrderHistory(
    1,
    USER_TOKEN,
    mockRpc("dp_get_order_history", orderWithHistory)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.history.length, 3);
    assert.equal(result.data.status, "Presupuesto emitido");
  }
});

test("Rechazar consulta de orden inexistente", async () => {
  const result = await getOrderHistory(
    999,
    USER_TOKEN,
    mockRpcError("dp_get_order_history", "ORDER_NOT_FOUND: Orden inexistente")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "ORDER_NOT_FOUND");
  }
});

// ─── Metrics & Listing Tests ───

test("Obtener ordenes de servicio", async () => {
  const result = await getOrders(
    USER_TOKEN,
    undefined,
    mockQuery([sampleOrder])
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].client, "Cliente Demo");
  }
});

test("Filtrar ordenes por cliente", async () => {
  const result = await getOrders(
    USER_TOKEN,
    "550e8400-e29b-41d4-a716-446655440000",
    mockQuery([sampleOrder])
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.length, 1);
  }
});

test("Calcular metricas de servicio", async () => {
  const orders = [
    { ...sampleOrder, status: "Recibido" },
    { ...sampleOrder, id: 2, status: "Presupuesto emitido", total_quote: 35000 },
    { ...sampleOrder, id: 3, status: "Entregado", total_quote: 50000 },
    { ...sampleOrder, id: 4, status: "En reparacion", total_quote: 20000 },
  ];

  const result = await getServiceMetrics(
    ADMIN_TOKEN,
    mockQuery(orders)
  );
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.total, 4);
    assert.equal(result.data.active, 3);
    assert.equal(result.data.delivered, 1);
    assert.equal(result.data.pending_approval, 1);
    assert.equal(result.data.approved_quotes_total, 70000);
  }
});

// ─── Authorization Tests ───

test("Rechazar orden sin autenticacion", async () => {
  const result = await createServiceOrder(
    { client: "Demo", device: "Notebook", issue: "Falla" },
    USER_TOKEN,
    mockRpcError("dp_create_service_order", "UNAUTHORIZED: Se requiere autenticacion")
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(result.code, "UNAUTHORIZED");
  }
});
