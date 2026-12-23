"use client";

import { useEffect } from "react";

import { Lost } from "@/components/lost";
import { RoomLight } from "@/components/room-light";
import { HUE_CLASS } from "@/lib/rooms";

/** A room that crashed. The navigation above keeps working. */
export default function RoomError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className={`${HUE_CLASS.accent} mx-auto w-full max-w-[1240px] flex-1 px-4 pb-24 pt-10 sm:px-6 lg:px-8 lg:pt-16`}>
      <RoomLight />
      <Lost
        broken
        onRetry={retry}
        title="Something broke in this room."
        soft="The others are fine."
        lead="It is not your fault, and nothing you saved is lost. Try again, or carry on in another room."
      />
    </main>
  );
}
