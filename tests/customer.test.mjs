import test from "node:test";
import assert from "node:assert/strict";

import {
  getDemoCustomer,
  getCustomerOrders,
  getCustomerPurchases,
  requireCustomerOrder,
  linkDemoOrder
} from "../src/lib/customer.ts";

const orders = [
  { id: 1, customerId: "demo-1", status: "Recibido" },
  { id: 2, customerId: "demo-2", status: "Diagnostico" },
  { id: 3, status: "Recibido" }
];

const sales = [
  {
    id: 1, customerId: "demo-1", purchaseId: "DP-1",
    product: "SSD", quantity: 2, total: 129980, date: "Demo"
  },
  {
    id: 2, customerId: "demo-1", purchaseId: "DP-1",
    product: "RAM", quantity: 1, total: 59990, date: "Demo"
  },
  {
    id: 3, customerId: "demo-2", purchaseId: "DP-2",
    product: "Mouse", total: 24990, date: "Demo"
  }
];

test("Reconocer perfil demo", () => {
  assert.equal(getDemoCustomer("demo-1").id, "demo-1");
});

test("Rechazar perfil desconocido", () => {
  assert.throws(() => getDemoCustomer("otro"));
});

test("Mostrar ordenes asociadas al perfil", () => {
  assert.deepEqual(
    getCustomerOrders(orders, "demo-1").map(o => o.id),
    [1]
  );
});

test("Rechazar orden de otro cliente", () => {
  assert.throws(() =>
    requireCustomerOrder(orders, "demo-1", 2)
  );
});

test("Asociar orden sin cliente", () => {
  const result = linkDemoOrder(orders, 3, "demo-1");
  assert.equal(result[2].customerId, "demo-1");
  assert.equal(orders[2].customerId, undefined);
});

test("Impedir reasignacion accidental", () => {
  assert.throws(() =>
    linkDemoOrder(orders, 1, "demo-2")
  );
});

test("Agrupar productos de una misma compra", () => {
  const result = getCustomerPurchases(sales, "demo-1");
  assert.equal(result.length, 1);
  assert.equal(result[0].lines.length, 2);
  assert.equal(result[0].total, 189970);
});

test("Separar historial de compras por cliente", () => {
  const result = getCustomerPurchases(sales, "demo-2");
  assert.equal(result.length, 1);
  assert.equal(result[0].total, 24990);
});