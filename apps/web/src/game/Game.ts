import { WATER_LEVEL, groundBelow, landmarkAt, raycast, terrainHeight } from "@cursed/shared";
import * as THREE from "three";
import { Character } from "./characters/Character";
import { NameTag } from "./characters/NameTag";
import type { Controls } from "./controls/Controls";
import type { WorldConnection } from "./net/WorldConnection";
import { QUALITY, type Quality, type QualitySetting, detectQuality } from "./quality";
import { Dust } from "./scene/Dust";
import { Environment } from "./scene/Environment";

export interface GameStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
  quality: string;
  x: number;
  y: number;
  z: number;
  correction: number;
  others: { name: string; x: number; z: number; away: boolean }[];
}

interface Actor {
  character: Character;
  tag: NameTag;
}

const EYE = 1.42;
const CAMERA_GAP = 0.22;

/** Draws the shared world and moves the local player through it. */
export class Game {
  /** Name of the place the player just walked into, or null out in the open. */
  onPlace: ((id: string | null) => void) | null = null;
  onContextLost: (() => void) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #link: WorldConnection;
  readonly #controls: Controls;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(60, 1, 0.08, 200);
  readonly #actors = new Map<string, Actor>();
  readonly #resize: ResizeObserver;
  readonly #detected: Quality;
  #quality: Quality;
  #environment: Environment | null = null;
  #dust: Dust | null = null;
  #distance = 4.5;
  #place: string | null = null;
  #aligned = false;
  #lastFrame = 0;
  #resolution = 1;
  #frames = { count: 0, since: 0, fps: 0, slow: 0, fast: 0 };
  #disposed = false;

