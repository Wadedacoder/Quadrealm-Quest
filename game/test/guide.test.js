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

/* ---- Attack preview ---- */
const spot = (realm) => Object.values(Rules.SPACES).find(s => s.realm===realm && !s.text).id;
const fight = (id, realm, o={}) => { const fill = ["knight","samurai","cleric"].filter(x=>x!==id).slice(0,2);
  const S = mk({ phase:"Main", ...o }); S.players = [[id,...fill],["archer","gambler","berserker"],["samurai","ballista","titan"]].map((charIds,i)=>Rules.createPlayer({ name:`Player ${i+1}`, color:"#fff", charIds }));
  S.players.forEach(p => { p.energy = 9; p.hp -= 10; p.pos = "7,0"; }); if(realm) S.players[0].pos = spot(realm); return S; };
test("the preview is what the attack really does, for every character, attack, realm and target", () => {
  for(const c of Rules.ROSTER) for(const realm of [null,"Mountain","Forest","Volcano","Hot Spring"]) for(const ai of [0,1,2]) for(const target of [1,2]){
    const S = fight(c.id, realm), before = S.players.map(p=>p.hp), frozen = JSON.stringify(S), shown = Guide.preview(S, ai, target);
    assert.equal(JSON.stringify(S), frozen, "a preview changes nothing");
    if(c.attacks[ai].needsRoll){ assert.equal(shown.random, true); continue; }
    Rules.attackFlow(S, ai, { roll:()=>4, choosePlayer:pis=>pis.includes(target)?target:pis[0], confirm:()=>false });
    assert.deepEqual(shown.change, S.players.map((p,i)=>p.hp-before[i]), `${c.name} ${ai} in ${realm}`);
  }
});
test("the preview counts supports and cards, and stops at 0 HP", () => {
  const S = fight("knight", null); S.players[0].supports = ["The Titan's Gauntlet"]; assert.equal(Guide.preview(S, 0, 1).change[1], -3);
  Rules.addEffect(S.players[1], { card:"Armour of Thorns", until:"nextTurn" }); assert.equal(Guide.preview(S, 0, 1).change[0], -1);
  S.players[1].hp = 1; assert.equal(Guide.preview(S, 0, 1).change[1], -1);
});
test("no preview for an attack that can't be paid for", () => {
  const S = fight("knight", null); S.players[0].energy = 0; assert.equal(Guide.preview(S, 2, 1), null);
});
test("reasons name the realm effect behind a changed attack", () => {
  const why = (id, realm, ai, set=()=>{}) => { const S = fight(id, realm); set(S); return Guide.reasons(S, ai, 1).map(r=>r.text).join("|"); };
  assert.match(why("archer","Mountain",1), /\+1 Eagle's View/); assert.equal(why("archer","Mountain",0), "");
  assert.match(why("knight","Volcano",0), /\+2 Heated Edge/); assert.match(why("cleric","Volcano",2), /Molten Power/); assert.equal(why("cleric","Volcano",0), "");
  assert.match(why("cleric","Hot Spring",2), /\+1 Rejuvenating Waters/); assert.match(why("berserker","Hot Spring",1), /no self-damage/);
  assert.match(why("berserker","Mountain",0), /free Shrug it Off/);
  assert.match(why("knight",null,0,S=>{ S.players[1].pos = spot("Forest"); }), /−2 Player 2's Natural Cover/);
  assert.equal(why("tactician","Mountain",0), "");
});

/* ---- Playing cards ---- */
test("a card says why it can't be played, or nothing when it can", () => {
  const S = mk(); S.players[0].hand = ["Critical Hit","Medic's Touch","Arrow Rain"];
  assert.match(Guide.cardBlocked(S, "Critical Hit"), /after you move/); assert.equal(Guide.cardBlocked(S, "Medic's Touch"), null);
  S.phase = "Main"; assert.equal(Guide.cardBlocked(S, "Critical Hit"), null);
  S.players[0].supports = ["Soul Battery","Veilpiercer"]; assert.match(Guide.cardBlocked(S, "Critical Hit"), /slots are full/);
  S.phase = "After"; S.players[0].supports = []; assert.match(Guide.cardBlocked(S, "Critical Hit"), /before your action/); assert.equal(Guide.cardBlocked(S, "Medic's Touch"), null);
  S.winner = 0; assert.match(Guide.cardBlocked(S, "Medic's Touch"), /over/);
});
