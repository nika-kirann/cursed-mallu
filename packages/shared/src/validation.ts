import { NAME_MAX, NAME_MIN } from "./constants";

/** Original starter characters. Only the index travels over the network. */
export interface Look {
  id: string;
  label: string;
  /** Shapes the face, shoulders and waist. */
  build: "man" | "woman";
  skin: number;
  hair: number;
  hairStyle: "short" | "curly" | "braid" | "long" | "cap";
  top: number;
  topStyle: "hoodie" | "shirt" | "kurta" | "churidar" | "blouse";
  accent: number;
  bottom: number;
  bottomStyle: "trousers" | "mundu" | "pavada";
  shoes: number;
}

export const LOOKS: readonly Look[] = [
  { id: "unni", label: "Unni", build: "man", skin: 0xa86f48, hair: 0x15100e, hairStyle: "short", top: 0x8c1a1f, topStyle: "hoodie", accent: 0x5e0f13, bottom: 0x23262e, bottomStyle: "trousers", shoes: 0xd8d4cc },
  { id: "ammu", label: "Ammu", build: "woman", skin: 0xc08a62, hair: 0x120d0c, hairStyle: "long", top: 0xd9921a, topStyle: "churidar", accent: 0x9c1f3f, bottom: 0x7a1a34, bottomStyle: "trousers", shoes: 0x8a5a2e },
  { id: "kuttan", label: "Kuttan", build: "man", skin: 0x8a5836, hair: 0x0e0b0a, hairStyle: "curly", top: 0x2f6b5e, topStyle: "shirt", accent: 0xe8e2d2, bottom: 0xe9e4d6, bottomStyle: "mundu", shoes: 0x3b2a20 },
  { id: "devi", label: "Devi", build: "woman", skin: 0xa8714c, hair: 0x17100f, hairStyle: "braid", top: 0x8e1846, topStyle: "blouse", accent: 0xd9aa3f, bottom: 0x14655a, bottomStyle: "pavada", shoes: 0x6b4226 },
  { id: "chackochan", label: "Chackochan", build: "man", skin: 0xb0764f, hair: 0x231a16, hairStyle: "cap", top: 0xd9d3c4, topStyle: "shirt", accent: 0x3f6d8f, bottom: 0x4b5568, bottomStyle: "trousers", shoes: 0x20201f },
  { id: "thampi", label: "Thampi", build: "man", skin: 0x7b4c2f, hair: 0x6f6a66, hairStyle: "short", top: 0x5b4636, topStyle: "kurta", accent: 0xc7a25a, bottom: 0xd8d0bd, bottomStyle: "mundu", shoes: 0x2b1d15 },
];

/** Refused anywhere inside a name. Only words that never occur in ordinary names. */
const BLOCKED_ANYWHERE = ["cursedmallu", "fuck", "nigger", "faggot", "hitler", "thayoli", "poorimone"];
/** Refused only as a whole word, so Akshit, Kunnath and Badminton Boy stay welcome. */
const BLOCKED_WORDS = ["admin", "administrator", "moderator", "mod", "system", "server", "official", "shit", "bitch", "cunt", "rapist", "myre", "kunna", "pooru"];

const plainText = (s: string): string =>
  s.toLowerCase().replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/[^\p{L}\p{N}]/gu, "");
export type NameResult = { ok: true; name: string } | { ok: false; reason: string };

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * Cleans a display name. Accepts any script, Malayalam included. The browser uses
 * this for instant feedback; the server runs it again and its answer is final.
 */
export function cleanName(raw: unknown): NameResult {
  if (typeof raw !== "string" || raw.length > 200) return { ok: false, reason: "Enter a name." };
  let name = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
  // Malayalam uses invisible joiners to shape letters. Anywhere else they only help impersonation.
  if (!/\p{Script=Malayalam}/u.test(name)) name = name.replace(/[\u200c\u200d]/g, "");
  if (!/^[\p{L}\p{M}\p{N} _.\u200c\u200d-]*$/u.test(name)) return { ok: false, reason: "Use letters, numbers, spaces, dots, dashes or underscores." };
  // One Malayalam cluster can be a whole syllable, so the minimum counts letters and signs instead.
  const length = [...graphemes.segment(name)].length;
  if ([...name.replace(/[\u200c\u200d]/g, "")].length < NAME_MIN) return { ok: false, reason: `Use at least ${NAME_MIN} characters.` };
  if (length > NAME_MAX || name.length > NAME_MAX * 4) return { ok: false, reason: `Use at most ${NAME_MAX} characters.` };
  if (!/[\p{L}\p{N}]/u.test(name)) return { ok: false, reason: "Include at least one letter or number." };
  // Stacked combining marks can be used to draw over other players' screens.
  if (/\p{M}{5,}/u.test(name)) return { ok: false, reason: "That name can't be displayed properly." };
  const whole = plainText(name);
  const words = [whole, ...name.split(/[ _.-]+/u).flatMap((w) => [plainText(w), plainText(w.replace(/\p{N}+$/u, ""))])];
  if (BLOCKED_ANYWHERE.some((w) => whole.includes(w)) || BLOCKED_WORDS.some((w) => words.includes(w))) {
    return { ok: false, reason: "That name isn't available. Choose another." };
  }
  return { ok: true, name };
}

export function cleanLook(raw: unknown): number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < LOOKS.length ? raw : 0;
}
