import { sendWeeklyEmails } from "@/lib/weekly";

// Called by a scheduled job (infra/deploy/weekly.yml). Open to anyone on purpose: it only
// sends what is already due, and a chapter is never sent the same week twice.
export const dynamic = "force-dynamic";

export async function POST() {
  return Response.json({ sent: await sendWeeklyEmails() });
}
