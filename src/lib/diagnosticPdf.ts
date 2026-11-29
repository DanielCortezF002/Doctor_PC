import type { ServiceOrder } from "./service";

const money = (value: number) =>
  "$" + new Intl.NumberFormat("es-CL").format(value);

function hexText(value: string): string {
  return Array.from(value.normalize("NFC"))
    .map(char => {
      const code = char.codePointAt(0) ?? 63;
      return (code >= 32 && code <= 255 ? code : 63)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")
    .toUpperCase();
}

function wrap(value: string, width = 74): string[] {
  return value.split(/\r?\n/).flatMap(paragraph => {
    const words = paragraph.trim().split(/\s+/);
    const lines: string[] = [];
    let current = "";

    for (const word of words) {
      if (word.length > width) {
        if (current) lines.push(current);
        current = "";

        for (let i = 0; i < word.length; i += width) {
          lines.push(word.slice(i, i + width));
        }
        continue;
      }

      const next = current ? `${current} ${word}` : word;

      if (next.length > width) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }

    if (current || !lines.length) lines.push(current);

    return lines;
  });
}

export function getOrderCode(id: number): string {
  return `OT-${String(id).padStart(4, "0")}`;
}

export function buildDiagnosticPdf(
  order: ServiceOrder
): string {

  if (!order.diagnosis?.trim() ||
      !order.solution?.trim() ||
      order.totalQuote === undefined) {
    throw new Error("La orden no tiene un diagnostico emitido");
  }

  const lines = [
    `Orden: ${getOrderCode(order.id)}`,
    `Estado: ${order.status}`,
    "",
    "01. DATOS DEL CLIENTE Y EQUIPO",
    `Cliente: ${order.client}`,
    `Contacto: ${order.phone || "No registrado"}`,
    `Equipo: ${order.device}`,
    `Serie: ${order.serial || "No registrada"}`,
    `Accesorios: ${order.accessories || "No registrados"}`,
    `Recepcion: ${order.createdAt || "Sin registro previo"}`,
    "",
    "02. FALLA REPORTADA",
    order.issue,
    "",
    "03. DIAGNOSTICO TECNICO",
    order.diagnosis,
    "",
    "04. SOLUCION PROPUESTA",
    order.solution,
    "",
    "05. PRESUPUESTO",
    `Repuestos e insumos: ${money(order.partsCost ?? 0)}`,
    `Mano de obra: ${money(order.laborPrice ?? 0)}`,
    `TOTAL PRESUPUESTO: ${money(order.totalQuote)}`,
    "",
    "Documento de demostracion.",
    "No constituye boleta ni comprobante de pago."
  ].flatMap(line => wrap(line));

  const pages: string[][] = [];

  for (let i = 0; i < lines.length; i += 38) {
    pages.push(lines.slice(i, i + 38));
  }

  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  ];

  const pageIds: number[] = [];

  pages.forEach((page, index) => {

    const commands = [
      "0.72 0.08 0.12 rg",
      "48 788 499 4 re f",
      `BT /F2 24 Tf 48 750 Td <${hexText("DOCTOR PC")}> Tj ET`,
      "0.15 0.15 0.15 rg",
      `BT /F2 14 Tf 48 725 Td <${hexText("Informe de diagnóstico técnico")}> Tj ET`,
      "BT /F1 10 Tf"
    ];

    page.forEach((line, i) => {
      const y = 690 - i * 16;

      commands.push(
        `1 0 0 1 48 ${y} Tm <${hexText(line)}> Tj`
      );
    });

    commands.push(
      "ET",
      "0.5 0.5 0.5 rg",
      "48 65 499 1 re f",
      `BT /F1 9 Tf 48 48 Td <${hexText("Doctor PC | Quillota, Chile | DEMO")}> Tj ET`,
      `BT /F1 9 Tf 455 48 Td <${hexText(`${index + 1} / ${pages.length}`)}> Tj ET`
    );

    const stream = commands.join("\n") + "\n";
    const pageId = objects.length + 1;
    const contentId = pageId + 1;

    pageIds.push(pageId);

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}endstream`
    );
  });

  objects[1] =
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xref = pdf.length;

  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += "0000000000 65535 f \n";

  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xref}\n%%EOF\n`;

  return pdf;
}

export function downloadDiagnosticPdf(
  order: ServiceOrder
): void {
  const pdf = buildDiagnosticPdf(order);

  const blob = new Blob([pdf], {
    type: "application/pdf"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `DoctorPC-Diagnostico-${getOrderCode(order.id)}.pdf`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}