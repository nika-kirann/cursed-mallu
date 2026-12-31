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

/** Small things people do while standing in the dark. */
export type Gesture = "cold" | "scratch" | "behind" | "peer";
const GESTURES: Record<Gesture, number> = { cold: 3.4, scratch: 2.4, behind: 2.6, peer: 3.2 };

/** Height of whatever is underfoot at x/z, for someone standing at `y`. */
export type Footing = (x: number, z: number, y: number) => number;

const TAU = Math.PI * 2;
const { sin, cos, max, min, abs, acos, asin, atan2, hypot, exp, PI } = Math;
const ease = (rate: number, dt: number): number => 1 - exp(-rate * dt);
const clamp = (v: number, lo: number, hi: number): number => max(lo, min(hi, v));

/** Distances from the ankle to where the shoe touches the ground when it tips over toe or heel. */
const TOE = 0.17;
const HEEL = 0.11;
const UPPER_ARM = 0.24;
const LOWER_ARM = 0.265;

const DOWN = new THREE.Vector3(0, -1, 0);
const toHand = new THREE.Vector3();
const bendTo = new THREE.Vector3();
const upperDir = new THREE.Vector3();
const lowerDir = new THREE.Vector3();
const turn = new THREE.Quaternion();
const inverse = new THREE.Quaternion();

/** Bends shoulder and elbow so the hand gets to x/y/z, measured from the chest joint. */
function reachFor(arm: THREE.Bone, fore: THREE.Bone, x: number, y: number, z: number, elbowX: number, elbowY: number, elbowZ: number, weight: number): void {
  toHand.set(x, y, z).sub(arm.position);
  const d = clamp(toHand.length(), 0.08, UPPER_ARM + LOWER_ARM - 0.004);
  toHand.normalize();
  bendTo.set(elbowX, elbowY, elbowZ).addScaledVector(toHand, -toHand.dot(bendTo)).normalize();
  const c = clamp((UPPER_ARM ** 2 + d * d - LOWER_ARM ** 2) / (2 * UPPER_ARM * d), -1, 1);
  upperDir.copy(toHand).multiplyScalar(c).addScaledVector(bendTo, Math.sqrt(1 - c * c));
  lowerDir.copy(toHand).multiplyScalar(d).addScaledVector(upperDir, -UPPER_ARM).normalize();
  turn.setFromUnitVectors(DOWN, upperDir);
  lowerDir.applyQuaternion(inverse.copy(turn).invert());
  arm.quaternion.slerp(turn, weight);
  fore.quaternion.slerp(turn.setFromUnitVectors(DOWN, lowerDir), weight);
}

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
 * reach it. A planted foot travels back at exactly walking speed and rolls from heel to
 * toe, so feet grip the ground instead of skating, at any speed and on any frame rate.
 */
export class Character {
  readonly object = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  /** Called when a foot touches the ground. `strength` is 0 for a stroll, 1 for a sprint. */
  onStep: ((x: number, y: number, z: number, strength: number) => void) | null = null;
  /** Lets feet stand on slopes and stairs. Left out on low graphics. */
  footing: Footing | null = null;

  readonly #b: Bones;
  /** How closely the front of a skirt follows the leading leg. */
  readonly #skirt: number;
  #cycle = Math.random();
  #time = Math.random() * 100;
  #speed = 0;
  #move = 0;
  #run = 0;
  #air = 0;
  #rising = 0;
  #lean = 0;
  #lastYaw = 0;
  #lastY = Number.NaN;
  #lastShownY = 0;
  #lastSpeed = 0;
  #fallSpeed = 0;
  #wasAirborne = false;
  /** Smooths the body over stairs; the feet still follow each step. */
  #climb = 0;
  #planted = [true, true];
  readonly #ground = [0, 0];
  readonly #crouch = new Spring(190, 17);
  readonly #surge = new Spring(95, 13);
  readonly #hair = new Spring(70, 6);
  readonly #hairSide = new Spring(70, 6);
  readonly #cloth = new Spring(60, 8);
  #blinkAt = 2;
  #glance = 0;
  #glanceGoal = 0;
  #glanceAt = 3;
  #weight = 0;
  #weightGoal = Math.random() < 0.5 ? 1 : -1;
  #weightAt = 0;
  #gesture: Gesture = "cold";
  #gestureSide = 1;
  #gestureStart = 0;
  #gestureEnd = -1;
  #gestureAt: number;
  #act = 0;

