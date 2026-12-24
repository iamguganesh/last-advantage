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
so the browser can load the textures. Babylon.js is bundled in libs/.

Choose a side and open VIEW MAP on the deployment screen to scout Dust
Basin. The map shows the two bases, active supply depot, roads, relief,
12 m contours and the airstrip. Each grid square spans 150 m. During play,
press M or tap MAP to check your position and the nearest available bike.

Open ARMORY before deploying to rotate the Rook rifle, Kestrel helicopter
or Shrike jet by dragging. The preview uses the game models. The title
screen uses separate generated artwork. The rifle has a detailed first-
person mesh and a lighter one for other soldiers and ground pickups.
Rebuild models/rook.glb from the project root with python tools/carbine.py.

WASD moves, Shift sprints, Space jumps, and C toggles crouch. Click to
capture the mouse. Left mouse fires or strikes at close range when out
of ammunition. Right mouse aims. F draws or holsters a rifle. E picks
up a rifle, refills at a depot, or carries and places a marked wooden
crate. B mounts or leaves a nearby bike. M opens the map. P switches
between first person and the map viewer. Phones use landscape controls
and USE for interactions. Tap WEAPON to draw or holster a rifle.

Each side has one starter bike and two at random spots. Tap BIKE to
locate the nearest free bike (green dot on the minimap, D on the full map). Within 3.6 m, tap RIDE. Steer
with the left stick, hold GAS or BOOST, and drag on the right to look.
Hold BRAKE to slow down and reverse. REAR brakes without reversing.
Tap EXIT to get off. On a keyboard use WASD, Shift and Space.

INSTALL, DOWNLOAD AND FULLSCREEN
--------------------------------
For phone installation, serve the game over HTTPS. On Android tap INSTALL
and confirm in the browser. If the prompt is unavailable, use Chrome's
Install app or Add to Home screen menu. On iPhone or iPad open in Safari,
tap Share, then Add to Home Screen. Enable Open as Web App if offered.
Localhost works for testing on the same device. A plain HTTP LAN address
does not support service workers or normal web app installation.

Launch from the new icon to request fullscreen landscape mode. Browser
tabs need user activation. The first team selection, tap on the background
or Deploy requests fullscreen on supported browsers. Use the four-corner
button to switch manually, or open the tactical map during a match.
If you exit fullscreen, the game respects that choice until the next load.

Let the first online visit finish loading. Once the service worker has
cached the assets, solo play works offline while the browser keeps the
site data. Private rooms require a network connection. The home screen
DOWNLOAD button (ZIP on smaller phones) saves a standalone solo web
folder with START.txt. Extract it and serve the folder over HTTP or HTTPS.
The full repository also includes the multiplayer server and tests.

After editing game files, run python tools/web_bundle.py to refresh
bundle.js before publishing. Deploy the entire updated web folder together.
The offline cache updates after existing game tabs close.

DISPLAY AND CONTROLS
--------------------
Open SETTINGS on the deployment screen. Auto selects the device tier.
Distance haze begins at 420 metres. Auto uses extra pixels on high-density
phone screens and limits how far the game can reduce image clarity.
Visible enemy markers are on by default. A red chevron marks an exposed
enemy within 140 metres, 210 while aiming, or 320 from an aircraft.
Up to six visible contacts are shown. The minimap displays the same
contacts within its 120 metre radius. The full map hides enemy positions.
Turn off Visible enemy markers in SETTINGS to remove both cues.

Manual presets set the maximum image size and nearby ground detail.
Low keeps contact shadows and turns off the sun shadow pass. The other
presets keep sun shadows. The game can still lower resolution if frames
take too long. These settings do not change room layout or collisions.

    Low           0.36 megapixels
    Balanced      0.66 megapixels
    High          1.20 megapixels
    Ultra         2.10 megapixels
    Cinematic     3.80 megapixels

Start with Auto. Choose Balanced if the phone gets hot or feels slow.
Higher settings can render more pixels than the screen displays.
The device still determines model complexity and shadow map size.

Look sensitivity ranges from 40 to 200 percent. Bigger action buttons
increases the size of the lower touch controls. Preferences are stored
locally where supported. Gyroscope aiming is opt-in per session and
requires device motion support, a secure context and any permissions
requested by the browser. It assists only while aiming on foot.

Use AIM or hold the right mouse button to look through the rifle sight.
Short bursts limit muzzle rise and dispersion. Crouch or use the optic
to steady the rifle. The action cycles and cases eject on each shot.
Blue bands and tan uniforms identify Team A. Red bands and olive uniforms
identify Team B. Shared rooms replicate aiming and seated riding poses.

DESERT DETAIL AND STREAMING
---------------------------
Sandbag posts provide cover at the canyon depot, airfield and summit.
Their overhead camouflage nets allow shots to pass through.
The canyon camp has canvas window covers, straps and water cans. Dry
grass and agaves grow in clusters around the camp and across open ground.
The plants and camp accessories are scenery. No trees are required.

The 1.5 km terrain uses 100 tiles of 150 m each. Distant tiles share ten
row meshes. Nearby tiles load at twice the grid resolution along each
axis, one tile per frame. Border vertices follow the distant grid.
A 42 m margin keeps tiles from reloading repeatedly at the boundary.
The extra plants load in separate 50 m cells and disappear above 85 m
of ground clearance. Low mode skips this extra layer. Auto adjusts its
radius and density to the device. The base grass layer remains available.

