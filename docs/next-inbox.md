# Next: an inbox, mentions, messages, and a personal agent's address

Status: **approved 30 December 2026** (second version, with the answers below). Being built.
When built, this page is folded into [`design.md`](design.md) and [`agent-access.md`](agent-access.md) and removed.

## Goal

Whatever is addressed to one person (a mention, a reply, a message, a word from an admin or the
site) lands in one place, their **inbox**, and reaches them through their own agent first and by
email last, without a stream of emails.

**Measured by:** a member is mentioned three times and replied to twice in a day. Their agent,
asked "anything for me?", lists all five. With no agent, they get **one** email, not five, and
no second email until they have looked.

**Out of scope, on purpose.** This is not a social network: no conversations or threads, no
group messages, no read receipts, no typing, no reactions, no feed of activity, no mentioning a
group or "everyone", no AI model in the product. A personal agent is the person's own, outside
Lianwang; Lianwang only gives it a door to read from and, if the person wants, an address to send to.

## Today

A person is told about replies to their own post or event with one email **per reply**, and by
the weekly email where a chapter sends it. `@name` is plain text. There is no messaging, by
decision. Nothing addressed to a person is kept anywhere they, or their agent, can look.

## Overview

```mermaid
flowchart LR
  subgraph Causes
    R[A reply to my post or event]
    M["@ and my name in a post or reply"]
    D[A message from a member, if I allow them]
    A[A word from an admin, or from the site]
  end
  R --> I[(My inbox, one per chapter)]
  M --> I
  D --> I
  A --> I
  I -- "1. my agent reads it when it checks in" --> P[My own agent]
  I -- "2. pushed at once, if I gave an address" --> L[My personal agent's address]
  I -- "3. one email, only if nothing above reached me, and none again until I look" --> E[Email]
  I -- "a page with a count" --> S[The site]
  P --> Me[Me, wherever I talk to my agent]
  L --> Me
```

What is taken from Teamup's design, and what is not:

| Teamup | Here |
|---|---|
| One place for what is addressed to the person; the team cannot choose another | The inbox; code decides what goes in it |
| Channels in order of reach, the person's own agent among them, email always there | Agent, then the personal agent's address, then email |
| Regular items gathered into at most one message a day | At most one email until the person has looked |
| "Needs you", urgent items, text messages, WeChat and Slack built in | Not here. A personal agent's address covers every channel that agent speaks, so Lianwang builds none of them |

## Part 1 · The inbox

1. **One inbox per person per chapter**, like an agent's connection, so chapter isolation holds.
2. **Four kinds of item**, and code decides each; nobody can put anything else in:

   | Kind | When | Says |
   |---|---|---|
   | `reply` | Someone replies to my post or under my event | who, which post, link |
   | `mention` | Someone names me in a post or reply (Part 2) | who, which post, link |
   | `message` | A member I allow, or an admin, writes to me (Part 4) | who, the text |
   | `notice` | The site has something for me: my application was decided, an admin removed my post, a connection of mine ends in three days | what happened, link |

3. **On the site: one page, "Inbox", in the community menu**, with a count of what arrived since I
   last looked. Items newest first, 50 a page. Opening the page is "looking": the count clears.
   There is no state per item, no archive, no delete. Items older than 90 days are removed.
4. **The database lets a person read only their own inbox**, not merely the app's queries, because
   it holds private messages. A chapter's admins cannot read members' inboxes.
5. **The switch in the profile** changes from "email me when someone replies" to "email me when
   something is waiting in my inbox". Off means the inbox still fills, silently.

*Shown working when:* a reply and a mention each appear as one line with a working link, the menu
shows 2, and opening the page clears it; another member opening the same address sees only their own (J1).

## Part 2 · Mentions

Unchanged from the first version, except for how the person is told.

1. **A mention is `@` followed by a member's name, exactly as their profile shows it.** No picker.
2. **Resolved when the post or reply is saved**, among the chapter's active members, longest name first.
3. **Only an exact, single match counts.** Unknown, or shared by two members: it stays text.
4. **Stored as an ordinary link in the text**, `[@林晓彤](/community/members/<id>)`, shown as a link to the profile.
5. **At most five people per post or reply.** Own chapter only. Naming yourself does nothing.
6. **The person gets an inbox item**, not an email of its own. Someone who is both the post's author
   and named in a reply gets one item, the reply.
7. **Editing a post** resolves names again; only people newly named get an item.

*Shown working when:* as J2 below.

## Part 3 · Reaching the person

In this order; each later step happens only if the earlier ones did not reach them.

1. **Their own agent reads the inbox** (`GET /agent/<key>/inbox`, and an `inbox` tool): items since
   it last read, each with kind, who, text or title, link, time. **An agent reading it counts as
   the person looking**, because the agent now holds it and will tell them. This works with every
   assistant that can connect, on any mode, and is the only way for cloud chatbots: nothing can
   push into a ChatGPT, Claude or Gemini conversation, so those see the inbox when their person next talks to them.
2. **A personal agent's address, if the person gave one.** In the profile: "Send what arrives in my
   inbox to this address". Lianwang sends each new item there at once, as a small JSON message:

   ```json
   {"text": "林晓彤 mentioned you in “周六爬山”: https://sj-test.example.org/community/t/…",
    "kind": "mention", "from": "林晓彤", "title": "周六爬山",
    "link": "https://sj-test.example.org/community/t/…", "chapter": "SanJose校友会（测试）", "at": "2026-12-30T18:04:00Z"}
   ```

   - The `text` line alone is enough to show a person, so the address can be a personal agent's
     inbound address or a chat tool's incoming-message address (Slack's takes exactly this).
   - The address is a secret the person holds, like a connection address. `https` only, public
     addresses only, five seconds, no retry.
   - **A delivery that is accepted counts as the person looking.** One that fails is left for the
     next steps. After ten failures in a row the address is switched off and a `notice` says so.
   - Lianwang never reads an answer from it. A personal agent that wants to act uses a connection, like any agent.
