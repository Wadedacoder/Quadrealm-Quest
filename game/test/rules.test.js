const test = require("node:test");
const assert = require("node:assert/strict");
const Rules = require("../rules.js");

/* ---- Helpers ---- */
const mkGame = (charIdsPerPlayer, overrides={}) => ({ version:Rules.SAVE_VERSION,
  players: charIdsPerPlayer.map((charIds, i) => Rules.createPlayer({ name:`P${i+1}`, color:"#fff", charIds, activeIdx:0 })),
  deck: Rules.buildDeck(), discard: [], current: 0, phase: "Main", log: [], ...overrides });
// Scripted player: answers come from picks/rolls/confirms in order; prompts are recorded in asked.
const stubUi = ({ picks=[], rolls=[], confirms=[] }={}) => { const ui = { asked:[], rollCount:0,
  roll(){ ui.rollCount++; return rolls.length ? rolls.shift() : 1; },
  confirm(t){ ui.asked.push(t); return confirms.length ? confirms.shift() : false; },
  choosePlayer(pis, t){ ui.asked.push(t); return picks.length ? picks.shift() : pis[0]; },
  chooseLane(choices, t){ ui.asked.push(t); return picks.length ? picks.shift() : choices[0]; },
  chooseCard(hand, t){ ui.asked.push(t); return picks.length ? picks.shift() : 0; },
  chooseChar(p, t){ ui.asked.push(t); return picks.length ? picks.shift() : null; } };
  return ui; };

test("typeOf uses the rulebook's names", () => {
  const want = { archer:"Long Range", ballista:"Long Range", knight:"Close Range", samurai:"Close Range",
    cleric:"Mage", necromancer:"Mage", berserker:"Brute", titan:"Brute", gambler:"Wildcard", tactician:"Wildcard" };
  for (const r of Rules.ROSTER) assert.equal(Rules.typeOf(r.id), want[r.id], r.id);
  assert.equal(Rules.ROSTER.length, 10);
});
test("roster HP matches the printed cards", () => {
  const hp = Object.fromEntries(Rules.ROSTER.map(r => [r.id, r.hp]));
  assert.deepEqual(hp, { archer:20, ballista:20, knight:25, samurai:25, cleric:15, necromancer:15, berserker:30, titan:30, gambler:25, tactician:25 });
});
test("deck has one copy of every card", () => {
  assert.equal(Rules.buildDeck().length, Rules.CARD_POOL.length);
});

const pl = (ids, pos, active=0) => { const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:ids, activeIdx:active }); p.pos = pos; return p; };
const CD = (attacker, defender, o) => Rules.combatDamage({ base:4, attacker, defender, kind:"skill", isArea:false, ...o });
const none = ["knight","cleric","titan"];
test("realm effects read the active character only", () => {
  assert.equal(CD(pl(["samurai","cleric","titan"],"4,14"), pl(none,"7,0")), 6);
  assert.equal(CD(pl(["samurai","cleric","titan"],"4,14",1), pl(none,"7,0")), 4);
});
test("Eagle's View is for area attacks; every target gets it", () => {
  const a = pl(["ballista","cleric","titan"],"10,1");
  assert.equal(CD(a, pl(none,"7,0"), { isArea:true }), 5); assert.equal(CD(a, pl(none,"7,0")), 4);
});
test("Natural Cover takes 2 off, only for an active Long Range in Forest", () => {
  assert.equal(CD(pl(none,"7,0"), pl(["ballista","cleric","titan"],"15,10")), 2);
  assert.equal(CD(pl(none,"7,0"), pl(["ballista","cleric","titan"],"15,10",1)), 4);
});
test("the floor applies only at the end", () => {
  const a = pl(none,"11,13"), d = pl(["archer","cleric","titan"],"15,10");
  assert.equal(CD(a, d, { base:2, kind:"basic" }), 1);
  assert.equal(CD(a, d, { base:0, kind:"basic" }), 0);
});
test("bonuses add to a 0-damage attack: 0 with +2 deals 2", () => {
  const a = pl(none,"7,0"); a.nextAttackBonus = 2;
  assert.equal(CD(a, pl(none,"7,0"), { base:0, kind:"basic" }), 2);
});
test("All or Nothing on an even roll picks up a +1 damage space", () => {
  const S = game(["gambler","cleric","titan"],["archer","knight","berserker"]); const [p,d] = S.players; p.pos = "1,4";
  Rules.attackFlow(S, 0, stubUi({ rolls:[2] })); assert.equal(d.maxHp - d.hp, 1);
});
test("Apocalyptic Slam with no energy picks up a +1 damage space", () => {
  const S = game(["titan","cleric","knight"],["archer","gambler","berserker"]); const [p,d] = S.players; p.pos = "1,4"; p.energy = 0;
  Rules.attackFlow(S, 2, stubUi({})); assert.equal(d.maxHp - d.hp, 1);
});
test("bonuses stack in order", () => {
  const a = pl(["samurai","cleric","titan"],"4,12"); a.supports = ["The Titan's Gauntlet"];
  assert.equal(CD(a, pl(none,"7,0"), { kind:"basic", base:2 }), 6);
});
test("a next-attack bonus from a card is added", () => {
  const a = pl(none,"7,0"); a.nextAttackBonus = 2; assert.equal(CD(a, pl(none,"7,0")), 6);
});
test("Wildcards are never affected", () => {
  assert.equal(CD(pl(["gambler","cleric","titan"],"4,14"), pl(["tactician","cleric","titan"],"15,10")), 4);
});
test("Unyielding Fury needs an active Brute in Hot Spring", () => {
  const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:["titan","knight","cleric"], activeIdx:0 });
  p.pos = "0,5"; Rules.selfDamage(p, 3); assert.equal(p.hp, p.maxHp);
  p.activeIdx = 1; Rules.selfDamage(p, 3); assert.equal(p.hp, p.maxHp - 3);
});
test("healing stops at starting HP; +1 only for an active Mage in Hot Spring", () => {
  const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:["cleric","knight","titan"], activeIdx:0 });
  p.hp = 60; p.pos = "0,5"; assert.equal(Rules.heal(p, 2), 3); assert.equal(p.hp, 63);
  p.activeIdx = 1; p.hp = 69; assert.equal(Rules.heal(p, 5), 1); assert.equal(p.hp, 70);
});
test("Forager's Resilience needs an active Close Range in Forest", () => {
  const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:["knight","samurai","titan"], activeIdx:0 });
  p.pos = "15,10"; assert.equal(Rules.startRegen(p), 2);
  p.activeIdx = 2; assert.equal(Rules.startRegen(p), 0);
});
test("Strategic Reserve counts distinct types, not ids", () => {
  const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:["knight","samurai","titan"], activeIdx:0 });
  assert.equal(Rules.distinctTypes(p), 2);
});

test("createPlayer pools HP on the player", () => {
  const p = Rules.createPlayer({ name:"P", color:"#fff", charIds:["knight","cleric","titan"], activeIdx:1 });
  assert.equal(p.hp, 70); assert.equal(p.maxHp, 70); assert.equal(Rules.activeChar(p).id, "cleric"); assert.equal(Rules.activeType(p), "Mage");
  assert.equal(p.pos, Rules.START_SPACE); assert.equal(p.energy, 0); assert.deepEqual(p.hand, []); assert.deepEqual(p.effects, []);
  assert.equal("curHp" in p.chars[0], false); assert.equal("alive" in p.chars[0], false);
});
test("isCompatibleSave rejects older versions and garbage", () => {
  assert.equal(Rules.SAVE_VERSION, 4);
  assert.equal(Rules.isCompatibleSave({ version:4, players:[] }), true);
  assert.equal(Rules.isCompatibleSave({ version:3, players:[] }), false);
  assert.equal(Rules.isCompatibleSave(null), false);
  assert.equal(Rules.isCompatibleSave({ version:4 }), false);
});
test("opponents skips the current player and eliminated players", () => {
  const S = mkGame([["knight","cleric","titan"],["archer","gambler","berserker"],["samurai","ballista","tactician"],["knight","cleric","titan"]]);
  S.players[1].hp = 0;
  assert.deepEqual(Rules.opponents(S, 0), [2,3]); assert.deepEqual(Rules.opponents(S, 3), [0,2]);
  assert.equal(Rules.isOut(S.players[1]), true); assert.equal(Rules.isOut(S.players[0]), false);
});
test("drawing with no cards left, or a full hand, is safe", () => {
  const S = mkGame([["knight","cleric","titan"],["archer","gambler","berserker"]]);
  S.deck = []; S.discard = []; Rules.drawCards(S, S.players[0], 2); assert.equal(S.players[0].hand.length, 0);
  S.deck = ["a","b"]; S.players[0].hand = ["1","2","3","4","5","6"];
  Rules.drawCards(S, S.players[0], 1); assert.equal(S.players[0].hand.length, 6); assert.equal(S.deck.length, 2);
});
test("every type card is tagged with a rulebook type", () => {
  assert.equal(Rules.cardByName("Mana Overflow").cls, "Mage"); assert.equal(Rules.cardByName("Arrow Rain").cls, "Long Range");
  assert.equal(Rules.cardByName("Quick Draw").cls, "Long Range"); assert.equal(Rules.cardByName("Blade Dance").cls, "Close Range");
  assert.equal(Rules.cardByName("Adrenaline Rush").cls, "Brute");
  for (const c of Rules.CARDS) if (c.cls) assert.ok(["Long Range","Close Range","Mage","Brute"].includes(c.cls), c.name);
});

