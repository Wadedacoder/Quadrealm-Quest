/* ========================= DATA ========================= */
const ASSET = {
  cards: "/assets/Cards/",
};
const SAVE_KEY = "quadrealm_save_v4";

const { ROSTER, cardByName, buildDeck, shuffle, drawCards, say, typeOf, activeChar,
  isOut, loseHp, SAVE_VERSION, isCompatibleSave, createPlayer,
  SPACES, spaceLabel, allowed, attackCost } = Rules;

const PLAYER_COLORS = ["#e6b450","#58c6ff","#68d391","#ff6b6b"];

/* ========================= STATE ========================= */
let S = null;

function newState(players) {
  const deck = shuffle(buildDeck());
  return { version: SAVE_VERSION, players, deck, discard: [], current: 0, phase: "Move", log: [], debug: false };
}

function log(msg){ say(S, msg); }

/* ========================= PERSISTENCE ========================= */
function saveState(){
  try { if(S) localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch(e){}
}
function loadState(){
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if(!raw) return false;
    const saved = JSON.parse(raw);
    if(!isCompatibleSave(saved)){ clearSave(); return false; }   // older formats are discarded
    S = revive(saved);
    return true;
  } catch(e){ return false; }
}
// JSON drops the attacks' functions, so put the roster's attacks back.
function revive(saved){
  saved.players.forEach(p=>p.chars.forEach(c=>{
    const def = ROSTER.find(r=>r.id===c.id);
    if(def) c.attacks = def.attacks;
  }));
  return saved;
}
function clearSave(){ try { localStorage.removeItem(SAVE_KEY); } catch(e){} }

/* ========================= SETUP UI ========================= */
const $ = sel => document.querySelector(sel);

const draft = createDraft({ colors:PLAYER_COLORS, cardPath:ASSET.cards, onStart(teams){
  S = newState(teams.map((t,pi)=> createPlayer({ name:`Player ${pi+1}`, color:PLAYER_COLORS[pi], ...t })));
  Rules.startTurn(S, ui);
  enterGame();
} });

function enterGame(){
  $("#setup").classList.add("hidden");
  $("#game").classList.remove("hidden");
  $("#debugToggle").checked = !!S.debug;
  render();
}

/* ========================= TURN FLOW ========================= */
function announceWinner(){
  if(pending || S.winner==null || S.announced) return;
  S.announced = true;
  alert(`${S.players[S.winner].name} wins the game!`);
}
function refresh(){ render(); announceWinner(); }
function endTurn(){
  if(!allowed(S).end) return;
  act("End turn", ()=>Rules.endTurn(S, ui));
}


// One roll per turn; the final space's effect applies.
function rollDice(){
  if(!allowed(S).roll) return;
  act("Roll", ()=>{ const r = Rules.rollDie(S, S.players[S.current], ui, "Movement"); Rules.roll(S, r, ui); });
}

/* ---- Actions and in-page choices ----
   The rules ask for choices synchronously. An unanswered choice stops the action; once the player
   picks, the action replays from the saved state with the same answers and the same random numbers. */
class NeedChoice { constructor(choices, title, kind){ this.choices = choices; this.title = title; this.kind = kind; } }
let replay = null, pending = null;   // pending: a choice on screen, waiting for the player
// Undo: snapshots from before each action. Random numbers drawn by undone actions are reused next, so undo never rerolls.
const undoStack = [], spare = [];
const core = (s)=> JSON.stringify({ ...s, history:null });
function act(label, fn){
  if(pending) return;
  const before = JSON.stringify(S), beforeCore = core(S), answers = [], drawn = [], notes = [`[action] ${label}`], random = Math.random;
  const run = ()=>{
    S = revive(JSON.parse(before)); trace(...notes);
    replay = { answers, i:0, drawn };
    Math.random = ()=> recorded(random);
    try {
      fn();
      if(core(S)!==beforeCore){ undoStack.push({ label, state:before, drawn }); if(undoStack.length>50) undoStack.shift(); }
    }
    catch(e){
      if(e instanceof NeedChoice){   // show the game as it is at the choice; it isn't saved
        pending = { ...e, done:k=>{ notes.push(`[choice] ${e.title} → ${k==null ? "Cancel" : e.choices[k].label}`); answers.push(k); run(); } };
        refresh();
        if(e.kind!=="lane") askInPage(e);
        return;
      }
      S = revive(JSON.parse(before));
      trace(...notes, `[error] ${e && e.stack || e}`);
      alert(`Something went wrong, so that action was undone: ${e.message}\nUse "Log ⬇" to save a log.`);
    }
    finally { Math.random = random; replay = null; }
    refresh();
  };
  run();
}
function answer(k){ const p = pending; pending = null; p.done(k); }
function undo(){
  if(pending || !undoStack.length) return;
  const u = undoStack.pop(), history = S.history;
  S = revive(JSON.parse(u.state)); S.history = history; spare.unshift(...u.drawn);
  trace(`[undo] ${u.label}`);
  refresh();
}
function recorded(gen){
  if(replay.i < replay.answers.length) return replay.answers[replay.i++];
  const v = spare.length ? spare.shift() : gen(); replay.drawn.push(v); replay.answers.push(v); replay.i++; return v;
}
function choose(choices, title="Choose:", kind){
  if(choices.length<=1) return choices[0] || null;
  if(!replay) throw new Error(`a choice was needed outside an action: ${title}`);
  if(replay.i < replay.answers.length){ const k = replay.answers[replay.i++]; return k==null ? null : choices[k]; }
  throw new NeedChoice(choices, title, kind);
}
function askInPage({ choices, title, kind }){
  const list = $("#choiceList"), p = S.players[S.current], free = kind==="char"; list.innerHTML = "";
  $("#choiceTitle").textContent = free ? "Free switch: you can still attack this turn" : title;
  $("#choiceCancel").textContent = free ? `Keep ${activeChar(p).name}` : "Cancel";
  const pick = (k)=>{ $("#choiceModal").classList.add("hidden"); answer(k); };
  choices.forEach((c,k)=>{
    const b = btn(c.label, ()=>pick(k));
    if(free){ const o = p.chars[c.i], e = realmFx(Rules.realmOf(p.pos)).find(x=>x.type===typeOf(o.id)); b.className = "pick-char";
      b.innerHTML = `${art(o)}<span><b>${o.name}</b> <small>${typeOf(o.id)}</small>${e ? `<span class="why">${EFFECT_SHORT[e.name]}</span>` : ""}${o.attacks.map(a=>`<small class="line">${a.name}: ${a.note}${a.costOf ? "" : ` (${a.cost}⚡)`}</small>`).join("")}</span>`; }
    list.appendChild(b);
  });
  $("#choiceCancel").onclick = ()=> pick(null);
  $("#choiceModal").classList.remove("hidden");
  list.querySelector("button").focus();
}