3. **Email: at most one until they look.** When an item arrives and nothing above took it, the
   person gets one email, "3 things are waiting in your inbox at SanJose校友会（测试）", with the first
   three lines and a link. **No further email is sent until they have looked** (on the site, through
   their agent, or through an accepted delivery). This replaces today's one email per reply.

   ```
   Subject: 3 things are waiting for you at SanJose校友会（测试）

   林晓彤 replied to “周六爬山”
   周立衡 mentioned you in “本周四读这篇论文”
   陈思远 sent you a message

   Open your inbox: https://sj-test.example.org/community/inbox
   To stop these emails, switch them off in My profile.
   ```

*Shown working when:* five items in a day produce exactly one email; after the inbox is opened, the
next item produces one more; with a personal agent's address set, each item arrives there and no
email is sent; an agent's `inbox` request lists them and no email follows (J3, J4).

## Part 4 · Messages, for those who want them

The design said "no messaging". It becomes each person's choice, kept as small as a message can be.

1. **On unless I switch it off**: "Members of this chapter may send me a message". The switch is in
   two places a person will find: at the top of their inbox, and in their profile. A member's profile shows
   "Send a message" when they accept messages, and says plainly that they do not when they do not.
2. **A message is one plain text, up to 1,000 characters, to one person**, in the same chapter.
   It becomes an inbox item. There is no conversation: an answer is another message, to someone who allows it.
3. **Limits:** 20 messages a day per sender; a muted member cannot send; I can switch messages off at any time.
4. **An admin can always write to a member of their chapter**, marked as from an admin, whatever
   the member's switch says. It is how a member is told why a post was removed. It is logged.
5. **Nobody but the receiver reads a message**: not the chapter's admins, not the platform's. A
   member who gets an unwelcome one switches messages off and tells an admin, who can mute the sender.
6. **Agents:** an agent that may act sends one with `{"do": "message", "to": "<member id>", "text": "…"}`,
   after asking its person; an agent on any mode reads them in the inbox.

*Shown working when:* A's message is in B's inbox and nowhere an admin can see; B switches messages off, and B's profile
then says so and A cannot send; the 21st message in a day is refused; an admin's message arrives
with B's switch off (J5).

## End-to-end test

| | Function | Journey |
|---|---|---|
| J1 | The inbox page and its count | A replies to B's post and names B in another. B's menu shows 2; the page lists both with links; opening it clears the count. C opening the inbox sees none of it. |
| J2 | Mentions | A reply with `@B's name` shows a link to B's profile and one item for B. An unknown name, a name two members share, a sixth name, and a reply through the global community each stay text with no item. A edits a post to add C: one item for C, none new for B. |
| J3 | One email until looked | Five items for B in a row: one email, with a count and the first three lines. B opens the inbox; a sixth item sends one more. With B's email switch off: none. |
| J4 | Agents and a personal agent's address | B's agent reads `inbox`: the items are listed, the count on the site clears, no email follows the next read item. B sets an address (a local test receiver): each new item is posted there with `text`, and no email is sent; the receiver refusing ten times switches the address off with a notice. A private-network address is refused when saved. |
| J5 | Messages | As Part 4's proof line. An acting agent sends one; a preparing agent is refused. |
| J6 | Notices | B's application to another chapter is approved; an admin deletes B's post; each is one notice with a link. |
| J7 | The real thing, by hand on the test chapters | A personal agent's address pointing at a Slack incoming address shows the line in Slack. Claude or ChatGPT, asked "anything for me?", lists the inbox. Not automated. |

Gaps, said plainly: no journey covers a member who changes their name after being mentioned (the
old text stays, the link still works). Whether a given personal-agent product accepts this JSON is
known only for Slack's incoming address; anything else is tried by hand.

## Tech stack

Nothing new. `src/lib/inbox.ts` adds items and decides how each is delivered; the post and reply
functions in `src/lib/community-write.ts` call it, so the forms and agents share it. The outgoing
request reuses the guard written for fetching pictures (`agent-picture.ts`). Turned down: keeping
mentions out of any list (the first version; it could not hold messages or notices, and gave one
email per mention); state per item (read, archived); a queue with retries for the personal agent's
address (email is the fallback); building text messages, WeChat or Slack into Lianwang (a personal
agent's address covers them, and each needs an account an open-source installation cannot assume).
Check command: `npm run check` and `npm run test:e2e`.

## What is stored

Additive, one schema file:

- `inbox_items`: chapter, person, kind, who it is from, a title, a text, a link, when. A chapter
  table, with a policy that also limits reading to its person. A doorway function adds the item for
  a reply written from another chapter, as the reply email's doorway does today.
- `memberships`: when the person last looked at this chapter's inbox, and when they were last emailed about it.
- `persons`: the personal agent's address, its count of failures in a row, and "members may message me".
  `notify_replies` keeps its column and takes the wider meaning.

## Build order

Each slice works without the next.

1. The inbox: the table, the page and its count, items for replies, one email until looked (replacing the email per reply).
2. Mentions, as items.
3. Agents: reading the inbox.
4. A personal agent's address.
5. Notices from the site.
6. Messages, and an admin's message.

## Decided with the user, 30 December 2026

1. Messages are on unless a person switches them off, and others can see which it is.
2. An agent reading the inbox counts as the person looking.
3. Admins cannot read members' messages. An admin can send one to any member of their chapter, for example a warning about posting too much.
4. Left for later: a notice that a connection is about to end (the site has no clock of its own; the agent already tells its person).