/* ---- Board model ---- */
const walk = (laneIdx) => { let id = Rules.START_SPACE, n = 0;
  do { const o = Rules.nextOptions(id); id = (o.length > 1 ? o[laneIdx] : o[0]).to; n++; } while (id !== Rules.START_SPACE && n < 100);
  return n; };
test("board has 4 four-space corridors and 4 realms of 6+5+6 lanes", () => {
  assert.equal(Object.keys(Rules.SPACES).length, 4*4 + 4*17);
  for (const id of ["9,0","15,9","6,15","0,6"]) { assert.equal(Rules.realmOf(id), null); assert.equal(Rules.SPACES[id].text, null); }
});
test("start is Embark, with no realm", () => {
  assert.equal(Rules.START_SPACE, "6,0");
  assert.equal(Rules.SPACES["6,0"].text, "Embark");
  assert.equal(Rules.realmOf("6,0"), null);
});
test("the loop is 36 spaces by middle lanes and 40 by outer lanes", () => {
  assert.equal(walk(1), 36); assert.equal(walk(0), 40); assert.equal(walk(2), 40);
});
test("outer lane costs 1, inner gives 1", () => {
  assert.deepEqual(Rules.nextOptions("9,0").map(o => [o.to, o.energy]), [["10,0",-1],["10,1",0],["9,1",1]]);
  assert.deepEqual(Rules.nextOptions("8,0").map(o => o.to), ["9,0"]);
  assert.deepEqual(Rules.nextOptions("15,5").map(o => o.to), ["15,6"]);
});
test("lane splits for every realm", () => {
  assert.deepEqual(Rules.nextOptions("15,9").map(o => o.to), ["15,10","14,10","14,9"]);
  assert.deepEqual(Rules.nextOptions("6,15").map(o => o.to), ["5,15","5,14","6,14"]);
  assert.deepEqual(Rules.nextOptions("0,6").map(o => o.to), ["0,5","1,5","1,6"]);
  assert.deepEqual(Rules.nextOptions("5,1").map(o => o.to), ["6,0"]);
});
test("realmOf follows the space colour", () => {
  assert.equal(Rules.realmOf("10,0"), "Mountain"); assert.equal(Rules.realmOf("12,13"), "Forest");
  assert.equal(Rules.realmOf("3,13"), "Volcano"); assert.equal(Rules.realmOf("0,5"), "Hot Spring");
  assert.equal(Rules.realmOf("15,7"), null);
});
test("prevSpace steps back along the path; from a realm exit it uses the middle lane", () => {
  assert.equal(Rules.prevSpace("10,0"), "9,0"); assert.equal(Rules.prevSpace("11,1"), "10,0");
  assert.equal(Rules.prevSpace("15,6"), "14,5"); assert.equal(Rules.prevSpace("6,0"), "5,1");
});
test("space texts match the board", () => {
  const t = id => Rules.SPACES[id].text;
  assert.equal(t("12,13"), "Attack costs 1 less energy"); assert.equal(t("15,5"), "Next Event Card Effect Doubled");
  assert.equal(t("4,3"), "Move back 1 space"); assert.equal(t("10,1"), null); assert.equal(t("7,0"), null);
});
const PASSIVE = ["Embark","Attack deals +1 damage","Basic Attack +1 Damage","Skill +1 Damage","Ultimate +1 Damage","Attack costs 1 less energy","Next Event Card Effect Doubled"];
test("every one-off space has an effect, and passive spaces have none", () => {
  for (const s of Object.values(Rules.SPACES)) if (s.text) assert.equal(!!Rules.SPACE_EFFECTS[s.text], !PASSIVE.includes(s.text), s.text);
});
const two = () => mkGame([["knight","cleric","titan"],["archer","gambler","berserker"]]);
test("outer lane is not offered at 0 energy; cancel takes the middle lane", () => {
  const S = two(), p = S.players[0];
  p.pos = "9,0"; p.energy = 0;
  assert.deepEqual(Rules.laneChoices(p, Rules.nextOptions("9,0")).map(o => o.energy), [0,1]);
  Rules.moveForward(S, p, 1, stubUi({ picks:[null] })); assert.equal(p.pos, "10,1"); assert.equal(p.movedThisTurn, true);
});
test("taking a lane applies its energy", () => {
  const S = two(), p = S.players[0]; p.pos = "9,0"; p.energy = 1;
  Rules.moveForward(S, p, 1, stubUi({ picks:[Rules.nextOptions("9,0")[0]] })); assert.equal(p.pos, "10,0"); assert.equal(p.energy, 0);
  p.pos = "9,0"; Rules.moveForward(S, p, 1, stubUi({ picks:[Rules.nextOptions("9,0")[2]] })); assert.equal(p.pos, "9,1"); assert.equal(p.energy, 1);
});
test("space bonuses are passive and follow the piece", () => {
  assert.equal(Rules.spaceDamageBonus("11,13", "basic"), 1); assert.equal(Rules.spaceDamageBonus("11,13", "skill"), 0);
  assert.equal(Rules.spaceDamageBonus("1,4", "ultimate"), 1); assert.equal(Rules.spaceCostCut("12,13"), 1);
  assert.equal(Rules.spaceDamageBonus("7,0", "basic"), 0); assert.equal(Rules.spaceCostCut("7,0"), 0);
});
test("the double-event space is used up once per stay", () => {
  const p = two().players[0]; p.pos = "15,5"; assert.equal(Rules.onDoubleSpace(p), true);
  p.doubleUsedAt = p.pos; assert.equal(Rules.onDoubleSpace(p), false);
  p.pos = "7,0"; assert.equal(Rules.onDoubleSpace(p), false);
});
test("leaving the double-event space makes it usable again", () => {
  const S = two(), p = S.players[0]; p.pos = "15,5"; p.doubleUsedAt = "15,5";
  Rules.moveForward(S, p, 1, stubUi({})); assert.equal(p.doubleUsedAt, null);
});
test("move back triggers the space it lands on", () => {
  const S = two(), p = S.players[0];
  p.pos = "4,3"; p.trail = ["3,4"]; p.energy = 3;
  Rules.landOn(S, p, stubUi({})); assert.equal(p.pos, "3,4"); assert.equal(p.energy, 1);
});
test("a card move does not trigger the landing space", () => {
  const S = two(), p = S.players[0];
  const hp = p.hp; p.pos = "13,5"; p.energy = 3;
  Rules.moveByCard(S, p, 1, stubUi({})); assert.equal(p.pos, "14,6"); assert.equal(p.hp, hp); assert.equal(p.energy, 3);
});
test("landing on Lose 3 Health takes 3 HP", () => {
  const S = two(), p = S.players[0]; p.pos = "14,6"; const hp = p.hp;
  Rules.landOn(S, p, stubUi({})); assert.equal(p.hp, hp - 3);
});
test("Change your character switches for free", () => {
  const S = two(), p = S.players[0];
  p.pos = "13,5"; Rules.landOn(S, p, stubUi({ picks:[2] })); assert.equal(p.activeIdx, 2); assert.equal(p.actionUsed, false);
});
test("declining Change your character keeps the active character", () => {
  const S = two(), p = S.players[0]; p.pos = "13,5"; Rules.landOn(S, p, stubUi({})); assert.equal(p.activeIdx, 0);
});
test("Discard one card lets you choose, and skips an empty hand", () => {
  const S = two(), p = S.players[0]; p.pos = "9,1"; p.hand = ["a","b"];
  Rules.landOn(S, p, stubUi({ picks:[1] })); assert.deepEqual(p.hand, ["a"]); assert.deepEqual(S.discard, ["b"]);
  p.hand = []; const ui = stubUi({}); Rules.landOn(S, p, ui); assert.equal(ui.asked.length, 0);
});
test("distance crosses lanes through shared edges", () => {
  assert.equal(Rules.distance("12,2", "12,4"), 2);
  assert.equal(Rules.distance("12,2", "12,3"), 1);
  assert.equal(Rules.distance("12,2", "12,2"), 0);
});
test("distance uses the shorter way around the loop", () => {
  assert.equal(Rules.distance("6,0", "5,1"), 1);
  assert.equal(Rules.distance("6,0", "8,0"), 2);
});
test("every lane space has a crossing neighbour", () => {
  for (const s of Object.values(Rules.SPACES)) if (s.realm) {
    const near = Object.values(Rules.SPACES).filter(o => o.realm === s.realm && o.lane !== s.lane && Rules.distance(s.id, o.id) === 1);
    assert.ok(near.length > 0, s.id);
  }
});
test("crossing edges are for counting only: movement stays in the lane", () => {
  assert.deepEqual(Rules.nextOptions("12,2").map(o => o.to), ["13,3"]);
});
test("withinRange filters opponents", () => {
  const S = mkGame([["knight","cleric","titan"],["archer","gambler","berserker"],["samurai","ballista","tactician"]]);
  S.players[0].pos = "6,0"; S.players[1].pos = "8,0"; S.players[2].pos = "15,7";
  assert.deepEqual(Rules.withinRange(S, 0, 2), [1]);
});
/* ---- Turn phases ---- */
test("a turn runs Move, Main, After", () => {
  const S = two(); Rules.startTurn(S, stubUi({})); const p = S.players[0];
  assert.equal(S.phase, "Move"); assert.deepEqual(Rules.allowed(S), { roll:true, cards:false, switchChar:false, attack:false, end:false, events:true });
  Rules.roll(S, 1, stubUi({})); assert.equal(S.phase, "Main");
  assert.deepEqual(Rules.allowed(S), { roll:false, cards:true, switchChar:true, attack:true, end:true, events:true });
  Rules.switchActive(S, 1); assert.equal(p.activeIdx, 1); assert.equal(S.phase, "After");
  assert.deepEqual(Rules.allowed(S), { roll:false, cards:false, switchChar:false, attack:false, end:true, events:true });
});
test("the start of a turn gives 1 energy and 1 card", () => {
  const S = two(), p = S.players[0]; Rules.startTurn(S, stubUi({}));
  assert.equal(p.energy, 1); assert.equal(p.hand.length, 1);
});
test("the start of a turn clears last turn's flags", () => {
  const S = two(), p = S.players[0]; Object.assign(p, { movedThisTurn:true, actionUsed:true, attackedThisTurn:true, usedBasicThisTurn:true, energySpentThisTurn:3, attackDiscount:1, nextAttackBonus:2 });
  Rules.startTurn(S, stubUi({}));
  assert.deepEqual([p.movedThisTurn, p.actionUsed, p.attackedThisTurn, p.usedBasicThisTurn, p.energySpentThisTurn, p.attackDiscount, p.nextAttackBonus], [false,false,false,false,0,0,0]);
});
test("a player who cannot move skips to Main and can end their turn", () => {
  const S = two(); S.players[0].noMoveNext = true; Rules.startTurn(S, stubUi({}));
  assert.equal(S.phase, "Main"); assert.equal(Rules.allowed(S).end, true); assert.equal(S.players[0].noMoveNext, false);
});
test("start-of-turn HP is recorded after Forager heals", () => {
  const S = mkGame([["knight","samurai","titan"],["archer","gambler","berserker"]]); const p = S.players[0];
  p.hp = 4; p.pos = "15,10"; Rules.startTurn(S, stubUi({})); assert.equal(p.startTurnHp, 6);
});
test("skipMove goes from Move to Main with no roll", () => {
  const S = two(); S.phase = "Move"; Rules.skipMove(S); assert.equal(S.phase, "Main"); assert.equal(S.players[0].movedThisTurn, false);
});
test("one roll per turn; Debug can end the turn at any time", () => {
  const S = two(); S.phase = "Main"; S.debug = true;
  assert.equal(Rules.allowed(S).roll, false); S.phase = "After"; assert.equal(Rules.allowed(S).attack, false);
  S.phase = "Move"; assert.equal(Rules.allowed(S).end, true); S.debug = false; assert.equal(Rules.allowed(S).end, false);
});
test("the history keeps every log line, in order", () => {
  const S = two(); for (let k=0;k<50;k++) Rules.say(S, `line ${k}`);
  assert.equal(S.log.length, 40); assert.equal(S.history.length, 50); assert.equal(S.history[0], "line 0");
});
test("endTurn passes clockwise, skipping players who are out", () => {
  const S = mkGame([["knight","cleric","titan"],["archer","gambler","berserker"],["samurai","ballista","tactician"]]);
  S.players[1].hp = 0; S.phase = "After"; Rules.endTurn(S, stubUi({})); assert.equal(S.current, 2); assert.equal(S.phase, "Move");
});
test("Priestess' Blessing heals 1 at end of turn", () => {
  const S = two(), p = S.players[0]; p.supports = ["Priestess' Blessing"]; p.hp = 50; Rules.endTurn(S, stubUi({})); assert.equal(p.hp, 51);
});

