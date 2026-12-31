import type { Look } from "@cursed/shared";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Original blocky characters, built from rounded boxes on a real skeleton with
 * elbows, knees, ankles, and loose bones for hair and cloth. A whole character is one
 * mesh and one draw call, which is what lets a budget phone show a crowd.
 *
 * To replace these with artist-made models later, load a GLB whose bones use the
 * same names and the animation code keeps working unchanged.
 */

export const LEG = { hip: 0.78, thigh: 0.37, shin: 0.34, foot: 0.07, side: 0.13 } as const;

/** How much closer to the body a woman's shoulders are. */
const NARROW = 0.045;

/** name, parent, and joint position in the resting pose (metres, facing +z). */
const SKELETON = [
  ["hips", null, 0, LEG.hip, 0],
  ["chest", "hips", 0, 0.88, 0],
  ["head", "chest", 0, 1.33, 0],
  ["eyes", "head", 0, 1.52, 0.2],
  ["brows", "head", 0, 1.6, 0.2],
  ["mouth", "head", 0, 1.42, 0.2],
  ["hair", "head", 0, 1.62, -0.12],
  ["hood", "chest", 0, 1.27, -0.15],
  ["armL", "chest", 0.32, 1.23, 0],
  ["foreL", "armL", 0.33, 0.99, 0],
  ["armR", "chest", -0.32, 1.23, 0],
  ["foreR", "armR", -0.33, 0.99, 0],
  ["thighL", "hips", LEG.side, LEG.hip, 0],
  ["shinL", "thighL", LEG.side, LEG.hip - LEG.thigh, 0],
  ["footL", "shinL", LEG.side, LEG.foot, 0],
  ["thighR", "hips", -LEG.side, LEG.hip, 0],
  ["shinR", "thighR", -LEG.side, LEG.hip - LEG.thigh, 0],
  ["footR", "shinR", -LEG.side, LEG.foot, 0],
  ["skirtF", "hips", 0, 0.84, 0.05],
  ["skirtB", "hips", 0, 0.84, -0.05],
] as const;

export type BoneName = (typeof SKELETON)[number][0];
export type Bones = Record<BoneName, THREE.Bone>;
const BONE_INDEX = Object.fromEntries(SKELETON.map(([name], i) => [name, i])) as Record<BoneName, number>;

type Vec = [number, number, number];
/** Width at the bottom and at the top, as a share of the block's size. For waists and flared skirts. */
type Taper = [number, number] | null;

class Sculptor {
  readonly parts: THREE.BufferGeometry[] = [];
  readonly #rounded: boolean;

  constructor(rounded: boolean) {
    this.#rounded = rounded;
  }

  /** A block attached to one bone, given by its centre and size in the resting pose. */
  block(bone: BoneName, centre: Vec, size: Vec, color: number, radius = 0.04, tilt: Vec = [0, 0, 0], taper: Taper = null): this {
    const r = Math.min(radius, Math.min(...size) * 0.45);
    const g = this.#rounded && r > 0.012 ? new RoundedBoxGeometry(...size, 2, r) : new THREE.BoxGeometry(...size).toNonIndexed();
    return this.#add(g, bone, centre, color, tilt, taper);
  }

  ball(bone: BoneName, centre: Vec, r: number, color: number): this {
    return this.#add(new THREE.IcosahedronGeometry(r, 1), bone, centre, color, [0, 0, 0]);
  }

  #add(g: THREE.BufferGeometry, bone: BoneName, centre: Vec, color: number, tilt: Vec, taper: Taper = null): this {
    const geometry = g.index ? g.toNonIndexed() : g;
    geometry.clearGroups();
    geometry.deleteAttribute("uv");
    geometry.rotateX(tilt[0]).rotateY(tilt[1]).rotateZ(tilt[2]).translate(...centre);
    const position = geometry.getAttribute("position");
    const n = position.count;
    if (taper) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      for (let i = 0; i < n; i++) {
        const k = taper[0] + ((taper[1] - taper[0]) * (position.getY(i) - min.y)) / (max.y - min.y);
        position.setXYZ(i, position.getX(i) * k, position.getY(i), position.getZ(i) * k);
      }
      geometry.boundingBox = null;
    }
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    const index = new Uint8Array(n * 4);
    const weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      colors.set([c.r, c.g, c.b], i * 3);
      index[i * 4] = BONE_INDEX[bone];
      weight[i * 4] = 1;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(index, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4));
    this.parts.push(geometry);
    return this;
  }
}

