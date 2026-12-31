import type { StepInput } from "@cursed/shared";

const KEYS: Record<string, "forward" | "back" | "left" | "right" | "run" | "jump"> = {
  KeyW: "forward", ArrowUp: "forward",
  KeyS: "back", ArrowDown: "back",
  KeyA: "left", ArrowLeft: "left",
  KeyD: "right", ArrowRight: "right",
  ShiftLeft: "run", ShiftRight: "run",
  Space: "jump",
};

/**
 * Turns keyboard, mouse and touch into one thing: which way to go and where to look.
 * Physical key positions are used, so WASD works on every keyboard layout.
 */
export class Controls {
  /** Camera direction. 0 looks along +z. */
  yaw = 0;
  pitch = 0.18;
  zoom = 1;
  sensitivity = 1;
  /** False while a menu is open: the character stops, the world keeps going. */
  enabled = true;

  /** Written by the on-screen joystick: x is right, y is forward, each -1..1. */
  readonly stick = { x: 0, y: 0 };
  touchRun = false;
  touchJump = false;

  onLockChange: ((locked: boolean) => void) | null = null;

  readonly #canvas: HTMLCanvasElement;
  readonly #held = new Set<string>();
  readonly #drags = new Map<number, { x: number; y: number }>();
  readonly #cleanup: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    const listen = <T extends Event>(target: EventTarget, type: string, handler: (e: T) => void, options?: AddEventListenerOptions): void => {
      target.addEventListener(type, handler as EventListener, options);
      this.#cleanup.push(() => target.removeEventListener(type, handler as EventListener, options));
    };

    listen<KeyboardEvent>(window, "keydown", (e) => {
      const action = KEYS[e.code];
      if (!action || !this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.#held.add(e.code);
    });
    listen<KeyboardEvent>(window, "keyup", (e) => this.#held.delete(e.code));
    listen(window, "blur", () => this.release());
    listen(document, "visibilitychange", () => this.release());

    listen(document, "pointerlockchange", () => this.onLockChange?.(this.locked));
    listen<MouseEvent>(document, "mousemove", (e) => {
      if (this.locked) this.#look(e.movementX, e.movementY, 0.0023);
    });
    listen<PointerEvent>(canvas, "pointerdown", (e) => {
      if (!this.enabled) return;
      if (e.pointerType === "mouse" && !this.locked) this.lock();
      this.#drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    });
    listen<PointerEvent>(canvas, "pointermove", (e) => {
      const from = this.#drags.get(e.pointerId);
      if (!from || this.locked) return;
      this.#look(e.clientX - from.x, e.clientY - from.y, 0.0055);
      from.x = e.clientX;
      from.y = e.clientY;
    });
    const end = (e: PointerEvent): void => void this.#drags.delete(e.pointerId);
    listen<PointerEvent>(canvas, "pointerup", end);
    listen<PointerEvent>(canvas, "pointercancel", end);
    listen<WheelEvent>(canvas, "wheel", (e) => {
      e.preventDefault();
      this.zoom = Math.min(1.6, Math.max(0.45, this.zoom * Math.exp(Math.sign(e.deltaY) * 0.09)));
    }, { passive: false });
    listen(canvas, "contextmenu", (e) => e.preventDefault());
  }

  get locked(): boolean {
    return document.pointerLockElement === this.#canvas;
  }

  /** Captures the mouse. Where that's not possible, dragging still turns the camera. */
  lock(): void {
    try {
      const result = this.#canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      result?.catch(() => undefined);
    } catch {
      // Not supported here.
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  /** Let go of everything, so no key stays stuck after switching windows. */
  release(): void {
    this.#held.clear();
    this.#drags.clear();
    this.stick.x = this.stick.y = 0;
    this.touchJump = false;
  }

  #look(dx: number, dy: number, scale: number): void {
    if (!this.enabled) return;
    const k = scale * this.sensitivity;
    this.yaw -= dx * k;
    this.pitch = Math.min(1.15, Math.max(-0.65, this.pitch + dy * k));
  }

  read(): StepInput {
    if (!this.enabled) return { angle: 0, amount: 0, run: false, jump: false };
    const on = (action: string): boolean => {
      for (const code of this.#held) if (KEYS[code] === action) return true;
      return false;
    };
    let right = (on("right") ? 1 : 0) - (on("left") ? 1 : 0) + this.stick.x;
    let forward = (on("forward") ? 1 : 0) - (on("back") ? 1 : 0) + this.stick.y;
    const length = Math.hypot(right, forward);
    if (length > 1) {
      right /= length;
      forward /= length;
    }
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return {
      angle: Math.atan2(s * forward - c * right, c * forward + s * right),
      amount: Math.min(1, length),
      run: on("run") || this.touchRun,
      jump: on("jump") || this.touchJump,
    };
  }

  dispose(): void {
    this.unlock();
    for (const undo of this.#cleanup) undo();
  }
}
