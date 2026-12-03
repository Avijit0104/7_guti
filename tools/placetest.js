// Headless check of the place timer: a stone is only set after its carrier has stayed in the base circle
// for placeTime(i) seconds; stepping out drains the progress, being hit resets it, GRAB there does nothing.
// Run with:  node tools/placetest.js
import { Sim } from '../js/sim.js';
import { C, placeTime } from '../js/config.js';

const sim = new Sim({ teamSize: 2 });
sim.startMatch();
// skip the throw: knock the whole stack over by hand
sim.ball.prevVel.set(0, 0, -25); sim.hitIdx = 0; sim._scatter();
const me = sim.players.find((p) => p.team === sim.attackTeam);
me.bot = false;
for (const p of sim.players) if (p !== me) { p.bot = false; p.x = 30 + p.id; p.z = 30; } // everyone else stands far away, idle
const dt = 1 / 60, run = (s, f) => { for (let t = 0; t < s; t += dt) { f && f(); sim.tick(dt); } };
const res = {};

run(1); // let the stones settle and the pick-up delay pass
sim.pickStone(me, 0);
me.cd = 0;
me.x = 1.0; me.z = 0.4;                // inside the circle
const T = placeTime(0);
run(T * 0.5, () => { me.x = 1.0; me.z = 0.4; });
res.halfway = { placed: sim.placed, p: +sim.placeP.toFixed(2), placer: sim.placerId === me.id };
sim.grab(me);                          // GRAB in the circle must not drop the stone
res.grabKeepsStone = me.carry === 0;
run(T * 0.1, () => { me.x = 5; me.z = 0; }); // step out for a moment
res.afterStepOut = +sim.placeP.toFixed(2);
let took = 0;
run(T * 2, () => { me.x = 1.0; me.z = 0.4; if (sim.placed === 0) took += dt; });
res.placed = sim.placed;
res.tookAfterReturn = +took.toFixed(2);

// a hit while placing drops the stone and the next try starts from zero
run(0.5);
const st1 = sim.stones[1].body.position;
me.x = st1.x; me.z = st1.z; me.cd = 0;
sim.pickStone(me, 1);
run(placeTime(1) * 0.6, () => { me.x = 1.0; me.z = 0.4; });
const before = sim.placeP;
sim.eliminate(me); run(dt);
res.hitResets = { before: +before.toFixed(2), after: sim.placeP, placer: sim.placerId, carry: me.carry, placed: sim.placed };

const ok = res.halfway.placed === 0 && res.halfway.placer && res.halfway.p > 0.45 && res.grabKeepsStone && res.afterStepOut < res.halfway.p &&
  res.afterStepOut > 0 && res.placed === 1 && res.tookAfterReturn < T && res.hitResets.after === 0 && res.hitResets.placed === 1;
console.log(res, ok ? 'PASS' : 'FAIL', `(stone 1 needs ${T}s, stone 7 needs ${placeTime(6).toFixed(1)}s)`);
process.exitCode = ok ? 0 : 1;