const darker = (color: number, k: number): number => new THREE.Color(color).multiplyScalar(k).getHex();

function sculpt(look: Look, rounded: boolean): THREE.BufferGeometry {
  const s = new Sculptor(rounded);
  const { skin, hair, top, accent, bottom, shoes } = look;
  if (look.build === "woman") return sculptWoman(s, look);

  // Head and face
  s.block("head", [0, 1.52, 0], [0.42, 0.4, 0.4], skin, 0.075);
  s.block("chest", [0, 1.32, 0], [0.16, 0.1, 0.16], darker(skin, 0.85), 0.03);
  for (const side of [-1, 1]) {
    s.block("eyes", [side * 0.095, 1.52, 0.2], [0.075, 0.1, 0.02], 0xf2efe6, 0.01);
    s.block("eyes", [side * 0.09, 1.515, 0.211], [0.046, 0.072, 0.014], 0x1a100c, 0.006);
    s.block("eyes", [side * 0.09 + 0.01, 1.535, 0.219], [0.016, 0.02, 0.006], 0xffffff, 0.002);
    s.block("brows", [side * 0.095, 1.607, 0.203], [0.1, 0.022, 0.02], darker(hair, 0.9), 0.008, [0, 0, side * -0.1]);
    s.block("head", [side * 0.215, 1.51, 0], [0.03, 0.09, 0.07], darker(skin, 0.94), 0.012);
  }
  s.block("mouth", [0, 1.42, 0.2], [0.1, 0.022, 0.014], 0x5a231d, 0.005);

  // Hair
  if (look.hairStyle === "cap") {
    s.block("head", [0, 1.69, -0.01], [0.45, 0.13, 0.44], accent, 0.05);
    s.block("head", [0, 1.65, 0.27], [0.34, 0.03, 0.2], darker(accent, 0.8), 0.012, [0.12, 0, 0]);
    s.block("hair", [0, 1.55, -0.2], [0.43, 0.2, 0.06], hair, 0.025);
  } else {
    s.block("head", [0, 1.71, -0.015], [0.45, 0.1, 0.44], hair, 0.045);
    s.block("head", [0, 1.57, -0.195], [0.45, 0.28, 0.07], hair, 0.03);
    s.block("head", [0, 1.685, 0.195], [0.43, 0.075, 0.05], hair, 0.02);
    for (const side of [-1, 1]) s.block("head", [side * 0.213, 1.62, -0.05], [0.04, 0.17, 0.3], hair, 0.015);
  }
  if (look.hairStyle === "short") {
    s.block("hair", [0.05, 1.76, 0.1], [0.28, 0.08, 0.2], hair, 0.03, [0.25, 0.1, -0.12]);
    s.block("hair", [-0.08, 1.765, -0.02], [0.24, 0.07, 0.24], hair, 0.03, [0.1, -0.1, 0.1]);
  } else if (look.hairStyle === "curly") {
    const curls: Vec[] = [[-0.14, 1.77, 0.12], [0.02, 1.8, 0.13], [0.16, 1.77, 0.08], [-0.17, 1.76, -0.06], [0, 1.82, -0.03], [0.17, 1.76, -0.1], [-0.08, 1.77, -0.18], [0.09, 1.77, -0.18], [-0.2, 1.67, 0.1], [0.2, 1.67, 0.1]];
    for (const c of curls) s.ball("hair", c, 0.095, hair);
  }

  // Torso
  s.block("chest", [0, 1.09, 0], [0.5, 0.42, 0.28], top, 0.05);
  s.block("hips", [0, 0.85, 0], [0.47, 0.17, 0.27], look.topStyle === "shirt" ? bottom : top, 0.04);
  if (look.topStyle === "hoodie") {
    s.block("hood", [0, 1.27, -0.17], [0.38, 0.2, 0.15], darker(top, 0.86), 0.06, [-0.2, 0, 0]);
    s.block("chest", [0, 1.29, 0.05], [0.34, 0.07, 0.22], darker(top, 0.86), 0.03);
    s.block("chest", [0, 0.97, 0.145], [0.3, 0.13, 0.025], accent, 0.012);
    for (const side of [-1, 1]) s.block("chest", [side * 0.055, 1.19, 0.148], [0.014, 0.13, 0.012], 0xe8e2d5, 0.004);
    s.block("hips", [0, 0.785, 0], [0.48, 0.045, 0.28], accent, 0.02);
  } else if (look.topStyle === "shirt") {
    for (const side of [-1, 1]) s.block("chest", [side * 0.07, 1.285, 0.12], [0.11, 0.05, 0.07], darker(top, 0.92), 0.012, [0, 0, side * 0.45]);
    for (let i = 0; i < 4; i++) s.block("chest", [0, 1.22 - i * 0.09, 0.143], [0.02, 0.02, 0.01], accent, 0.004);
    s.block("chest", [0.13, 1.17, 0.143], [0.1, 0.09, 0.012], darker(top, 0.9), 0.004);
  } else {
    s.block("chest", [0, 1.24, 0.142], [0.07, 0.13, 0.012], accent, 0.004);
    s.block("skirtF", [0, 0.68, 0.085], [0.48, 0.32, 0.12], top, 0.04);
    s.block("skirtB", [0, 0.68, -0.085], [0.48, 0.32, 0.12], top, 0.04);
    s.block("skirtF", [0, 0.535, 0.09], [0.485, 0.035, 0.125], accent, 0.014);
    s.block("skirtB", [0, 0.535, -0.09], [0.485, 0.035, 0.125], accent, 0.014);
  }

  // Arms: sleeve, elbow, hand
  const shortSleeve = look.topStyle === "shirt";
  for (const [side, arm, fore] of [[1, "armL", "foreL"], [-1, "armR", "foreR"]] as const) {
    s.block(arm, [side * 0.33, 1.13, 0], [0.16, 0.29, 0.17], top, 0.045);
    if (shortSleeve) s.block(arm, [side * 0.33, 0.995, 0], [0.13, 0.08, 0.14], skin, 0.035);
    s.block(fore, [side * 0.33, 0.9, 0], [0.142, 0.25, 0.15], shortSleeve ? skin : top, 0.04);
    if (!shortSleeve) s.block(fore, [side * 0.33, 0.79, 0], [0.15, 0.045, 0.158], accent, 0.016);
    s.block(fore, [side * 0.33, 0.725, 0.005], [0.12, 0.12, 0.135], skin, 0.035);
    s.block(fore, [side * 0.275, 0.745, 0.055], [0.045, 0.075, 0.05], skin, 0.016);
  }

  // Legs: thigh, knee, ankle, shoe
  const mundu = look.bottomStyle === "mundu";
  for (const [side, thigh, shin, foot] of [[1, "thighL", "shinL", "footL"], [-1, "thighR", "shinR", "footR"]] as const) {
    const x = side * LEG.side;
    s.block(thigh, [x, 0.61, 0], mundu ? [0.235, 0.38, 0.25] : [0.2, 0.4, 0.21], bottom, 0.045);
    s.block(shin, [x, 0.25, 0], [0.175, 0.34, 0.185], mundu ? skin : bottom, 0.04);
    s.block(foot, [x, 0.052, 0.035], [0.185, 0.1, 0.29], shoes, 0.035);
    s.block(foot, [x, 0.014, 0.035], [0.19, 0.028, 0.295], darker(shoes, 0.55), 0.01);
  }
  if (mundu) {
    // Folded up to the knee, the way it's worn for walking.
    for (const [bone, z] of [["skirtF", 0.075], ["skirtB", -0.075]] as const) {
      s.block(bone, [0, 0.645, z], [0.495, 0.4, 0.15], bottom, 0.045);
      s.block(bone, [0, 0.47, z], [0.5, 0.045, 0.155], accent, 0.018);
    }
    s.block("hips", [0, 0.86, 0], [0.49, 0.1, 0.29], darker(bottom, 0.92), 0.035);
  }
  return mergeGeometries(s.parts);
}

