import { LabClient } from "@/components/lab/lab-client";
import { roomMetadata } from "@/lib/room-metadata";

export const metadata = roomMetadata("lab");

export default function LabPage() {
  return <LabClient />;
}
