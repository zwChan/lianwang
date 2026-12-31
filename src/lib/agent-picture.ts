// Pictures an agent adds: the image itself, or the address of one on the web, which the
// site fetches. Fetching for a stranger must never reach a private network, so the address
// must be https and every address its name resolves to must be a public one.
import { AgentError, as, type Agent } from "./agent";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "./limits";
import { OutboundError, send } from "./outbound";
import { putObject } from "./storage";

export { isPublicAddress } from "./outbound";

const PICTURES_PER_HOUR = 30;

/** The kind of picture these bytes are, read from the bytes themselves and never from what the sender says. */
export function pictureType(b: Uint8Array): { type: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { type: "image/png", ext: "png" };
  if (starts(0xff, 0xd8, 0xff)) return { type: "image/jpeg", ext: "jpg" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { type: "image/gif", ext: "gif" };
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { type: "image/webp", ext: "webp" };
  return null;
}

const tooBig = () => new AgentError(400, `A picture can be at most ${MAX_UPLOAD_MB} MB.`);

/** Fetches a picture from a public https address, following one redirect. */
export async function fetchPicture(address: string): Promise<Uint8Array> {
  const get = (to: string | URL) => send(to, { accept: "image/*", seconds: 10, maxBytes: MAX_UPLOAD_BYTES });
  try {
    let res = await get(address);
    if (res.status >= 300 && res.status < 400 && res.location) res = await get(new URL(res.location, address));
    if (res.status !== 200) throw new AgentError(400, `The picture's address answered ${res.status}. Give an address that returns the image itself.`);
    return res.body;
  } catch (e) {
    if (e instanceof AgentError) throw e;
    const why = e instanceof OutboundError ? e.why : "failed";
    if (why === "too_big") throw tooBig();
    if (why === "not_https") throw new AgentError(400, "A picture must be the address of an image, starting with https:// and carrying no sign-in.");
    throw new AgentError(400, "The picture could not be fetched. Its address must be on the public internet and answer within ten seconds.");
  }
}

/** Stores a picture for the agent's person, like one they uploaded themselves, and returns its address on the site. */
export async function storePicture(a: Agent, bytes: Uint8Array, name = "picture"): Promise<string> {
  if (a.mode !== "act") throw new AgentError(403, "Only a connection that may act can add pictures.");
  if (bytes.length > MAX_UPLOAD_BYTES) throw tooBig();
  const kind = pictureType(bytes);
  if (!kind) throw new AgentError(400, "Only PNG, JPEG, WebP and GIF pictures can be added.");
  const id = crypto.randomUUID();
  const key = `${a.chapter.id}/${id}.${kind.ext}`;
  await as(a, async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`
      select count(*)::int as n from assets where chapter_id = ${a.chapter.id} and created_by = ${a.person.id} and created_at > now() - interval '1 hour'`;
    if (n >= PICTURES_PER_HOUR) throw new AgentError(429, "Too many pictures in the last hour. Try again later.");
    await tx`insert into assets (id, chapter_id, filename, content_type, size, storage_key, created_by)
             values (${id}, ${a.chapter.id}, ${name.slice(0, 200)}, ${kind.type}, ${bytes.length}, ${key}, ${a.person.id})`;
  });
  await putObject(key, bytes, kind.type);
  return `/files/${id}.${kind.ext}`;
}

/** A picture as an agent names it: one already on this site, the address of one elsewhere, or a file an assistant passes on. */
export async function pictureFrom(a: Agent, given: unknown): Promise<string | null> {
  const address = typeof given === "string" ? given.trim() : given && typeof given === "object" ? String((given as { download_url?: unknown }).download_url ?? "") : "";
  if (!address) return null;
  const own = /^(?:https?:\/\/[^/]+)?(\/files\/[0-9a-f-]{36}\.(?:png|jpg|webp|gif))$/.exec(address);
  if (own && (address.startsWith("/") || address.startsWith(a.origin))) return own[1];
  const name = given && typeof given === "object" ? String((given as { file_name?: unknown }).file_name ?? "picture") : "picture";
  return storePicture(a, await fetchPicture(address), name);
}
