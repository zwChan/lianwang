# Next: mentioning a member

Status: **design, waiting for approval** (30 December 2026). Nothing here is built.
When built, this page is folded into [`design.md`](design.md) and [`agent-access.md`](agent-access.md) and removed.

## Goal

A member, or their agent, can name another member of the chapter in a post or a reply, and
that person is told once.

**Measured by:** a member writes `@` and a neighbour's name in a reply; the neighbour gets one
email with a link, and their agent, asked "did anyone mention me?", answers yes with that link.

**Out of scope, on purpose.** This is not a social network: no notification list on the site, no
unread counter, no mentioning a group or "everyone", no mentions across chapters, no picker that
suggests names as you type, no mentions in pages, news or event details.

## Today

A person is told only about replies to their own post or event (one email, which they can switch
off), and by the weekly email where a chapter sends it. `@name` in a post is plain text.

## Overview

```mermaid
flowchart LR
  W[Writer or their agent] -- "post or reply with @林晓彤" --> S[Site, on saving]
  S -- "exactly one active member has that name" --> L["the name becomes a link to her profile"]
  S -- "none, or two with that name" --> T[stays plain text]
  L -- "one email, unless she switched it off" --> M[林晓彤]
  L -- "posts and replies she is named in are marked for her agent" --> A[Her agent]
```

## Part 1 · Writing a mention

1. **A mention is `@` followed by a member's name, exactly as their profile shows it.** No new
   button and no picker. A line under the post and reply boxes says so.
2. **The site resolves it when the post or reply is saved.** It looks among the active members of
   that chapter for names that follow an `@`, longest name first, so "@David Park" is one person.
3. **Only an exact, single match counts.** No member with that name, or two members with it: the
   text stays as typed and nobody is told. Guessing would email the wrong person.
4. **A resolved mention is stored as an ordinary link** in the text, `[@林晓彤](/community/members/<id>)`.
   Nothing else is stored: no table and no database change. The post shows the name as a link to
   the member's profile, which opens in the same tab.
5. **At most five people per post or reply.** A sixth name stays plain text. This, with the
   existing limits (10 posts and 60 replies an hour), is what stops mentions being used to email a chapter.
6. **Own chapter only.** A reply written through the global community under another chapter's
   post resolves no mentions, because the writer is not a member there.
7. **Editing a post** resolves names again; only people newly named are told.

*Shown working when:* a reply with `@` and a member's name shows the name as a link to that
member; a name shared by two members, an unknown name, and a sixth name stay text (J1, J3).

## Part 2 · Telling the person

1. **One email per mention**, in the chapter's language: who named them, the post's title, and a link.
   No email address is shown to anyone, as with reply emails.
2. **One switch.** The profile's existing "email me when someone replies" becomes "…replies to me
   or mentions me". Off means neither.
3. **Never twice for one thing.** Someone who is both the post's author and named in the reply
   gets the reply email only. Naming yourself tells nobody.
4. **A muted member cannot post or reply, so cannot mention.**

*Shown working when:* the named member's inbox has one email with the link; with the switch off,
none; the post's author named in a reply gets one email, not two (J1, J2).

## Part 3 · Agents

This is where most use is expected, so the agent side is complete even though the site side is small.

1. **Writing:** an agent mentions the same way, with `@name` in the text of a post or reply. It
   learns names from what it reads (authors, repliers, organisers) or from its person. The answer
   to a post or reply lists who was named and told: `"mentioned": ["林晓彤"]`.
2. **Reading:** each post and reply an agent reads carries `mentions_you: true` when it names the
   agent's person. `GET /agent/<key>/posts?mentions=me` (and the same option on the `list_posts`
   tool) returns only those, newest first, and works with `since`. So "did anyone mention me?"
   is one request, and an agent that checks daily needs no email at all.
3. **Still no member list for agents.** An agent is not given the chapter's names to choose from;
   the rule that it never reads the member list stays.

*Shown working when:* an acting agent posts with `@name` and its answer lists that member; that
member's agent asks for `?mentions=me` and gets exactly that post (J4).

## End-to-end test

| | Function | Journey |
|---|---|---|
| J1 | Mention in a reply | Member A replies "@B's name 你周六来吗". Member B's browser shows the name as a link that opens B's profile. B's inbox has one email naming A and the post, with the link. |
| J2 | The switch, and no double email | B switches the email off; a second mention sends nothing. The post's author, named in a reply to their own post, gets one email. A names themselves: no email. |
| J3 | What does not count | An unknown name; a name two members share; a sixth name in one post; a mention in a reply written through the global community. Each stays plain text, with no email. |
| J4 | Agents | An acting agent posts with `@B's name`; the answer lists B. B's agent reads `posts?mentions=me` and gets that post, and `posts` shows it with `mentions_you: true`. |
| J5 | Editing | A edits a post to add `@C's name`: C gets one email, and B, already named, gets none. |

Gap, said plainly: no journey covers a member who changes their name later; an old mention keeps
the old name as its text and still links to them.

## Tech stack

Nothing new. One function in `src/lib/` finds and links mentions, called by the post and reply
functions in `src/lib/community-write.ts`, which the forms and the agent already share. The
email goes through `src/lib/notify.ts`. Turned down: a mentions table (needed only for a
notification list, which is out of scope); a picker (needs the member list in the browser and a
new component, for a feature mostly used through agents); resolving names when a post is shown
instead of when it is saved (a query on every view, and a mention would change when someone joins
with the same name). Check command: `npm run check` and `npm run test:e2e`.

## What is stored

Nothing new. A mention is a link inside the post's or reply's text.

## Build order

1. Finding and linking mentions on saving a post or reply; the link opens the profile in the same tab; the hint under the boxes.
2. The email, the reworded switch, the no-double rule, editing.
3. Agents: `mentioned` in the answer, `mentions_you`, `?mentions=me`.

## Open questions

1. Is typing the exact name acceptable without a picker? (Recommended: yes for now. If people on
   the site miss it, a picker can be added later without changing what is stored.)
2. Five people per post or reply: the right number?
