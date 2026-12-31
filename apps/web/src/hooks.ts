import type { LeaderboardCategory, LeaderboardResponse, VideosResponse, WorldStatus } from "@cursed/shared";
import { useEffect, useState } from "react";
import { SERVER_URL } from "./config";

type Loaded<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "failed" };

function useApi<T>(path: string, everyMs?: number): Loaded<T> {
  const [result, setResult] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    let live = true;
    let first = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      if (live && everyMs) timer = setTimeout(load, everyMs);
    };
    const load = async () => {
      // A tab nobody is looking at doesn't need fresh numbers.
      if (document.hidden && !first) return again();
      first = false;
      try {
        // A sleeping free server can take about a minute to answer.
        const res = await fetch(`${SERVER_URL}/api${path}`, { signal: AbortSignal.timeout(75_000) });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as T;
        if (live) setResult({ state: "ready", data });
      } catch {
        if (live) setResult({ state: "failed" });
      }
      again();
    };
    setResult({ state: "loading" });
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, everyMs]);
  return result;
}

/** Live figures straight from the game server. Never estimated, never padded. */
export const useWorldStatus = () => useApi<WorldStatus>("/status", 15_000);
export const useVideos = () => useApi<VideosResponse>("/videos");
export const useLeaderboard = (category: LeaderboardCategory) => useApi<LeaderboardResponse>(`/leaderboard?category=${category}`);

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} | CURSED MALLU`;
  }, [title]);
}