/* ---- Attacks ---- */
const game = (a, d, o={}) => { const S = mkGame([a,d,...(o.more||[])]); S.phase = "Main"; S.players.forEach(p => p.pos = "7,0"); return S; };
test("cancelling the target never rolls", () => {
  const S = game(["gambler","cleric","titan"],["archer","knight","berserker"],{ more:[["samurai","ballista","tactician"]] }); S.players[0].energy = 4;
  const ui = stubUi({ picks:[null], rolls:[6] });
  assert.equal(Rules.attackFlow(S, 2, ui), "cancelled"); assert.equal(ui.rollCount, 0); assert.equal(S.players[0].energy, 4); assert.equal(S.phase, "Main");
});
test("Game of Dice: cost rounds down; an unaffordable roll uses the action", () => {
  const S = game(["gambler","cleric","titan"],["archer","knight","berserker"]); const p = S.players[0], d = S.players[1];
  p.energy = 1; const hp = d.hp;
  assert.equal(Rules.attackFlow(S, 1, stubUi({ rolls:[6] })), "unaffordable");
  assert.equal(p.energy, 1); assert.equal(d.hp, hp); assert.equal(S.phase, "After");
  S.phase = "Main"; assert.equal(Rules.attackCost(p, 1, 3, false), 1);
});
test("a fixed cost that can't be paid stops before anything happens", () => {
  const S = game(["knight","cleric","titan"],["archer","gambler","berserker"]); S.players[0].energy = 1; const ui = stubUi({});
  assert.equal(Rules.attackFlow(S, 2, ui), "cancelled"); assert.equal(S.phase, "Main"); assert.equal(S.players[0].energy, 1);
});
test("attack cost: Arcane Efficiency, a card discount and the space all cut it, down to 0", () => {
  const p = pl(["knight","cleric","titan"],"12,13"); p.supports = ["Arcane Efficiency"]; p.attackDiscount = 1;
  assert.equal(Rules.attackCost(p, 1, null, false), 0); assert.equal(Rules.attackCost(p, 2, null, false), 1); assert.equal(Rules.attackCost(p, 2, null, true), 0);
});
test("splash hits other opponents in the target's realm only", () => {
  const S = game(["ballista","cleric","titan"],["knight","gambler","berserker"],{ more:[["samurai","archer","tactician"],["cleric","knight","titan"]] });
  const [p,t,same,far] = S.players; p.energy = 3; t.pos = "10,1"; same.pos = "12,3"; far.pos = "4,14";
  const [a,b,c] = [t.hp,same.hp,far.hp]; Rules.attackFlow(S, 1, stubUi({ picks:[1] }));
  assert.deepEqual([a-t.hp, b-same.hp, c-far.hp], [3,3,0]);
});
test("a target in a corridor brings no splash", () => {
  const S = game(["ballista","cleric","titan"],["knight","gambler","berserker"],{ more:[["samurai","archer","tactician"]] });
  const [p,t,o] = S.players; p.energy = 3; const h = o.hp; Rules.attackFlow(S, 1, stubUi({ picks:[1] })); assert.equal(o.hp, h); assert.equal(t.maxHp - t.hp, 3);
});
test("Piercing Spear in Mountain gives +1 to every target", () => {
  const S = game(["ballista","cleric","titan"],["knight","gambler","berserker"],{ more:[["samurai","archer","tactician"]] });
  const [p,t,o] = S.players; p.energy = 3; p.pos = "10,1"; t.pos = "11,2"; o.pos = "12,3"; const [a,b] = [t.hp,o.hp];
  Rules.attackFlow(S, 1, stubUi({ picks:[1] })); assert.deepEqual([a-t.hp, b-o.hp], [4,4]);
});
test("Spirit Drain hits every opponent, in any realm, and heals per opponent hit", () => {
  const S = game(["necromancer","knight","titan"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"],["cleric","knight","titan"]] });
  const [p,a,b,far] = S.players; p.energy = 4; p.hp = 50; p.pos = "10,1"; a.pos = "11,2"; b.pos = "12,3"; far.pos = "7,0"; const h = far.hp;
  Rules.attackFlow(S, 1, stubUi({})); assert.equal(p.hp, 56); assert.equal(h - far.hp, 2);
});
test("Spirit Drain works from a corridor", () => {
  const S = game(["necromancer","knight","titan"],["archer","gambler","berserker"]); const p = S.players[0]; p.energy = 4; p.hp = 50;
  assert.equal(Rules.attackFlow(S, 1, stubUi({})), "done"); assert.equal(p.hp, 52);
});
test("Landmine hits only opponents within 4 spaces", () => {
  const S = game(["tactician","knight","titan"],["archer","gambler","berserker"],{ more:[["samurai","ballista","cleric"]] });
  const [p,a,b] = S.players; p.energy = 3; a.pos = "4,14"; b.pos = "10,1"; const [x,y] = [a.hp,b.hp];
  Rules.attackFlow(S, 2, stubUi({})); assert.deepEqual([x-a.hp, y-b.hp], [0,5]);
});
test("Dark Resurrection heals the full 5, even if less damage was dealt", () => {
  const S = game(["necromancer","knight","titan"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 5; p.hp = 40; d.hp = 3; Rules.attackFlow(S, 2, stubUi({})); assert.equal(p.hp, 45); assert.equal(p.noMoveNext, true);
});
test("Dark Resurrection's heal is capped at starting HP", () => {
  const S = game(["necromancer","knight","titan"],["archer","gambler","berserker"]); const [p] = S.players;
  p.energy = 5; p.hp = p.maxHp - 2; Rules.attackFlow(S, 2, stubUi({})); assert.equal(p.hp, p.maxHp);
});
test("Molten Power turns an attack's healing into damage", () => {
  assert.equal(Rules.moltenDamage(5), 7); assert.equal(Rules.moltenDamage(2), 3);
  const S = game(["cleric","knight","titan"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 3; p.hp = 50; p.pos = "4,14"; const h = d.hp; Rules.attackFlow(S, 1, stubUi({}));
  assert.equal(p.hp, 50); assert.equal(h - d.hp, 6);
});
test("Potion Blast asks for a target only under Molten Power", () => {
  const S = game(["cleric","knight","titan"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 4; p.hp = 50; Rules.attackFlow(S, 2, stubUi({})); assert.equal(p.hp, 58);
  S.phase = "Main"; p.energy = 4; p.pos = "4,14"; const h = d.hp; Rules.attackFlow(S, 2, stubUi({}));
  assert.equal(h - d.hp, 12); assert.equal(p.hp, 58);
});
test("Molten Power converts a whole attack's healing in one go", () => {
  const S = game(["necromancer","knight","titan"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] }); const [p,a,b] = S.players;
  p.energy = 4; p.hp = 50; p.pos = "4,14"; a.pos = "4,13"; b.pos = "3,13"; const [x,y] = [a.hp,b.hp];
  Rules.attackFlow(S, 1, stubUi({ picks:[1] }));
  assert.equal(p.hp, 50); assert.deepEqual([x-a.hp, y-b.hp], [2+6,2]);
});
test("Relentless Assault: one free skill, new target, no retrigger", () => {
  const S = game(["berserker","knight","cleric"],["archer","gambler","titan"],{ more:[["samurai","ballista","tactician"]] });
  const [p,a,b] = S.players; p.pos = "10,1"; p.energy = 0; const [x,y,h] = [a.hp,b.hp,p.hp];
  Rules.attackFlow(S, 0, stubUi({ picks:[1,2] }));
  assert.deepEqual([x-a.hp, y-b.hp, h-p.hp], [2,4,1]); assert.equal(p.energy, 0);
});
test("Relentless Assault is skipped if the attacker died or no opponents remain", () => {
  const S = game(["titan","knight","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.pos = "10,1"; p.hp = 1; const ui = stubUi({}); Rules.attackFlow(S, 0, ui);
  assert.equal(p.hp, 0); assert.equal(d.maxHp - d.hp, 3); assert.equal(ui.asked.length, 0);
});
test("one action: the phase blocks a second attack", () => {
  const S = game(["knight","cleric","titan"],["archer","gambler","berserker"]); Rules.attackFlow(S, 0, stubUi({}));
  assert.equal(S.phase, "After"); assert.equal(Rules.allowed(S).attack, false);
  assert.equal(S.players[0].attackedThisTurn, true); assert.equal(S.players[0].usedBasicThisTurn, true);
});
test("a next-attack bonus and discount are spent by one attack", () => {
  const S = game(["knight","cleric","titan"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.nextAttackBonus = 2; p.attackDiscount = 1; p.energy = 1; Rules.attackFlow(S, 1, stubUi({}));
  assert.equal(d.maxHp - d.hp, 7); assert.equal(p.energy, 0); assert.equal(p.nextAttackBonus, 0); assert.equal(p.attackDiscount, 0);
});
test("Chaos Swap trades places with no landing, and resets the double-event space", () => {
  const S = game(["tactician","knight","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 2; p.pos = "15,5"; p.doubleUsedAt = "15,5"; d.pos = "14,6"; const h = p.hp; Rules.attackFlow(S, 1, stubUi({}));
  assert.equal(p.pos, "14,6"); assert.equal(d.pos, "15,5"); assert.equal(p.hp, h); assert.equal(p.doubleUsedAt, null);
});
test("Tracking Radar adds 4 if the target moved on their last turn", () => {
  const S = game(["ballista","knight","cleric"],["samurai","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 4; d.movedThisTurn = true; Rules.attackFlow(S, 2, stubUi({})); assert.equal(d.maxHp - d.hp, 9);
});
test("Sacrificial Rampage costs half your team HP, rounded down", () => {
  const S = game(["berserker","knight","cleric"],["samurai","gambler","titan"]); const [p] = S.players;
  p.energy = 5; p.hp = 41; Rules.attackFlow(S, 2, stubUi({})); assert.equal(p.hp, 21);
});

/* ---- Elimination and winning ---- */
const three = () => mkGame([["knight","cleric","titan"],["archer","gambler","berserker"],["samurai","ballista","tactician"]]);
test("an eliminated player's cards are discarded and they can't be targeted", () => {
  const S = three(), d = S.players[1];
  d.hand = ["x"]; d.supports = ["y"]; d.hp = 0; Rules.settle(S, { attackerPi:0, defenderPis:[1] });
  assert.deepEqual(d.hand, []); assert.deepEqual(d.supports, []); assert.ok(S.discard.includes("x") && S.discard.includes("y"));
  assert.deepEqual(Rules.opponents(S, 0), [2]); assert.equal(S.winner ?? null, null);
});
test("last player standing wins", () => {
  const S = two(); S.players[1].hp = 0;
  assert.equal(Rules.settle(S, { attackerPi:0, defenderPis:[1] }).winner, 0); assert.equal(S.winner, 0);
});
test("dying together: most energy wins, then the defender", () => {
  const S = two(); const [a,d] = S.players;
  a.hp = 0; d.hp = 0; a.energy = 2; d.energy = 1;
  assert.equal(Rules.settle(S, { attackerPi:0, defenderPis:[1] }).winner, 0);
  const T = two(); T.players.forEach(p => { p.hp = 0; p.energy = 1; });
  assert.equal(Rules.settle(T, { attackerPi:0, defenderPis:[1] }).winner, 1);
});
test("three dying together with two defenders tied: first clockwise from the attacker", () => {
  const S = three(); S.current = 1; S.players.forEach(p => { p.hp = 0; p.energy = 1; });
  assert.equal(Rules.settle(S, { attackerPi:1, defenderPis:[0,2] }).winner, 2);
});
test("Lose 3 Health can end your own turn with no more prompts", () => {
  const S = three(), p = S.players[0];
  p.hp = 3; p.pos = "10,13"; const ui = stubUi({}); Rules.landOn(S, p, ui);
  assert.equal(Rules.settle(S, { attackerPi:0, defenderPis:[] }).currentOut, true); assert.equal(ui.asked.length, 0);
});
test("dying on a landing passes the turn to the next player", () => {
  const S = three(), p = S.players[0]; S.phase = "Move"; p.pos = "13,5"; p.hp = 3;
  Rules.roll(S, 1, stubUi({})); assert.equal(p.hp, 0); assert.equal(S.current, 1); assert.equal(S.phase, "Move");
});
test("dying to your own attack passes the turn; the game ends if one is left", () => {
  const S = game(["titan","knight","cleric"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] }); const p = S.players[0];
  p.hp = 1; Rules.attackFlow(S, 0, stubUi({ picks:[1] })); assert.equal(S.current, 1); assert.equal(S.winner ?? null, null);
  const T = game(["knight","cleric","titan"],["archer","gambler","berserker"]); T.players[1].hp = 2; Rules.attackFlow(T, 0, stubUi({}));
  assert.equal(T.winner, 0); assert.deepEqual(Rules.allowed(T), { roll:false, cards:false, switchChar:false, attack:false, end:false, events:false });
});
test("a mutual kill goes to whoever has more energy after paying", () => {
  const S = game(["titan","knight","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.hp = 1; d.hp = 3; p.energy = 0; d.energy = 1; Rules.attackFlow(S, 0, stubUi({})); assert.equal(S.winner, 1);
});

/* ---- Cards ---- */
const card = (S, name, ui=stubUi({ confirms:[true] })) => { const p = S.players[S.current]; p.hand = [name]; return Rules.playEvent(S, 0, ui); };
const brute = () => mkGame([["titan","knight","cleric"],["archer","gambler","berserker"]]);
test("Adrenaline Rush pays only after 5+ damage, once", () => {
  const S = brute(), p = S.players[0]; p.energy = 0; card(S, "Adrenaline Rush"); assert.equal(p.energy, 0);
  Rules.takeDamage(S, p, 4); assert.equal(p.energy, 0); Rules.takeDamage(S, p, 1); assert.equal(p.energy, 3);
  Rules.takeDamage(S, p, 5); assert.equal(p.energy, 3);
});
test("Unyielding Strength covers one attack, and only while a Brute is active", () => {
  const S = brute(), p = S.players[0], a = S.players[1]; card(S, "Unyielding Strength");
  assert.equal(Rules.combatDamage({ base:4, attacker:a, defender:p, kind:"skill", isArea:false }), 2);
  p.activeIdx = 1; assert.equal(Rules.combatDamage({ base:4, attacker:a, defender:p, kind:"skill", isArea:false }), 4);
});
test("Unyielding Strength is spent by the attack it blocks", () => {
  const S = brute(), [p,a] = S.players; card(S, "Unyielding Strength"); S.current = 1; S.phase = "Main"; p.pos = a.pos = "7,0"; a.energy = 2;
  Rules.attackFlow(S, 1, stubUi({})); assert.equal(p.maxHp - p.hp, 1); assert.deepEqual(p.effects, []);
});
test("lasting effects end at the start of the owner's next turn", () => {
  const S = brute(), p = S.players[0]; card(S, "Unyielding Strength"); Rules.startTurn(S, stubUi({}));
  assert.deepEqual(p.effects, []);
});
test("conditional cards check their condition", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]), p = S.players[0];
  p.energy = 0; p.startTurnHp = 6; card(S, "Unshakable Resolve"); assert.equal(p.energy, 0);
  p.startTurnHp = 4; card(S, "Unshakable Resolve"); assert.equal(p.energy, 2);
});
test("Battle Roar needs less than 10 HP", () => {
  const S = brute(), p = S.players[0]; card(S, "Battle Roar"); assert.equal(p.attackDiscount, 0);
  p.hp = 9; card(S, "Battle Roar"); assert.equal(p.attackDiscount, 1);
});
test("Strategic Reserve gains 1 per distinct type", () => {
  const S = mkGame([["knight","samurai","titan"],["archer","gambler","berserker"]]), p = S.players[0]; p.energy = 0; card(S, "Strategic Reserve"); assert.equal(p.energy, 2);
});
const endWith = (name, active, set) => { const S = mkGame([["knight","archer","cleric"],["samurai","gambler","berserker"]]), p = S.players[0];
  p.activeIdx = active; p.hp = 50; p.energy = 0; card(S, name); Object.assign(p, set); p.hand = []; S.phase = "After"; Rules.endTurn(S, stubUi({})); return p; };
test("Warrior's Endurance checks at end of turn that you didn't move", () => {
  assert.equal(endWith("Warrior's Endurance", 0, { movedThisTurn:false }).hp, 52);
  assert.equal(endWith("Warrior's Endurance", 0, { movedThisTurn:true }).hp, 50);
});
test("Mystic Insight checks at end of turn that you didn't attack", () => {
  assert.equal(endWith("Mystic Insight", 2, { attackedThisTurn:false }).hand.length, 2);
  assert.equal(endWith("Mystic Insight", 2, { attackedThisTurn:true }).hand.length, 0);
});
test("Quick Draw checks at end of turn for a basic attack", () => {
  assert.equal(endWith("Quick Draw", 1, { usedBasicThisTurn:true }).energy, 1);
  assert.equal(endWith("Quick Draw", 1, { usedBasicThisTurn:false }).energy, 0);
});
test("Falling Rocks needs a target within 2, then stops their move", () => {
  const S = two(); const [p,d] = S.players;
  p.pos = "6,0"; d.pos = "8,0"; card(S, "Falling Rocks", stubUi({ picks:[1] })); assert.equal(d.noMoveNext, true);
  d.noMoveNext = false; d.pos = "15,7"; card(S, "Falling Rocks"); assert.equal(d.noMoveNext, false);
});
test("Steady Aim skips the move and adds +2", () => {
  const S = mkGame([["archer","knight","cleric"],["samurai","gambler","berserker"]]); S.phase = "Move"; const p = S.players[0];
  card(S, "Steady Aim"); assert.equal(S.phase, "Main"); assert.equal(p.nextAttackBonus, 2);
});
test("Steady Aim does nothing once you've moved", () => {
  const S = mkGame([["archer","knight","cleric"],["samurai","gambler","berserker"]]); S.phase = "Main"; const p = S.players[0]; p.movedThisTurn = true;
  card(S, "Steady Aim"); assert.equal(p.nextAttackBonus, 0);
});
test("Steady Aim still pays when an effect stopped you moving", () => {
  const S = mkGame([["archer","knight","cleric"],["samurai","gambler","berserker"]]); const p = S.players[0]; p.noMoveNext = true;
  Rules.startTurn(S, stubUi({})); assert.equal(S.phase, "Main");
  card(S, "Steady Aim"); assert.equal(p.nextAttackBonus, 2);
});
test("Echoing Strikes: the second strike doesn't run once the first has won the game", () => {
  const S = mkGame([["berserker","titan","cleric"],["archer","gambler","knight"]]); S.phase = "Main"; const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.pos = d.pos = "7,0"; p.hp = 1; d.hp = 2;
  Rules.attackFlow(S, 0, stubUi({ confirms:[true] })); assert.equal(S.winner, 0); assert.equal(p.hp, 1);
});
test("Echoing Strikes: a dead attacker's second strike doesn't run", () => {
  const S = mkGame([["titan","berserker","cleric"],["archer","gambler","knight"]]); S.phase = "Main"; const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.pos = d.pos = "7,0"; p.hp = 1; p.energy = 3; d.hp = 5; d.energy = 1;
  Rules.attackFlow(S, 0, stubUi({ confirms:[true] })); assert.equal(d.hp, 2); assert.equal(S.winner, 1);
});
test("cancelling the Relentless Assault target still hits an opponent", () => {
  const S = game(["berserker","knight","cleric"],["archer","gambler","titan"],{ more:[["samurai","ballista","tactician"]] });
  const [p,a,b] = S.players; p.pos = "10,1"; const [x,y] = [a.hp,b.hp];
  Rules.attackFlow(S, 0, stubUi({ picks:[2,null] })); assert.deepEqual([x-a.hp, y-b.hp], [4,2]);
});
test("cancelling the Molten Power target still hits an opponent", () => {
  const S = game(["cleric","knight","titan"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] });
  const [p,a] = S.players; p.energy = 4; p.pos = "4,14"; const x = a.hp;
  Rules.attackFlow(S, 2, stubUi({ picks:[null] })); assert.equal(x - a.hp, 12);
});
test("Recovery Surge heals 5 and stops the next move", () => {
  const S = brute(), p = S.players[0]; p.hp = 50; card(S, "Recovery Surge"); assert.equal(p.hp, 55); assert.equal(p.noMoveNext, true);
});
test("Arrow Rain is range-limited and is not an attack", () => {
  const S = mkGame([["archer","knight","cleric"],["archer","gambler","berserker"],["samurai","ballista","tactician"]]); const [p,a,b] = S.players;
  p.pos = "6,0"; a.pos = "8,0"; b.pos = "4,14"; const [x,y] = [a.hp,b.hp]; card(S, "Arrow Rain");
  assert.deepEqual([x-a.hp, y-b.hp], [2,0]); assert.equal(p.attackedThisTurn, false);
});
test("Arrow Rain ignores Natural Cover", () => {
  const S = mkGame([["archer","knight","cleric"],["archer","gambler","berserker"]]); const [p,a] = S.players;
  p.pos = "15,10"; a.pos = "15,10"; const x = a.hp; card(S, "Arrow Rain"); assert.equal(x - a.hp, 2);
});
test("a doubled event resolves twice, only once per landing", () => {
  const S = brute(), p = S.players[0]; p.pos = "15,5"; p.energy = 0;
  card(S, "Power Infusion"); assert.equal(p.attackDiscount, 2);
  card(S, "Power Infusion"); assert.equal(p.attackDiscount, 3);
});
test("Overload respects Unyielding Fury", () => {
  const S = brute(), p = S.players[0]; p.pos = "0,5"; card(S, "Overload"); assert.equal(p.hp, p.maxHp); assert.equal(p.energy, 3);
});
test("a type card off-type warns, and does nothing", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]), p = S.players[0]; p.energy = 0;
  const ui = stubUi({ confirms:[true] }); card(S, "Mana Overflow", ui); assert.equal(p.energy, 0); assert.equal(ui.asked.length, 1); assert.deepEqual(p.hand, []);
});
test("declining the off-type warning keeps the card", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]), p = S.players[0];
  assert.equal(card(S, "Mana Overflow", stubUi({ confirms:[false] })), false); assert.deepEqual(p.hand, ["Mana Overflow"]);
});
test("Echoing Strikes makes both 0-energy attacks, if the active character shares a type", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); S.phase = "Main"; const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.energy = 5; p.pos = d.pos = "7,0"; const h = d.hp;
  Rules.attackFlow(S, 2, stubUi({ confirms:[true] })); assert.equal(h - d.hp, 4); assert.equal(p.energy, 5);
  p.activeIdx = 2; assert.equal(Rules.echoingAvailable(p), false);
});
test("Echoing Strikes is not optional: when it applies, both characters attack with no confirm", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); S.phase = "Main"; const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.energy = 3; p.pos = d.pos = "7,0"; const h = d.hp; const ui = stubUi({ confirms:[false] });
  Rules.attackFlow(S, 2, ui); assert.equal(h - d.hp, 4); assert.equal(p.energy, 3); assert.equal(ui.asked.length, 0);
});
test("Echoing Strikes applies the effects of both attacks", () => {
  const S = mkGame([["titan","berserker","cleric"],["archer","gambler","knight"]]); S.phase = "Main"; const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.pos = d.pos = "7,0"; const [h,mine] = [d.hp,p.hp];
  Rules.attackFlow(S, 0, stubUi({ confirms:[true] })); assert.equal(h - d.hp, 3+2); assert.equal(mine - p.hp, 1);
});
test("Blade Dance gives a free attack after an elimination", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"],["titan","ballista","tactician"]]); S.phase = "Main"; const [p,d] = S.players;
  card(S, "Blade Dance"); d.hp = 2; p.pos = d.pos = "7,0"; Rules.attackFlow(S, 0, stubUi({ picks:[1] }));
  assert.equal(d.hp, 0); assert.equal(p.bonusAttack, true); assert.equal(Rules.allowed(S).attack, true);
  const o = S.players[2], h = o.hp; o.pos = "7,0"; p.energy = 0;
  assert.equal(Rules.attackFlow(S, 2, stubUi({})), "done"); assert.equal(h - o.hp, 8); assert.equal(p.bonusAttack, false); assert.equal(Rules.allowed(S).attack, false);
});
test("state survives a save and reload mid-turn", () => {
  const S = brute(); S.phase = "Main"; card(S, "Unyielding Strength");
  const R = JSON.parse(JSON.stringify(S));
  assert.equal(R.phase, "Main"); assert.deepEqual(R.players[0].effects, S.players[0].effects);
  assert.equal(Rules.isCompatibleSave(R), true);
});
test("Veilpiercer has no automatic effect yet", () => {
  assert.equal(Rules.cardByName("Veilpiercer").apply, null); assert.match(Rules.cardByName("Veilpiercer").text, /No effect yet/);
});

/* ---- Remaining card effects from the rulebook ---- */
test("every event card has an automatic effect", () => {
  for (const c of Rules.CARD_POOL.filter(c => c.type==="event")) assert.ok(c.apply, c.name);
});
test("Magic Barrier halves the next attack, then is used up", () => {
  const S = game(["knight","samurai","cleric"],["cleric","gambler","berserker"]); const [p,d] = S.players;
  p.energy = 2; Rules.addEffect(d, { card:"Magic Barrier", until:"nextTurn" }); const h = d.hp;
  Rules.attackFlow(S, 1, stubUi({})); assert.equal(h - d.hp, 2); assert.equal(d.effects.some(e=>e.card==="Magic Barrier"), false);
});
test("Armour of Thorns hits the attacker for 1", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  Rules.addEffect(d, { card:"Armour of Thorns", until:"nextTurn" }); Rules.attackFlow(S, 0, stubUi({})); assert.equal(p.maxHp - p.hp, 1);
});
test("Counterstrike hits an attacker less than 5 spaces away for 2", () => {
  const S = game(["knight","archer","cleric"],["samurai","gambler","berserker"]); const [p,d] = S.players;
  Rules.addEffect(d, { card:"Counterstrike", until:"nextTurn" }); Rules.attackFlow(S, 0, stubUi({})); assert.equal(p.maxHp - p.hp, 2);
  p.hp = p.maxHp; d.pos = "4,14"; p.bonusAttack = true; Rules.attackFlow(S, 0, stubUi({})); assert.equal(p.hp, p.maxHp);
});
test("attackerBonuses lists the target-independent damage the UI shows", () => {
  const p = pl(["knight","archer","cleric"],"3,13"); p.supports = ["The Titan's Gauntlet"];
  assert.deepEqual(Rules.attackerBonuses(p, "basic", false), [["Heated Edge",2],["The Titan's Gauntlet",1]]);
  assert.deepEqual(Rules.realmEffects(p).map(e=>e.name), ["Heated Edge"]);
  const a = pl(["archer","knight","cleric"],"10,0");
  assert.deepEqual(Rules.attackerBonuses(a, "ultimate", true), [["Eagle's View",1],["Board space",1]]);
  assert.deepEqual(Rules.realmEffects(pl(none,"7,0")), []);
});
test("Stone Fortress takes 1 off with 2 Brutes", () => {
  const d = pl(["berserker","titan","cleric"],"7,0"); d.supports = ["Stone Fortress"];
  assert.equal(CD(pl(none,"7,0"), d), 3);
});
test("Longshot Gambit adds 1 at 6 or more spaces; Explosive Arrows adds 1 to area attacks", () => {
  const a = pl(["archer","knight","cleric"],"6,0"); Rules.addEffect(a, { card:"Longshot Gambit", until:"endOfTurn" });
  assert.equal(CD(a, pl(none,"4,14")), 5); assert.equal(CD(a, pl(none,"7,0")), 4);
  const b = pl(["archer","knight","cleric"],"7,0"); Rules.addEffect(b, { card:"Explosive Arrows", until:"endOfTurn" });
  assert.equal(CD(b, pl(none,"7,0"), { isArea:true }), 5); assert.equal(CD(b, pl(none,"7,0")), 4);
});
test("Colossus Stance takes up to 3 off self-damage over the turn", () => {
  const p = pl(["titan","knight","cleric"],"7,0"); Rules.addEffect(p, { card:"Colossus Stance", until:"endOfTurn", left:3 });
  assert.equal(Rules.selfDamage(p, 5), 2); assert.equal(Rules.selfDamage(p, 2), 2); assert.equal(p.maxHp - p.hp, 4);
});
test("Soul Battery turns healing into energy at 2:1", () => {
  const p = pl(none,"7,0"); p.supports = ["Soul Battery"]; p.hp = p.maxHp - 10;
  assert.equal(Rules.heal(p, 5), null); assert.equal(p.energy, 2); assert.equal(p.hp, p.maxHp - 10);
});
test("Soul Battery keeps odd healing for the next heal", () => {
  const p = pl(none,"7,0"); p.supports = ["Soul Battery"];
  for (let k=0;k<4;k++) Rules.heal(p, 1); assert.equal(p.energy, 2); assert.equal(p.batteryHeal, 0);
});
test("Soul Battery logs energy, not 'heals 0'", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const p = S.players[0];
  p.supports = ["Soul Battery"]; card(S, "Medic's Touch"); assert.equal(S.log.some(l=>/heals 0/.test(l)), false);
});
test("Titanic Slam: an ultimate also deals 2 to every opponent", () => {
  const S = game(["titan","knight","cleric"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] });
  const [p,a,b] = S.players; p.energy = 2; card(S, "Titanic Slam"); const [x,y] = [a.hp,b.hp];
  Rules.attackFlow(S, 2, stubUi({ picks:[1] })); assert.deepEqual([x-a.hp, y-b.hp], [8,2]);
});
test("Lifeblood Ritual adds 1 to a healing skill", () => {
  const S = game(["cleric","knight","titan"],["archer","gambler","berserker"]); const p = S.players[0];
  p.hp = p.maxHp - 10; p.energy = 3; card(S, "Lifeblood Ritual"); Rules.attackFlow(S, 1, stubUi({})); assert.equal(p.hp, p.maxHp - 6);
});
test("Warrior's Reclamation gives 1 energy per 4 damage dealt", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const p = S.players[0];
  p.supports = ["Warrior's Reclamation"]; p.energy = 2; Rules.attackFlow(S, 1, stubUi({})); assert.equal(p.energy, 1); assert.equal(p.reclaimDamage, 1);
});
test("Alchemist's Exchange: basic attacks deal no damage and give half as energy", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.supports = ["Alchemist's Exchange"]; Rules.attackFlow(S, 0, stubUi({})); assert.equal(d.hp, d.maxHp); assert.equal(p.energy, 1);
});
test("Alchemist's Exchange attacks still set off Armour of Thorns", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.supports = ["Alchemist's Exchange"]; Rules.addEffect(d, { card:"Armour of Thorns", until:"nextTurn" });
  Rules.attackFlow(S, 0, stubUi({})); assert.equal(p.maxHp - p.hp, 1);
});
test("Strike-back that knocks the attacker out stops Echoing Strikes' second character", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  p.supports = ["Echoing Strikes"]; p.hp = 1; Rules.addEffect(d, { card:"Armour of Thorns", until:"nextTurn" });
  Rules.attackFlow(S, 0, stubUi({})); assert.equal(d.maxHp - d.hp, 2); assert.equal(p.out, true); assert.equal(S.winner, 1);
});
test("Strike-back that knocks the attacker out lets the rest of an area attack resolve", () => {
  const S = game(["tactician","knight","cleric"],["archer","gambler","berserker"],{ more:[["samurai","ballista","titan"]] }); const [p,a,b] = S.players;
  p.hp = 1; p.energy = 3; Rules.addEffect(a, { card:"Armour of Thorns", until:"nextTurn" });
  Rules.attackFlow(S, 2, stubUi({})); assert.equal(p.out, true); assert.equal(b.maxHp - b.hp, 5);
});
test("Restless Charge: the next attack must target an opponent within 3 spaces", () => {
  const S = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [p,d] = S.players;
  Rules.addEffect(p, { card:"Restless Charge", until:"nextTurn" }); d.pos = "4,14";
  assert.equal(Rules.attackFlow(S, 0, stubUi({})), "cancelled"); d.pos = "7,0"; assert.equal(Rules.attackFlow(S, 0, stubUi({})), "done");
});
test("Hidden Shortcut doubles an even roll, not an odd one", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); S.phase = "Move"; const p = S.players[0];
  card(S, "Hidden Shortcut"); Rules.roll(S, 2, stubUi({})); assert.equal(p.pos, "10,1");
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); T.phase = "Move";
  card(T, "Hidden Shortcut"); Rules.roll(T, 3, stubUi({})); assert.equal(T.players[0].pos, "9,0");
});
test("Critical Hit, Sharpened Reflexes and Duelist's Challenge react to the movement roll", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); S.phase = "Move"; const [p,d] = S.players;
  p.supports = ["Critical Hit","Sharpened Reflexes"]; Rules.roll(S, 1, stubUi({})); assert.equal(p.energy, 1); assert.equal(p.nextAttackBonus, 0);
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); T.phase = "Move"; const q = T.players[0];
  q.supports = ["Critical Hit","Duelist's Challenge"]; T.players[1].pos = "11,2"; Rules.roll(T, 5, stubUi({})); assert.equal(q.nextAttackBonus, 4);
});
test("Gambler's Favor rolls twice and keeps one", () => {
  const S = mkGame([["gambler","knight","cleric"],["archer","samurai","berserker"]]); const p = S.players[0];
  assert.equal(Rules.rollDie(S, p, stubUi({ rolls:[2,5] }), "x"), 2);
  p.supports = ["Gambler's Favor"]; assert.equal(Rules.rollDie(S, p, stubUi({ rolls:[2,5] }), "x"), 5);
});
test("Steady March moves exactly 3; Teleportation Spell jumps up to 3", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); S.phase = "Move"; const p = S.players[0];
  p.supports = ["Steady March"]; assert.equal(Rules.steadyMarch(S, stubUi({})), true); assert.equal(p.pos, "9,0"); assert.equal(S.phase, "Main");
  const T = mkGame([["cleric","knight","titan"],["archer","gambler","berserker"]]); T.phase = "Move"; const q = T.players[0];
  q.supports = ["Teleportation Spell"]; const ui = { ...stubUi({}), chooseSpace:(ids)=>ids.includes("8,0") ? "8,0" : null };
  assert.equal(Rules.teleportMove(T, ui), true); assert.equal(q.pos, "8,0"); assert.equal(T.phase, "Main");
});
test("Teleportation Spell activates the space it lands on", () => {
  const S = mkGame([["cleric","knight","titan"],["archer","gambler","berserker"]]); S.phase = "Move"; const p = S.players[0];
  p.supports = ["Teleportation Spell"]; p.pos = "13,5";
  Rules.teleportMove(S, { ...stubUi({}), chooseSpace:()=>"14,5" }); assert.equal(p.energy, 1);
});
test("Teleport Spell only offers unoccupied spaces within 3", () => {
  const S = mkGame([["cleric","knight","titan"],["archer","gambler","berserker"]]); const [p,d] = S.players; d.pos = "8,0"; let seen = [];
  card(S, "Teleport Spell", { ...stubUi({}), chooseSpace:(ids)=>{ seen = ids; return ids[0]; } });
  assert.equal(seen.includes("8,0"), false); assert.ok(seen.every(id=>Rules.distance("6,0", id)<=3)); assert.equal(p.pos, seen[0]);
});
test("Swift Footing, Dash Strike and Time Warp move by card", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const p = S.players[0];
  card(S, "Swift Footing"); assert.equal(p.pos, "9,0");
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const q = T.players[0];
  card(T, "Dash Strike"); assert.equal(q.pos, "7,0"); assert.equal(q.nextAttackBonus, 1);
  const U = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); card(U, "Time Warp", stubUi({ rolls:[5] })); assert.equal(U.players[0].pos, "8,0");
  const V = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); card(V, "Time Warp", stubUi({ rolls:[3] })); assert.equal(V.players[0].pos, "7,0");
});
test("Teleport Rune swaps with an opponent within 3; Slowed by Fear pushes a weaker one back 2", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const [p,d] = S.players; d.pos = "8,0";
  card(S, "Teleport Rune"); assert.deepEqual([p.pos, d.pos], ["8,0","6,0"]);
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const e = T.players[1]; e.pos = "8,0"; e.hp = 10;
  card(T, "Slowed by Fear"); assert.equal(e.pos, "6,0");
});
test("A doubled swap card doesn't swap back with the same opponent", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const [p,d] = S.players; p.pos = "15,5"; d.pos = "14,5";
  card(S, "Teleport Rune"); assert.deepEqual([p.pos, d.pos], ["14,5","15,5"]);
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"],["titan","ballista","tactician"]]); const [q,e,f] = T.players;
  q.pos = "15,5"; e.pos = "14,5"; f.pos = "13,5"; card(T, "Blink Step", stubUi({ picks:[1] }));
  assert.deepEqual([q.pos, e.pos, f.pos], ["13,5","15,5","14,5"]);
});
test("Doubled lasting cards count twice", () => {
  const S = game(["titan","knight","cleric"],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] }); const [p,,o] = S.players;
  S.players.forEach(x=>x.pos = "3,13"); p.energy = 2; card(S, "Titanic Slam"); const h = o.hp;
  Rules.attackFlow(S, 2, stubUi({ picks:[1] })); assert.equal(h - o.hp, 4);
  const T = game(["knight","samurai","cleric"],["archer","gambler","berserker"]); const [a,b] = T.players;
  Rules.addEffect(b, { card:"Armour of Thorns", until:"nextTurn" }); Rules.addEffect(b, { card:"Armour of Thorns", until:"nextTurn" });
  Rules.attackFlow(T, 0, stubUi({})); assert.equal(a.maxHp - a.hp, 2);
  const U = game(["knight","samurai","cleric"],["cleric","gambler","berserker"]); const [c,m] = U.players;
  Rules.addEffect(m, { card:"Magic Barrier", until:"nextTurn" }); Rules.addEffect(m, { card:"Magic Barrier", until:"nextTurn" });
  Rules.attackFlow(U, 0, stubUi({})); assert.equal(m.effects.filter(e=>e.card==="Magic Barrier").length, 1);
  const V = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); V.phase = "Move"; const v = V.players[0];
  Rules.addEffect(v, { card:"Hidden Shortcut", until:"endOfTurn" }); Rules.addEffect(v, { card:"Hidden Shortcut", until:"endOfTurn" });
  Rules.roll(V, 2, stubUi({})); assert.equal(v.spacesMovedThisTurn, 8);
});
test("Momentum Breaker costs 1 HP to an opponent who moves more than 3 next turn", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const d = S.players[1];
  card(S, "Momentum Breaker"); S.current = 1; Rules.startTurn(S, stubUi({})); const h = d.hp;
  Rules.roll(S, 4, stubUi({})); assert.equal(h - d.hp, 1); assert.equal(d.momentumMark, null);
});
test("Distraction, Stolen Tactics and Ancient Knowledge", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const [p,d] = S.players;
  d.hand = ["Medic's Touch"]; card(S, "Distraction"); assert.deepEqual(d.hand, []); assert.ok(S.discard.includes("Medic's Touch"));
  S.lastEvent = "Medic's Touch"; p.hp = p.maxHp - 10; card(S, "Stolen Tactics"); assert.equal(p.hp, p.maxHp - 7);
  const n = S.deck.length; card(S, "Ancient Knowledge"); assert.equal(p.hand.length, 1); assert.equal(S.deck.length, n - 1);
  assert.ok(S.log.some(l=>/shuffles 2 cards back/.test(l)));
  const T = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); T.deck = [];
  card(T, "Ancient Knowledge"); assert.ok(T.log.some(l=>/shuffles 1 card back/.test(l)));
});
test("Enchanted Library and Refined Strategy are activated in Main", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const p = S.players[0];
  p.supports = ["Enchanted Library","Refined Strategy"]; p.energy = 2;
  assert.equal(Rules.libraryDraw(S), true); assert.deepEqual([p.energy, p.hand.length], [0, 1]); assert.equal(Rules.libraryDraw(S), false);
  assert.equal(Rules.refinedSwap(S, 0), true); assert.equal(p.hand.length, 1); assert.equal(Rules.refinedSwap(S, 0), false);
});
test("Endurance Training and Calculated Strategy resolve at end of turn", () => {
  const S = mkGame([["knight","samurai","cleric"],["archer","gambler","berserker"]]); const p = S.players[0];
  p.supports = ["Endurance Training","Calculated Strategy"]; p.hp = p.maxHp - 10;
  Rules.endTurn(S, stubUi({})); assert.equal(p.hp, p.maxHp - 7); assert.equal(p.hand.length, 1);
});
test("Steady Aim (Archer) makes the next attack cost 1 less if you haven't moved", () => {
  const p = pl(["archer","knight","cleric"],"7,0"); p.supports = ["Steady Aim (Archer)"];
  assert.equal(Rules.attackCost(p, 1, null, false), 1); p.movedThisTurn = true; assert.equal(Rules.attackCost(p, 1, null, false), 2);
});

