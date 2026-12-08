import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aestilibrum",
  description: "Wycena książek i zarządzanie księgozbiorem.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl">
      <body className="antialiased">{children}</body>
    </html>
  );
}
