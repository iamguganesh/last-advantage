# README for Claude: "Last Advantage" game (Babylon.js, code-built, no 3D model files)

## How to work with me (Guganesh)
- One task and one step at a time, then wait for my test result.
- No unnecessary explanations, no unrelated suggestions or refactoring. Don't touch working systems.
- For each step give: the exact file, replace or insert, the complete code for just that function or section, the exact location, and one short test instruction.
- Give replacement code, not a zip.
- If you need a file you don't have, ask for that specific file. Never assume code exists.
- After every update, also give one small README line and say where in this README to add or replace it.

## Files I have shared so far
buildings.js, rocks.js, weapons.js, fparms.js

## Improvements done so far (newest last)
1. buildings.js: stone plinth (base band) around every roofed building, skipping the doorway.
   Added inside make(), above `// porch roof over the front door`.
2. rocks.js: makeVariant() replaced so rocks are angular and uneven (flat slab, tall chunk, blocky types)
   instead of round ones. Icosphere subdivisions 4, 5-9 cut planes, per-point roughness, shear.
3. weapons.js: buildGunMesh() replaced with a semi-realistic ground rifle (metal and wood colours
   through vertex colours, curved magazine, gas tube, sights, muzzle brake).
4. fparms.js: buildGun() replaced with a semi-realistic in-hand rifle (new "wood" material,
   dust cover, sights, gas tube, curved magazine, trigger). Grip and handguard positions unchanged,
   so the hands still fit.
5. bots.js: buildTemplates() replaced. Bots now have a human silhouette: military suit, plate carrier vest, backpack, knee pads, boots, gloves, red armband, rifle. 
   Head has a balaclava, helmet, goggles and respirator mask, with no skin shown.
   Colours come from vertex colours; the meshes are still uni, gear and head.
6. world.js: ground colour block in build() replaced. Rock slopes get layered strata bands, the riverbed gets pale dry clay, and sand gets bleached and gravel patches. 
   Colours only, no height changes.
7. world.js: lighting in build() changed to mid evening. Warm peach haze and fog, low golden sun (direction -0.8,-0.38,-0.45), purple-tinted shadows, new sky gradient. 
   Tune with hemi.intensity and sun.intensity.
8. rocks.js: added makeWall() (above init) and a corridor loop in init() (above the small-rocks section). Builds pairs of huge uneven cliff walls (30-55 m, layered ledges, flat-shaded, solid) with a curving walkable path between them. Placement only avoids the camp, the Team B base, resource sites, settlements and roads (loosened after only 1 corridor was made).
   Each corridor logs its x/z to the console. The boulder and small-rock shapes are unchanged.
2/8.rocks.js: makeVariant(scene, seed, sub) now builds low-poly angular rocks (sub = icosphere detail, 3 for boulders and small rocks, 2 for big wall pieces) and stores rockW and rockD. 
 makeWall() builds each cliff wall from 2 rows × 4 tiers of stacked big angular rocks (bigVariants), sunk 40% under the lowest ground, merged into one solid collidable mesh. Corridor loop in init() places 3+ paths (logged to console). If round rocks remain, they come from scatter.js (not shared yet).
9. scatter.js: makeShrub() replaced. The shrub was a flat-shaded sphere (this was the "round rocks" the player saw). It is now a spiky dry bush made of 13 leaning sticks plus a low angular clump. scatter.js has no rock kind in kinds, and makeRock() there is unused.

10. buildings.js: the front sand mound (end of make(), "sand piled against the walls") now sits beside the doorway instead of in front of it, so the entrance is not blocked.
11. buildings.js: roof coping and drain spouts on flat roofs, one-floor houses now get a parapet (0.45), wooden roof beams on adobe houses (kept clear of the door), and trim paint is sun-faded (faded colour in make(), above "const groups").
12. buildings.js: windows now have a cross-bar on glazed panes and (40%) curtains pulled to both sides (new COL.cloth under COL; new block at the end of the window branch in frame() inside wall()).
13. buildings.js: gable roofs (types 4 and 7) now have corrugation ribs, ridge cap, patched/rusty sheets and 7-step gable ends (replaced the gable block in make(); new COL.sheet and COL.rustp under COL).