  constructor(look: number, rounded: boolean) {
    const chosen = LOOKS[look] ?? LOOKS[0]!;
    const { mesh, bones } = createBody(chosen, rounded);
    this.#skirt = chosen.build === "woman" ? 0.9 : 0.72;
    this.mesh = mesh;
    this.#b = bones;
    this.object.add(mesh);
    this.#gestureAt = this.#time + 8 + Math.random() * 8;
  }

  /** Starts a gesture. Walking away ends it. */
  play(gesture: Gesture): void {
    this.#gesture = gesture;
    this.#gestureSide = Math.random() < 0.5 ? 1 : -1;
    this.#gestureStart = this.#time;
    this.#gestureEnd = this.#time + GESTURES[gesture];
  }

  update(pose: Pose, dt: number): void {
    const b = this.#b;
    this.#time += dt;
    const t = this.#time;
    const airborne = pose.anim === ANIM.AIR;

    // -- place in the world ----------------------------------------------------
    if (Number.isNaN(this.#lastY)) {
      this.#lastY = this.#lastShownY = pose.y;
      this.#lastYaw = pose.yaw;
    }
    const rise = pose.y - this.#lastY;
    this.#lastY = pose.y;
    if (!airborne && !this.#wasAirborne && abs(rise) < 0.6) this.#climb = clamp(this.#climb - rise, -0.35, 0.35);
    this.#climb *= exp(-17 * dt);
    this.#wasAirborne = airborne;
    const shownY = pose.y + this.#climb;
    this.object.position.set(pose.x, shownY, pose.z);
    this.object.rotation.y = pose.yaw;

    // -- blend weights -------------------------------------------------------
    this.#speed += (pose.speed - this.#speed) * ease(24, dt);
    const speed = this.#speed;
    const vertical = dt > 0 ? (shownY - this.#lastShownY) / dt : 0;
    this.#lastShownY = shownY;
    this.#air += ((airborne ? 1 : 0) - this.#air) * ease(airborne ? 18 : 14, dt);
    this.#rising += ((airborne && vertical > 0.6 ? 1 : 0) - this.#rising) * ease(9, dt);
    if (airborne) this.#fallSpeed = max(this.#fallSpeed, -vertical);
    else if (this.#fallSpeed > 0) {
      if (this.#fallSpeed > 2) this.#crouch.velocity += min(this.#fallSpeed, 14) * 0.36;
      this.#fallSpeed = 0;
    }
    this.#move += (min(1, speed / 1.6) - this.#move) * ease(14, dt);
    this.#run += (smoothstep(WALK_SPEED + 0.4, RUN_SPEED - 0.5, speed) - this.#run) * ease(9, dt);
    const air = this.#air;
    const move = this.#move * (1 - air);
    const still = 1 - this.#move;
    const run = this.#run;

    const turnRate = dt > 0 ? atan2(sin(pose.yaw - this.#lastYaw), cos(pose.yaw - this.#lastYaw)) / dt : 0;
    this.#lastYaw = pose.yaw;
    this.#lean += (clamp(turnRate * speed * -0.011, -0.22, 0.22) - this.#lean) * ease(8, dt);
    const push = dt > 0 ? clamp((speed - this.#lastSpeed) / dt, -24, 24) : 0;
    this.#lastSpeed = speed;
    // Throw the weight forward to get going, and sit back to brake.
    const surge = this.#surge.update(push * (push > 0 ? 0.009 : 0.014), dt) * (1 - air);

    // -- gait ----------------------------------------------------------------
    // Steps stay within what the legs can reach. Short legs therefore take quicker steps.
    const stride = 0.95 + 0.55 * smoothstep(0.6, WALK_SPEED, speed) + run * 1.3;
    const contact = 0.5 - run * 0.2;
    if (!airborne) this.#cycle = (this.#cycle + (speed / stride) * dt) % 1;
    const cycle = this.#cycle;
    const reach = (contact * stride) / 2;
    const bias = run * 0.11;
    const lift = 0.1 + run * 0.2;
    const pushOff = 0.75 + run * 0.3;
    const strike = -0.26 * (1 - run);

    // -- idle: weight on one leg, then the other -------------------------------
    if (t > this.#weightAt) {
      this.#weightGoal = Math.random() < 0.2 ? 0 : -Math.sign(this.#weightGoal || this.#weight || 1);
      this.#weightAt = t + 2.8 + Math.random() * 4.5;
    }
    this.#weight += (this.#weightGoal * still * (1 - air) - this.#weight) * ease(2.6, dt);
    const weight = this.#weight;

    const crouch = clamp(this.#crouch.update(0, dt), -0.03, 0.3);
    const breath = sin(t * 1.7);
    const bounce = -move * (0.018 + run * 0.03) * cos((cycle - run * 0.15) * TAU * 2);
    const lean = move * (0.05 + run * 0.17) + air * 0.08 + crouch * 0.9 + surge;
    const twist = move * (0.1 + run * 0.06) * sin(cycle * TAU);
    const roll = this.#lean + weight * 0.05 + move * (1 - run) * 0.03 * sin(cycle * TAU);
    const sideways = weight * 0.045 + 0.006 * sin(t * 0.8) * still + move * (1 - run) * 0.02 * sin(cycle * TAU);
    b.hips.rotation.set(lean * 0.4, twist, roll);

    // Where the ground is under each foot, and how far the hips must sink for the lower one.
    let sink = 0;
    const feet: { z: number; y: number; pitch: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const p = (cycle + i * 0.5) % 1;
      const onGround = p < contact;
      let at: number;
      let up = 0;
      let pitch: number;
      if (onGround) {
        const k = p / contact;
        at = reach * (1 - 2 * k) - bias;
        pitch = smoothstep(0.55, 1, k) * pushOff + (1 - smoothstep(0, 0.22, k)) * strike;
      } else {
        const k = (p - contact) / (1 - contact);
        // Leaves and meets the ground already moving backwards, so there's no snap.
        const slope = -0.35 * ((2 * reach) / contact) * (1 - contact);
        const k2 = k * k;
        const k3 = k2 * k;
        at = (2 * k3 - 3 * k2 + 1) * -reach + (k3 - 2 * k2 + k) * slope + (3 * k2 - 2 * k3) * reach + (k3 - k2) * slope - bias;
        up = lift * sin(PI * k ** (1 - run * 0.25));
        pitch = (pushOff + run * 0.35 * sin(PI * min(1, k * 2.2))) * (1 - smoothstep(0.05, 0.72, k)) + smoothstep(0.55, 1, k) * strike;
      }
      const side = (i === 0 ? 1 : -1) * LEG.side;
      if (!airborne && onGround && !this.#planted[i] && speed > 0.8) {
        this.onStep?.(pose.x + cos(pose.yaw) * side + sin(pose.yaw) * at, pose.y, pose.z - sin(pose.yaw) * side + cos(pose.yaw) * at, run);
      }
      this.#planted[i] = onGround;

      const front = i === 0 ? 1 : -1;
      const rest = front * 0.03;
      // Coming to a halt, a foot that's far out takes one small step instead of sliding home.
      up = up * this.#move + 4 * this.#move * still * min(0.1, abs(at - rest) * 0.35);
      at = at * this.#move + rest * still;

      let step = 0;
      if (this.footing && air < 0.5) {
        const wx = pose.x + cos(pose.yaw) * side + sin(pose.yaw) * at;
        const wz = pose.z - sin(pose.yaw) * side + cos(pose.yaw) * at;
        const h = this.footing(wx, wz, pose.y) - pose.y;
        // Over the edge of a wall there is nothing to stand on: keep the foot level.
        step = h < -0.32 || h > 0.42 ? 0 : h;
      }
      this.#ground[i]! += (step - this.#ground[i]!) * ease(16, dt);
      const ground = this.#ground[i]! - this.#climb;
      sink = min(sink, ground);

      // Tipping over the toe or the heel moves the ankle along an arc.
      const angle = pitch * this.#move;
      const edge = angle > 0 ? TOE : HEEL;
      const onEdge = LEG.foot * cos(angle) + edge * sin(abs(angle)) + up + ground;
      const along = at + LEG.foot * sin(angle) + (angle > 0 ? 1 : -1) * edge * (1 - cos(angle));
      // Air: knees up while rising, legs reaching down while falling.
      const airZ = (0.1 + 0.16 * this.#rising) * front + 0.05;
      const airY = LEG.foot + 0.1 + this.#rising * (0.2 + 0.1 * front);
      feet.push({ z: along * (1 - air) + airZ * air, y: onEdge * (1 - air) + airY * air, pitch: angle * (1 - air) + air * (0.35 + this.#rising * 0.35) });
    }

    const hipDrop = move * (0.08 + run * 0.03) + crouch + air * 0.02 + (0.01 + 0.006 * breath) * (1 - move) + abs(weight) * 0.008;
    b.hips.position.y = LEG.hip - hipDrop + bounce + sink * (1 - air);
    b.hips.position.x = sideways;

    let forwardLeg = 0;
    let backLeg = -9;
    for (const [i, thigh, shin, foot] of [[0, b.thighL, b.shinL, b.footL], [1, b.thighR, b.shinR, b.footR]] as const) {
      const { z, y, pitch } = feet[i]!;
      const side = (i === 0 ? 1 : -1) * LEG.side;
      // Two-bone leg: where must hip and knee bend for the ankle to be at z / y?
      const dy = y - (b.hips.position.y + side * sin(roll));
      const dz = z + side * sin(twist);
      const c = cos(b.hips.rotation.x);
      const s = sin(b.hips.rotation.x);
      const localY = dy * c + dz * s;
      const localZ = dz * c - dy * s;
      const d = clamp(hypot(localY, localZ), 0.2, LEG.thigh + LEG.shin - 0.004);
      const direction = atan2(localZ, -localY);
      const atHip = acos((LEG.thigh ** 2 + d * d - LEG.shin ** 2) / (2 * LEG.thigh * d));
      const atKnee = PI - acos((LEG.thigh ** 2 + LEG.shin ** 2 - d * d) / (2 * LEG.thigh * LEG.shin));
      const outward = (i === 0 ? 1 : -1) * (0.03 + air * 0.05) - asin(clamp(sideways / d, -0.3, 0.3));
      // Turned back against the hips first, so the twist of the body never drags a foot sideways.
      thigh.rotation.set(-(direction + atHip), -twist, outward - roll, "YXZ");
      shin.rotation.x = atKnee;
      foot.rotation.set(pitch - (thigh.rotation.x + atKnee + b.hips.rotation.x), 0, -outward);
      forwardLeg = min(forwardLeg, thigh.rotation.x);
      backLeg = max(backLeg, thigh.rotation.x);
    }

    // -- gestures --------------------------------------------------------------
    if (move > 0.05 || air > 0.05) {
      this.#gestureEnd = min(this.#gestureEnd, t);
      this.#gestureAt = max(this.#gestureAt, t + 4 + Math.random() * 7);
    } else if (t > this.#gestureAt) {
      const all = Object.keys(GESTURES) as Gesture[];
      this.play(all[Math.floor(Math.random() * all.length)]!);
      this.#gestureAt = t + 9 + Math.random() * 12;
    }
    const acting = t < this.#gestureEnd;
    this.#act += ((acting ? 1 : 0) - this.#act) * ease(acting ? 7 : 9, dt);
    const act = smoothstep(0, 1, this.#act);
    const gt = t - this.#gestureStart;
    const gesture = act > 0.01 ? this.#gesture : null;

    // -- upper body ----------------------------------------------------------
    const swing = sin((cycle + 0.02) * TAU);
    const follow = sin((cycle - 0.06) * TAU);
    b.chest.rotation.set(lean * 0.6 + 0.012 * breath, -twist - move * (0.08 + run * 0.09) * swing, -roll * 0.75);
    const swell = 1 + 0.012 * breath * (1 - run);
    b.chest.scale.set(swell, 1, 1 + 0.02 * breath * (1 - run));

    if (t > this.#glanceAt) {
      this.#glanceGoal = Math.random() < 0.45 ? 0 : (Math.random() * 2 - 1) * 0.75;
      this.#glanceAt = t + 1.4 + Math.random() * 3.6;
    }
    this.#glance += (this.#glanceGoal * (1 - move) * (1 - act) - this.#glance) * ease(5, dt);
    b.head.rotation.set(
      -lean * 0.75 + 0.02 * sin(t * 1.1) - air * 0.1 + move * 0.03 * cos(cycle * TAU * 2),
      this.#glance - (b.chest.rotation.y + twist) * 0.9,
      -this.#lean * 0.5 + 0.015 * sin(t * 0.7) + weight * 0.025,
    );

    const armSwing = move * (0.52 + run * 0.43);
    for (const [side, arm, fore] of [[1, b.armL, b.foreL], [-1, b.armR, b.foreR]] as const) {
      const forward = swing * side;
      const airPitch = this.#rising * -0.9 + (1 - this.#rising) * -0.5;
      arm.rotation.set(
        (forward * armSwing + run * move * 0.12 + 0.02 * breath - surge * 0.5 - crouch * 1.5) * (1 - air) + airPitch * air,
        0,
        side * (0.07 + 0.012 * breath + run * 0.06 + crouch * 2.6 + max(0, -surge) * 0.9 + air * (0.75 + 0.25 * sin(t * 11 + side))),
      );
      // The lower arm trails the upper one a little, like a whip.
      const elbow = 0.18 + move * (0.24 - 0.2 * follow * side) + run * move * 0.95 + crouch * 1.6;
      fore.rotation.set(-elbow * (1 - air) - 0.55 * air, 0, -side * run * move * 0.22);
    }

    if (gesture) {
      const g = this.#gestureSide;
      const near = g > 0 ? b.armL : b.armR;
      const nearFore = g > 0 ? b.foreL : b.foreR;
      if (gesture === "cold") {
        const rub = 0.035 * sin(gt * 13);
        reachFor(b.armL, b.foreL, -0.12, 0.25 + rub, 0.2, 0.7, -0.6, 0.5, act);
        reachFor(b.armR, b.foreR, 0.12, 0.16 - rub, 0.25, -0.7, -0.6, 0.5, act);
        b.chest.rotation.x += act * 0.13;
        b.chest.rotation.z += act * 0.012 * sin(gt * 38);
        b.head.rotation.x += act * 0.14;
        b.head.rotation.y += act * 0.25 * sin(gt * 1.6);
      } else if (gesture === "scratch") {
        const rub = sin(gt * 17);
        reachFor(near, nearFore, g * (0.265 + 0.012 * rub), 0.75 + 0.025 * rub, -0.05, g, 0.1, 0.35, act);
        b.head.rotation.z += act * g * 0.16;
        b.head.rotation.x += act * 0.08;
      } else if (gesture === "behind") {
        // A quick look over the shoulder, a pause, and a second look to be sure.
        const look = smoothstep(0, 0.35, gt) - 0.45 * smoothstep(1, 1.25, gt) + 0.45 * smoothstep(1.45, 1.7, gt);
        b.chest.rotation.y += act * g * 0.5 * look;
        b.head.rotation.y += act * g * 0.85 * look;
        reachFor(near, nearFore, g * 0.1, 0.24, 0.23, g, -0.7, 0.2, act * 0.9);
      } else {
        // Shading the eyes to see what moved between the trees.
        const scan = 0.45 * sin(gt * 1.9);
        b.head.rotation.y += act * scan;
        b.chest.rotation.y += act * scan * 0.35;
        b.chest.rotation.x += act * 0.1;
        reachFor(near, nearFore, g * 0.1 + 0.22 * sin(b.head.rotation.y), 0.81, 0.29, g, 0.15, 0.1, act);
      }
    }

    // -- hair, hood, cloth ---------------------------------------------------
    const wind = 0.05 * sin(t * 1.3 + pose.x) + 0.03 * sin(t * 3.1 + pose.z);
    const drag = -speed * 0.035 - push * 0.012 - vertical * 0.05;
    b.hair.rotation.x = clamp(this.#hair.update(drag + bounce * 1.8 + wind, dt), -0.9, 0.35);
    b.hair.rotation.z = clamp(this.#hairSide.update(-turnRate * 0.045 + wind * 0.8 + move * 0.05 * sin(cycle * TAU), dt), -0.4, 0.4);
    b.hood.rotation.x = b.hair.rotation.x * 0.45;
    const cloth = this.#cloth.update(-speed * 0.018 - vertical * 0.03 + wind * 0.7, dt);
    b.skirtF.rotation.set(min(0.05, forwardLeg * this.#skirt) + cloth * 0.15, 0, -roll * 0.6);
    b.skirtB.rotation.set(max(-0.02, backLeg * 0.6) - cloth + max(0, -vertical) * 0.012, 0, -roll * 0.6);

    // -- face ----------------------------------------------------------------
    if (t > this.#blinkAt + 0.13) this.#blinkAt = t + (Math.random() < 0.15 ? 0.12 : 1.8 + Math.random() * 3.5);
    const fear = gesture === "behind" ? act : 0;
    const squint = gesture === "peer" ? act * 0.4 : 0;
    const lid = t > this.#blinkAt ? 0.08 : 1 - squint;
    const strain = max(run * move, air, fear * 0.5);
    b.eyes.scale.y += (lid * (1 + (air + fear) * 0.25) - b.eyes.scale.y) * min(1, dt * 40);
    b.brows.position.y = 0.27 + (air + fear) * 0.028 - (run * move + squint) * 0.012;
    b.mouth.scale.set(1 - strain * 0.35, 1 + strain * (1.6 + air * 1.8), 1);
    b.eyes.position.x = clamp(this.#glance * 0.02, -0.012, 0.012);
  }

  /** Removes the character. Shared geometry stays cached for the next one. */
  dispose(): void {
    this.object.removeFromParent();
    this.mesh.skeleton.dispose();
  }
}
