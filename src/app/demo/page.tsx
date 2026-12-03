import type { Metadata } from "next";
import DemoStore from "./DemoStore";

export const metadata: Metadata = {
  title: "Vitrina de demostración | Doctor PC",
  description: "Vista de presentación con catálogo y compras simuladas.",
  robots: { index: false, follow: false }
};

const businessDetails = [
  ["Dirección", "Pendiente de confirmar"],
  ["Horario", "Pendiente de confirmar"],
  ["WhatsApp", "Pendiente de confirmar"]
];

export default function DemoPage() {
  return (
    <main className="pc-shop-preview">
      <div className="pc-shop-preview-inner">
        <div className="pc-shop-preview-header">
          <strong className="pc-shop-wordmark">DOCTOR <span>PC</span></strong>
          <small>Presentación con datos de muestra</small>
        </div>
        <DemoStore />
        <section className="pc-shop-business" aria-labelledby="atencion-titulo">
          <h2 id="atencion-titulo">Atención y servicio técnico</h2>
          <dl>
            {businessDetails.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </main>
  );
}
