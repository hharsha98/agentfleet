import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";

import { signIn } from "@/auth";
import { Wordmark } from "@/components/brand/logo";
import { GLOW_HOVER, HUE_GLOW } from "@/components/ui/glow";
import { DemoDoor } from "@/components/demo-door";
import { RoomLight } from "@/components/room-light";
import { HeroOrbital } from "@/components/landing/hero-orbital";
import { insidePath } from "@/lib/inside-path";
import { roomByHref } from "@/lib/rooms";
import { publicConfigFromEnv } from "@/lib/public-config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Come on in" };

// "System Architect" for /agents/system-architect, "Missions" for /missions...
// Home is the default landing, so it needs no sentence.
function destinationLabel(path: string): string | null {
  const clean = path.split(/[?#]/)[0];
  const agent = clean.match(/^\/agents\/([a-z0-9-]+)$/);
  if (agent)
    return agent[1]
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  const room = roomByHref(clean);
  return room && room.id !== "home" ? room.label : null;
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const params = await searchParams;
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const redirectTo = insidePath(params.callbackUrl, host);
  const { demoLogin, googleLogin } = publicConfigFromEnv();

  const target = destinationLabel(redirectTo);

  return (
    <>
      <RoomLight />
      <DemoDoor />
      <main className="mx-auto grid w-full max-w-[1240px] flex-1 items-center gap-8 px-6 py-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10 lg:px-12">
        <section aria-label="Your fleet" className="order-2 mx-auto w-full max-w-[560px] lg:order-1">
          <HeroOrbital />
        </section>

        <div className="order-1 mx-auto w-full max-w-md lg:order-2">
          <div className="rounded-2xl border border-white/[0.12] bg-[#15151c]/90 p-7 shadow-[0_30px_90px_-40px_color-mix(in_oklab,var(--accent)_70%,transparent)] sm:p-9">
            <Link href="/" className="mb-7 inline-block">
              <Wordmark />
            </Link>
            <h1 className="font-display text-[40px] font-normal leading-[1.05] tracking-[-0.015em] sm:text-[46px]">
              <span className="block">Your fleet is ready.</span>
              <span className="block text-[color-mix(in_oklab,var(--accent)_55%,white)]">Come on in.</span>
            </h1>
            {target ? (
              <p className="mt-3 text-sm text-foreground" role="status">
                You are on your way to {target}.
              </p>
            ) : null}
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {demoLogin
                ? "No account, no email. You share the demo with others."
                : "Sign in to run the fleet. Self-host for a private instance."}
            </p>

            <div className="mt-7 flex flex-col gap-3">
              {demoLogin && (
                <form
                  action={async () => {
                    "use server";
                    await signIn("demo", { redirectTo });
                  }}
                >
                  <button
                    type="submit"
                    className={`h-12 w-full cursor-pointer rounded-xl bg-accent px-4 text-base font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${HUE_GLOW.accent} ${GLOW_HOVER}`}
                  >
                    Try the demo
                  </button>
                </form>
              )}
              {googleLogin && (
                <form
                  action={async () => {
                    "use server";
                    await signIn("google", { redirectTo });
                  }}
                >
                  <button
                    type="submit"
                    className="h-12 w-full cursor-pointer rounded-xl border border-hairline px-4 text-sm font-medium text-foreground transition-colors duration-200 hover:bg-surface-2"
                  >
                    Continue with Google
                  </button>
                </form>
              )}
              {!demoLogin && !googleLogin && (
                <p className="text-sm text-muted">
                  Auth is not configured on this instance. Set <code className="font-mono text-xs">DEMO_LOGIN_ENABLED=1</code> for the
                  public demo door, or <code className="font-mono text-xs">AUTH_GOOGLE_ID</code> for Google OAuth. See{" "}
                  <a
                    href="https://github.com/hharsha98/agentfleet/blob/main/docs/DEPLOY.md"
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    docs/DEPLOY.md
                  </a>
                  .
                </p>
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
