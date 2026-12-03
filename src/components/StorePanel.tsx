"use client";

import { useState } from "react";
import Storefront from "./Storefront";
import { quoteCart, setCartQuantity, type CartLine, type StoreProduct } from "@/lib/cart";

type Props = {
  products: StoreProduct[];
  onCheckout: (cart: CartLine[]) => boolean;
  headingLevel?: "h1" | "h2";
};

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP" });

export default function StorePanel({ products, onCheckout, headingLevel }: Props) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [message, setMessage] = useState("");

  const quantities = new Map(cart.map(line => [line.productId, line.quantity]));
  let quote: ReturnType<typeof quoteCart> | null = null;
  let quoteError = "";

  if (cart.length) {
    try {
      quote = quoteCart(products, cart);
    } catch (error) {
      quoteError = error instanceof Error ? error.message : "Carrito inválido";
    }
  }

  function change(product: StoreProduct, delta: number) {
    try {
      const quantity = quantities.get(product.id) ?? 0;
      setCart(setCartQuantity(cart, product, quantity + delta));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Operación inválida");
    }
  }

  function changeFromCatalog(productId: number, delta: number) {
    const product = products.find(item => item.id === productId);
    if (product) change(product, delta);
  }

  function checkout() {
    if (!quote) return;

    if (onCheckout(cart)) {
      setCart([]);
      setMessage(`Compra simulada realizada por ${money.format(quote.total)}.`);
    } else {
      setMessage("No se pudo completar la compra.");
    }
  }

  return (
    <Storefront
      products={products.filter(product => !product.archived)}
      quantities={quantities}
      onAdd={id => changeFromCatalog(id, 1)}
      onRemove={id => changeFromCatalog(id, -1)}
      headingLevel={headingLevel}
    >
      {cart.map(line => {
        const product = products.find(item => item.id === line.productId);

        return (
          <div className="pc-shop-record" key={line.productId}>
            <strong>{product?.name ?? "Producto no disponible"}</strong>
            <small>
              {line.quantity} {line.quantity === 1 ? "unidad" : "unidades"}
              {product && ` · ${money.format(product.price * line.quantity)}`}
            </small>
            <div className="pc-shop-actions">
              {product && (
                <>
                  <button className="pc-shop-secondary" type="button"
                    aria-label={`Reducir cantidad de ${product.name} en el carrito`}
                    onClick={() => change(product, -1)}>−</button>
                  <button className="pc-shop-secondary" type="button"
                    aria-label={`Aumentar cantidad de ${product.name} en el carrito`}
                    disabled={product.archived || line.quantity >= product.stock}
                    onClick={() => change(product, 1)}>+</button>
                </>
              )}
              <button className="pc-shop-secondary" type="button"
                aria-label={`Quitar ${product?.name ?? "producto no disponible"} del carrito`}
                onClick={() => setCart(cart.filter(item => item.productId !== line.productId))}>
                Quitar
              </button>
            </div>
          </div>
        );
      })}

      {quoteError && <p role="alert">{quoteError}</p>}
      {quote && <p className="pc-shop-price">Total referencial {money.format(quote.total)}</p>}
      {cart.length > 0 && (
        <>
          <small>Crédito simulado. Sin cobros reales.</small>
          <button className="pc-shop-primary" type="button" disabled={!quote} onClick={checkout}>
            Confirmar compra simulada
          </button>
          <button className="pc-shop-secondary" type="button" onClick={() => setCart([])}>
            Vaciar carrito
          </button>
        </>
      )}
      <div role="status">{message}</div>
    </Storefront>
  );
}
