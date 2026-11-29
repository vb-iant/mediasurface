"use client";

/**
 * The client-facing report: four tabs (Overview, Issues, Pages, Page speed)
 * over one PublishedReport snapshot, plus a picker for the client's earlier
 * reports (?report=<id>; the page loads the chosen one). Read-only.
 */

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PublishedFinding, PublishedPage, PublishedReport, PublishedSection } from "@/lib/seo/report/publish";

type Tab = "overview" | "issues" | "pages" | "speed";
type Sev = "error" | "warning" | "info";
type Rating = "good" | "ni" | "poor";

const SEV_LABEL: Record<Sev, string> = { error: "Error", warning: "Warning", info: "Notice" };
const SEV_PILL: Record<Sev, string> = {
  error: "bg-red-50 text-red-800 ring-red-200",
  warning: "bg-amber-50 text-amber-900 ring-amber-200",
  info: "bg-sky-50 text-sky-900 ring-sky-200",
};
const RATING_TEXT: Record<Rating, string> = { good: "text-emerald-700", ni: "text-amber-700", poor: "text-red-700" };
const RATING_LABEL: Record<Rating, string> = { good: "Good", ni: "Needs improvement", poor: "Poor" };

const card = "rounded-xl border border-[var(--vb-hairline)] bg-white p-5 shadow-sm";
const h2 = "text-lg font-bold text-[var(--vb-primary)]";
const display = { fontFamily: "var(--vb-display)" } as const;
const label = "text-xs font-semibold uppercase tracking-wide text-[var(--vb-muted)]";
const linkCls = "text-[var(--vb-primary)] underline decoration-[var(--vb-accent)] underline-offset-2 hover:decoration-2";

