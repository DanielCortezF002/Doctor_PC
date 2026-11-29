import test from "node:test";
import assert from "node:assert/strict";
import { registerSale } from "../src/lib/commercial.ts";

const products = [
  { id: 1, price: 64990, cost: 45000, stock: 8 }
];

test("Venta descuenta stock", () => {
  const result = registerSale(products, 1, 2);
  assert.equal(result.products[0].stock, 6);
});

test("Calcula ingreso y ganancia bruta", () => {
  const result = registerSale(products, 1, 2);
  assert.equal(result.sale.total, 129980);
  assert.equal(result.sale.grossProfit, 39980);
});

test("Rechaza ventas sin stock", () => {
  assert.throws(() => registerSale(products, 1, 9));
});

test("Aplica descuentos correctamente", () => {
  const result = registerSale(products, 1, 1, 5000);
  assert.equal(result.sale.total, 59990);
  assert.equal(result.sale.grossProfit, 14990);
});

test("No modifica el inventario original", () => {
  registerSale(products, 1, 2);
  assert.equal(products[0].stock, 8);
});

test("Rechaza cantidades invalidas", () => {
  assert.throws(() => registerSale(products, 1, -1));
});