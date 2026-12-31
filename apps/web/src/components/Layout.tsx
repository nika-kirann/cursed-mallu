import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { useVideos } from "../hooks";
import { loadPlay } from "../preload";

const LINKS = [
  ["/", "Home"],
  ["/world", "World"],
  ["/stories", "Stories"],
  ["/leaderboard", "Leaderboard"],
  ["/about", "About"],
] as const;

export function PlayLink({ children, className = "" }: { children: string; className?: string }) {
  const warmUp = () => void loadPlay();
  return (
    <Link to="/play" className={`btn btn-main ${className}`} onPointerEnter={warmUp} onFocus={warmUp}>
      {children}
    </Link>
  );
}

function Wordmark() {
  return (
    <Link to="/" className="title pt-1 text-2xl tracking-wide" aria-label="Cursed Mallu, home">
      CURSED <span className="text-ember">MALLU</span>
    </Link>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const item = ({ isActive }: { isActive: boolean }) =>
    `block py-3 font-medium lg:py-2 ${isActive ? "text-bone underline decoration-ember decoration-2 underline-offset-8" : "text-dust hover:text-bone"}`;

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-night/95">
      <div className="wrap flex h-16 items-center justify-between gap-6">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {LINKS.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"} className={item}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <PlayLink className="min-h-11! px-5! text-base!">Play now</PlayLink>
          <button
            type="button"
            className="flex size-11 items-center justify-center lg:hidden"
            aria-expanded={open}
            aria-controls="menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen(!open)}
          >
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {open ? <path d="M5 5l14 14M19 5L5 19" /> : <path d="M3 7h18M3 12h18M3 17h18" />}
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <nav id="menu" aria-label="Main" className="border-t border-line bg-night lg:hidden">
          <div className="wrap py-3 text-lg">
            {LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === "/"} className={item}>
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  const videos = useVideos();
  const channel = videos.state === "ready" ? videos.data.channelUrl : null;
  return (
    <footer className="mt-24 border-t border-line bg-soot">
      <div className="wrap grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-sm text-dust">Enter the darkness. Survive together.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 content-start gap-x-6 gap-y-2 text-dust">
          {[...LINKS, ["/play", "Play"] as const].map(([to, label]) => (
            <Link key={to} to={to} className="py-1 hover:text-bone">
              {label}
            </Link>
          ))}
        </nav>
        <div className="text-dust">
          {channel && (
            <a href={channel} className="link mb-3 inline-block" rel="noreferrer" target="_blank">
              CURSED MALLU on YouTube
            </a>
          )}
          <p className="text-sm">Original blocky characters, places and stories. Not affiliated with or endorsed by Roblox Corporation.</p>
        </div>
      </div>
    </footer>
  );
}
