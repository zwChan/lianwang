// Pictures an agent adds: the image itself, or the address of one on the web, which the
// site fetches. Fetching for a stranger must never reach a private network, so the address
// must be https and every address its name resolves to must be a public one.
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { AgentError, as, type Agent } from "./agent";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "./limits";
import { putObject } from "./storage";

const PICTURES_PER_HOUR = 30;

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");

export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  const ip = mapped ? mapped[1] : address;
  const family = isIP(ip);
  return family !== 0 && !PRIVATE.check(ip, family === 6 ? "ipv6" : "ipv4");
}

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

function get(url: URL): Promise<{ status: number; location?: string; body: Uint8Array }> {
  if (url.protocol !== "https:" || url.username || url.password) throw new AgentError(400, "A picture's address must start with https:// and carry no sign-in.");
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ""))) throw new AgentError(400, "That address is not on the public internet.");
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: "GET", timeout: 10_000, headers: { Accept: "image/*", "User-Agent": "lianwang-picture-fetch" },
      // Checked at the moment of connecting, so a name cannot answer with a public address first and a private one after.
      lookup: (host, options, done) => lookup(host, { ...options, all: true }, (err, found) => {
        const list = Array.isArray(found) ? found : [];
        if (err || list.length === 0 || !list.every((a) => isPublicAddress(a.address))) return done(err ?? new Error("not public"), [] as never, 0);
        (done as (e: null, a: unknown, f?: number) => void)(null, options.all ? list : list[0].address, list[0].family);
      }),
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_UPLOAD_BYTES) { req.destroy(); reject(tooBig()); } else chunks.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: new Uint8Array(Buffer.concat(chunks)) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

/** Fetches a picture from a public https address, following one redirect. */
export async function fetchPicture(address: string): Promise<Uint8Array> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new AgentError(400, "A picture must be the address of an image, starting with https://.");
  }
  try {
    let res = await get(url);
    if (res.status >= 300 && res.status < 400 && res.location) res = await get(new URL(res.location, url));
    if (res.status !== 200) throw new AgentError(400, `The picture's address answered ${res.status}. Give an address that returns the image itself.`);
    return res.body;
  } catch (e) {
    if (e instanceof AgentError) throw e;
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
