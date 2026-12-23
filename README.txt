LAST ADVANTAGE
==============

First-person desert survival on a 1.5 km map. Team A has twenty slots.
Team B has five slots, rifles and one aircraft. Bots fill the open slots.
Play solo or run a private room for friends.

PLAY
----
From the project folder run

    python -m http.server 8090

Open http://localhost:8090 and choose Deploy. Serve the folder over HTTP
so the browser can load the .glb trees. Babylon.js is bundled in libs/.

WASD moves, Shift sprints, Space jumps, and C toggles crouch. Click to
capture the mouse. Left mouse fires or strikes at close range when out
of ammunition. Right mouse aims. F draws or holsters a rifle. E picks
up a rifle, refills at a depot, or carries and places a marked wooden
crate. B mounts or leaves a nearby bike. M opens the map. P switches
between first person and the map viewer. Phones use landscape controls
and USE for interactions.

PLAYABLE
--------
* Solo rounds assign the player a random team. Eliminate the opposing team to win.
  After elimination you stay down until the next round.
* Team A starts unarmed. Five shared camp rifles hold 30 rounds each.
  Bots and the player compete for the same pickups.
* Team B starts with rifles and 90 rounds per person. No magazine reloads.
* R marks one of four supply locations. Each round picks a different one.
  The depot holds 25 shared kits. A kit gives an unarmed player a rifle
  and brings their ammunition to 30. Bots seek supplies when empty.
* Portable crates provide temporary cover. Move them on clear, level ground.
* Bots patrol in squads, react to sound, prioritize visible threats, flank,
  take cover, use bikes and search for lost contacts. These decisions use
  local rules. Bots do not train or retain learning between rounds.
* The map includes settlements, roads, cliffs, grass, wind-rippled sand,
  fire, dust and six dirt bikes. Soldiers use procedural meshes and joint
  animation. No separate soldier model download is required.
* Low, medium and high profiles use device hints. Rendering resolution
  adapts to sustained frame rate. See js/config.js for balance and graphics.

AIRCRAFT AND HEAVY WEAPONS
--------------------------
A round randomly selects a helicopter or a jet. On Team B, go to the
middle of the runway and press E or USE within 12 m. Only one aircraft
spawns. A destroyed aircraft stays out until the next round.

* W/S control thrust and A/D turn. Use Space to climb and Ctrl to descend.
  On touchscreens use the stick, SPRINT to climb and AIM to descend.
  Move the mouse or drag to aim independently from the flight heading.
  The helicopter can hover and reverse. The jet takes off under thrust
  and keeps forward speed at altitude. Release thrust and descend to land.
  Press E or USE when below 3 m and moving at less than 9 m/s to exit.
* Left mouse or FIRE operates the cannon. Aim at a visible target within
  550 m until the lock tone. R or MISSILE launches. Firing early uses
  free aim. A miss consumes the missile. The helicopter has 3 missiles
  and 140 rounds. The jet has 2 missiles and 90 rounds. No refills.
* On Team A, a single-use launcher lies about 4 m west of the gold-banded
  supply box at R. Use E or USE to take it. Fire with R or MISSILE.
  This stock is separate from the 25 supply kits. A direct hit destroys
  the aircraft. In solo games a Team B bot flies against a Team A player.
  Against a human pilot, Team A bots can collect and use the launcher.
* Explosions remove affected building sections, floors, roofs and props
  within 5.5 m. Nearby portable cover can be destroyed. Blast damage falls
  with distance. Terrain and permanent rock formations remain intact.
  Each round restores geometry, inventory and the vehicle.
* Web Audio synthesizes directional engines, blasts, gunshots and lock
  tones. Click or tap Deploy to enable audio.

PRIVATE ROOMS
-------------
Use Python 3.10 or later. From the project folder run

    python -m pip install -r requirements.txt
    python server.py

Open http://localhost:8091/?room=desert and deploy. Others on the same
network can use http://HOST-LAN-IP:8091/?room=desert with the host's
actual LAN address. Pick another room name for a separate match. Room
names accept letters, numbers, underscores and hyphens. For internet
play use a trusted private network or an HTTPS reverse proxy with
WebSocket support. The server listens on all interfaces on port 8091.

The first browser hosts the simulation, plays Team B and operates the
aircraft. Keep that tab active. Up to 24 guests take infantry slots,
filling Team A first. Guests can shoot, collect rifles, resupply, use
the launcher and move crates. A guest takes over a bot slot and inherits
its inventory and health. An eliminated slot waits for the next round.
The host resolves hits, supplies, aircraft, destruction and round state.
A departing guest returns the slot to bot control. Closing the host
ends the room. Bikes are host-only and their movements are not replicated.

LIMITS AND PLAYTESTING
----------------------
Use trusted participants. The relay accepts guest movement and has no
accounts, anti-cheat or dedicated authoritative simulation. Do not expose
it as a public competitive service. Flight uses terrain-following arcade
controls and assisted landings. Structural damage removes mesh sections
without simulating load-bearing collapse. Test balance, full rooms and
physical mobile performance before release.

CHECKS
------
Run node tests/quality.cjs for simulated device and frame timing checks.
With the solo HTTP server running on 8090 and Playwright available, run
node tests/smoke.cjs for Chromium gameplay checks. With server.py running
on 8091, run node tests/room.cjs for a two-browser session. The latter
skips GPU rendering. Set CHROME to the browser path if it is outside
/usr/bin/chromium.
