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

class Sculptor {
  readonly parts: THREE.BufferGeometry[] = [];
  readonly #rounded: boolean;

  constructor(rounded: boolean) {
    this.#rounded = rounded;
  }

  /** A block attached to one bone, given by its centre and size in the resting pose. */
  block(bone: BoneName, centre: Vec, size: Vec, color: number, radius = 0.04, tilt: Vec = [0, 0, 0]): this {
    const r = Math.min(radius, Math.min(...size) * 0.45);
    const g = this.#rounded && r > 0.012 ? new RoundedBoxGeometry(...size, 2, r) : new THREE.BoxGeometry(...size).toNonIndexed();
    return this.#add(g, bone, centre, color, tilt);
  }

  ball(bone: BoneName, centre: Vec, r: number, color: number): this {
    return this.#add(new THREE.IcosahedronGeometry(r, 1), bone, centre, color, [0, 0, 0]);
  }

  #add(g: THREE.BufferGeometry, bone: BoneName, centre: Vec, color: number, tilt: Vec): this {
    const geometry = g.index ? g.toNonIndexed() : g;
    geometry.clearGroups();
    geometry.deleteAttribute("uv");
    geometry.rotateX(tilt[0]).rotateY(tilt[1]).rotateZ(tilt[2]).translate(...centre);
    const n = geometry.getAttribute("position").count;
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
  } else if (look.hairStyle === "bun") {
    s.block("hair", [0, 1.74, -0.2], [0.2, 0.18, 0.18], hair, 0.07);
    s.block("hair", [0, 1.74, -0.12], [0.13, 0.13, 0.04], accent, 0.015);
  } else if (look.hairStyle === "long") {
    s.block("hair", [0, 1.42, -0.22], [0.42, 0.5, 0.07], hair, 0.03);
    s.block("hair", [0, 1.14, -0.225], [0.26, 0.14, 0.055], hair, 0.025);
    // A string of jasmine
    for (let i = -2; i <= 2; i++) s.ball("hair", [i * 0.055, 1.6 - Math.abs(i) * 0.012, -0.262], 0.03, 0xf3f0e2);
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
  for (const [name, parent, x, y, z] of SKELETON) {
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
