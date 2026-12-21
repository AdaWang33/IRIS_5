import type { Metadata } from "next";
import Spike from "@/components/Spike";

export const metadata: Metadata = { title: "SignChef spike tests", robots: { index: false } };

export default function SpikePage() {
  return <Spike />;
}
