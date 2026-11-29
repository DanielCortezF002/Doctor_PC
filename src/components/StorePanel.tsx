"use client";

import { useState } from "react";

import {
  quoteCart,
  setCartQuantity,
  type CartLine,
  type StoreProduct
} from "@/lib/cart";

type Props = {
  products: StoreProduct[];
  onCheckout: (cart: CartLine[]) => boolean;
};

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

export default function StorePanel({
  products,
  onCheckout
}: Props) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("");

  const available = products.filter(p => !p.archived);

  const categories = [...new Set(
    available.map(p => p.category)
  )];

  const visible = available.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) &&
    (!category || p.category === category)
  );

  let quote: ReturnType<typeof quoteCart> | null = null;
  let quoteError = "";

  if (cart.length) {
    try {
      quote = quoteCart(products, cart);
    } catch (error) {
      quoteError = error instanceof Error
        ? error.message : "Carrito invalido";
    }
  }

  function change(product: StoreProduct, quantity: number) {
    try {
      setCart(setCartQuantity(cart, product, quantity));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error
        ? error.message : "Operacion invalida");
    }
  }

  function checkout() {
    if (!quote) return;

    const total = quote.total;

    if (onCheckout(cart)) {
      setCart([]);
      setMessage(
        `Compra simulada realizada por ${money(total)}.`
      );
    } else {
      setMessage("No se pudo completar la compra.");
    }
  }

  return (
    <>
      <section className="panel">
        <p className="eyebrow">DOCTOR PC / TIENDA ONLINE</p>
        <h2>Tecnologia, accesorios y componentes</h2>
        <p className="muted">
          Explora nuestros productos y simula una compra.
        </p>

        <div className="notice">
          DEMO: credito ficticio ilimitado.
          No se realizan cobros reales.
        </div>

        <input
          aria-label="Buscar producto"
          placeholder="Que producto estas buscando?"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <select
          aria-label="Categoria"
          value={category}
          onChange={e => setCategory(e.target.value)}
        >
          <option value="">Todas las categorias</option>
          {categories.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </section>

      <div className="catalog">
        {visible.map(product => {
          const quantity = cart.find(
            line => line.productId === product.id
          )?.quantity ?? 0;

          return (
            <article className="panel product" key={product.id}>
              <small>{product.category}</small>
              <h2>{product.name}</h2>

              <strong className="price">
                {money(product.price)}
              </strong>

              <p className="muted">
                {product.stock} unidades disponibles
              </p>

              <button
                className="primary"
                disabled={quantity >= product.stock}
                onClick={() => change(product, quantity + 1)}
              >
                {product.stock === 0
                  ? "Sin stock"
                  : "Agregar al carrito"}
              </button>

              {quantity > 0 && (
                <small>En carrito: {quantity}</small>
              )}
            </article>
          );
        })}
      </div>

      {!visible.length && (
        <p className="muted">
          No hay productos coincidentes.
        </p>
      )}

      <section className="panel">
        <h2>Mi carrito de compras</h2>

        {!cart.length && (
          <p className="muted">Tu carrito esta vacio.</p>
        )}

        {cart.map(line => {
          const product = products.find(
            p => p.id === line.productId
          );

          return (
            <div className="record" key={line.productId}>
              <div>
                <strong>
                  {product?.name ?? "Producto no disponible"}
                </strong>
                <small>Cantidad: {line.quantity}</small>
                {product && (
                  <small>
                    {money(product.price * line.quantity)}
                  </small>
                )}
              </div>

              <div>
                {product && (
                  <>
                    <button className="secondary"
                      onClick={() => change(
                        product, line.quantity - 1
                      )}>
                      -1
                    </button>

                    <button className="secondary"
                      disabled={
                        product.archived ||
                        line.quantity >= product.stock
                      }
                      onClick={() => change(
                        product, line.quantity + 1
                      )}>
                      +1
                    </button>
                  </>
                )}

                <button className="secondary"
                  onClick={() => setCart(
                    cart.filter(
                      c => c.productId !== line.productId
                    )
                  )}>
                  Quitar
                </button>
              </div>
            </div>
          );
        })}

        {quoteError && (
          <p className="notice" role="alert">{quoteError}</p>
        )}

        {quote && (
          <>
            <p>Unidades: {quote.units}</p>
            <h2>Total: {money(quote.total)}</h2>
          </>
        )}

        <p className="muted">
          Metodo de pago: credito simulado ilimitado.
        </p>

        <button className="primary"
          disabled={!quote}
          onClick={checkout}>
          Confirmar compra simulada
        </button>

        {cart.length > 0 && (
          <button className="secondary"
            onClick={() => setCart([])}>
            Vaciar carrito
          </button>
        )}

        {message && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
      </section>
    </>
  );
}