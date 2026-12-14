import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "RPU-1 Reliant",
  description:
    "Test history and specifications of RPU-1 Reliant, RPI's first liquid bipropellant rocket engine, which RXPI undergraduates designed for kerosene and nitrous oxide at a 300 psi chamber pressure.",
};

export default function ReliantLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
