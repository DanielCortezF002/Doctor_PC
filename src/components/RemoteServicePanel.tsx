"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AuthSession } from "@/lib/supabaseAuth";
import {
  getOrders,
  createServiceOrder,
  updateOrderStatus,
  addDiagnostic,
  approveBudget
} from "@/lib/supabaseService";
import {
  SERVICE_STATUSES,
  VALID_TRANSITIONS,
  type ServiceOrder
} from "@/lib/types/service";
import { toDiagnosticOrder } from "@/lib/serviceAdapter";
import { downloadDiagnosticPdf, getOrderCode } from "@/lib/diagnosticPdf";

const demoCustomers = [
  {
    id: "1e804c21-6edb-4d03-ba8a-d067e177a116",
    label: "Cliente Demo 1"
  },
  {
    id: "b5f38fee-7a41-4977-aece-fb979e94b1df",
    label: "Cliente Demo 2"
  }
];

const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP"
  }).format(value);

type Result<T> =
  | { success: true; data: T }
  | { success: false; code: string };

export default function RemoteServicePanel({
  session,
  disabled,
  onBusyChange
}: {
  session: AuthSession;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const admin = session.user.role === "doctor_pc_admin";
  const token = session.accessToken;
  const customerId = admin ? undefined : session.user.id;

  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("Todos");
  const operation = useRef(false);

  const blocked = disabled || working || loading || !!loadError;

  function reload() {
    setLoading(true);
    setVersion(value => value + 1);
  }

  useEffect(() => {
    let active = true;

    getOrders(token, customerId, (url, init) =>
      fetch(url, { ...init, cache: "no-store" })
    ).then(result => {
      if (!active) return;

      if (result.success) {
        setOrders(result.data);
        setLoadError("");
      } else {
        setOrders([]);
        setLoadError("Consulta no disponible: " + result.code);
      }
    }).catch(() => {
      if (active) setLoadError("No se pudo consultar el servicio tecnico.");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [token, customerId, version]);

  async function execute<T>(
    action: () => Promise<Result<T>>,
    message: string
  ): Promise<T | undefined> {
    if (blocked || operation.current) return;

    operation.current = true;
    setWorking(true);
    onBusyChange(true);
    setError("");
    setNotice("");

    try {
      const result = await action();

      if (!result.success) {
        setError("Operacion no confirmada: " + result.code);
        return;
      }

      setNotice(message);
      return result.data;
    } catch {
      setError("Respuesta incierta. Revisa las ordenes antes de reintentar.");
    } finally {
      operation.current = false;
      setWorking(false);
      onBusyChange(false);
      reload();
    }
  }

  async function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || blocked) return;

    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    const selected = String(form.get("customer_id") ?? "");
    const account = demoCustomers.find(customer => customer.id === selected);

    if (!account) {
      setError("Selecciona una cuenta de cliente demo.");
      return;
    }

    const device = String(form.get("device") ?? "").trim();
    const issue = String(form.get("issue") ?? "").trim();

    if (!device || !issue) {
      setError("Completa el equipo y la falla informada.");
      return;
    }

    const result = await execute(
      () => createServiceOrder({
        customer_id: account.id,
        client: account.label,
        device,
        issue,
        phone: String(form.get("phone") ?? "").trim(),
        serial: String(form.get("serial") ?? "").trim(),
        accessories: String(form.get("accessories") ?? "").trim()
      }, token),
      "Equipo recibido correctamente."
    );

    if (result) formElement.reset();
  }

  async function quote(
    event: FormEvent<HTMLFormElement>,
    orderId: number
  ) {
    event.preventDefault();
    if (!admin || blocked) return;

    const form = new FormData(event.currentTarget);
    const diagnosis = String(form.get("diagnosis") ?? "").trim();
    const solution = String(form.get("solution") ?? "").trim();
    const partsCost = Number(form.get("parts_cost"));
    const laborPrice = Number(form.get("labor_price"));

    if (
      !diagnosis || !solution ||
      !Number.isSafeInteger(partsCost) ||
      !Number.isSafeInteger(laborPrice) ||
      partsCost < 0 || laborPrice < 0 ||
      !Number.isSafeInteger(partsCost + laborPrice)
    ) {
      setError("Diagnostico, solucion o montos invalidos.");
      return;
    }

    await execute(
      () => addDiagnostic({
        order_id: orderId,
        diagnosis,
        solution,
        parts_cost: partsCost,
        labor_price: laborPrice
      }, token),
      "Presupuesto emitido y disponible para el cliente."
    );
  }

  function download(order: ServiceOrder) {
    try {
      downloadDiagnosticPdf(toDiagnosticOrder(order));
    } catch {
      setError("No se pudo generar el documento PDF.");
    }
  }

  const visible = orders.filter(order =>
    (status === "Todos" || status === order.status) &&
    `${getOrderCode(order.id)} ${order.client} ${order.device}`
      .toLowerCase().includes(search.toLowerCase())
  );

  return (
    <section className="dp-service">
      <div className="dp-toolbar">
        <div>
          <h2>{admin ? "Gestion de reparaciones" : "Mis reparaciones"}</h2>
          <p>Ordenes almacenadas en Supabase.</p>
        </div>
        <button
          className="secondary"
          disabled={working || loading}
          onClick={reload}
        >
          Actualizar ordenes
        </button>
      </div>

      {error && <p role="alert" className="dp-error">{error}</p>}
      {loadError && <p role="alert" className="dp-error">{loadError}</p>}
      {notice && <p role="status" className="dp-stock">{notice}</p>}
      {loading && <p role="status">Consultando ordenes...</p>}

      {!loading && !loadError && (
        <>
          {admin && (
            <>
              <div className="dp-products">
                {[
                  ["Ordenes totales", orders.length],
                  ["Reparaciones activas",
                    orders.filter(o => o.status !== "Entregado").length],
                  ["Pendientes de aprobacion",
                    orders.filter(o => o.status === "Presupuesto emitido").length],
                  ["Entregados",
                    orders.filter(o => o.status === "Entregado").length]
                ].map(([label, value]) => (
                  <article className="dp-product" key={String(label)}>
                    <p className="dp-eyebrow">{label}</p>
                    <strong className="dp-price">{value}</strong>
                  </article>
                ))}
              </div>

              <form className="dp-product dp-form" onSubmit={receive}>
                <h2>Recepcion de equipo</h2>

                <label>Cuenta de cliente demo
                  <select name="customer_id" defaultValue="" required>
                    <option value="">Seleccionar cliente</option>
                    {demoCustomers.map(customer => (
                      <option key={customer.id} value={customer.id}>
                        {customer.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>Equipo / modelo
                  <input name="device" required maxLength={150} />
                </label>

                <label>Telefono ficticio (opcional)
                  <input name="phone" maxLength={40} />
                </label>

                <label>Numero de serie
                  <input name="serial" maxLength={100} />
                </label>

                <label>Accesorios recibidos
                  <input name="accessories" maxLength={200} />
                </label>

                <label>Falla informada
                  <textarea name="issue" required maxLength={2000} />
                </label>

                <button className="primary" disabled={blocked}>
                  Registrar ingreso
                </button>
              </form>
            </>
          )}

          <div className="dp-service-filter">
            <input
              aria-label="Buscar orden"
              placeholder="Buscar equipo, cliente u orden"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />

            <select
              aria-label="Estado de la orden"
              value={status}
              onChange={event => setStatus(event.target.value)}
            >
              <option>Todos</option>
              {SERVICE_STATUSES.map(item => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </div>

          {visible.length === 0 && <p>No hay ordenes disponibles.</p>}

          <div className="dp-order-list">
            {visible.map(order => {
              const next = VALID_TRANSITIONS[order.status];
              const canAdvance = admin && next &&
                next !== "Presupuesto emitido" &&
                next !== "Presupuesto aprobado";

              return (
                <article className="dp-product" key={order.id}>
                  <div className="dp-toolbar">
                    <div>
                      <p className="dp-eyebrow">{getOrderCode(order.id)}</p>
                      <h2>{order.device}</h2>
                    </div>
                    <span className="dp-order-status">{order.status}</span>
                  </div>

                  <p>Cliente: {order.client}</p>
                  <p>Falla informada: {order.issue}</p>
                  {order.serial && <p>Serie: {order.serial}</p>}
                  {order.accessories && <p>Accesorios: {order.accessories}</p>}

                  <div className="dp-steps" aria-label="Progreso de reparacion">
                    {SERVICE_STATUSES.map((step, index) => (
                      <span
                        key={step}
                        className={
                          index <= SERVICE_STATUSES.indexOf(order.status)
                            ? "dp-step-completed" : ""
                        }
                        title={step}
                      />
                    ))}
                  </div>

                  {order.diagnosis && <p>Diagnostico: {order.diagnosis}</p>}
                  {order.solution && <p>Solucion: {order.solution}</p>}

                  {order.total_quote !== null && order.diagnosis && order.solution && (
                    <div className="dp-quote">
                      <p>Repuestos: {money(order.parts_cost ?? 0)}</p>
                      <p>Mano de obra: {money(order.labor_price ?? 0)}</p>
                      <strong className="dp-price">
                        Total: {money(order.total_quote)}
                      </strong>

                      <button
                        className="secondary"
                        onClick={() => download(order)}
                      >
                        Descargar diagnostico PDF
                      </button>
                    </div>
                  )}

                  {admin && order.status === "Diagnostico" && (
                    <form className="dp-form"
                      onSubmit={event => void quote(event, order.id)}>
                      <h2>Emitir presupuesto</h2>

                      <label>Diagnostico
                        <textarea name="diagnosis" required maxLength={3000} />
                      </label>

                      <label>Solucion propuesta
                        <textarea name="solution" required maxLength={3000} />
                      </label>

                      <label>Valor de repuestos
                        <input name="parts_cost" type="number"
                          min="0" step="1" defaultValue={0} required />
                      </label>

                      <label>Mano de obra
                        <input name="labor_price" type="number"
                          min="0" step="1" required />
                      </label>

                      <button className="primary" disabled={blocked}>
                        Emitir presupuesto
                      </button>
                    </form>
                  )}

                  {canAdvance && (
                    <button
                      className="primary"
                      disabled={blocked}
                      onClick={() => void execute(
                        () => updateOrderStatus({
                          order_id: order.id,
                          target_status: next
                        }, token),
                        "Estado actualizado."
                      )}
                    >
                      Avanzar a: {next}
                    </button>
                  )}

                  {admin && order.status === "Presupuesto emitido" && (
                    <p className="dp-stock">
                      Esperando aprobacion del cliente.
                    </p>
                  )}

                  {!admin &&
                    order.customer_id === session.user.id &&
                    order.status === "Presupuesto emitido" && (
                    <button
                      className="primary"
                      disabled={blocked}
                      onClick={() => {
                        if (window.confirm(
                          "Aprobar presupuesto de demostracion?"
                        )) {
                          void execute(
                            () => approveBudget({
                              order_id: order.id
                            }, token),
                            "Presupuesto aprobado."
                          );
                        }
                      }}
                    >
                      Aprobar presupuesto
                    </button>
                  )}

                  <details className="dp-history">
                    <summary>Historial de la orden</summary>
                    {order.history.map((entry, index) => (
                      <p key={index}>
                        {entry.status} - {
                          new Date(entry.date).toLocaleString("es-CL")
                        }
                      </p>
                    ))}
                  </details>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}