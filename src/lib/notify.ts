import { getTr } from "@/i18n/server";
// A notification the platform sends as things happen (the other email is the weekly one, weekly.ts): an email to the author of a post (or
// the organiser of an event) when someone else replies. Members can switch it
// off in their profile. A failure here never blocks the reply itself.
import { withContext } from "./db";
import { sendEmail } from "./email";
import { getHost, urlOn } from "./tenant";

export async function notifyReply(opts: {
  chapterId: string; personId: string; replierName: string;
  on: { topicId: string } | { eventId: string };
}): Promise<void> {
  try {
    const tr = await getTr();
    const topicId = "topicId" in opts.on ? opts.on.topicId : null;
    const eventId = "eventId" in opts.on ? opts.on.eventId : null;
    const [to] = await withContext({ chapterId: opts.chapterId, personId: opts.personId }, (tx) =>
      tx<{ email: string; name: string; title: string; shared: boolean }[]>`select * from reply_recipient(${topicId}, ${eventId})`,
    );
    if (!to) return;
    const title = to.title || tr("email.your_post");
    const path = topicId ? `/community/t/${topicId}` : `/community/e/${eventId}`;
    // The link opens where the reply was written: in the author's own chapter when a neighbour answered
    // there, in the global community when someone from another chapter answered from there.
    const link = urlOn(await getHost(), path);
    await sendEmail({
      to: to.email,
      subject: tr("email.replied_to", [opts.replierName, title]),
      text: tr("email.hello_replied_to_read_it_here_to", [to.name, opts.replierName, title, link]),
    });
  } catch (error) {
    console.error("reply notification failed", error);
  }
}
