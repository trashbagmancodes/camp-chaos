# CAMP CHAOS — Tactical-ish Warfare

A semi-comedic, realistic-ish 3D online PvP arena shooter for the browser. Free-for-all and 4v4 team deathmatch lobbies, 21 guns, rocket jumps, jump pads, 5 maps, bots, accounts, menu chat, friends and a cosmetic shop. No external assets: every model, texture and sound is generated at runtime.

## Play right now

- **Live site:** https://camp-chaos-88mb7g.freebuff.site — open it in a desktop browser and play. No sign-in or account is needed to play or join lobbies. Make an account to use menu chat, friends and a profile.
- **Single file:** open `CampChaos-Standalone.html` in a modern desktop browser (Chrome, Edge, Firefox). It runs offline against bots with local save data. Online lobbies need the live site.
- **Self-host:** run `npm start` and open `http://localhost:3000` (or your Railway URL). Share the link with friends — lobbies show up for everyone.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Aim |
| Left mouse | Fire |
| Right mouse | Aim down sights (snipers get a scope) |
| `Q` or middle mouse | Alt-fire (each gun's special mechanic) |
| `Space` | Jump |
| `Shift` | Sprint |
| `R` | Reload |
| `E` | Swap your held pickup for the one under you |
| `V` | Switch between third-person and first-person view (also the **VIEW** button in the footer) |
| `Tab` (hold) | Scoreboard |
| `Esc` | Pause / release mouse |

**Tricks:** press `V` at any time to switch view. Fire an RPG-9 Ironclad, M79B or MGL-6 at your feet to rocket-jump (RPG-9 close shots hurt you too). Orange jump pads launch you onto roofs and towers where the best guns sit. Walking over a pedestal picks the gun up; if you already hold a pickup, press `E`. Press `Q` for alt-fire — seven guns have their own special trick.

## What is in the box

- **21 unique guns:** the crappy starter Junkr-40 (weak, wobbly, unlimited reserve) plus 20 map pickups from Common to Insane — assault rifles, carbines, SMGs, shotguns, snipers, DMRs, LMGs, grenade launchers and rocket launchers. Every gun has its own mechanic: zero-recoil bursts, wall-piercing rounds, bouncing and splitting grenades, lock-on seekers, curving headshots, dodge dashes, ammo-refilling kills, slowing near misses, bracing recoil, knockback slams and more. Seven guns also have a `Q` alt-fire.

| Gun | Class | Special mechanic | Alt-fire (`Q`) |
| --- | --- | --- | --- |
| Junkr-40 (M4) | AR | Weak, wobbly default rifle; low damage | — |
| M716 (HK416) | AR | First 3 shots of each mag have zero recoil | — |
| AK-9 Sabre (AK-74) | AR | Bullets pierce thin walls | — |
| M4A6 (M4A1) | AR | — | Tight 3-round burst |
| MGL-6 (Milkor MGL) | Grenade launcher | — | Shell splits into 3 mini grenades |
| M79B (M79) | Grenade launcher | Grenades bounce off walls 3 times | — |
| RPG-9 Ironclad (RPG-7) | Rocket launcher | Fast reload; close shots hurt you too | — |
| AT-7 (AT4) | Rocket launcher | — | Locks a target and fires seekers |
| G36K Stinger (G36C) | Carbine | Fastest reload and quickest gun swap | — |
| AK-9U (AKS-74U) | Carbine | No accuracy loss while sprinting | — |
| M82A2 Longfire (Barrett) | Sniper | Shots punch through thin cover | — |
| AM-9 (AWM) | Sniper | — | Curving-to-headshot bullet; slower rechamber |
| M14E7 Falcon (M14 EBR) | DMR | Second hit on the same target does bonus damage | — |
| SVD-2 (Dragunov) | DMR | Marks the enemy you hit for 3 seconds | — |
| UZ-9 Wasp (Uzi) | SMG | ROF doubles after holding trigger 1s; worse accuracy | — |
| KR-11 (KRISS Vector) | SMG | — | Quick dodge dash; costs ammo |
| M1A3 Trapper (Thompson) | SMG | Kills refill 25% of the magazine | — |
| M60E6 (M60) | LMG | Near misses slow the enemy | — |
| MG-39 Bulwark (MG42) | LMG | Stand still 1s to remove recoil | — |
| DB-30k (Double barrel) | Shotgun | — | Fires both barrels; huge knockback if not an instakill |
| AA-14 Sledge (AA-12) | Shotgun | — | Knockback slam at point-blank range |

- **Camera:** third-person by default. Press `V`, or use the **VIEW** button, the **Camera** switch in the solo form, or the pause menu, to play in first-person. The game remembers your choice.
- **5 dense maps:** FOB Dustbowl (desert outpost, golden hour), Frostbite Ridge (alpine depot, daylight), Neon Docks (rainy harbour, night), Warehouse 13 (industrial storage hall with partition rooms, shelf aisles and roof bays), and Pebble Ridge Club (country club with clubhouse rooms, a patio, a hedge maze and grounds). Each map is packed with walls, cover and chokepoints, so there are far fewer long open lanes.
- **Online:** lobby browser, create/join lobby with a 4-letter code, host settings (mode, map, 0–8 bots, kill target 15/25/40), 8-second countdown, rematches. Free-for-all holds up to 5 humans plus bots. Team deathmatch is 4v4 (ALPHA vs BRAVO): up to 8 humans, bots fill open seats, no friendly fire, the first team to the kill target wins, and the whole winning team gets the win bonus. Guests play right away.
- **Offline:** Field Exercise against bots on any map in free-for-all or 4v4 TDM, full HUD, pause, results and coin rewards. Saves to `localStorage`.
- **Accounts and login:** username + password accounts (the Worker stores salted PBKDF2 hashes in D1 and keeps you signed in with an HttpOnly cookie for 60 days). Usernames are 3–16 letters, numbers or `_`, start with a letter, and cannot be reserved names or profanity. Guests keep playing without an account, but chat, friends and the profile need one.
- **Profile page:** change your display name (2–18 characters, profanity-filtered), see your username, account age and friends count, and sign out.
- **Menu chat:** a global CHAT tab in the menu. Guests can read; accounts can send. Messages go through a profanity filter (it catches leetspeak, spacing and stretched letters). A filtered message is blocked and gives one strike. Three strikes lock chat for 30 days. Strikes do not expire early; when the ban ends they reset. Bans apply to chat only — you can still sign in and play. The owner sees a ban list in the CHAT tab and can unban anyone.
- **Friends page:** send a request by exact username, accept, decline, cancel or remove. Friends show an online dot (green when seen in the last few minutes).
- **Shop (Armory):** 9 uniforms, 7 headgear items, 6 gun charms, 6 tracer colours. Live 3D operator preview. Cosmetics only.
- **Rewards:** 25 credits for playing, 8 per kill, 160 for winning, +40 for reaching the kill target.
- **Match rules:** first to the kill target or highest kills after 5:00. In TDM the team kill total is the sum of its members' kills, and if time runs out the team with more kills wins. 1.6 s spawn protection. Pickups respawn on a cooldown (12–45 s by rarity).

## Run locally

Needs Node.js 18+.

```bash
npm install
npm run build     # bundles the client into public/index.html
npm start         # http://localhost:3000
```

`npm run validate` runs the map sanity checks. `npm run build` is only needed after changing files in `src/`, `shared/` or `worker/`. It builds `public/index.html`, `CampChaos-Standalone.html` and `dist/worker.js`.

The Node server (`npm start`) has the full feature set: guest sessions, username accounts, menu chat with strikes/ban/unban, friends, FFA and 4v4 TDM lobbies, and realtime over WebSocket on the same port (`/api/realtime`). It saves its data in `DATA_DIR/chaos.json`.

### Live version (Sites Worker)

The live site runs on a Cloudflare Worker (`worker/index.js`) with D1 for lobbies, guest sessions, accounts, chat and friends, static assets from `public/`, and realtime rooms. It deploys with `sites.manifest.json` (`npm run build` first so `dist/worker.js` exists). The Worker creates its tables on first use (`ensureSchema`) and adds the new TDM columns to existing tables.

- Local Worker test: start the realtime helper (`npx wrangler dev --local -c freebuff-realtime/wrangler.jsonc --ip 0.0.0.0 --port 8788 --inspector-port 9230`) and the app (`npx wrangler dev --local -c wrangler.local.jsonc --ip 0.0.0.0 --port 3028 --inspector-port 9229`).
- Worker tests (need the local Worker on `http://127.0.0.1:3028`): `node tools/guest-test.mjs` (guest lobbies and realtime), `node tools/social-test.mjs` (accounts, chat strikes/ban/unban, friends, TDM lobbies, realtime chat).
- Node server tests (Railway path): start it with `PORT=3100 DATA_DIR=/tmp/chaos-node-test npm start`, then run `node tools/node-test.mjs` (76 checks: static client, accounts, chat strikes/ban/unban, friends, TDM lobby, realtime chat and lobby events).
- Simulation tests: `node tools/sim-test.mjs` (free-for-all and guns), `node tools/tdm-test.mjs` (4v4 fill, friendly fire off, team wins, time limit).

**Owner (who can unban):** by default the first account registered on a deployment becomes the owner. To pick the owner by name instead, set the `OWNER_USERNAME` variable (Worker variable on Sites, environment variable on Railway/Node) to the wanted username (it must be a valid, non-reserved username such as `siteboss`; reserved names like `owner` and `admin` cannot be registered). In `wrangler.local.jsonc`, `OWNER_USERNAME` is `siteboss`, and `tools/social-test.mjs` uses that account.

`tools/local-worker.js` is a local-only test wrapper. It fakes the user and proxies realtime rooms. Do not deploy it.

## Deploy to Railway

Railway is an alternative to the live Sites Worker. It runs `server.js` with the same features.

1. Create a new Railway project and choose **Deploy from repo** (connect this GitHub repo, branch `main`) or upload this folder (or use the Railway CLI: `railway up` from inside the unzipped folder).
2. Railway reads `railway.json`:
   - builder: Nixpacks (`npm ci` / `npm install`, then `npm start`)
   - start command: `npm start`
   - health check: `/health`
3. Railway sets `PORT` automatically; the server listens on `0.0.0.0:$PORT` and serves HTTP, the `/api/*` routes and realtime WebSocket (`/api/realtime`) on the same port.
4. Open the generated domain, enable **Public Networking** if Railway asks, and share the URL.

`public/index.html` is already built and included, so the deploy does not need a build step. If you want Railway to rebuild on deploy, add `npm run build` as a build command; `esbuild` is in devDependencies for that.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP + WebSocket port (Railway sets this) |
| `DATA_DIR` | `./data` | Folder for `chaos.json` (accounts, sessions, chat, strikes, friends, lobbies) |
| `OWNER_USERNAME` | (first account) | Optional: username that gets owner powers (unban chat) |

Sites Worker variable (optional): `OWNER_USERNAME` — the username that gets owner powers (unban chat). If it is not set, the first registered account becomes the owner. The same rule applies on the Node server.

**Note on saves:** accounts, sessions, chat history, strikes, friends and lobbies are stored in `DATA_DIR/chaos.json` on the Node server. On Railway, attach a volume mounted at `/data` and set `DATA_DIR=/data` if you want that data to survive redeploys. Without a volume, it resets when the container is replaced. Credits and cosmetics stay in the browser's `localStorage`.

## Project layout

```
server.js              Node HTTP + WebSocket server (Railway): static client, accounts, chat, friends, lobbies, realtime hub
worker/index.js        Sites Worker: static assets, guest sessions, accounts, D1 lobbies, chat, friends, realtime tickets
freebuff-realtime/     Realtime room helper used by the Sites Worker
shared/                Code used by both server and browser
  sim.js               Game simulation (movement, guns, bots, TDM, events, snapshots)
  weapons.js           21 weapon definitions
  cosmetics.js         Shop catalogue
  maps.js              5 maps: blocks, spawns, pickups, jump pads, nav points
  profanity.js         Shared profanity filter and censor helper
  validate.js          Shared username, display name and password rules
src/                   Browser client
  main.js              Menu, lobbies, networking, accounts, chat, profile, friends, armory, field manual
  game.js              In-match loop: input, camera, interpolation, HUD, effects, results
  world.js, env*.js    Textured arenas, props, sky, lighting, themes
  soldier.js, guns.js  Procedural soldier and weapon models
  viewmodel.js         First-person weapon view models
  textures.js, fx.js, audio.js, hud.js, styles.css
build.mjs              Bundles the client into one HTML file and the Worker into dist/worker.js
public/index.html      Built client served by the site
CampChaos-Standalone.html  Same single file for opening directly in a browser
dist/worker.js         Built Worker (made by npm run build)
sites.manifest.json    Sites deploy manifest
wrangler.local.jsonc   Local Wrangler config for the Worker
tools/                 Map validator, simulation tests, local Worker wrapper, guest/social Worker tests, Node server test
railway.json           Railway deploy config
```

## Notes and limits

- Built and tuned for desktop browsers with mouse + keyboard. No touch controls.
- Requires WebGL 2. If the 3D view fails to start, update your browser or enable hardware acceleration.
- Accounts, chat, bans, friends and online lobbies work on both the Sites Worker and the Node/Railway server. The standalone file keeps guest/offline play. There is no in-match chat: the CHAT tab is in the main menu. Chat history keeps the latest 200 messages.
- Accounts are app-local (username and password), not Freebuff sign-in. Passwords are stored as salted PBKDF2-SHA256 hashes. There is no password reset or email.
- Chat bans last 30 days and only block sending chat messages. The owner can lift a ban early. The ban list shows only active bans.
- On the live site, a guest cookie identifies each browser and lobbies, accounts, chat and friends are stored in D1; lobbies close when empty. On the Node/Railway server the same data is stored in `DATA_DIR/chaos.json` and realtime runs on the same port.
- Match duration is 5 minutes; kill target choices are 15, 25 and 40.
