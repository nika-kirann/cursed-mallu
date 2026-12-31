import * as THREE from "three";
import { glowTexture } from "./textures";

const POOL = 72;

/** Puffs under running feet and splashes in the river, from one fixed pool. */
export class Dust {
  readonly points: THREE.Points;
  readonly #time = { value: 0 };
  readonly #geometry = new THREE.BufferGeometry();
  #next = 0;

  constructor() {
    this.#geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(POOL * 3), 3));
    this.#geometry.setAttribute("drift", new THREE.BufferAttribute(new Float32Array(POOL * 3), 3));
    this.#geometry.setAttribute("born", new THREE.BufferAttribute(new Float32Array(POOL).fill(-10), 1));
    this.#geometry.setAttribute("wet", new THREE.BufferAttribute(new Float32Array(POOL), 1));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: this.#time, map: { value: glowTexture() } },
      vertexShader: /* glsl */ `
        attribute vec3 drift;
        attribute float born;
        attribute float wet;
        uniform float time;
        varying float vAlpha;
        varying float vWet;
        void main() {
          float age = (time - born) / mix(0.75, 0.5, wet);
          vec3 p = position + drift * age;
          p.y += wet * (1.1 * age - 1.6 * age * age);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vWet = wet;
          vAlpha = (age >= 0.0 && age < 1.0) ? (1.0 - age) * mix(0.3, 0.6, wet) : 0.0;
          gl_PointSize = vAlpha > 0.0 ? mix(260.0 + 420.0 * age, 120.0, wet) / -mv.z : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying float vAlpha;
        varying float vWet;
        void main() {
          float a = texture2D(map, gl_PointCoord).a * vAlpha;
          gl_FragColor = vec4(mix(vec3(0.42, 0.33, 0.27), vec3(0.62, 0.75, 0.82), vWet), a);
        }`,
    });
    this.points = new THREE.Points(this.#geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  puff(x: number, y: number, z: number, strength: number, wet: boolean): void {
    const count = wet ? 4 : 1 + Math.round(strength);
    for (let i = 0; i < count; i++) {
      const at = this.#next;
      this.#next = (this.#next + 1) % POOL;
      const spread = wet ? 0.7 : 0.35;
      this.#geometry.getAttribute("position").setXYZ(at, x, y + 0.06, z);
      this.#geometry.getAttribute("drift").setXYZ(at, (Math.random() - 0.5) * spread, wet ? 0 : 0.12 + strength * 0.18, (Math.random() - 0.5) * spread);
      this.#geometry.getAttribute("born").setX(at, this.#time.value);
      this.#geometry.getAttribute("wet").setX(at, wet ? 1 : 0);
    }
    for (const name of ["position", "drift", "born", "wet"]) this.#geometry.getAttribute(name).needsUpdate = true;
  }

  update(dt: number): void {
    this.#time.value += dt;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.#geometry.dispose();
    (this.points.material as THREE.ShaderMaterial).dispose();
  }
}
