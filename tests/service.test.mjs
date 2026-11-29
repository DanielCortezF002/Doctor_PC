import test from "node:test";
import assert from "node:assert/strict";

import {
  receiveOrder,
  advanceOrder,
  issueQuote,
  getServiceMetrics
} from "../src/lib/service.ts";

const input = {
  client: "Cliente Demo",
  device: "Notebook HP",
  issue: "Sobrecalentamiento",
  serial: "DEMO-001"
};

const received = receiveOrder([], input);
const diagnosing = advanceOrder(received, 1, "Diagnostico");

const quoted = issueQuote(
  diagnosing, 1,
  "Refrigeracion obstruida",
  "Limpieza y cambio de pasta termica",
  10000, 25000
);

test("Registrar equipo", () => {
  assert.equal(received[0].status, "Recibido");
});

test("Rechazar cliente vacio", () => {
  assert.throws(() =>
    receiveOrder([], { ...input, client: " " })
  );
});

test("Iniciar diagnostico", () => {
  assert.equal(diagnosing[0].status, "Diagnostico");
});

test("Impedir saltos de estado", () => {
  assert.throws(() =>
    advanceOrder(received, 1, "Entregado")
  );
});

test("Calcular presupuesto", () => {
  assert.equal(quoted[0].totalQuote, 35000);
});

test("Rechazar montos negativos", () => {
  assert.throws(() =>
    issueQuote(diagnosing, 1, "Falla", "Solucion", -1, 5000)
  );
});

test("Exigir diagnostico previo", () => {
  assert.throws(() =>
    issueQuote(received, 1, "Falla", "Solucion", 1000, 5000)
  );
});

test("Exigir presupuesto escrito", () => {
  assert.throws(() =>
    advanceOrder(diagnosing, 1, "Presupuesto emitido")
  );
});

test("Aprobar presupuesto", () => {
  const result = advanceOrder(
    quoted, 1, "Presupuesto aprobado"
  );
  assert.equal(result[0].status, "Presupuesto aprobado");
});

test("Completar ciclo de reparacion", () => {
  let result = quoted;

  for (const status of [
    "Presupuesto aprobado",
    "En reparacion",
    "Listo para retiro",
    "Entregado"
  ]) {
    result = advanceOrder(result, 1, status);
  }

  assert.equal(result[0].status, "Entregado");
  assert.equal(result[0].history.length, 7);
});

test("Conservar historial original", () => {
  assert.equal(received[0].history.length, 1);
  assert.equal(received[0].status, "Recibido");
  assert.equal(quoted[0].history.length, 3);
});

test("Calcular indicadores tecnicos", () => {
  const metrics = getServiceMetrics(quoted);
  assert.equal(metrics.total, 1);
  assert.equal(metrics.active, 1);
  assert.equal(metrics.pendingApproval, 1);
  assert.equal(metrics.approvedQuotes, 0);
});

test("Rechazar orden inexistente", () => {
  assert.throws(() =>
    advanceOrder(received, 999, "Diagnostico")
  );
});

test("Impedir modificar presupuesto emitido", () => {
  assert.throws(() =>
    issueQuote(quoted, 1, "Otra falla", "Solucion", 0, 1000)
  );
});