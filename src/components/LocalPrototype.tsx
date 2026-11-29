"use client";

import { useEffect, useState } from "react";
import StorePanel from "@/components/StorePanel";
import { quoteCart, type CartLine } from "@/lib/cart";
import Image from "next/image";
import ServicePanel from "@/components/ServicePanel";
import type { ServiceOrder } from "@/lib/service";
import { advanceOrder } from "@/lib/service";
import CustomerPortal from "@/components/CustomerPortal";
import { getDemoCustomer, requireCustomerOrder } from "@/lib/customer";
import { registerSale } from "@/lib/commercial";
import {
  createProduct,
  updateProduct,
  moveStock,
  archiveProduct,
  getLowStock,
  getInventoryValue
} from "@/lib/inventory";

type Product = {
  id: number;
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  archived?: boolean;
};

type Sale = {
  id: number;
  product: string;
  total: number;
  profit: number;
  customerId?: string;
  purchaseId?: string;
  quantity?: number;
  discount?: number;
  date: string;
};

type Order = ServiceOrder;

type Database = {
  products: Product[];
  sales: Sale[];
  orders: Order[];
};

const initialData: Database = {
  products: [
    { id: 1, name: "SSD NVMe 1 TB", category: "Almacenamiento", price: 64990, cost: 45000, stock: 8 },
    { id: 2, name: "RAM DDR5 16 GB", category: "Memorias", price: 59990, cost: 42000, stock: 5 },
    { id: 3, name: "Mouse Gamer RGB", category: "Perifericos", price: 24990, cost: 12000, stock: 12 },
    { id: 4, name: "Cargador Universal", category: "Accesorios", price: 19990, cost: 10000, stock: 2 },
    { id: 5, name: "Cable USB 3.0", category: "Accesorios", price: 8990, cost: 3500, stock: 15 }
  ],
  sales: [],
  orders: [
    { id: 1, client: "Cliente Demo", device: "Notebook HP", issue: "Problemas de temperatura", status: "Diagnostico" },
    { id: 2, client: "Cliente Demo 2", device: "PlayStation 5", issue: "No enciende", status: "Recibido" }
  ]
};

const modules = [
  ["01", "Dashboard"],
  ["02", "Inventario"],
  ["03", "Ventas"],
  ["04", "Servicio tecnico"],
  ["05", "Tienda"]
];

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

