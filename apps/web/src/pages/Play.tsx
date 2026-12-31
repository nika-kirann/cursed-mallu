import { LANDMARKS } from "@cursed/shared";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { SERVER_URL } from "../config";
import { Game, type GameStats } from "../game/Game";
import { Controls } from "../game/controls/Controls";
import { type Phase, WorldConnection } from "../game/net/WorldConnection";
import type { QualitySetting } from "../game/quality";
import { type Settings, loadSettings, loadToken, saveSettings, saveToken, suggestName } from "../game/settings";
import { goSideways, goUpright, useUpright } from "../game/sideways";
import { CharacterForm } from "../game/ui/CharacterForm";
import { TouchControls } from "../game/ui/TouchControls";
import { TurnPhone } from "../game/ui/TurnPhone";
import { useTitle } from "../hooks";

type Failure = "no-3d" | "context-lost";
type Panel = "none" | "menu" | "character";

/**
 * Loads the village and connects at the same time, then steps out of the way.
 * First-time visitors choose a name while it loads; everyone else walks straight in.
 */
export function PlayPage() {
  useTitle("Play");
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const link = useRef<WorldConnection | null>(null);
  const [controls, setControls] = useState<Controls | null>(null);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [phase, setPhase] = useState<Phase>({ kind: "entering" });
  const [loading, setLoading] = useState({ done: 0, label: "Lighting the way" });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  const [place, setPlace] = useState<string | null>(null);
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [params] = useSearchParams();
  const [debug, setDebug] = useState(params.get("debug") === "1");
  const navigate = useNavigate();
  const [suggested] = useState(suggestName);

  const ready = loading.done >= 1;
  const playing = ready && (phase.kind === "playing" || phase.kind === "reconnecting");
  const chosen = settings.name !== "";
  const upright = useUpright() && touch;

  useEffect(() => saveSettings(settings), [settings]);

  // Build the 3D world once.
  useEffect(() => {
    const first = loadSettings();
    const connection = new WorldConnection({ serverUrl: SERVER_URL, name: first.name, look: first.look, loadToken, saveToken, onPhase: setPhase });
    const input = new Controls(canvas.current!);
    input.sensitivity = first.sensitivity;
    let world: Game;
    try {
      world = new Game(canvas.current!, connection, input, first.quality);
    } catch {
      input.dispose();
      setFailure("no-3d");
      return;
    }
    world.onPlace = setPlace;
    world.onContextLost = () => setFailure("context-lost");
    link.current = connection;
    game.current = world;
    setControls(input);
    let live = true;
    void world.load((done, label) => live && setLoading({ done: Math.min(0.95, done * 0.95), label })).then(() => {
      if (!live) return;
      world.start();
      setLoading({ done: 1, label: "" });
    });
    return () => {
      live = false;
      void connection.leave();
      world.dispose();
      input.dispose();
      link.current = null;
      game.current = null;
    };
  }, []);

  // Phones play sideways. This works when the page was opened by a tap; otherwise TurnPhone asks.
  useEffect(() => {
    if (!touch) return;
    if (loadSettings().name !== "" && navigator.userActivation?.isActive) void goSideways();
    return goUpright;
  }, [touch]);

  // Walk in as soon as there's a name.
  useEffect(() => {
    if (!chosen || !link.current) return;
    link.current.setIdentity(settings.name, settings.look);
    void link.current.enter();
  }, [chosen, settings.name, settings.look]);

  const openMenu = useCallback((open: boolean) => setPanel(open ? "menu" : "none"), []);

  // Esc releases the mouse and opens the menu.
  useEffect(() => {
    if (!controls) return;
    controls.onLockChange = (locked) => {
      if (!locked) setPanel((p) => (p === "none" ? "menu" : p));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape" && !controls.locked) setPanel((p) => (p === "none" ? "menu" : "none"));
      if (e.code === "F3") {
        e.preventDefault();
        setDebug((d) => !d);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controls]);

  useEffect(() => {
    if (!controls) return;
    controls.enabled = panel === "none" && phase.kind === "playing" && !upright;
    if (!controls.enabled) {
      controls.release();
      controls.unlock();
    }
  }, [controls, panel, phase.kind, upright]);

  const change = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  const enter = (name: string, look: number) => {
    if (touch) void goSideways();
    change({ name, look });
  };
  const setQuality = (quality: QualitySetting) => {
    change({ quality });
    void game.current?.setQuality(quality);
  };

  return (
    <div className="game" data-phase={phase.kind} data-ready={ready}>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-label="The cursed village, in 3D" />

      {playing && controls && panel === "none" && touch && !upright && phase.kind === "playing" && <TouchControls controls={controls} />}
      {playing && <Hud link={link} place={place} onMenu={() => openMenu(true)} />}
      {playing && phase.kind === "playing" && panel === "none" && !touch && <Hint />}
      {debug && playing && <Debug game={game} />}

      {playing && phase.kind === "reconnecting" && (
        <p role="alert" className="absolute inset-x-4 top-20 z-20 mx-auto w-fit bg-night/90 px-5 py-3 text-center">
          <strong className="text-lamp">Connection lost.</strong> Reconnecting you to the same spot…
        </p>
      )}

      {!playing && !failure && phase.kind !== "closed" && (
        <Cover>
          {!chosen ? (
            <div className="w-full max-w-2xl">
              <h1 className="title mb-6 text-5xl sm:text-6xl">Who enters?</h1>
              <CharacterForm name={suggested} look={settings.look} action="Enter the village" onSubmit={enter} />
              <Progress {...loading} className="mt-8" />
            </div>
          ) : (
            <div className="w-full max-w-md">
              <p lang="ml" className="text-xl font-semibold text-lamp">
                ശപിക്കപ്പെട്ട ഗ്രാമം
              </p>
              <h1 className="title mt-1 text-6xl">CURSED MALLU</h1>
              <Progress {...loading} className="mt-8" />
              <Connecting phase={phase} />
              <Link to="/" className="link mt-8 inline-block text-dust">
                Leave
              </Link>
            </div>
          )}
        </Cover>
      )}

      {phase.kind === "closed" && !failure && chosen && (
        <Cover>
          {phase.code === "name" ? (
            <div className="w-full max-w-2xl">
              <h1 className="title mb-6 text-5xl">Choose another name</h1>
              <CharacterForm name={settings.name} look={settings.look} problem={phase.reason} action="Enter the village" onSubmit={enter} />
            </div>
          ) : (
            <div className="w-full max-w-md" role="alert">
              <h1 className="title text-5xl">{phase.code === "left" ? "You left the village" : "You're outside the village"}</h1>
              {phase.code !== "left" && <p className="mt-4 text-lg text-dust">{phase.reason}</p>}
              <div className="mt-7 flex flex-wrap gap-3">
                {phase.code === "outdated" ? (
                  <button type="button" className="btn btn-main" onClick={() => location.reload()}>
                    Refresh the page
                  </button>
                ) : (
                  <button type="button" className="btn btn-main" onClick={() => void link.current?.enter()}>
                    Reconnect
                  </button>
                )}
                <Link to="/" className="btn btn-line">
                  Back to the website
                </Link>
              </div>
            </div>
          )}
        </Cover>
      )}

      {failure && (
        <Cover>
          <div className="w-full max-w-md" role="alert">
            <h1 className="title text-5xl">{failure === "no-3d" ? "3D graphics are switched off" : "The picture was lost"}</h1>
            <p className="mt-4 text-lg text-dust">
              {failure === "no-3d"
                ? "Your browser can't draw 3D right now. Update it, or turn on hardware acceleration in its settings, then try again."
                : "Your device stopped the 3D graphics, usually to save memory. Reload the page to continue."}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" className="btn btn-main" onClick={() => location.reload()}>
                Reload the page
              </button>
              <Link to="/" className="btn btn-line">
                Back to the website
              </Link>
            </div>
          </div>
        </Cover>
      )}

      {/* Typing a name is easier upright, so that's the one thing left alone. */}
      {playing && upright && !failure && panel !== "character" && <TurnPhone onLeave={() => void navigate("/")} />}

      {playing && panel !== "none" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-night/75 p-4 short:py-2" role="dialog" aria-modal="true" aria-label={panel === "menu" ? "Menu" : "Character"}>
          <div className="my-auto w-full max-w-2xl border border-line bg-soot p-6 sm:p-8 short:px-6 short:py-4">
            {panel === "character" ? (
              <>
                <h2 className="title mb-5 text-4xl short:mb-2 short:text-3xl">Change your character</h2>
                <CharacterForm
                  name={settings.name}
                  look={settings.look}
                  action="Save"
                  onCancel={() => openMenu(true)}
                  onSubmit={(name, look) => {
                    change({ name, look });
                    openMenu(false);
                  }}
                />
              </>
            ) : (
              <>
                <h2 className="title text-4xl short:text-3xl">Menu</h2>
                <p className="mt-1 text-dust">The village doesn't pause. Your character is standing still.</p>
                <fieldset className="mt-6 short:mt-3">
                  <legend className="font-semibold">Graphics</legend>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {(["auto", "low", "medium", "high"] as const).map((q) => (
                      <button key={q} type="button" aria-pressed={settings.quality === q} onClick={() => setQuality(q)} className={`min-h-11 border pt-0.5 font-medium capitalize ${settings.quality === q ? "border-lamp bg-lamp/15" : "border-line text-dust hover:text-bone"}`}>
                        {q}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="mt-6 block short:mt-3">
                  <span className="font-semibold">Camera speed</span>
                  <input
                    type="range"
                    min="0.3"
                    max="2.5"
                    step="0.1"
                    value={settings.sensitivity}
                    onChange={(e) => {
                      const sensitivity = Number(e.target.value);
                      change({ sensitivity });
                      if (controls) controls.sensitivity = sensitivity;
                    }}
                    className="mt-2 h-8 w-full accent-ember short:mt-0"
                  />
                </label>
                <div className="mt-6 grid gap-3 sm:grid-cols-3 short:mt-3">
                  <button type="button" className="btn btn-main" onClick={() => openMenu(false)} autoFocus>
                    Continue
                  </button>
                  <button type="button" className="btn btn-line" onClick={() => setPanel("character")}>
                    Change character
                  </button>
                  <button type="button" className="btn btn-line" onClick={() => void navigate("/")}>
                    Leave the village
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Cover({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-[linear-gradient(rgb(10_9_10/.72),rgb(10_9_10/.93)),url(/images/village.webp)] bg-cover bg-center">
      <div className="flex min-h-full items-center justify-center px-5 py-8">{children}</div>
    </div>
  );
}

function Progress({ done, label, className = "" }: { done: number; label: string; className?: string }) {
  return (
    <div className={className}>
      <div className="h-1.5 bg-coal" role="progressbar" aria-label="Loading the village" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}>
        <div className="h-full bg-ember transition-[width] duration-300" style={{ width: `${done * 100}%` }} />
      </div>
      <p className="mt-2 text-dust">{done >= 1 ? "The village is ready" : `${label}…`}</p>
    </div>
  );
}

function Connecting({ phase }: { phase: Phase }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (phase.kind !== "entering") return;
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [phase.kind]);
  if (phase.kind === "waiting") {
    return (
      <div className="mt-6 border-l-4 border-lamp pl-4" role="status">
        <p className="text-xl font-semibold">
          The village is full. You're {phase.position === 1 ? "next" : `number ${phase.position}`} in line.
        </p>
        <p className="mt-1 text-dust">All {phase.capacity} places are taken. Keep this page open and you'll walk in by yourself when it's your turn.</p>
      </div>
    );
  }
  return (
    <p className="mt-1 text-dust" role="status">
      {phase.kind === "playing" ? "Connected" : slow ? "The village is waking up. This can take up to a minute…" : "Connecting to the village…"}
    </p>
  );
}

function Hud({ link, place, onMenu }: { link: { current: WorldConnection | null }; place: string | null; onMenu: () => void }) {
  const [live, setLive] = useState({ online: 0, ping: null as number | null });
  useEffect(() => {
    const read = () => {
      const l = link.current;
      if (!l) return;
      let online = 0;
      for (const p of l.players?.values() ?? []) if (!p.away) online++;
      setLive({ online, ping: l.ping });
    };
    read();
    link.current?.measurePing();
    const fast = setInterval(read, 1000);
    const slow = setInterval(() => link.current?.measurePing(), 5000);
    return () => {
      clearInterval(fast);
      clearInterval(slow);
    };
  }, [link]);

  const landmark = LANDMARKS.find((l) => l.id === place);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!landmark) return;
    setShown(true);
    const timer = setTimeout(() => setShown(false), 4200);
    return () => clearTimeout(timer);
  }, [landmark]);

  return (
    <>
      <div className="absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex items-stretch gap-2 text-sm">
        <p className="flex items-center gap-2 bg-night/70 px-3 pt-0.5" data-testid="online">
          <span className="size-2 rounded-full bg-lamp" aria-hidden="true" />
          {live.online} here
          {live.ping !== null && <span className={live.ping > 250 ? "text-[#ff8a86]" : "text-dust"}>{live.ping} ms</span>}
        </p>
        <button type="button" onClick={onMenu} className="min-h-11 bg-night/70 px-4 pt-0.5 font-semibold hover:bg-blood">
          Menu
        </button>
      </div>
      {landmark && (
        <div className={`pointer-events-none absolute inset-x-0 top-[17%] z-10 text-center transition-opacity duration-700 [text-shadow:0_2px_16px_#000] ${shown ? "opacity-100" : "opacity-0"}`} role="status">
          <p lang="ml" className="text-xl font-semibold text-lamp">
            {landmark.malayalam}
          </p>
          <p className="title mt-1 text-4xl sm:text-6xl">{landmark.name}</p>
        </div>
      )}
    </>
  );
}

function Hint() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 14_000);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <p className="pointer-events-none absolute inset-x-4 bottom-6 z-10 mx-auto w-fit bg-night/75 px-5 py-2.5 text-center">
      <b>WASD</b> to walk, <b>Shift</b> to run, <b>Space</b> to jump. Click to look around with the mouse, <b>Esc</b> for the menu.
    </p>
  );
}

function Debug({ game }: { game: { current: Game | null } }) {
  const [s, setS] = useState<GameStats | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setS(game.current?.stats ?? null), 200);
    return () => clearInterval(timer);
  }, [game]);
  if (!s) return null;
  return (
    <pre data-testid="debug" data-stats={JSON.stringify(s)} className="pointer-events-none absolute left-3 top-3 z-20 bg-night/80 p-3 text-xs/5">
      {`${s.fps} fps  ${s.quality}  x${s.pixelRatio.toFixed(2)}\n${s.drawCalls} draw calls  ${Math.round(s.triangles / 1000)}k triangles\nx ${s.x.toFixed(1)}  y ${s.y.toFixed(1)}  z ${s.z.toFixed(1)}\ncorrection ${(s.correction * 100).toFixed(1)} cm\n${s.others.map((o) => `${o.name}${o.away ? " (away)" : ""}  ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`).join("\n")}`}
    </pre>
  );
}
