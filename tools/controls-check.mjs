/**
 * Uses every control the way a person would, on a computer and on a phone.
 *
 *   npm run build
 *   npm run test:controls
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const base = "http://127.0.0.1:2594";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.execPath, ["apps/server/dist/index.js"], {
  cwd: root,
  env: { ...process.env, PORT: "2594", SERVER_SECRET: randomBytes(32).toString("hex"), NODE_ENV: "production", ALLOWED_ORIGINS: "" },
  stdio: ["ignore", "ignore", "inherit"],
});
for (let i = 0; i < 60 && !(await fetch(`${base}/healthz`).then((r) => r.ok, () => false)); i++) await sleep(100);

let failed = 0;
const check = (what, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}  (${detail})`);
};
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
const open = async (options) => {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${base}/play?debug=1`);
  await page.getByRole("button", { name: "Enter the village" }).click();
  await page.locator('.game[data-phase="playing"][data-ready="true"]').waitFor({ timeout: 20_000 });
  await page.getByTestId("debug").waitFor();
  const at = async () => JSON.parse(await page.getByTestId("debug").getAttribute("data-stats"));
  /** Distance and compass direction covered while `move` runs. */
  const trip = async (move) => {
    const a = await at();
    await move();
    await sleep(500);
    const b = await at();
    return { metres: Math.hypot(b.x - a.x, b.z - a.z), heading: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  const highest = async (jump) => {
    const start = (await at()).y;
    let top = start;
    await jump();
    for (let i = 0; i < 8; i++) {
      await sleep(80);
      top = Math.max(top, (await at()).y);
    }
    return top - start;
  };
  return { context, page, trip, highest };
};
const turned = (a, b) => Math.abs(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)));

try {
  const desktop = async () => {
    const { page, trip, highest } = await open({ viewport: { width: 1000, height: 640 } });
    const hold = async (keys, ms) => {
      for (const k of keys) await page.keyboard.down(k);
      await sleep(ms);
      for (const k of keys) await page.keyboard.up(k);
    };
    // Backwards, away from the tree, so nothing is in the way
    const walk = await trip(() => hold(["KeyS"], 700));
    const run = await trip(() => hold(["ShiftLeft", "KeyS"], 700));
    check("computer: Shift runs", run.metres > walk.metres * 1.4, `${walk.metres.toFixed(1)} m walking, ${run.metres.toFixed(1)} m running`);
    const height = await highest(() => page.keyboard.press("Space", { delay: 100 }));
    check("computer: Space jumps", height > 0.4, `${height.toFixed(2)} m high`);
    await page.mouse.move(500, 300);
    await page.mouse.down();
    await page.mouse.up();
    await sleep(300);
    await page.mouse.move(800, 300, { steps: 10 });
    await sleep(200);
    const after = await trip(() => hold(["KeyS"], 700));
    check("computer: the mouse turns the camera", turned(walk, after) > 0.3, `${Math.round((turned(walk, after) * 180) / Math.PI)} degrees`);
  };
  const phone = async () => {
    const { context, page, trip, highest } = await open({ ...devices["Pixel 7"] });
    const cdp = await context.newCDPSession(page);
    const touch = (type, ...points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y, id]) => ({ x, y, id })) });
    const box = await page.getByTestId("joystick").boundingBox();
    const [jx, jy] = [box.x + 95, box.y + box.height - 95];
    const back = async (ms) => {
      await touch("touchStart", [jx, jy, 1]);
      await touch("touchMove", [jx, jy + 60, 1]);
      await sleep(ms);
      await touch("touchEnd");
    };
    const walk = await trip(() => back(700));
    await page.getByRole("button", { name: "Run" }).tap();
    const run = await trip(() => back(700));
    check("phone: the run button runs", run.metres > walk.metres * 1.4, `${walk.metres.toFixed(1)} m walking, ${run.metres.toFixed(1)} m running`);
    const j = await page.getByRole("button", { name: "Jump" }).boundingBox();
    const height = await highest(async () => {
      await touch("touchStart", [j.x + j.width / 2, j.y + j.height / 2, 2]);
      await sleep(100);
      await touch("touchEnd");
    });
    check("phone: the jump button jumps", height > 0.4, `${height.toFixed(2)} m high`);
    // One thumb walks while the other turns the camera
    const both = await trip(async () => {
      await touch("touchStart", [jx, jy, 1]);
      await touch("touchMove", [jx, jy + 60, 1]);
      await touch("touchStart", [jx, jy + 60, 1], [250, 300, 2]);
      for (let x = 250; x <= 390; x += 20) {
        await touch("touchMove", [jx, jy + 60, 1], [x, 300, 2]);
        await sleep(20);
      }
      await sleep(600);
      await touch("touchEnd");
    });
    check("phone: dragging turns the camera while walking", both.metres > 1 && turned(walk, both) > 0.3, `${Math.round((turned(walk, both) * 180) / Math.PI)} degrees over ${both.metres.toFixed(1)} m`);
  };
  await desktop();
  await phone();
} catch (error) {
  failed++;
  console.error("FAIL ", error.message);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
