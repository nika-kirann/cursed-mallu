import { LANDMARKS, PATHS, POND, ROOFS, SOLIDS, TREES, WORLD_LIMIT, riverZ } from "@cursed/shared";
import { useState } from "react";
import { PlayLink } from "../components/Layout";
import { useTitle } from "../hooks";

const river = Array.from({ length: 41 }, (_, i) => -100 + i * 5)
  .map((x) => `${x},${riverZ(x).toFixed(1)}`)
  .join(" ");
const treeColor = { coconut: "#2f4a2a", areca: "#35502f", jungle: "#22371f", dead: "#4a423e" };

export function WorldPage() {
  useTitle("World");
  const [chosen, setChosen] = useState<string>("square");
  return (
    <div className="wrap pt-14">
      <h1 className="title text-6xl md:text-8xl">One village</h1>
      <p className="mt-4 max-w-2xl text-lg text-dust">No servers to choose, no rooms to join. Every player walks the same ground, from the lamps in the square to the last pyre across the river.</p>

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-12">
        <figure>
          <svg viewBox={`${-WORLD_LIMIT} ${-WORLD_LIMIT} ${WORLD_LIMIT * 2} ${WORLD_LIMIT * 2}`} className="w-full bg-[#11170f]" role="img" aria-label="Map of the village seen from above, north at the top">
            <polyline points={river} fill="none" stroke="#173039" strokeWidth="10" />
            <circle cx={POND.x} cy={POND.z} r={POND.r} fill="#173039" />
            {PATHS.map((p, i) => (
              <polyline key={i} points={p.points.map((q) => q.join(",")).join(" ")} fill="none" stroke="#6b4632" strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {TREES.filter((t) => t.r > 0).map((t, i) => (
              <circle key={i} cx={t.x.toFixed(1)} cy={t.z.toFixed(1)} r={t.kind === "areca" ? 0.9 : 1.7 * t.scale} fill={treeColor[t.kind]} />
            ))}
            {SOLIDS.map((b, i) => (
              <rect key={i} x={b.x - b.hx} y={b.z - b.hz} width={b.hx * 2} height={b.hz * 2} fill={b.mat === "granite" ? "#777a7c" : "#a08d78"} />
            ))}
            {ROOFS.map((r, i) => (
              <path
                key={i}
                fillRule="evenodd"
                fill="#7c3a2a"
                d={[{ hx: r.hx, hz: r.hz }, ...(r.hole ? [r.hole] : [])].map(({ hx, hz }) => `M${r.x - hx} ${r.z - hz}h${hx * 2}v${hz * 2}h${-hx * 2}z`).join("")}
              />
            ))}
            {LANDMARKS.map((l) => (
              <circle
                key={l.id}
                cx={l.x}
                cy={l.z}
                r={l.r}
                onClick={() => setChosen(l.id)}
                className="cursor-pointer"
                fill={l.id === chosen ? "rgb(229 56 59 / .16)" : "transparent"}
                stroke={l.id === chosen ? "#e5383b" : "rgb(244 240 234 / .35)"}
                strokeWidth="0.7"
                strokeDasharray={l.open ? undefined : "2 1.6"}
              />
            ))}
          </svg>
          <figcaption className="mt-2 text-sm text-dust">North is up. Drawn from the same data the game uses, about 190 metres across.</figcaption>
        </figure>

        <ul>
          {LANDMARKS.map((l) => (
            <li key={l.id} className="border-b border-line first:border-t">
              <button type="button" onClick={() => setChosen(l.id)} aria-expanded={l.id === chosen} className="flex w-full flex-wrap items-baseline justify-between gap-x-4 py-4 text-left">
                <span className={`title text-2xl ${l.id === chosen ? "text-ember" : ""}`}>{l.name}</span>
                <span lang="ml" className="text-dust">
                  {l.malayalam}
                </span>
              </button>
              {l.id === chosen && (
                <p className="pb-5 text-dust">
                  {l.description} {!l.open && "This place opens in a later update."}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
      <PlayLink className="mt-12">Enter the world</PlayLink>
    </div>
  );
}
