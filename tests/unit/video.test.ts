import { describe, expect, it } from "vitest";
import { firstVideo, linkBareUrls, videoFor, withoutBareUrls } from "@/lib/video";

const player = (href: string) => videoFor(href)?.player ?? null;

describe("video links", () => {
  it("turns the usual shapes of a video address into its player", () => {
    const yt = "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1";
    for (const href of ["https://www.youtube.com/watch?v=jNQXAC9IVRw", "https://youtu.be/jNQXAC9IVRw?si=AbC", "https://m.youtube.com/watch?v=jNQXAC9IVRw&list=x", "https://music.youtube.com/watch?v=jNQXAC9IVRw", "https://www.youtube.com/shorts/jNQXAC9IVRw", "https://youtube.com/live/jNQXAC9IVRw"]) {
      expect(player(href)).toBe(yt);
    }
    expect(videoFor("https://youtu.be/jNQXAC9IVRw")?.poster).toBe("https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg");
    expect(player("https://www.bilibili.com/video/BV1GJ411x7h7/?spm=1")).toBe("https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1");
    expect(player("https://vimeo.com/76979871")).toBe("https://player.vimeo.com/video/76979871?autoplay=1");
    expect(player("https://player.vimeo.com/video/76979871")).toBe("https://player.vimeo.com/video/76979871?autoplay=1");
    expect(player("https://vimeo.com/76979871/abcdef1234")).toBe("https://player.vimeo.com/video/76979871?autoplay=1&h=abcdef1234");
  });

  it("starts where the link pointed", () => {
    expect(player("https://youtu.be/jNQXAC9IVRw?t=90")).toBe("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1&start=90");
    expect(player("https://www.youtube.com/watch?v=jNQXAC9IVRw&t=1m30s")).toBe("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1&start=90");
    expect(player("https://www.youtube.com/watch?v=jNQXAC9IVRw&t=1h2m3s")).toBe("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1&start=3723");
    expect(player("https://www.youtube.com/watch?v=jNQXAC9IVRw&t=soon")).toBe("https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=1");
    expect(player("https://www.bilibili.com/video/BV1GJ411x7h7?p=2&t=65")).toBe("https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1&p=2&t=65");
    expect(player("https://vimeo.com/76979871#t=1m5s")).toBe("https://player.vimeo.com/video/76979871?autoplay=1#t=65s");
  });

  it("embeds nothing else", () => {
    for (const href of ["https://example.org/watch?v=jNQXAC9IVRw", "https://youtube.com.evil.example/watch?v=jNQXAC9IVRw", "https://www.youtube.com/watch?v=short", "https://www.youtube.com/watch?v=jNQXAC9IVRw\"><script>", "https://www.youtube.com/playlist?list=PLx", "https://www.bilibili.com/video/BV1GJ411x7h7?p=2%26x", "javascript:alert(1)", "https://b23.tv/abc", "not a url"]) {
      const got = player(href);
      if (href.includes("p=2%26x")) expect(got).toBe("https://player.bilibili.com/player.html?bvid=BV1GJ411x7h7&autoplay=1");
      else expect(got).toBeNull();
    }
  });

  it("links pasted addresses and leaves written links alone", () => {
    expect(linkBareUrls("看这个 https://example.org/a?b=1。很好")).toBe("看这个 <https://example.org/a?b=1>。很好");
    expect(linkBareUrls("https://youtu.be/jNQXAC9IVRw")).toBe("<https://youtu.be/jNQXAC9IVRw>");
    expect(linkBareUrls("See https://example.org/x.")).toBe("See <https://example.org/x>.");
    expect(linkBareUrls("[报名](https://lu.ma/x) and <https://example.org>")).toBe("[报名](https://lu.ma/x) and <https://example.org>");
  });

  it("finds the first video of a long post, and previews a text without its addresses", () => {
    const post = "Notes at https://example.org/notes.\n\nhttps://youtu.be/jNQXAC9IVRw?t=5\n\nMore words.";
    expect(firstVideo(post)?.href).toBe("https://youtu.be/jNQXAC9IVRw?t=5");
    expect(firstVideo("[watch](https://youtu.be/jNQXAC9IVRw) and https://example.org")).toBeNull();
    expect(withoutBareUrls(post)).toBe("Notes at .\n\nMore words.");
    expect(withoutBareUrls("[watch](https://youtu.be/jNQXAC9IVRw)")).toBe("[watch](https://youtu.be/jNQXAC9IVRw)");
  });
});
