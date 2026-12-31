import { LEADERBOARD_CATEGORIES } from "@cursed/shared";
import { useEffect } from "react";
import { Link } from "react-router";
import { PlayLink } from "../components/Layout";
import { OnlineCount } from "../components/OnlineCount";
import { StoryList } from "../components/StoryList";
import { VideoGrid } from "../components/Videos";
import { useWorldStatus } from "../hooks";

export function HomePage() {
  useEffect(() => {
    document.title = "CURSED MALLU: a Malayalam horror multiplayer world";
  }, []);
  return (
    <>
      <section className="relative isolate flex min-h-[min(46rem,calc(100dvh-4rem))] items-end overflow-hidden">
        <picture>
          <source media="(max-width: 767px)" srcSet="/images/village-phone.webp" />
          <img src="/images/village.webp" alt="Players gathered under the peepal tree in the haunted village at night" className="drift absolute inset-0 -z-20 size-full object-cover object-top md:object-[74%_50%]" fetchPriority="high" />
        </picture>
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,#0a090a_4%,rgb(10_9_10/.7)_45%,transparent_64%)] md:bg-[linear-gradient(to_top,#0a090a_1%,transparent_24%),linear-gradient(to_right,rgb(10_9_10/.8)_12%,transparent_58%)]" />
        <div className="wrap pb-12 pt-40 md:pb-16">
          <p lang="ml" className="text-2xl font-semibold text-lamp md:text-3xl">
            ശപിക്കപ്പെട്ട ഗ്രാമം
          </p>
          <h1 className="title mt-2 max-w-4xl text-[clamp(3.1rem,11vw,7.5rem)]">WELCOME TO CURSED MALLU</h1>
          <p className="mt-4 max-w-xl text-lg text-bone/90 md:text-xl">A Malayalam Horror Multiplayer Universe. One haunted village, open in your browser, shared by everyone who enters.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <PlayLink className="px-8!">Enter the world</PlayLink>
            <Link to="/stories" className="btn btn-line">
              Watch horror stories
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-soot">
        <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-4 py-7">
          <PlayLink className="min-h-18! px-12! text-2xl!">PLAY NOW</PlayLink>
          <OnlineCount />
        </div>
      </section>

      <Tonight />

      <section className="wrap mt-24 grid items-center gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
        <img src="/images/tharavadu.webp" alt="The abandoned tharavadu, its roof dark against the moonlit sky" className="aspect-[16/10] w-full object-cover" loading="lazy" />
        <div>
          <p lang="ml" className="text-xl font-semibold text-lamp">
            തറവാട്
          </p>
          <h2 className="title mt-1 text-5xl md:text-6xl">The Haunted Tharavadu</h2>
          <p className="mt-5 text-dust">
            Follow the red path north from the square and you reach a nalukettu that has been empty for three generations. Walk its rooms with whoever else is there tonight.
          </p>
          <p className="mt-4 text-dust">The house is open to explore now. Its first mission, with the thing that lives inside, is being built.</p>
          <PlayLink className="mt-7">Walk there now</PlayLink>
        </div>
      </section>

      <section className="wrap mt-24">
        <h2 className="title text-4xl md:text-5xl">Latest animations</h2>
        <div className="mt-8">
          <VideoGrid limit={3} />
        </div>
      </section>

      <section className="wrap mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="title text-4xl md:text-5xl">Stories from the village</h2>
          <Link to="/stories" className="link">
            All stories
          </Link>
        </div>
        <StoryList />
      </section>

      <section className="wrap mt-24 grid gap-8 md:grid-cols-[1fr_1.5fr] md:gap-10">
        <h2 className="title text-4xl md:text-5xl">Leaderboard</h2>
        <div>
          <p className="text-lg">No survivors yet. Rankings open together with the first mission, and only the game server can write them.</p>
          <p className="mt-3 text-dust">It will track {LEADERBOARD_CATEGORIES.map((c) => c.label.toLowerCase()).join(", ")}.</p>
          <Link to="/leaderboard" className="link mt-5 inline-block">
            Open the leaderboard
          </Link>
        </div>
      </section>
    </>
  );
}

/** The current global event, or an honest note that there is none. */
function Tonight() {
  const status = useWorldStatus();
  const event = status.state === "ready" ? status.data.event : null;
  return (
    <section className="border-y border-line">
      <div className="wrap grid gap-x-10 gap-y-2 py-8 md:grid-cols-[1fr_1.5fr]">
        <h2 className="title text-3xl">Tonight in the village</h2>
        {event ? (
          <p>
            <strong className="text-ember">{event.name}</strong> {event.description}
          </p>
        ) : (
          <p className="text-dust">No global event is running. Once events arrive, everyone in the village will be told at the same moment, and it will be announced here.</p>
        )}
      </div>
    </section>
  );
}