const GOLD = 0xe0b040;
const JASMINE = 0xf6f2e4;

/**
 * Women have their own face, frame and clothes rather than a man's body with long hair:
 * big lashed eyes, a pottu and jhumkas, narrow shoulders, a waist, and flowing cloth.
 */
function sculptWoman(s: Sculptor, look: Look): THREE.BufferGeometry {
  const { skin, hair, top, accent, bottom, shoes } = look;
  const braid = look.hairStyle === "braid";
  const pavada = look.bottomStyle === "pavada";

  // Head and face: a softer shape that narrows towards the chin
  s.block("head", [0, 1.515, 0], [0.4, 0.39, 0.38], skin, 0.1, [0, 0, 0], [0.88, 1]);
  s.block("chest", [0, 1.32, 0], [0.12, 0.12, 0.13], darker(skin, 0.87), 0.03);
  for (const side of [-1, 1]) {
    s.block("eyes", [side * 0.092, 1.515, 0.183], [0.088, 0.112, 0.02], 0xf7f4ec, 0.01);
    s.block("eyes", [side * 0.088, 1.51, 0.195], [0.06, 0.09, 0.014], 0x3a1d10, 0.006);
    s.block("eyes", [side * 0.088, 1.508, 0.2], [0.034, 0.058, 0.012], 0x0d0706, 0.004);
    s.block("eyes", [side * 0.088 + 0.014, 1.535, 0.207], [0.02, 0.026, 0.006], 0xffffff, 0.002);
    // Kohl and lashes with a small flick
    s.block("eyes", [side * 0.094, 1.572, 0.196], [0.108, 0.02, 0.022], 0x0d0706, 0.006, [0, 0, side * -0.05]);
    s.block("eyes", [side * 0.151, 1.575, 0.188], [0.03, 0.014, 0.018], 0x0d0706, 0.004, [0, 0, side * 0.35]);
    s.block("brows", [side * 0.096, 1.629, 0.188], [0.088, 0.012, 0.016], darker(hair, 0.9), 0.004, [0, 0, side * -0.17]);
    s.block("head", [side * 0.135, 1.445, 0.176], [0.05, 0.026, 0.012], new THREE.Color(skin).lerp(new THREE.Color(0xd4545a), 0.32).getHex(), 0.004);
    // Jhumkas
    s.ball("head", [side * 0.196, 1.44, 0.055], 0.02, GOLD);
    s.block("head", [side * 0.196, 1.4, 0.055], [0.05, 0.045, 0.05], GOLD, 0.012);
  }
  s.block("mouth", [0, 1.413, 0.179], [0.078, 0.018, 0.016], 0xb23a48, 0.006);
  s.block("mouth", [0, 1.4, 0.177], [0.056, 0.016, 0.018], 0xc95561, 0.006);
  s.block("head", [0, 1.468, 0.186], [0.03, 0.03, 0.02], darker(skin, 0.93), 0.008);
  s.ball("head", [0, 1.62, 0.185], 0.015, 0xc3121f);

  // Hair: parted in the middle, falling on both sides of the face
  s.block("head", [0, 1.7, -0.02], [0.43, 0.13, 0.42], hair, 0.06);
  s.block("head", [0, 1.55, -0.175], [0.43, 0.36, 0.1], hair, 0.045);
  for (const side of [-1, 1]) {
    s.block("head", [side * 0.115, 1.686, 0.18], [0.21, 0.07, 0.05], hair, 0.022, [0, 0, side * -0.32]);
    s.block("head", [side * 0.2, 1.57, 0.02], [0.05, 0.25, 0.34], hair, 0.022);
    s.block("head", [side * 0.203, 1.51, 0.155], [0.045, 0.31, 0.06], hair, 0.02, [0, 0, side * 0.05]);
  }
  if (braid) {
    // One thick plait down the back, tied with a ribbon, with jasmine around its root
    for (let i = 0; i < 6; i++) s.block("hair", [0, 1.45 - i * 0.105, -0.245], [0.155 - i * 0.012, 0.125, 0.11 - i * 0.006], i % 2 ? darker(hair, 1.7) : hair, 0.045);
    s.block("hair", [0, 0.855, -0.245], [0.105, 0.04, 0.095], 0xc3121f, 0.014);
    s.block("hair", [0, 0.8, -0.245], [0.075, 0.09, 0.065], hair, 0.025);
    for (let i = -3; i <= 3; i++) s.ball("hair", [i * 0.05, 1.575 - Math.abs(i) ** 1.5 * 0.014, -0.248], 0.034, JASMINE);
  } else {
    // Loose waves to the waist
    s.block("hair", [0, 1.3, -0.215], [0.43, 0.4, 0.1], hair, 0.045);
    s.block("hair", [0, 1.05, -0.225], [0.39, 0.24, 0.09], hair, 0.04);
    for (const x of [-0.12, 0, 0.12]) s.block("hair", [x, 0.93, -0.225], [0.11, 0.14 - Math.abs(x) * 0.3, 0.075], hair, 0.03);
    s.block("hair", [0.2, 1.63, 0.06], [0.03, 0.05, 0.09], accent, 0.01);
    for (let i = 0; i < 4; i++) s.ball("hair", [0.215 - i * 0.008, 1.625 - i * 0.045, -0.04 - i * 0.035], 0.028, JASMINE);
  }

  // Torso: shoulders, waist, hips
  s.block("chest", [0, 1.185, 0], [0.43, 0.2, 0.25], top, 0.06, [0, 0, 0], [0.92, 0.97]);
  s.block("chest", [0, 1.02, 0], [0.4, 0.22, 0.235], top, 0.04, [0, 0, 0], [0.86, 0.98]);
  s.block("hips", [0, 0.86, 0], [0.42, 0.17, 0.25], pavada ? bottom : top, 0.045, [0, 0, 0], [1, 0.86]);
  // Gold necklace
  for (let i = -2; i <= 2; i++) s.ball("chest", [i * 0.034, 1.255 + i * i * 0.008, 0.124], 0.014, GOLD);

  if (pavada) {
    // Pattu pavada with a gold kasavu border, and a dhavani over the left shoulder
    for (const [bone, z] of [["skirtF", 0.035], ["skirtB", -0.035]] as const) {
      s.block(bone, [0, 0.55, z], [0.42, 0.6, 0.23], bottom, 0.045, [0, 0, 0], [1.38, 1]);
      s.block(bone, [0, 0.29, z * 1.36], [0.59, 0.075, 0.325], accent, 0.02, [0, 0, 0], [1.02, 0.97]);
    }
    s.block("hips", [0, 0.935, 0], [0.41, 0.045, 0.285], accent, 0.015);
    s.block("chest", [0.005, 1.12, 0.122], [0.12, 0.42, 0.022], JASMINE, 0.008, [0, 0, -0.74]);
    s.block("chest", [-0.03, 1.082, 0.128], [0.022, 0.41, 0.02], accent, 0.006, [0, 0, -0.74]);
    s.block("chest", [0.14, 1.283, -0.005], [0.12, 0.03, 0.262], JASMINE, 0.012, [0, 0, -0.08]);
    s.block("hood", [0.14, 1.0, -0.142], [0.13, 0.56, 0.025], JASMINE, 0.01);
    s.block("hood", [0.14, 0.735, -0.143], [0.135, 0.04, 0.028], accent, 0.01);
  } else {
    // Knee-length churidar top that flares, with a dupatta
    for (const [bone, z] of [["skirtF", 0.035], ["skirtB", -0.035]] as const) {
      s.block(bone, [0, 0.63, z], [0.42, 0.42, 0.21], top, 0.045, [0, 0, 0], [1.3, 1]);
      s.block(bone, [0, 0.445, z * 1.28], [0.55, 0.05, 0.28], accent, 0.016);
    }
    s.block("chest", [0, 1.21, 0.122], [0.07, 0.12, 0.014], GOLD, 0.005);
    s.block("chest", [0, 1.283, 0.06], [0.24, 0.045, 0.15], accent, 0.018, [0.35, 0, 0]);
    for (const side of [-1, 1]) {
      s.block("chest", [side * 0.125, 1.285, -0.01], [0.1, 0.035, 0.24], accent, 0.014, [0, 0, side * -0.12]);
      s.block("hood", [side * 0.14, 1.04, -0.137], [0.1, 0.48, 0.025], accent, 0.01);
      s.block("hood", [side * 0.14, 0.8, -0.138], [0.105, 0.03, 0.028], GOLD, 0.01);
    }
  }

  // Slim arms with short sleeves and bangles
  for (const [side, arm, fore] of [[1, "armL", "foreL"], [-1, "armR", "foreR"]] as const) {
    const x = side * (0.33 - NARROW);
    s.block(arm, [x, 1.185, 0], [0.135, 0.17, 0.15], top, 0.045);
    s.block(arm, [x, 1.11, 0], [0.14, 0.026, 0.155], accent, 0.01);
    s.block(arm, [x, 1.045, 0], [0.105, 0.17, 0.115], skin, 0.035);
    s.block(fore, [x, 0.89, 0], [0.1, 0.24, 0.11], skin, 0.034);
    for (let i = 0; i < 3; i++) s.block(fore, [x, 0.83 - i * 0.024, 0], [0.118, 0.014, 0.128], i === 1 ? 0xc3121f : GOLD, 0.005);
    s.block(fore, [x, 0.73, 0.005], [0.088, 0.11, 0.105], skin, 0.03);
    s.block(fore, [side * (0.29 - NARROW), 0.75, 0.05], [0.034, 0.065, 0.04], skin, 0.012);
  }

  // Legs, anklets, sandals
  for (const [side, thigh, shin, foot] of [[1, "thighL", "shinL", "footL"], [-1, "thighR", "shinR", "footR"]] as const) {
    const x = side * LEG.side * 0.92;
    s.block(thigh, [x, 0.61, 0], [0.15, 0.4, 0.15], bottom, 0.045);
    s.block(shin, [x, 0.25, 0], [0.14, 0.34, 0.15], pavada ? skin : bottom, 0.04, [0, 0, 0]);
    s.block(shin, [x, 0.115, 0], [0.15, 0.02, 0.16], GOLD, 0.007);
    s.block(foot, [x, 0.06, 0.03], [0.135, 0.065, 0.245], skin, 0.028);
    s.block(foot, [x, 0.014, 0.035], [0.155, 0.028, 0.275], shoes, 0.01);
    s.block(foot, [x, 0.078, 0.07], [0.145, 0.034, 0.05], shoes, 0.012);
  }
  return mergeGeometries(s.parts);
}

