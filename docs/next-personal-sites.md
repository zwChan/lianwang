# Next: a personal site for each member

Status: **design, waiting for approval** (1 January 2027). Nothing here is built.
When built, this page is folded into [`design.md`](design.md) and [`agent-access.md`](agent-access.md) and removed.

## Goal

A member has a personal site: the place that says who they are and what they stand behind,
where every word was chosen and published by them. People read it as a website. Agents read
the same facts as data. The member builds and keeps it with their own agent.

**Measured by:** on a test chapter, a member's agent is told "make me a home page with my
projects and links", and a visitor who is not signed in opens the address and sees it; another
person's agent fetches the same address's data and answers "what is she working on?" from it.

**Out of scope, on purpose.** Lianwang builds nobody's site: no page builder, no themes to pick
from, no editor with blocks. No public network of sites, no search across them, no following, no
comments, no ranking. No AI model in the product. No address of its own for a person (no
`name.example.org`), because each one would need set-up by hand.

## Today

- A member has a **profile**: a short form, seen by members only.
- A chapter has **public pages**: HTML its admin pasted in, stored as data and shown in a sealed
  frame. The platform already treats a site as data, not as files on a server.
- Nothing lets a member publish anything to the public under their own name.

## Overview

```mermaid
flowchart LR
  subgraph Stored["Stored for one person: two records"]
    C["Code: one HTML document<br/>(its styles and its script)"]
    D["Data: one JSON document<br/>(what the person says about themselves)"]
  end
  A[The person's own agent] -- "writes, through its connection" --> C
  A -- "writes" --> D
  V[A visitor's browser] -- "GET /p/lin" --> S[Lianwang]
  S -- "sends the code in a sealed frame,<br/>with the data and the path handed to it" --> V
  O[Anyone's agent] -- "GET /p/lin/data.json" --> S
  S -- "the public data, as it is" --> O
```

The site is never built. On each visit Lianwang sends the person's code and hands it their data;
the code, running in the visitor's browser, draws the page. Lianwang does not read the data, so
there is nothing for it to maintain when a person changes what their site says or how it looks.

## Part 1 · What a personal site is

1. **Two records, and nothing else.**
   - **Code**: one HTML document, with its own styles and script. It is the template.
   - **Data**: one JSON document, in whatever shape the person and their agent chose.
2. **One address per person:** `https://<any site of the installation>/p/<name>`, where `<name>`
   is a short name the person picks once (lower-case letters, numbers, hyphens). The network
   home's address is the one shown and shared.
3. **Many pages, still two records.** Everything under the address goes to the same code:
   `/p/lin`, `/p/lin/projects`, `/p/lin/notes/2026-review`. The code is handed the path and
   decides what to draw from the data. A site of a thousand notes is a thousand entries in the
   data, not a thousand files.
4. **What the code is handed**, and all it is handed:

   ```js
   window.site = {
     data: { /* the person's JSON, as stored */ },
     path: "notes/2026-review",        // what follows /p/lin/
     address: "https://global.example.org/p/lin",
     owner: "林晓彤",                   // the person's name, so a page cannot claim to be someone else's
     updated: "2027-01-01T18:04:00Z"
   };
   ```

5. **A starting point, not a builder.** A new site starts with the platform's one plain code
   record, which draws a name, a line about the person, a few paragraphs and a list of links from
   data shaped like this, filled from the profile:

   ```json
   { "name": "林晓彤", "line": "Hiker and photographer in San Jose",
     "about": "…", "links": [{ "label": "LinkedIn", "url": "https://…" }] }
   ```

   The person's agent replaces either record whenever they ask. There is only this one starter.
6. **Sizes:** code up to 400 KB (as a page today), data up to 1 MB. That is roughly 300 pages
   of text. Beyond it, see the open questions.
7. **The last ten versions of each record are kept**, and the person can go back to one.

*Shown working when:* a new site shows the starter page from the profile; `/p/lin/projects`
and `/p/lin` are drawn by the same code from the same data (J1, J3).

## Part 2 · Who sees it, and the agent's copy of the truth

1. **The person chooses who can open it:** everyone, members of the installation only, or nobody
   (the start). Nothing is public until they choose it.
2. **The data is published as data** at `/p/<name>/data.json`, to the same audience. This is what
   makes the site a source of truth for agents: another person's agent reads the facts directly,
   without reading a web page. A key in the data that starts with `_` is private to the code and
   the owner's agent, and is left out of what is published and of what the page is handed.
3. **The page says whose it is.** Above the frame, in the site's own words and not the page's:
   "林晓彤's personal page. Written by them, not by <the organisation>." with a link to report it.
4. **The member profile links to it**, and a member's agent is given the address with the member's facts.
5. **A platform admin can take a site down**, which is logged and sends the person a notice in
   their inbox. A chapter's admin can report one.

*Shown working when:* a site set to "nobody" answers "not found" to a visitor; set to "everyone"
it opens without sign-in, and `data.json` returns the data without the `_` keys (J2).

## Part 3 · Safe to host under the organisation's name

Today only a chapter's admins publish HTML. Here any member can, in public, on the organisation's
address. So a personal site's code is sealed more tightly than a chapter's page:

1. **The same sealed frame** as every page: the code cannot read the visitor's sign-in or call the site.
2. **It cannot talk to any other website.** The frame carries a rule that blocks every outside
   request except pictures: no scripts or styles from elsewhere, no sending data out, no frames.
   The code can only draw what is in its data. This rules out tracking visitors and loading
   someone else's code, and it is also what keeps the site a statement of the person's own.
3. **No forms that send anywhere.** A personal page cannot ask a visitor for a password or anything else.
4. **Links are ordinary links**, opened by the visitor's own click.
5. **Only members have one.** A person removed from every chapter loses theirs from view.

*Shown working when:* code that tries to fetch another website, load an outside script, or post a
form is stopped by the browser, and the page still draws (J4).

## Part 4 · Built and kept through the person's own agent

1. **Reading:** `GET /agent/<key>/site` gives the agent both records, the address, who can see
   it, the limits, and the rules of Part 3 in plain words, so it writes code that will run.
2. **Writing:** one request replaces the code, the data, or both. On a connection that acts, it is
   saved at once; on one that prepares, it waits for the person, who sees it drawn before saving.
   The same two tools over the Model Context Protocol.
3. **Changing one thing is cheap:** the agent may send a small change to the data
   (`{"set": {"line": "…"}}` or `{"remove": ["links"]}`) without sending the whole document back.
4. **Without an agent:** the site's settings page shows both records as text with a preview, and the
   usual instructions to copy to any assistant and paste the answer back. No other editor.
5. **Pictures** are addresses. The agent stores one with the upload it already has and uses the address it gets.

*Shown working when:* an acting agent sets the data and the code in two requests and the public
address shows the result; a preparing agent's change waits and is previewed (J5).

## End-to-end test

| | Function | Journey |
|---|---|---|
| J1 | Starting a site | A member opens "My personal site", picks the name `lin`. The starter page shows their name and introduction from the profile. Nobody else can open it yet. |
| J2 | Who sees it; data for agents | Set to everyone: a visitor who is not signed in opens `/p/lin`, sees the owner line above the page, and `data.json` returns the data without `_` keys. Set to members only: the visitor is asked to sign in. Set to nobody: not found. |
| J3 | Many pages from two records | The data gets `notes` with two entries and the code a few lines that draw `path`. `/p/lin/notes/a` and `/p/lin/notes/b` show different notes; an unknown path shows what the code chose to show. |
| J4 | Sealed | Code that fetches another website, loads an outside script, and posts a form: each is stopped, the page draws, a picture from an https address shows. |
| J5 | The agent builds it | An acting agent reads `/site`, sets data, replaces code, changes one key. A preparing agent's change waits in "Waiting for me" with a preview. A read-only agent is refused. |
| J6 | Going back, and taking down | The person restores the previous code. A platform admin takes the site down; it is not found, the log says who, and the person has a notice. |
| J7 | The real thing, by hand on a test chapter | From Claude or ChatGPT: "make me a home page with my projects and links, then add a note". Not automated. |

Gaps, said plainly: what the code draws is inside a frame and made by script, so search engines
will index little of it; the title and description outside the frame are all they can count on.
No journey covers a data document near the 1 MB limit on a slow phone.

## Tech stack

Nothing new. The frame is the one pages use (`PageFrame`), given a stricter content rule for
personal sites. Saving goes through one function the settings page and the agent share.
Turned down: drawing the page on the server from a template language (Lianwang would then own a
template language and every bug in it); one record per page (thousands of rows a person's agent
must keep in step, for a site most people will keep to a few pages); an address of its own per
person (set-up by hand for each); letting the code call outside services (it would no longer be
the person's own statement, and the organisation's address could be used to track or to trick).
Check command: `npm run check` and `npm run test:e2e`.

## What is stored

Additive, one schema file. Two global tables, because a person is not a chapter's:

- `person_sites`: the person, their chosen name, the code, the data, who can see it, when it
  changed, and whether a platform admin took it down. One row per person: the two records are its two columns.
- `person_site_versions`: earlier code or data, ten of each kept.

## Build order

Each slice works without the next.

1. The table, the address, the starter, the three audiences, the owner line (J1, J2).
2. The stricter seal (J4).
3. The path handed to the code, and `data.json` (J2, J3).
4. The agent: read, replace, change one thing; waiting and preview on a preparing connection (J5).
5. Versions and going back; taking down, with the notice (J6).

## Open questions

1. **Public by the person's choice** (recommended), or members only for a first release? Public is
   what makes it a source of truth, and it is also the first content on the installation that an
   ordinary member, not an admin, shows the world under the organisation's address.
2. **No outside requests at all except pictures** (Part 3, rule 2): agreed? It stops a site embedding a
   video player or a map; those would be links.
3. **One data record of up to 1 MB**, or data split by path from the start? One is what you described
   and is simple. If sites grow past it, the data can later be split by its top-level keys and
   handed to the code a part at a time, without changing the code's contract (`site.data`, `site.path`).
4. The address `/p/<name>`: is `p` the right word, or `/~<name>`, or `/u/<name>`?
