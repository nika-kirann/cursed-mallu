import "@fontsource-variable/anek-malayalam/standard.css";
import { terrainHeight } from "@cursed/shared";
import * as THREE from "three";
import { Character, type Gesture } from "./game/characters/Character";
import { QUALITY, type QualityName } from "./game/quality";
import { Environment } from "./game/scene/Environment";

interface Shot {
  quality?: QualityName;
  camera: [number, number, number];
  target: [number, number, number];
  fov?: number;
  /** x, z, yaw, look, speed */
  people?: [number, number, number, number, number][];
  time?: number;
}

/** Photographs the game world exactly as the game draws it. */
async function capture(shot: Shot): Promise<string> {
  const canvas = document.querySelector("canvas")!;
  await document.fonts.load('600 44px "Anek Malayalam Variable"', "Aa അ");
  const quality = QUALITY[shot.quality ?? "high"];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.enabled = quality.shadowMap > 0;
  renderer.setSize(innerWidth, innerHeight, false);
  const scene = new THREE.Scene();
  const environment = await Environment.build(quality, () => undefined);
  environment.applyTo(scene);
  const camera = new THREE.PerspectiveCamera(shot.fov ?? 60, innerWidth / innerHeight, 0.08, quality.fogFar + 30);
  const [cx, cy, cz] = shot.camera;
  const [tx, ty, tz] = shot.target;
  camera.position.set(cx, terrainHeight(cx, cz) + cy, cz);
  camera.lookAt(tx, terrainHeight(tx, tz) + ty, tz);
  camera.updateMatrixWorld();

  for (const [x, z, yaw, look, speed] of shot.people ?? []) {
    const c = new Character(look, quality.roundedCharacters);
    scene.add(c.object);
    // Walk up to the spot so limbs and cloth are caught mid-motion.
    const steps = 45;
    for (let i = steps; i >= 0; i--) {
      const back = (i / 30) * speed;
      const px = x - Math.sin(yaw) * back;
      const pz = z - Math.cos(yaw) * back;
      c.update({ x: px, y: terrainHeight(px, pz), z: pz, yaw, speed, anim: speed === 0 ? 0 : speed > 4 ? 2 : 1 }, 1 / 30);
    }
  }
  const focus = new THREE.Vector3(tx, 0, tz);
  environment.update(shot.time ?? 12, focus, camera);
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  const picture = canvas.toDataURL("image/webp", 0.84);
  environment.dispose();
  renderer.dispose();
  return picture;
}

interface Moment {
  speed: number;
  y: number;
  anim: 0 | 1 | 2 | 3;
  yaw: number;
}

const STAIR = { z: 7, deep: 0.35, high: 0.17, count: 8 };
const stairs = (z: number): number => Math.min(STAIR.count, Math.max(0, Math.floor((z - STAIR.z) / STAIR.deep) + 1)) * STAIR.high;

const STAND = (): Moment => ({ speed: 0, y: 0, anim: 0, yaw: 0 });

/** What the player does, second by second. */
const MOTIONS: Record<string, { from: number; to: number; look: number; play?: Gesture; at: (t: number) => Moment }> = {
  idle: { from: 2, to: 6, look: 0, at: () => ({ speed: 0, y: 0, anim: 0, yaw: 0 }) },
  walk: { from: 2, to: 2.9, look: 0, at: () => ({ speed: 3.3, y: 0, anim: 1, yaw: 0 }) },
  run: { from: 2, to: 2.55, look: 1, at: () => ({ speed: 6.2, y: 0, anim: 2, yaw: 0 }) },
  start: { from: 1.95, to: 2.6, look: 3, at: (t) => { const s = Math.min(6.2, Math.max(0, t - 2) * 26); return { speed: s, y: 0, anim: s > 4 ? 2 : s > 0.25 ? 1 : 0, yaw: 0 }; } },
  stop: { from: 1.95, to: 2.75, look: 3, at: (t) => { const s = Math.max(0, 6.2 - Math.max(0, t - 2) * 22); return { speed: s, y: 0, anim: s > 4 ? 2 : s > 0.25 ? 1 : 0, yaw: 0 }; } },
  jump: { from: 1.95, to: 2.75, look: 4, at: (t) => { const k = t - 2; const y = k > 0 && k < 0.68 ? 6.8 * k - 10 * k * k : 0; return { speed: 3.3, y: Math.max(0, y), anim: y > 0 ? 3 : 1, yaw: 0 }; } },
  land: { from: 1.9, to: 2.8, look: 2, at: (t) => { const y = Math.max(0, 5 - 10 * Math.max(0, t - 1.3) ** 2); return { speed: 0, y, anim: y > 0 ? 3 : 0, yaw: 0 }; } },
  stairs: { from: 1.95, to: 2.9, look: 3, at: (t) => ({ speed: 3.3, y: stairs(3.3 * t + 0.22), anim: 1, yaw: 0 }) },
  cold: { from: 2, to: 5.2, look: 1, play: "cold", at: STAND },
  scratch: { from: 2, to: 4.6, look: 0, play: "scratch", at: STAND },
  behind: { from: 2, to: 4.8, look: 3, play: "behind", at: STAND },
  peer: { from: 2, to: 5.2, look: 5, play: "peer", at: STAND },
  turn: { from: 2, to: 2.7, look: 1, at: (t) => ({ speed: 6.2, y: 0, anim: 2, yaw: Math.max(0, Math.min(2.4, (t - 2) * 6)) }) },
};

