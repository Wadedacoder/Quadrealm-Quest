const test = require("node:test");
const assert = require("node:assert/strict");
const Rules = require("../rules.js");
const Guide = require("../guide.js");

const mk = (o={}) => { const S = { players:[["archer","knight","cleric"],["samurai","gambler","berserker"]].map((charIds,i)=>Rules.createPlayer({ name:`Player ${i+1}`, color:"#fff", charIds })),
  deck:Rules.buildDeck(), discard:[], current:0, phase:"Move", log:[], ...o }; S.players[0].movedThisTurn = S.phase!=="Move"; return S; };

test("before rolling, the step is to move", () => {
  const g = Guide.turnGuide(mk()); assert.equal(g.step, 0); assert.match(g.title, /roll/i);
});
test("event cards are only mentioned when the player holds one", () => {
  const S = mk(); assert.doesNotMatch(Guide.turnGuide(S).detail, /event card/);
  S.players[0].hand = ["Arrow Rain"]; assert.match(Guide.turnGuide(S).detail, /event card/);
});
test("a lane choice names the realm", () => {
  const g = Guide.turnGuide(mk(), { realm:"Mountain" }); assert.equal(g.step, 0); assert.match(g.title, /lane.*Mountain/);
});
test("after moving, the step is one action", () => {
  const g = Guide.turnGuide(mk({ phase:"Main" })); assert.equal(g.step, 1); assert.match(g.title, /attack or switch/i); assert.equal(g.moveSkipped, false);
});
test("a turn without movement marks the move as skipped", () => {
  const S = mk({ phase:"Main" }); S.players[0].movedThisTurn = false; assert.equal(Guide.turnGuide(S).moveSkipped, true);
});
test("after the action, the step is to end the turn, naming who is next", () => {
  const g = Guide.turnGuide(mk({ phase:"After" })); assert.equal(g.step, 2); assert.match(g.detail, /Player 2/);
});
test("the next player skips anyone who is out", () => {
  const S = mk({ phase:"After" }); S.players.push(Rules.createPlayer({ name:"Player 3", color:"#fff", charIds:["titan","knight","cleric"] }));
  S.players[1].hp = 0; assert.match(Guide.turnGuide(S).detail, /Player 3/);
});
test("a bonus attack is offered before ending the turn", () => {
  const S = mk({ phase:"After" }); S.players[0].bonusAttack = true; const g = Guide.turnGuide(S); assert.equal(g.step, 1); assert.match(g.title, /again for free/);
});
test("a finished game names the winner and has no step", () => {
  const g = Guide.turnGuide(mk({ winner:1 })); assert.equal(g.step, null); assert.match(g.title, /Player 2 wins/);
});
test("blocked sections say why, and usable ones say nothing", () => {
  assert.match(Guide.blocked(mk()).action, /move/i); assert.match(Guide.blocked(mk()).cards, /move/i);
  assert.deepEqual(Guide.blocked(mk({ phase:"Main" })), { action:null, cards:null });
  assert.match(Guide.blocked(mk({ phase:"After" })).action, /used/);
  const S = mk({ phase:"After" }); S.players[0].bonusAttack = true; assert.equal(Guide.blocked(S).action, null);
});
test("an unanswered choice blocks everything else", () => {
  const b = Guide.blocked(mk({ phase:"Main" }), true); assert.match(b.action, /choice/); assert.match(b.cards, /choice/);
});
test("just happened: lines since the last action, without markers", () => {
  assert.deepEqual(Guide.justHappened(["a","[action] Roll","b","[choice] x","  → c"]), ["b","→ c"]);
  assert.deepEqual(Guide.justHappened(["a"]), ["a"]);
  assert.deepEqual(Guide.justHappened(["[action] Roll","b","[undo] Roll"]), []);
  assert.deepEqual(Guide.justHappened(undefined), []);
});
test("lane preview matches where the rules really put the piece", () => {
  for(const entrance of Object.keys(Rules.SPACES).filter(id => Rules.nextOptions(id).length>1)) for(let n=1;n<=6;n++) for(const energy of [-1,0,1]){
    const S = mk(), p = S.players[0]; p.pos = entrance; p.energy = 2; let seen;
    Rules.moveForward(S, p, n, { chooseLane(choices, _t, left){ const c = choices.find(o=>o.energy===energy); seen = Guide.landing(c.to, left); return c; } });
    assert.equal(seen, p.pos);
  }
});
test("lane preview gives up when another lane choice comes first", () => {
  const entrance = Object.keys(Rules.SPACES).find(id => Rules.nextOptions(id).length>1);
  assert.equal(Guide.landing(Rules.nextOptions(entrance)[0].to, 12), null);
});
