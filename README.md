# সাত গুটি — Sat Guti (Seven Stones / Pittu / Lagori)

A 3D, physics-driven multiplayer browser game based on the traditional Bengali and South Asian street game **Sat Guti** (also known as *Seven Stones*, *Pittu*, or *Lagori*).

Playable on mobile and desktop browsers with no installation, accounts, or build steps required.

---

### 🌐 Play Live
- **Cloudflare**: **[https://7-guti.avibose000.workers.dev](https://7-guti.avibose000.workers.dev)**
- **GitHub Pages**: **[https://avijit0104.github.io/7_guti/](https://avijit0104.github.io/7_guti/)**

---

## 🎮 Game Concept & Rules

**Sat Guti** is played between two teams (Red and Blue), with 2 to 7 players on each side:

1. **The Stack**: In the middle of the field stands a tower of 7 flat stones arranged from largest at the base to smallest at the top.
2. **Throw Phase**:
   - The two teams take turns throwing a ball from behind the throw line (11 meters away): one kid from one team, then one from the other, and back again. The team whose kid hits the stack becomes the attackers for that round, and the other team defends.
   - How hard the ball meets the stack decides how many stones fall: a soft hit only slides the top stone off, a hard, low hit sends all seven flying. Throw strength comes from timing (see the controls).
   - The stack scatters realistically based on velocity and point of impact:
     - Soft hits knock off only the top stones.
     - Hard, low hits send all 7 stones flying across the field.
3. **Scramble Phase (6 minutes)**: the attackers have 6 minutes to rebuild the stack. If the clock runs out first, the defenders win the round.
   - **Attackers' Goal**: Rush into the field, pick up the scattered stones, and rebuild the tower in the correct order (largest first).
   - **Setting a stone takes time**: walking into the base circle is not enough. The carrier must stay in the circle while the place timer fills: 1.5 s for the bottom stone, 0.1 s more for each stone higher (2.1 s for the top one). They kneel down to set it, and the ring around the stack fills up for everyone to see. Stepping out drains the timer (twice as fast as it fills); getting hit drops the stone and the next try starts from zero.
   - **Defenders' Goal**: Retrieve the ball and eliminate attacking players by hitting them directly with throws before the tower is completed.
   - **No stalling with the ball**: one player may hold the ball for at most the 6 minutes shared out between the team's players, plus 10 seconds: 3:10 (2 a side), 2:10 (3 a side), 1:40 (4 a side), 1:22 (5 a side), 1:10 (6 a side), 1:01 (7 a side). The holder sees how long is left; when time is up the ball drops from their hand and they cannot pick it up again for 5 seconds (a team-mate can).
   - Attackers can hide behind obstacles (haystacks, trees, wells, clay pots) to dodge incoming throws.
4. **Scoring & Victory**:
   - A round is worth points based on how many stones were knocked down:
     - 1–2 stones: 1 point
     - 3–4 stones: 2 points
     - 5–6 stones: 3 points
     - All 7 stones: 4 points
   - The attackers win those points by rebuilding the stack. The defenders win the same points by eliminating every attacker (or if the timer runs out). Example: 2 stones knocked down → 1 point to whichever team wins the round.
   - First team to reach **7 points** wins the match!

---

## 🕹️ Controls

### Desktop (Keyboard & Mouse)
- **WASD / Arrow Keys**: Move
- **Mouse**: Look around (click canvas to lock pointer)
- **Hold Left Click or F**: point the crosshair; a thin ring closes in on the target and opens again. Let go as it closes for a hard throw (Perfect!); right-click or Esc cancels
- **E**: Grab stone / Pick up ball / Place stone at stack
- **Space**: Jump
- **V**: Toggle First-Person (FPP) and Third-Person (TPP) view
- **M**: Switch the minimap between "around you" and the whole field
- **T**: Emote (celebrate)
- **Esc**: Pause / Unlock cursor

### Mobile & Touch
- **Left Screen / Joystick**: Move
- **Right Screen**: Drag to aim / look around
- **THROW Button**: Tap for a quick, easy throw at the best target (the stack, or the opponent you face), about 4 stones. Hold it and a thin ring closes in on the target: let go as it closes for a hard throw (Perfect! usually all 7 stones). Drag while holding to move the target; slide back onto the button before letting go to cancel
- **GRAB Button**: Pick up stones / ball or rebuild stack
- **JUMP Button**: Jump
- **TPP / FPP Button**: Toggle camera perspective
- **🙌 Button**: Emote (celebrate)
- **Minimap**: Tap it to switch between "around you" and the whole field
- Phones that support it vibrate when you are hit, hit someone, break the stack, set a stone or win (not iPhones: Safari has no vibration)

---

## ✨ Features & Architecture

- **Rigid-Body 3D Physics**: Powered by `cannon-es` for authentic stone collisions, ball bounce, damping, and scattering.
- **Skinned 3D Character Models**: Rigged characters with smooth skeletal animations (Idle, Run, Jump, Throw, Hit/Death).
- **Camera Modes**: Full support for both TPP (Third-Person Perspective) and FPP (First-Person Perspective).
- **Serverless Peer-to-Peer Multiplayer**: Uses WebRTC via `PeerJS`. The room host runs the authoritative simulation while guests join using a simple 5-letter room code.
- **Autonomous AI Bots**: Smart bot opponents automatically backfill empty slots (supporting 2v2 up to 7v7 matches or solo play).
- **Procedural Audio**: 100% synthesized sound effects in real-time using the Web Audio API (whistles, impacts, ball bouncing, crowds).
- **Field options**: Small, Normal or Big field, with Village, Open or Dense obstacles. The host picks in the menu or lobby; guests see the same field.
- **Hit feedback**: sparks, dust, a shock ring and a small camera shake on hits and smashes, a short freeze-frame when you are hit or hit someone, a red flash when you are out.
- **Minimap**: top-right corner, shows the stack, loose stones (the next one pulses), the ball, obstacles and players.
- **Animations**: players stumble before falling when hit, dip down to pick a stone up, and out players walk off and squat behind the line until the round ends. Winners dance at the end of a round.
- **Different faces**: each character has its own head shape and hair volume.
- **MVP and records**: the match result shows an MVP for each team and everyone's numbers (hits, stones placed, stones knocked, catches, outs). Your wins, MVPs, hits, stones placed and best smash are saved on your device.
- **Phone checks**: tick "Show speed (FPS) and connection" in the menu to see frame rate, resolution, connection and relay status. Quality lowers itself on slow phones and climbs back up when there is room.
- **Relay for strict networks** (optional): when set up, players whose networks block direct connections go through a Cloudflare TURN relay (see Deployment).
- **Zero Build Step**: Pure ES Modules and static HTML/CSS/JS. Deployable instantly to GitHub Pages, Cloudflare Pages, Netlify, or Vercel.

---

## 🚀 Getting Started

### Run Locally

Since the game uses standard ES modules and Web Workers / WebRTC, serve it via any local HTTP server:

```bash
# Using Python
python -m http.server 8080

# Or using Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser.

### Headless Simulation Tests

Run headless verification tests for the physics and bot AI:

```bash
# Run simulation match test: [matches] [players per team] [small|normal|big] [village|open|dense]
node tools/simtest.js 20 4 big dense

# Run stone impact test
node tools/breaktest.js
```

### Deployment

This game requires no build step and can be hosted for free anywhere:

- **Cloudflare**: the GitHub repo (`Avijit0104/7_guti`) is connected in the [Cloudflare dashboard](https://dash.cloudflare.com/) (Workers & Pages) and served at `7-guti.avibose000.workers.dev`. Every push to `main` deploys automatically.
- **GitHub Pages**: Enabled under repository **Settings → Pages** from branch `main` at root `/`. (No relay there: GitHub Pages cannot run `worker.js`.)

#### Relay for players on strict networks (Cloudflare TURN, optional)

Phones usually connect to each other directly. Some mobile-data and office networks block that; for those, `worker.js` hands out short-lived Cloudflare TURN relay credentials at `/api/turn`. Without the setup below the game still works, with direct connections only.

1. Cloudflare dashboard → **Realtime → TURN Server → Create**. Copy the key's **ID** and its **API token** (the token is shown only once).
2. **Workers & Pages → 7-guti → Settings → Variables and Secrets**: add two secrets, `TURN_KEY_ID` (the key ID) and `TURN_KEY_API_TOKEN` (the API token). Redeploy (or push to `main`).
3. Check: `https://7-guti.avibose000.workers.dev/api/turn` should list `turn:` addresses, and the speed/connection overlay in the game should say "relay on (Cloudflare TURN)".

Cloudflare's free allowance for TURN is 1,000 GB a month; a match uses only a few MB, and only players who need the relay use it.

---

## 📜 Credits & License

- The nine kids (Avijit, Titun, Vombol, Lullu, Bisu, Kanu, Munu, Suvo, Guddu) are the same kids as in Double Take. The kids' heads, hair, eyebrows, skin, tops, jackets, trousers and shoes come from the [MakeHuman](http://www.makehumancommunity.org/) project's official system assets, which are released under CC0 (no rights reserved); see `models/kids/MAKEHUMAN_LICENSE.txt`. Their bodies and moves are the Quaternius characters below.
- Character models: built from [Quaternius Universal Base Characters](https://quaternius.itch.io/universal-base-characters) and animated with the [Quaternius Universal Animation Library](https://quaternius.itch.io/universal-animation-library) (both CC0 - Public Domain); clothes, saree and jewellery made with Blender scripts in `tools/blender/`.
- Older character option (`?chars=kaykit`): [KayKit Character Pack](https://kaylousberg.itch.io/) (CC0 - Public Domain).
- Physics: [cannon-es](https://github.com/pmndrs/cannon-es) (MIT).
- 3D Engine: [three.js](https://threejs.org/) (MIT).
- Multiplayer: [PeerJS](https://peerjs.com/) (MIT).
