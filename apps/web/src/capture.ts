import "@fontsource-variable/anek-malayalam/standard.css";
import { terrainHeight } from "@cursed/shared";
import * as THREE from "three";
import { Character } from "./game/characters/Character";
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

Object.assign(window, { capture });
