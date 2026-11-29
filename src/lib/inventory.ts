export type InventoryProduct = {
  id: string | number;
  name: string;
  price: number;
  cost: number;
  stock: number;
  archived?: boolean;
};

function validateProduct(p: InventoryProduct) {
  if (!p.name.trim()) {
    throw new Error("Nombre obligatorio");
  }

  for (const value of [p.price, p.cost, p.stock]) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("Valor numerico invalido");
    }
  }
}

export function createProduct<T extends InventoryProduct>(
  products: T[],
  product: T
): T[] {
  validateProduct(product);

  if (products.some(p => p.id === product.id)) {
    throw new Error("Producto duplicado");
  }

  return [...products, product];
}

export function updateProduct<T extends InventoryProduct>(
  products: T[],
  id: string | number,
  changes: Partial<Pick<InventoryProduct,
    "name" | "price" | "cost">>
): T[] {
  const current = products.find(p => p.id === id);

  if (!current) {
    throw new Error("Producto inexistente");
  }

  const updated = {
    ...current,
    name: changes.name ?? current.name,
    price: changes.price ?? current.price,
    cost: changes.cost ?? current.cost
  };

  validateProduct(updated);

  return products.map(p =>
    p.id === id ? updated : p
  );
}

export function moveStock<T extends InventoryProduct>(
  products: T[],
  id: string | number,
  quantity: number
): T[] {
  const product = products.find(p => p.id === id);

  if (!product || product.archived) {
    throw new Error("Producto no disponible");
  }

  if (!Number.isSafeInteger(quantity) || quantity === 0) {
    throw new Error("Movimiento invalido");
  }

  const stock = product.stock + quantity;

  if (!Number.isSafeInteger(stock) || stock < 0) {
    throw new Error("Stock resultante invalido");
  }

  return products.map(p =>
    p.id === id ? { ...p, stock } : p
  );
}

export function archiveProduct<T extends InventoryProduct>(
  products: T[],
  id: string | number
): T[] {
  const product = products.find(p => p.id === id);

  if (!product) {
    throw new Error("Producto inexistente");
  }

  if (product.stock > 0) {
    throw new Error("Producto con stock disponible");
  }

  return products.map(p =>
    p.id === id ? { ...p, archived: true } : p
  );
}

export function getLowStock<T extends InventoryProduct>(
  products: T[],
  threshold = 3
): T[] {
  return products.filter(
    p => !p.archived && p.stock <= threshold
  );
}

export function getInventoryValue(
  products: InventoryProduct[]
): number {
  return products.reduce(
    (total, p) => total + p.cost * p.stock, 0
  );
}