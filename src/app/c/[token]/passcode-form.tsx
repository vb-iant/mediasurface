"use client";

import { useActionState } from "react";
import { unlock, type UnlockState } from "./actions";

export function PasscodeForm({ token, clientName }: { token: string; clientName: string }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlock.bind(null, token), { error: null });
  return (
    <div className="mx-auto max-w-md rounded-xl border border-[var(--vb-hairline)] bg-white p-8 shadow-sm">
      <h1 className="text-xl font-bold text-[var(--vb-primary)]" style={{ fontFamily: "var(--vb-display)" }}>
        Site audit report
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[var(--vb-muted)]">
        This report for {clientName} is private. Enter the passcode you were sent to open it.
      </p>
      <form action={action} className="mt-6 space-y-3">
        <label htmlFor="passcode" className="block text-sm font-semibold">
          Passcode
        </label>
        <input
          id="passcode"
          name="passcode"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
          placeholder="e.g. word-word-word-123"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "passcode-error" : undefined}
          className="w-full rounded-md border border-[var(--vb-hairline)] bg-white px-3 py-2.5 text-base outline-none focus:border-[var(--vb-accent)] focus:ring-2 focus:ring-[var(--vb-accent)]/30"
        />
        {state.error ? (
          <p id="passcode-error" role="alert" className="text-sm text-red-700">
            {state.error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-[var(--vb-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Checking…" : "Open report"}
        </button>
      </form>
    </div>
  );
}
