import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Doctor PC",
  description: "Sistema de gestion comercial y servicio tecnico Doctor PC Quillota."
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-CL">
      <body>{children}</body>
    </html>
  );
}