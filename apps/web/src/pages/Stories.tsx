import { Link, useParams } from "react-router";
import { PlayLink } from "../components/Layout";
import { StoryList } from "../components/StoryList";
import { VideoGrid } from "../components/Videos";
import { STORIES } from "../content/stories";
import { useTitle } from "../hooks";
import { NotFoundPage } from "./NotFound";

export function StoriesPage() {
  useTitle("Stories");
  return (
    <div className="wrap pt-14">
      <h1 className="title text-6xl md:text-8xl">Horror stories</h1>
      <p className="mt-4 max-w-2xl text-lg text-dust">Watch the animations, then read what the village doesn't say out loud. Every written story happens somewhere you can walk to in the game.</p>

      <section className="mt-14">
        <h2 className="title text-4xl">Watch</h2>
        <div className="mt-6">
          <VideoGrid limit={12} />
        </div>
      </section>

      <section className="mt-20">
        <h2 className="title text-4xl">Read</h2>
        <StoryList />
      </section>
    </div>
  );
}

export function StoryPage() {
  const { slug } = useParams();
  const index = STORIES.findIndex((s) => s.slug === slug);
  const story = STORIES[index];
  useTitle(story?.title ?? "Story not found");
  if (!story) return <NotFoundPage />;
  const next = STORIES[(index + 1) % STORIES.length]!;
  return (
    <article className="mx-auto max-w-2xl px-5 pt-14">
      <p lang="ml" className="text-2xl font-semibold text-lamp">
        {story.malayalam}
      </p>
      <h1 className="title mt-2 text-6xl md:text-7xl">{story.title}</h1>
      <p className="mt-4 text-dust">Set in the {story.place}</p>
      <div className="mt-10 space-y-6 text-xl/relaxed">
        {story.text.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <div className="mt-14 flex flex-wrap items-center gap-x-8 gap-y-5 border-t border-line pt-8">
        <PlayLink>Walk there now</PlayLink>
        <Link to={`/stories/${next.slug}`} className="link">
          Next: {next.title}
        </Link>
      </div>
    </article>
  );
}
