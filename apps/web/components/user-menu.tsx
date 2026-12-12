import Link from "next/link";

import { auth, signOut } from "@/auth";

export async function UserMenu() {
  const session = await auth();

  if (!session?.user) {
    return (
      <Link
        href="/signin"
        className="cursor-pointer rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90"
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
      {/* Hidden below sm: on a 375 px phone the name pushed the header
          ~40 px past the screen edge, and the Menu trigger slid under it. */}
      <span className="hidden text-sm text-muted sm:inline">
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