  /** Throws if the browser can't do 3D graphics. */
  constructor(canvas: HTMLCanvasElement, link: WorldConnection, controls: Controls, setting: QualitySetting) {
    this.#canvas = canvas;
    this.#link = link;
    this.#controls = controls;
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: "high-performance", stencil: false });
    this.#detected = QUALITY[detectQuality(this.#renderer.getContext())];
    this.#quality = setting === "auto" ? this.#detected : QUALITY[setting];
    this.#renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.#renderer.toneMappingExposure = 1.25;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#renderer.info.autoReset = true;
    canvas.addEventListener("webglcontextlost", this.#lost);
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(canvas);
  }

  readonly #lost = (e: Event): void => {
    e.preventDefault();
    this.#renderer.setAnimationLoop(null);
    this.onContextLost?.();
  };

  async load(progress: (done: number, label: string) => void): Promise<void> {
    await document.fonts.load('600 44px "Anek Malayalam Variable"', "Aa അ").catch(() => undefined);
    await this.#build(progress);
    // Upload everything to the graphics card now rather than stuttering on first sight.
    this.#place = "square";
    this.#camera.position.set(0, 3, 12);
    this.#fit();
    await this.#renderer.compileAsync(this.#scene, this.#camera).catch(() => undefined);
  }

  async #build(progress: (done: number, label: string) => void): Promise<void> {
    const quality = this.#quality;
    this.#renderer.shadowMap.enabled = quality.shadowMap > 0;
    const environment = await Environment.build(quality, progress);
    if (this.#disposed) {
      environment.dispose();
      return;
    }
    this.#environment?.dispose();
    this.#environment = environment;
    environment.applyTo(this.#scene);
    this.#camera.far = quality.fogFar + 30;
    this.#dust?.dispose();
    this.#dust = quality.dust ? new Dust() : null;
    if (this.#dust) this.#scene.add(this.#dust.points);
    for (const id of [...this.#actors.keys()]) this.#removeActor(id);
    this.#resolution = 1;
    this.#fit();
  }

  async setQuality(setting: QualitySetting): Promise<void> {
    const next = setting === "auto" ? this.#detected : QUALITY[setting];
    if (next === this.#quality) return;
    this.#quality = next;
    await this.#build(() => undefined);
  }

  start(): void {
    this.#lastFrame = performance.now();
    this.#frames.since = this.#lastFrame;
    this.#renderer.setAnimationLoop(() => this.#frame());
  }

  stop(): void {
    this.#renderer.setAnimationLoop(null);
  }

  #fit(): void {
    const w = this.#canvas.clientWidth || 1;
    const h = this.#canvas.clientHeight || 1;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, this.#quality.maxPixelRatio) * this.#resolution);
    this.#renderer.setSize(w, h, false);
    this.#camera.aspect = w / h;
    // Portrait phones need a wider view to see what's beside them.
    this.#camera.fov = w < h ? 74 : 60;
    this.#camera.updateProjectionMatrix();
  }

  #frame(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.#lastFrame) / 1000);
    this.#lastFrame = now;
    this.#measure(now);

    if (this.#link.phase.kind === "playing") this.#link.predictor.advance(dt, this.#controls.read());
    this.#updateActors(now, dt);

    const me = this.#link.predictor.view();
    if (me) {
      if (!this.#aligned) {
        this.#controls.yaw = me.yaw;
        this.#aligned = true;
      }
      // The body glides over stairs, and the camera with it.
      const body = this.#actors.get(this.#link.sessionId ?? "")?.character.object;
      this.#updateCamera(me.x, body ? body.position.y : me.y, me.z, dt);
      const place = landmarkAt(me.x, me.z)?.id ?? null;
      if (place !== this.#place) {
        this.#place = place;
        this.onPlace?.(place);
      }
      this.#environment?.update(dt, new THREE.Vector3(me.x, me.y, me.z), this.#camera);
    }
    this.#dust?.update(dt);
    this.#renderer.render(this.#scene, this.#camera);
  }

  #updateActors(now: number, dt: number): void {
    const { players, sessionId, remotes, predictor } = this.#link;
    if (!players) return;
    for (const [id, p] of players) {
      let actor = this.#actors.get(id);
      if (!actor) {
        actor = { character: new Character(p.look, this.#quality.roundedCharacters), tag: new NameTag() };
        actor.character.object.add(actor.tag.sprite);
        if (this.#quality.roundedCharacters) actor.character.footing = groundBelow;
        actor.character.onStep = (x, y, z, strength) => {
          const wet = y < WATER_LEVEL;
          if (wet) this.#dust?.puff(x, WATER_LEVEL, z, strength, true);
          else if (strength > 0.4) this.#dust?.puff(x, y, z, strength, false);
        };
        this.#scene.add(actor.character.object);
        this.#actors.set(id, actor);
      }
      const { character, tag } = actor;
      if (id === sessionId) {
        const v = predictor.view();
        if (!v) continue;
        const speed = Math.hypot(v.vx, v.vz);
        character.update({ x: v.x, y: v.y, z: v.z, yaw: v.yaw, speed, anim: v.grounded ? (speed < 0.25 ? 0 : 1) : 3 }, dt);
        character.object.visible = this.#distance > 0.75;
        tag.sprite.visible = false;
      } else {
        const v = remotes.sample(id, now);
        if (!v) continue;
        character.update(v, dt);
        tag.set(p.name, p.away);
        tag.fade(this.#camera.position.distanceTo(character.object.position));
      }
    }
    for (const id of this.#actors.keys()) if (!players.has(id)) this.#removeActor(id);
  }

  #removeActor(id: string): void {
    const actor = this.#actors.get(id);
    if (!actor) return;
    actor.tag.dispose();
    actor.character.dispose();
    this.#actors.delete(id);
  }

  #updateCamera(x: number, y: number, z: number, dt: number): void {
    const { yaw, pitch, zoom } = this.#controls;
    const portrait = this.#camera.aspect < 1;
    const wanted = (portrait ? 5.2 : 4.6) * zoom;
    const level = Math.cos(pitch);
    const dx = -Math.sin(yaw) * level;
    const dy = Math.sin(pitch);
    const dz = -Math.cos(yaw) * level;
    const eyeY = y + EYE;

    // Walls pull the camera in at once; it eases back out when there's room.
    let room = Math.max(0.35, raycast(x, eyeY, z, dx, dy, dz, wanted + CAMERA_GAP) - CAMERA_GAP);
    for (let d = 0.5; d < room; d += 0.35) {
      if (eyeY + dy * d < terrainHeight(x + dx * d, z + dz * d) + 0.2) {
        room = Math.max(0.35, d - 0.35);
        break;
      }
    }
    this.#distance = room < this.#distance ? room : this.#distance + (room - this.#distance) * (1 - Math.exp(-5 * dt));

    this.#camera.position.set(x + dx * this.#distance, eyeY + dy * this.#distance + 0.12, z + dz * this.#distance);
    this.#camera.lookAt(x - dx * 4, eyeY - dy * 4 + 0.12, z - dz * 4);
  }

  /** Counts frames, and trades resolution for smoothness when a device struggles. */
  #measure(now: number): void {
    const f = this.#frames;
    f.count++;
    const span = now - f.since;
    if (span < 1000) return;
    f.fps = Math.round((f.count * 1000) / span);
    f.count = 0;
    f.since = now;
    if (span > 1600) return; // the tab was in the background
    f.slow = f.fps < 38 ? f.slow + 1 : 0;
    f.fast = f.fps > 56 ? f.fast + 1 : 0;
    if (f.slow >= 2 && this.#resolution > 0.55) {
      this.#resolution = Math.max(0.55, this.#resolution - 0.15);
      f.slow = 0;
      this.#fit();
    } else if (f.fast >= 12 && this.#resolution < 1) {
      this.#resolution = Math.min(1, this.#resolution + 0.1);
      f.fast = 0;
      this.#fit();
    }
  }

  get stats(): GameStats {
    const me = this.#link.predictor.body;
    const { render } = this.#renderer.info;
    const others: GameStats["others"] = [];
    for (const [id, p] of this.#link.players ?? []) if (id !== this.#link.sessionId) others.push({ name: p.name, x: p.x / 100, z: p.z / 100, away: p.away });
    return {
      fps: this.#frames.fps,
      drawCalls: render.calls,
      triangles: render.triangles,
      pixelRatio: this.#renderer.getPixelRatio(),
      quality: this.#quality.name,
      x: me?.x ?? 0,
      y: me?.y ?? 0,
      z: me?.z ?? 0,
      correction: this.#link.predictor.lastCorrection,
      others,
    };
  }

  dispose(): void {
    this.#disposed = true;
    this.stop();
    this.#resize.disconnect();
    this.#canvas.removeEventListener("webglcontextlost", this.#lost);
    for (const id of [...this.#actors.keys()]) this.#removeActor(id);
    this.#dust?.dispose();
    this.#environment?.dispose();
    this.#renderer.dispose();
  }
}
