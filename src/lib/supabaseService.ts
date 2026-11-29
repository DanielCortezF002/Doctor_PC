// ─── Service Persistence Layer ─── Doctor PC Backend ───
// Calls PostgreSQL RPC functions via the Supabase client.
// Compatible with existing PDF generation (diagnosticPdf.ts).

import { getSupabaseConfig, validateConfig } from "./supabase.ts";
import type {
  ServiceOrder,
  CreateServiceOrderRequest,
  UpdateOrderStatusRequest,
  AddDiagnosticRequest,
  ApproveBudgetRequest,
  ServiceMetrics,
  ServiceResult,
  ServiceErrorCode,
} from "./types/service";

// ─── Supabase RPC caller ───

type SupabaseRpcOptions = {
  allowEmpty?: boolean;
  functionName: string;
  params: Record<string, unknown>;
  authToken: string;
};

async function rpc<T>(
  options: SupabaseRpcOptions,
  request: typeof fetch = fetch
): Promise<T> {
  const config = getSupabaseConfig();
  validateConfig(config);

  const url = config.url.replace(/\/$/, "");

  const response = await request(
    `${url}/rest/v1/rpc/${options.functionName}`,
    {
      method: "POST",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${options.authToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(options.params),
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Supabase RPC error: HTTP ${response.status} - ${body}`);
  }

  if (response.status === 204) {
    if (!options.allowEmpty) {
      throw new Error("INTERNAL_ERROR: Respuesta RPC vacia");
    }

    return undefined as T;
  }

  return response.json() as Promise<T>;
}

// ─── Query helper ───

async function queryOrders(
  filters: string,
  authToken: string,
  request: typeof fetch = fetch
): Promise<ServiceOrder[]> {
  const config = getSupabaseConfig();
  validateConfig(config);
  const url = config.url.replace(/\/$/, "");

  const selectFields = [
    "id", "customer_id", "client", "phone", "device", "serial",
    "accessories", "issue", "diagnosis", "solution", "status",
    "parts_cost", "labor_price", "total_quote", "history",
    "created_at", "updated_at"
  ].join(",");

  const response = await request(
    `${url}/rest/v1/dp_service_orders?select=${selectFields}${filters ? "&" + filters : ""}&order=id.desc`,
    {
      method: "GET",
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${authToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  if (!response.ok) {
    throw new Error(`Query error: HTTP ${response.status}`);
  }

  return response.json() as Promise<ServiceOrder[]>;
}

// ─── Error mapping ───

function mapError(err: unknown): { error: string; code: ServiceErrorCode } {
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes("ORDER_NOT_FOUND")) return { error: msg, code: "ORDER_NOT_FOUND" };
  if (msg.includes("INVALID_TRANSITION")) return { error: msg, code: "INVALID_TRANSITION" };
  if (msg.includes("DIAGNOSIS_REQUIRED")) return { error: msg, code: "DIAGNOSIS_REQUIRED" };
  if (msg.includes("BUDGET_REQUIRED")) return { error: msg, code: "BUDGET_REQUIRED" };
  if (msg.includes("AMOUNT_INVALID")) return { error: msg, code: "AMOUNT_INVALID" };
  if (msg.includes("AMOUNT_OVERFLOW")) return { error: msg, code: "AMOUNT_OVERFLOW" };
  if (msg.includes("FIELDS_REQUIRED")) return { error: msg, code: "FIELDS_REQUIRED" };
  if (msg.includes("UNAUTHORIZED")) return { error: msg, code: "UNAUTHORIZED" };
  if (msg.includes("VALIDATION_ERROR")) return { error: msg, code: "VALIDATION_ERROR" };

  return { error: msg, code: "INTERNAL_ERROR" };
}

// ─── Public API ───

export async function createServiceOrder(
  req: CreateServiceOrderRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<{ order_id: number }>> {
  try {
    const orderId = await rpc<number>(
      {
        functionName: "dp_create_service_order",
        params: {
          p_client: req.client,
          p_device: req.device,
          p_issue: req.issue,
          p_customer_id: req.customer_id ?? null,
          p_phone: req.phone ?? null,
          p_serial: req.serial ?? null,
          p_accessories: req.accessories ?? null,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: { order_id: orderId } };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function updateOrderStatus(
  req: UpdateOrderStatusRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<void>> {
  try {
    await rpc<void>(
      {
        allowEmpty: true,
        functionName: "dp_update_order_status",
        params: {
          p_order_id: req.order_id,
          p_target_status: req.target_status,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function addDiagnostic(
  req: AddDiagnosticRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<void>> {
  try {
    await rpc<void>(
      {
        allowEmpty: true,
        functionName: "dp_issue_quote",
        params: {
          p_order_id: req.order_id,
          p_diagnosis: req.diagnosis,
          p_solution: req.solution,
          p_parts_cost: req.parts_cost,
          p_labor_price: req.labor_price,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function approveBudget(
  req: ApproveBudgetRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<void>> {
  try {
    await rpc<void>(
      {
        allowEmpty: true,
        functionName: "dp_update_order_status",
        params: {
          p_order_id: req.order_id,
          p_target_status: "Presupuesto aprobado",
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function getOrderHistory(
  orderId: number,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<ServiceOrder>> {
  try {
    const order = await rpc<ServiceOrder>(
      {
        functionName: "dp_get_order_history",
        params: { p_order_id: orderId },
        authToken,
      },
      requestFn
    );
    return { success: true, data: order };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function getOrders(
  authToken: string,
  customerId?: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<ServiceOrder[]>> {
  try {
    const filter = customerId ? `customer_id=eq.${customerId}` : "";
    const orders = await queryOrders(filter, authToken, requestFn);
    return { success: true, data: orders };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function getServiceMetrics(
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<ServiceResult<ServiceMetrics>> {
  try {
    const orders = await queryOrders("", authToken, requestFn);
    const metrics: ServiceMetrics = {
      total: orders.length,
      active: orders.filter(o => o.status !== "Entregado").length,
      delivered: orders.filter(o => o.status === "Entregado").length,
      pending_approval: orders.filter(o => o.status === "Presupuesto emitido").length,
      approved_quotes_total: orders
        .filter(o => [
          "Presupuesto aprobado", "En reparacion",
          "Listo para retiro", "Entregado"
        ].includes(o.status))
        .reduce((sum, o) => sum + (o.total_quote ?? 0), 0),
    };
    return { success: true, data: metrics };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}
