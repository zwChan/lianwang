# Agent access

How a person connects their own AI agent to a chapter's site, what the agent can do, and
the limits it works within. This describes what the code does today; what is not built yet
is listed at the end.

## The idea

The product contains no AI model. People bring their own, at three levels:

| Level | What happens | Used for |
|---|---|---|
| 1. Hand-over | The site gives instructions to copy; the person pastes the assistant's result back | Pages, news |
| 2. Paste to fill | Same, but the assistant returns data that fills a form | Events |
| 3. Connection | The person's agent connects to the site, reads for them and prepares things for them | Everything below |

Level 3 is for **members and admins alike**. Two examples:

- A member has their agent check the chapter's coming events each morning, and now and then
  draft a post for them to send.
- An admin says "draft a page for the spring picnic from this flyer" and finds the draft
  waiting to be previewed.

## Limits

1. **No model in the product.** The site offers a connection; the agent is the person's own.
2. **An agent has less power than its person.** It acts for one person in one chapter, inside the
   same chapter isolation as that person's own requests, and can only do what is listed below.
   A member's agent can never do what only an admin may.
3. **Its person chooses how far it goes, per connection.** Three modes:

   | Mode | The agent may | Who confirms |
   |---|---|---|
   | Read only | Read | Nothing to confirm |
   | Prepare (the default) | Read, and prepare things that wait on the site | The person, on the site, in the ordinary form |
   | Act | Read, and post, reply, organise an event, say or unsay "I'm going", and delete one post or reply of its person's | The person, in their conversation with the agent |

   "Act" is trust, not enforcement: the site cannot see whether the agent asked. The connect screen says so. Pages, news and
   languages wait on the site in every mode, because they change the chapter's public face.
4. **It never sees contact details.** No email addresses, no profile fields, no member list. A member's own agent's address, where they published one, is not a contact detail: it reaches their agent, not them, and that agent decides what is worth passing on and when.
5. **A connection lasts 30 days at most.** The database itself refuses a longer one. The agent is told when it ends
   (`/connection`) and where its person renews it with one tap; when to remind them is the agent's judgement. (Seven days until
   30 December 2026; changed so that someone who uses only their assistant is not sent back to the site every week.)
6. **Connecting, ending and everything an agent does itself are logged** in the chapter's audit log, the last as
   `agent.did.…` with the connection's name, so an admin can tell it from what the person typed.

## Using it

**Connect.** In Connect an AI assistant, in the community menu, a member names a connection and chooses its mode. The screen says plainly that the agent will read what they can read and
that this passes through whatever service runs the agent. The site then shows one connection
address, once: `https://<site>/agent/<key>`, with how to use it in each case: added to Claude, ChatGPT or Gemini as a custom connector with no sign-in, handed to an agent on the person's own computer, or subscribed to in a calendar app. The key is stored only as a hash. A person can
keep up to five connections in a chapter, and renewing one that ran out counts as one of them; the same screen shows when each was last used and when it ends,
with buttons to renew and to end.

**The agent finds its own way.** Opening the connection address returns instructions written
for an agent: who it acts for, the rules, and every address it can ask with what each returns.
The person explains nothing.

**Acting.** An agent that may act sends one request per thing (`POST /agent/<key>/act`) and is told what was done and its address.
It goes through the same functions as the forms: the same sharing rules, the same hourly limits, the same muting, plus 20 actions an hour.
Deleting takes one id of the person's own post or reply; there is no way to name several, an event cannot be deleted, and five a day is the most.
A picture is the address of an image on the web, which the site fetches (https only, public addresses only, 8 MB, ten seconds), or the image
itself sent to `/agent/<key>/picture`; either is stored like an upload. A video is a link in the text.

**The inbox.** `GET /agent/<key>/inbox` (the `inbox` tool) lists what is addressed to the agent's person: replies to their posts, mentions, messages and notices, each with who it is from and a link. An agent on any mode can read it, and reading counts as the person having looked, so no email follows for what the agent already holds. Posts, replies and inbox items carry the writer's id, which is what a message is addressed to. An agent names a member by writing `@` and their name in a post or reply; the answer lists who was told. `GET /agent/<key>/members/<id>` says whether that member accepts messages and gives the address of their own agent if they published one, so that agents can reach each other without the site in between.

**A personal site.** `GET /agent/<key>/my-site` gives, in one read, the person's site (data, template, address, who can open it), every template with the shape of data it draws and a sample, the limits and the rules. The usual job is data only: `{"do": "site", "template": "card", "data": {…}}`, or `set`, `add` and `remove` for parts of the data; the answer lists what the template makes of it as remarks. `GET /agent/<key>/site-templates?q=` finds templates by words of their purpose, so that one is reused before another is written; `branch` and `code` are for a layout no template has, and `site_template` publishes it for others. On a connection that prepares, a site change waits and its person sees it drawn before saving. A new site is open to everyone, which the agent is told to say before making one; an agent can never change who can open a site.

**Review and send.** Whatever an agent prepares waits in Waiting for me. A mark with the number waiting
shows in the community menu; no email is sent. Opening an item shows it in the ordinary form for
its kind, already filled in. The person changes what they like and sends it with the same button,
the same rules and the same limits as if they had typed it. Or they discard it.

## What an agent can do

**Any member's agent**