export default function Home() {
  const [data, setData] = useState<Database>(() => {
    try {
      const saved = localStorage.getItem("doctor-pc-demo-v1");
      return saved ? JSON.parse(saved) : initialData;
    } catch {
      console.warn("No se pudieron recuperar los datos");
      return initialData;
    }
  });
  const [section, setSection] = useState("Dashboard");
  const [ready, setReady] = useState(true);
  const [logo, setLogo] = useState(true);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [view, setView] = useState("admin");
  const [editing, setEditing] = useState<number | null>(null);


  useEffect(() => {
    if (ready) {
      localStorage.setItem("doctor-pc-demo-v1", JSON.stringify(data));
    }
  }, [data, ready]);

  const revenue = data.sales.reduce((a, b) => a + b.total, 0);
  const profit = data.sales.reduce((a, b) => a + b.profit, 0);
  const units = data.products.reduce((a, b) => a + b.stock, 0);
  const active = data.orders.filter(o => o.status !== "Entregado").length;

  function applyChange(action: () => Database, success: string) {
    if (!ready) return false;

    try {
      const next = action();
      setData(next);
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error
        ? error.message : "Operacion no realizada");
      return false;
    }
  }

  function sell(id: number, quantity = 1, discount = 0) {
    return applyChange(() => {
      const product = data.products.find(
        p => p.id === id && !p.archived
      );

      if (!product) {
        throw new Error("Producto no disponible");
      }

      const result = registerSale(
        data.products, id, quantity, discount
      );

      return {
        ...data,
        products: result.products,
        sales: [...data.sales, {
          id: Math.max(Date.now(), ...data.sales.map(s => s.id + 1)),
          product: product.name,
          quantity,
          discount,
          total: result.sale.total,
          profit: result.sale.grossProfit,
          date: new Date().toLocaleString("es-CL")
        }]
      };
    }, "Venta simulada registrada correctamente.");
  }

  function changeStock(id: number, amount: number) {
    applyChange(() => ({
      ...data,
      products: moveStock(data.products, id, amount)
    }), "Stock actualizado correctamente.");
  }

  function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);

    const name = String(fields.get("name") ?? "").trim();
    const category = String(fields.get("category") ?? "").trim();
    const price = Number(fields.get("price"));
    const cost = Number(fields.get("cost"));

    const saved = applyChange(() => {
      if (!category) {
        throw new Error("Categoria obligatoria");
      }

      if (editing !== null) {
        const products = updateProduct(
          data.products, editing, { name, price, cost }
        ).map(p => p.id === editing ? { ...p, category } : p);

        return { ...data, products };
      }

      const product: Product = {
        id: Math.max(0, ...data.products.map(p => p.id)) + 1,
        name,
        category,
        price,
        cost,
        stock: Number(fields.get("stock"))
      };

      return {
        ...data,
        products: createProduct(data.products, product)
      };
    }, editing === null ? "Producto creado." : "Producto actualizado.");

    if (saved) {
      form.reset();
      setEditing(null);
    }
  }

  function removeProduct(id: number) {
    const saved = applyChange(() => ({
      ...data,
      products: archiveProduct(data.products, id)
    }), "Producto archivado correctamente.");

    if (saved) setEditing(null);
  }

  function checkoutCart(cart: CartLine[], customerId?: string) {
    return applyChange(() => {
      if (customerId) getDemoCustomer(customerId);

      const quote = quoteCart(data.products, cart);

      let products = data.products;
      const sales = [...data.sales];

      let id = Math.max(
        Date.now(), ...sales.map(s => s.id + 1)
      );

      const date = new Date().toLocaleString("es-CL");

      const purchaseId = `DP-${id}`;

      for (const line of quote.lines) {
        const result = registerSale(
          products, line.productId, line.quantity
        );

        products = result.products;

        sales.push({
          id: id++,
          customerId,
          purchaseId,
          product: line.name,
          quantity: line.quantity,
          discount: 0,
          total: result.sale.total,
          profit: result.sale.grossProfit,
          date
        });
      }

      return {
        ...data,
        products,
        sales
      };
    }, "Compra simulada registrada correctamente.");
  }

  function addManualSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);

    const saved = sell(
      Number(fields.get("productId")),
      Number(fields.get("quantity")),
      Number(fields.get("discount"))
    );

    if (saved) form.reset();
  }
  const activeProducts = data.products.filter(p => !p.archived);
  const selectedProduct = activeProducts.find(p => p.id === editing);
  const lowStock = getLowStock(data.products);
  const inventoryValue = getInventoryValue(data.products);

  const visibleProducts = activeProducts.filter(p =>
    `${p.name} ${p.category}`.toLowerCase().includes(search.toLowerCase())
  );

  if (!ready) {
    return <main>Cargando datos de Doctor PC...</main>;
  }

  if (view === "customer") {
    return (
      <CustomerPortal
        products={activeProducts.map(p => ({
          id: p.id,
          name: p.name,
          category: p.category,
          price: p.price,
          stock: p.stock
        }))}
        sales={data.sales}
        orders={data.orders}
        onCheckout={checkoutCart}
        onExit={() => {
          setView("admin");
          setMessage("");
        }}
        onApprove={(orderId, customerId) =>
          applyChange(() => {
            requireCustomerOrder(
              data.orders, customerId, orderId
            );

            return {
              ...data,
              orders: advanceOrder(
                data.orders,
                orderId,
                "Presupuesto aprobado"
              )
            };
          }, "Presupuesto aprobado de forma simulada.")
        }
      />
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          {logo && (
            <Image
              src="/images/doctor-pc-logo.png"
              alt="Doctor PC"
              width={52}
              height={52}
              unoptimized
              onError={() => setLogo(false)}
            />
          )}
          <div>
            <strong>Doctor PC</strong>
            <small>Quillota, Chile</small>
          </div>
        </div>

        <p className="nav-label">ADMINISTRACION</p>

        <nav>
          {modules.map(([number, name]) => (
            <button
              key={name}
              className={section === name ? "nav active" : "nav"}
              onClick={() => {
                setSection(name);
                setMessage("");
                setSearch("");
                setEditing(null);
              }}
            >
              <span>{number}</span>{name}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="online"></span>
          Entorno de demostracion
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div>
            <p className="eyebrow">DOCTOR PC / GESTION COMERCIAL</p>
            <h1>{section}</h1>
          </div>
          <button className="secondary"
            onClick={() => setView("customer")}>
            Abrir portal cliente
          </button>
        </header>

        {message && <div className="notice" role="status">{message}</div>}

        {section === "Dashboard" && (
          <>
            <p className="muted intro">Resumen operativo de tu negocio.</p>

            <div className="metrics">
              {[
                ["Ingresos registrados", money(revenue), "Ventas simuladas"],
                ["Ganancia bruta", money(profit), "Antes de gastos operativos"],
                ["Stock disponible", String(units), "Unidades en inventario"],
                ["Capital en inventario", money(inventoryValue), "Valor al costo"],
                ["Servicio tecnico", String(active), "Ordenes activas"]
              ].map(([label, value, detail]) => (
                <article className="metric" key={label}>
                  <p>{label}</p>
                  <h2>{value}</h2>
                  <small>{detail}</small>
                </article>
              ))}
            </div>

            <div className="dashboard-grid">
              <section className="panel">
                <h2>Inventario por producto</h2>
                {activeProducts.map(p => (
                  <div className="chart-row" key={p.id}>
                    <span>{p.name}</span>
                    <div className="track">
                      <div style={{ width: `${Math.min(100, p.stock * 5)}%` }} />
                    </div>
                    <strong>{p.stock}</strong>
                  </div>
                ))}
              </section>

              <section className="panel">
                <h2>Alertas de stock</h2>
                {lowStock.map(p => (
                  <div className="alert" key={p.id}>
                    <span>{p.name}</span>
                    <strong>{p.stock} unidades</strong>
                  </div>
                ))}
                {lowStock.length === 0 && (
                  <p className="muted">Sin alertas de inventario.</p>
                )}
              </section>
            </div>

            <section className="panel">
              <h2>Actividad del servicio tecnico</h2>
              {data.orders.map(o => (
                <div className="record" key={o.id}>
                  <div><strong>{o.device}</strong><small>{o.client}</small></div>
                  <span className="status">{o.status}</span>
                </div>
              ))}
            </section>
          </>
        )}

        {section === "Inventario" && (
          <>
            <section className="panel">
              <h2>{editing === null ? "Nuevo producto" : "Editar producto"}</h2>

              <form key={editing ?? "new"} onSubmit={saveProduct}>
                <label>Nombre del producto</label>
                <input name="name" required
                  defaultValue={selectedProduct?.name ?? ""} />

                <label>Categoria</label>
                <input name="category" required
                  defaultValue={selectedProduct?.category ?? ""} />

                <label>Precio de venta (CLP)</label>
                <input name="price" type="number" min="0"
                  step="1" required
                  defaultValue={selectedProduct?.price ?? ""} />

                <label>Costo unitario (CLP)</label>
                <input name="cost" type="number" min="0"
                  step="1" required
                  defaultValue={selectedProduct?.cost ?? ""} />

                {editing === null && (
                  <>
                    <label>Stock inicial</label>
                    <input name="stock" type="number" min="0"
                      step="1" defaultValue="0" required />
                  </>
                )}

                <button className="primary" type="submit">
                  {editing === null ? "Crear producto" : "Guardar cambios"}
                </button>

                {editing !== null && (
                  <button className="secondary" type="button"
                    onClick={() => setEditing(null)}>
                    Cancelar edicion
                  </button>
                )}
              </form>
            </section>

            <section className="panel">
              <h2>Control de existencias</h2>
              <p>Capital en inventario: {money(inventoryValue)}</p>

              <input placeholder="Buscar producto..."
                value={search} onChange={e => setSearch(e.target.value)} />

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Categoria</th>
                      <th>Precio</th>
                      <th>Costo</th>
                      <th>Stock</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleProducts.map(p => (
                      <tr key={p.id}>
                        <td>{p.name}</td>
                        <td>{p.category}</td>
                        <td>{money(p.price)}</td>
                        <td>{money(p.cost)}</td>
                        <td>{p.stock}</td>
                        <td>
                          <button className="secondary"
                            disabled={p.stock === 0}
                            onClick={() => changeStock(p.id, -1)}>
                            -1
                          </button>
                          <button className="secondary"
                            onClick={() => changeStock(p.id, 1)}>
                            +1
                          </button>
                          <button className="secondary"
                            onClick={() => setEditing(p.id)}>
                            Editar
                          </button>
                          <button className="secondary"
                            disabled={p.stock !== 0}
                            onClick={() => removeProduct(p.id)}>
                            Archivar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="muted">
                Productos archivados: {data.products.filter(p => p.archived).length}
              </p>
            </section>
          </>
        )}
        {section === "Ventas" && (
          <section className="panel">
            <h2>Registrar venta manual</h2>
            <form onSubmit={addManualSale}>
              <select name="productId" required>
                <option value="">Seleccionar producto</option>
                {activeProducts.filter(p => p.stock > 0).map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} - {money(p.price)}
                  </option>
                ))}
              </select>

              <label>Cantidad</label>
              <input name="quantity" type="number"
                min="1" step="1" defaultValue="1" required />

              <label>Descuento total (CLP)</label>
              <input name="discount" type="number"
                min="0" step="1" defaultValue="0" required />

              <button className="primary" type="submit">
                Registrar venta simulada
              </button>
            </form>

            <h2>Historial de ventas</h2>
            {data.sales.length === 0 && <p className="muted">No hay ventas registradas. Simula una compra desde Tienda.</p>}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Producto</th><th>Fecha</th><th>Ingreso</th><th>Ganancia bruta</th></tr>
                </thead>
                <tbody>
                  {data.sales.map(s => (
                    <tr key={s.id}>
                      <td>{s.product} x{s.quantity ?? 1}</td><td>{s.date}</td>
                      <td>{money(s.total)}</td><td>{money(s.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {section === "Servicio tecnico" && (
          <ServicePanel
            orders={data.orders}
            onAction={(action, message) =>
              applyChange(() => ({
                ...data,
                orders: action(data.orders)
              }), message)
            }
          />
        )}

        {section === "Tienda" && (
          <StorePanel
            products={activeProducts}
            onCheckout={checkoutCart}
          />
        )}

        <footer>Doctor PC | Datos ficticios | Quillota, Chile</footer>
      </main>
    </div>
  );
}