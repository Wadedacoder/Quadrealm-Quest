// The board screen: draws the game state and turns clicks into actions. Uses S, pending, act and ui from game.js.
const SPACE_INFO = { "Embark":["flag","Start"], "Draw 1 more card":["draw","Draw a card"], "Discard one card":["discard","Discard a card"], "Discard 1 card, then draw 2":["cycle","Discard 1, draw 2"],
  "Gain 1 energy":["energy-up","+1 energy"], "Lose 2 energy":["energy-down","−2 energy"], "Heal 2 HP":["heal","Heal 2"], "Lose 3 Health":["hurt","Lose 3 HP"], "Move back 1 space":["back","Back 1 space"],
  "Change your character":["switch","Free switch"], "Basic Attack +1 Damage":["basic","Basic +1"], "Skill +1 Damage":["skill","Skill +1"], "Ultimate +1 Damage":["ultimate","Ultimate +1"],
  "Attack deals +1 damage":["attack","Attacks +1"], "Attack costs 1 less energy":["cheap","Attacks −1⚡"], "Next Event Card Effect Doubled":["double","Event ×2"] };
const TYPE_ICON = { "Long Range":"long", "Close Range":"close", "Mage":"mage", "Brute":"brute" };
const REALM_COLOR = { "Mountain":"#e8c33a", "Forest":"#3ecf6b", "Volcano":"#ff7a3c", "Hot Spring":"#2cc9e6" };
const EFFECT_SHORT = { "Eagle's View":"Area attacks +1", "Relentless Assault":"Free extra skill", "Natural Cover":"Take 2 less damage", "Forager's Resilience":"Heal 2 each turn",
  "Molten Power":"Healing hits rivals", "Heated Edge":"Attacks +2", "Rejuvenating Waters":"Healing +1", "Unyielding Fury":"No self-damage" };
// Where each face is on its card (x, y in the 280×425 layout) and how far to zoom in.
const FACE = { archer:[140,100,3.6], ballista:[128,96,2.7], knight:[140,106,3.6], samurai:[140,127,3.6], cleric:[140,114,3.6], necromancer:[140,107,3.6], berserker:[140,105,2.7], titan:[140,102,3.6], gambler:[132,100,2.7], tactician:[146,100,2.7] };
// Pieces on the same space fan out, so each can be seen and clicked (percent of the board).
const SHARE = [[0,0],[4.8,-1.8],[-4.8,-1.8],[0,5]];

let aim = null;         // index of the opponent attacks are aimed at
let shownStep = null;   // a new step starts with the panels scrolled to the top

