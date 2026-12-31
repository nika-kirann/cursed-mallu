# How it works

```
 Browser (apps/web)                         Server (apps/server)
 ------------------                         --------------------
 Website + 3D game          one request     Front door: may this person enter?
 "I press forward"   ----->  WebSocket -->  The village: moves everyone, 30 times a second
 Draws what it hears <-----  15x a second   "These people are at these places"
            \                                /
             packages/shared: the map and the rules of movement, used by both
```

## The parts

- **packages/shared** holds the map, walls, walking rules, name rules and message formats. Both sides use the same
  code, so a wall you can see is always a wall that stops you.
- **apps/server** is a Node.js program using Colyseus (an open-source multiplayer library). It holds the one village in memory.
- **apps/web** is the website (React, Tailwind) and the 3D game (Three.js). The game only downloads when someone opens it.

## The server decides

The browser never says "I am here". It only says "I'm pressing forward". The server works out where that leads and tells
everyone. A changed browser therefore can't fly, teleport or run faster; the tests in `apps/server/test` try it.

So that controls still feel instant, your browser predicts your own movement with the same rules and quietly corrects
itself if the server disagrees. Other players are drawn about 0.16 seconds in the past, which keeps them smooth when the
network isn't.

Other protections: names are cleaned and filtered, every message is checked, message floods lead to a disconnect, and
joining is limited per network address. The player ID in the browser is signed, so it can't be forged.

## One shared world: the difficult parts

| Problem | What this project does |
| --- | --- |
| One world lives in one program, so adding servers doesn't add places | A player limit and a visible, fair waiting line. Nobody is put into a hidden second village |
| Everyone hears about everyone, so traffic grows with the **square** of the player count | Small messages (measured below). Later: only send what is nearby |
| A restart empties memory | Browsers come back by themselves. Nothing permanent is stored yet |
| Serverless hosting can't hold a world | The game server needs a host that runs all the time |

### Measured on the development computer

| Players, all running | Server work per step (33 ms available) | Download per player | Server upload in total |
| --- | --- | --- | --- |
| 30 | 1.2 ms | 4.5 KB/s, 16 MB per hour | 0.46 GB per hour |
| 60 | 2.0 ms | 8.1 KB/s, 28 MB per hour | 1.67 GB per hour |

Small cloud servers are slower than this computer. Run `npm run test:load` there before raising `MAX_PLAYERS`.

30 is the tested target, not a promise about thousands. A few hundred in one village needs "only send what is nearby" and
a stronger server. Thousands in one place would need the world split over several cooperating servers, and phones couldn't
draw that many characters anyway. That is a large project with a real monthly cost.

## Assumptions and limits

- All art is original and made by code: buildings, textures, trees and characters. Nothing is downloaded. An artist's GLB
  model can replace a character later if its bones have the names listed in `body.ts`.
- Animation is calculated from movement (feet are placed on the ground), not played from recorded clips.
- There is no sound yet, and no chat of any kind.
- Browsers without WebGL 2 see an explanation instead of the game.
