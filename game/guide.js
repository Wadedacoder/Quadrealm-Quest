// Turn guide: says what the current player should do next, and why other things are unavailable. No DOM access.
(function(){
const Rules = typeof module === "object" && module.exports ? require("./rules.js") : window.Rules;
const STEPS = ["Move", "Cards & action", "End turn"];
const holdsEvent = (p)=> p.hand.some(n=>{ const c = Rules.cardByName(n); return c && c.type==="event"; });
function nextPlayer(S){
  for(let k=1;k<S.players.length;k++){ const p = S.players[(S.current+k) % S.players.length]; if(!Rules.isOut(p)) return p; }
  return null;
}
// lane: { realm } while the player is choosing a lane.
function turnGuide(S, lane){
  const p = S.players[S.current], moveSkipped = S.phase!=="Move" && !p.movedThisTurn;
  const at = (step, title, detail)=> ({ step, title, detail, moveSkipped });
  if(S.winner!=null) return at(null, `${S.players[S.winner].name} wins!`, "Start a new game to play again.");
  if(lane) return at(0, `Choose a lane into ${lane.realm}`, "You stay in this lane until you leave the realm.");
  if(S.phase==="Move") return at(0, "Roll to move", `Your piece moves clockwise, and the space it lands on takes effect.${holdsEvent(p) ? " You can play an event card first." : ""}`);
  if(p.bonusAttack) return at(1, "Attack again for free", "Blade Dance gives you one more attack at no cost. You can also end your turn.");
  if(S.phase==="Main") return at(1, "Attack or switch character", `Pick one option below: you get one action.${p.hand.length ? " Use your cards first if you want to." : ""}`);
  const next = nextPlayer(S);
  return at(2, "End your turn", `Your action is used.${holdsEvent(p) ? " You can still play event cards." : ""}${next ? ` ${next.name} goes next.` : ""}`);
}
// Why a section can't be used right now; null when it can. choosing: a choice, such as a lane, is waiting for an answer.
function blocked(S, choosing=false){
  if(choosing) return { action:"Make your choice first", cards:"Make your choice first" };
  const can = Rules.allowed(S), why = S.winner!=null ? "The game is over" : S.phase==="Move" ? "Move first" : "Action already used this turn";
  return { action: can.attack ? null : why,
    cards: can.cards ? null : S.winner!=null ? why : S.phase==="Move" ? "Move first to equip or discard. Event cards work now." : "Only event cards can be played now" };
}
// Log lines since the player's last action. history also holds [action], [choice] and similar markers.
function justHappened(history=[]){
  const from = history.reduce((at, l, i)=> /^\[(action|undo)\]/.test(l) ? i+1 : at, 0);
  return history.slice(from).filter(l=>!l.startsWith("[")).map(l=>l.trim());
}
// The space reached by stepping onto lane space `to` with `left` steps still to take, or null if another lane choice comes first.
function landing(to, left){
  for(let k=1;k<left;k++){ const next = Rules.nextOptions(to); if(next.length!==1) return null; to = next[0].to; }
  return to;
}
const Guide = { STEPS, turnGuide, blocked, justHappened, landing };
if (typeof module === "object" && module.exports) module.exports = Guide; else window.Guide = Guide;
})();
