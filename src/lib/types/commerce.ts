// ─── Commerce Types ─── Doctor PC Backend ───
// Shared types for commerce operations between frontend and backend.
// All monetary values are integers in CLP (Chilean pesos).

// ─── Product ───

export type Product = {
  id: number;
  name: string;
  category: string;
  price: number;       // integer CLP, public
  stock: number;       // integer >= 0
  archived: boolean;
  created_at: string;
  updated_at: string;
};

export type ProductCost = {
  product_id: number;
  cost: number;        // integer CLP, private (admin-only)
};

export type ProductWithCost = Product & {
  cost: number;
};

// ─── Create / Update Product ───

export type CreateProductRequest = {
  name: string;
  category: string;
  price: number;
  stock: number;
  cost: number;
};

export type UpdateProductRequest = {
  product_id: number;
  name?: string;
  category?: string;
  price?: number;
  cost?: number;
};

// ─── Inventory ───

export type InventoryAction = "entry" | "exit";

export type ManageInventoryRequest = {
  product_id: number;
  action: InventoryAction;
  quantity: number;      // positive integer
};

export type ArchiveProductRequest = {
  product_id: number;
};

// ─── Cart / Checkout ───

export type CartItem = {
  product_id: number;
  quantity: number;      // positive integer
  discount?: number;
};

export type CheckoutRequest = {
  items: CartItem[];
  customer_id: string | null;         // UUID from auth
  idempotency_key: string;     // UUID for deduplication
};

// ─── Purchase ───

export type PurchaseItem = {
  purchase_id: string;
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price: number;
  discount: number;
  total: number;
};

export type Purchase = {
  id: string;             // UUID
  customer_id: string | null;
  total: number;
  payment_method: string;
  created_at: string;
  items: PurchaseItem[];
};

// ─── Profit Report (admin-only) ───

export type ProfitLine = {
  product_id: number;
  product_name: string;
  quantity_sold: number;
  revenue: number;
  cost: number;
  gross_profit: number;
  margin_pct: number | null;
};

export type ProfitReport = {
  lines: ProfitLine[];
  total_revenue: number;
  total_cost: number;
  total_gross_profit: number;
  overall_margin_pct: number | null;
};

// ─── API Response Wrapper ───

export type CommerceResult<T> = {
  success: true;
  data: T;
} | {
  success: false;
  error: string;
  code: CommerceErrorCode;
};

export type CommerceErrorCode =
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_ARCHIVED"
  | "PRODUCT_DUPLICATE"
  | "STOCK_INSUFFICIENT"
  | "STOCK_INVALID"
  | "QUANTITY_INVALID"
  | "PRICE_INVALID"
  | "DISCOUNT_INVALID"
  | "AMOUNT_OVERFLOW"
  | "IDEMPOTENCY_CONFLICT"
  | "UNAUTHORIZED"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR";
