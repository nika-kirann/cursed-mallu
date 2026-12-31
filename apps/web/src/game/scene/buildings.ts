import { CYLINDERS, type Material, ROOFS, type Roof, SOLIDS } from "@cursed/shared";
import * as THREE from "three";
import type { Quality } from "../quality";
import { SURFACES, canvasTexture, random } from "./textures";

/** Collects quads and cylinders into one mesh per material, so the whole village is about a dozen draw calls. */
class MeshBuilder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];

  /** Corners in counter-clockwise order. `shade` is brightness per corner. */
  quad(corners: THREE.Vector3[], uv: [number, number][], shade: number[]): void {
    const [a, b, c, d] = corners as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a));
    if (n.lengthSq() < 1e-10) n.crossVectors(c.clone().sub(b), d.clone().sub(b));
    n.normalize();
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = corners[i]!;
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(...uv[i]!);
      this.colors.push(shade[i]!, shade[i]!, shade[i]!);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    return g;
  }
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

function addBox(m: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, metres: number, tint: number): void {
  const s = 1 / metres;
  // Grime gathers where walls meet the floor.
  const lo = tint * (y1 - y0 > 0.8 ? 0.68 : 0.88);
  const hi = tint;
  const sides = [lo, lo, hi, hi];
  m.quad([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], [[x0 * s, y0 * s], [x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s]], sides);
  m.quad([v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0)], [[x1 * s, y0 * s], [x0 * s, y0 * s], [x0 * s, y1 * s], [x1 * s, y1 * s]], sides);
  m.quad([v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1)], [[z1 * s, y0 * s], [z0 * s, y0 * s], [z0 * s, y1 * s], [z1 * s, y1 * s]], sides);
  m.quad([v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)], [[z0 * s, y0 * s], [z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s]], sides);
  m.quad([v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0)], [[x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s], [x0 * s, z0 * s]], [hi, hi, hi, hi]);
  if (y0 > 0.1) m.quad([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], [[x0 * s, z0 * s], [x1 * s, z0 * s], [x1 * s, z1 * s], [x0 * s, z1 * s]], [lo, lo, lo, lo]);
}

function addCylinder(m: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, sides: number, metres: number): void {
  const s = 1 / metres;
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const b = ((i + 1) / sides) * Math.PI * 2;
    const ax = x + Math.cos(a) * r;
    const az = z + Math.sin(a) * r;
    const bx = x + Math.cos(b) * r;
    const bz = z + Math.sin(b) * r;
    const u0 = a * r * s;
    const u1 = b * r * s;
    m.quad([v(bx, y0, bz), v(ax, y0, az), v(ax, y1, az), v(bx, y1, bz)], [[u1, y0 * s], [u0, y0 * s], [u0, y1 * s], [u1, y1 * s]], [0.7, 0.7, 1, 1]);
    m.quad([v(x, y1, z), v(bx, y1, bz), v(ax, y1, az), v(x, y1, z)], [[x * s, z * s], [bx * s, bz * s], [ax * s, az * s], [x * s, z * s]], [1, 1, 1, 1]);
  }
}