/* ---- Full log: every log line, action, choice and error, kept in S.history ---- */
function trace(...lines){ if(S) (S.history ||= []).push(...lines); }
window.addEventListener("error", e=>{ trace(`[error] ${e.error && e.error.stack || e.message}`); saveState(); });
window.addEventListener("unhandledrejection", e=>{ trace(`[error] ${e.reason && e.reason.stack || e.reason}`); saveState(); });
function downloadLog(){
  const { history=[], ...state } = S;
  const text = [`Quadrealm Quest log — ${new Date().toISOString()}`, "", "=== History ===", ...history, "", "=== State ===", JSON.stringify(state, null, 2)].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type:"text/plain" }));
  a.download = `quadrealm-log-${Date.now()}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}

/* ---- Player decisions, handed to the rules ---- */
const LANES = [{ energy:-1, name:"Outer lane", price:"costs 1⚡" }, { energy:0, name:"Middle lane", price:"free" }, { energy:1, name:"Inner lane", price:"gives 1⚡" }];
const ui = {
  chooseLane(choices, title, left){ return choose(choices.map(o=>({ ...o, label:LANES.find(l=>l.energy===o.energy).name, lands:Guide.landing(o.to, left) })), title, "lane"); },
  chooseCard(hand, title){ const pick = choose(hand.map((c,i)=>({ i, label:c })), title); return pick ? pick.i : null; },
  chooseChar(p, title){ const pick = choose(p.chars.map((c,i)=>({ i, label:c.name })).filter(o=>o.i!==p.activeIdx), title, "char"); return pick ? pick.i : null; },
  choosePlayer(pis, title){ if(aimed!=null){ const t = aimed; aimed = null; if(pis.includes(t)) return t; }
    const pick = choose(pis.map(pi=>{ const pl=S.players[pi];
    return { pi, label:`${pl.name} — ${pl.hp} HP, active ${activeChar(pl).name}` }; }), title); return pick ? pick.pi : null; },
  roll(){ return 1+Math.floor(Math.random()*6); },
  chooseRoll(rolls, title){ const pick = choose(rolls.map(r=>({ r, label:`${r}` })), title); return pick ? pick.r : null; },
  chooseNumber(min, max, title){ const pick = choose(Array.from({length:max-min+1}, (_,i)=>({ n:min+i, label:`${min+i}` })), title); return pick ? pick.n : null; },
  chooseSpace(ids, title){ const pick = choose(ids.map(id=>({ id, label:spaceLabel(id) })), title); return pick ? pick.id : null; },
  confirm(title){ const pick = choose([{ yes:true, label:"Yes" }, { yes:false, label:"No" }], title); return !!(pick && pick.yes); },
};

/* ========================= ACTIONS ========================= */
// The target is picked on the board beforehand, so the attack's own question is already answered.
let aimed = null;
function useAttack(atkIndex){
  const target = aim;
  act(`${activeChar(S.players[S.current]).attacks[atkIndex].name}`, ()=>{ aimed = target; try { Rules.attackFlow(S, atkIndex, ui); } finally { aimed = null; } });
}

/* ========================= HELPERS ========================= */
function btn(label, fn){ const b=document.createElement("button"); b.textContent=label; b.onclick=fn; return b; }

$("#logBtn").onclick = downloadLog;
$("#undoBtn").onclick = undo;
$("#newGameBtn").onclick = ()=>{
  if(!confirm("Start a new game? This clears the saved game.")) return;
  clearSave(); S=null; pending=null; undoStack.length = 0; spare.length = 0;
  $("#game").classList.add("hidden");
  $("#setup").classList.remove("hidden");
  draft.reset();
};

$("#debugToggle").onchange = (e)=>{ S.debug = e.target.checked; render(); };

/* ========================= BOOT ========================= */
if(loadState()){ enterGame(); }
