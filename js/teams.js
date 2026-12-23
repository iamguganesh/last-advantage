/* teams.js — TEAMS AND MATCH RULES (version 2).
   Keeps count of who is alive on each team (shown in the HUD) and decides the round.
   YOUR ROLE: at the start of every round you are put randomly on Team A (20 players) or Team B (5 players). Game.teams.role is "A" or "B".
   Team A wins when every Team B player is eliminated. Team B wins when every Team A player is eliminated.
   A few seconds after a win, a new round starts automatically (new random role, fresh bots, guns put back).
   Game.teams.eliminate("A" | "B") is called when someone dies.
   The shared room host takes Team B and operates the aircraft. */
Game.teams = (function () {
  const CHANCE_B = 0.5;                       // chance that you are on the small Team B (0.5 = half of the rounds)
  const alive = { A: 20, B: 5 };
  const api = { role: "A" };
  let over = false, restartT = 0, lastA = -1, lastB = -1;

  function pickRole() {
    api.role = (Game.room || Math.random() < CHANCE_B) ? "B" : "A";
    console.log("[Last Advantage] you are on Team " + api.role + (api.role === "A" ? " (20 players)" : " (5 players)"));
  }

  function init() {
    const c = Game.config;
    alive.A = c.teamA.players; alive.B = c.teamB.players;
    pickRole();
  }

  function eliminate(team) {
    alive[team] = Math.max(0, alive[team] - 1);
    if (over) return;
    if (team === "B" && alive.B === 0) win("A");
    else if (team === "A" && alive.A === 0) win("B");
  }

  function win(team) {
    over = true; restartT = 8;
    if (Game.ui) Game.ui.banner(team === api.role ? "VICTORY" : "DEFEAT", 6);
  }

  function restart() {
    const c = Game.config;
    alive.A = c.teamA.players; alive.B = c.teamB.players; over = false;
    pickRole();
    Game.network.restart();
    Game.aircraft.reset();
    Game.destruction.reset();
    if(Game.bike.riding)Game.bike.dismount();
    if (Game.bots) Game.bots.respawnAll();
    Game.resources.reset();
    Game.objects.reset();
    if (Game.player) Game.player.respawn();
    if (Game.ui) Game.ui.toast("New round - you are on Team " + api.role, 3);
  }

  function update(dt) {
    if(Game.network.guest)return;
    if (over) { restartT -= dt; if (restartT <= 0) restart(); }
    if ((alive.A !== lastA || alive.B !== lastB) && Game.ui) { lastA = alive.A; lastB = alive.B; Game.ui.setTeamInfo(alive.A, alive.B); }
  }

  api.init = init; api.update = update; api.eliminate = eliminate; api.restart = restart; api.alive = alive;
  return api;
})();