import type { VideoItem } from "@cursed/shared";
import { useState } from "react";
import { useVideos } from "../hooks";

const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Shows the thumbnail first; the YouTube player only loads when someone presses play. */
function Video({ video }: { video: VideoItem }) {
  const [playing, setPlaying] = useState(false);
  return (
    <article>
      <div className="relative aspect-video overflow-hidden bg-coal">
        {playing ? (
          <iframe
            className="absolute inset-0 size-full"
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <button type="button" className="group absolute inset-0" onClick={() => setPlaying(true)} aria-label={`Play ${video.title}`}>
            <img src={video.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
            <span className="absolute inset-0 flex items-center justify-center bg-night/25 group-hover:bg-night/5">
              <span className="flex size-14 items-center justify-center bg-blood">
                <svg viewBox="0 0 24 24" className="ml-0.5 size-7" fill="white" aria-hidden="true">
                  <path d="M7 4l13 8-13 8z" />
                </svg>
              </span>
            </span>
          </button>
        )}
      </div>
      <h3 className="mt-3 line-clamp-2 text-lg/snug font-semibold">{video.title}</h3>
      <p className="mt-1 text-sm text-dust">{date.format(new Date(video.published))}</p>
    </article>
  );
}

export function VideoGrid({ limit }: { limit: number }) {
  const videos = useVideos();
  if (videos.state === "loading") return <p className="text-dust">Loading the latest animations…</p>;
  if (videos.state === "failed") return <p className="text-dust">The latest animations couldn't be loaded. Refresh the page to try again.</p>;
  const { channelUrl, videos: items } = videos.data;
  if (items.length === 0) {
    return (
      <p className="text-dust">
        New Malayalam horror animations will be listed here.{" "}
        {channelUrl && (
          <a href={channelUrl} className="link" target="_blank" rel="noreferrer">
            Watch them on YouTube
          </a>
        )}
      </p>
    );
  }
  return (
    <>
      <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, limit).map((v) => (
          <Video key={v.id} video={v} />
        ))}
      </div>
      {channelUrl && (
        <a href={channelUrl} className="link mt-8 inline-block" target="_blank" rel="noreferrer">
          All videos on YouTube
        </a>
      )}
    </>
  );
}
