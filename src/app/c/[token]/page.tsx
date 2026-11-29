// Client report viewer — mediasurface.app/c/<token> (Ian, 2026-11-29; CTRL
// tm-1792146826843). One link + one passcode per client; shows the client's
// newest published report, and any earlier one via ?report=<id> (past
// reports, tm-1795965066123). See CLAUDE.md "Client report publishing".
//
// Public route, deliberately outside the /admin proxy matcher: it has its own
// passcode gate (viewer cookie signed with the client's passcode hash, see
// src/lib/client-reports/viewer-session.ts) and reads only from the Blob
// store. Never imports anything that talks to GitHub or the admin session.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { findReport, getClient, isToken, listReports, readReport, reportId } from "@/lib/client-reports/records";
import { verifyViewerSession, VIEWER_COOKIE_NAME } from "@/lib/client-reports/viewer-session";
import { PUBLISHED_REPORT_VERSION, type PublishedReport } from "@/lib/seo/report/publish";
import { VELOCITY_B_BRAND as BRAND } from "@/lib/seo/report/brand";
import { signOut } from "./actions";
import { PasscodeForm } from "./passcode-form";
import { ReportView } from "./report-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Site audit report — ${BRAND.name}`,
  description: `A private site audit report prepared by ${BRAND.name}.`,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

const fontFaces = [
  ...BRAND.fonts.display.faces.map((f) => ({ family: BRAND.fonts.display.family, ...f })),
  ...BRAND.fonts.body.faces.map((f) => ({ family: BRAND.fonts.body.family, ...f })),
]
  .map((f) => `@font-face{font-family:"${f.family}";src:url("${f.src}") format("woff");font-weight:${f.fontWeight};font-display:swap}`)
  .join("");

const brandVars = {
  "--vb-primary": BRAND.colors.primary,
  "--vb-accent": BRAND.colors.accent,
  "--vb-accent-2": BRAND.colors.secondAccent,
  "--vb-text": BRAND.colors.text,
  "--vb-muted": BRAND.colors.muted,
  "--vb-hairline": BRAND.colors.hairline,
  "--vb-panel": BRAND.colors.panel,
  "--vb-display": `"${BRAND.fonts.display.family}", ui-sans-serif, system-ui, sans-serif`,
  "--vb-body": `"${BRAND.fonts.body.family}", ui-sans-serif, system-ui, sans-serif`,
} as React.CSSProperties;

function Logo() {
  return (
    <a href={BRAND.website} className="flex items-center gap-2.5" target="_blank" rel="noopener noreferrer">
      <span
        className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[13px] font-bold tracking-tight text-[var(--vb-primary)]"
        style={{ fontFamily: "var(--vb-display)" }}
        aria-hidden
      >
        <span className="inline-block -rotate-12">V</span>B
      </span>
      <span className="text-lg font-bold text-white" style={{ fontFamily: "var(--vb-display)" }}>
        {BRAND.name}
      </span>
    </a>
  );
}

function Shell({ clientName, token, signedIn, children }: { clientName?: string; token: string; signedIn: boolean; children: React.ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-[var(--vb-panel)] text-[var(--vb-text)] [color-scheme:light]" style={{ ...brandVars, fontFamily: "var(--vb-body)" }}>
      <style>{fontFaces}</style>
      <header className="bg-[var(--vb-primary)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-4 text-sm text-white/80">
            {clientName ? <span className="truncate">Prepared for {clientName}</span> : null}
            {signedIn ? (
              <form action={signOut.bind(null, token)}>
                <button type="submit" className="rounded-md border border-white/30 px-3 py-1 text-xs font-semibold text-white hover:bg-white/10">
                  Sign out
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
      <footer className="border-t border-[var(--vb-hairline)] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-[var(--vb-muted)] sm:px-6">
          Report prepared by {BRAND.name} ·{" "}
          <a href={BRAND.website} className="underline underline-offset-2" target="_blank" rel="noopener noreferrer">
            {BRAND.websiteLabel}
          </a>
        </div>
      </footer>
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-[var(--vb-hairline)] bg-white p-8 text-center shadow-sm">
      <h1 className="text-xl font-bold text-[var(--vb-primary)]" style={{ fontFamily: "var(--vb-display)" }}>
        {title}
      </h1>
      <div className="mt-3 text-[15px] leading-relaxed text-[var(--vb-muted)]">{children}</div>
    </div>
  );
}

const inactive = (token: string) => (
  <Shell token={token} signedIn={false}>
    <Message title="This link isn't active">
      If you were expecting a report here, ask whoever sent you the link for a new one.
    </Message>
  </Shell>
);

export default async function ClientReportPage({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const requested = (await searchParams).report;
  if (!isToken(token)) return inactive(token);

  let rec;
  try {
    rec = await getClient(token);
  } catch (err) {
    console.error("client viewer: storage error", err);
    return (
      <Shell token={token} signedIn={false}>
        <Message title="Report unavailable">The report couldn&apos;t be loaded just now. Please try again in a few minutes.</Message>
      </Shell>
    );
  }
  if (!rec || rec.revokedAt) return inactive(token);

  const jar = await cookies();
  const signedIn = await verifyViewerSession(rec, jar.get(VIEWER_COOKIE_NAME)?.value);
  if (!signedIn) {
    return (
      <Shell token={token} signedIn={false} clientName={rec.name}>
        <PasscodeForm token={token} clientName={rec.name} />
      </Shell>
    );
  }

  const refs = await listReports(token);
  const latest = refs[0];
  // An unknown or removed ?report= falls back to the newest, with a note.
  const asked = typeof requested === "string" && requested ? findReport(refs, requested) : null;
  const missing = typeof requested === "string" && !!requested && !asked;
  const current = asked ?? latest;
  const report = current ? await readReport<PublishedReport>(current) : null;
  const list = refs.map((r) => ({ id: reportId(r), publishedAt: r.publishedAt, host: r.host }));

  return (
    <Shell token={token} signedIn clientName={rec.name}>
      {!current ? (
        <Message title="No report yet">Your first report hasn&apos;t been published yet. Check back soon.</Message>
      ) : !report || report.version !== PUBLISHED_REPORT_VERSION ? (
        <Message title="Report unavailable">
          This report couldn&apos;t be opened. Please let us know and we&apos;ll send it again.
          {current !== latest ? (
            <>
              {" "}
              <a href={`/c/${token}`} className="font-semibold text-[var(--vb-primary)] underline underline-offset-2">
                See your latest report
              </a>
            </>
          ) : null}
        </Message>
      ) : (
        <ReportView
          key={reportId(current)}
          report={report}
          publishedAt={current.publishedAt}
          reports={list}
          currentId={reportId(current)}
          missingRequested={missing}
        />
      )}
    </Shell>
  );
}