const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—");
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** Path + query for display; full URL on hover. */
function shortUrl(url: string, origin: string): string {
  try {
    const u = new URL(url);
    const o = new URL(origin);
    if (u.host === o.host) return `${u.pathname}${u.search}` || "/";
    return url.replace(/^https?:\/\//, "");
  } catch {
    return url;
  }
}

function Pill({ sev }: { sev: Sev }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${SEV_PILL[sev]}`}>{SEV_LABEL[sev]}</span>;
}

function Tile({ value, caption, tone }: { value: string; caption: string; tone?: string }) {
  return (
    <div className={`${card} p-4`}>
      <div className={`text-2xl font-bold ${tone ?? "text-[var(--vb-primary)]"}`} style={display}>
        {value}
      </div>
      <div className="mt-1 text-sm text-[var(--vb-muted)]">{caption}</div>
    </div>
  );
}

function UrlLink({ url, origin }: { url: string; origin: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" title={url} className={`${linkCls} break-all`}>
      {shortUrl(url, origin)}
    </a>
  );
}

// ------------------------------------------------------------ Overview

function Overview({ report, findingById, goToIssue }: { report: PublishedReport; findingById: Map<string, PublishedFinding>; goToIssue: (id: string) => void }) {
  const t = report.totals;
  const top = report.topIssues.map((id) => findingById.get(id)).filter((f): f is PublishedFinding => !!f);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Tile value={t.errors.toLocaleString("en-GB")} caption="Errors" tone={t.errors ? "text-red-700" : undefined} />
        <Tile value={t.warnings.toLocaleString("en-GB")} caption="Warnings" tone={t.warnings ? "text-amber-700" : undefined} />
        <Tile value={t.notices.toLocaleString("en-GB")} caption="Notices" />
        <Tile value={t.brokenLinks.toLocaleString("en-GB")} caption="Broken links" tone={t.brokenLinks ? "text-red-700" : undefined} />
        <Tile value={t.pagesCrawled.toLocaleString("en-GB")} caption={`Pages checked (${t.okPages.toLocaleString("en-GB")} OK)`} />
      </div>

      <section className={card}>
        <h2 className={h2} style={display}>
          Fix these first
        </h2>
        {top.length ? (
          <ol className="mt-3 divide-y divide-[var(--vb-hairline)]">
            {top.map((f, i) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="w-5 text-sm font-bold text-[var(--vb-muted)]">{i + 1}.</span>
                <Pill sev={f.severity} />
                <button type="button" onClick={() => goToIssue(f.id)} className={`${linkCls} min-w-0 text-left font-semibold`}>
                  {f.title}
                </button>
                <span className="text-sm text-[var(--vb-muted)]">{f.count ? plural(f.count, "page") : "Site-wide"}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[15px] text-[var(--vb-muted)]">No errors or warnings were found.</p>
        )}
      </section>

      <section>
        <h2 className={`${h2} mb-3`} style={display}>
          By area
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {report.sections.map((s) => (
            <SectionCard key={s.id} section={s} />
          ))}
        </div>
      </section>

      <AboutAudit report={report} />
    </div>
  );
}

function SectionCard({ section: s }: { section: PublishedSection }) {
  const skipped = s.status === "skipped";
  return (
    <div className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold text-[var(--vb-primary)]" style={display}>
          {s.title}
        </h3>
        <div className="flex gap-1.5 text-xs">
          {skipped ? <span className="text-[var(--vb-muted)]">Not checked</span> : null}
          {(["error", "warning", "info"] as Sev[]).map((sev) =>
            s.counts[sev] ? (
              <span key={sev} className={`rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset ${SEV_PILL[sev]}`}>
                {s.counts[sev]} {SEV_LABEL[sev].toLowerCase()}
                {s.counts[sev] === 1 ? "" : "s"}
              </span>
            ) : null
          )}
          {!skipped && !s.counts.error && !s.counts.warning && !s.counts.info ? <span className="font-semibold text-emerald-700">No issues</span> : null}
        </div>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--vb-muted)]">{s.blurb}</p>
      {s.metrics.length ? (
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {s.metrics.map((m) => (
            <div key={m.label} className="flex gap-1.5">
              <dt className="text-[var(--vb-muted)]">{m.label}</dt>
              <dd className={`font-semibold ${m.tone === "bad" ? "text-red-700" : m.tone === "warn" ? "text-amber-700" : m.tone === "good" ? "text-emerald-700" : ""}`}>{m.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function AboutAudit({ report }: { report: PublishedReport }) {
  return (
    <section className={card}>
      <h2 className={h2} style={display}>
        About this audit
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className={label}>Site</dt>
          <dd className="mt-0.5 break-all">{report.site.startUrl}</dd>
        </div>
        <div>
          <dt className={label}>Run</dt>
          <dd className="mt-0.5">
            {fmtDate(report.audit.startedAt)} · took {report.audit.durationText} · page limit {report.audit.pageLimit.toLocaleString("en-GB")}
          </dd>
        </div>
      </dl>
      {report.coverage.length ? (
        <ul className="mt-4 space-y-2 text-sm leading-relaxed">
          {report.coverage.map((c) => (
            <li key={c.title}>
              <span className="font-semibold">{c.title}:</span> {c.line}
              {c.caveat ? <span className="text-[var(--vb-muted)]"> {c.caveat}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {report.method.length ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-[var(--vb-primary)]">How the audit works</summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-[var(--vb-muted)]">
            {report.method.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------ Issues

const ITEMS_STEP = 50;

function FindingCard({ f, origin, open, onToggle }: { f: PublishedFinding; origin: string; open: boolean; onToggle: () => void }) {
  const [shown, setShown] = useState(ITEMS_STEP);
  return (
    <div id={`issue-${f.id}`} className={`scroll-mt-24 rounded-lg border bg-white ${open ? "border-[var(--vb-accent)]" : "border-[var(--vb-hairline)]"}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left">
        <Pill sev={f.severity} />
        <span className="min-w-0 flex-1 font-semibold">{f.title}</span>
        <span className="text-sm text-[var(--vb-muted)]">{f.count ? plural(f.count, "page") : "Site-wide"}</span>
        <span aria-hidden className={`text-[var(--vb-muted)] transition-transform ${open ? "rotate-90" : ""}`}>
          ›
        </span>
      </button>
      {open ? (
        <div className="space-y-4 border-t border-[var(--vb-hairline)] px-4 py-4 text-[15px] leading-relaxed">
          <p>{f.description}</p>
          {f.caveat ? <p className="text-sm text-[var(--vb-muted)]">{f.caveat}</p> : null}
          {f.why || f.how ? (
            <div className="grid gap-4 rounded-lg bg-[var(--vb-panel)] p-4 sm:grid-cols-2">
              {f.why ? (
                <div className="min-w-0">
                  <div className={label}>Why it matters</div>
                  <p className="mt-1 text-sm">{f.why}</p>
                </div>
              ) : null}
              {f.how ? (
                <div className="min-w-0">
                  <div className={label}>How to fix</div>
                  <p className="mt-1 text-sm">{f.how}</p>
                </div>
              ) : null}
            </div>
          ) : null}
          {f.guideUrl ? (
            <a href={f.guideUrl} target="_blank" rel="noopener noreferrer" className={`${linkCls} text-sm`}>
              Read more in the guide
            </a>
          ) : null}
          {f.items.length ? (
            <div>
              <div className={label}>Affected {f.items.length === 1 ? "page" : `pages (${f.items.length.toLocaleString("en-GB")})`}</div>
              <ul className="mt-2 divide-y divide-[var(--vb-hairline)] text-sm">
                {f.items.slice(0, shown).map((it) => (
                  <li key={it.url} className="py-2">
                    <UrlLink url={it.url} origin={origin} />
                    {it.note ? <div className="mt-0.5 text-[var(--vb-muted)]">{it.note}</div> : null}
                    {it.sources?.length ? (
                      <div className="mt-1 text-[var(--vb-muted)]">
                        Linked from{it.sourceCount ? ` ${it.sourceCount.toLocaleString("en-GB")} pages, including` : ""}:
                        <ul className="mt-0.5 space-y-0.5 pl-4">
                          {it.sources.map((s, i) => (
                            <li key={i} className="break-all">
                              <UrlLink url={s.page} origin={origin} />
                              {s.text ? <span> (“{s.text}”)</span> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {f.items.length > shown ? (
                <button type="button" onClick={() => setShown((n) => n + ITEMS_STEP * 4)} className={`${linkCls} mt-2 text-sm`}>
                  Show more ({(f.items.length - shown).toLocaleString("en-GB")} left)
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Issues({ report, open, setOpen }: { report: PublishedReport; open: Set<string>; setOpen: (fn: (s: Set<string>) => Set<string>) => void }) {
  const [sev, setSev] = useState<Sev | "all">("all");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const sections = report.sections
    .map((s) => ({
      ...s,
      findings: s.findings.filter((f) => (sev === "all" || f.severity === sev) && (!needle || f.title.toLowerCase().includes(needle) || f.items.some((i) => i.url.toLowerCase().includes(needle)))),
    }))
    .filter((s) => s.findings.length);
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const counts = { all: report.totals.errors + report.totals.warnings + report.totals.notices, error: report.totals.errors, warning: report.totals.warnings, info: report.totals.notices };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "error", "warning", "info"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setSev(k)}
            aria-pressed={sev === k}
            className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${sev === k ? "bg-[var(--vb-primary)] text-white ring-[var(--vb-primary)]" : "bg-white text-[var(--vb-text)] ring-[var(--vb-hairline)] hover:ring-[var(--vb-accent)]"}`}
          >
            {k === "all" ? "All" : `${SEV_LABEL[k]}s`} ({counts[k].toLocaleString("en-GB")})
          </button>
        ))}
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search issues or URLs"
          aria-label="Search issues or URLs"
          className="ml-auto w-full rounded-md border border-[var(--vb-hairline)] bg-white px-3 py-1.5 text-sm sm:w-64"
        />
      </div>
      {sections.length ? (
        sections.map((s) => (
          <section key={s.id}>
            <h2 className={`${h2} mb-2`} style={display}>
              {s.title}
            </h2>
            <div className="space-y-2">
              {s.findings.map((f) => (
                <FindingCard key={f.id} f={f} origin={report.site.origin} open={open.has(f.id)} onToggle={() => toggle(f.id)} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <p className={`${card} text-[var(--vb-muted)]`}>Nothing matches.</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Pages

const PAGES_STEP = 100;

function statusText(p: PublishedPage): string {
  if (!p.status) return p.error ? "No response" : "—";
  return String(p.status);
}

function Pages({ report, findingById, goToIssue }: { report: PublishedReport; findingById: Map<string, PublishedFinding>; goToIssue: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [shown, setShown] = useState(PAGES_STEP);
  const [expanded, setExpanded] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const rows = useMemo(
    () =>
      report.pages
        .filter((p) => (!onlyIssues || p.issues.length) && (!needle || p.url.toLowerCase().includes(needle) || p.title.toLowerCase().includes(needle)))
        .sort((a, b) => b.issues.length - a.issues.length || a.url.localeCompare(b.url)),
    [report.pages, onlyIssues, needle]
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(PAGES_STEP);
          }}
          placeholder="Search URL or title"
          aria-label="Search URL or title"
          className="w-full rounded-md border border-[var(--vb-hairline)] bg-white px-3 py-1.5 text-sm sm:w-72"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
          Only pages with issues
        </label>
        <span className="ml-auto text-sm text-[var(--vb-muted)]">{plural(rows.length, "page")}</span>
      </div>
      <div className={`${card} overflow-x-auto p-0`}>
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-[var(--vb-hairline)] bg-[var(--vb-panel)]">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Page</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold">Issues</th>
              <th className="px-3 py-2.5 font-semibold">Words</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--vb-hairline)]">
            {rows.slice(0, shown).map((p) => {
              const isOpen = expanded === p.url;
              return (
                <PageRow key={p.url} p={p} origin={report.site.origin} open={isOpen} onToggle={() => setExpanded(isOpen ? null : p.url)} findingById={findingById} goToIssue={goToIssue} />
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + PAGES_STEP * 5)} className={`${linkCls} text-sm`}>
          Show more ({(rows.length - shown).toLocaleString("en-GB")} left)
        </button>
      ) : null}
    </div>
  );
}

function PageRow({
  p,
  origin,
  open,
  onToggle,
  findingById,
  goToIssue,
}: {
  p: PublishedPage;
  origin: string;
  open: boolean;
  onToggle: () => void;
  findingById: Map<string, PublishedFinding>;
  goToIssue: (id: string) => void;
}) {
  const bad = !p.status || p.status >= 400;
  return (
    <>
      <tr className={`cursor-pointer align-top hover:bg-[var(--vb-panel)] ${open ? "bg-[var(--vb-panel)]" : ""}`} onClick={onToggle}>
        <td className="max-w-0 px-4 py-2.5">
          <button type="button" aria-expanded={open} className="block w-full truncate text-left font-medium" title={p.url}>
            {shortUrl(p.url, origin)}
          </button>
          {p.title ? <div className="truncate text-xs text-[var(--vb-muted)]">{p.title}</div> : null}
        </td>
        <td className={`whitespace-nowrap px-3 py-2.5 ${bad ? "font-semibold text-red-700" : ""}`}>{statusText(p)}</td>
        <td className={`px-3 py-2.5 ${p.issues.length ? "font-semibold" : "text-[var(--vb-muted)]"}`}>{p.issues.length}</td>
        <td className="px-3 py-2.5 text-[var(--vb-muted)]">{p.wordCount?.toLocaleString("en-GB") ?? "—"}</td>
      </tr>
      {open ? (
        <tr className="bg-[var(--vb-panel)]">
          <td colSpan={4} className="px-4 pb-4">
            <div className="space-y-3 rounded-lg border border-[var(--vb-hairline)] bg-white p-4">
              <UrlLink url={p.url} origin="" />
              <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                <Detail k="Title" v={p.title || "—"} />
                <Detail k="Meta description" v={p.metaDescription || "—"} />
                <Detail k="Main heading (H1)" v={p.h1 || "—"} />
                <Detail k="Indexable by search engines" v={p.indexable === null ? "Not checked" : p.indexable ? "Yes" : "No (noindex)"} />
                <Detail k="Clicks from the homepage" v={p.depth === null ? "Not linked" : String(p.depth)} />
                <Detail k="Internal links to this page" v={p.inlinks.toLocaleString("en-GB")} />
                <Detail k="In the sitemap" v={p.inSitemap ? "Yes" : "No"} />
                <Detail k="Response time" v={`${p.timeMs.toLocaleString("en-GB")} ms`} />
                {p.finalUrl ? <Detail k="Redirects to" v={p.finalUrl} /> : null}
                {p.error ? <Detail k="Error" v={p.error} /> : null}
              </dl>
              {p.issues.length ? (
                <div>
                  <div className={label}>Issues on this page</div>
                  <ul className="mt-1.5 space-y-1.5">
                    {p.issues.map((id) => {
                      const f = findingById.get(id);
                      if (!f) return null;
                      return (
                        <li key={id} className="flex flex-wrap items-center gap-2">
                          <Pill sev={f.severity} />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              goToIssue(id);
                            }}
                            className={`${linkCls} text-left`}
                          >
                            {f.title}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Detail({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className={label}>{k}</dt>
      <dd className="mt-0.5 break-words">{v}</dd>
    </div>
  );
}

// ------------------------------------------------------------ Speed

function Rated({ value, rating }: { value: string; rating: Rating | null }) {
  return <span className={rating ? `font-semibold ${RATING_TEXT[rating]}` : ""}>{value}</span>;
}

function Speed({ report }: { report: PublishedReport }) {
  const sp = report.speed;
  if (!sp || !sp.tested) {
    return <p className={`${card} text-[var(--vb-muted)]`}>Page speed wasn&apos;t tested in this audit.</p>;
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          value={sp.score === null ? "—" : String(sp.score)}
          caption={`Average score (mobile)${sp.scoreRating ? ` · ${RATING_LABEL[sp.scoreRating]}` : ""}`}
          tone={sp.scoreRating ? RATING_TEXT[sp.scoreRating] : undefined}
        />
        <Tile value={sp.lcp} caption={`Largest content load${sp.lcpRating ? ` · ${RATING_LABEL[sp.lcpRating]}` : ""}`} tone={sp.lcpRating ? RATING_TEXT[sp.lcpRating] : undefined} />
        <Tile value={sp.cls} caption="Layout shift" />
        <Tile value={sp.tbt} caption="Blocking time" />
      </div>
      <section className={card}>
        <h2 className={h2} style={display}>
          Real visitors
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed">
          <span className={`font-semibold ${sp.field.rating ? RATING_TEXT[sp.field.rating] : ""}`}>{sp.field.label}.</span> {sp.field.detail}
        </p>
      </section>
      <section>
        <h2 className={`${h2} mb-1`} style={display}>
          Pages tested
        </h2>
        <p className="mb-3 text-sm text-[var(--vb-muted)]">
          {plural(sp.tested, "page")} tested on a simulated phone, chosen to cover each kind of page on the site (out of {plural(sp.indexable, "indexable page")}).
        </p>
        <div className={`${card} overflow-x-auto p-0`}>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-[var(--vb-hairline)] bg-[var(--vb-panel)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Page</th>
                <th className="px-3 py-2.5 font-semibold">Score</th>
                <th className="px-3 py-2.5 font-semibold">Content load</th>
                <th className="px-3 py-2.5 font-semibold">Layout shift</th>
                <th className="px-3 py-2.5 font-semibold">Blocking</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vb-hairline)]">
              {sp.rows.map((r) => (
                <tr key={r.url} className="align-top">
                  <td className="px-4 py-2.5">
                    <UrlLink url={r.url} origin={report.site.origin} />
                    <div className="text-xs text-[var(--vb-muted)]">
                      {r.template}
                      {r.templatePages > 1 ? ` · stands for ${plural(r.templatePages, "page")}` : ""}
                      {r.reason ? ` · ${r.reason}` : ""}
                    </div>
                  </td>
                  {r.error ? (
                    <td colSpan={4} className="px-3 py-2.5 text-[var(--vb-muted)]">
                      {r.error}
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2.5">
                        <Rated value={r.score === null ? "—" : String(r.score)} rating={r.scoreRating} />
                      </td>
                      <td className="px-3 py-2.5">
                        <Rated value={r.lcp} rating={r.lcpRating} />
                      </td>
                      <td className="px-3 py-2.5">{r.cls}</td>
                      <td className="px-3 py-2.5">{r.tbt}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------ Past reports

export interface ReportListItem {
  id: string;
  publishedAt: string;
  host: string;
}

function ReportPicker({ reports, currentId }: { reports: ReportListItem[]; currentId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const latestId = reports[0]?.id;
  const go = (id: string) => {
    setPending(true);
    router.push(id === latestId ? pathname : `${pathname}?report=${encodeURIComponent(id)}`);
  };
  return (
    <label className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold">Your reports</span>
      <select
        value={currentId}
        disabled={pending}
        onChange={(e) => go(e.target.value)}
        className="max-w-full rounded-md border border-[var(--vb-hairline)] bg-white px-3 py-1.5 text-sm disabled:opacity-60"
      >
        {reports.map((r, i) => (
          <option key={r.id} value={r.id}>
            {fmtWhen(r.publishedAt)} · {r.host}
            {i === 0 ? " (latest)" : ""}
          </option>
        ))}
      </select>
      <span className="text-[var(--vb-muted)]">{pending ? "Opening…" : `${reports.length} published`}</span>
    </label>
  );
}

// ------------------------------------------------------------ Shell

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "issues", label: "Issues" },
  { id: "pages", label: "Pages" },
  { id: "speed", label: "Page speed" },
];

export function ReportView({
  report,
  publishedAt,
  reports,
  currentId,
  missingRequested,
}: {
  report: PublishedReport;
  publishedAt: string;
  reports: ReportListItem[];
  currentId: string;
  missingRequested: boolean;
}) {
  const pathname = usePathname();
  const isLatest = reports[0]?.id === currentId;
  const [tab, setTab] = useState<Tab>("overview");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const findingById = useMemo(() => {
    const m = new Map<string, PublishedFinding>();
    for (const s of report.sections) for (const f of s.findings) m.set(f.id, f);
    return m;
  }, [report]);

  const goToIssue = (id: string) => {
    setOpen((prev) => new Set(prev).add(id));
    setTab("issues");
    requestAnimationFrame(() => document.getElementById(`issue-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div>
      <div className="mb-6">
        <p className={label}>Site audit</p>
        <h1 className="mt-1 break-all text-2xl font-bold text-[var(--vb-primary)] sm:text-3xl" style={display}>
          {report.site.host}
        </h1>
        <p className="mt-1 text-sm text-[var(--vb-muted)]">
          Audit run {fmtDate(report.audit.startedAt)} · published {fmtDate(publishedAt)} · {plural(report.audit.pagesCrawled, "page")} checked
        </p>
        {reports.length > 1 ? <ReportPicker reports={reports} currentId={currentId} /> : null}
        {missingRequested ? (
          <div className="mt-4 rounded-lg border border-[var(--vb-hairline)] bg-white px-4 py-3 text-sm">
            The report you asked for is no longer available, so this is your latest report.
          </div>
        ) : null}
        {!isLatest ? (
          <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            <span className="font-semibold">This is an earlier report</span> from {fmtDate(publishedAt)}.{" "}
            <a href={pathname} className="font-semibold underline underline-offset-2">
              See the latest report
            </a>
          </div>
        ) : null}
        {report.audit.partial.length ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Partial audit.</span> {report.audit.partial.join(" ")}
          </div>
        ) : null}
      </div>

      <nav className="sticky top-0 z-10 -mx-4 mb-6 border-b border-[var(--vb-hairline)] bg-[var(--vb-panel)] px-4 sm:-mx-6 sm:px-6" aria-label="Report sections">
        <div role="tablist" className="flex gap-1 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold ${tab === t.id ? "border-[var(--vb-accent-2)] text-[var(--vb-primary)]" : "border-transparent text-[var(--vb-muted)] hover:text-[var(--vb-primary)]"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <div role="tabpanel">
        {tab === "overview" ? <Overview report={report} findingById={findingById} goToIssue={goToIssue} /> : null}
        {tab === "issues" ? <Issues report={report} open={open} setOpen={setOpen} /> : null}
        {tab === "pages" ? <Pages report={report} findingById={findingById} goToIssue={goToIssue} /> : null}
        {tab === "speed" ? <Speed report={report} /> : null}
      </div>
    </div>
  );
}
