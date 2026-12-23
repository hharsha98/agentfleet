import type { Metadata } from "next";
import Link from "next/link";

import { Wordmark } from "@/components/brand/logo";
import { DemoDoor } from "@/components/demo-door";
import { Lost } from "@/components/lost";
import { RoomLight } from "@/components/room-light";
import { HUE_CLASS } from "@/lib/rooms";

export const metadata: Metadata = { title: "Page not found | AgentFleet" };

/** Any address that no page answers to. */
export default function NotFound() {
  return (
    <>
      <RoomLight />
      <DemoDoor />
      <header className="mx-auto w-full max-w-[1240px] px-4 pt-7 sm:px-6 lg:px-8">
        <Link href="/" className="inline-block">
          <Wordmark />
        </Link>
      </header>
      <main className={`${HUE_CLASS.accent} mx-auto w-full max-w-[1240px] flex-1 px-4 pb-24 pt-10 sm:px-6 lg:px-8 lg:pt-16`}>
        <Lost
          title="This page does not exist."
          soft="Plenty of others do."
          lead="The address may be old or mistyped. Press a tile to open that room, or start again from the front page."
          actions={[{ label: "Go to the front page", href: "/" }]}
        />
      </main>
    </>
  );
}
