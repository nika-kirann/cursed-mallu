import { useWorldStatus } from "../hooks";

/** How many people are in the village this moment, as counted by the server. */
export function OnlineCount() {
  const status = useWorldStatus();
  let text = "Checking who is in the village…";
  let lit = false;
  if (status.state === "failed") text = "The village can't be reached right now";
  if (status.state === "ready") {
    const { online, waiting, up } = status.data;
    lit = up;
    if (!up) text = "The village is opening";
    else if (online === 0) text = "The village is empty. Be the first in";
    else text = online === 1 ? "1 person is in the village now" : `${online} people are in the village now`;
    if (waiting > 0) text += `, ${waiting} waiting to enter`;
  }
  return (
    <p className="flex items-center gap-3 font-medium" role="status">
      <span className={`size-2.5 rounded-full ${lit ? "flicker bg-lamp shadow-[0_0_14px_3px_rgb(243_154_69/.6)]" : "bg-dust/60"}`} aria-hidden="true" />
      {text}
    </p>
  );
}
