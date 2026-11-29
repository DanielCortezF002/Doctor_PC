"use client";

import { useState } from "react";
import { DEMO_CUSTOMERS, linkDemoOrder } from "@/lib/customer";
import { downloadDiagnosticPdf } from "@/lib/diagnosticPdf";

import {
  SERVICE_STATES,
  receiveOrder,
  advanceOrder,
  issueQuote,
  getNextStatus,
  getServiceMetrics,
  type ServiceOrder
} from "@/lib/service";

type Props = {
  orders: ServiceOrder[];
  onAction: (
    action: (orders: ServiceOrder[]) => ServiceOrder[],
    message: string
  ) => boolean;
};

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

function formatDate(value?: string) {
  if (!value) return "Sin registro previo";
  return new Date(value).toLocaleString("es-CL");
}

export default function ServicePanel({
  orders,
  onAction
}: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");

  const metrics = getServiceMetrics(orders);

  const visible = orders.filter(o =>
    `${o.id} ${o.client} ${o.device} ${o.serial ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()) &&
    (!filter || o.status === filter)
  );

  function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const fields = new FormData(form);

    const value = (key: string) =>
      String(fields.get(key) ?? "").trim();

    const saved = onAction(current =>
      receiveOrder(current, {
        client: value("client"),
        phone: value("phone"),
        device: value("device"),
        serial: value("serial"),
        accessories: value("accessories"),
        issue: value("issue")
      }),
      "Equipo recibido correctamente."
    );

    if (saved) form.reset();
  }

  function quote(
    event: React.FormEvent<HTMLFormElement>,
    id: number
  ) {
    event.preventDefault();

    const fields = new FormData(event.currentTarget);

    onAction(current =>
      issueQuote(
        current,
        id,
        String(fields.get("diagnosis") ?? ""),
        String(fields.get("solution") ?? ""),
        Number(fields.get("parts")),
        Number(fields.get("labor"))
      ),
      "Presupuesto emitido correctamente."
    );
  }

  return (
    <>
      <div className="metrics">
        {[
          ["Ordenes totales", String(metrics.total)],
          ["Equipos activos", String(metrics.active)],
          ["Pendientes de aprobacion", String(metrics.pendingApproval)],
          ["Equipos entregados", String(metrics.delivered)],
          ["Presupuestos aprobados", money(metrics.approvedQuotes)]
        ].map(([label, value]) => (
          <article className="metric" key={label}>
            <p>{label}</p>
            <h2>{value}</h2>
            <small>Servicio tecnico</small>
          </article>
        ))}
      </div>

      <section className="panel">
        <h2>Recepcion de equipos</h2>
        <p className="muted">
          Registrar una nueva orden de servicio.
          Utilizar exclusivamente datos ficticios.
        </p>

        <form onSubmit={register}>
          <label>
            Nombre del cliente
            <input name="client" required />
          </label>

          <label>
            Telefono de contacto
            <input name="phone" type="tel" />
          </label>

          <label>
            Equipo, marca y modelo
            <input name="device" required />
          </label>

          <label>
            Numero de serie
            <input name="serial" />
          </label>

          <label>
            Accesorios recibidos
            <input name="accessories"
              placeholder="Cargador, cables, funda..." />
          </label>

          <label>
            Falla reportada por el cliente
            <textarea name="issue" required />
          </label>

          <button className="primary" type="submit">
            Registrar orden de servicio
          </button>
        </form>
      </section>

      <section className="panel">
        <h2>Seguimiento de reparaciones</h2>

        <input
          aria-label="Buscar orden"
          placeholder="Buscar por cliente, equipo, OT o serie..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <select
          aria-label="Filtrar estado"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {SERVICE_STATES.map(status => (
            <option key={status}>{status}</option>
          ))}
        </select>

        {visible.length === 0 && (
          <p className="muted">No hay ordenes coincidentes.</p>
        )}
      </section>

      {visible.map(order => {
        const next = getNextStatus(order);

        const index = SERVICE_STATES.findIndex(
          s => s === order.status
        );

        const progress = index < 0
          ? 0
          : ((index + 1) / SERVICE_STATES.length) * 100;

        return (
          <article className="panel" key={order.id}>
            <div className="record">
              <div>
                <strong>
                  OT-{String(order.id).padStart(4, "0")}
                </strong>
                <h2>{order.device}</h2>
                <small>{order.client}</small>
              </div>
              <span className="status">{order.status}</span>
            </div>

            <div className="track">
              <div style={{ width: `${progress}%` }} />
            </div>

            <p>Falla: {order.issue}</p>
            <p>Serie: {order.serial || "No registrada"}</p>
            <p>Contacto: {order.phone || "No registrado"}</p>
            <p>Accesorios: {order.accessories || "No registrados"}</p>

            <p className="muted">
              Recepcion: {formatDate(order.createdAt)}
            </p>

            {order.status === "Diagnostico" && (
              <form onSubmit={e => quote(e, order.id)}>
                <h2>Diagnostico y presupuesto</h2>

                <label>
                  Diagnostico tecnico
                  <textarea name="diagnosis" required />
                </label>

                <label>
                  Solucion propuesta
                  <textarea name="solution" required />
                </label>

                <label>
                  Repuestos e insumos cobrados (CLP)
                  <input name="parts" type="number"
                    min="0" step="1"
                    defaultValue="0" required />
                </label>

                <label>
                  Mano de obra (CLP)
                  <input name="labor" type="number"
                    min="0" step="1"
                    defaultValue="0" required />
                </label>

                <button className="primary" type="submit">
                  Emitir presupuesto
                </button>
              </form>
            )}

            {order.diagnosis && (
              <div>
                <h3>Diagnostico tecnico</h3>
                <p>{order.diagnosis}</p>

                <h3>Solucion propuesta</h3>
                <p>{order.solution}</p>

                <p>
                  Repuestos: {money(order.partsCost ?? 0)}
                </p>
                <p>
                  Mano de obra: {money(order.laborPrice ?? 0)}
                </p>

                <h2>
                  Total: {money(order.totalQuote ?? 0)}
                </h2>

                <small className="muted">
                  Presupuesto, no comprobante de pago.
                </small>
              </div>
            )}

            {next && next !== "Presupuesto emitido" && (
              <button className="primary"
                onClick={() => onAction(current =>
                  advanceOrder(current, order.id, next),
                  "Estado de la orden actualizado."
                )}
              >
                {next === "Presupuesto aprobado"
                  ? "Simular aprobacion del cliente"
                  : `Avanzar a: ${next}`}
              </button>
            )}

            {order.diagnosis && order.solution &&
              order.totalQuote !== undefined && (
              <button
                className="secondary"
                type="button"
                onClick={() => downloadDiagnosticPdf(order)}
              >
                Descargar diagnostico PDF
              </button>
            )}

            {order.customerId ? (
              <p className="muted">
                Perfil asociado: {
                  DEMO_CUSTOMERS.find(
                    c => c.id === order.customerId
                  )?.name ?? "Desconocido"
                }
              </p>
            ) : (
              <label>
                Asociar orden a perfil ficticio
                <select value=""
                  onChange={e => {
                    const id = e.target.value;
                    if (!id) return;

                    onAction(current =>
                      linkDemoOrder(current, order.id, id),
                      "Orden asociada al perfil demo."
                    );
                  }}>
                  <option value="">Seleccionar cliente</option>
                  {DEMO_CUSTOMERS.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <details>
              <summary>Historial de la orden</summary>

              {(order.history ?? []).map((entry, i) => (
                <div className="record" key={i}>
                  <span>{entry.status}</span>
                  <small>{formatDate(entry.date)}</small>
                </div>
              ))}

              {!order.history?.length && (
                <p className="muted">
                  Orden anterior sin historial registrado.
                </p>
              )}
            </details>
          </article>
        );
      })}
    </>
  );
}