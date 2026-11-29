import test from "node:test";
import assert from "node:assert/strict";

import {
  createProduct,
  updateProduct,
  moveStock,
  archiveProduct,
  getLowStock,
  getInventoryValue
} from "../src/lib/inventory.ts";

const products = [
  { id: 1, name: "SSD NVMe", price: 64990, cost: 45000, stock: 8 },
  { id: 2, name: "Cargador", price: 19990, cost: 10000, stock: 2 }
];

test("Crear producto", () => {
  const result = createProduct(products, {
    id: 3, name: "Mouse", price: 24990,
    cost: 12000, stock: 5
  });
  assert.equal(result.length, 3);
});

test("Rechazar productos duplicados", () => {
  assert.throws(() => createProduct(products, products[0]));
});

test("Editar precio", () => {
  const result = updateProduct(products, 1, {
    price: 59990
  });
  assert.equal(result[0].price, 59990);
});

test("Rechazar precios negativos", () => {
  assert.throws(() =>
    updateProduct(products, 1, { price: -1000 })
  );
});

test("Registrar entrada de mercaderia", () => {
  const result = moveStock(products, 1, 5);
  assert.equal(result[0].stock, 13);
});

test("Registrar salida de mercaderia", () => {
  const result = moveStock(products, 1, -3);
  assert.equal(result[0].stock, 5);
});

test("Impedir stock negativo", () => {
  assert.throws(() => moveStock(products, 1, -9));
});

test("Detectar stock bajo", () => {
  assert.equal(getLowStock(products).length, 1);
});

test("Calcular valor del inventario", () => {
  assert.equal(getInventoryValue(products), 380000);
});

test("Impedir archivado con stock", () => {
  assert.throws(() => archiveProduct(products, 1));
});

test("Archivar producto sin stock", () => {
  const result = archiveProduct(
    moveStock(products, 1, -8), 1
  );
  assert.equal(result[0].archived, true);
});

test("Conservar inventario original", () => {
  moveStock(products, 1, 5);
  assert.equal(products[0].stock, 8);
});