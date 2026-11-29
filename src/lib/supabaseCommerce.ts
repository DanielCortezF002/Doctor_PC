// ─── Commerce Persistence Layer ─── Doctor PC Backend ───
// Calls PostgreSQL RPC functions via the Supabase client.
// All business rules are enforced server-side in SQL.

import { getSupabaseConfig, validateConfig } from "./supabase.ts";
import type {
  Product,
  ProductWithCost,
  CreateProductRequest,
  UpdateProductRequest,
  ManageInventoryRequest,
  ArchiveProductRequest,
  CheckoutRequest,
  Purchase,
  PurchaseItem,
  ProfitReport,
  CommerceResult,
  CommerceErrorCode,
} from "./types/commerce";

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

// ─── Error mapping ───

function mapError(err: unknown): { error: string; code: CommerceErrorCode } {
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes("PRODUCT_NOT_FOUND")) return { error: msg, code: "PRODUCT_NOT_FOUND" };
  if (msg.includes("PRODUCT_ARCHIVED")) return { error: msg, code: "PRODUCT_ARCHIVED" };
  if (msg.includes("PRODUCT_DUPLICATE")) return { error: msg, code: "PRODUCT_DUPLICATE" };
  if (msg.includes("STOCK_INSUFFICIENT")) return { error: msg, code: "STOCK_INSUFFICIENT" };
  if (msg.includes("STOCK_INVALID")) return { error: msg, code: "STOCK_INVALID" };
  if (msg.includes("QUANTITY_INVALID")) return { error: msg, code: "QUANTITY_INVALID" };
  if (msg.includes("PRICE_INVALID")) return { error: msg, code: "PRICE_INVALID" };
  if (msg.includes("DISCOUNT_INVALID")) return { error: msg, code: "DISCOUNT_INVALID" };
  if (msg.includes("AMOUNT_OVERFLOW")) return { error: msg, code: "AMOUNT_OVERFLOW" };
  if (msg.includes("IDEMPOTENCY_CONFLICT")) return { error: msg, code: "IDEMPOTENCY_CONFLICT" };
  if (msg.includes("UNAUTHORIZED")) return { error: msg, code: "UNAUTHORIZED" };
  if (msg.includes("VALIDATION_ERROR")) return { error: msg, code: "VALIDATION_ERROR" };

  return { error: msg, code: "INTERNAL_ERROR" };
}

// ─── Query helper (REST API select) ───

async function query<T>(
  table: string,
  select: string,
  filters: string,
  authToken: string,
  request: typeof fetch = fetch
): Promise<T[]> {
  const config = getSupabaseConfig();
  validateConfig(config);
  const url = config.url.replace(/\/$/, "");

  const response = await request(
    `${url}/rest/v1/${table}?select=${select}${filters ? "&" + filters : ""}&order=id.asc`,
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

  return response.json() as Promise<T[]>;
}

// ─── Public API ───

export async function getProducts(
  authToken: string,
  includeArchived = false,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<Product[]>> {
  try {
    const filter = includeArchived ? "" : "archived=eq.false";
    const products = await query<Product>(
      "dp_products",
      "id,name,category,price,stock,archived,created_at,updated_at",
      filter,
      authToken,
      requestFn
    );
    return { success: true, data: products };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function createProduct(
  req: CreateProductRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<{ product_id: number }>> {
  try {
    const id = await rpc<number>(
      {
        functionName: "dp_create_product",
        params: {
          p_name: req.name,
          p_category: req.category,
          p_price: req.price,
          p_stock: req.stock,
          p_cost: req.cost,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: { product_id: id } };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function updateProduct(
  req: UpdateProductRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<void>> {
  try {
    await rpc<void>(
      {
        allowEmpty: true,
        functionName: "dp_update_product",
        params: {
          p_product_id: req.product_id,
          p_name: req.name ?? null,
          p_category: req.category ?? null,
          p_price: req.price ?? null,
          p_cost: req.cost ?? null,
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

export async function archiveProduct(
  req: ArchiveProductRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<void>> {
  try {
    await rpc<void>(
      {
        allowEmpty: true,
        functionName: "dp_archive_product",
        params: { p_product_id: req.product_id },
        authToken,
      },
      requestFn
    );
    return { success: true, data: undefined };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function manageInventory(
  req: ManageInventoryRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<{ new_stock: number }>> {
  try {
    const newStock = await rpc<number>(
      {
        functionName: "dp_manage_inventory",
        params: {
          p_product_id: req.product_id,
          p_action: req.action,
          p_quantity: req.quantity,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: { new_stock: newStock } };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function createPurchase(
  req: CheckoutRequest,
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<{ purchase_id: string }>> {
  try {
    const purchaseId = await rpc<string>(
      {
        functionName: "dp_create_purchase",
        params: {
          p_items: req.items,
          p_customer_id: req.customer_id,
          p_idempotency_key: req.idempotency_key,
        },
        authToken,
      },
      requestFn
    );
    return { success: true, data: { purchase_id: purchaseId } };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}

export async function getProfitReport(
  authToken: string,
  requestFn: typeof fetch = fetch
): Promise<CommerceResult<ProfitReport>> {
  try {
    const report = await rpc<ProfitReport>(
      {
        functionName: "dp_get_profit_report",
        params: {},
        authToken,
      },
      requestFn
    );
    return { success: true, data: report };
  } catch (err) {
    return { success: false, ...mapError(err) };
  }
}
