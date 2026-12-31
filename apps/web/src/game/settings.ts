import { LOOKS, cleanName } from "@cursed/shared";
import type { QualitySetting } from "./quality";

export interface Settings {
  /** Empty until the player has chosen one. */
  name: string;
  look: number;
  quality: QualitySetting;
  sensitivity: number;
}

const KEY = "cursed-mallu.settings";
const TOKEN = "cursed-mallu.guest";

// Private browsing modes can refuse storage. The game still works, it just forgets.
const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Nothing to do.
  }
};

export function loadSettings(): Settings {
  let saved: Partial<Settings> = {};
  try {
    saved = (JSON.parse(read(KEY) ?? "{}") as Partial<Settings> | null) ?? {};
  } catch {
    // Damaged data: start fresh.
  }
  const name = cleanName(saved.name);
  return {
    name: name.ok ? name.name : "",
    look: Number.isInteger(saved.look) && LOOKS[saved.look!] ? saved.look! : Math.floor(Math.random() * LOOKS.length),
    quality: ["auto", "low", "medium", "high"].includes(saved.quality ?? "") ? saved.quality! : "auto",
    sensitivity: typeof saved.sensitivity === "number" && saved.sensitivity >= 0.2 && saved.sensitivity <= 3 ? saved.sensitivity : 1,
  };
}

export const saveSettings = (s: Settings): void => write(KEY, JSON.stringify(s));
export const loadToken = (): string | null => read(TOKEN);
export const saveToken = (token: string): void => write(TOKEN, token);

const FIRST = ["Night", "Moon", "River", "Lamp", "Silent", "Brave", "Monsoon", "Midnight"];
const SECOND = ["Walker", "Watcher", "Traveller", "Guest", "Wanderer", "Seeker"];
export const suggestName = (): string => {
  const pick = (list: string[]): string => list[Math.floor(Math.random() * list.length)]!;
  return `${pick(FIRST)}${pick(SECOND)}`.slice(0, 16);
};
