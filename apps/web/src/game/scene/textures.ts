import type { Material } from "@cursed/shared";
import * as THREE from "three";

/**
 * Every surface is painted here in code: nothing to download, nothing to license.
 * To use painted or photographed textures later, replace the entry in SURFACES.
 */

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Painter = (c: CanvasRenderingContext2D, rnd: () => number) => void;
const S = 256;

export function canvasTexture(size: number, seed: number, paint: Painter, repeat = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  c.scale(size / S, size / S);
  paint(c, random(seed));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function fill(c: CanvasRenderingContext2D, color: string): void {
  c.fillStyle = color;
  c.fillRect(0, 0, S, S);
}

/** Soft blotches that wrap around the edges, so the tile has no visible seam. */
function blotches(c: CanvasRenderingContext2D, rnd: () => number, count: number, color: string, rMin: number, rMax: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = rMin + rnd() * (rMax - rMin);
    c.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "transparent");
        c.fillStyle = g;
        c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  c.globalAlpha = 1;
}

function speckle(c: CanvasRenderingContext2D, rnd: () => number, count: number, colors: string[], size: number): void {
  for (let i = 0; i < count; i++) {
    c.fillStyle = colors[Math.floor(rnd() * colors.length)]!;
    const s = size * (0.5 + rnd());
    c.fillRect(rnd() * S, rnd() * S, s, s);
  }
}

function planks(base: string, dark: string, light: string, boards: number): Painter {
  return (c, rnd) => {
    fill(c, base);
    const h = S / boards;
    for (let i = 0; i < boards; i++) {
      c.globalAlpha = 0.1 + rnd() * 0.25;
      c.fillStyle = rnd() < 0.5 ? dark : light;
      c.fillRect(0, i * h, S, h);
      c.globalAlpha = 0.35;
      c.strokeStyle = dark;
      for (let g = 0; g < 5; g++) {
        const y = i * h + rnd() * h;
        c.lineWidth = 0.6 + rnd();
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(S * 0.3, y + rnd() * 5 - 2.5, S * 0.6, y + rnd() * 5 - 2.5, S, y);
        c.stroke();
      }
      c.globalAlpha = 0.85;
      c.fillStyle = "#0b0705";
      c.fillRect(0, i * h, S, 2.4);
      c.fillRect(rnd() * S, i * h, 2, h);
      c.globalAlpha = 1;
    }
    blotches(c, rnd, 8, "#000000", 20, 60, 0.3);
  };
}

