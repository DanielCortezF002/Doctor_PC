"use client";

import { useId, useState, type ReactNode } from "react";
import type { StoreProduct } from "@/lib/cart";
import "./storefront.css";

type Props = {
  products: StoreProduct[];
  quantities: ReadonlyMap<number, number>;
  onAdd: (productId: number) => void;
  onRemove: (productId: number) => void;
  disabled?: boolean;
  headingLevel?: "h1" | "h2";
  cartTitle?: string;
  children: ReactNode;
};

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP" });

function normalize(value: string) {
  return value.toLocaleLowerCase("es-CL").normalize("NFD").replace(/\p{M}/gu, "");
}

function illustration(product: StoreProduct) {
  const category = normalize(product.category);
  const name = normalize(product.name);
  if (category.includes("almacenamiento")) return "pc-shop-drive";
  if (category.includes("memoria")) return "pc-shop-memory";
  if (category.includes("pantalla")) return "pc-shop-screen";
  if (name.includes("mouse")) return "pc-shop-mouse";
  if (name.includes("teclado")) return "pc-shop-keyboard";
  if (category.includes("celular")) return "pc-shop-phone";
  return "pc-shop-box";
}

export default function Storefront({
  products, quantities, onAdd, onRemove, disabled, headingLevel: Heading = "h2",
  cartTitle = "Mi carrito", children
}: Props) {
  const id = useId();
  const catalogId = `${id}-catalogo`;
  const cartId = `${id}-carrito`;
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const categories = [...new Set(products.map(product => product.category))]
    .sort((a, b) => a.localeCompare(b, "es-CL"));
  const category = categories.includes(selectedCategory) ? selectedCategory : "";
  const term = normalize(search.trim());
  const visible = products.filter(product =>
    (!category || product.category === category) &&
    normalize(`${product.name} ${product.category}`).includes(term)
  );
  const count = [...quantities.values()].reduce((sum, quantity) => sum + quantity, 0);

  return (
    <div className="pc-shop-store">
      <header className="pc-shop-hero">
        <div className="pc-shop-hero-copy">
          <p className="pc-shop-kicker">Doctor PC · Demo comercial</p>
          <Heading>Tecnología para tu próximo proyecto</Heading>
          <p>Explora componentes, periféricos y accesorios. Prueba una compra con crédito simulado.</p>
          <div className="pc-shop-actions">
            <a className="pc-shop-primary" href={`#${catalogId}`}>Ver catálogo</a>
            <a className="pc-shop-secondary" href={`#${cartId}`}>Ver carrito ({count})</a>
          </div>
        </div>
        <div className="pc-shop-hero-art" aria-hidden="true">
          <span /><span /><span />
        </div>
      </header>

      <div className="pc-shop-layout">
        <section id={catalogId} className="pc-shop-catalog" aria-labelledby={`${catalogId}-titulo`} tabIndex={-1}>
          <h2 id={`${catalogId}-titulo`}>Catálogo</h2>
          <p className="pc-shop-muted">Catálogo, precios y stock pendientes de confirmación comercial.</p>
          {products.length > 0 && (
            <div className="pc-shop-filters">
              <label>
                Buscar productos
                <input type="search" value={search} placeholder="Ej. SSD o periféricos"
                  onChange={event => setSearch(event.target.value)} />
              </label>
              <label>
                Categoría
                <select value={category} onChange={event => setSelectedCategory(event.target.value)}>
                  <option value="">Todas las categorías</option>
                  {categories.map(item => <option key={item}>{item}</option>)}
                </select>
              </label>
            </div>
          )}
          {products.length > 0 && (
            <p className="pc-shop-result-count" role="status">
              {visible.length === 1 ? "1 producto" : `${visible.length} productos`}
            </p>
          )}
          {visible.length > 0 ? (
            <div className="pc-shop-grid">
              {visible.map(product => {
                const quantity = quantities.get(product.id) ?? 0;
                return (
                  <article className="pc-shop-card" key={product.id}>
                    <div className="pc-shop-visual">
                      <span className={illustration(product)} aria-hidden="true" />
                      <small>Ilustración referencial</small>
                    </div>
                    <div className="pc-shop-card-body">
                      <p className="pc-shop-kicker">{product.category}</p>
                      <h3>{product.name}</h3>
                      <p className="pc-shop-price">{money.format(product.price)} <small>referencial</small></p>
                      <p className="pc-shop-stock">
                        {product.stock === 0 ? "Sin stock en demo" : `Stock demo: ${product.stock}`}
                      </p>
                      <div className="pc-shop-card-actions">
                        {quantity > 0 && (
                          <button className="pc-shop-secondary" type="button" disabled={disabled}
                            aria-label={`Quitar una unidad de ${product.name}`}
                            onClick={() => onRemove(product.id)}>−</button>
                        )}
                        <button className="pc-shop-primary" type="button"
                          disabled={disabled || quantity >= product.stock}
                          aria-label={product.stock > 0 && quantity < product.stock
                            ? `Agregar al carrito: ${product.name}` : undefined}
                          onClick={() => onAdd(product.id)}>
                          {product.stock === 0 ? "Sin stock" : quantity >= product.stock ? "Límite alcanzado" : "Agregar al carrito"}
                        </button>
                      </div>
                      <small className="pc-shop-quantity" aria-live="polite">
                        {quantity > 0 && `En carrito: ${quantity}`}
                      </small>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="pc-shop-empty">
              {products.length === 0 ? (
                <>
                  <h3>El catálogo está vacío</h3>
                  <p>Los productos aparecerán aquí cuando estén cargados.</p>
                </>
              ) : (
                <>
                  <h3>No encontramos productos</h3>
                  <p>Prueba con otro término o vuelve a ver todas las categorías.</p>
                  <button className="pc-shop-secondary" type="button"
                    onClick={() => { setSearch(""); setSelectedCategory(""); }}>
                    Limpiar filtros
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        <section id={cartId} className="pc-shop-cart" aria-labelledby={`${cartId}-titulo`} tabIndex={-1}>
          <h2 id={`${cartId}-titulo`}>{cartTitle}</h2>
          {count === 0 && (
            <div className="pc-shop-empty">
              <p>Tu carrito está vacío. Agrega un producto del catálogo para simular una compra.</p>
              {products.length > 0 && (
                <a className="pc-shop-secondary" href={`#${catalogId}`}>Volver al catálogo</a>
              )}
            </div>
          )}
          {children}
        </section>
      </div>
    </div>
  );
}
