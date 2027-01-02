import test from "node:test";
import assert from "node:assert/strict";
import { backMail, classify, downMail, isOutage, nextStep, visitorMessage } from "../src/lib/outage-rules.ts";

const api = (status: number | undefined, message: string, type?: string, code?: string) => Object.assign(new Error(message), { status, error: { error: { type, details: code ? { error_code: code } : undefined } } });
const T = 1_800_000_000;

test("out of credit is recognised in both forms", () => {
  assert.equal(classify(api(400, "400 Your credit balance is too low to access the Anthropic API.", "invalid_request_error")), "credit");
  assert.equal(classify(api(402, "There's an issue with your billing", "billing_error")), "credit");
});
test("spending limits are recognised in both forms", () => {
  assert.equal(classify(api(400, "You have reached your specified API usage limits. You will regain access on 2027-02-01.", "invalid_request_error")), "limit");
  assert.equal(classify(api(429, "limit", "rate_limit_error", "enforced_spend_limit_reached")), "limit");
});
test("other faults", () => {
  assert.equal(classify(api(401, "invalid x-api-key")), "key");
  assert.equal(classify(api(529, "Overloaded")), "busy");
  assert.equal(classify(api(429, "rate limit")), "busy");
  assert.equal(classify(api(undefined, "Overloaded", "overloaded_error")), "busy");
  assert.equal(classify(Object.assign(new Error("Connection error."), { name: "APIConnectionError" })), "network");
  assert.equal(classify(api(400, "messages: text content blocks must be non-empty", "invalid_request_error")), "other");
  for (const odd of [null, undefined, "text", 5]) assert.equal(classify(odd), "other");
});
test("credit alerts at once; passing faults need three within ten minutes", () => {
  assert.equal(isOutage("credit", [T], T), true);
  assert.equal(isOutage("busy", [T, T - 60], T), false);
  assert.equal(isOutage("busy", [T, T - 60, T - 599], T), true);
  assert.equal(isOutage("busy", [T, T - 60, T - 601], T), false);
});
test("the check opens, reminds daily, retries a failed email and closes", () => {
  const d = { since: T, kind: "credit" as const, where: "the chat", mailed: T };
  assert.equal(nextStep(null, null, null, T), "none");
  assert.equal(nextStep(null, "credit", null, T), "open");
  assert.equal(nextStep(d, "credit", T, T + 900), "none");
  assert.equal(nextStep({ ...d, mailed: null }, "credit", T, T + 900), "mail");
  assert.equal(nextStep(d, "credit", T, T + 86_400), "mail");
  assert.equal(nextStep(d, null, T, T + 900), "close");
  assert.equal(nextStep(d, null, T + 800, T + 900), "none"); // visitors' questions still fail
});
test("visitors get a clear message, emails name the cause, and no error text is repeated", () => {
  assert.match(visitorMessage("credit", "x"), /temporarily unavailable.*other tools/);
  assert.equal(visitorMessage("other", "The page's own message."), "The page's own message.");
  const d = { since: T, kind: "credit" as const, where: "the chat", mailed: null };
  assert.match(downMail(d, T + 60).text, /credit has run out[\s\S]*Billing page/);
  assert.match(downMail({ ...d, mailed: T }, T + 90_000).subject, /^Still down/);
  assert.match(backMail(d, T + 7200).text, /about 2 hours/);
});
