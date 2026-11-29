import type { ServiceOrder } from "./service";

export const DEMO_CUSTOMERS = [
  { id: "demo-1", name: "Cliente Demo 1" },
  { id: "demo-2", name: "Cliente Demo 2" }
] as const;

export type CustomerSale = {
  id: number;
  product: string;
  quantity?: number;
  total: number;
  date: string;
  customerId?: string;
  purchaseId?: string;
};

export function getDemoCustomer(id: string) {
  const customer = DEMO_CUSTOMERS.find(c => c.id === id);

  if (!customer) {
    throw new Error("Cliente demo inexistente");
  }

  return customer;
}

export function getCustomerOrders(
  orders: ServiceOrder[],
  customerId: string
) {
  getDemoCustomer(customerId);

  return orders.filter(o => o.customerId === customerId);
}

export function requireCustomerOrder(
  orders: ServiceOrder[],
  customerId: string,
  orderId: number
) {
  const order = getCustomerOrders(orders, customerId)
    .find(o => o.id === orderId);

  if (!order) {
    throw new Error("Orden no asociada al cliente");
  }

  return order;
}

export function linkDemoOrder(
  orders: ServiceOrder[],
  orderId: number,
  customerId: string
): ServiceOrder[] {
  getDemoCustomer(customerId);

  const order = orders.find(o => o.id === orderId);

  if (!order) {
    throw new Error("Orden inexistente");
  }

  if (order.customerId) {
    throw new Error("La orden ya tiene un cliente asociado");
  }

  return orders.map(o =>
    o.id === orderId ? { ...o, customerId } : o
  );
}

export function getCustomerPurchases(
  sales: CustomerSale[],
  customerId: string
) {
  getDemoCustomer(customerId);

  const purchases = new Map<string, {
    id: string;
    date: string;
    total: number;
    lines: {
      product: string;
      quantity: number;
      total: number;
    }[];
  }>();

  for (const sale of sales) {
    if (sale.customerId !== customerId ||
        !sale.purchaseId) continue;

    const purchase = purchases.get(sale.purchaseId) ?? {
      id: sale.purchaseId,
      date: sale.date,
      total: 0,
      lines: []
    };

    purchase.total += sale.total;

    purchase.lines.push({
      product: sale.product,
      quantity: sale.quantity ?? 1,
      total: sale.total
    });

    purchases.set(sale.purchaseId, purchase);
  }

  return [...purchases.values()].reverse();
}