"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { Icon } from "@/components/landing/icons";
import { Button, Chip, Skeleton, useToast } from "@/components/kit";
import { PageHeader } from "@/components/page-header";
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

  async function install(slug: string) {
    setStatus((s) => ({ ...s, [slug]: { phase: "busy" } }));
    const name = templates?.find((t) => t.slug === slug)?.name ?? "Template";
    try {
      const res = await apiFetch(`/api/v1/templates/${encodeURIComponent(slug)}/install`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      const outcome = parseInstall(res.status, body, slug);
      if (outcome.kind === "ok") {
        setStatus((s) => ({ ...s, [slug]: { phase: "added", how: "new", agentSlug: outcome.agentSlug } }));
        toast({
          title: "Added to your fleet",
          description: name,
          tone: "success",
          action: { label: "Open studio", href: `/agents/${outcome.agentSlug}` },
        });
        void loadOwned();
      } else if (outcome.kind === "exists") {
        setStatus((s) => ({ ...s, [slug]: { phase: "added", how: "already", agentSlug: outcome.agentSlug } }));
        toast({
          title: "Already in your fleet",
          description: name,
          tone: "info",
          action: { label: "Open studio", href: `/agents/${outcome.agentSlug}` },
        });
      } else {
        setStatus((s) => ({ ...s, [slug]: { phase: "error", message: outcome.message } }));
      }
    } catch {
      setStatus((s) => ({
        ...s,
        [slug]: { phase: "error", message: "Could not reach the server. Check your connection and try again." },
      }));
    }
  }

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of templates ?? []) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    return [...counts.entries()];
  }, [templates]);

  const shown = (templates ?? []).filter((t) => category === "all" || t.category === category);
  const previewed = templates?.find((t) => t.slug === previewSlug) ?? null;
  const inFleet = (templates ?? []).filter((t) => statusFor(t.slug).phase === "added").length;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="sparkle" />}
        hue="green"
        title="Template gallery"
        description="Starter agents you can add to your fleet in one click, then change into your own."
      />

      <Panel
        title="Pick a starter"
        description="Install makes a copy that is yours to edit. The template itself never changes."
        className="mt-6"
        delay={40}
        hue="green"
      >
        {templates === null && !error ? (
          <div aria-busy="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-56 w-full rounded-xl" />
            ))}
          </div>
        ) : templates === null ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4">
            <p className="flex items-start gap-2 text-sm text-danger-soft">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => {
                setError(null);
                void load();
              }}>
              Retry
            </Button>
          </div>
        ) : templates.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-10 text-center">
            <p className="text-sm font-semibold">No templates available</p>
            <p className="max-w-sm text-[13px] text-muted">
              The gallery is empty right now. You can still build an agent yourself: a name, a prompt and a few tools.
            </p>
            <Link href="/agents" className="mt-1 text-sm font-medium text-[var(--accent-soft)] hover:underline">
              Build an agent from scratch
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
                <Chip selected={category === "all"} onClick={() => setCategory("all")}>
                  All <span className="tabular-nums">{templates.length}</span>
                </Chip>
                {categories.map(([c, n]) => (
                  <Chip key={c} selected={category === c} onClick={() => setCategory(c)}>
                    {categoryLabel(c)} <span className="tabular-nums">{n}</span>
                  </Chip>
                ))}
              </div>
              {ownedSlugs !== null || inFleet > 0 ? (
                <p className="text-[13px] text-muted" aria-live="polite">
                  <span className="tabular-nums">{inFleet}</span> of <span className="tabular-nums">{templates.length}</span>{" "}
                  in your fleet
                </p>
              ) : null}
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((t) => (
                <TemplateCard
                  key={t.slug}
                  template={t}
                  status={statusFor(t.slug)}
                  onInstall={(slug) => void install(slug)}
                  onPreview={setPreviewSlug}
                />
              ))}
            </ul>
          </>
        )}
      </Panel>

      <TemplateDrawer
        template={previewed}
        status={previewed ? statusFor(previewed.slug) : IDLE}
        onClose={() => setPreviewSlug(null)}
        onInstall={(slug) => void install(slug)}
      />
    </main>
  );
}
