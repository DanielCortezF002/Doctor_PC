"use client";

import { useState } from "react";
import StorePanel from "@/components/StorePanel";
import type { StoreProduct } from "@/lib/cart";

// Muestra editable para la presentación. Precios en CLP y stock ficticios.
const sampleProducts: StoreProduct[] = [
  { id: 1, name: "SSD NVMe 1 TB", category: "Almacenamiento", price: 64990, stock: 8 },
  { id: 2, name: "Memoria RAM DDR5 16 GB", category: "Memorias", price: 59990, stock: 5 },
  { id: 3, name: "Mouse inalámbrico", category: "Periféricos", price: 15990, stock: 6 },
  { id: 4, name: "Monitor IPS 24 pulgadas", category: "Pantallas", price: 109990, stock: 3 },
  { id: 5, name: "Cargador USB-C 30 W", category: "Accesorios de celular", price: 16990, stock: 9 },
  { id: 6, name: "Disco duro externo 2 TB", category: "Almacenamiento", price: 84990, stock: 4 },
  { id: 7, name: "Memoria RAM DDR4 8 GB", category: "Memorias", price: 22990, stock: 0 },
  { id: 8, name: "Teclado compacto USB", category: "Periféricos", price: 24990, stock: 5 },
  { id: 9, name: "Cable USB-C 1 m", category: "Accesorios de celular", price: 6990, stock: 12 },
  { id: 10, name: "Protector de pantalla universal", category: "Accesorios de celular", price: 4990, stock: 2 },
  { id: 11, name: "Adaptador USB-C a HDMI", category: "Adaptadores", price: 14990, stock: 4 },
  { id: 12, name: "Cable HDMI 2 m", category: "Adaptadores", price: 7990, stock: 7 }
];

export default function DemoStore() {
  const [products, setProducts] = useState(sampleProducts);

  return (
    <StorePanel products={products} headingLevel="h1" onCheckout={cart => {
      const sold = new Map(cart.map(line => [line.productId, line.quantity]));
      setProducts(current => current.map(product => ({
        ...product,
        stock: product.stock - (sold.get(product.id) ?? 0)
      })));
      return true;
    }} />
  );
}
