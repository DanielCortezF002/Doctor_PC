import test from "node:test";
import assert from "node:assert/strict";
import { toDiagnosticOrder } from "../src/lib/serviceAdapter.ts";
import { buildDiagnosticPdf } from "../src/lib/diagnosticPdf.ts";

const remote = {
  id: 1,
  customer_id: "1e804c21-6edb-4d03-ba8a-d067e177a116",
  client: "Cliente Demo 1",
  device: "Notebook HP",
  phone: null,
  serial: "DEMO-001",
  accessories: "Cargador",
  issue: "Sobrecalentamiento",
  status: "Presupuesto emitido",
  diagnosis: "Pasta termica deteriorada",
  solution: "Mantencion interna",
  parts_cost: 10000,
  labor_price: 25000,
  total_quote: 35000,
  created_at: "2026-11-29T15:00:00Z",
  updated_at: "2026-11-29T15:10:00Z",
  history: [
    { status: "Recibido", date: "2026-11-29T15:00:00Z" },
    { status: "Presupuesto emitido", date: "2026-11-29T15:10:00Z" }
  ]
};

test("Adaptar orden remota al contrato PDF", () => {
  const result = toDiagnosticOrder(remote);
  assert.equal(result.customerId, remote.customer_id);
  assert.equal(result.totalQuote, 35000);
  assert.equal(result.partsCost, 10000);
  assert.equal(result.laborPrice, 25000);
  assert.equal(result.phone, undefined);
});

test("Adaptador no modifica el historial remoto", () => {
  const result = toDiagnosticOrder(remote);
  result.history[0].status = "Entregado";
  assert.equal(remote.history[0].status, "Recibido");
});

test("Generar PDF desde una orden remota", () => {
  const pdf = buildDiagnosticPdf(toDiagnosticOrder(remote));
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.ok(pdf.includes("%%EOF"));
});

test("Conservar presupuesto de valor cero", () => {
  const result = toDiagnosticOrder({
    ...remote,
    parts_cost: 0,
    labor_price: 0,
    total_quote: 0
  });
  assert.equal(result.totalQuote, 0);
});