// ─── Service Types ─── Doctor PC Backend ───
// Shared types for technical service operations.
// All monetary values are integers in CLP.

// ─── Status Machine ───

export const SERVICE_STATUSES = [
  "Recibido",
  "Diagnostico",
  "Presupuesto emitido",
  "Presupuesto aprobado",
  "En reparacion",
  "Listo para retiro",
  "Entregado"
] as const;

export type ServiceStatus = typeof SERVICE_STATUSES[number];

// Valid transitions: each status can only advance to the next one.
export const VALID_TRANSITIONS: Record<ServiceStatus, ServiceStatus | null> = {
  "Recibido": "Diagnostico",
  "Diagnostico": "Presupuesto emitido",
  "Presupuesto emitido": "Presupuesto aprobado",
  "Presupuesto aprobado": "En reparacion",
  "En reparacion": "Listo para retiro",
  "Listo para retiro": "Entregado",
  "Entregado": null
};

// ─── History Entry ───

export type HistoryEntry = {
  status: string;
  date: string;
};

// ─── Service Order ───

export type ServiceOrder = {
  id: number;
  customer_id: string | null;
  client: string;
  phone: string | null;
  device: string;
  serial: string | null;
  accessories: string | null;
  issue: string;
  diagnosis: string | null;
  solution: string | null;
  status: ServiceStatus;
  parts_cost: number | null;
  labor_price: number | null;
  total_quote: number | null;
  history: HistoryEntry[];
  created_at: string;
  updated_at: string;
};

// ─── Create Order ───

export type CreateServiceOrderRequest = {
  customer_id?: string;
  client: string;
  phone?: string;
  device: string;
  serial?: string;
  accessories?: string;
  issue: string;
};

// ─── Advance Status ───

export type UpdateOrderStatusRequest = {
  order_id: number;
  target_status: ServiceStatus;
};

// ─── Diagnostic & Budget ───

export type AddDiagnosticRequest = {
  order_id: number;
  diagnosis: string;
  solution: string;
  parts_cost: number;    // integer CLP >= 0
  labor_price: number;   // integer CLP >= 0
};

// ─── Approve Budget ───

export type ApproveBudgetRequest = {
  order_id: number;
};

// ─── Metrics ───

export type ServiceMetrics = {
  total: number;
  active: number;
  delivered: number;
  pending_approval: number;
  approved_quotes_total: number;
};

// ─── API Response Wrapper ───

export type ServiceResult<T> = {
  success: true;
  data: T;
} | {
  success: false;
  error: string;
  code: ServiceErrorCode;
};

export type ServiceErrorCode =
  | "ORDER_NOT_FOUND"
  | "INVALID_TRANSITION"
  | "DIAGNOSIS_REQUIRED"
  | "BUDGET_REQUIRED"
  | "AMOUNT_INVALID"
  | "AMOUNT_OVERFLOW"
  | "FIELDS_REQUIRED"
  | "UNAUTHORIZED"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR";
