import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgendaMax",
  description: "Tu tiempo, organizado. Reservas para todos los negocios."
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
