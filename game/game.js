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
  return { version: SAVE_VERSION, players, deck, discard: [], current: 0, phase: "Move", log: [],
    scale: null, debug: false };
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
  render(); renderTokens();
  const img = $(".boardimg");
  if(img.complete && img.naturalWidth) initBoardScale();
  else img.onload = initBoardScale;
}

/* ========================= BOARD SCALING ========================= */
function boardNatural(){
  const img = $(".boardimg");
  return { w: img.naturalWidth || 1000, h: img.naturalHeight || 1000 };
}
function initBoardScale(){
  if(S.scale == null) fitBoard(); else applyScale();
}
function applyScale(){
  const b = $("#board");
  const img = $(".boardimg");
  const nat = boardNatural();
  img.style.width = (nat.w * S.scale) + "px";
  img.style.height = (nat.h * S.scale) + "px";
  b.style.width = (nat.w * S.scale) + "px";
  b.style.height = (nat.h * S.scale) + "px";
  const lbl = $("#zoomLabel"); if(lbl) lbl.textContent = Math.round(S.scale*100)+"%";
  renderTokens();
  saveState();
}
function fitBoard(){
  const wrap = $("#boardWrap");
  const nat = boardNatural();
  S.scale = Math.min(1, (wrap.clientWidth - 24) / nat.w);
  applyScale();
}
function setZoom(delta){
  S.scale = Math.max(0.05, Math.min(2, (S.scale||1) + delta));
  applyScale();
}

/* ========================= TURN FLOW ========================= */
function announceWinner(){
  if(pending || S.winner==null || S.announced) return;
  S.announced = true;
  alert(`${S.players[S.winner].name} wins the game!`);
}
function refresh(){ render(); renderTokens(); announceWinner(); }
function endTurn(){
  if(!allowed(S).end) return;
  shownRoll = "–";
  act("End turn", ()=>Rules.endTurn(S, ui));
}

const drawCard = (p, n)=> drawCards(S, p, n);

