import type { ReactNode } from "react";

import { roomMetadata } from "@/lib/room-metadata";

// The page itself runs in the browser, so its tab title is set here.
export const metadata = roomMetadata("automations");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
