import type { VideoItem, VideosResponse } from "@cursed/shared";
import type { Config } from "./config";

const REFRESH_MS = 15 * 60 * 1000;
const RETRY_MS = 60 * 1000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string): string =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, e: string) => {
    if (e[0] !== "#") return ENTITIES[e] ?? whole;
    const code = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** Reads YouTube's public Atom feed. Exported for tests. */
export function parseFeed(xml: string): VideoItem[] {
  const videos: VideoItem[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(entry!)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(entry!)?.[1];
    const published = /<published>([^<]+)<\/published>/.exec(entry!)?.[1];
    if (!id || !title || !published) continue;
    videos.push({ id, title: decode(title).trim(), published, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });
  }
  return videos;
}

/**
 * Latest uploads from the feed YouTube publishes for every channel.
 * No API key, no quota, no scraping of web pages. Cached, so visitors never wait on YouTube
 * more than once and a YouTube outage keeps showing the last known list.
 */
export class VideoFeed {
  readonly #config: Config;
  #videos: VideoItem[] = [];
  #nextFetch = 0;
  #inFlight: Promise<void> | null = null;

  constructor(config: Config) {
    this.#config = config;
  }

  async latest(): Promise<VideosResponse> {
    const { youtubeChannelId: id, youtubeChannelUrl: channelUrl } = this.#config;
    if (!id) return { configured: false, channelUrl, videos: [] };
    if (Date.now() >= this.#nextFetch) {
      this.#inFlight ??= this.#refresh(id).finally(() => {
        this.#inFlight = null;
      });
      if (this.#videos.length === 0) await this.#inFlight;
    }
    return { configured: true, channelUrl, videos: this.#videos };
  }

  async #refresh(id: string): Promise<void> {
    try {
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
      this.#videos = parseFeed(await res.text());
      this.#nextFetch = Date.now() + REFRESH_MS;
    } catch (error) {
      console.warn("[youtube] could not refresh videos:", error instanceof Error ? error.message : error);
      this.#nextFetch = Date.now() + RETRY_MS;
    }
  }
}
