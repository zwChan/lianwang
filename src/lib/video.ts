// Videos are not uploaded here. A pasted link to one is played in place. Only these players are ever embedded; any other link stays a link.

export type Video = { site: "YouTube" | "Bilibili" | "Vimeo"; player: string; poster: string | null };

/** Seconds from the ways a start time is written in a video address: 90, 90s, 1m30s, 1h2m3s. */
function seconds(value: string | null): number {
  const m = value?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

/**
 * The player for a video link, or null when the link is not a video we embed. The player
 * is loaded only when the reader taps play, so its address asks it to start at once, and
 * at the moment the link pointed to.
 */
export function videoFor(href: string): Video | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const first = url.pathname.split("/").filter(Boolean);
  const at = seconds(url.searchParams.get("t") ?? url.searchParams.get("start") ?? url.hash.match(/^#t=(.+)$/)?.[1] ?? null);
  if (host === "youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? first[0] : first[0] === "watch" ? url.searchParams.get("v") : ["shorts", "live", "embed"].includes(first[0]) ? first[1] : null;
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    // youtube-nocookie is YouTube's own player that sets no cookies until the video is played.
    return { site: "YouTube", player: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${at ? `&start=${at}` : ""}`, poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  if (host === "bilibili.com" && first[0] === "video" && /^BV[0-9A-Za-z]{10}$/.test(first[1] ?? "")) {
    const part = /^\d+$/.test(url.searchParams.get("p") ?? "") ? `&p=${url.searchParams.get("p")}` : "";
    return { site: "Bilibili", player: `https://player.bilibili.com/player.html?bvid=${first[1]}&autoplay=1${part}${at ? `&t=${at}` : ""}`, poster: null };
  }
  const vimeo = host === "vimeo.com" ? first : host === "player.vimeo.com" && first[0] === "video" ? first.slice(1) : [];
  if (/^\d+$/.test(vimeo[0] ?? "")) {
    // An unlisted video carries a key after its number; the player needs it.
    const key = /^[0-9a-f]{6,}$/.test(vimeo[1] ?? "") ? vimeo[1] : url.searchParams.get("h");
    return { site: "Vimeo", player: `https://player.vimeo.com/video/${vimeo[0]}?autoplay=1${key && /^[0-9a-f]+$/.test(key) ? `&h=${key}` : ""}${at ? `#t=${at}s` : ""}`, poster: null };
  }
  return null;
}

const BARE_URL = /(^|[^\](<"'`=])(https?:\/\/[^\s<>"'`，。；、！？）】》]+)/g;

/** The first video pasted into a text, for a card that shows only the beginning of a long post. */
export function firstVideo(markdown: string): { href: string; video: Video } | null {
  for (const m of markdown.matchAll(BARE_URL)) {
    const href = m[2].replace(/[.,;:!?)]+$/, "");
    const video = videoFor(href);
    if (video) return { href, video };
  }
  return null;
}

/** A text without its pasted addresses, for a short preview where an address is only noise. */
export function withoutBareUrls(markdown: string): string {
  return markdown.replace(BARE_URL, (_, before: string, url: string) => before + (url.match(/[.,;:!?)]+$/)?.[0] ?? "")).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
}

/**
 * Makes pasted web addresses into links. People paste a bare address, which
 * Markdown alone leaves as plain text. Addresses already written as Markdown
 * links, and Chinese punctuation right after an address, are left alone.
 */
export function linkBareUrls(markdown: string): string {
  return markdown.replace(BARE_URL, (_, before: string, url: string) => {
    const tail = url.match(/[.,;:!?)]+$/)?.[0] ?? ""; // sentence punctuation is not part of the address
    return `${before}<${url.slice(0, url.length - tail.length)}>${tail}`;
  });
}
