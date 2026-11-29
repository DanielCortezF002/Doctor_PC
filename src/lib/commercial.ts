export type Product = {
  id: string | number;
  price: number;
  cost: number;
  stock: number;
};

export function registerSale<T extends Product>(
  products: T[],
  productId: string | number,
  quantity: number,
  discount = 0
) {
  const product = products.find(p => p.id === productId);

  if (!product) {
    throw new Error("Producto inexistente");
  }

  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Cantidad invalida");
  }

  if (quantity > product.stock) {
    throw new Error("Stock insuficiente");
  }

  const subtotal = product.price * quantity;

  if (!Number.isSafeInteger(discount) ||
      discount < 0 || discount > subtotal) {
    throw new Error("Descuento invalido");
  }

  const total = subtotal - discount;
  const totalCost = product.cost * quantity;
  const grossProfit = total - totalCost;

  return {
    products: products.map(p =>
      p.id === productId
        ? { ...p, stock: p.stock - quantity }
        : p
    ),
    sale: {
      productId,
      quantity,
      subtotal,
      discount,
      total,
      totalCost,
      grossProfit,
      margin: total > 0
        ? (grossProfit / total) * 100
        : null
    }
  };
}