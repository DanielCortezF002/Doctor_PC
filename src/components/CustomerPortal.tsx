"use client";

import { useState } from "react";
import StorePanel from "@/components/StorePanel";

import {
  DEMO_CUSTOMERS,
  getCustomerOrders,
  getCustomerPurchases,
  type CustomerSale
} from "@/lib/customer";

import type { ServiceOrder } from "@/lib/service";
import type { StoreProduct, CartLine } from "@/lib/cart";
import { downloadDiagnosticPdf } from "@/lib/diagnosticPdf";

type Props = {
  products: StoreProduct[];
  sales: CustomerSale[];
  orders: ServiceOrder[];
  onExit: () => void;
  onCheckout: (cart: CartLine[], customerId: string) => boolean;
  onApprove: (orderId: number, customerId: string) => boolean;
};

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

export default function CustomerPortal({
  products,
  sales,
  orders,
  onExit,
  onCheckout,
  onApprove
}: Props) {

  const [customerId, setCustomerId] =
    useState<string>("demo-1");

  const [tab, setTab] = useState("Tienda");
  const [message, setMessage] = useState("");

  const customer = DEMO_CUSTOMERS.find(
    c => c.id === customerId
  );

  const myOrders = getCustomerOrders(orders, customerId);

  const purchases = getCustomerPurchases(
    sales, customerId
  );

  return (
    <main>
      <header className="topbar">
        <div>
          <p className="eyebrow">DOCTOR PC / PORTAL CLIENTE</p>
          <h1>Bienvenido, {customer?.name}</h1>
        </div>

        <button className="secondary" onClick={onExit}>
          Volver a administracion
        </button>
      </header>

      <section className="panel">
        <div className="notice">
          DEMOSTRACION: perfiles ficticios.
          No corresponde a una sesion autenticada.
        </div>

        <label>
          Perfil de demostracion
          <select value={customerId}
            onChange={e => {
              setCustomerId(e.target.value);
              setMessage("");
            }}>
            {DEMO_CUSTOMERS.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <div className="metrics">
          <article className="metric">
            <p>Credito disponible</p>
            <h2>Ilimitado</h2>
            <small>Credito ficticio</small>
          </article>

          <article className="metric">
            <p>Mis compras</p>
            <h2>{purchases.length}</h2>
          </article>

          <article className="metric">
            <p>Mis reparaciones</p>
            <h2>{myOrders.length}</h2>
          </article>
        </div>

        {["Tienda", "Mis compras", "Mis reparaciones"]
          .map(item => (
            <button key={item}
              className={tab === item ? "primary" : "secondary"}
              onClick={() => {
                setTab(item);
                setMessage("");
              }}>
              {item}
            </button>
          ))}
      </section>

      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}

      {tab === "Tienda" && (
        <StorePanel
          key={customerId}
          products={products}
          onCheckout={cart => onCheckout(cart, customerId)}
        />
      )}

      {tab === "Mis compras" && (
        <section className="panel">
          <h2>Historial de compras</h2>

          {!purchases.length && (
            <p className="muted">
              Todavia no tienes compras registradas.
            </p>
          )}

          {purchases.map(purchase => (
            <article className="panel" key={purchase.id}>
              <h3>{purchase.id}</h3>
              <p className="muted">{purchase.date}</p>

              {purchase.lines.map((line, i) => (
                <div className="record" key={i}>
                  <span>{line.product} x{line.quantity}</span>
                  <strong>{money(line.total)}</strong>
                </div>
              ))}

              <h2>Total: {money(purchase.total)}</h2>
              <span className="status">Compra simulada</span>
            </article>
          ))}
        </section>
      )}

      {tab === "Mis reparaciones" && (
        <section className="panel">
          <h2>Seguimiento de mis equipos</h2>

          {!myOrders.length && (
            <p className="muted">
              No tienes ordenes asociadas a este perfil.
            </p>
          )}

          {myOrders.map(order => (
            <article className="panel" key={order.id}>
              <div className="record">
                <div>
                  <h3>OT-{String(order.id).padStart(4, "0")}</h3>
                  <strong>{order.device}</strong>
                </div>

                <span className="status">{order.status}</span>
              </div>

              <p>Falla reportada: {order.issue}</p>

              {order.diagnosis && (
                <p>Diagnostico: {order.diagnosis}</p>
              )}

              {order.solution && (
                <p>Solucion: {order.solution}</p>
              )}

              {order.totalQuote !== undefined && (
                <h2>Presupuesto: {money(order.totalQuote)}</h2>
              )}

              {order.status === "Presupuesto emitido" && (
                <button className="primary"
                  onClick={() => {
                    const saved = onApprove(
                      order.id, customerId
                    );

                    setMessage(saved
                      ? "Presupuesto aprobado de forma simulada."
                      : "No se pudo aprobar el presupuesto.");
                  }}>
                  Aprobar presupuesto
                </button>
              )}

              {order.diagnosis && order.solution &&
                order.totalQuote !== undefined && (
                <button className="secondary"
                  onClick={() => downloadDiagnosticPdf(order)}>
                  Descargar mi diagnostico PDF
                </button>
              )}

              <details>
                <summary>Historial de reparacion</summary>

                {(order.history ?? []).map((entry, i) => (
                  <div className="record" key={i}>
                    <span>{entry.status}</span>
                    <small>
                      {new Date(entry.date).toLocaleString("es-CL")}
                    </small>
                  </div>
                ))}
              </details>
            </article>
          ))}
        </section>
      )}

      <footer>Doctor PC | Portal de demostracion</footer>
    </main>
  );
}