// One roll per turn; the final space's effect applies.
function rollDice(){
  if(!allowed(S).roll) return;
  act("Roll", ()=>{ const r = Rules.rollDie(S, S.players[S.current], ui, "Movement"); shownRoll = r; Rules.roll(S, r, ui); });
}
let shownRoll = "–";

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
  trace(`[undo] ${u.label}`); shownRoll = "–";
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
function askInPage({ choices, title }){
  $("#choiceTitle").textContent = title;
  const list = $("#choiceList"); list.innerHTML = "";
  const pick = (k)=>{ $("#choiceModal").classList.add("hidden"); answer(k); };
  choices.forEach((c,k)=> list.appendChild(btn(c.label, ()=>pick(k))));
  $("#choiceCancel").onclick = ()=> pick(null);
  $("#choiceModal").classList.remove("hidden");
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
const LANE_LABEL = { "-1":"Outer lane (+1) — costs 1 energy", 0:"Middle lane — free", 1:"Inner lane (−1) — gives 1 energy" };
const ui = {
  chooseLane(choices, title){ return choose(choices.map(o=>({ ...o, label:LANE_LABEL[o.energy] })), title, "lane"); },
  chooseCard(hand, title){ const pick = choose(hand.map((c,i)=>({ i, label:c })), title); return pick ? pick.i : null; },
  chooseChar(p, title){ const pick = choose(p.chars.map((c,i)=>({ i, label:c.name })).filter(o=>o.i!==p.activeIdx), title); return pick ? pick.i : null; },
  choosePlayer(pis, title){ const pick = choose(pis.map(pi=>{ const pl=S.players[pi];
    return { pi, label:`${pl.name} — ${pl.hp} HP, active ${activeChar(pl).name}` }; }), title); return pick ? pick.pi : null; },
  roll(){ return 1+Math.floor(Math.random()*6); },
  chooseRoll(rolls, title){ const pick = choose(rolls.map(r=>({ r, label:`${r}` })), title); return pick ? pick.r : null; },
  chooseNumber(min, max, title){ const pick = choose(Array.from({length:max-min+1}, (_,i)=>({ n:min+i, label:`${min+i}` })), title); return pick ? pick.n : null; },
  chooseSpace(ids, title){ const pick = choose(ids.map(id=>({ id, label:spaceLabel(id) })), title); return pick ? pick.id : null; },
  confirm(title){ const pick = choose([{ yes:true, label:"Yes" }, { yes:false, label:"No" }], title); return !!(pick && pick.yes); },
};

/* ========================= ACTIONS ========================= */
function useAttack(atkIndex){
  act(`${activeChar(S.players[S.current]).attacks[atkIndex].name}`, ()=>Rules.attackFlow(S, atkIndex, ui));
}

/* ========================= RENDER ========================= */
function render(){
  if(!pending) saveState();
  const p = S.players[S.current];
  $("#turnLabel").textContent = `${p.name}`;
  $("#phaseLabel").textContent = `• ${S.phase} • ${p.hp} HP • ${p.energy} ⚡ • ${S.deck.length} in deck`;

  const can = allowed(S);
  $("#endTurnBtn").disabled = !can.end;
  $("#undoBtn").disabled = !!pending || !undoStack.length;
  $("#undoBtn").title = undoStack.length ? `Undo: ${undoStack[undoStack.length-1].label}` : "Nothing to undo";
  const panel = $("#sidePanel");
  panel.innerHTML = "";

  panel.appendChild(h(`<h2 style="color:${p.color}">${p.name}</h2>`));
  const hpPct = Math.round(100*p.hp/p.maxHp);
  panel.appendChild(h(`<div class="stat-row"><span class="pill">HP ${p.hp}/${p.maxHp}</span>
    <div class="hpbar"><div style="width:${hpPct}%"></div></div></div>`));

  const eRow = h(`<div class="stat-row"><span class="pill energy">⚡ Energy: ${p.energy}</span></div>`);
  if(S.debug){   // free resources: Debug only
    eRow.appendChild(btn("+1", ()=>{ p.energy++; render(); }));
    eRow.appendChild(btn("−1", ()=>{ if(p.energy>0){p.energy--; render();} }));
  }
  panel.appendChild(eRow);

  const chRow = h(`<div class="chars"></div>`);
  p.chars.forEach((c,ci)=>{
    const m = document.createElement("div");
    m.className = "mini"+(ci===p.activeIdx?" active":"");
    m.innerHTML = `<img src="${ASSET.cards+c.img}"/><div>${c.name}${ci===p.activeIdx?" ★":""}</div><div>${typeOf(c.id)}</div>`;
    chRow.appendChild(m);
  });
  panel.appendChild(h(`<div class="section"><b>Characters</b></div>`));
  panel.appendChild(chRow);

  // The space the piece is on sets the realm; its effects follow the active character's type.
  panel.appendChild(h(`<div class="section"><b>Your piece</b></div>`));
  panel.appendChild(h(`<div style="font-size:12px">${spaceLabel(p.pos)}</div>`));

  const realm = Rules.realmOf(p.pos), mine = Rules.realmEffects(p);
  panel.appendChild(h(`<div class="section"><b>Realm effects</b></div>`));
  if(mine.length) mine.forEach(e=> panel.appendChild(h(`<div class="buff" style="font-size:12px"><b>${e.name}:</b> ${e.text}</div>`)));
  else panel.appendChild(h(`<div style="font-size:12px;color:var(--muted)">None for ${typeOf(activeChar(p).id)} ${realm ? `in ${realm}` : "outside a realm"}.</div>`));
  const all = h(`<details style="font-size:11px"><summary>All realm effects</summary></details>`);
  Rules.REALM_EFFECTS.forEach(e=> all.appendChild(h(`<div class="${mine.includes(e) ? "buff" : ""}" style="margin:2px 0"><b>${e.realm} · ${e.type}</b> — ${e.name}: ${e.text}</div>`)));
  panel.appendChild(all);

  if(p.effects.length) panel.appendChild(h(`<div style="font-size:11px;color:var(--good)">Active: ${p.effects.map(e=>e.card).join(" · ")}</div>`));

  // Only the active character attacks.
  panel.appendChild(h(`<div class="section"><b>Attacks — ${activeChar(p).name}</b></div>`));
  const atkWrap = h(`<div class="attacks"></div>`);
  activeChar(p).attacks.forEach((a,ai)=>{
    const cost = attackCost(p, ai, null, !!p.bonusAttack), costLabel = a.costOf ? "*" : cost;   // * = cost depends on roll/energy
    const kind = ["basic","skill","ultimate"][ai], bonuses = (a.target==="enemy" || a.area) ? Rules.attackerBonuses(p, kind, !!a.area) : [];
    const plus = bonuses.reduce((s,[,n])=>s+n, 0), cheaper = !a.costOf && cost < a.cost;
    const row = h(`<div class="atk"><span>${a.name} <span style="color:var(--muted)">— ${a.note}</span>${plus ? ` <span class="buff" title="Each hit: ${bonuses.map(([s,n])=>`${s} +${n}`).join(", ")}">(+${plus})</span>` : ""}</span><span class="cost${cheaper ? " buff" : ""}"${cheaper ? ` title="Base cost ${a.cost}⚡"` : ""}>${costLabel}⚡</span></div>`);
    const use = btn("Use", ()=> useAttack(ai));
    use.disabled = !can.attack || (!a.costOf && p.energy < cost);   // a cost set by the roll is checked at resolve time
    row.appendChild(use);
    atkWrap.appendChild(row);
  });
  panel.appendChild(atkWrap);
  const swRow = h(`<div class="controls"></div>`);
  p.chars.forEach((c,ci)=>{ if(ci===p.activeIdx) return;
    const sw = btn(`Switch to ${c.name}`, ()=> act(`Switch to ${c.name}`, ()=>Rules.switchActive(S, ci)));
    sw.disabled = !can.switchChar; swRow.appendChild(sw); });
  panel.appendChild(swRow);

  const dice = h(`<div class="section"><b>Dice & Movement</b></div>`);
  panel.appendChild(dice);
  const drow = h(`<div class="controls"></div>`);
  drow.appendChild(h(`<span id="dice">${shownRoll}</span>`));
  const rollB = btn("Roll 🎲", rollDice);
  rollB.disabled = !can.roll;
  drow.appendChild(rollB);
  if(Rules.supportActive(p, "Steady March")){
    const m = btn("Move exactly 3", ()=> act("Steady March", ()=>Rules.steadyMarch(S, ui))); m.disabled = S.phase!=="Move"; drow.appendChild(m);
  }
  if(Rules.supportActive(p, "Teleportation Spell")){
    const t = btn("Teleport (up to 3)", ()=> act("Teleportation Spell", ()=>Rules.teleportMove(S, ui))); t.disabled = S.phase!=="Move"; drow.appendChild(t);
  }
  panel.appendChild(drow);
  // Lanes are picked when the move reaches a realm entrance; until then these stay greyed out.
  const laneAsk = pending && pending.kind==="lane" ? pending : null;
  const lanes = h(`<div class="controls"></div>`);
  [[-1,"Outer lane (+1): costs 1⚡"],[0,"Middle lane: free"],[1,"Inner lane (−1): gives 1⚡"]].forEach(([e,label])=>{
    const k = laneAsk ? laneAsk.choices.findIndex(o=>o.energy===e) : -1;
    const b = btn(label, ()=>answer(k)); b.classList.add("lane"); b.disabled = k<0; lanes.appendChild(b);
  });
  panel.appendChild(lanes);
  if(laneAsk){ const t = h(`<div style="font-size:12px;color:var(--accent)"></div>`); t.textContent = laneAsk.title; panel.appendChild(t); }

  panel.appendChild(h(`<div class="section"><b>Support Slots (${(p.supports||[]).length}/2)</b></div>`));
  const slots = h(`<div class="supports"></div>`);
  for(let i=0;i<2;i++){
    const name = (p.supports||[])[i];
    if(name){
      const def = cardByName(name);
      const s = h(`<div class="slot filled"><div class="slot-name">${name}</div><div class="slot-text">${def?def.text:""}</div></div>`);
      const un = btn("Unequip", ()=> act(`Unequip ${name}`, ()=>{ const q = S.players[S.current]; q.supports.splice(i,1); S.discard.push(name); log(`${q.name} unequipped ${name}.`); }));
      un.disabled = !can.cards; s.appendChild(un);
      slots.appendChild(s);
    } else {
      slots.appendChild(h(`<div class="slot empty">empty slot</div>`));
    }
  }
  panel.appendChild(slots);

  panel.appendChild(h(`<div class="section"><b>Hand (${p.hand.length}/6)</b></div>`));
  const hand = h(`<div class="hand"></div>`);
  p.hand.forEach((card,ci)=>{
    const def = cardByName(card);
    const cls = def && def.cls ? ` · ${def.cls}` : "";
    const cc = h(`<div class="tcard ${def?def.type:''}">
      <div class="tcard-name">${card}</div>
      <div class="tcard-type">${def?def.type:''}${cls}</div>
      <div class="tcard-text">${def?def.text:''}</div>
    </div>`);
    cc.onclick = ()=> openCard(card, ci);
    hand.appendChild(cc);
  });
  panel.appendChild(hand);
  const handCtrls = h(`<div class="controls" style="margin-top:6px"></div>`);
  if(S.debug) handCtrls.appendChild(btn("Draw +1", ()=>{ drawCard(p,1); render(); }));
  const discardB = btn("Discard→+1⚡", ()=> act("Discard for energy", ()=>{
    const i = ui.chooseCard(p.hand, "Discard which card for +1 energy?"); if(i==null) return;
    const q = S.players[S.current], [c] = q.hand.splice(i, 1); S.discard.push(c); q.energy++; log(`${q.name} discarded ${c} for +1 energy.`);
  }));
  discardB.disabled = !can.cards || !p.hand.length; handCtrls.appendChild(discardB);
  if(Rules.supportActive(p, "Enchanted Library")){
    const lib = btn("Library: 2⚡ → draw 1", ()=>{ Rules.libraryDraw(S); render(); });
    lib.disabled = !can.cards || p.energy<2 || p.hand.length>=6; handCtrls.appendChild(lib);
  }
  if(Rules.supportActive(p, "Refined Strategy")){
    const rs = btn("Refined Strategy: swap a card", ()=> act("Refined Strategy", ()=>Rules.refinedSwap(S, ui.chooseCard(S.players[S.current].hand, "Discard which card to draw a new one?"))));
    rs.disabled = !can.cards || p.refinedUsed || !p.hand.length; handCtrls.appendChild(rs);
  }
  panel.appendChild(handCtrls);

  // Public information only: HP, characters, equipped supports and hand size. Card names in hand and energy stay hidden.
  panel.appendChild(h(`<div class="section"><b>Other players</b></div>`));
  S.players.forEach((o,oi)=>{
    if(oi===S.current) return;
    const box = h(`<div class="other"></div>`);
    const head = h(`<div class="stat-row"><b style="color:${o.color}"></b><span class="pill">${isOut(o) ? "Out" : `HP ${o.hp}/${o.maxHp}`}</span>
      <div class="hpbar"><div style="width:${Math.round(100*o.hp/o.maxHp)}%"></div></div></div>`);
    head.firstChild.textContent = o.name; box.appendChild(head);
    const chars = h(`<div style="font-size:12px"></div>`);
    chars.textContent = o.chars.map((c,ci)=>`${c.name}${ci===o.activeIdx ? " ★" : ""} (${typeOf(c.id)})`).join(" · ");
    box.appendChild(chars);
    const sup = h(`<div style="font-size:12px;color:var(--muted)"></div>`);
    sup.textContent = `Supports: ${o.supports.length ? o.supports.join(", ") : "none"} · Hand: ${o.hand.length} card${o.hand.length===1 ? "" : "s"}`;
    sup.title = o.supports.map(n=>`${n}: ${cardByName(n).text}`).join("\n");
    box.appendChild(sup);
    panel.appendChild(box);
  });

  if(S.debug){
    panel.appendChild(h(`<div class="section"><b>Manual Damage / Heal</b></div>`));
    panel.appendChild(buildDamageHelper());
  }

  panel.appendChild(h(`<div class="section"><b>Log</b></div>`));
  const logEl = h(`<div class="log"></div>`);
  S.log.forEach(l=> logEl.appendChild(h(`<div>${l}</div>`)));
  panel.appendChild(logEl);
  if(pending){   // only the pending choice can be answered
    panel.querySelectorAll("button:not(.lane)").forEach(b=>b.disabled = true);
    $("#endTurnBtn").disabled = true;
  }
}

function buildDamageHelper(){   // Debug only; acts on team HP and cannot bring a player back.
  const wrap = h(`<div></div>`);
  const psel = document.createElement("select");
  S.players.forEach((pl,i)=>{ const o=document.createElement("option"); o.value=i; o.textContent=`${pl.name} (${pl.hp}/${pl.maxHp})`; psel.appendChild(o); });
  const amt = h(`<input type="number" value="2" min="0" />`);
  const row = h(`<div class="controls" style="align-items:center"></div>`);
  [psel,amt].forEach(e=>{ e.style.background="var(--panel2)"; e.style.color="var(--text)"; e.style.border="1px solid var(--line)"; e.style.borderRadius="4px"; e.style.padding="3px"; row.appendChild(e); });
  row.appendChild(btn("Damage", ()=>{ loseHp(S.players[psel.value], +amt.value||0); Rules.settleTurn(S, ui); refresh(); }));
  row.appendChild(btn("Heal", ()=>{ const t=S.players[psel.value]; if(!isOut(t)){ t.hp=Math.min(t.maxHp,t.hp+(+amt.value||0)); } render(); renderTokens(); }));
  wrap.appendChild(row);
  return wrap;
}

/* --- Card modal --- */
let openCardIdx = null;
function openCard(card, idx){
  if(pending) return;
  openCardIdx = idx;
  const def = cardByName(card);
  $("#cardModalTitle").textContent = card;
  $("#cardModalType").textContent = def ? (def.type + (def.cls?` · ${def.cls}`:"")) : "";
  $("#cardModalText").textContent = def ? def.text : "";
  $("#cardModalNote").textContent = def && def.type==="support"
    ? "Playing a support card equips it to a support slot (max 2)."
    : (def && def.apply ? "Playing this auto-applies its effect." : "No auto-effect — apply the text manually, then it will be discarded.");
  $("#cardModal").classList.remove("hidden");
}
$("#cardClose").onclick = ()=> $("#cardModal").classList.add("hidden");
$("#cardPlay").onclick = ()=>{
  const p = S.players[S.current];
  if(openCardIdx==null){ $("#cardModal").classList.add("hidden"); return; }
  const name = p.hand[openCardIdx];
  const def = cardByName(name);
  if(def && def.type==="support"){
    if(!allowed(S).cards){ alert("Supports are equipped in the Main phase, before your action."); return; }
    if((p.supports||[]).length>=2){ alert("Both support slots are full — unequip one first."); return; }
  }
  $("#cardModal").classList.add("hidden");
  const i = openCardIdx;
  act(`${def && def.type==="support" ? "Equip" : "Play"} ${name}`, ()=> def && def.type==="support" ? Rules.equipSupport(S, i) : Rules.playEvent(S, i, ui));
};

/* ========================= BOARD TOKENS ========================= */
function sc(){ return S.scale || 1; }

// Pieces sit on their space's centre; pieces sharing a space fan out so all stay visible.
const SHARE_OFFSETS = [[0,0],[-14,-14],[14,14],[14,-14],[-14,14]];
function renderTokens(){
  const board = $("#board");
  board.querySelectorAll(".token").forEach(t=>t.remove());
  const seen = {};
  S.players.forEach((p, pi)=>{
    if(isOut(p)) return;   // eliminated players leave the board
    const s = SPACES[p.pos], k = seen[p.pos] = (seen[p.pos]||0) + 1;
    const [dx,dy] = SHARE_OFFSETS[(k-1) % SHARE_OFFSETS.length];
    const t = document.createElement("div");
    t.className = "token"+(pi===S.current?" active-pawn":"");
    t.style.left = (s.x*sc()+dx)+"px"; t.style.top = (s.y*sc()+dy)+"px";
    t.style.background = p.color; t.style.borderColor = p.color;
    t.textContent = pi+1;
    t.title = `${p.name} — ${spaceLabel(p.pos)}`;
    board.appendChild(t);
  });
}

/* ========================= HELPERS ========================= */
function h(html){ const d=document.createElement("div"); d.innerHTML=html.trim(); return d.firstChild; }
function btn(label, fn){ const b=document.createElement("button"); b.textContent=label; b.onclick=fn; return b; }

$("#endTurnBtn").onclick = endTurn;
$("#logBtn").onclick = downloadLog;
$("#undoBtn").onclick = undo;
$("#newGameBtn").onclick = ()=>{
  if(!confirm("Start a new game? This clears the saved game.")) return;
  clearSave(); S=null; pending=null; undoStack.length = 0; spare.length = 0;
  $("#game").classList.add("hidden");
  $("#setup").classList.remove("hidden");
  draft.reset();
};

/* ---- Zoom controls ---- */
$("#zoomIn").onclick = ()=> setZoom(+0.1);
$("#zoomOut").onclick = ()=> setZoom(-0.1);
$("#zoomFit").onclick = ()=> fitBoard();
$("#debugToggle").onchange = (e)=>{ S.debug = e.target.checked; render(); };

window.addEventListener("resize", ()=>{ if(S) applyScale(); });

/* ========================= BOOT ========================= */
if(loadState()){ enterGame(); }
