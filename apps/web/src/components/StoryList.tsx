import { Link } from "react-router";
import { STORIES } from "../content/stories";

export function StoryList() {
  return (
    <ul className="mt-6">
      {STORIES.map((s) => (
        <li key={s.slug} className="border-t border-line last:border-b">
          <Link to={`/stories/${s.slug}`} className="group grid gap-x-10 gap-y-2 py-7 md:grid-cols-[1fr_1.5fr]">
            <span>
              <span className="title block text-3xl group-hover:text-lamp">{s.title}</span>
              <span lang="ml" className="mt-1.5 block text-lg text-dust">
                {s.malayalam}
              </span>
            </span>
            <span className="text-dust">{s.opening}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
