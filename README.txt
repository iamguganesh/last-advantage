LAST ADVANTAGE — project folder
================================

HOW TO RUN (step 1: map viewer)
1. Unzip this folder.
2. Double-click index.html (needs internet, it loads Babylon.js online).
3. Controls: drag mouse = look, W/A/S/D = move, Q/E = down/up, Shift = fast,
   1 = Team A spawn, 2 = Team B base, 3 = overview.
If you see a blank/black screen: press F12, open "Console", and send me the red error text.

LATER: when we add 3D models, the game must be opened through a tiny local server.
   Open a terminal in this folder and run:   python -m http.server 8000
   Then open http://localhost:8000 in your browser.

WHAT EACH FILE DOES
index.html            page that loads everything (order of scripts matters)
js/config.js          all tweakable numbers (map size, player counts, bikes, missiles)
js/utils.js           math helpers (noise, colours, seeded random)
js/world.js           THE MAP (3 km x 3 km): terrain, sky, fog, lighting, spawns, resource sites, bike spots  [WRITTEN]
js/viewer.js          temporary free-fly camera                                                [WRITTEN]
js/main.js            starts the engine, runs all modules                                      [WRITTEN]
js/player.js          first-person player          js/helicopter.js  Team B helicopter
js/teams.js           teams + match rules          js/jet.js         Team B jet
js/weapons.js         guns and ammo                js/destruction.js destructible walls
js/objects.js         grab/carry objects           js/bots.js        test bots
js/resources.js       random resource site         js/effects.js     sand, dust, explosions
js/bikes.js           dirt bikes                   js/audio.js       3D sound
js/ui.js              crosshair, ammo, HUD         js/loader.js      loads .glb models
js/network.js         multiplayer (last)
models/ textures/ sounds/   your asset files go here

If something breaks, send me only the file that has the problem.
