import type { Metadata } from "next";
import TestVideos from "@/components/TestVideos";

export const metadata: Metadata = { title: "IRIS test videos · SignChef", robots: { index: false } };

export default function TestVideosPage() {
  return <TestVideos />;
}
