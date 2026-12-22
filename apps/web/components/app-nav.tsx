"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { Wordmark } from "@/components/brand/logo";
import { ExploreMenu, PhoneMenu } from "@/components/room";
import { GLOW_HOVER, HUE_TONE } from "@/components/ui/glow";
import { OVERFLOW_NAV_ITEMS, PRIMARY_NAV_ITEMS } from "@/lib/app-nav-items";
import { roomByHref } from "@/lib/rooms";
import { rememberRoom } from "@/lib/trail";

// Shared top nav for every app-shell page (chat, documents, missions, …).
// Mounted once by app/(app)/layout.tsx — NOT re-declared per page — so this
// is the single source of truth for the app-shell header idiom (sticky,
// backdrop-blur, hairline border) that matches the landing page's header.
//
// The destinations come from lib/rooms.ts. The row shows the seven everyday
// rooms; "Explore" opens a wide panel with every room, grouped, with a live
// picture of the one you point at. Phones get one "Menu" button and a sheet.
type NavItem = { href: string; label: string };

const PRIMARY_ITEMS: readonly NavItem[] = PRIMARY_NAV_ITEMS;
const OVERFLOW_ITEMS: readonly NavItem[] = OVERFLOW_NAV_ITEMS;

// Opens the existing global CommandPalette (mounted once in the root
// layout) by dispatching the exact same synthetic keydown it already
// listens for on `window` — the palette owns all open/close/query state,
// so this is the smallest correct integration: no new event channel, no
// prop drilling, no duplicated shortcut logic.
function openCommandPalette() {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
  );
}

function pathMatches(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// One destination in the always-visible row. The active underline is an
// absolutely-positioned line that lands on the header's own bottom border
// (-bottom-[13px] = the header's py-3 plus its 1px border), in the colour of
// the room the visitor is in (--room-light follows <html data-room>).
function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`kit-t kit-focus relative shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1.5 ${
        active ? "text-foreground" : "text-muted hover:text-foreground"
      }`}
    >
      {item.label}
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2 -bottom-[13px] h-[2px] rounded-full"
          style={{
            background: "var(--room-light)",
            boxShadow: "0 0 12px 1px color-mix(in oklab, var(--room-light) 70%, transparent)",
          }}
        />
      )}
    </Link>
  );
}

export function AppNav({ userMenu }: { userMenu?: ReactNode }) {
  const pathname = usePathname();

  // Home lights up the rooms this visitor has been in.
  useEffect(() => {
    const room = roomByHref(pathname);
    if (room) rememberRoom(room.id);
  }, [pathname]);

  // If the page you are ON lives behind "Explore", it gets promoted into the
  // visible row. Hiding the user's own location behind a closed menu is the
  // one thing an overflow pattern must never do — you'd be on /usage with
  // nothing on screen saying so. It is added rather than duplicated, so there
  // is exactly one aria-current="page" in the header.
  const promoted = OVERFLOW_ITEMS.find((item) => pathMatches(pathname, item.href));
  const primaryItems = promoted ? [...PRIMARY_ITEMS, promoted] : PRIMARY_ITEMS;

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-background/70 backdrop-blur">
      <div className="flex items-center gap-3 px-4 py-3 sm:gap-5 sm:px-6">
        {/* The wordmark is the one true logo in the app shell, so it gets
            the accent hover bloom. The glow sits on this wrapper span, never
            on the <Link> itself: a link is focusable, and .af-glow-* is
            unlayered CSS that beats Tailwind's box-shadow-based ring-*
            utilities — putting it on the anchor would pre-emptively break
            any focus ring added there later. The span is inline-flex +
            shrink-0 so it occupies exactly the box the Link used to. */}
        <span className={`inline-flex shrink-0 rounded-md ${HUE_TONE.accent} ${GLOW_HOVER}`}>
          <Link
            href="/"
            className="cursor-pointer transition-opacity duration-200 hover:opacity-80"
          >
            <Wordmark />
          </Link>
        </span>

        {/* Phones and tablets: one button, one full-height sheet with every
            room. e2e smoke.spec.ts asserts the sheet's destinations. */}
        <div className="flex min-w-0 flex-1 items-center text-[13px] lg:hidden">
          <PhoneMenu pathname={pathname} onSearch={openCommandPalette} />
        </div>
        <div className="hidden min-w-0 flex-1 items-center gap-1 lg:flex">
          {/* pb-[13px] -mb-[13px]: the active link's underline sits 13px
              below the links (on the header border). Padding gives it room
              inside this scroll box, so overflow-x-auto never grows a
              vertical scrollbar; the negative margin keeps the layout put. */}
          <nav
            aria-label="Primary"
            className="-mb-[13px] flex min-w-0 items-center gap-1 overflow-x-auto pb-[13px] text-[13px]"
          >
            {primaryItems.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                active={pathMatches(pathname, item.href)}
              />
            ))}
          </nav>
          <div className="text-[13px]">
            <ExploreMenu pathname={pathname} onSearch={openCommandPalette} />
          </div>
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className="kit-t kit-focus hidden shrink-0 cursor-pointer items-center gap-1 rounded-full border border-hairline px-2.5 py-1 font-mono text-xs text-muted hover:border-white/30 hover:text-foreground sm:inline-flex"
        >
          <span aria-hidden="true">⌘</span>
          <span>K</span>
        </button>

        <div className="shrink-0">{userMenu}</div>
      </div>
    </header>
  );
}
