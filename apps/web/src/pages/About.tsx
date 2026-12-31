import { Link } from "react-router";
import { useTitle } from "../hooks";

const FACTS = [
  ["Is it free?", "Yes. You don't need an account, an email address or a download. Pick a name and walk in."],
  ["Will I play with strangers?", "Yes. There is one village and everyone is in it together. There are no private rooms. Players can't type messages or use voice chat, so nobody can send you anything."],
  ["What does it run on?", "It's made and tested with current versions of Chrome and Edge. Other modern browsers should work too. If it feels slow, open the menu in the game and choose Low graphics."],
  ["What do you store about me?", "Your browser keeps your chosen name, character and an anonymous player ID. The server uses your name and position while you are connected and doesn't save them afterwards."],
  ["What is finished?", "The village and real-time multiplayer. Five of the six places are open; the tunnel is still sealed. Emotes, the first ghost and missions, global events and rankings are being built next."],
] as const;

export function AboutPage() {
  useTitle("About");
  return (
    <div className="wrap pt-14">
      <h1 className="title max-w-3xl text-6xl md:text-8xl">Fear is better with company</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
        <div className="space-y-5 text-lg text-bone/90">
          <p>CURSED MALLU began as a YouTube channel of blocky 3D horror animations in Malayalam.</p>
          <p>This is the place where those stories happen. Instead of watching someone walk into the tharavadu, you can walk in yourself, with everyone else who was brave enough tonight.</p>
          <p>
            The ghosts and rituals here are fiction, inspired by the folklore of Kerala and treated with respect.{" "}
            <Link to="/stories" className="link">
              Read the village's stories
            </Link>{" "}
            or{" "}
            <Link to="/world" className="link">
              look at the map
            </Link>
            .
          </p>
        </div>
        <img src="/images/forest.webp" alt="A lit hut deep in the dark forest" className="aspect-[4/3] w-full object-cover" loading="lazy" />
      </div>
      <h2 className="title mt-20 text-4xl md:text-5xl">Before you enter</h2>
      <dl className="mt-6">
        {FACTS.map(([q, a]) => (
          <div key={q} className="grid gap-x-10 gap-y-1 border-t border-line py-6 md:grid-cols-[1fr_1.5fr]">
            <dt className="text-xl font-semibold">{q}</dt>
            <dd className="text-dust">{a}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
