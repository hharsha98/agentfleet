"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { Icon } from "@/components/landing/icons";
import { Button, Chip, LinkButton, Skeleton, useToast } from "@/components/kit";
import { EmptyRoom, Room, RoomHeader } from "@/components/room";
import { FleetStage } from "@/components/templates/fleet-stage";
import { TemplateCard, type InstallStatus } from "@/components/templates/template-card";
import { TemplateDrawer } from "@/components/templates/template-drawer";
import { categoryLabel, cleanTemplates, parseInstall, type Template } from "@/components/templates/meta";
import { apiFetch } from "@/lib/api";

const OFFLINE_NOTE =
  "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";
const BUSY_NOTE = "The service is busy. Try again in a minute.";
const IDLE: InstallStatus = { phase: "idle" };

export default function TemplatesPage() {
  const { toast } = useToast();
  const router = useRouter();
  // null = still loading, [] = loaded and empty.
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, InstallStatus>>({});
  // Agents whose slug matches a template slug were installed from it. Unknown until the agents list loads.
  const [ownedSlugs, setOwnedSlugs] = useState<Set<string> | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);

  const loadOwned = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/agents?limit=200");
      if (!res.ok) return;
      const data = await res.json().catch(() => []);
      const slugs = Array.isArray(data)
        ? data.map((a: { slug?: unknown }) => a?.slug).filter((s: unknown): s is string => typeof s === "string")
        : [];
      setOwnedSlugs(new Set(slugs));
    } catch {
      /* best effort: the install button still reports "already in your fleet" if it is */
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/templates");
      if (res.ok) {
        setError(null);
        setTemplates(cleanTemplates(await res.json().catch(() => [])));
        void loadOwned();
      } else {
        setError(res.status === 429 ? BUSY_NOTE : OFFLINE_NOTE);
      }
    } catch {
      setError(OFFLINE_NOTE);
    }
  }, [loadOwned]);

  useEffect(() => {
    // Fetch-on-mount idiom: state is only set after the awaited request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function statusFor(slug: string): InstallStatus {
    const own = status[slug];
    if (own && own.phase !== "idle") return own;
    if (ownedSlugs?.has(slug)) return { phase: "added", how: "already", agentSlug: slug };
    return IDLE;
  }

  /** Returns the address name of the agent, or null when it could not be added. */
  async function install(slug: string, quiet = false): Promise<string | null> {
    setStatus((s) => ({ ...s, [slug]: { phase: "busy" } }));
    const name = templates?.find((t) => t.slug === slug)?.name ?? "Template";
    try {
      const res = await apiFetch(`/api/v1/templates/${encodeURIComponent(slug)}/install`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      const outcome = parseInstall(res.status, body, slug);
      if (outcome.kind === "ok") {
        setStatus((s) => ({ ...s, [slug]: { phase: "added", how: "new", agentSlug: outcome.agentSlug } }));
        if (quiet) return outcome.agentSlug;
        toast({
          title: "Added to your fleet",
          description: name,
          tone: "success",
          action: { label: "Open it", href: `/agents/${outcome.agentSlug}` },
        });
        void loadOwned();
        return outcome.agentSlug;
      } else if (outcome.kind === "exists") {
        setStatus((s) => ({ ...s, [slug]: { phase: "added", how: "already", agentSlug: outcome.agentSlug } }));
        if (quiet) return outcome.agentSlug;
        toast({
          title: "Already in your fleet",
          description: name,
          tone: "info",
          action: { label: "Open it", href: `/agents/${outcome.agentSlug}` },
        });
        return outcome.agentSlug;
      } else {
        setStatus((s) => ({ ...s, [slug]: { phase: "error", message: outcome.message } }));
      }
    } catch {
      setStatus((s) => ({
        ...s,
        [slug]: { phase: "error", message: "Could not reach the server. Check your connection and try again." },
      }));
    }
    return null;
  }

  /** One click from a sample job to the agent with that job filled in. */
  async function tryTask(slug: string, task: string) {
    const now = statusFor(slug);
    const agentSlug = now.phase === "added" ? (now.agentSlug ?? slug) : await install(slug, true);
    if (agentSlug) router.push(`/agents/${encodeURIComponent(agentSlug)}?prompt=${encodeURIComponent(task)}`);
  }

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of templates ?? []) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    return [...counts.entries()];
  }, [templates]);

  const shown = (templates ?? []).filter((t) => category === "all" || t.category === category);
  const previewed = templates?.find((t) => t.slug === previewSlug) ?? null;
  const inFleet = (templates ?? []).filter((t) => statusFor(t.slug).phase === "added").length;
  const allAdded = templates !== null && templates.length > 0 && inFleet === templates.length;

  return (
    <Room id="templates">
      <RoomHeader
        lead={
          allAdded
            ? "All of them are in your fleet. Press Try this on any card to give it a first job, or open one to change it until it is yours."
            : "Six ready-made agents, each good at one job. Add one to your fleet, then change it until it is yours."
        }
        actions={
          <LinkButton href="/agents?new=1" variant="secondary" icon="plus">
            Or build your own
          </LinkButton>
        }
        tour={{
          id: "templates",
          steps: [
            { target: "shelf", title: "The shelf", body: "Each card is one ready-made agent. Open its box to see what it does." },
            { target: "shelf", title: "Add it", body: "One click copies it into your fleet. The original never changes." },
          ],
        }}
      >
        {templates === null || templates.length > 0 ? (
          <FleetStage templates={templates ?? []} statusFor={statusFor} onOpen={setPreviewSlug} />
        ) : null}
      </RoomHeader>

      <div data-tour="shelf" className="mt-14">
        {templates === null && !error ? (
          <div aria-busy="true" className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[360px] w-full rounded-3xl" />
            ))}
          </div>
        ) : templates === null ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-hue-red/35 bg-hue-red/10 p-5">
            <p className="flex items-start gap-2 text-sm text-danger-soft">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => {
                setError(null);
                void load();
              }}>
              Try again
            </Button>
          </div>
        ) : templates.length === 0 ? (
          <EmptyRoom
            picture="templates"
            title="The shelf is empty for now"
            body="You can still build an agent yourself: a name, a few words about the job and a few tools."
            action={<LinkButton href="/agents?new=1" icon="plus">Build an agent</LinkButton>}
          />
        ) : (
          <>
            {categories.length > 1 && templates.length > 6 ? (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div role="group" aria-label="Filter by job" className="flex flex-wrap gap-2">
                  <Chip selected={category === "all"} onClick={() => setCategory("all")}>
                    All <span className="tabular-nums">{templates.length}</span>
                  </Chip>
                  {categories.map(([c, n]) => (
                    <Chip key={c} selected={category === c} onClick={() => setCategory(c)}>
                      {categoryLabel(c)} <span className="tabular-nums">{n}</span>
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}
            {ownedSlugs !== null || inFleet > 0 ? (
              <p className="mb-5 text-[13px] text-muted" aria-live="polite">
                <span className="tabular-nums">{inFleet}</span> of <span className="tabular-nums">{templates.length}</span> in your fleet
              </p>
            ) : null}
            <ul className="grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((t) => (
                <TemplateCard
                  key={t.slug}
                  template={t}
                  status={statusFor(t.slug)}
                  onInstall={(slug) => void install(slug)}
                  onOpen={setPreviewSlug}
                  onTry={(slug, task) => void tryTask(slug, task)}
                  allAdded={allAdded}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      <TemplateDrawer
        template={previewed}
        status={previewed ? statusFor(previewed.slug) : IDLE}
        onClose={() => setPreviewSlug(null)}
        onInstall={(slug) => void install(slug)}
        onTry={(slug, task) => void tryTask(slug, task)}
      />
    </Room>
  );
}