/** Hipped roof, or a ring of roof around an open courtyard. */
function addRoof(m: MeshBuilder, r: Roof, metres: number): void {
  const s = 1 / metres;
  const slope = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    const along = b.clone().sub(a).normalize();
    const project = (p: THREE.Vector3): [number, number] => {
      const rel = p.clone().sub(a);
      const u = rel.dot(along);
      return [u * s, Math.sqrt(Math.max(0, rel.lengthSq() - u * u)) * s];
    };
    m.quad([a, b, c, d], [project(a), project(b), project(c), project(d)], [0.82, 0.82, 1.05, 1.05]);
  };
  const ring = (hx: number, hz: number, y: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] => [
    v(r.x - hx, y, r.z + hz), v(r.x + hx, y, r.z + hz), v(r.x + hx, y, r.z - hz), v(r.x - hx, y, r.z - hz),
  ];
  const outer = ring(r.hx, r.hz, r.y);
  const drop = ring(r.hx, r.hz, r.y - 0.14);
  const top = r.y + r.height;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    slope(drop[i]!, drop[j]!, outer[j]!, outer[i]!);
  }
  if (r.hole) {
    const mid = ring((r.hx + r.hole.hx) / 2, (r.hz + r.hole.hz) / 2, top);
    const inner = ring(r.hole.hx, r.hole.hz, r.y + 0.35);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      slope(outer[i]!, outer[j]!, mid[j]!, mid[i]!);
      slope(inner[j]!, inner[i]!, mid[i]!, mid[j]!);
    }
    return;
  }
  const run = Math.max(0, r.hx - r.hz);
  const rise = Math.max(0, r.hz - r.hx);
  const ridge: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = run > 0
    ? [v(r.x - run, top, r.z), v(r.x + run, top, r.z), v(r.x + run, top, r.z), v(r.x - run, top, r.z)]
    : [v(r.x, top, r.z + rise), v(r.x, top, r.z + rise), v(r.x, top, r.z - rise), v(r.x, top, r.z - rise)];
  for (let i = 0; i < 4; i++) slope(outer[i]!, outer[(i + 1) % 4]!, ridge[(i + 1) % 4]!, ridge[i]!);
}

/** Draws exactly the boxes and cylinders the server collides against, plus roofs. */
export function createBuildings(quality: Quality): THREE.Group {
  const group = new THREE.Group();
  const builders = new Map<Material | "tile" | "copper", MeshBuilder>();
  const builder = (mat: Material | "tile" | "copper"): MeshBuilder => {
    let b = builders.get(mat);
    if (!b) builders.set(mat, (b = new MeshBuilder()));
    return b;
  };
  const rnd = random(99);
  for (const b of SOLIDS) {
    addBox(builder(b.mat), b.x - b.hx, b.x + b.hx, b.y - b.hy, b.y + b.hy, b.z - b.hz, b.z + b.hz, SURFACES[b.mat].metres, 0.93 + rnd() * 0.12);
  }
  for (const c of CYLINDERS) addCylinder(builder(c.mat), c.x, c.z, c.r, c.y0, c.y1, c.sides ?? 10, SURFACES[c.mat].metres);
  for (const r of ROOFS) addRoof(builder(r.mat), r, SURFACES[r.mat].metres);

  let seed = 11;
  for (const [mat, b] of builders) {
    const roof = mat === "tile" || mat === "copper" || mat === "thatch";
    const material = new THREE.MeshLambertMaterial({
      map: canvasTexture(quality.textureSize, seed++, SURFACES[mat].paint),
      vertexColors: true,
      side: roof ? THREE.DoubleSide : THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(b.build(), material);
    mesh.name = mat;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.add(createWelcomeBoard());
  return group;
}

function createWelcomeBoard(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#2a1a12";
  c.fillRect(0, 0, 1024, 384);
  const rnd = random(4);
  for (let i = 0; i < 160; i++) {
    c.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "150,105,70"},${rnd() * 0.12})`;
    c.fillRect(0, rnd() * 384, 1024, 1 + rnd() * 5);
  }
  c.strokeStyle = "#8f2a22";
  c.lineWidth = 8;
  c.strokeRect(20, 20, 984, 344);
  c.textAlign = "center";
  c.fillStyle = "#e9dcc3";
  c.font = '800 118px "Anek Malayalam Variable", sans-serif';
  c.fillText("CURSED MALLU", 512, 168);
  c.fillStyle = "#d8553f";
  c.font = '600 62px "Anek Malayalam Variable", sans-serif';
  c.fillText("ശപിക്കപ്പെട്ട ഗ്രാമം", 512, 262);
  c.fillStyle = "#b8a88c";
  c.font = '500 36px "Anek Malayalam Variable", sans-serif';
  c.fillText("Stay near the lamps. Stay together.", 512, 326);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.66), new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22 }));
  mesh.position.set(8.5, 1.95, -10.93);
  return mesh;
}