This streams local geometry from the map seed. Ground hit tests, distant
terrain, buildings, vehicles and the match simulation remain resident.
Textures are still loaded as shared files. Fine visual terrain can differ
slightly from the original hit-test grid on slopes.

Rendering references
* Epic Games, Bringing Nanite to Fortnite Battle Royale in Chapter 4
  https://www.unrealengine.com/en-US/tech-blog/bringing-nanite-to-fortnite-battle-royale-in-chapter-4
  The grass uses solid triangles to limit transparent overdraw.
* Epic Games, World Partition
  https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine
  Player proximity controls loading and unloading. Both systems here use
  Babylon.js and the game's own geometry.

PLAYABLE
--------
* Solo play preselects a random team. Tap Team A or Team B before your
  first deployment to change sides. Private rooms assign team slots.
  Eliminate the opposing team to win.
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
* The map includes settlements, roads, cliffs, grass, photographed sand,
  fire, dust and six dirt bikes. Soldiers use procedural meshes and joint
  animation. No separate soldier model download is required.
* Low, medium and high profiles use device hints. Rendering resolution
  adapts to sustained frame rate. See textures/CREDITS.txt for the sky,
  ground, wall, runway and cloth assets. See js/config.js for balance and graphics.

AIRCRAFT AND HEAVY WEAPONS
--------------------------
Before deploying solo, select Team B and tap VTOL JET or HELICOPTER.
The highlighted aircraft spawns at G9. The initial choice is randomized.
Rooms and automatic round restarts keep random selection. From Team B, head
west-northwest to the cyan H at G9, about 262 m from the airfield.
Reach the mountain pad and press E or USE within 12 m. Only one aircraft
spawns. A destroyed aircraft stays out until the next round.
The helicopter has moving main and tail rotors. Jet landing gear retracts
after takeoff and extends automatically near the ground. Cargo trucks and
fuel tankers are stationary scenery.

* W/S control thrust and A/D turn. Use Space to climb and Ctrl to descend.
  On phones use the stick and tap CLIMB or DOWN. Tap the same button
  again to level out. Drag or move the mouse to aim independently.
  Lift straight up with Space or CLIMB. Apply forward thrust after
  clearing the pad. The jet transitions from vertical thrust to wing
  lift between 24 and 44 m/s. Brake with S or pull the stick back to
  slow to a hover, then descend gently over clear, level ground.
  Helicopters need a moment to spin up. They can hover and reverse, and
  they drift as they slow down. Allow room to stop before landing.
  Both aircraft maintain world altitude over changing terrain. Watch for
  rising ground and buildings. The HUD shows ground clearance and speed.
  Hard landings damage the airframe. Exit with E or USE after touchdown
  below 9 m/s.
* Left mouse or FIRE operates the cannon. Aim at a visible target within
  550 m until the lock tone. R or MISSILE launches. Firing early uses
  free aim. A miss consumes the missile. The helicopter has 3 missiles
  and 140 rounds. The jet has 2 missiles and 90 rounds. No refills.
* On Team A, a single-use launcher lies about 4 m west of the gold-banded
  supply box at R. Use E or USE to take it. Fire with R or MISSILE.
  This stock is separate from the 25 supply kits. A direct hit destroys
  the aircraft. In solo games a Team B bot flies against a Team A player.
  Against a human pilot, Team A bots can collect and use the launcher.
* Explosions accumulate damage on wall and slab panels within 6 m.
  Concrete withstands more damage than adobe. When pieces lose their
  load path to the ground, they collapse, including sections outside
  the initial blast. Foundations and terrain remain intact. Debris
  settles and fades. A new round restores structures and inventories.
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
ends the room. The host assigns free bikes to guests. Each rider simulates
their own movement and shares the bike pose via the host.

LIMITS AND PLAYTESTING
----------------------
Use trusted participants. The relay accepts guest movement and has no
accounts, anti-cheat or dedicated authoritative simulation. Do not expose
it as a public competitive service. Flight uses simplified aerodynamics,
a soft ceiling, edge steering and landing assistance. Building impacts
check the fuselage center path. Wings and rotors have no separate impact
model. Structural support uses a connectivity approximation. Rubble is
visual and cannot trap players or provide new collision cover.

Mobile devices use lower-detail soldiers, distance-based mesh culling
and adaptive resolution with a pixel budget. Buildings retain their
collision geometry. Rotate the phone to landscape before deploying.

CHECKS
------
Run from the project directory with Node and Chromium. Browser tests need
Playwright. Set CHROME if the executable is outside /usr/bin/chromium.

    node tests/flight.cjs
    node tests/structure.cjs
    node tests/quality.cjs
    node tests/chunks.cjs

With python -m http.server 8090 running in another terminal

    node tests/smoke.cjs
    node tests/summit.cjs
    node tests/stride.cjs
    node tests/visibility.cjs
    node tests/mobile.cjs
    node tests/install.cjs  (also needs unzip)

With python server.py running on port 8091

    node tests/room.cjs
    node tests/full-room.cjs

The full-room test opens 25 isolated Chromium clients using Babylon's
NullEngine. Allow several minutes and ample RAM. The test checks slots,
team sizes, overflow rejection, movement, replicated structural damage,
round reset and disconnect handling. The emulated mobile check uses a
fixed camera and counts active meshes and indices. It checks all five
manual presets, sensitivity, large buttons, sight alignment, recoil and simultaneous
steering and throttle, braking, reversing, boost, exit and flight controls.
For production testing measure FPS, temperature and network latency on real phones and networks.
