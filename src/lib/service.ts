export const SERVICE_STATES = [
  "Recibido",
  "Diagnostico",
  "Presupuesto emitido",
  "Presupuesto aprobado",
  "En reparacion",
  "Listo para retiro",
  "Entregado"
] as const;

export type ServiceStatus =
  typeof SERVICE_STATES[number];

export type Reception = {
  client: string;
  device: string;
  issue: string;
  phone?: string;
  serial?: string;
  accessories?: string;
};

export type ServiceOrder = Reception & {
  id: number;
  customerId?: string;
  status: string;
  diagnosis?: string;
  solution?: string;
  partsCost?: number;
  laborPrice?: number;
  totalQuote?: number;
  createdAt?: string;
  updatedAt?: string;
  history?: { status: string; date: string }[];
};

export function receiveOrder(
  orders: ServiceOrder[],
  input: Reception,
  date = new Date().toISOString()
): ServiceOrder[] {
  for (const value of [
    input.client, input.device, input.issue
  ]) {
    if (!value.trim()) {
      throw new Error("Completar campos obligatorios");
    }
  }

  return [...orders, {
    ...input,
    id: Math.max(0, ...orders.map(o => o.id)) + 1,
    client: input.client.trim(),
    device: input.device.trim(),
    issue: input.issue.trim(),
    status: "Recibido",
    createdAt: date,
    updatedAt: date,
    history: [{ status: "Recibido", date }]
  }];
}

function findOrder(orders: ServiceOrder[], id: number) {
  const order = orders.find(o => o.id === id);
  if (!order) throw new Error("Orden inexistente");
  return order;
}

export function getNextStatus(
  order: ServiceOrder
): ServiceStatus | null {
  const index = SERVICE_STATES.findIndex(
    s => s === order.status
  );

  return index < 0
    ? null
    : SERVICE_STATES[index + 1] ?? null;
}

function transition(
  orders: ServiceOrder[],
  id: number,
  status: ServiceStatus,
  date: string
): ServiceOrder[] {
  return orders.map(o =>
    o.id === id ? {
      ...o,
      status,
      updatedAt: date,
      history: [
        ...(o.history ?? []),
        { status, date }
      ]
    } : o
  );
}

export function advanceOrder(
  orders: ServiceOrder[],
  id: number,
  target: ServiceStatus,
  date = new Date().toISOString()
): ServiceOrder[] {
  const order = findOrder(orders, id);

  if (!target || getNextStatus(order) !== target) {
    throw new Error("Transicion invalida");
  }

  if (target === "Presupuesto emitido") {
    throw new Error("Registrar diagnostico y presupuesto");
  }

  return transition(orders, id, target, date);
}

export function issueQuote(
  orders: ServiceOrder[],
  id: number,
  diagnosis: string,
  solution: string,
  partsCost: number,
  laborPrice: number,
  date = new Date().toISOString()
): ServiceOrder[] {
  const order = findOrder(orders, id);

  if (order.status !== "Diagnostico") {
    throw new Error("La orden debe estar en diagnostico");
  }

  if (!diagnosis.trim() || !solution.trim()) {
    throw new Error("Diagnostico y solucion obligatorios");
  }

  for (const amount of [partsCost, laborPrice]) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error("Monto invalido");
    }
  }

  const totalQuote = partsCost + laborPrice;

  if (!Number.isSafeInteger(totalQuote)) {
    throw new Error("Presupuesto fuera de rango");
  }

  const updated = orders.map(o =>
    o.id === id ? {
      ...o,
      diagnosis: diagnosis.trim(),
      solution: solution.trim(),
      partsCost,
      laborPrice,
      totalQuote
    } : o
  );

  return transition(
    updated, id, "Presupuesto emitido", date
  );
}

export function getServiceMetrics(orders: ServiceOrder[]) {
  return {
    total: orders.length,
    active: orders.filter(
      o => o.status !== "Entregado"
    ).length,
    delivered: orders.filter(
      o => o.status === "Entregado"
    ).length,
    pendingApproval: orders.filter(
      o => o.status === "Presupuesto emitido"
    ).length,
    approvedQuotes: orders.filter(o => [
      "Presupuesto aprobado",
      "En reparacion",
      "Listo para retiro",
      "Entregado"
    ].includes(o.status))
      .reduce((sum, o) => sum + (o.totalQuote ?? 0), 0)
  };
}