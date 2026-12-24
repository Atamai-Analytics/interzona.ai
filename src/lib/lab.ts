import { cookies, headers } from "next/headers";
import { sessionFromCookie, basicOwnerHeader } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

/** Whether this visitor may see the Decision Lab tools (pages and API routes): the owner always, guests only when the flag is on. */
export async function labAllowed(): Promise<boolean> {
  if (DECISION_LAB_FOR_GUESTS) return true;
  const s = await sessionFromCookie((await cookies()).get(SESSION_COOKIE)?.value);
  return s?.r === "owner" || basicOwnerHeader((await headers()).get("authorization"));
}