test("space centres sit on the 3216px board grid", () => {
  assert.deepEqual([Rules.spaceXY(0,0).x, Math.round(Rules.spaceXY(15,15).y)], [250, 2968]);
});

/* ---- Printed character cards (Cards/*.png) ---- */
test("attack names and costs match the printed cards", () => {
  const cards = { archer:["Simple Arrow 0","Heavy Arrow 2","Exploding Arrow 3"], ballista:["Bolt Launcher 0","Piercing Spear 3","Tracking Radar 4"],
    knight:["Thrusting Sword 0","Heavy Blow 2","Excalibur Strike 3"], samurai:["Quick Slash 0","Shadow Step 2","Warrior's Stand 4"],
    cleric:["Water Ball 0","Misty Fog 2","Potion Blast 4"], necromancer:["Spirit Orb 0","Spirit Drain 4","Dark Resurrection 5"],
    berserker:["Stone Throw 0","Shrug it Off 2","Sacrificial Rampage 5"], titan:["Battle Cry 0","Shroomed-UP 2","Apocalyptic Slam X"],
    gambler:["All or Nothing 0","Game of Dice X","Fate's Hand 4"], tactician:["Reinforcement Order 0","Chaos Swap 2","Landmine 3"] };
  assert.deepEqual(Object.fromEntries(Rules.ROSTER.map(r => [r.id, r.attacks.map(a => `${a.name} ${a.costOf ? "X" : a.cost}`)])), cards);
});
// One attack from a corridor, so no realm effect applies. Returns damage dealt to the target and to a far opponent, and the attacker's HP change.
const cardHit = (id, atk, { roll=1, energy=5, moved=false }={}) => {
  const fill = ["knight","samurai","cleric"].filter(x => x!==id).slice(0,2);
  const S = game([id, ...fill],["archer","gambler","berserker"],{ more:[["samurai","ballista","tactician"]] }); const [p,t,o] = S.players;
  p.pos = t.pos = "7,0"; o.pos = "10,1"; p.energy = energy; p.hp = 41; t.movedThisTurn = moved; const [x,y] = [t.hp,o.hp];
  assert.equal(Rules.attackFlow(S, atk, stubUi({ picks:[1], rolls:[roll] })), "done"); return [x-t.hp, y-o.hp, p.hp-41];
};
test("attack effects match the printed cards", () => {
  assert.deepEqual(cardHit("archer", 1), [3,1,0]);
  assert.deepEqual(cardHit("archer", 2), [4,2,0]);
  assert.deepEqual(cardHit("ballista", 2), [5,0,0]);
  assert.deepEqual(cardHit("ballista", 2, { moved:true }), [9,0,0]);
  assert.deepEqual(cardHit("knight", 2), [8,0,0]);
  assert.deepEqual(cardHit("samurai", 2), [8,0,0]);
  assert.deepEqual(cardHit("cleric", 1), [2,0,3]);
  assert.deepEqual(cardHit("cleric", 2), [0,0,8]);
  assert.deepEqual(cardHit("necromancer", 1), [2,2,4]);
  assert.deepEqual(cardHit("necromancer", 2), [5,0,5]);
  assert.deepEqual(cardHit("berserker", 1), [4,0,-1]);
  assert.deepEqual(cardHit("berserker", 2), [20,0,-20]);
  assert.deepEqual(cardHit("titan", 1), [6,0,-2]);
  assert.deepEqual(cardHit("titan", 2, { energy:2 }), [6,0,-2]);
});
test("the Gambler's rolls match the printed card", () => {
  assert.deepEqual([1,2,3,4,5,6].map(roll => cardHit("gambler", 0, { roll })[0]), [1,0,1,0,1,0]);
  assert.deepEqual([1,2,3,4,5,6].map(roll => cardHit("gambler", 1, { roll })[0]), [1,2,3,4,5,6]);
  assert.deepEqual([1,2,3,4,5,6].map(roll => cardHit("gambler", 2, { roll })[0]), [0,0,0,0,10,10]);
});
test("Eagle's View adds 1 to both parts of Heavy Arrow", () => {
  const S = game(["archer","knight","cleric"],["samurai","gambler","berserker"],{ more:[["titan","ballista","tactician"]] }); const [p,t,o] = S.players;
  p.pos = "10,1"; p.energy = 2; Rules.attackFlow(S, 1, stubUi({ picks:[1] })); assert.deepEqual([t.maxHp-t.hp, o.maxHp-o.hp], [4,2]);
});
