import { LOOKS, NAME_MAX, RUN_SPEED, WALK_SPEED, cleanName } from "@cursed/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Character, type Gesture } from "../characters/Character";

const SHOW: Gesture[] = ["behind", "cold", "peer", "scratch"];

/** A turning, moving preview of the chosen character, drawn by the same code as in the game. */
function Preview({ look }: { look: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const chosen = useRef(look);
  chosen.current = look;

  useEffect(() => {
    const el = canvas.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, alpha: true, antialias: true });
    } catch {
      return; // The game itself explains missing 3D support.
    }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(el.clientWidth, el.clientHeight, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, el.clientWidth / el.clientHeight, 0.1, 20);
    camera.position.set(0, 1.25, 4.3);
    camera.lookAt(0, 0.92, 0);
    scene.add(new THREE.HemisphereLight(0x9fb8d0, 0x4a3526, 1.6));
    const lamp = new THREE.DirectionalLight(0xffb066, 2.4);
    lamp.position.set(2.5, 2, 2.5);
    const moon = new THREE.DirectionalLight(0x86b4ff, 2);
    moon.position.set(-3, 3, -2);
    scene.add(lamp, moon);

    let character: Character | null = null;
    let shown = -1;
    let last = performance.now();
    const born = last;
    let round = 0;
    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (shown !== chosen.current) {
        character?.dispose();
        character = new Character(chosen.current, true);
        scene.add(character.object);
        shown = chosen.current;
      }
      const t = (now - born) / 1000;
      // Stand and do something, then walk, then run.
      const part = t % 11;
      const speed = part < 5 ? 0 : part < 8.5 ? WALK_SPEED : RUN_SPEED;
      if (part > 0.9 && part < 5 && round <= t / 11) character!.play(SHOW[round++ % SHOW.length]!);
      character!.update({ x: 0, y: 0, z: 0, yaw: 0.35 + Math.sin(t * 0.5) * 0.7, speed, anim: speed === 0 ? 0 : speed > WALK_SPEED ? 2 : 1 }, dt);
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null);
      character?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, []);
  return <canvas ref={canvas} className="h-52 w-full sm:h-72 short:h-60" aria-hidden="true" />;
}

interface Props {
  name: string;
  look: number;
  problem?: string;
  action: string;
  onSubmit: (name: string, look: number) => void;
  onCancel?: () => void;
}

export function CharacterForm({ name: initialName, look: initialLook, problem, action, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initialName);
  const [look, setLook] = useState(initialLook);
  const [error, setError] = useState(problem ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = cleanName(name);
    if (result.ok) onSubmit(result.name, look);
    else setError(result.reason);
  };

  return (
    <form onSubmit={submit} className="grid gap-x-8 gap-y-4 sm:grid-cols-[13rem_1fr] sm:items-center">
      <Preview look={look} />
      <div>
        <label className="block">
          <span className="font-semibold">Your name in the village</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            maxLength={NAME_MAX * 3}
            autoComplete="nickname"
            spellCheck={false}
            aria-invalid={error !== ""}
            aria-describedby="name-help"
            className="mt-1.5 w-full select-text border border-line bg-night px-4 pb-2 pt-3 text-xl font-semibold short:mt-0.5 short:pb-0.5 short:pt-1.5 aria-invalid:border-ember"
          />
        </label>
        <p id="name-help" className={`mt-1.5 text-sm short:mt-1 short:text-xs ${error ? "text-[#ff8a86]" : "text-dust"}`} role={error ? "alert" : undefined}>
          {error || "Everyone can see it, so don't use your full real name. Malayalam works too."}
        </p>
        <fieldset className="mt-4 short:mt-2">
          <legend className="font-semibold">Character</legend>
          <div className="mt-2 grid grid-cols-3 gap-2 short:mt-1 short:gap-1.5">
            {LOOKS.map((l, i) => (
              <label key={l.id} className="cursor-pointer border border-line px-1 pb-1.5 pt-2.5 short:pb-1 short:pt-1.5 text-center text-sm font-medium has-checked:border-lamp has-checked:bg-lamp/15 has-focus-visible:outline-2 has-focus-visible:outline-lamp">
                <input type="radio" name="look" className="sr-only" checked={i === look} onChange={() => setLook(i)} />
                {l.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-6 flex flex-wrap gap-3 short:mt-3">
          <button type="submit" className="btn btn-main grow short:min-h-11">
            {action}
          </button>
          {onCancel && (
            <button type="button" className="btn btn-line short:min-h-11" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
