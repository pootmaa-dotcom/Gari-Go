import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gari Go | جاري جو",
  description: "اطلب من محلات سوهاج والمنشأة — Order from Sohag and El Manshaa merchants",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
