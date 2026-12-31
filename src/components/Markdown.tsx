import ReactMarkdown from "react-markdown";
import { linkBareUrls, videoFor } from "@/lib/video";
import { VideoTile } from "./VideoTile";

/**
 * Renders member- and organizer-written Markdown. Raw HTML is not rendered.
 * A pasted address becomes a link, and a pasted YouTube, Bilibili or Vimeo
 * address becomes a tile that plays the video in place.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        components={{
          a: ({ href, children }) => {
            // Only a bare address is played in place; a link the writer gave words to stays a link.
            const video = href && children === href ? videoFor(href) : null;
            if (video) return <VideoTile href={href!} video={video} />;
            // A mention: a member of this chapter, opened like any other page of the community.
            if (href?.startsWith("/community/members/")) return <a href={href} className="mention">{children}</a>;
            return (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            );
          },
          img: () => null,
        }}
      >
        {linkBareUrls(children)}
      </ReactMarkdown>
    </div>
  );
}
