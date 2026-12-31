// A mention is "@" and a member's name, exactly as their profile shows it. When a post or
// reply is saved the name becomes an ordinary link to that member, and that is all that is
// stored. Only a name exactly one active member of the chapter has counts: a guess would
// tell the wrong person.
import type { Tx } from "./db";

export const MAX_MENTIONS = 5;
const LINKED = /\[@[^\]]*\]\(\/community\/members\/([0-9a-f-]{36})\)/gi;

/** The members already named, as links, in a text. */
export const mentionedIn = (text: string): string[] => [...new Set([...text.matchAll(LINKED)].map((m) => m[1].toLowerCase()))];

/**
 * Turns each "@name" that names exactly one of `members` into a link to them, up to five
 * people in the whole text. Returns the text and everyone it now names.
 */
export function linkMentions(text: string, members: { id: string; name: string }[], self: string): { text: string; ids: string[] } {
  const count = new Map<string, number>();
  for (const m of members) count.set(m.name, (count.get(m.name) ?? 0) + 1);
  // Longest first, so "@David Park" is not read as a member called David.
  const known = members.filter((m) => m.id !== self && count.get(m.name) === 1 && m.name.trim() && !/[\[\]()\n]/.test(m.name)).sort((a, b) => b.name.length - a.name.length);
  const ids = mentionedIn(text);
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const hit = text[i] === "@" && text[i - 1] !== "[" && ids.length <= MAX_MENTIONS
      ? known.find((m) => text.startsWith(m.name, i + 1) && !(/[A-Za-z0-9]$/.test(m.name) && /[A-Za-z0-9]/.test(text[i + 1 + m.name.length] ?? "")))
      : undefined;
    if (!hit || (!ids.includes(hit.id) && ids.length >= MAX_MENTIONS)) {
      out += text[i];
      continue;
    }
    if (!ids.includes(hit.id)) ids.push(hit.id);
    out += `[@${hit.name}](/community/members/${hit.id})`;
    i += hit.name.length;
  }
  return { text: out, ids };
}

/** The same, against the active members of a chapter. */
export async function resolveMentions(tx: Tx, chapterId: string, self: string, text: string) {
  if (!text.includes("@")) return { text, ids: mentionedIn(text) };
  const members = await tx<{ id: string; name: string }[]>`
    select p.id, p.name from memberships m join persons p on p.id = m.person_id where m.chapter_id = ${chapterId} and m.status = 'active'`;
  return linkMentions(text, [...members], self);
}
