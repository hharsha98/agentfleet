import Link from "next/link";

import { auth, signOut } from "@/auth";

export async function UserMenu() {
  const session = await auth();

  if (!session?.user) {
    return (
      <Link
        href="/signin"
        className="cursor-pointer rounded-md border border-hairline px-4 py-1.5 text-sm font-medium text-foreground/90 transition-colors duration-200 hover:bg-white/[0.06] hover:text-foreground"
      >
        Sign in
      </Link>
    );
  }

  return (
    <form
      action={async () => {
        "use server";
        await signOut();
      }}
      className="flex items-center gap-3"
    >
      {/* Hidden on phones, where it pushed the header past the screen edge,
          and again from lg to xl: there the row of rooms needs the space, or
          the room you are in ("Automations") is cut in half. */}
      <span className="hidden text-sm text-muted sm:inline lg:hidden xl:inline">
        {session.user.name ?? session.user.email}
      </span>
      <button
        type="submit"
        className="cursor-pointer rounded-md border border-hairline px-3 py-1.5 text-sm text-muted transition-colors duration-200 hover:text-foreground"
      >
        Sign out
      </button>
    </form>
  );
}
