import { LAMPS, terrainHeight } from "@cursed/shared";
import * as THREE from "three";
import type { Quality } from "../quality";
import { createBuildings } from "./buildings";
import { createGround, createWater } from "./ground";
import { createGrass, createPeepalTree, createTrees } from "./plants";
import { glowTexture, mistTexture } from "./textures";

const MOON = new THREE.Vector3(-0.48, 0.52, -0.62).normalize();
const FOG = new THREE.Color().setRGB(0.15, 0.215, 0.25, THREE.SRGBColorSpace);
const OIL = new THREE.Color(0xff9a3c);
const CURSED = new THREE.Color(0xff2a1c);
// What the flames cast on their surroundings is paler than the flames themselves.
const OIL_LIGHT = new THREE.Color(0xffb573);
const CURSED_LIGHT = new THREE.Color(0xff5a42);

/** Everything in the village that isn't a player. */
export class Environment {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  readonly #quality: Quality;
  readonly #sky: THREE.Mesh;
  readonly #moonlight: THREE.DirectionalLight;
  readonly #lights: { light: THREE.PointLight; lamp: number }[] = [];
  readonly #mist: THREE.InstancedMesh | null = null;

  private constructor(quality: Quality) {
    this.#quality = quality;
    this.#sky = createSky(this.time);
    this.group.add(this.#sky);

    this.group.add(new THREE.HemisphereLight(0x93b4d2, 0x5a4c3e, 2.5));
    this.#moonlight = new THREE.DirectionalLight(0xb4d0f2, 2.3);
    if (quality.shadowMap > 0) {
      const { shadow } = this.#moonlight;
      this.#moonlight.castShadow = true;
      shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
      const r = quality.shadowRange;
      Object.assign(shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 110 });
      shadow.bias = -0.0006;
      shadow.normalBias = 0.05;
    }
    this.group.add(this.#moonlight, this.#moonlight.target);

    for (let i = 0; i < quality.lampLights; i++) {
      const light = new THREE.PointLight(OIL, 0, 13, 1.7);
      this.#lights.push({ light, lamp: -1 });
      this.group.add(light);
    }
    if (quality.mist > 0) {
      this.#mist = createMist(quality.mist);
      this.group.add(this.#mist);
    }
  }

  /** Builds the village piece by piece, so the page can show honest progress and stay responsive. */
  static async build(quality: Quality, progress: (done: number, label: string) => void): Promise<Environment> {
    const env = new Environment(quality);
    const steps: [string, () => THREE.Object3D[]][] = [
      ["Shaping the valley", () => [createGround(quality)]],
      ["Filling the river", () => [createWater({ time: env.time, moon: MOON })]],
      ["Raising the tharavadu", () => [createBuildings(quality)]],
      ["Growing the forest", () => [createTrees({ time: env.time }), createPeepalTree({ time: env.time })]],
      ["Cutting the grass", () => [createGrass({ time: env.time }, quality.grass)]],
      ["Lighting the lamps", () => createLamps(env.time)],
    ];
    for (const [i, [label, make]] of steps.entries()) {
      progress(i / steps.length, label);
      await new Promise((r) => setTimeout(r, 0));
      env.group.add(...make());
    }
    progress(1, "Entering the village");
    return env;
  }

  applyTo(scene: THREE.Scene): void {
    scene.fog = new THREE.Fog(FOG, this.#quality.fogNear, this.#quality.fogFar);
    scene.add(this.group);
  }

  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera): void {
    this.time.value += dt;
    const t = this.time.value;
    this.#sky.position.copy(camera.position);

    // Move the shadow area with the player, in whole texels so shadow edges don't shimmer.
    const texel = this.#quality.shadowMap ? (this.#quality.shadowRange * 2) / this.#quality.shadowMap : 1;
    const snap = (value: number): number => Math.round(value / texel / 8) * texel * 8;
    this.#moonlight.target.position.set(snap(focus.x), 0, snap(focus.z));
    this.#moonlight.position.copy(this.#moonlight.target.position).addScaledVector(MOON, 55);

    this.#shareLamps(focus, t);

    if (this.#mist) {
      const m = new THREE.Matrix4();
      const facing = camera.quaternion;
      const size = new THREE.Vector3();
      for (let i = 0; i < this.#mist.count; i++) {
        const span = 64;
        const wrap = (value: number, centre: number): number => centre + ((((value - centre) % span) + span * 1.5) % span) - span / 2;
        const x = wrap(i * 37.7 + t * 0.35, focus.x);
        const z = wrap(i * 23.3 + Math.sin(t * 0.05 + i) * 6, focus.z);
        const s = 11 + (i % 5) * 2.4;
        m.compose(new THREE.Vector3(x, terrainHeight(x, z) + 1.1 + (i % 3) * 0.35, z), facing, size.set(s, s * 0.34, 1));
        this.#mist.setMatrixAt(i, m);
      }
      this.#mist.instanceMatrix.needsUpdate = true;
    }
  }

  /** A few real lights serve all lamps: each sits at one of the nearest and fades with distance. */
  #shareLamps(focus: THREE.Vector3, t: number): void {
    const n = this.#lights.length;
    const nearest = LAMPS.map((l, i) => ({ i, d: Math.hypot(l.x - focus.x, l.z - focus.z) })).sort((a, b) => a.d - b.d).slice(0, n + 1);
    const cutoff = Math.min(26, nearest[n]?.d ?? 26);
    const wanted = new Set(nearest.slice(0, n).map((e) => e.i));
    for (const slot of this.#lights) if (!wanted.has(slot.lamp)) slot.lamp = -1;
    for (const slot of this.#lights) wanted.delete(slot.lamp);
    for (const slot of this.#lights) {
      if (slot.lamp === -1) {
        const next = wanted.values().next();
        if (next.done) {
          slot.light.intensity = 0;
          continue;
        }
        slot.lamp = next.value;
        wanted.delete(next.value);
      }
      const lamp = LAMPS[slot.lamp]!;
      const d = Math.hypot(lamp.x - focus.x, lamp.z - focus.z);
      const near = THREE.MathUtils.clamp((cutoff - d) / 5, 0, 1);
      const flicker = 0.86 + 0.09 * Math.sin(t * 9 + slot.lamp * 5) + 0.05 * Math.sin(t * 23 + slot.lamp * 3);
      slot.light.color.copy(lamp.kind === "oil" ? OIL_LIGHT : CURSED_LIGHT);
      slot.light.position.set(lamp.x, lamp.y + 0.75, lamp.z);
      slot.light.intensity = (lamp.kind === "oil" ? 11 : 12) * near * flicker;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const material of [mesh.material].flat()) {
        if (!material) continue;
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
        material.dispose();
      }
      if (o instanceof THREE.DirectionalLight) o.shadow.map?.dispose();
    });
  }
}

function createSky(time: { value: number }): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { time, moon: { value: MOON }, horizon: { value: FOG.clone().convertLinearToSRGB() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform float time;
      uniform vec3 moon;
      uniform vec3 horizon;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float cloud(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.1) * 0.27 + noise(p * 4.3 + 7.7) * 0.15 + noise(p * 8.9) * 0.08; }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec3 col = mix(vec3(0.022, 0.05, 0.075), vec3(0.004, 0.009, 0.02), pow(up, 0.5));

        vec2 field = d.xz / (0.35 + up) * 95.0;
        vec2 cell = floor(field);
        vec2 spot = fract(field) - 0.5 - 0.5 * (vec2(hash(cell + 11.0), hash(cell + 23.0)) - 0.5);
        float star = step(0.992, hash(cell)) * smoothstep(0.2, 0.04, length(spot)) * smoothstep(0.12, 0.5, up);
        col += star * (0.35 + 0.3 * sin(time * 2.0 + hash(cell + 3.0) * 40.0)) * vec3(0.8, 0.9, 1.0);

        float m = dot(d, moon);
        float disc = smoothstep(0.99885, 0.99915, m);
        vec2 face = d.xy * 60.0;
        col = mix(col, vec3(0.95, 0.93, 0.84) * (0.78 + 0.35 * noise(face)), disc);
        col += vec3(0.26, 0.36, 0.46) * pow(max(m, 0.0), 180.0) * 0.8 + vec3(0.08, 0.13, 0.18) * pow(max(m, 0.0), 14.0);

        vec2 sky = d.xz / (up + 0.18) * 0.9 + vec2(time * 0.006, 0.0);
        float c = smoothstep(0.46, 0.8, cloud(sky));
        vec3 lit = mix(vec3(0.02, 0.035, 0.05), vec3(0.2, 0.27, 0.34), pow(max(m, 0.0), 6.0));
        col = mix(col, lit, c * 0.82);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // three.js blends fog last, in screen colours. Do the same, for a seamless horizon.
        gl_FragColor.rgb = mix(horizon, gl_FragColor.rgb, smoothstep(0.02, 0.34, d.y));
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/** Brass lamps, their flames, and the pool of light each one throws on the ground. */
function createLamps(time: { value: number }): THREE.Object3D[] {
  const profile = [[0.16, 0], [0.16, 0.04], [0.05, 0.07], [0.035, 0.3], [0.06, 0.34], [0.035, 0.38], [0.035, 0.52], [0.13, 0.55], [0.13, 0.59], [0, 0.6]] as const;
  const lamp = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 9);
  const brass = new THREE.MeshLambertMaterial({ color: 0xb98a3a, emissive: 0x3d1f08 });
  const bodies = new THREE.InstancedMesh(lamp, brass, LAMPS.length);
  const m = new THREE.Matrix4();
  LAMPS.forEach((l, i) => bodies.setMatrixAt(i, m.makeTranslation(l.x, l.y, l.z)));
  bodies.computeBoundingSphere();

  const position = new Float32Array(LAMPS.length * 3);
  const color = new Float32Array(LAMPS.length * 3);
  const seed = new Float32Array(LAMPS.length);
  LAMPS.forEach((l, i) => {
    position.set([l.x, l.y + 0.68, l.z], i * 3);
    const c = l.kind === "oil" ? OIL : CURSED;
    color.set([c.r, c.g, c.b], i * 3);
    seed[i] = (i * 1.7) % 6.28;
  });
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(position, 3));
  points.setAttribute("color", new THREE.BufferAttribute(color, 3));
  points.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
  const glow = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time, map: { value: glowTexture() }, height: { value: 800 } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float seed;
      uniform float time;
      uniform float height;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float flicker = 0.85 + 0.1 * sin(time * 9.0 + seed * 7.0) + 0.05 * sin(time * 21.0 + seed);
        vColor = color * flicker;
        vFade = exp(-max(-mv.z - 6.0, 0.0) * 0.022);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(2.1 * height / -mv.z, 260.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec3 vColor;
      varying float vFade;
      void main() {
        vec2 p = gl_PointCoord;
        float halo = pow(texture2D(map, p).a, 1.7);
        vec2 f = (p - vec2(0.5, 0.485)) * vec2(26.0, 13.0 + 6.0 * (0.5 - p.y));
        float flame = smoothstep(1.0, 0.25, length(f));
        gl_FragColor = vec4(vColor * halo * 0.42 + mix(vColor, vec3(1.0, 0.9, 0.65), 0.65) * flame * 1.6, 1.0) * vFade;
        #include <colorspace_fragment>
      }`,
  });
  const flames = new THREE.Points(points, glow);
  flames.frustumCulled = false;
  flames.renderOrder = 5;
  flames.onBeforeRender = (renderer, _scene, camera) => {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    glow.uniforms.height!.value = (size.y * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5]!) / 2;
  };

  const low = LAMPS.filter((l) => l.y - terrainHeight(l.x, l.z) < 1.6);
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2, fog: false }),
    low.length,
  );
  low.forEach((l, i) => {
    const s = l.kind === "oil" ? 6.5 : 8;
    pools.setMatrixAt(i, m.makeScale(s, 1, s).setPosition(l.x, l.y + 0.05, l.z));
    pools.setColorAt(i, l.kind === "oil" ? OIL : CURSED);
  });
  pools.computeBoundingSphere();
  pools.renderOrder = 2;
  return [bodies, pools, flames];
}

function createMist(count: number): THREE.InstancedMesh {
  const material = new THREE.MeshBasicMaterial({ map: mistTexture(), color: 0x8fb0c4, transparent: true, opacity: 0.13, depthWrite: false, fog: true });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
