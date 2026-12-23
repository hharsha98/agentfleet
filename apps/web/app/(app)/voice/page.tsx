import { VoiceRoom } from "@/components/voice/voice-room";
import { roomMetadata } from "@/lib/room-metadata";

export const metadata = roomMetadata("voice");

export default function VoicePage() {
  return <VoiceRoom />;
}
