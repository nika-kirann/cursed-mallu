import { ANIM, type AnimState, LOOKS, RUN_SPEED, WALK_SPEED, smoothstep } from "@cursed/shared";
import * as THREE from "three";
import { type Bones, LEG, createBody } from "./body";

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Ground speed in metres per second. */
  speed: number;
  anim: AnimState;
}

const TAU = Math.PI * 2;
const { sin, cos, max, min, acos, atan2, hypot, exp, PI } = Math;
const ease = (rate: number, dt: number): number => 1 - exp(-rate * dt);

/** A value that swings and settles, for hair and cloth. */
class Spring {
  value = 0;
  velocity = 0;
  readonly #stiffness: number;
  readonly #damping: number;
  constructor(stiffness: number, damping: number) {
    this.#stiffness = stiffness;
    this.#damping = damping;
  }
  update(target: number, dt: number): number {
    // Two half-steps keep it stable at low frame rates.
    for (let i = 0; i < 2; i++) {
      const h = min(dt, 0.05) / 2;
      this.velocity += ((target - this.value) * this.#stiffness - this.velocity * this.#damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/**
 * Animates a character from nothing but its movement.
 *
 * Legs are solved backwards: decide where each foot must be, then bend hip and knee to
 * reach it. A planted foot travels back at exactly walking speed, so feet grip the
 * ground instead of skating, at any speed and on any frame rate.
 */
export class Character {
  readonly object = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  /** Called when a foot touches the ground. `strength` is 0 for a stroll, 1 for a sprint. */
  onStep: ((x: number, y: number, z: number, strength: number) => void) | null = null;

  readonly #b: Bones;
  #cycle = Math.random();
  #time = Math.random() * 100;
  #speed = 0;
  #move = 0;
  #run = 0;
  #air = 0;
  #rising = 0;
  #lean = 0;
  #lastYaw = 0;
  #lastY = 0;
  #lastSpeed = 0;
  #fallSpeed = 0;
  #planted = [true, true];
  readonly #crouch = new Spring(190, 17);
  readonly #hair = new Spring(70, 6);
  readonly #hairSide = new Spring(70, 6);
  readonly #cloth = new Spring(60, 8);
  #blinkAt = 2;
  #glance = 0;
  #glanceGoal = 0;
  #glanceAt = 3;

  constructor(look: number, rounded: boolean) {
    const { mesh, bones } = createBody(LOOKS[look] ?? LOOKS[0]!, rounded);
    this.mesh = mesh;
    this.#b = bones;
    this.object.add(mesh);
  }

  update(pose: Pose, dt: number): void {
    const b = this.#b;
    this.#time += dt;
    const t = this.#time;

    this.object.position.set(pose.x, pose.y, pose.z);
    this.object.rotation.y = pose.yaw;

    // -- blend weights -------------------------------------------------------
    this.#speed += (pose.speed - this.#speed) * ease(16, dt);
    const speed = this.#speed;
    const airborne = pose.anim === ANIM.AIR;
    const vertical = dt > 0 ? (pose.y - this.#lastY) / dt : 0;
    this.#lastY = pose.y;
    this.#air += ((airborne ? 1 : 0) - this.#air) * ease(airborne ? 18 : 14, dt);
    this.#rising += ((vertical > 0.6 ? 1 : 0) - this.#rising) * ease(9, dt);
    if (airborne) this.#fallSpeed = max(this.#fallSpeed, -vertical);
    else if (this.#fallSpeed > 0) {
      if (this.#fallSpeed > 2) this.#crouch.velocity += min(this.#fallSpeed, 14) * 0.33;
      this.#fallSpeed = 0;
    }
    this.#move += (min(1, speed / 1.6) - this.#move) * ease(14, dt);
    this.#run += (smoothstep(WALK_SPEED + 0.4, RUN_SPEED - 0.5, speed) - this.#run) * ease(9, dt);
    const move = this.#move * (1 - this.#air);
    const run = this.#run;
    const air = this.#air;

    const turnRate = dt > 0 ? atan2(sin(pose.yaw - this.#lastYaw), cos(pose.yaw - this.#lastYaw)) / dt : 0;
    this.#lastYaw = pose.yaw;
    this.#lean += (max(-0.22, min(0.22, turnRate * speed * -0.011)) - this.#lean) * ease(8, dt);
    const push = dt > 0 ? max(-20, min(20, (speed - this.#lastSpeed) / dt)) : 0;
    this.#lastSpeed = speed;

    // -- gait ----------------------------------------------------------------
    const stride = 1.5 + run * 1.35;
    const contact = 0.6 - run * 0.23;
    if (!airborne) this.#cycle = (this.#cycle + (speed / stride) * dt) % 1;
    const reach = (contact * stride) / 2;
    const lift = 0.1 + run * 0.17;

    const crouch = max(-0.03, min(0.3, this.#crouch.update(0, dt)));
    const breath = sin(t * 1.7);
    const sway = sin(t * 0.8) * 0.012 * (1 - move);
    const bounce = move * ((0.018 + run * 0.05) * cos(this.#cycle * TAU * 2 + 0.6 + run * 0.9));
    const hipDrop = move * (0.045 + run * 0.035) + crouch + air * 0.02 + 0.008 * (breath * 0.5 + 0.5) * (1 - move);
    b.hips.position.y = LEG.hip - hipDrop + bounce;
    b.hips.position.x = sway + move * (1 - run) * 0.022 * sin(this.#cycle * TAU);

    const lean = move * (0.05 + run * 0.17) + air * 0.08 + crouch * 0.9;
    b.hips.rotation.set(lean * 0.4, move * 0.1 * sin(this.#cycle * TAU), this.#lean + move * (1 - run) * 0.035 * sin(this.#cycle * TAU));

    const angles: number[] = [];
    for (const [i, thigh, shin, foot] of [[0, b.thighL, b.shinL, b.footL], [1, b.thighR, b.shinR, b.footR]] as const) {
      const p = (this.#cycle + i * 0.5) % 1;
      const onGround = p < contact;
      let z: number;
      let y: number;
      let pitch: number;
      if (onGround) {
        const k = p / contact;
        z = reach * (1 - 2 * k);
        y = smoothstep(0.7, 1, k) * (0.05 + run * 0.05);
        pitch = smoothstep(0.62, 1, k) * (0.55 + run * 0.4) - (1 - smoothstep(0, 0.16, k)) * 0.22 * (1 - run);
      } else {
        const k = (p - contact) / (1 - contact);
        const travel = k * k * (3 - 2 * k);
        z = reach * (2 * travel - 1) - run * 0.12 * sin(k * PI);
        y = lift * sin(PI * min(1, k * 1.05 + 0.08)) + (1 - k) * (0.05 + run * 0.05);
        pitch = (0.55 + run * 0.4) * (1 - smoothstep(0, 0.6, k)) - smoothstep(0.7, 1, k) * 0.22;
      }
      if (!airborne && onGround !== this.#planted[i] && onGround && speed > 0.8) {
        const side = (i === 0 ? 1 : -1) * LEG.side;
        const wx = pose.x + cos(pose.yaw) * side + sin(pose.yaw) * z;
        const wz = pose.z - sin(pose.yaw) * side + cos(pose.yaw) * z;
        this.onStep?.(wx, pose.y, wz, run);
      }
      this.#planted[i] = onGround;

      // Idle: feet planted a little apart. Air: knees up while rising, legs reaching while falling.
      const front = i === 0 ? 1 : -1;
      const airZ = (0.1 + 0.16 * this.#rising) * front + 0.05;
      const airY = 0.1 + this.#rising * (0.2 + 0.1 * front);
      const still = 1 - this.#move;
      z = (z * this.#move + front * 0.03 * still) * (1 - air) + airZ * air;
      y = y * this.#move * (1 - air) + airY * air;
      pitch = pitch * move + air * (0.35 + this.#rising * 0.35);

      // Two-bone leg: where must hip and knee bend for the ankle to be at z / y?
      const ankleY = LEG.foot + y - b.hips.position.y;
      const c = cos(b.hips.rotation.x);
      const s = sin(b.hips.rotation.x);
      const localY = ankleY * c + z * s;
      const localZ = z * c - ankleY * s;
      const d = min(LEG.thigh + LEG.shin - 0.004, max(0.2, hypot(localY, localZ)));
      const direction = atan2(localZ, -localY);
      const atHip = acos((LEG.thigh ** 2 + d * d - LEG.shin ** 2) / (2 * LEG.thigh * d));
      const atKnee = PI - acos((LEG.thigh ** 2 + LEG.shin ** 2 - d * d) / (2 * LEG.thigh * LEG.shin));
      thigh.rotation.x = -(direction + atHip);
      thigh.rotation.z = (i === 0 ? 1 : -1) * (0.035 + air * 0.05) - b.hips.rotation.z * 0.7;
      shin.rotation.x = atKnee;
      foot.rotation.x = pitch - (thigh.rotation.x + shin.rotation.x + b.hips.rotation.x);
      angles.push(thigh.rotation.x);
    }

    // -- upper body ----------------------------------------------------------
    const swing = sin((this.#cycle + 0.02) * TAU);
    b.chest.rotation.set(lean * 0.6 + 0.012 * breath, -move * (0.13 + run * 0.1) * swing, -b.hips.rotation.z * 0.55);
    const swell = 1 + 0.012 * breath * (1 - run);
    b.chest.scale.set(swell, 1, 1 + 0.02 * breath * (1 - run));

    if (t > this.#glanceAt) {
      this.#glanceGoal = Math.random() < 0.45 ? 0 : (Math.random() * 2 - 1) * 0.75;
      this.#glanceAt = t + 1.4 + Math.random() * 3.6;
    }
    this.#glance += (this.#glanceGoal * (1 - move) - this.#glance) * ease(5, dt);
    b.head.rotation.set(-lean * 0.75 + 0.02 * sin(t * 1.1) - air * 0.1, this.#glance - b.chest.rotation.y * 0.8, -this.#lean * 0.5 + 0.015 * sin(t * 0.7));

    const armSwing = move * (0.5 + run * 0.45);
    const elbow = 0.18 + move * 0.2 + run * 1.05;
    for (const [side, arm, fore] of [[1, b.armL, b.foreL], [-1, b.armR, b.foreR]] as const) {
      const forward = swing * side;
      const airPitch = this.#rising * -0.9 + (1 - this.#rising) * -0.5;
      arm.rotation.x = (forward * armSwing + run * move * 0.12 + 0.02 * breath) * (1 - air) + airPitch * air;
      arm.rotation.z = side * (0.07 + 0.012 * breath + run * 0.06 + air * (0.75 + 0.25 * sin(t * 11 + side)));
      fore.rotation.x = -(elbow + move * 0.22 * max(0, -forward)) * (1 - air) - 0.55 * air;
      fore.rotation.z = -side * run * move * 0.22;
    }

    // -- hair, hood, cloth ---------------------------------------------------
    const wind = 0.05 * sin(t * 1.3 + pose.x) + 0.03 * sin(t * 3.1 + pose.z);
    const drag = -speed * 0.035 - push * 0.012 - vertical * 0.05;
    b.hair.rotation.x = max(-0.9, min(0.35, this.#hair.update(drag + bounce * 1.8 + wind, dt)));
    b.hair.rotation.z = max(-0.4, min(0.4, this.#hairSide.update(-turnRate * 0.045 + wind * 0.8, dt)));
    b.hood.rotation.x = b.hair.rotation.x * 0.45;
    const cloth = this.#cloth.update(-speed * 0.018 - vertical * 0.03 + wind * 0.7, dt);
    const forwardLeg = min(angles[0]!, angles[1]!);
    const backLeg = max(angles[0]!, angles[1]!);
    b.skirtF.rotation.x = min(0.05, forwardLeg * 0.72) + cloth * 0.15;
    b.skirtB.rotation.x = max(-0.02, backLeg * 0.6) - cloth + max(0, -vertical) * 0.012;

    // -- face ----------------------------------------------------------------
    if (t > this.#blinkAt + 0.13) this.#blinkAt = t + (Math.random() < 0.15 ? 0.12 : 1.8 + Math.random() * 3.5);
    const lid = t > this.#blinkAt ? 0.08 : 1;
    const strain = max(run * move, air);
    b.eyes.scale.y += (lid * (1 + air * 0.25) - b.eyes.scale.y) * min(1, dt * 40);
    b.brows.position.y = 0.27 + air * 0.028 - run * move * 0.012;
    b.mouth.scale.set(1 - strain * 0.35, 1 + strain * (1.6 + air * 1.8), 1);
    b.eyes.position.x = max(-0.012, min(0.012, this.#glance * 0.02));
  }

  /** Removes the character. Shared geometry stays cached for the next one. */
  dispose(): void {
    this.object.removeFromParent();
    this.mesh.skeleton.dispose();
  }
}
