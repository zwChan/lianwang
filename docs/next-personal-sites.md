# Next: a personal site for each member

Status: **approved 1 January 2027** (third version, with the user's answers at the end). Being built.
When built, this page is folded into [`design.md`](design.md) and [`agent-access.md`](agent-access.md) and removed.

## Goal

A member has a personal site: the place that says who they are and what they stand behind,
where every word was chosen and published by them. People read it as a website. Agents read
the same facts as data. The member sets it up and keeps it with their own agent, in minutes,
and it costs the installation almost nothing to host or to look after.

**Measured by:** on a test chapter, a member's agent is told "make me a home page with my
projects and links". It picks a template, fills in the data, and a visitor who is not signed in
opens the address and sees it, without the agent writing any HTML. Another person's agent
fetches the same address's data and answers "what is she working on?" from it.

**Out of scope, on purpose.** Lianwang builds nobody's site: no page builder, no editor with
blocks. No public network of sites, no search across them, no following, no comments, no
ranking. No AI model in the product. No address of its own for a person (no `name.example.org`),
because each one would need set-up by hand.

## Today

- A member has a **profile**: a short form, seen by members only.
- A chapter has **public pages**: HTML its admin pasted in, stored as data and shown in a sealed
  frame. The platform already treats a site as data, not as files on a server.
- Nothing lets a member publish anything to the public under their own name.

## Overview

```mermaid
flowchart LR
  subgraph Shared["Shared by everyone: a few templates"]
    T["Template: one HTML document<br/>(layout, styles, script)<br/>and the shape of data it draws"]
  end
  subgraph Mine["One person's site"]
    D["Data: one JSON document<br/>(what the person says about themselves)"]
    B["Own code, only if they branched<br/>from a template"]
  end
  A[The person's own agent] -- "picks a template, fills the data" --> D
  A -. "rarely: branches and edits" .-> B
  V[A visitor's browser] -- "GET /u/lin" --> S[Lianwang]
  S -- "sends the code in a sealed frame<br/>and hands it the public data and the path" --> V
  O[Anyone's agent] -- "GET /u/lin/data.json" --> S
```

The idea is Teamup's: **code and data are kept apart, a template holds blanks and never
anyone's answers, and a template is code kept in the database.** Most people use a template as
it is, so most sites are one record of data. Lianwang never builds a site: on each visit it sends
the code and hands it the data, and the code draws the page in the visitor's browser.

## Part 1 · Templates

1. **A template is one HTML document** (layout, styles and script) **and a description**: its name,
   what it is for in a sentence, the shape of the data it draws, and a sample of that data.
2. **A few ready-made templates come with the platform**, as files in the repository written to
   the database when it is set up, as Teamup's are. To start with, three:

   | Template | For | Its data, in short |
   |---|---|---|
   | `card` | One page: who I am and where to find me | name, a line, about, links |
   | `notes` | A home page and things I wrote, each with its own address | the same, and `notes`: title, date, text |
   | `portfolio` | Projects or work, with pictures | the same, and `projects`: title, picture, text, link |

3. **A site follows its template.** When a ready-made template is improved, every site on it
   improves; nobody's agent has to do anything. So a ready-made template may change how it looks
   and may draw more, and may never stop drawing data of the shape it described. A test draws
   every template with its sample and with the previous version's sample.
4. **Branching is a plain copy.** A person who wants their own layout asks their agent to branch: the
   template's code is copied into the person's own code record, and that is the end of the link.
   Their site no longer follows anything. Going back is applying a template again, any template.
5. **Anyone can publish a template, and agents can find them.** A member, through their agent or
   the settings page, saves their own code as a template under a name and a sentence of purpose.
   It holds the code and the shape of the data, never the person's data. Before writing new code,
   an agent searches the templates (`?q=`) and sees each one's purpose, its data shape, who made it
   and how many sites use it, so that people reuse a template instead of making another. A person
   may publish up to five, and may change or withdraw their own.
6. **A template cannot widen what is allowed.** Ready-made, published or branched, all code runs under
   the seal of Part 3.

*Shown working when:* two members on `card` both show the improved layout after the template
changes, and a third who branched keeps theirs; a member publishes a branch and another's agent finds it by a word of its purpose (J3).

## Part 2 · A person's site

1. **One record of data**, a JSON document, in the shape the chosen template describes. For most
   people that is the whole site.
2. **One address per person:** `https://<any site of the installation>/u/<name>`, where `<name>`
   is a short name the person picks once (lower-case letters, numbers, hyphens).
3. **Many pages, still one record.** Everything under the address goes to the same code:
   `/u/lin`, `/u/lin/notes/2026-review`. The code is handed the path and draws the matching
   entry. A site of a thousand notes is a thousand entries in the data.
4. **What the code is handed**, and all it is handed:

   ```js
   window.site = {
     data: { "name": "林晓彤", "line": "Hiker and photographer in San Jose", "links": [ … ], "notes": [ … ] },
     path: "notes/2026-review",        // what follows /u/lin/
     address: "https://global.example.org/u/lin",
     owner: "林晓彤",                   // from the account, so a page cannot claim to be someone else's
     updated: "2027-01-01T18:04:00Z"
   };
   ```

5. **Starting is one choice.** A member opens "My personal site", picks a name and a template,
   and the data starts filled from their profile. It is visible to nobody until they say so.
6. **Sizes:** data up to 1 MB, roughly 300 pages of text; own code up to 400 KB.
7. **The last ten versions of the data, and of own code, are kept**, and the person can go back.

*Shown working when:* a new site on `card` shows the member's name and introduction; on `notes`,
`/u/lin/notes/a` and `/u/lin/notes/b` show different notes from the one record (J1, J2).

## Part 3 · Safe for the installation, and blind to everything that is not public

Today only a chapter's admins publish HTML. Here any member can, in public, on the
organisation's address. What protects the installation and its members:

1. **It is handed nothing but its own public data**: the five things above. Nothing about the
   visitor, not even whether they are signed in, and nothing from the community or the member list.
2. **It cannot reach anything of Lianwang's that is not public.** It runs in the sealed frame every
   page uses: a stranger to the site, with no sign-in cookie and no way to act as the visitor.
3. **It may load anything that is public**, from Lianwang or from any website: data, pictures,
   a video player, a map. That runs in the visitor's browser and costs the installation nothing,
   so it is not restricted. What it gets is what any stranger would get.
4. **A key in the data that starts with `_` stays private**: kept for the owner and their agent,
   never handed to the page and never published.
5. **The page says whose it is**, above the frame and in the site's own words: "林晓彤's personal
   page. Written by them, not by <the organisation>."
6. **Who can open it is the person's choice:** everyone, members of the installation, or nobody.
   Only the person sets this, on the site; an agent cannot make a site public.
7. **A platform admin can take a site down**, which is logged and sends the person a notice. Only
   members have a site; someone removed from every chapter loses theirs from view.

What this leaves open, said plainly: because a page may call other websites, its code can
count visits, and can show a form and send what a visitor types somewhere else. The owner line,
and a platform admin's power to take a site down, are what answer that.

*Shown working when:* code that reads the visitor's cookie or calls a members-only address of
Lianwang gets nothing, while a public address answers; the `_` keys are in neither the page nor
`data.json` (J4).

## Part 4 · Easy for an agent

1. **One read tells the agent everything:** `GET /agent/<key>/site` gives the templates (name,
   purpose, data shape, sample), the person's site (template, data, address, who can see it,
   whether they branched), the limits, and the rules
   of Part 3 in plain words.
