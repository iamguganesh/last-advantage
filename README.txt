LAST ADVANTAGE
==============

A local, first-person survival prototype built with Babylon.js. One human
and 24 bots fight a 20 vs 5 elimination round on a 1.5 km desert map.
Online multiplayer is still in development planning.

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
* A round assigns the player a team. Eliminate the opposing team to win.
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

REMAINING DESIGN WORK
---------------------
* Networked matches with server-owned combat, pickups and round state.
  Device profiles currently vary building density and terrain detail.
  Synchronize collision geometry before enabling competitive online play.
* One Team B aircraft per round, jet or helicopter. Implement piloting,
  targeting, limited ammunition and non-refillable missiles. The helicopter
  budget is three. The configuration value alone does not enable flight.
* Non-refillable anti-air weapons at the resource site, missile impacts,
  destructible walls and structural damage.
* Spatial aircraft engines and lock warnings, more portable items and
  improved movement around complex obstacles.
* Playtest the provisional 90-round Team B loadout and 25-kit depot.
  Validate sustained performance on physical phones.

CHECKS
------
Run node tests/quality.cjs for simulated device and frame timing checks.
With the HTTP server running and Playwright available, run
node tests/smoke.cjs for the Chromium gameplay checks. Set CHROME to the
browser executable if it is outside /usr/bin/chromium.