const cache = new Map<string, THREE.BufferGeometry>();
let material: THREE.MeshLambertMaterial | null = null;

/** Geometry and material are shared by everyone with the same look. */
export function createBody(look: Look, rounded: boolean): { mesh: THREE.SkinnedMesh; bones: Bones } {
  const key = `${look.id}:${rounded}`;
  let geometry = cache.get(key);
  if (!geometry) cache.set(key, (geometry = sculpt(look, rounded)));
  // A little light of their own keeps players readable in the darkest corners.
  material ??= new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x0b0f14 });

  const list: THREE.Bone[] = [];
  const bones = {} as Bones;
  const rest: Partial<Record<BoneName, Vec>> = {};
  const inward = look.build === "woman" ? NARROW : 0;
  for (const [name, parent, restX, y, z] of SKELETON) {
    const x = /^(arm|fore)/.test(name) ? restX - Math.sign(restX) * inward : restX;
    const bone = new THREE.Bone();
    bone.name = name;
    const from: Vec = parent ? rest[parent]! : [0, 0, 0];
    bone.position.set(x - from[0], y - from[1], z - from[2]);
    rest[name] = [x, y, z];
    bones[name] = bone;
    list.push(bone);
    if (parent) bones[parent].add(bone);
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(bones.hips);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // Animated limbs reach outside the resting shape, so use a roomy fixed sphere for culling.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5);
  return { mesh, bones };
}
