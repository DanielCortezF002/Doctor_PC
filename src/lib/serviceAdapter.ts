import type { ServiceOrder as RemoteOrder } from "./types/service.ts";
import type { ServiceOrder as LocalOrder } from "./service.ts";

export function toDiagnosticOrder(order: RemoteOrder): LocalOrder {
  return {
    id: order.id,
    customerId: order.customer_id ?? undefined,
    client: order.client,
    device: order.device,
    issue: order.issue,
    phone: order.phone ?? undefined,
    serial: order.serial ?? undefined,
    accessories: order.accessories ?? undefined,
    status: order.status,
    diagnosis: order.diagnosis ?? undefined,
    solution: order.solution ?? undefined,
    partsCost: order.parts_cost ?? undefined,
    laborPrice: order.labor_price ?? undefined,
    totalQuote: order.total_quote ?? undefined,
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    history: order.history.map(entry => ({ ...entry }))
  };
}