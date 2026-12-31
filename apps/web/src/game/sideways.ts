import { useEffect, useState } from "react";

/** Not every browser has these, and iPhones have neither. */
type Lockable = ScreenOrientation & { lock?: (to: "landscape") => Promise<void> };

const screenLock = (): Lockable | null => {
  const o = globalThis.screen?.orientation as Lockable | undefined;
  return o?.lock && document.fullscreenEnabled ? o : null;
};

/** Can this browser turn the picture by itself, whatever the phone's own rotation setting is? */
export const canTurnItself = (): boolean => screenLock() !== null;

/**
 * Fills the screen and turns the game sideways. Browsers only allow it straight after a tap.
 * Resolves to false where the player has to turn the phone themselves.
 */
export async function goSideways(): Promise<boolean> {
  const lock = screenLock();
  if (!lock) return false;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await lock.lock!("landscape");
    return true;
  } catch {
    // Full screen without the turn would only hide the clock.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    return false;
  }
}

/** Back to how the phone was, for the website. */
export function goUpright(): void {
  try {
    globalThis.screen?.orientation?.unlock?.();
  } catch {
    // Nothing was locked.
  }
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** True while the screen is taller than it is wide. */
export function useUpright(): boolean {
  const [upright, setUpright] = useState(() => matchMedia("(orientation: portrait)").matches);
  useEffect(() => {
    const query = matchMedia("(orientation: portrait)");
    const update = () => setUpright(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return upright;
}
