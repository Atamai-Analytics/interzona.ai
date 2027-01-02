import { NextRequest, NextResponse } from "next/server";
import { sameOrigin } from "@/lib/auth";
import { mailReady, sendMail } from "@/lib/outage";

export const dynamic = "force-dynamic";

// "Send a test email" on the owner's Activity page (the middleware lets only the owner reach /api/admin).
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  if (!mailReady()) return NextResponse.json({ error: "Email is not set up yet: RESEND_API_KEY and ALERT_EMAIL are needed in Vercel." }, { status: 503 });
  const ok = await sendMail({ subject: "Test: outage alerts from app.interzona.ai", text: "This is a test. If the AI chat stops working, an email like this one tells you why and what to do." }, `test-${Date.now()}`);
  return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: "The mail service refused the email. Check the key and the address." }, { status: 502 });
}
