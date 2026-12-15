// Character selection screen. createDraft wires up #setup and calls onStart with each player's
// { charIds, activeIdx } once every team is complete.
function createDraft({ colors, cardPath, onStart }) {
  const $ = id => document.getElementById(id);
  const roster = window.Rules.ROSTER;
  const byId = new Map(roster.map(fighter => [fighter.id, fighter]));
  const tiers = ["Basic", "Skill", "Ultimate"];
  const typeIcons = {
    "Long Range": "long",
    "Close Range": "close-range",
    "Mage": "mage",
    "Brute": "brute",
    "Wildcard": "wild"
  };
  const teamSize = 3;
  const makeTeams = () => colors.map(() => ({ picks: [], starter: null }));
  let teams = makeTeams();
  let playerCount = 2;
  let current = 0;
  let focused = roster[0].id;
  const rosterButtons = new Map();
  const countButtons = Array.from(document.querySelectorAll("[data-count]"));

  function element(tag, className, content) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (content !== undefined) item.textContent = content;
    return item;
  }

  function icon(name, extra = "") {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const use = document.createElementNS(ns, "use");
    svg.setAttribute("class", "icon" + (extra ? " " + extra : ""));
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  function button(className, label) {
    const b = element("button", className);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    return b;
  }

  function image(fighter) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.src = cardPath + fighter.img;
    img.width = 280;
    img.height = 425;
    return img;
  }

  function art(fighter, className) {
    const frame = element("span", "art " + className);
    frame.append(image(fighter));
    return frame;
  }

  function announce(message) {
    $("announcement").textContent = message;
  }

  function playerName(index = current) {
    return "Player " + (index + 1);
  }

  function team() {
    return teams[current];
  }

  function remaining() {
    return teams.slice(0, playerCount).reduce((sum, t) => sum + teamSize - t.picks.length, 0);
  }

  function buildRoster() {
    $("roster-count").textContent = roster.length + " fighters";
    roster.forEach((fighter, index) => {
      const b = button("fighter");
      b.dataset.id = fighter.id;
      b.setAttribute("aria-controls", "detail");
      const copy = element("span", "fighter-copy");
      const meta = element("span", "fighter-meta");
      const hp = element("span", "fighter-hp");
      hp.append(icon("heart", "heart"), document.createTextNode(fighter.hp + " HP"));
      meta.append(element("span", "", window.Rules.typeOf(fighter.id)), hp);
      copy.append(element("span", "fighter-name", fighter.name), meta);
      const check = element("span", "pick-check");
      check.append(icon("check"));
      check.hidden = true;
      b.append(art(fighter, "thumbnail"), copy, check);
      b.addEventListener("click", () => {
        inspect(fighter.id);
        if (window.matchMedia("(max-width: 600px)").matches) {
          $("detail").scrollIntoView({ block: "start" });
        }
      });
      b.addEventListener("keydown", event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const columns = getComputedStyle($("roster")).gridTemplateColumns.split(" ").length;
        let next = index;
        switch (event.key) {
          case "ArrowRight": next++; break;
          case "ArrowLeft": next--; break;
          case "ArrowDown": next += columns; break;
          case "ArrowUp": next -= columns; break;
          case "Home": next = 0; break;
          case "End": next = roster.length - 1; break;
          default: return;
        }
        event.preventDefault();
        if (next >= 0 && next < roster.length) {
          const nextId = roster[next].id;
          rosterButtons.get(nextId).focus();
          inspect(nextId);
        }
      });
      rosterButtons.set(fighter.id, b);
      $("roster").append(b);
    });
  }

  function inspect(id) {
    focused = id;
    renderRoster();
    renderDetail();
    const fighter = byId.get(id);
    announce(fighter.name + ", " + window.Rules.typeOf(id) + ", " + fighter.hp + " HP. " +
      (team().picks.includes(id) ? "On your team." : "Abilities displayed."));
  }

  function renderRoster() {
    roster.forEach(fighter => {
      const b = rosterButtons.get(fighter.id);
      const picked = team().picks.includes(fighter.id);
      b.classList.toggle("picked", picked);
      b.setAttribute("aria-pressed", String(focused === fighter.id));
      b.setAttribute("aria-label",
        fighter.name + ", " + window.Rules.typeOf(fighter.id) + ", " + fighter.hp + " HP" +
        (picked ? ", on your team" : "") +
        (team().starter === fighter.id ? ", starter" : "")
      );
      b.querySelector(".pick-check").hidden = !picked;
    });
  }

  function energyCost(fighter, attack) {
    if (typeof attack.costOf !== "function") return String(attack.cost);
    if (fighter.id === "titan") return "All";
    if (fighter.id === "gambler") return "Roll ÷ 2";
    return "Variable";
  }

  function renderDetail() {
    const fighter = byId.get(focused);
    const type = window.Rules.typeOf(focused);
    if ($("portrait").dataset.id !== focused) {
      $("portrait").replaceChildren(image(fighter));
      $("portrait").dataset.id = focused;
      $("fighter-heading").textContent = fighter.name;
      $("fighter-type").replaceChildren(
        icon(typeIcons[type] || "shield", "type-icon"),
        document.createTextNode(type)
      );
      $("fighter-hp").textContent = fighter.hp + " HP";
      $("attacks").replaceChildren();
      fighter.attacks.forEach((attack, index) => {
        const tier = tiers[index];
        const row = element("article", "attack " + tier.toLowerCase());
        const symbol = element("div", "attack-symbol");
        symbol.append(icon(tier.toLowerCase()));
        const cost = energyCost(fighter, attack);
        const costLabel = element("span", "cost");
        const isRoll = typeof attack.costOf === "function" && fighter.id === "gambler";
        costLabel.append(
          icon("bolt", "energy-icon"),
          element("span", "sr-only", "Energy cost "),
          document.createTextNode(cost)
        );
        if (isRoll) {
          costLabel.title = "Half the roll, rounded down";
          costLabel.append(element("span", "sr-only", ", rounded down"));
        }
        let note = attack.note;
        if (isRoll && !/rounded down/i.test(note)) {
          note += " · Energy cost rounded down";
        }
        row.append(
          symbol,
          element("span", "attack-tier", tier),
          element("h3", "", attack.name),
          costLabel,
          element("p", "attack-note", note)
        );
        $("attacks").append(row);
      });
    }

    const picked = team().picks.includes(focused);
    const full = team().picks.length === teamSize;
    const pick = $("pick");
    pick.disabled = full && !picked;
    pick.classList.toggle("remove", picked);
    $("full-note").hidden = !full;
    const text = picked
      ? "Remove from team"
      : full ? "Team full" : "Add to team";
    pick.replaceChildren(icon(picked ? "close" : full ? "lock" : "plus"), document.createTextNode(text));
    pick.setAttribute("aria-label",
      picked ? "Remove " + fighter.name + " from " + playerName() + "’s team"
        : full ? "Team full. Remove a fighter to make room."
          : "Add " + fighter.name + " to " + playerName() + "’s team"
    );
    if (full) pick.setAttribute("aria-describedby", "full-note");
    else pick.removeAttribute("aria-describedby");
  }

  function renderSeats() {
    $("seats").replaceChildren();
    for (let i = 0; i < playerCount; i++) {
      const count = teams[i].picks.length;
      const b = button("seat", playerName(i) + ", " + count + " of " + teamSize + " fighters" +
        (i === current ? ", currently drafting" : ", switch to this player"));
      b.style.setProperty("--seat", colors[i]);
      b.dataset.seat = String(i);
      b.setAttribute("aria-pressed", String(i === current));
      b.append(
        icon(count === teamSize ? "check" : "shield", count === teamSize ? "complete" : ""),
        element("span", "", playerName(i)),
        element("span", "seat-count", count + "/" + teamSize)
      );
      b.addEventListener("click", () => {
        current = i;
        render();
        $("seats").children[i].focus({ preventScroll: true });
        announce(playerName() + " is drafting. " + team().picks.length + " of " + teamSize + " fighters selected.");
      });
      $("seats").append(b);
    }
    countButtons.forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.count) === playerCount)));
    $("draft-title").textContent = playerName() + " is drafting";
    const left = teamSize - team().picks.length;
    $("draft-instruction").textContent = left === 0
      ? "Team full. Remove a fighter to swap."
      : left === teamSize ? "Choose 3 different fighters."
      : "Choose " + left + " more fighter" + (left === 1 ? "." : "s.");
  }

  function renderSlots() {
    const t = team();
    $("team-title").textContent = playerName() + "’s team";
    $("team-hp").textContent = t.picks.reduce((sum, id) => sum + byId.get(id).hp, 0);
    $("slots").replaceChildren();
    for (let index = 0; index < teamSize; index++) {
      const id = t.picks[index];
      if (!id) {
        const empty = element("div", "team-slot empty");
        empty.append(icon("plus"), element("span", "", "Slot " + (index + 1)));
        empty.setAttribute("aria-label", "Empty slot " + (index + 1));
        $("slots").append(empty);
        continue;
      }

      const fighter = byId.get(id);
      const active = t.starter === id;
      const slot = element("div", "team-slot" + (active ? " starter" : ""));
      const choose = button("choose-starter",
        fighter.name + ", " + fighter.hp + " HP, " + (active ? "starting active fighter" : "make starting active fighter"));
      choose.setAttribute("aria-pressed", String(active));
      choose.title = active ? fighter.name + " starts active" : "Start with " + fighter.name;
      const copy = element("span", "slot-copy");
      const label = element("span", "starter-label");
      label.append(icon("star"), document.createTextNode(active ? "Starter" : "Set starter"));
      copy.append(element("span", "slot-name", fighter.name), label);
      choose.append(art(fighter, "slot-art"), copy);
      choose.addEventListener("click", () => {
        t.starter = id;
        renderSlots();
        renderRoster();
        renderStart();
        $("slots").children[index].querySelector(".choose-starter").focus({ preventScroll: true });
        announce(fighter.name + " will start active for " + playerName() + ".");
      });

      const remove = button("remove-pick", "Remove " + fighter.name + " from team");
      remove.title = "Remove " + fighter.name;
      remove.append(icon("close"));
      remove.addEventListener("click", () => {
        removeFighter(id);
        const nextSlot = $("slots").children[Math.min(index, team().picks.length - 1)];
        if (nextSlot) nextSlot.querySelector(".remove-pick").focus({ preventScroll: true });
        else rosterButtons.get(id).focus();
      });
      slot.append(choose, remove);
      $("slots").append(slot);
    }
    $("hint-text").textContent = t.picks.length === 0
      ? "Your first pick starts active. Select a teammate to change it."
      : "Select a teammate to make them your starting fighter.";
  }

  function renderStart() {
    const missing = remaining();
    const start = $("start");
    const status = $("start-status");
    start.disabled = missing !== 0;
    start.replaceChildren(
      icon(missing ? "lock" : "arrow"),
      document.createTextNode("Start Game")
    );
    status.classList.toggle("ready", missing === 0);
    if (missing) {
      const unfinished = teams.slice(0, playerCount).filter(t => t.picks.length < teamSize).length;
      status.textContent = missing + " pick" + (missing === 1 ? "" : "s") + " left across " +
        unfinished + " team" + (unfinished === 1 ? "" : "s");
    } else {
      status.textContent = "All teams complete";
    }
  }

  function render() {
    $("setup").style.setProperty("--player", colors[current]);
    renderSeats();
    renderRoster();
    renderDetail();
    renderSlots();
    renderStart();
  }

  function removeFighter(id) {
    const t = team();
    const index = t.picks.indexOf(id);
    if (index < 0) return;
    t.picks.splice(index, 1);
    if (t.starter === id) t.starter = t.picks[0] || null;
    render();
    announce(byId.get(id).name + " removed from " + playerName() + "’s team. " +
      t.picks.length + " of " + teamSize + " selected." +
      (t.starter ? " " + byId.get(t.starter).name + " starts active." : ""));
  }

  $("pick").addEventListener("click", () => {
    const t = team();
    if (t.picks.includes(focused)) {
      removeFighter(focused);
      return;
    }
    if (t.picks.length >= teamSize) return;
    const previous = current;
    const fighterName = byId.get(focused).name;
    t.picks.push(focused);
    if (!t.starter) t.starter = focused;
    if (t.picks.length === teamSize) {
      for (let offset = 1; offset < playerCount; offset++) {
        const next = (current + offset) % playerCount;
        if (teams[next].picks.length < teamSize) {
          current = next;
          break;
        }
      }
    }
    render();
    let message = fighterName + " added to " + playerName(previous) + "’s team.";
    if (previous !== current) {
      message += " Team complete. " + playerName() + " is now drafting.";
    } else if (remaining() === 0) {
      message += " All teams complete. Start Game is available.";
    } else {
      message += " " + t.picks.length + " of " + teamSize + " selected.";
    }
    announce(message);
  });

  countButtons.forEach(b => {
    b.addEventListener("click", () => {
      const count = Number(b.dataset.count);
      if (count === playerCount) return;
      playerCount = count;
      if (current >= playerCount) current = 0;
      if (team().picks.length === teamSize) {
        const next = teams.slice(0, playerCount).findIndex(t => t.picks.length < teamSize);
        if (next !== -1) current = next;
      }
      render();
      announce(playerCount + " players. " + playerName() + " is drafting.");
    });
  });

  function reset() {
    teams = makeTeams();
    current = 0;
    playerCount = 2;
    focused = roster[0].id;
    render();
    $("main").scrollTop = 0;
    announce("Draft reset. Two players. Player 1 is drafting.");
  }
  $("reset").addEventListener("click", reset);

  $("start").addEventListener("click", () => {
    if (remaining() !== 0) return;
    onStart(teams.slice(0, playerCount).map(t => ({ charIds: t.picks.slice(), activeIdx: t.picks.indexOf(t.starter) })));
  });

  buildRoster();
  render();
  return { reset };
}