bike.js drive(): collision step now ignores bad (NaN) positions from moveWithCollisions so the bike can't freeze after a crash.
settlements.js init(): crates and barrels around buildings disabled (loop changed to k < 0).
zone-teamA.js init(): placeholder tents, crates, barrels and rocks commented out (buildings, trees and gun spots kept).
zone-teamA.js init(): new armyTent(x, z, yaw) draws canvas army tents (ridge pole, door frame, ropes, stakes) at 5 spots; the old cone tents stay unused.
index.html: minimap.js and bike-terrain.js now load before main.js; main.js modules list: "minimap" added (M = full map).
bots.js buildTemplates(): bots rebuilt with rounded tapered limbs, camo, plate carrier, backpack, goggles/helmet/headset and a detailed rifle (same 3 merged meshes uni/gear/head, hit detection unchanged).
bots.js: bots are now rigged: 10 meshes each (body, head, 2 thighs, 2 shins, 2 arms (upper and forearm), rifle); animate() drives leg swing with knee bend, hip bob, forward lean when running, and two-bone IK arms (rifle carried low and left arm swinging on patrol, both hands on the rifle in combat and search).
teams.js v2: Game.teams.role = "A" (20 players) or "B" (5 players), chosen randomly each round (CHANCE_B at the top of the file). Spawn point and bots do not use it yet.
player.js v3: spawnPoint() puts you at the Team A camp or the Team B base depending on Game.teams.role; used by enter() (first time) and respawn().
bots.js v2: both teams are bots (Team A blue, 20 minus you if you are A; Team B red, 5 minus you if you are B). Each bot picks the nearest visible enemy (bot or you) with its own brain: patrol, combat, search. Team A sweeps from its camp toward the Team B base. Gunfire wakes only the enemies of whoever fired (noise(pos, radius, team)). You cannot hurt your own team. Bots rebuild when Game.teams.role changes.
player.js v4: when you die, Game.teams.eliminate(your role) is called and you stay down until the round restarts (teams.js calls player.respawn()).
bots.js v3: speeds WALK 2.6 / RUN 6.0 m/s. Each bot has a role (rusher 50%, flanker 30%, holder 20%) and a stance (stand / crouch / prone) that follows distance to the enemy. Prone = better aim, crouch = slower, running = worse aim. Team A patrols at run speed toward the Team B base.
bots.js v4: about 40% of bots are drivers. A driver on patrol runs to the nearest free bike (within 250 m), sits on it (mountBot) and drives toward the enemy base (rideStep, uses Game.bike.botDrive). It gets off (leaveBike) when an enemy is within 90 m, when hit, when 45 m from the base, or when stuck for 2 s. Bikes are reset by respawnAll().
- tacticalController.js — Game.TacticalCharacterController: loads a .glb soldier (Idle/Walk/Run), camera-relative WASD + Shift sprint with momentum, gravity + moveWithCollisions (optional heightAt terrain), weight-blended animations with speed-matched speedRatio, slerp turning, spine lean + aim twist. Standalone (not wired into player.js yet); all tuning in DEFAULTS at the top.
Bike: bike.js v2: drive() is split into driveBike(b, dt, keys, isPlayer) so bots can drive with botDrive(); nearest() skips bikes that are ridden or reserved (b.botRider); release(b) frees a bike.
- Bot model (bots.js buildTemplates): full-body tactical suit, balaclava, helmet, tinted full-face visor, respirator, plate carrier, knee/elbow pads. - Bot movement (bots.js animate/blockedAhead/jump/update end): real crouch (squat-walk, kneel when still), prone lying flat with crawl, jump with tucked knees + landing, vaults low cover, rushers hop in combat. - Bot brain (bots.js squadGoal/pickWaypoint/findCover/share + update): squads of 4 plan their own goals (Team A pushes in hops, Team B defends overwatch spots, both hunt last known enemy), team callouts send flankers around, hurt bots take cover and heal, crouch-scan while holding. Bot upgrade Steps 1-3 done.
## Planned next steps (not done yet)
- buildings: window recesses with glass and curtains, or a better roof
- rocks: more size variety between small and big rocks
- fparms/weapons: scope or rail details, finer metal look

## Notes
- fparms.js has a stray line `function kick() { kickV = 1; kick}`. It works but looks like a typo.
  I have not changed it because it is a working system.
- Tuning values for the viewmodel: press T in game.

## File guide (what each file does)
- bike.js: drivable dirt bike built from code (about 20,000 vertices, 8 meshes). B to mount or dismount, W/S gas and brake, A/D steer, Space rear brake, Shift turbo. Has moving parts (steering, fork, swingarm, wheels), a first-person rider (hands on grips, legs on the pegs), dust, engine sound and a speed HUD. 4 bikes per match, 2 per side (config bikes.perSide).
- bike-terrain.js: used by bike.js. Keeps the bike on the visible ground mesh and stops it at cliffs steeper than CLIFF (1.15).
- bots.js: 5 Team B enemy bots made of boxes. They patrol, then fight when they see you, and search where they last saw you or heard a shot. Your shots hit through metadata.onHit (head does double damage). They shoot with tracers and hit chance drops with distance. Game.bots.noise() wakes nearby bots. The model is a placeholder.
- world.js: the map. heightAt/slopeAt/canyonZ for the terrain, rolling hills, dunes, canyon, mountain and mesas, flat zones, sky, fog, lights, sand textures, ground colours. 
- config.js: all tweakable numbers (map size, teams, bikes, places, quality).
- scatter.js: fills the desert with thin-instance shrubs, cacti and dead trees (no rocks). Counts and sizes are in the kinds list.