/** Draws one movement as twelve frames from the side and twelve from the front, and measures it. */
function filmStrip(name: string, seed = 1): { picture: string; slide: number; jump: number; joint: string; broken: boolean } {
  // The same "random" choices every time, so two runs can be compared.
  let s = seed * 7919;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const motion = MOTIONS[name]!;
  const columns = 12;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  const cell = { w: 125, h: 270 };
  renderer.setSize(cell.w * columns, cell.h * 2, false);
  renderer.setScissorTest(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x39424c);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 2.2), new THREE.GridHelper(400, 800, 0x20262c, 0x20262c));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 4, 5);
  scene.add(sun);
  const character = new Character(motion.look, true);
  scene.add(character.object);
  if (name === "stairs") {
    character.footing = (_x, z) => stairs(z);
    for (let i = 0; i < STAIR.count; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2, STAIR.high, 9), new THREE.MeshLambertMaterial({ color: i % 2 ? 0x8a7a66 : 0x6f6253 }));
      step.position.set(0, STAIR.high * (i + 0.5), STAIR.z + STAIR.deep * i + 4.5);
      scene.add(step);
    }
  }
  const camera = new THREE.PerspectiveCamera(26, cell.w / cell.h, 0.1, 60);

  const bones = character.mesh.skeleton.bones.filter((b) => !/eyes|brows|mouth/.test(b.name));
  const feet = ["footL", "footR"].map((n) => bones.find((b) => b.name === n)!);
  const before = new Map<THREE.Bone, THREE.Quaternion>();
  const soles = [0, 1, 2, 3].map(() => new THREE.Vector3(0, 9, 0));
  const slides: number[] = [];
  const dt = 1 / 60;
  let x = 0;
  let z = 0;
  let next = 0;
  let jump = 0;
  let joint = "";
  let broken = false;
  for (let frame = 0; next < columns; frame++) {
    const t = frame * dt;
    const m = motion.at(t);
    if (motion.play && "play" in character && frame === Math.round(motion.from / dt)) character.play(motion.play);
    x += Math.sin(m.yaw) * m.speed * dt;
    z += Math.cos(m.yaw) * m.speed * dt;
    character.update({ x, z, ...m }, dt);
    character.object.updateMatrixWorld(true);
    for (const b of bones) {
      if (!Number.isFinite(b.quaternion.x + b.position.y)) broken = true;
      const old = before.get(b);
      if (old && t >= motion.from && old.angleTo(b.quaternion) > jump) {
        jump = old.angleTo(b.quaternion);
        joint = `${b.name} at ${t.toFixed(2)} s`;
      }
      before.set(b, (old ?? new THREE.Quaternion()).copy(b.quaternion));
    }
    // Toe and heel of both shoes: whichever is on the ground must not move.
    soles.forEach((sole, i) => {
      const p = feet[i >> 1]!.localToWorld(new THREE.Vector3(0, -0.07, i % 2 ? 0.17 : -0.11));
      if (t > motion.from && m.anim !== 3 && name !== "stairs" && p.y < 0.006 && sole.y < 0.006) slides.push(Math.hypot(p.x - sole.x, p.z - sole.z) / dt);
      sole.copy(p);
    });
    if (t >= motion.from + ((motion.to - motion.from) * next) / (columns - 1) - 1e-6) {
      for (const [row, dx, dz] of [[1, 5.2, 0], [0, 1.6, 4.9]] as const) {
        const follow = name === "stairs" ? m.y : m.y * 0.5;
        camera.position.set(x + dx, 1.05 + follow, z + dz);
        camera.lookAt(x, 0.95 + follow, z);
        renderer.setViewport(next * cell.w, row * cell.h, cell.w, cell.h);
        renderer.setScissor(next * cell.w, row * cell.h, cell.w, cell.h);
        renderer.render(scene, camera);
      }
      next++;
    }
  }
  const picture = canvas.toDataURL("image/webp", 0.9);
  renderer.dispose();
  // The typical worst moment, ignoring the single frame in which a foot lands or leaves.
  slides.sort((a, b) => a - b);
  return { picture, slide: slides[Math.floor(slides.length * 0.9)] ?? 0, jump, joint, broken };
}

Object.assign(window, { capture, filmStrip, motions: Object.keys(MOTIONS) });