/* ---- Small pieces ---- */
const esc = (t)=> String(t).replace(/[&<>"]/g, c=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const icon = (name)=> `<img class="ic" src="art/${name}.png" alt="">`;
const cardSrc = (c)=> esc(encodeURI(ASSET.cards + c.img));
const art = (c)=> `<span class="art"><img src="${cardSrc(c)}" alt=""></span>`;
function face(c, cls=""){ const [x,y,z] = FACE[c.id]; return `<span class="face ${cls}"><img src="${cardSrc(c)}" alt="" style="width:${z*100}%;left:${50-x/280*z*100}%;top:${50-y/280*z*100}%"></span>`; }
const hpBar = (p)=> `<span class="bar"><i style="width:${100*p.hp/p.maxHp}%"></i></span>`;
const tip = (title, text="")=> `data-tip="${esc(title)}" data-tip2="${esc(text)}"`;
const spaceName = (id)=> { const t = SPACES[id].text; return t ? SPACE_INFO[t][1] : "Empty space"; };
const spaceIcon = (id)=> { const t = SPACES[id].text; return t ? icon(SPACE_INFO[t][0]) : `<span class="ic none"></span>`; };
const realmFx = (realm)=> Rules.REALM_EFFECTS.filter(e=>e.realm===realm);
const canDo = ()=> { const can = allowed(S); if(pending) Object.keys(can).forEach(k=>{ can[k] = false; }); return can; };   // only the pending choice can be answered
const laneChoice = ()=> pending && pending.kind==="lane" ? pending : null;

/* ---- Left: the turn, then your action ---- */
function guideHtml(p, can){
  const lane = laneChoice(), g = Guide.turnGuide(S, lane && { realm:Rules.realmOf(lane.choices[0].to) });
  const steps = Guide.STEPS.map((name,i)=>{
    const done = g.step==null || i<g.step, skipped = i===0 && done && g.moveSkipped;
    return `<li class="${i===g.step ? "now" : done ? "done" : ""}"${i===g.step ? ' aria-current="step"' : ""}><span class="num">${skipped ? "–" : done ? "✓" : i+1}</span>${name}${skipped ? " (skipped)" : ""}</li>`; }).join("");
  let buttons = "";
  if(lane) buttons = LANES.map(l=>{ const k = lane.choices.findIndex(o=>o.energy===l.energy), o = lane.choices[k];
    return `<button class="lane" data-do="lane" data-k="${k}" ${o ? "" : "disabled"}>${o && o.lands ? spaceIcon(o.lands) : `<span class="ic none"></span>`}<span><b>${!o ? "You need 1⚡ for this lane" : o.lands ? spaceName(o.lands) : "Past the next entrance"}</b><small>${l.name} · ${l.price}</small></span></button>`; }).join("");
  else if(can.roll) buttons = `<button class="go" data-do="roll">Roll the die</button>`
    + (Rules.supportActive(p, "Steady March") ? `<button data-do="march">Steady March: move exactly 3</button>` : "")
    + (Rules.supportActive(p, "Teleportation Spell") ? `<button data-do="teleport">Teleport up to 3 spaces</button>` : "");
  else if(can.end && g.step===2) buttons = `<button class="go" data-do="end">End turn ▶</button>`;
  const lines = Guide.justHappened(S.history).slice(-4);
  return `<div role="status"><h2>${esc(p.name)}'s turn</h2><ol class="steps">${steps}</ol><h1 class="guide-title">${esc(g.title)}</h1><p class="guide-detail">${esc(g.detail)}</p></div>
    ${buttons ? `<div class="guide-actions">${buttons}</div>` : ""}
    ${lines.length ? `<div class="happened"><b>Just happened</b><ul>${lines.map(l=>`<li>${esc(l)}</li>`).join("")}</ul></div>` : ""}`;
}
function targetsHtml(can){
  const foes = Rules.opponents(S, S.current);
  if(!can.attack || foes.length<2) return "";
  return `<div class="targets" role="group" aria-label="Target"><span class="lbl">Target</span>${foes.map(i=>{ const q = S.players[i];
    return `<button data-do="aim" data-i="${i}" aria-pressed="${i===aim}" style="--p:${q.color}">${face(activeChar(q))}<span>${esc(q.name)}<small>${q.hp} HP</small></span></button>`; }).join("")}</div>`;
}
function resultText(shown, p){
  if(!shown) return "";
  if(shown.random) return "depends on the roll";
  const me = shown.change[S.current], rest = shown.change.map((n,i)=>[n,S.players[i],i]).filter(([n,,i])=>n<0 && i!==S.current).sort((x,y)=>(y[2]===aim)-(x[2]===aim));
  const out = rest.map(([n,q])=> q.hp+n<=0 ? `${q.name} is out!` : rest.length>1 ? `${q.name.replace("Player ","P")} −${-n}` : `−${-n} HP`);
  if(me) out.push(`you ${me>0 ? "+" : "−"}${Math.abs(me)}`);
  return out.join(" · ");
}
function actionHtml(p, can, why){
  const c = activeChar(p);
  const attacks = c.attacks.map((a,i)=>{
    const cost = attackCost(p, i, null, !!p.bonusAttack), short = !a.costOf && p.energy<cost, ok = can.attack && !short, shown = ok ? Guide.preview(S, i, aim) : null;
    const price = a.costOf ? (c.id==="titan" ? "All⚡" : "Roll÷2⚡") : `${cost}⚡`, cheaper = !a.costOf && cost<a.cost;
    return `<button class="atk" data-do="attack" data-i="${i}" ${ok ? "" : "disabled"}>${icon(["basic","skill","ultimate"][i])}<span class="body"><b>${esc(a.name)}</b><small>${esc(a.note)}</small>${ok ? Guide.reasons(S, i, aim).map(r=>`<span class="why ${r.good ? "" : "bad"}">${esc(r.text)}</span>`).join("") : ""}</span>
      <span class="side"><em class="${cheaper ? "cheaper" : ""}"${cheaper ? ` title="Normally ${a.cost}⚡"` : ""}>${price}</em><strong>${can.attack && short ? `need ${cost-p.energy} more⚡` : esc(resultText(shown, p))}</strong></span></button>`; }).join("");
  const realm = Rules.realmOf(p.pos);
  const swaps = p.chars.map((o,i)=>{ if(i===p.activeIdx) return ""; const e = realm && realmFx(realm).find(x=>x.type===typeOf(o.id));
    return `<button data-do="swap" data-i="${i}" ${can.switchChar ? "" : "disabled"}>${face(o)}${esc(o.name)}${e ? `<span class="why">${EFFECT_SHORT[e.name]}</span>` : ""}</button>`; }).join("");
  const skip = can.end && S.phase!=="After" && !can.roll || p.bonusAttack && can.end ? `<button class="skip" data-do="end">${p.bonusAttack ? "End turn" : "End turn without an action"}</button>` : "";
  return `<div class="fighter">${art(c)}<div><h3>${esc(c.name)}</h3><small>${typeOf(c.id)}</small></div><span class="energy" ${tip("Energy", "Pays for attacks and outer lanes. You gain 1 each turn.")}>⚡ ${p.energy}</span></div>
    ${why.action ? `<p class="blocked">${why.action}</p>` : ""}${targetsHtml(can)}<div class="atks">${attacks}</div><div class="swaps"><span class="lbl">or switch to</span>${swaps}</div>${skip}`;
}

/* ---- Right: cards, supports, realm, reference ---- */
function cardsHtml(p, can){
  const cards = p.hand.map((name,i)=>{ const c = cardByName(name), stop = pending ? "Make your choice first" : Guide.cardBlocked(S, name), fits = Rules.typeActive(p, c), support = c.type==="support";
    return `<article class="card ${c.type} ${stop || !fits ? "dim" : ""}"><b>${esc(name)}</b><small>${c.type}${c.cls ? ` · ${c.cls}` : ""}</small><p>${esc(c.text)}</p>${fits ? "" : `<p class="warn">Needs an active ${c.cls} character</p>`}
      <button data-do="play" data-i="${i}" ${stop ? "disabled" : ""} aria-label="${support ? "Equip" : "Play"} ${esc(name)}">${stop || (support ? "Equip" : fits ? "Play" : "Play anyway")}</button></article>`; }).join("");
  const extra = `<button data-do="discard" ${can.cards && p.hand.length ? "" : "disabled"}>Discard a card for 1⚡</button>`
    + (Rules.supportActive(p, "Enchanted Library") ? `<button data-do="library" ${can.cards && p.energy>=2 && p.hand.length<6 ? "" : "disabled"}>Library: 2⚡ → draw 1</button>` : "")
    + (Rules.supportActive(p, "Refined Strategy") ? `<button data-do="refined" ${can.cards && !p.refinedUsed && p.hand.length ? "" : "disabled"}>Refined Strategy: swap a card</button>` : "");
  const sup = p.supports.map((name,i)=>`<div class="equipped"><span><b>${esc(name)}</b><small>${esc(cardByName(name).text)}</small></span><button data-do="unequip" data-i="${i}" ${can.cards ? "" : "disabled"}>Unequip</button></div>`).join("");
  return `<h4>Your cards (${p.hand.length}/6)</h4>${cards ? `<div class="hand">${cards}</div>` : `<p class="none-yet">No cards in hand.</p>`}<div class="row">${extra}</div>${sup ? `<h4>Your supports (${p.supports.length}/2)</h4>${sup}` : ""}`;
}
function realmHtml(p){
  const lane = laneChoice(), here = Rules.realmOf(p.pos), realm = lane ? Rules.realmOf(lane.choices[0].to) : here;
  if(!realm) return `<h4>Where you are</h4><div class="rcard"><h3>Corridor</h3><p>No realm effects here.</p></div>`;
  return `<h4>Where you are</h4><div class="rcard" style="--r:${REALM_COLOR[realm]};--img:url(art/${realm.toLowerCase().replace(" ","")}.jpg)"><h3>${realm}${here===realm ? "" : " <small>you're about to enter</small>"}</h3>${realmFx(realm).map(e=>{
    const who = p.chars.filter(c=>typeOf(c.id)===e.type), on = Rules.activeType(p)===e.type;
    return `<div class="re ${on ? "on" : who.length ? "could" : ""}">${icon(TYPE_ICON[e.type])}<div><b>${e.name}</b><p>${e.text}</p><small>${on ? (here===realm ? `✓ Active for your ${activeChar(p).name}` : `Will work for your ${activeChar(p).name}`) : who.length ? `Works with ${who.map(c=>c.name).join(" or ")} active` : `Needs a ${e.type} character`}</small></div></div>`; }).join("")}</div>`;
}
const keyHtml = ()=> `<details class="ref" data-ref="key"><summary>What the spaces do</summary><ul class="key">${Object.entries(SPACE_INFO).filter(([t])=>t!=="Embark").map(([t,[i,n]])=>`<li ${tip(t)}>${icon(i)}${n}</li>`).join("")}</ul></details>`;
const logHtml = ()=> `<details class="ref" data-ref="log"><summary>Game log</summary><div class="log">${S.log.map(l=>`<div>${esc(l)}</div>`).join("")}</div></details>`;

/* ---- Middle: the board ---- */
// Public information only: cards in hand are counted and energy stays hidden.
function plateHtml(p, i){
  return `<section class="plate c${i} ${i===S.current ? "me" : ""} ${isOut(p) ? "out" : ""}" style="--p:${p.color}" aria-label="${esc(p.name)}">${face(activeChar(p), "big")}<div><b>${esc(p.name)}</b>${hpBar(p)}<small>${isOut(p) ? "Out" : `${p.hp}/${p.maxHp} HP`}</small></div>
    <div class="bench">${p.chars.map((c,k)=>k===p.activeIdx ? "" : `<span ${tip(c.name, typeOf(c.id))}>${face(c)}</span>`).join("")}<small ${tip("Cards in hand")}>${p.hand.length}🂠</small></div>
    <div class="sup">${[0,1].map(k=>{ const n = p.supports[k]; return n ? `<span ${tip(n, cardByName(n).text)}>${esc(n)}</span>` : `<span class="mt">empty slot</span>`; }).join("")}</div></section>`;
}
function boardHtml(p){
  const lane = laneChoice(), reach = {}, path = {}, dest = {};
  if(S.phase==="Move" && !pending && S.winner==null){ let at = [p.pos]; for(let n=1;n<=6;n++){ at = [...new Set(at.flatMap(id=>Rules.nextOptions(id).map(o=>o.to)))]; at.forEach(id=>{ reach[id] ??= n; }); } }
  if(lane) lane.choices.forEach((o,k)=>{ if(!o.lands) return; dest[o.lands] = k; for(let id=o.to;;id=SPACES[id].next[0].to){ path[id] = true; if(id===o.lands) break; } });
  const spaces = Object.values(SPACES).map(s=>{ const info = SPACE_INFO[s.text], fork = s.next.length>1, k = dest[s.id], tag = k!=null ? "button" : "span";
    return `<${tag} class="space ${info ? "" : "empty"} ${fork ? "fork" : ""} ${reach[s.id] ? "reach" : ""} ${path[s.id] ? "path" : ""} ${k!=null ? "dest" : ""}" style="left:${s.x/32.16}%;top:${s.y/32.13}%;--r:${REALM_COLOR[s.realm] || "#d9d4c0"}" ${k!=null ? `data-do="lane" data-k="${k}" aria-label="${lane.choices[k].label}: ${spaceName(s.id)}"` : ""} ${tip(s.text || (fork ? "Choose a lane here" : "Empty space"), s.realm || "Corridor")}>${info ? icon(info[0]) : fork ? `<span class="split">⑂</span>` : ""}${reach[s.id] ? `<span class="n">${reach[s.id]}</span>` : ""}</${tag}>`; }).join("");
  const here = Rules.realmOf(p.pos), look = lane ? Rules.realmOf(lane.choices[0].to) : here, type = Rules.activeType(p);
  const signs = Object.keys(REALM_COLOR).map(r=>`<div class="sign s-${r.replace(" ","")} ${r===look ? "look" : ""}" style="--r:${REALM_COLOR[r]}"><b>${r}</b>${realmFx(r).map(e=>`<span class="${e.type!==type ? "" : r===here ? "on" : "mine"}" ${tip(`${e.name} (${e.type})`, e.text)}>${icon(TYPE_ICON[e.type])}<em>${EFFECT_SHORT[e.name]}</em></span>`).join("")}</div>`).join("");
  const sharing = {}, can = canDo();
  const tokens = S.players.map((q,i)=>{ if(isOut(q)) return ""; const s = SPACES[q.pos], k = sharing[q.pos] = (sharing[q.pos]||0)+1, me = i===S.current, foe = !me && can.attack, tag = foe ? "button" : "span";
    const buffs = Rules.realmEffects(q).map(e=>`<span class="buff ${me ? "" : "small"}" ${tip(e.name, e.text)}>${icon(TYPE_ICON[e.type])}${me ? EFFECT_SHORT[e.name] : ""}</span>`).join("");
    return `<${tag} class="token ${me ? "active-pawn" : ""} ${foe && i===aim ? "aimed" : ""}" ${foe ? `data-do="aim" data-i="${i}" aria-label="Target ${esc(q.name)}"` : ""} style="left:${s.x/32.16+SHARE[k-1][0]}%;top:${s.y/32.13+SHARE[k-1][1]}%;--p:${q.color}" ${tip(`${q.name} · ${activeChar(q).name}`, spaceLabel(q.pos))}>${face(activeChar(q))}${buffs}<b>${i+1}</b></${tag}>`; }).join("");
  const rolled = [...Guide.justHappened(S.history)].reverse().map(l=>/ rolled (\d)/.exec(l)).find(Boolean);
  return `<img class="bg" src="art/board.jpg" alt="">${look ? `<div class="zone z-${look.replace(" ","")}" style="--r:${REALM_COLOR[look]}"></div>` : ""}${spaces}${signs}${S.players.map(plateHtml).join("")}${tokens}${rolled ? `<div class="die" aria-hidden="true">${rolled[1]}</div>` : ""}`;
}

/* ---- Drawing ---- */
function render(){
  if(!pending) saveState();
  const p = S.players[S.current], can = canDo(), why = Guide.blocked(S, !!pending), foes = Rules.opponents(S, S.current);
  if(!foes.includes(aim)) aim = foes[0] ?? null;
  $("#phaseLabel").textContent = `${S.deck.length} cards left in deck`;
  $("#undoBtn").disabled = !!pending || !undoStack.length;
  $("#undoBtn").title = undoStack.length ? `Undo: ${undoStack[undoStack.length-1].label}` : "Nothing to undo";
  const open = new Set([...document.querySelectorAll("#game details[open]")].map(d=>d.dataset.ref)), hadFocus = $("#turn").contains(document.activeElement);
  $("#game").style.setProperty("--p", p.color);
  $("#guide").innerHTML = guideHtml(p, can);
  $("#action").innerHTML = actionHtml(p, can, why);
  $("#cards").innerHTML = cardsHtml(p, can) + realmHtml(p) + keyHtml() + logHtml();
  $("#board").innerHTML = boardHtml(p); $("#board").classList.toggle("choosing", !!laneChoice());
  if(S.debug) $("#cards").prepend(debugPanel(p));
  document.querySelectorAll("#game details").forEach(d=>{ d.open = open.has(d.dataset.ref); });
  const step = [S.current, S.phase, !!pending].join();
  if(step!==shownStep){ shownStep = step; ["#turn","#cards","#panels"].forEach(id=>{ $(id).scrollTop = 0; }); }
  if(hadFocus) $("#guide").focus({ preventScroll:true });
  $("#tip").hidden = true;
}
function debugPanel(p){   // Debug only: free resources, and damage that acts on team HP
  const box = document.createElement("div"), who = document.createElement("select"), amount = document.createElement("input"); box.className = "row debug";
  S.players.forEach((q,i)=> who.add(new Option(`${q.name} (${q.hp}/${q.maxHp})`, i))); amount.type = "number"; amount.value = 2; amount.min = 0;
  const add = (label, fn)=>{ const b = btn(label, fn); b.disabled = !!pending; box.appendChild(b); };
  box.append(who, amount);
  add("Damage", ()=>{ loseHp(S.players[who.value], +amount.value||0); Rules.settleTurn(S, ui); refresh(); });
  add("Heal", ()=>{ const t = S.players[who.value]; if(!isOut(t)) t.hp = Math.min(t.maxHp, t.hp+(+amount.value||0)); render(); });
  add("Energy +1", ()=>{ p.energy++; render(); });
  add("Energy −1", ()=>{ if(p.energy) p.energy--; render(); });
  add("Draw", ()=>{ drawCards(S, p, 1); render(); });
  if(allowed(S).roll) add("End turn", endTurn);
  return box;
}

/* ---- Clicks ---- */
const me = ()=> S.players[S.current];
const DO = {
  roll: ()=> rollDice(), end: ()=> endTurn(), lane: d=> answer(+d.k), aim: d=>{ aim = +d.i; render(); }, attack: d=> useAttack(+d.i),
  swap: d=> act(`Switch to ${me().chars[d.i].name}`, ()=>Rules.switchActive(S, +d.i)),
  march: ()=> act("Steady March", ()=>Rules.steadyMarch(S, ui)), teleport: ()=> act("Teleportation Spell", ()=>Rules.teleportMove(S, ui)),
  play(d){ const i = +d.i, name = me().hand[i]; if(Guide.cardBlocked(S, name)) return;
    const support = cardByName(name).type==="support"; act(`${support ? "Equip" : "Play"} ${name}`, ()=> support ? Rules.equipSupport(S, i) : Rules.playEvent(S, i, ui)); },
  unequip(d){ const i = +d.i, name = me().supports[i]; act(`Unequip ${name}`, ()=>{ me().supports.splice(i, 1); S.discard.push(name); log(`${me().name} unequipped ${name}.`); }); },
  discard: ()=> act("Discard for energy", ()=>{ const q = me(), i = ui.chooseCard(q.hand, "Discard which card for +1 energy?"); if(i==null) return;
    const [c] = q.hand.splice(i, 1); S.discard.push(c); q.energy++; log(`${q.name} discarded ${c} for +1 energy.`); }),
  library: ()=> act("Enchanted Library", ()=>Rules.libraryDraw(S)), refined: ()=> act("Refined Strategy", ()=>Rules.refinedSwap(S, ui.chooseCard(me().hand, "Discard which card to draw a new one?"))),
};
document.querySelector("#game").addEventListener("click", e=>{ const b = e.target.closest("[data-do]"); if(b && !b.disabled) DO[b.dataset.do](b.dataset); });

/* ---- Hover notes ---- */
document.addEventListener("mouseover", e=>{
  const t = e.target.closest("#game [data-tip]"), box = document.querySelector("#tip"); box.hidden = !t; if(!t) return;
  box.innerHTML = `<b>${esc(t.dataset.tip)}</b>${t.dataset.tip2 ? `<small>${esc(t.dataset.tip2)}</small>` : ""}`;
  const r = t.getBoundingClientRect(), up = r.top>box.offsetHeight+60;
  box.style.left = `${Math.min(innerWidth-box.offsetWidth-8, Math.max(8, r.left+r.width/2-box.offsetWidth/2))}px`; box.style.top = `${up ? r.top-box.offsetHeight-8 : r.bottom+8}px`;
});