2. **The usual job is data only:** "use `notes`, here is the data". No HTML is written. The answer
   says what was saved and lists anything in the data the template does not expect, or expects
   and did not get, so the agent corrects itself. These are remarks, not refusals.
3. **Changing one thing is cheap:** `{"set": {"line": "…"}}`, `{"add": {"notes": {…}}}` or
   `{"remove": ["links"]}`, without sending the whole document back.
4. **Branching and own code** are there for the agent that is asked for a layout no template has.
5. **Modes as everywhere:** on a connection that acts, it is saved at once; on one that prepares,
   it waits for the person, who sees it drawn before saving.
6. **Without an agent:** the settings page has the template choice, the data as text with a
   preview, and the usual instructions to copy to any assistant and paste back. No other editor.
7. **Data for other agents:** `/u/<name>/data.json` gives the public data and which template's
   shape it is in, to the same audience as the site.

*Shown working when:* an acting agent reads `/site`, chooses `notes`, sets the data, adds one
note, and the public address shows it; a wrong shape is answered with a remark naming the key (J5).

## End-to-end test

| | Function | Journey |
|---|---|---|
| J1 | Starting a site | A member opens "My personal site", picks the name `lin` and the template `card`. The page shows their name and introduction from the profile. Nobody else can open it yet. |
| J2 | Who sees it; many pages; data for agents | Set to everyone: a visitor who is not signed in opens `/u/lin` and sees the owner line. On `notes`, two notes have two addresses. `data.json` returns the data without `_` keys. Members only: the visitor is asked to sign in. Nobody: not found. |
| J3 | Following, branching, publishing and finding | The `card` template changes: two sites on it show the change. A third branched before and keeps its own code; applying `card` again puts it back. A member publishes their branch as a template; another member's agent finds it by a word of its purpose and uses it. |
| J4 | Sealed and blind | As Part 3's proof line, with code in a branch that tries each thing. |
| J5 | The agent sets it up | As Part 4's proof line. A preparing agent's change waits in "Waiting for me" with a preview. A read-only agent is refused. |
| J6 | Going back, and taking down | The person restores the previous data. A platform admin takes a site down: not found, logged, and the person has a notice. |
| J7 | The real thing, by hand on a test chapter | From Claude or ChatGPT: "make me a home page with my projects and links, then add a note". Not automated. |

