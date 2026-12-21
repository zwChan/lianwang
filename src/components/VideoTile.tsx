"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { useTr } from "@/i18n/client";
import type { Video } from "@/lib/video";

/**
 * A linked video. Until the reader taps play it is a still tile, so a feed with many videos
 * opens fast and the video site hears nothing about who is reading. The tap loads the player.
 */
export function VideoTile({ href, video }: { href: string; video: Video }) {
  const tr = useTr();
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <span className="video">
        <iframe
          src={video.player} title={href} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        />
      </span>
    );
  }
  return (
    <span className="video">
      <button type="button" aria-label={tr("community.play_video_from", [video.site])} onClick={() => setPlaying(true)} data-testid="video">
        {video.poster && <img src={video.poster} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        <span className="play" aria-hidden />
        <span className="site">{video.site}</span>
      </button>
    </span>
  );
}
