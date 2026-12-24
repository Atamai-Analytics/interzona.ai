import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { ExposureApp } from "@/components/risk/ExposureApp";
import { sessionFromCookie, basicOwnerHeader } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

export const metadata: Metadata = { title: "Country exposure | Interzona", robots: { index: false, follow: false } };

export default async function ExposurePage() {
  const s = await sessionFromCookie((await cookies()).get(SESSION_COOKIE)?.value);
  const owner = s?.r === "owner" || basicOwnerHeader((await headers()).get("authorization"));
  return <ExposureApp lab={owner || DECISION_LAB_FOR_GUESTS} />;
}
