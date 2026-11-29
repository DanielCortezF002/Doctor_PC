"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AuthSession } from "@/lib/supabaseAuth";
import RemoteServicePanel from "@/components/RemoteServicePanel";
import type {
  Product, ProductCost, ProfitReport, CartItem, CheckoutRequest, PurchaseItem
} from "@/lib/types/commerce";
import {
  getProducts, createProduct, updateProduct, archiveProduct,
  manageInventory, createPurchase, getProfitReport
} from "@/lib/supabaseCommerce";
import { getSupabaseConfig, validateConfig } from "@/lib/supabase";

type PurchaseRow = {
  id: string;
  customer_id: string | null;
  total: number;
  created_at: string;
  dp_purchase_items: PurchaseItem[];
};

type Result<T> =
  | { success: true; data: T }
  | { success: false; code: string };

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

function unwrap<T>(result: Result<T>): T {
  if (!result.success) throw new Error(result.code);
  return result.data;
}

async function readRows<T>(path: string, token: string): Promise<T[]> {
  const config = getSupabaseConfig();
  validateConfig(config);

  const response = await fetch(
    `${config.url.replace(/\/$/, "")}/rest/v1/${path}`,
    {
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token}`
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) throw new Error("CONSULTA_HTTP_" + response.status);

  const rows = await response.json();

  if (!Array.isArray(rows)) throw new Error("RESPUESTA_INVALIDA");

  return rows as T[];
}

export default function RemoteWorkspace({
  session, busy, logout
}: {
  session: AuthSession;
  busy: boolean;
  logout: () => void;
}) {
  const admin = session.user.role === "doctor_pc_admin";

  const [tab, setTab] = useState(admin ? "Dashboard" : "Tienda");
  const [products, setProducts] = useState<Product[]>([]);
  const [costs, setCosts] = useState<ProductCost[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [report, setReport] = useState<ProfitReport | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [pending, setPending] = useState<CheckoutRequest | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState(0);

  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const operation = useRef(false);
  const token = session.accessToken;
  const blocked = working || busy || loading || !!loadError;

  function reload() {
    setLoading(true);
    setVersion(value => value + 1);
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [items, history, privateCosts, profit] = await Promise.all([
          getProducts(token, admin).then(unwrap),
          readRows<PurchaseRow>(
            "dp_purchases?select=id,customer_id,total,created_at,dp_purchase_items(product_id,product_name,quantity,unit_price,discount,total)&order=created_at.desc",
            token
          ),
          admin
            ? readRows<ProductCost>(
                "dp_product_costs?select=product_id,cost", token
              )
            : Promise.resolve([]),
          admin
            ? getProfitReport(token).then(unwrap)
            : Promise.resolve(null)
        ]);

        if (!active) return;

        setProducts(items);
        setPurchases(history);
        setCosts(privateCosts);
        setReport(profit);
        setLoadError("");
      } catch {
        if (!active) return;
        setLoadError("No se pudieron actualizar los datos de Supabase.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => { active = false; };
  }, [token, admin, version]);

  async function mutate(
    action: () => Promise<Result<unknown>>,
    message: string
  ) {
    if (operation.current || blocked || !admin) return false;

    operation.current = true;
    setWorking(true);
    setError("");
    setNotice("");

    try {
      unwrap(await action());
      setNotice(message);
      reload();
      return true;
    } catch (err) {
      setError(
        "Operacion no confirmada: " +
        (err instanceof Error ? err.message : "ERROR")
      );
      reload();
      return false;
    } finally {
      operation.current = false;
      setWorking(false);
    }
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    const values = {
      name: String(form.get("name") ?? "").trim(),
      category: String(form.get("category") ?? "").trim(),
      price: Number(form.get("price")),
      cost: Number(form.get("cost"))
    };

    const stock = Number(form.get("stock") ?? 0);

    if (
      !values.name || !values.category ||
      [values.price, values.cost, stock].some(
        value => !Number.isSafeInteger(value) || value < 0
      )
    ) {
      setError("Datos del producto invalidos.");
      return;
    }

    const saved = await mutate(
      () => editing
        ? updateProduct({ product_id: editing.id, ...values }, token)
        : createProduct({ ...values, stock }, token),
      editing ? "Producto actualizado." : "Producto creado."
    );

    if (saved) setEditing(null);
  }

  function changeQuantity(product: Product, delta: number) {
    if (pending || blocked || product.archived) return;

    setCart(previous => {
      const old = previous.find(item => item.product_id === product.id);
      const quantity = (old?.quantity ?? 0) + delta;

      if (quantity > product.stock || quantity < 0) return previous;

      return [
        ...previous.filter(item => item.product_id !== product.id),
        ...(quantity > 0
          ? [{ product_id: product.id, quantity, discount: old?.discount ?? 0 }]
          : [])
      ];
    });
  }

  async function checkout() {
    if (operation.current || blocked || (!pending && !cart.length)) return;

    if (!pending) {
      for (const item of cart) {
        const product = products.find(p => p.id === item.product_id);
        if (
          !product || product.archived || item.quantity > product.stock ||
          (item.discount ?? 0) > product.price * item.quantity
        ) {
          setError("Revisa stock y descuentos antes de comprar.");
          return;
        }
      }
    }

    operation.current = true;
    setWorking(true);
    setError("");
    setNotice("");

    const request: CheckoutRequest = pending ?? {
      items: cart.map(item => ({
        product_id: item.product_id,
        quantity: item.quantity,
        ...(admin ? { discount: item.discount ?? 0 } : {})
      })),
      customer_id: admin ? null : session.user.id,
      idempotency_key: crypto.randomUUID()
    };

    setPending(request);

    try {
      const result = await createPurchase(request, token);

      if (!result.success) {
        const definitive = [
          "PRODUCT_NOT_FOUND", "PRODUCT_ARCHIVED",
          "STOCK_INSUFFICIENT", "QUANTITY_INVALID",
          "DISCOUNT_INVALID", "VALIDATION_ERROR",
          "AMOUNT_OVERFLOW", "PRODUCT_DUPLICATE"
        ].includes(result.code);

        if (definitive) {
          setPending(null);
          setError("Compra rechazada: " + result.code);
        } else {
          setError("Compra no confirmada. Reintenta la misma operacion.");
        }

        return;
      }

      setPending(null);
      setCart([]);
      setNotice("Compra registrada: " + result.data.purchase_id);
    } catch {
      setError("Respuesta incierta. Reintenta sin modificar el carrito.");
    } finally {
      operation.current = false;
      setWorking(false);
      reload();
    }
  }

  const activeProducts = products.filter(product => !product.archived);

  const visible = products.filter(product =>
    (tab === "Inventario" || !product.archived) &&
    `${product.name} ${product.category}`
      .toLowerCase().includes(search.toLowerCase())
  );

  const total = cart.reduce((sum, item) => {
    const product = products.find(p => p.id === item.product_id);
    return sum + (product?.price ?? 0) * item.quantity - (item.discount ?? 0);
  }, 0);

  const inventoryValue = activeProducts.reduce((sum, product) => {
    return sum + product.stock *
      (costs.find(cost => cost.product_id === product.id)?.cost ?? 0);
  }, 0);

  const tabs = admin
    ? ["Dashboard", "Inventario", "Ventas", "Servicio tecnico"]
    : ["Tienda", "Mis compras", "Mis reparaciones"];

  return (
    <div className="dp-workspace">
      <aside className="dp-sidebar">
        <strong className="dp-brand">DOCTOR <span>PC</span></strong>
        <p className="dp-eyebrow">
          {admin ? "ADMINISTRACION" : "PORTAL CLIENTE"}
        </p>

        <nav className="dp-navigation">
          {tabs.map(item => (
            <button
              key={item}
              disabled={working || busy} className={tab === item ? "dp-current" : "dp-nav"}
              onClick={() => {
                setTab(item);
                setSearch("");
              }}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="dp-account">
          <small>Cuenta autenticada</small>
          <p>{session.user.email}</p>
          <button
            className="secondary"
            disabled={working || busy || !!pending}
            onClick={logout}
          >
            Cerrar sesion
          </button>
        </div>
      </aside>

      <main className="dp-content">
        <header className="dp-toolbar">
          <div>
            <p className="dp-eyebrow">DOCTOR PC / DEMOSTRACION</p>
            <h1>{tab}</h1>
          </div>
          <button
            className="secondary"
            disabled={working || loading}
            onClick={reload}
          >
            Actualizar datos
          </button>
        </header>

        {loading && <p role="status">Consultando Supabase...</p>}
        {loadError && <p className="dp-error" role="alert">{loadError}</p>}
        {error && <p className="dp-error" role="alert">{error}</p>}
        {notice && <p className="dp-stock" role="status">{notice}</p>}

        {pending && (
          <p role="alert" className="dp-error">
            Hay una compra pendiente de confirmacion.
            Vuelve a {admin ? "Ventas" : "Tienda"} para reintentar.
          </p>
        )}

        {!loading && !loadError && (
          <>
            {admin && tab === "Dashboard" && report && (
              <>
                <div className="dp-products">
                  {[
                    ["Ingresos", money(report.total_revenue)],
                    ["Costos de ventas", money(report.total_cost)],
                    ["Ganancia bruta", money(report.total_gross_profit)],
                    ["Margen", report.overall_margin_pct === null
                      ? "Sin ventas"
                      : `${Number(report.overall_margin_pct).toFixed(1)}%`],
                    ["Capital en inventario", money(inventoryValue)],
                    ["Productos activos", String(activeProducts.length)]
                  ].map(([label, value]) => (
                    <article key={label} className="dp-product">
                      <p className="dp-eyebrow">{label}</p>
                      <strong className="dp-price">{value}</strong>
                    </article>
                  ))}
                </div>

                <h2>Alertas de stock</h2>
                {activeProducts.filter(p => p.stock <= 2).map(p => (
                  <p key={p.id}>{p.name}: {p.stock} unidades</p>
                ))}
              </>
            )}

            {admin && tab === "Inventario" && (
              <>
                <form
                  className="dp-product dp-form"
                  key={editing?.id ?? `new-${version}`}
                  onSubmit={saveProduct}
                >
                  <h2>{editing ? "Editar producto" : "Nuevo producto"}</h2>

                  <label>Nombre
                    <input name="name" required defaultValue={editing?.name} />
                  </label>

                  <label>Categoria
                    <input name="category" required defaultValue={editing?.category} />
                  </label>

                  <label>Precio de venta
                    <input name="price" type="number" min="0" step="1" required
                      defaultValue={editing?.price} />
                  </label>

                  <label>Costo de adquisicion
                    <input name="cost" type="number" min="0" step="1" required
                      defaultValue={editing
                        ? costs.find(c => c.product_id === editing.id)?.cost
                        : undefined} />
                  </label>

                  {!editing && (
                    <label>Stock inicial
                      <input name="stock" type="number" min="0" step="1" required
                        defaultValue={0} />
                    </label>
                  )}

                  <button className="primary" disabled={blocked || !!pending}>
                    Guardar producto
                  </button>

                  {editing && (
                    <button type="button" className="secondary"
                      onClick={() => setEditing(null)}>
                      Cancelar edicion
                    </button>
                  )}
                </form>

                <input
                  aria-label="Buscar inventario"
                  placeholder="Buscar en inventario"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />

                <div className="dp-products">
                  {visible.map(p => (
                    <article key={p.id} className="dp-product">
                      <p className="dp-eyebrow">{p.category}</p>
                      <h2>{p.name}</h2>
                      <strong>{money(p.price)}</strong>
                      <p>Costo: {money(
                        costs.find(c => c.product_id === p.id)?.cost ?? 0
                      )}</p>
                      <p>{p.archived ? "Archivado" : `Stock: ${p.stock}`}</p>
                      {!p.archived && (
                        <div className="dp-actions">
                          <button className="secondary" disabled={blocked || !!pending}
                            onClick={() => setEditing(p)}>Editar</button>
                          <button className="secondary" disabled={blocked || !!pending}
                            onClick={() => void mutate(
                              () => manageInventory({
                                product_id: p.id, action: "entry", quantity: 1
                              }, token),
                              "Entrada registrada."
                            )}>+1</button>
                          <button className="secondary"
                            disabled={blocked || !!pending || p.stock === 0}
                            onClick={() => void mutate(
                              () => manageInventory({
                                product_id: p.id, action: "exit", quantity: 1
                              }, token),
                              "Salida registrada."
                            )}>-1</button>
                          <button className="secondary"
                            disabled={blocked || !!pending || p.stock !== 0}
                            onClick={() => {
                              if (window.confirm("Archivar este producto?")) {
                                void mutate(
                                  () => archiveProduct({ product_id: p.id }, token),
                                  "Producto archivado."
                                );
                              }
                            }}>Archivar</button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </>
            )}

            {(tab === "Ventas" || tab === "Tienda") && (
              <>
                <p>Credito simulado ilimitado. Sin cobros reales.</p>

                <input
                  aria-label="Buscar productos"
                  placeholder="Buscar productos"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />

                <div className="dp-products">
                  {visible.map(p => {
                    const quantity = cart.find(
                      item => item.product_id === p.id
                    )?.quantity ?? 0;

                    return (
                      <article key={p.id} className="dp-product">
                        <p className="dp-eyebrow">{p.category}</p>
                        <h2>{p.name}</h2>
                        <strong className="dp-price">{money(p.price)}</strong>
                        <p>Disponibles: {p.stock}</p>
                        <div className="dp-actions">
                          <button className="secondary"
                            disabled={blocked || !!pending || quantity === 0}
                            onClick={() => changeQuantity(p, -1)}>-</button>
                          <span>{quantity}</span>
                          <button className="primary"
                            disabled={blocked || !!pending || quantity >= p.stock}
                            onClick={() => changeQuantity(p, 1)}>Agregar +</button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <section className="dp-product">
                  <h2>{admin ? "Venta en local" : "Mi carrito"}</h2>
                  {cart.length === 0 && <p>Carrito vacio.</p>}

                  {cart.map(item => {
                    const product = products.find(p => p.id === item.product_id);

                    return (
                      <div className="dp-cart-line" key={item.product_id}>
                        <span>{product?.name ?? "Producto"} x {item.quantity}</span>
                        <strong>{money(
                          (product?.price ?? 0) * item.quantity
                        )}</strong>

                        {admin && (
                          <label>Descuento total de la linea
                            <input
                              type="number"
                              min="0"
                              step="1"
                              disabled={blocked || !!pending}
                              value={item.discount ?? 0}
                              onChange={event => {
                                const discount = Number(event.target.value);

                                if (Number.isSafeInteger(discount) && discount >= 0) {
                                  setCart(previous => previous.map(line =>
                                    line.product_id === item.product_id
                                      ? { ...line, discount } : line
                                  ));
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}

                  <h2>Total estimado: {money(total)}</h2>
                  <small>El servidor valida precio, stock y monto final.</small>

                  <button className="primary"
                    disabled={blocked || (!pending && cart.length === 0)}
                    onClick={() => void checkout()}>
                    {pending ? "Reintentar misma compra" : "Confirmar compra simulada"}
                  </button>
                </section>
              </>
            )}

            {(tab === "Mis compras" || tab === "Ventas") && (
              <section>
                <h2>Historial de compras</h2>
                {purchases.length === 0 && <p>No hay compras registradas.</p>}

                {purchases.map(purchase => (
                  <article className="dp-product" key={purchase.id}>
                    <p>{new Date(purchase.created_at).toLocaleString("es-CL")}</p>
                    <small>{purchase.id}</small>
                    {purchase.dp_purchase_items.map(item => (
                      <p key={item.product_id}>
                        {item.product_name} x {item.quantity}: {money(item.total)}
                      </p>
                    ))}
                    <strong>Total: {money(purchase.total)}</strong>
                  </article>
                ))}
              </section>
            )}

            {(tab === "Servicio tecnico" || tab === "Mis reparaciones") && (
              <RemoteServicePanel
                session={session}
                disabled={blocked || !!pending}
                onBusyChange={setWorking}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}