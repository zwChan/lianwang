// Requests the site makes to an address a person or their agent gave it: fetching a picture,
// sending to a personal agent's address. The address must be https, and every address its
// name resolves to must be a public one, so the site cannot be used to reach a private network.
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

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

export class OutboundError extends Error {
  constructor(public why: "not_https" | "not_public" | "too_big" | "failed") {
    super(why);
  }
}

/** The address as a URL when the site may send to it at all: https, no sign-in in it, not a private address written as numbers. */
export function outboundUrl(address: string): URL {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new OutboundError("not_https");
  }
  if (url.protocol !== "https:" || url.username || url.password) throw new OutboundError("not_https");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) throw new OutboundError("not_public");
  return url;
}

export type Answer = { status: number; location?: string; body: Uint8Array };

/** One https request to a public address. Never follows a redirect by itself. */
export function send(address: string | URL, opts: { method?: "GET" | "POST"; json?: unknown; accept?: string; seconds: number; maxBytes: number }): Promise<Answer> {
  const url = outboundUrl(String(address));
  const payload = opts.json === undefined ? null : Buffer.from(JSON.stringify(opts.json));
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: opts.method ?? "GET", timeout: opts.seconds * 1000,
      headers: { "User-Agent": "lianwang", ...(opts.accept ? { Accept: opts.accept } : {}), ...(payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}) },
      // Checked at the moment of connecting, so a name cannot answer with a public address first and a private one after.
      lookup: (host, options, done) => lookup(host, { ...options, all: true }, (err, found) => {
        const list = Array.isArray(found) ? found : [];
        if (err || list.length === 0 || !list.every((a) => isPublicAddress(a.address))) return done(err ?? new OutboundError("not_public"), [] as never, 0);
        (done as (e: null, a: unknown, f?: number) => void)(null, options.all ? list : list[0].address, list[0].family);
      }),
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > opts.maxBytes) { req.destroy(); reject(new OutboundError("too_big")); } else chunks.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: new Uint8Array(Buffer.concat(chunks)) }));
      res.on("error", () => reject(new OutboundError("failed")));
    });
    req.on("timeout", () => req.destroy(new OutboundError("failed")));
    req.on("error", (e) => reject(e instanceof OutboundError ? e : new OutboundError("failed")));
    req.end(payload ?? undefined);
  });
}
