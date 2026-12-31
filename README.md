# CURSED MALLU

Enter the darkness. Survive together.

A Malayalam horror world in the browser. Everyone who presses **Play now** walks into the same village.
There are no rooms, codes or servers to choose.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. Open a terminal in this folder.

Once, to download the libraries:

```powershell
npm install
```

To play:

```powershell
npm run build
```

```powershell
npm start
```

Open http://localhost:2567. The terminal also prints an address for **phones on the same Wi-Fi**.
If a phone can't open it, allow Node.js through Windows Firewall for private networks.

To see multiplayer, open it in two different browsers, or on a computer and a phone. Two tabs of the
same browser count as the same player, so the second tab takes over from the first.

While changing code, use this instead. It refreshes by itself at http://localhost:5173:

```powershell
npm run dev
```

## Controls

| | Computer | Phone |
| --- | --- | --- |
| Walk | WASD or arrow keys | Joystick |
| Run | Shift | Run button (stays on) |
| Jump | Space | Jump button |
| Look | Click, then move the mouse | Drag anywhere |
| Menu | Esc | Menu button |

F3 shows frame rate, position and network details.

## Check that it works

| Command | What it checks |
| --- | --- |
| `npm test` | Movement rules, multiplayer, reconnecting, cheating, floods, waiting line |
| `npm run test:browsers` | Chrome, Edge and a phone-sized browser really share one world |
| `npm run test:controls` | Run, jump and camera, with keyboard and mouse and with thumbs |
| `npm run test:animations` | Films every movement and measures sliding feet and jerks |
| `npm run test:full` | A full village makes people wait, then lets them in |
| `npm run test:site` | Every page on computer and phone, broken images, errors |
| `npm run test:load` | 30 running players: server work and traffic. Add `-- 60` for 60 |
| `npm run typecheck` | Code consistency |

Run `npm run build` before `test:browsers`, `test:controls`, `test:full` and `test:site`. All browser tests need Chrome, and `test:browsers` also needs Edge.
Screenshots go to `test-results`.

## Things you may want to change

| What | Where |
| --- | --- |
| YouTube channel, player limit, secrets | `.env` (copy `.env.example`) |
| Written stories | `apps/web/src/content/stories.ts` |
| Buildings, trees, lamps, paths | `packages/shared/src/world/map.ts` |
| Characters and their clothes | `packages/shared/src/validation.ts` and `apps/web/src/game/characters/body.ts` |
| Walking and running speed | `packages/shared/src/constants.ts` |
| Website pictures | `npm run pictures` photographs the game world again |

## More

- [How it works, and why there is only one world](docs/ARCHITECTURE.md)
- [Putting it online](docs/DEPLOYMENT.md)
- [What is finished and what comes next](docs/ROADMAP.md)