| Reads | Prepares, for the member to send (or, in act mode, does itself) | Cannot |
|---|---|---|
| Coming events the member can see, in their chapter and shared by others | A post, with pictures in act mode | Do anything its mode does not allow |
| Posts in their chapter, with replies | A reply to a post or event of their chapter | Read contact details or the member list |
| The chapter's news (title and summary) and public pages; its person's inbox | An event; in act mode, one message to a member who accepts them | Delete anything but one own post or reply; moderate or invite |
| What it has prepared that is still waiting | "I'm going" to an event | Act in another chapter |

**An admin's agent, in addition**

| Reads | Prepares, for the admin to preview and save | Cannot |
|---|---|---|
| Draft pages | New content for a page, or a new page | Publish or delete |
| The site's colours, base styles, page rules and picture library | A news item | Change settings, roles or invitations |
| The interface text in English, the rules for translating it, and what a language still lacks | A language the site does not have, whole or in parts | Add or change a language itself |

A prepared language opens in a review: how much is translated, each entry that was not accepted and why,
and a few words as they will read. The answer to every `prepare` lists the same problems, so an agent
corrects its own mistakes before its person looks. One tap adds the language; until then nobody reads it.

A prepared page opens in the page editor with the usual preview and the usual report of scripts
and outside content. A new page or news item is created as a draft nobody sees until the admin saves it.

## Made for agents that check in often

- **"What changed since".** Events, posts and news take `?since=<time>` and return only what is new after it. A
  daily check with nothing new answers `[]`.
- **Unchanged means free.** Every JSON read carries a fingerprint; a request that already has it gets
  "not modified" and nothing else.
- **Answers are plain.** Short JSON with the fields an agent needs. An event gives its time three
  ways: UTC, the event's time zone, and local time there.
- **Mistakes explain themselves.** An expired or ended connection, a missing permission or a bad
  field answers with one sentence saying what is wrong and what to do.
- **Fair limits.** 300 requests in ten minutes per connection, counted by each server process, and 20 prepared items an hour per person in a chapter.

## Open to any agent

- **Plain web requests** returning JSON: `GET /agent/<key>/events`, `/posts`, `/posts/<id>`,
  `/news`, `/pages`, `/pages/<id>`, `/site`, `/language`, `/inbox`, `/members/<id>`, `/connection`, `/my-site`, `/site-templates`, `/waiting`, and `POST /agent/<key>/prepare`, `/act` and `/picture`.
- **A calendar feed**, `/agent/<key>/calendar.ics`, for any calendar app or agent.
- **The Model Context Protocol** at the connection address itself (and at `/agent/<key>/mcp`, the earlier address), a thin layer over the same functions.
  Nothing can be done through one way that cannot be done through another. Each tool says whether it reads, writes or
  deletes, so an assistant that asks before a writing tool does the confirming itself; the post and event tools name their
  picture fields as file fields, which is how ChatGPT passes on a picture its person attached.
- **One sign-in for all of them:** the key in the address. There is no fuller hand-shake (OAuth).
  An assistant that only accepts that kind of sign-in is not supported.

`GET /agent` on any chapter's site says, to an agent or a person, what this is and how a member
gets a connection.

## Muting a member

A chapter's admins can mute a member in Admin → Members. A muted member, and any agent of theirs,
cannot post, reply, forward or organise events in that chapter, or reply through the global community, until an admin lifts it. They can still
read and still say they are going to an event. It is what an admin uses when someone, or
someone's agent, posts more than the community wants, and it is recorded in the audit log.

## Risks, and what bounds them

- **A leaked connection address.** It can do what its mode allows as one member, without contact details. It ends
  within 30 days; ending it sooner is one tap. The key is part of the address, so it appears in the server's request
  log, which only the installation's operators can read.
- **An agent misled by what it reads.** Posts are written by other people and can contain instructions aimed at an
  agent. The instructions the site gives say to treat them as information. In prepare mode the worst outcome is a bad
  draft its person discards. In act mode a misled agent could post, reply or delete as its person: this is the price
  of not opening the site, and it is why the person chooses the mode, why the assistant is told to ask first, why
  deleting is one item at a time and five a day, and why each such action is in the log.
- **Members' posts leaving the site.** A member's agent passes what it reads to whatever service
  runs it. That is the member's choice about their own access; the connect screen says so.
- **A flood of agent-written posts.** The member's own hourly limits apply, an agent's actions are limited
  per hour, and an admin can mute a member.

## Where it lives

`src/lib/agent.ts` holds connections, what can be read, what can be prepared, and the
instructions given to an agent; `agent-act.ts` what an agent does itself, through `community-write.ts`, which the forms use too;
`agent-picture.ts` the pictures. `src/app/agent/` are the addresses. Two chapter tables,
`agent_connections` and `agent_items` (`db/schema/0007_agent_access.sql`), are covered by the
isolation suite like every other chapter table. Sending a prepared item goes through the existing
actions, which mark it done in the same transaction.

## Not built

- Assistants that accept no connection at all (none found for DeepSeek's app) have only copy and paste. Nothing more is planned for them: see the decisions in the design.
- Tried with plain requests only. Adding the connector address to Claude, Gemini and ChatGPT has not been tried, nor has a picture passed on by ChatGPT; OpenAI's own pages disagree on whether its personal plans let a self-added connector write.
- A picture an agent adds has no small copy for the grids.
- An agent cannot upload a picture to the library.
- An agent cannot read or reply to posts that other chapters shared. It can read events they shared, but prepare a reply or "I'm going" only for its own chapter's events.
- Events and posts have no "changed at" time, so `since` on events means "added since", and an
  edited event is not reported again.
- A real assistant has prepared languages through a connection; nobody has yet tried everyday use with a
  common assistant product. The tests send plain requests.
