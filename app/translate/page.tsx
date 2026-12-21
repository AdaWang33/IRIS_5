import type { Metadata } from "next";
import Translate from "@/components/Translate";

export const metadata: Metadata = { title: "IRIS translation test · SignChef", robots: { index: false } };

export default function TranslatePage() {
  return <Translate />;
}
