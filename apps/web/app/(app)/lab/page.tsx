import type { Metadata } from "next";

import { LabClient } from "@/components/lab/lab-client";

export const metadata: Metadata = {
  title: "Self-Improving Lab | Agent Fleet",
};

export default function LabPage() {
  return <LabClient />;
}
