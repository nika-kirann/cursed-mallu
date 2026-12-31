import { FOREST, TREES, type TreeKind, WORLD_LIMIT, distanceToPath, terrainHeight, waterAmount } from "@cursed/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random } from "./textures";

type Shared = { time: { value: number } };

/** Colours a geometry and marks how strongly each vertex moves in the wind. */
function finish(g: THREE.BufferGeometry, color: number, sway: (x: number, y: number, z: number) => number, shade = 0.12, rnd = random(3)): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute("uv");
  const p = out.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  const sways = new Float32Array(p.count);
  const base = new THREE.Color(color);
  for (let i = 0; i < p.count; i += 3) {
    const k = 1 - shade + rnd() * shade * 2;
    for (let j = i; j < i + 3; j++) {
      colors.set([base.r * k, base.g * k, base.b * k], j * 3);
      sways[j] = sway(p.getX(j), p.getY(j), p.getZ(j));
    }
  }
  out.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  out.setAttribute("sway", new THREE.BufferAttribute(sways, 1));
  out.computeVertexNormals();
  return out;
}

/** A trunk that follows a curve, made of a few straight sections. */
function trunk(points: [number, number, number][], radii: number[], sides: number, color: number, sway: (y: number) => number): THREE.BufferGeometry {
  const verts: number[] = [];
  const ring = (i: number, s: number): [number, number, number] => {
    const [x, y, z] = points[i]!;
    const a = (s / sides) * Math.PI * 2;
    return [x + Math.cos(a) * radii[i]!, y, z + Math.sin(a) * radii[i]!];
  };
  for (let i = 0; i + 1 < points.length; i++) {
    for (let s = 0; s < sides; s++) {
      const a = ring(i, s);
      const b = ring(i, s + 1);
      const c = ring(i + 1, s + 1);
      const d = ring(i + 1, s);
      verts.push(...b, ...a, ...d, ...b, ...d, ...c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  return finish(g, color, (_x, y) => sway(y));
}

/** One drooping palm leaf: a folded strip that narrows towards the tip. */
function frond(angle: number, lift: number, length: number, width: number, droop: number, origin: [number, number, number], color: number): THREE.BufferGeometry {
  const verts: number[] = [];
  const steps = 5;
  const at = (t: number, side: number): [number, number, number] => {
    const out = length * t;
    const w = width * Math.sin(Math.PI * (0.12 + 0.86 * t)) * side;
    const y = lift * t - droop * t * t - Math.abs(side) * width * 0.45 * t;
    return [origin[0] + Math.cos(angle) * out - Math.sin(angle) * w, origin[1] + y, origin[2] + Math.sin(angle) * out + Math.cos(angle) * w];
  };
  for (let i = 0; i < steps; i++) {
    const a = i / steps;
    const b = (i + 1) / steps;
    for (const side of [-1, 1]) {
      verts.push(...at(a, 0), ...at(a, side), ...at(b, side), ...at(a, 0), ...at(b, side), ...at(b, 0));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  return finish(g, color, (x, y, z) => 0.5 + Math.hypot(x - origin[0], y - origin[1], z - origin[2]) * 0.22, 0.2);
}

function blob(x: number, y: number, z: number, r: number, color: number, seed: number, detail = 1): THREE.BufferGeometry {
  const rnd = random(seed);
  const g = new THREE.IcosahedronGeometry(r, detail); // comes without an index
  const p = g.getAttribute("position");
  const wobble = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    let k = wobble.get(key);
    if (!k) wobble.set(key, (k = 0.82 + rnd() * 0.36));
    p.setXYZ(i, x + p.getX(i) * k, y + p.getY(i) * k * 0.72, z + p.getZ(i) * k);
  }
  return finish(g, color, () => 0.55, 0.22, rnd);
}

function treeGeometry(kind: TreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = random(kind.length * 7 + kind.charCodeAt(0));
  if (kind === "coconut") {
    parts.push(trunk([[0, -0.3, 0], [0.1, 0.5, 0], [0.35, 2.6, 0.05], [0.8, 5, 0.1], [1.35, 7.4, 0.1]], [0.34, 0.22, 0.17, 0.14, 0.13], 6, 0x5b4a3a, (y) => Math.max(0, y) * 0.055));
    const top: [number, number, number] = [1.37, 7.4, 0.1];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + rnd() * 0.3;
      parts.push(frond(a, 1.0 + rnd() * 1.2, 3.1 + rnd() * 0.6, 0.5, 2.6 + rnd() * 1.4, top, [0x3c5a2c, 0x486633, 0x5d6a33][i % 3]!));
    }
    for (let i = 0; i < 4; i++) parts.push(blob(1.37 + Math.cos(i * 1.6) * 0.25, 7.15, 0.1 + Math.sin(i * 1.6) * 0.25, 0.17, 0x6b5a2a, i + 1, 0));
  } else if (kind === "areca") {
    parts.push(trunk([[0, -0.3, 0], [0.03, 3.5, 0], [0.08, 7.8, 0.04]], [0.13, 0.09, 0.08], 5, 0x6c6a55, (y) => Math.max(0, y) * 0.06));
    for (let i = 0; i < 7; i++) parts.push(frond((i / 7) * Math.PI * 2 + rnd() * 0.4, 1.3 + rnd() * 0.6, 1.7, 0.38, 1.7, [0.08, 7.8, 0.04], [0x3f6130, 0x34522a][i % 2]!));
  } else if (kind === "jungle") {
    parts.push(trunk([[0, -0.4, 0], [0.05, 0.4, 0], [0, 2.2, 0.1], [0.25, 4.6, 0]], [0.72, 0.42, 0.33, 0.2], 7, 0x3b2f26, (y) => Math.max(0, y - 1) * 0.05));
    parts.push(trunk([[0, 2.2, 0.1], [-0.9, 3.4, 0.5], [-1.4, 4.4, 0.7]], [0.2, 0.13, 0.08], 5, 0x3b2f26, (y) => Math.max(0, y - 1) * 0.05));
    const greens = [0x2b4425, 0x35502a, 0x25391f, 0x3d5a2e];
    [[0.3, 5.5, 0, 2.1], [-1.5, 4.8, 0.8, 1.55], [1.5, 4.9, -0.8, 1.5], [0.2, 4.6, 1.6, 1.35], [-0.3, 6.7, -0.4, 1.4]].forEach(([x, y, z, r], i) => parts.push(blob(x!, y!, z!, r!, greens[i % 4]!, i + 20)));
  } else {
    const bark = 0x4a4240;
    parts.push(trunk([[0, -0.3, 0], [0.05, 0.6, 0], [0.2, 2.4, 0.1], [-0.1, 4.2, 0], [0.4, 6, -0.2]], [0.5, 0.33, 0.25, 0.15, 0.04], 6, bark, (y) => Math.max(0, y) * 0.02));
    for (let i = 0; i < 6; i++) {
      const a = i * 1.3 + rnd();
      const y = 1.9 + i * 0.55;
      const l = 1.3 + rnd() * 1.1;
      const from: [number, number, number] = [0.12, y, 0.05];
      const elbow: [number, number, number] = [Math.cos(a) * l * 0.6, y + 0.45, Math.sin(a) * l * 0.6];
      parts.push(trunk([from, elbow, [Math.cos(a + 0.3) * l, y + 1.3, Math.sin(a + 0.3) * l]], [0.11, 0.07, 0.02], 4, bark, (h) => h * 0.025));
    }
  }
  return mergeGeometries(parts);
}

/** Lit like everything else, but bends in the wind on the graphics card. */
export function windMaterial(shared: Shared, options: { strength: number; side?: THREE.Side }): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: options.side ?? THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = shared.time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float sway;\nuniform float time;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 root = instanceMatrix[3].xz;
        #else
          vec2 root = vec2(0.0);
        #endif
        float gust = 0.55 + 0.45 * sin(time * 0.37 + root.x * 0.05 + root.y * 0.04);
        float phase = root.x * 0.7 + root.y * 0.9;
        float bend = sway * ${options.strength.toFixed(3)} * gust;
        transformed.x += bend * (sin(time * 1.25 + phase) + 0.4 * sin(time * 3.1 + phase * 2.0 + position.y));
        transformed.z += bend * (cos(time * 1.05 + phase) * 0.7 + 0.35 * sin(time * 2.7 + position.x));
        transformed.y += bend * 0.35 * sin(time * 2.2 + phase + position.x * 1.5);`,
      );
  };
  return material;
}

const CHUNK = 50;
const chunkOf = (x: number, z: number): string => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.computeBoundingSphere();
  return mesh;
}

/** Trees, grouped by area so the ones behind the camera cost nothing. */
export function createTrees(shared: Shared): THREE.Group {
  const group = new THREE.Group();
  const material = windMaterial(shared, { strength: 0.085 });
  for (const kind of ["coconut", "areca", "jungle", "dead"] as const) {
    const geometry = treeGeometry(kind);
    const chunks = new Map<string, THREE.Matrix4[]>();
    for (const t of TREES) {
      if (t.kind !== kind) continue;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(t.x, t.y, t.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot),
        new THREE.Vector3(t.scale, t.scale * (0.92 + (t.rot % 0.3)), t.scale),
      );
      const key = chunkOf(t.x, t.z);
      const list = chunks.get(key);
      if (list) list.push(m);
      else chunks.set(key, [m]);
    }
    for (const matrices of chunks.values()) {
      const mesh = instanced(geometry, material, matrices);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

/** The old peepal tree in the middle of the square. Its trunk is part of the shared map. */
export function createPeepalTree(shared: Shared): THREE.Mesh {
  const rnd = random(8);
  const bark = 0x4b3d31;
  const parts: THREE.BufferGeometry[] = [];
  const rigid = (y: number): number => Math.max(0, y - 6) * 0.03;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(trunk([[Math.cos(a) * 1.75, 0.75, Math.sin(a) * 1.75], [Math.cos(a) * 0.95, 1.2, Math.sin(a) * 0.95], [Math.cos(a) * 0.72, 3.4, Math.sin(a) * 0.72]], [0.24, 0.3, 0.16], 5, bark, rigid));
  }
  const greens = [0x3a5a2c, 0x2f4a26, 0x466a34, 0x2a4222];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
    const reach = 4 + rnd() * 2.2;
    const y = 7.4 + rnd() * 2;
    const end: [number, number, number] = [Math.cos(a) * reach, y + 0.8, Math.sin(a) * reach];
    parts.push(trunk([[Math.cos(a) * 0.4, 5.6 + rnd(), Math.sin(a) * 0.4], [Math.cos(a) * reach * 0.55, y, Math.sin(a) * reach * 0.55], end], [0.36, 0.2, 0.08], 5, bark, rigid));
    parts.push(blob(end[0], end[1] + 0.5, end[2], 2 + rnd() * 0.8, greens[i % 4]!, i + 40));
    // Aerial roots
    if (i % 2 === 0) {
      const rx = Math.cos(a) * reach * 0.6;
      const rz = Math.sin(a) * reach * 0.6;
      parts.push(trunk([[rx, y, rz], [rx + 0.1, y - 2.2, rz], [rx, y - 3.4 - rnd(), rz + 0.1]], [0.05, 0.035, 0.015], 4, 0x5e5042, (h) => Math.max(0, y - h) * 0.35));
    }
  }
  for (let i = 0; i < 5; i++) parts.push(blob((rnd() - 0.5) * 5, 10 + rnd() * 1.6, (rnd() - 0.5) * 5, 2.3 + rnd() * 0.8, greens[i % 4]!, i + 60));
  parts.push(trunk([[0, 7.6, 0], [0.2, 9, 0.1], [0, 10.6, 0]], [0.85, 0.5, 0.2], 7, bark, rigid));
  const mesh = new THREE.Mesh(mergeGeometries(parts), windMaterial(shared, { strength: 0.1 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Tufts of grass away from paths, water and buildings. */
export function createGrass(shared: Shared, count: number): THREE.Group {
  const verts: number[] = [];
  const rnd = random(55);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd();
    const x = Math.cos(a) * 0.12;
    const z = Math.sin(a) * 0.12;
    const h = 0.26 + rnd() * 0.24;
    const w = 0.035;
    verts.push(x - Math.sin(a) * w, 0, z + Math.cos(a) * w, x + Math.sin(a) * w, 0, z - Math.cos(a) * w, x * 2.6, h, z * 2.6);
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  const geometry = finish(blades, 0x55693a, (_x, y) => y * 1.6, 0.25);
  // Light grass from above like the ground beneath it, instead of per blade.
  const normal = geometry.getAttribute("normal");
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);

  const material = windMaterial(shared, { strength: 0.12 });
  const chunks = new Map<string, THREE.Matrix4[]>();
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 4; tries++) {
    const x = (rnd() * 2 - 1) * (WORLD_LIMIT + 6);
    const z = (rnd() * 2 - 1) * (WORLD_LIMIT + 6);
    const bare =
      Math.hypot(x, z) < 15 || waterAmount(x, z) > 0.3 || (Math.abs(x) < 15 && z > -85 && z < -57) || (Math.abs(x - 72) < 14 && Math.abs(z + 8) < 14) ||
      Math.hypot(x - 10, z - 78) < 15 || (Math.hypot(x - FOREST.x, z - FOREST.z) < FOREST.r && rnd() < 0.5) || distanceToPath(x, z) < 0.3;
    if (bare) continue;
    const s = 0.7 + rnd() * 0.9;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, terrainHeight(x, z) - 0.03, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28), new THREE.Vector3(s, s, s));
    const key = chunkOf(x, z);
    const list = chunks.get(key);
    if (list) list.push(m);
    else chunks.set(key, [m]);
    placed++;
  }
  const group = new THREE.Group();
  for (const matrices of chunks.values()) {
    const mesh = instanced(geometry, material, matrices);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
