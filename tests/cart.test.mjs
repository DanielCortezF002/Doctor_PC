import test from "node:test";
import assert from "node:assert/strict";

import {
  setCartQuantity,
  quoteCart
} from "../src/lib/cart.ts";

const products = [
  {
    id: 1, name: "SSD", category: "Hardware",
    price: 64990, stock: 8
  },
  {
    id: 2, name: "RAM", category: "Hardware",
    price: 59990, stock: 5
  }
];

const cart = [{ productId: 1, quantity: 2 }];

test("Agregar y actualizar producto", () => {
  const result = setCartQuantity(cart, products[0], 3);
  assert.equal(result.length, 1);
  assert.equal(result[0].quantity, 3);
});

test("Eliminar producto del carrito", () => {
  assert.equal(
    setCartQuantity(cart, products[0], 0).length, 0
  );
});

test("Rechazar cantidad negativa o decimal", () => {
  assert.throws(() =>
    setCartQuantity(cart, products[0], -1)
  );
  assert.throws(() =>
    setCartQuantity(cart, products[0], 1.5)
  );
});

test("Rechazar cantidad superior al stock", () => {
  assert.throws(() =>
    setCartQuantity(cart, products[0], 9)
  );
});

test("Rechazar producto archivado", () => {
  assert.throws(() =>
    quoteCart([{ ...products[0], archived: true }], cart)
  );
});

test("Rechazar carrito vacio", () => {
  assert.throws(() => quoteCart(products, []));
});

test("Rechazar duplicados", () => {
  assert.throws(() => quoteCart(products, [...cart, ...cart]));
});

test("Calcular compra de varios productos", () => {
  const result = quoteCart(products, [
    ...cart, { productId: 2, quantity: 1 }
  ]);

  assert.equal(result.total, 189970);
  assert.equal(result.units, 3);
});

test("Conservar carrito original", () => {
  setCartQuantity(cart, products[0], 4);
  assert.equal(cart[0].quantity, 2);
});

test("Revalidar precio y stock al comprar", () => {
  assert.throws(() =>
    quoteCart([{ ...products[0], stock: 1 }], cart)
  );

  assert.throws(() =>
    quoteCart([{ ...products[0], price: -1 }], cart)
  );
});