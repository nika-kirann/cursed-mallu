import * as THREE from "three";

const FONT = '600 44px "Anek Malayalam Variable", "Noto Sans Malayalam", sans-serif';

/** A username floating above a character. */
export class NameTag {
  readonly sprite: THREE.Sprite;
  readonly #material: THREE.SpriteMaterial;
  #key = "";

  constructor() {
    this.#material = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false });
    this.sprite = new THREE.Sprite(this.#material);
    this.sprite.position.y = 2.08;
    this.sprite.renderOrder = 10;
  }

  set(name: string, away: boolean): void {
    const key = `${name}|${away}`;
    if (key === this.#key) return;
    this.#key = key;
    const canvas = document.createElement("canvas");
    let c = canvas.getContext("2d")!;
    c.font = FONT;
    const text = away ? `${name} (reconnecting)` : name;
    canvas.width = Math.ceil(c.measureText(text).width) + 36;
    canvas.height = 76;
    c = canvas.getContext("2d")!;
    c.font = FONT;
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.lineJoin = "round";
    c.lineWidth = 9;
    c.strokeStyle = "rgba(6,8,10,.85)";
    c.strokeText(text, canvas.width / 2, 40);
    c.fillStyle = away ? "#a9a49c" : "#f4efe6";
    c.fillText(text, canvas.width / 2, 40);
    this.#material.map?.dispose();
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    this.#material.map = map;
    this.#material.needsUpdate = true;
    const height = 0.27;
    this.sprite.scale.set((canvas.width / canvas.height) * height, height, 1);
  }

  /** Readable up close, gone in the distance. */
  fade(distance: number): void {
    this.#material.opacity = THREE.MathUtils.clamp((34 - distance) / 10, 0, 1);
    this.sprite.visible = this.#material.opacity > 0.01;
  }

  dispose(): void {
    this.sprite.removeFromParent();
    this.#material.map?.dispose();
    this.#material.dispose();
  }
}
