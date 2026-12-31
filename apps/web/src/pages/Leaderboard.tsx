import { LEADERBOARD_CATEGORIES, type LeaderboardCategory } from "@cursed/shared";
import { useState } from "react";
import { PlayLink } from "../components/Layout";
import { useLeaderboard, useTitle } from "../hooks";

const number = new Intl.NumberFormat("en-IN");

export function LeaderboardPage() {
  useTitle("Leaderboard");
  const [category, setCategory] = useState<LeaderboardCategory>("level");
  const [search, setSearch] = useState("");
  const board = useLeaderboard(category);
  const label = LEADERBOARD_CATEGORIES.find((c) => c.id === category)!.label;

  return (
    <div className="wrap pt-14">
      <h1 className="title text-6xl md:text-8xl">Leaderboard</h1>
      <p className="mt-4 max-w-2xl text-lg text-dust">Only the game server can write to these rankings. Nothing can be sent in from a browser.</p>

      <div className="mt-10 flex flex-wrap gap-2" role="group" aria-label="Choose a ranking">
        {LEADERBOARD_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === category}
            onClick={() => setCategory(c.id)}
            className={`min-h-11 border px-4 pt-0.5 font-medium ${c.id === category ? "border-blood bg-blood text-white" : "border-line text-dust hover:border-dust hover:text-bone"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-8 border-t border-line pt-8" aria-live="polite">
        {board.state === "loading" && <p className="text-dust">Reading the records…</p>}
        {board.state === "failed" && <p className="text-dust">The records can't be reached right now. Refresh the page to try again.</p>}
        {board.state === "ready" && !board.data.recording && (
          <>
            <h2 className="title text-3xl">{label}: not recording yet</h2>
            <p className="mt-3 max-w-xl text-dust">This ranking starts with player progression, after the first mission opens. Until then there is nothing to rank, so nothing is shown.</p>
            <PlayLink className="mt-6">Explore the village</PlayLink>
          </>
        )}
        {board.state === "ready" && board.data.recording && (
          <>
            <label className="block max-w-sm">
              <span className="text-dust">Find a player</span>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className="mt-1 w-full border border-line bg-soot px-4 py-3" />
            </label>
            <table className="mt-6 w-full text-left tabular-nums">
              <thead className="text-dust">
                <tr>
                  <th className="py-2 pr-4 font-medium">Rank</th>
                  <th className="py-2 pr-4 font-medium">Player</th>
                  <th className="py-2 text-right font-medium">{label}</th>
                </tr>
              </thead>
              <tbody>
                {board.data.entries
                  .filter((e) => e.name.toLowerCase().includes(search.trim().toLowerCase()))
                  .map((e) => (
                    <tr key={e.rank} className="border-t border-line">
                      <td className="py-3 pr-4">{e.rank}</td>
                      <td className="py-3 pr-4 font-semibold">{e.name}</td>
                      <td className="py-3 text-right">{number.format(e.value)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
