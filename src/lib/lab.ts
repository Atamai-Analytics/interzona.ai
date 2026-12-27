import { cookies, headers } from "next/headers";
import { sessionFromCookie, basicOwnerHeader } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";
import { getInvite, inviteStatus } from "@/lib/invites";
import { labLevel, type LabLevel } from "@/lib/lab-level";

/**
 * What this visitor may see of the Decision Lab: "all" (the owner, or everyone once the flag is on), "lenses" (a guest whose own invitation has
 * the supply and project lenses switched on in /admin/invites) or null. If the invitation cannot be read the answer is null.
 */
export async function labAccess(): Promise<LabLevel> {
  const s = await sessionFromCookie((await cookies()).get(SESSION_COOKIE)?.value);
  const owner = s?.r === "owner" || basicOwnerHeader((await headers()).get("authorization"));
  if (owner || DECISION_LAB_FOR_GUESTS || s?.r !== "guest" || !s.i) return labLevel({ owner, flag: DECISION_LAB_FOR_GUESTS });
  const invite = await getInvite(s.i).catch(() => null);
  return labLevel({ owner, flag: DECISION_LAB_FOR_GUESTS, invite: invite && { lenses: invite.lenses, active: inviteStatus(invite) === "active" } });
}
/** Whether this visitor may use a Decision Lab tool; "lenses" = the supply and project lenses, "all" = the whole Lab. */
export async function labAllowed(need: "lenses" | "all" = "all"): Promise<boolean> {
  const a = await labAccess();
  return a === "all" || (need === "lenses" && a === "lenses");
}
