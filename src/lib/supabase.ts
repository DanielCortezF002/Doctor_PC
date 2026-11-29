import type { StoreProduct } from "./cart";

export type SupabaseConfig = {
  url: string;
  key: string;
};

export function getSupabaseConfig(): SupabaseConfig {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""
  };
}

export function validateConfig(config: SupabaseConfig) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(config.url)) {
    throw new Error("URL Supabase invalida");
  }

  if (!config.key.startsWith("sb_publishable_")) {
    throw new Error("Clave publicable invalida");
  }
}

export async function getRemoteProducts(
  config = getSupabaseConfig(),
  request: typeof fetch = fetch
): Promise<StoreProduct[]> {

  validateConfig(config);

  const url = config.url.replace(/\/$/, "");

  const response = await request(
    `${url}/rest/v1/dp_products?select=id,name,category,price,stock,archived&order=id.asc`,
    {
      method: "GET",
      headers: {
        apikey: config.key,
        Accept: "application/json"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) {
    throw new Error(
      `Error Supabase: HTTP ${response.status}`
    );
  }

  const data: unknown = await response.json();

  if (!Array.isArray(data)) {
    throw new Error("Respuesta de productos invalida");
  }

  return data.map((row: unknown) => {
    if (!row || typeof row !== "object") {
      throw new Error("Producto remoto invalido");
    }

    const p = row as Record<string, unknown>;

    if (
      typeof p.id !== "number" ||
      !Number.isSafeInteger(p.id) ||
      typeof p.name !== "string" ||
      typeof p.category !== "string" ||
      typeof p.price !== "number" ||
      !Number.isSafeInteger(p.price) ||
      p.price < 0 ||
      typeof p.stock !== "number" ||
      !Number.isSafeInteger(p.stock) ||
      p.stock < 0 ||
      typeof p.archived !== "boolean"
    ) {
      throw new Error("Producto remoto invalido");
    }

    return {
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      stock: p.stock,
      archived: p.archived
    };
  });
}