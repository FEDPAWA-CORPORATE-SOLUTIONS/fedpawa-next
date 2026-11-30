// Page de test — variantes du composant de saisie de message
// Accessible sur /test pour diagnostiquer le problème d'orientation RTL

import type { Metadata } from "next";
import { MailComposeVariants } from "@/components/test/MailComposeVariants";

export const metadata: Metadata = {
  title: "Test — Orientation d'écriture | FEDPAWA",
  description: "Page de diagnostic pour tester les variantes du composant de saisie de mail",
  robots: { index: false, follow: false },
};

export default function TestPage() {
  return <MailComposeVariants />;
}
