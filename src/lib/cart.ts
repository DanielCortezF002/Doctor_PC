export type CartLine = {
  productId: number;
  quantity: number;
};

export type StoreProduct = {
  id: number;
  name: string;
  category: string;
  price: number;
  stock: number;
  archived?: boolean;
};

export function setCartQuantity(
  cart: CartLine[],
  product: StoreProduct,
  quantity: number
): CartLine[] {

  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error("Cantidad invalida");
  }

  const remaining = cart.filter(
    line => line.productId !== product.id
  );

  if (quantity === 0) return remaining;

  if (product.archived) {
    throw new Error("Producto no disponible");
  }

  if (quantity > product.stock) {
    throw new Error("Stock insuficiente");
  }

  return [...remaining, {
    productId: product.id,
    quantity
  }];
}

export function quoteCart(
  products: StoreProduct[],
  cart: CartLine[]
) {
  if (!cart.length) {
    throw new Error("El carrito esta vacio");
  }

  const ids = new Set<number>();

  const lines = cart.map(line => {
    if (ids.has(line.productId)) {
      throw new Error("Producto duplicado en carrito");
    }

    ids.add(line.productId);

    const product = products.find(
      p => p.id === line.productId && !p.archived
    );

    if (!product) {
      throw new Error("Producto no disponible");
    }

    if (!Number.isSafeInteger(line.quantity) ||
        line.quantity <= 0) {
      throw new Error("Cantidad invalida");
    }

    if (line.quantity > product.stock) {
      throw new Error("Stock insuficiente");
    }

    if (!Number.isSafeInteger(product.price) ||
        product.price < 0) {
      throw new Error("Precio invalido");
    }

    const subtotal = product.price * line.quantity;

    if (!Number.isSafeInteger(subtotal)) {
      throw new Error("Monto fuera de rango");
    }

    return {
      productId: product.id,
      name: product.name,
      quantity: line.quantity,
      price: product.price,
      subtotal
    };
  });

  const total = lines.reduce(
    (sum, line) => sum + line.subtotal, 0
  );

  if (!Number.isSafeInteger(total)) {
    throw new Error("Monto fuera de rango");
  }

  return {
    lines,
    total,
    units: lines.reduce(
      (sum, line) => sum + line.quantity, 0
    )
  };
}