Gaps, said plainly: what the code draws is inside a frame and made by script, so search engines
will index little of it; the title and description outside the frame are all they can count on.
No journey covers a data document near the 1 MB limit on a slow phone.

## Tech stack

Nothing new. The frame is the one pages use (`PageFrame`), with a stricter content rule.
Ready-made templates are files in `templates/sites/`. Saving goes through one function the
settings page and the agent share. Turned down: a copy of the template in every site (Teamup
does this for projects, where a team's work depends on it; for a home page it would mean a
thousand copies to look after and no way to improve them); drawing the page on the server from a
template language (Lianwang would own that language and its bugs); one record per page; an
address of its own per person; forbidding the code every outside request (the first design: it over-constrained what runs in the visitor's own browser at no cost to the installation); the address `/@name` (the best known form, and `@` at the start of a path has a meaning of its own in the framework). Check command:
`npm run check` and `npm run test:e2e`.

## What is stored

Additive, one schema file. Three global tables, because a person is not a chapter's:

- `site_templates`: key, name, purpose, data shape, sample, code, who published it, and whether it is ready-made.
- `person_sites`: the person, their chosen name, the template it follows, the data, own code when
  branched, who can see it, when it changed, and whether
  a platform admin took it down. One row per person.
- `person_site_versions`: earlier data or own code, ten of each kept.

## Build order

Each slice works without the next.

1. Templates in the database from files, with the check; the `card` template; a person's site on it at its address, with the three audiences and the owner line (J1, part of J2).
2. The seal: handed only public data, blind to what is not public, `_` keys (J4).
3. The path, the `notes` and `portfolio` templates, and `data.json` (J2).
4. The agent: read, choose a template, set and change data, remarks; waiting and preview on a preparing connection (J5).
5. Branching and own code; following a changed template (J3).
6. Versions and going back; publishing and finding templates; taking down, with the notice (J3, J6).

## Decided with the user, 1 January 2027

1. Public by the person's choice; a new site is visible to nobody.
2. A site's code may load any public data or page from anywhere; it is not handed, and cannot reach, anything that is not public.
3. A site follows its template. A branch is a plain copy with no link back; "going back" is applying a template.
4. Agents can search the templates, and members can publish theirs, so that templates are reused.
5. Start with `card`, `notes` and `portfolio`.
6. The address is `/u/<name>`, the common form for a person's page.
