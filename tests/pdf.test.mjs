import test from "node:test";
import assert from "node:assert/strict";

import {
  buildDiagnosticPdf,
  getOrderCode
} from "../src/lib/diagnosticPdf.ts";

const order = {
  id: 1,
  client: "Cliente Demo",
  device: "Notebook HP",
  issue: "Sobrecalentamiento",
  status: "Presupuesto emitido",
  diagnosis: "Refrigeración obstruida",
  solution: "Limpieza y cambio de pasta térmica",
  partsCost: 10000,
  laborPrice: 25000,
  totalQuote: 35000
};

test("Generar codigo de orden", () => {
  assert.equal(getOrderCode(1), "OT-0001");
});

test("Generar encabezado y cierre PDF", () => {
  const pdf = buildDiagnosticPdf(order);
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.ok(pdf.endsWith("%%EOF\n"));
});

test("Rechazar orden sin diagnostico", () => {
  assert.throws(() =>
    buildDiagnosticPdf({ ...order, diagnosis: "" })
  );
});

test("Incluir presupuesto en el documento", () => {
  const pdf = buildDiagnosticPdf(order);
  const amount = Buffer.from("$35.000", "latin1")
    .toString("hex").toUpperCase();

  assert.ok(pdf.includes(amount));
});

test("Conservar caracteres del idioma espanol", () => {
  const pdf = buildDiagnosticPdf(order);
  const expected = Buffer
    .from("Refrigeración obstruida", "latin1")
    .toString("hex").toUpperCase();

  assert.ok(pdf.includes(expected));
});

test("Paginar diagnosticos extensos", () => {
  const pdf = buildDiagnosticPdf({
    ...order,
    diagnosis: "Diagnostico detallado.\n".repeat(100)
  });

  const count = Number(pdf.match(/\/Count (\d+)/)?.[1]);
  assert.ok(count > 1);
});

test("Validar posicion de tabla xref", () => {
  const pdf = buildDiagnosticPdf(order);
  const offset = Number(pdf.match(/startxref\n(\d+)/)?.[1]);

  assert.equal(pdf.slice(offset, offset + 4), "xref");

  const entries = pdf.matchAll(
    /^(\d{10}) 00000 n /gm
  );

  let id = 1;

  for (const entry of entries) {
    const offset = Number(entry[1]);
    assert.ok(pdf.slice(offset).startsWith(`${id} 0 obj`));
    id++;
  }

  assert.ok(id > 1);
});

test("Generar PDF sin modificar la orden", () => {
  const before = JSON.stringify(order);
  buildDiagnosticPdf(order);
  assert.equal(JSON.stringify(order), before);
});