/** Painter plus the size in metres that one tile covers. */
export const SURFACES: Record<Material | "tile" | "copper", { metres: number; paint: Painter }> = {
  plaster: {
    metres: 3,
    paint: (c, rnd) => {
      fill(c, "#b9b3a2");
      blotches(c, rnd, 26, "#8a8473", 20, 70, 0.55);
      blotches(c, rnd, 14, "#4d5743", 14, 46, 0.55); // moss
      blotches(c, rnd, 6, "#7a4a38", 12, 30, 0.6); // laterite showing through
      speckle(c, rnd, 500, ["#8d8776", "#cdc7b6", "#6f6a5c"], 1.6);
      c.strokeStyle = "#5b5548";
      c.globalAlpha = 0.7;
      for (let i = 0; i < 5; i++) {
        let x = rnd() * S;
        let y = rnd() * S;
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 7; k++) c.lineTo((x += rnd() * 26 - 13), (y += rnd() * 22));
        c.stroke();
      }
      c.globalAlpha = 1;
    },
  },
  laterite: {
    metres: 1.6,
    paint: (c, rnd) => {
      fill(c, "#43241b");
      const rows = 4;
      const h = S / rows;
      for (let r = 0; r < rows; r++) {
        for (let i = -1; i < 3; i++) {
          const w = S / 2;
          const x = i * w + (r % 2) * (w / 2);
          c.fillStyle = `hsl(${12 + rnd() * 8} ${42 + rnd() * 12}% ${32 + rnd() * 9}%)`;
          c.fillRect(x + 3, r * h + 3, w - 6, h - 6);
        }
      }
      speckle(c, rnd, 900, ["#5a2d20", "#8f5038", "#4a2419", "#a0644a"], 1.7);
      blotches(c, rnd, 9, "#39452b", 14, 42, 0.5);
    },
  },
  granite: {
    metres: 2,
    paint: (c, rnd) => {
      fill(c, "#6d6f70");
      speckle(c, rnd, 2600, ["#565859", "#85888a", "#494b4c", "#96999a"], 2);
      blotches(c, rnd, 16, "#3a463a", 16, 52, 0.5);
      blotches(c, rnd, 8, "#23282a", 20, 60, 0.45);
    },
  },
  wood: { metres: 1.6, paint: planks("#6a4a31", "#38241a", "#8d6846", 6) },
  darkwood: { metres: 1.4, paint: planks("#3d2a1f", "#1b110c", "#5a4030", 5) },
  bark: {
    metres: 3,
    paint: (c, rnd) => {
      fill(c, "#54453a");
      for (let i = 0; i < 260; i++) {
        c.strokeStyle = ["#2c221b", "#6d5b4c", "#3d3028", "#7a6857"][Math.floor(rnd() * 4)]!;
        c.lineWidth = 1 + rnd() * 3;
        c.globalAlpha = 0.5;
        const x = rnd() * S;
        const y = rnd() * S;
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + rnd() * 10 - 5, y + 18, x + rnd() * 10 - 5, y + 36, x + rnd() * 8 - 4, y + 40 + rnd() * 50);
        c.stroke();
      }
      c.globalAlpha = 1;
      blotches(c, rnd, 8, "#3c4a30", 14, 40, 0.4);
    },
  },
  floor: {    metres: 2.4,
    paint: (c, rnd) => {
      fill(c, "#5a3029");
      blotches(c, rnd, 18, "#33201c", 20, 60, 0.6);
      blotches(c, rnd, 8, "#7d4a3e", 14, 40, 0.5);
      speckle(c, rnd, 500, ["#3c2420", "#74463b"], 1.8);
    },
  },
  ash: {
    metres: 1,
    paint: (c, rnd) => {
      fill(c, "#2a2625");
      speckle(c, rnd, 900, ["#151211", "#4a4543", "#6b6563", "#1f1a19"], 4);
    },
  },
  thatch: {
    metres: 1.5,
    paint: (c, rnd) => {
      fill(c, "#54462d");
      for (let i = 0; i < 900; i++) {
        c.strokeStyle = ["#2f2616", "#7b6a45", "#66563a", "#8f7d55"][Math.floor(rnd() * 4)]!;
        c.lineWidth = 1 + rnd() * 1.4;
        const x = rnd() * S;
        const y = rnd() * S;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + rnd() * 8 - 4, y + 16 + rnd() * 22);
        c.stroke();
      }
      for (let y = 0; y < S; y += 64) {
        c.fillStyle = "rgba(0,0,0,.45)";
        c.fillRect(0, y, S, 5);
      }
    },
  },
  cloth: { metres: 1, paint: (c) => fill(c, "#8a1a1e") },
  tile: {
    metres: 2.2,
    paint: (c, rnd) => {
      fill(c, "#3a1a13");
      const n = 8;
      const w = S / n;
      for (let r = 0; r < n; r++) {
        for (let i = 0; i < n; i++) {
          const dark = rnd() < 0.12;
          const g = c.createLinearGradient(i * w, 0, (i + 1) * w, 0);
          const l = dark ? 13 : 24 + rnd() * 9;
          g.addColorStop(0, `hsl(${10 + rnd() * 6} 46% ${l * 0.55}%)`);
          g.addColorStop(0.45, `hsl(${12 + rnd() * 6} 48% ${l * 1.2}%)`);
          g.addColorStop(1, `hsl(10 46% ${l * 0.5}%)`);
          c.fillStyle = g;
          c.fillRect(i * w + 1, r * w, w - 2, w - 3);
        }
      }
      blotches(c, rnd, 14, "#28331f", 14, 44, 0.6);
    },
  },
  copper: {
    metres: 2,
    paint: (c, rnd) => {
      fill(c, "#35493f");
      blotches(c, rnd, 22, "#5c8272", 16, 54, 0.5);
      blotches(c, rnd, 12, "#3b2a1c", 14, 46, 0.6);
      c.fillStyle = "rgba(0,0,0,.4)";
      for (let x = 0; x < S; x += 32) c.fillRect(x, 0, 2.5, S);
    },
  },
};

/** Grey detail that breaks up the ground up close. */
export const groundDetail: Painter = (c, rnd) => {
  fill(c, "#808080");
  blotches(c, rnd, 40, "#4c4c4c", 10, 40, 0.5);
  blotches(c, rnd, 40, "#b4b4b4", 8, 30, 0.4);
  speckle(c, rnd, 2600, ["#5a5a5a", "#a6a6a6", "#6e6e6e", "#404040"], 2.2);
};

export function glowTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 1, (c) => {
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(255,255,255,.5)");
    g.addColorStop(0.5, "rgba(255,255,255,.13)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  }, false);
}

export function mistTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 5, (c, rnd) => {
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 74;
      const x = S / 2 + Math.cos(a) * d;
      const y = S / 2 + Math.sin(a) * d * 0.55;
      const r = 24 + rnd() * 34;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,.12)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, S, S);
    }
  }, false);
}
