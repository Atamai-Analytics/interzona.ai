// What counts as an outage of the AI chat, what visitors are told, and what the owner's emails say. No network or storage here, so the rules
// can be tested with made-up errors (tests/outage.test.ts). Nothing here repeats an error's own text: it could contain part of a contract.

export type OutageKind = "credit" | "limit" | "key" | "busy" | "network" | "database" | "other";
/** These do not pass by themselves, so the owner is told at the first failure. The others need SOFT_COUNT failures within SOFT_WINDOW_S. */
export const HARD: readonly OutageKind[] = ["credit", "limit", "key"];
export const SOFT_COUNT = 3;
export const SOFT_WINDOW_S = 600;
export const REMIND_S = 86_400;
/** An outage first seen in visitors' questions is over only when none has failed for this long and the check passes. */
export const QUIET_S = 900;

export type DownState = { since: number; kind: OutageKind; where: string; mailed: number | null };

export function classify(err: unknown): OutageKind {
  const e = (err ?? {}) as { status?: unknown; message?: unknown; name?: unknown; code?: unknown; error?: { error?: { type?: unknown; details?: { error_code?: unknown } } } };
  const status = typeof e.status === "number" ? e.status : 0;
  const text = String(e.message ?? "").toLowerCase();
  const inner = e.error?.error;
  if (status === 402 || inner?.type === "billing_error" || (status === 400 && text.includes("credit balance"))) return "credit";
  if (inner?.details?.error_code === "enforced_spend_limit_reached" || ((status === 400 || status === 429) && /usage limits?\b.*regain access|specified api usage limit|spend(ing)? limit/.test(text))) return "limit";
  if (status === 401 || status === 403) return "key";
  // An error that arrives in the middle of an answer has no status, only a type.
  if (status === 429 || status >= 500 || inner?.type === "overloaded_error" || inner?.type === "rate_limit_error" || inner?.type === "api_error") return "busy";
  if (/connection|timeout|timed out|fetch failed|econn|enotfound/.test(`${text} ${String(e.name ?? "").toLowerCase()} ${String(e.code ?? "").toLowerCase()}`)) return "network";
  return "other";
}

/** What the visitor reads. `fallback` is the page's own message, used when the fault is not clearly with the AI service. */
export function visitorMessage(kind: OutageKind, fallback: string, alsoTrue = "The maps and the other tools don't depend on it, so you can keep using them."): string {
  if (HARD.includes(kind)) return `The AI assistant is temporarily unavailable. ${alsoTrue}`;
  if (kind === "busy" || kind === "network") return `The AI assistant can't be reached just now. Please try again in a few minutes. ${alsoTrue}`;
  return fallback;
}

/** Is this failure, with the times of the latest ones (unix seconds, newest first, this one included), enough to call it an outage? */
export const isOutage = (kind: OutageKind, recent: number[], now: number) =>
  HARD.includes(kind) || recent.filter((t) => now - t <= SOFT_WINDOW_S).length >= SOFT_COUNT;

/** What the 15-minute check should do next. */
export function nextStep(down: DownState | null, failed: OutageKind | null, lastFailure: number | null, now: number): "none" | "open" | "mail" | "close" {
  if (failed && !down) return "open";
  if (down && !failed && (lastFailure === null || now - lastFailure >= QUIET_S)) return "close";
  if (down && (down.mailed === null || now - down.mailed >= REMIND_S)) return "mail";
  return "none";
}

const CAUSE: Record<OutageKind, [string, string]> = {
  credit: ["the prepaid AI credit has run out", "Add credit on the Billing page of the Claude Console (platform.claude.com). The chat starts working again by itself."],
  limit: ["a spending limit on the Claude account has been reached", "Raise the limit in the Claude Console (platform.claude.com) under Limits, or wait until it resets."],
  key: ["the Claude API key was refused", "Check in the Claude Console that the key still exists, and that the same key is set in Vercel."],
  busy: ["the AI service is overloaded or returning errors", "This usually passes by itself. Current state: status.claude.com."],
  network: ["the AI service could not be reached", "This usually passes by itself. Current state: status.claude.com."],
  database: ["the database does not answer", "Check that the database server is running. The chat, the maps and most tools need it."],
  other: ["several answers failed for an unknown reason", "Look at the app's log in Vercel, or ask Claude Code to look into it."],
};
export const causeText = (k: OutageKind) => CAUSE[k][0];

const utc = (s: number) => new Date(s * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const some = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
const length = (s: number) => (s < 5400 ? some(Math.max(1, Math.round(s / 60)), "minute") : s < 172_800 ? some(Math.round(s / 3600), "hour") : some(Math.round(s / 86_400), "day"));

export function downMail(d: DownState, now: number): { subject: string; text: string } {
  const [cause, todo] = CAUSE[d.kind];
  const what = d.kind === "database" ? "The database behind app.interzona.ai is not answering" : "The AI chat on app.interzona.ai is not working";
  return {
    subject: `${d.mailed === null ? "" : "Still down: "}${what}`,
    text: `${what}.\n\nLikely cause: ${cause}.\nWhat to do: ${todo}\n\nFirst seen: ${utc(d.since)} (${length(now - d.since)} ago), in ${d.where}.\nYou get one reminder a day until it works again, and one email when it does.`,
  };
}
export const backMail = (d: DownState, now: number) => ({
  subject: "Working again: app.interzona.ai",
  text: `The check passed at ${utc(now)}.\n\nThe problem was: ${causeText(d.kind)}.\nIt lasted about ${length(now - d.since)}.`,
});
export const capacityMail = (day: string) => ({
  subject: "app.interzona.ai has used today's question budget",
  text: `The app reached its own daily usage limit on ${day} (UTC), so new AI questions are refused until midnight UTC.\n\nNothing is broken. To allow more, raise GUARD_GLOBAL_DAY_UNITS or GUARD_GLOBAL_PER_DAY in Vercel and redeploy.`,
});
