// ui.js
// DOM rendering + accessibility + interaction wiring (no rule logic).

import { cardShort, cardType, rankLabel, suitSymbol, clamp } from "./utils.js";

export function createUI(root = document) {
  const $ = (sel) => root.querySelector(sel);

  const els = {
    healthFill: $("#healthFill"),
    healthText: $("#healthText"),
    weaponValue: $("#weaponValue"),
    weaponLast: $("#weaponLast"),
    turnText: $("#turnText"),
    deckText: $("#deckText"),
    discardText: $("#discardText"),
    avoidState: $("#avoidState"),
    modeText: $("#modeText"),
    potionUsedText: $("#potionUsedText"),
    resolvedText: $("#resolvedText"),
    roomGrid: $("#roomGrid"),
    roomSubtitle: $("#roomSubtitle"),
    controlHint: $("#controlHint"),

    logList: $("#logList"),
    btnClearLog: $("#btnClearLog"),

    btnNew: $("#btnNew"),
    btnRestart: $("#btnRestart"),
    btnFace: $("#btnFace"),
    btnAvoid: $("#btnAvoid"),

    helpModal: $("#helpModal"),
    btnHelp: $("#btnHelp"),

    endModal: $("#endModal"),
    endOutcome: $("#endOutcome"),
    endScore: $("#endScore"),
    endHealth: $("#endHealth"),
    endExplain: $("#endExplain"),
    btnEndRestart: $("#btnEndRestart"),
    btnEndNew: $("#btnEndNew"),

    // Debug
    btnDebug: $("#btnDebug"),
    debugPanel: $("#debugPanel"),
    seedText: $("#seedText"),
    toggleDeckOrder: $("#toggleDeckOrder"),
    deckOrderText: $("#deckOrderText"),
    deckOrderPre: $("#deckOrderPre"),

    stateOutcome: $("#stateOutcome"),
  };

  return {
    els,
    render,
    renderLog,
    openHelp,
    openEnd,
    setDebugVisible,
    renderDebug,
  };
}

/* ================= CARD ART SYSTEM =================
   - Images live in /images
   - Multiple variants chosen stable per card (card.id hashed)
==================================================== */

const IMG_BASE = "./images/";

const ART = {
  back: ["deck.jpg"],
  spade: ["spade-1.jpg", "spade-2.jpg", "spade-3.jpg"],
  club: ["club-1.jpg", "club-2.jpg", "club-3.jpg"],
  diamond: ["diamond-1.jpg", "diamond-2.jpg", "diamond-3.jpg"],
  heart: ["heart.jpg"],
};

const artCache = new Map();

function hashToIndex(str, max) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
  }
  return Math.abs(h) % max;
}

function getCardArt(card) {
  if (artCache.has(card.id)) return artCache.get(card.id);

  let key;
  switch (card.suit) {
    case "♠":
      key = "spade";
      break;
    case "♣":
      key = "club";
      break;
    case "♦":
      key = "diamond";
      break;
    case "♥":
      key = "heart";
      break;
    default:
      key = "back";
  }

  const list = ART[key] || ART.back;
  const idx = list.length === 1 ? 0 : hashToIndex(card.id, list.length);
  const src = IMG_BASE + list[idx];

  artCache.set(card.id, src);
  return src;
}

export function render(ui, state, view) {
  const { els } = ui;

  // HUD
  els.healthText.textContent = String(state.health);
  const pct = clamp(state.health / state.maxHealth, 0, 1);
  els.healthFill.style.transform = `scaleX(${pct})`;
  els.healthFill.setAttribute(
    "aria-label",
    `Health ${state.health} out of ${state.maxHealth}`
  );

  if (state.weapon) {
    els.weaponValue.textContent = `♦${state.weapon.value}`;
    const last =
      state.weapon.defeated?.length ?? 0
        ? state.weapon.defeated[state.weapon.defeated.length - 1]
        : "—";
    els.weaponLast.textContent = String(last);
  } else {
    els.weaponValue.textContent = "—";
    els.weaponLast.textContent = "—";
  }

  els.turnText.textContent = String(state.turn);
  els.deckText.textContent = String(state.deck.length);
  els.discardText.textContent = String(state.discard.length);

  // Avoid state
  els.avoidState.textContent = view.canAvoid
    ? "Ready"
    : state.lastActionWasAvoid
    ? "Blocked"
    : "—";
  els.avoidState.style.borderColor = view.canAvoid
    ? "rgba(255,181,71,0.55)"
    : "rgba(255,255,255,0.12)";

  // Room meta
  els.modeText.textContent = state.mode;
  els.potionUsedText.textContent = `${state.potionUsedThisRoom ? 1 : 0} / 1`;
  els.resolvedText.textContent = `${state.resolvedThisRoom} / 3`;

  // Control states
  els.btnAvoid.disabled = !view.canAvoid;
  els.btnFace.disabled = !view.canFace || state.mode === "ENDED";
  els.btnRestart.disabled = !view.canRestart;
  els.btnNew.disabled = false;

  // Copy hints
  if (state.mode === "CHOICE") {
    els.roomSubtitle.textContent =
      state.room.length === 4
        ? "Four cards are visible. Choose to face or avoid."
        : "Dungeon is running low — face the remaining cards.";
    els.controlHint.innerHTML = `Choose <strong>Face</strong> or <strong>Avoid</strong>. Avoid cannot be used twice in a row.`;
  } else if (state.mode === "FACING") {
    els.roomSubtitle.textContent =
      "Facing the room: resolve 3 cards. One card will carry forward.";
    els.controlHint.innerHTML = `Resolve <strong>3</strong> cards by clicking them.`;
  } else {
    els.roomSubtitle.textContent =
      "Run complete. Start a new game or restart this run.";
    els.controlHint.textContent = "Run complete.";
  }

  // Outcome hint
  if (state.mode === "ENDED") {
    els.stateOutcome.textContent = `${state.outcome} • Score ${state.score}`;
  } else {
    els.stateOutcome.textContent = "";
  }

  // Room render
  renderRoom(ui, state, view);
}

function renderRoom(ui, state, view) {
  const { els } = ui;
  els.roomGrid.innerHTML = "";

  const room = state.room.slice(0);
  const totalSlots = 4;

  room.forEach((card, i) => {
    const t = cardType(card);
    const theme =
      t === "monster"
        ? "theme-monster"
        : t === "weapon"
        ? "theme-weapon"
        : "theme-potion";
    const readableName =
      t === "monster" ? "Monster" : t === "weapon" ? "Weapon" : "Potion";
    const label = `${readableName} ${cardShort(card)}`;

    const isClickable = state.mode === "FACING" && view.canResolve;
    const disabled = !isClickable || state.mode === "ENDED";

    const wrap = document.createElement("div");
    wrap.className = `card ${theme} ${disabled ? "is-disabled" : ""} ${
      view.faceUp ? "is-faceup" : ""
    }`;
    wrap.setAttribute("role", "listitem");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "card-btn";
    btn.disabled = disabled;
    btn.dataset.cardId = card.id;
    btn.setAttribute("aria-label", isClickable ? `Resolve ${label}` : label);

    const inner = document.createElement("div");
    inner.className = "card-inner";

    const back = document.createElement("div");
    back.className = "card-face card-back";

    const front = document.createElement("div");
    front.className = "card-face card-front";

    const backImg = IMG_BASE + ART.back[0];
    const frontImg = getCardArt(card);
    const valueLabel = `${suitSymbol(card.suit)}${rankLabel(card.value)}`;
    const desc = describeCard(card);

    back.innerHTML = `
      <div class="card-bg" style="background-image:url('${backImg}')"></div>
      <div class="card-overlay">
        <div class="card-top">
          <div class="card-type">Dungeon</div>
          <div class="card-badge mono">?</div>
        </div>
        <div class="card-mid">
          <div class="back-mark" aria-hidden="true">🜂</div>
          <div class="card-desc">Tap to reveal</div>
        </div>
        <div class="card-footer">
          <div class="card-suit" aria-hidden="true">✦</div>
          <div class="card-index">#${i + 1}</div>
        </div>
      </div>
    `;

    front.innerHTML = `
      <div class="card-bg" style="background-image:url('${frontImg}')"></div>
      <div class="card-overlay">
        <div class="card-top">
          <div class="card-type">${readableName}</div>
          <div class="card-badge">${valueLabel}</div>
        </div>
        <div class="card-mid">
          <div class="card-name">${valueLabel}</div>
          <div class="card-desc">${desc}</div>
        </div>
        <div class="card-footer">
          <div class="card-suit" aria-hidden="true">${card.suit}</div>
          <div class="card-index">Room</div>
        </div>
      </div>
    `;

    const glow = document.createElement("div");
    glow.className = "glow";

    inner.appendChild(back);
    inner.appendChild(front);
    btn.appendChild(inner);
    wrap.appendChild(btn);
    wrap.appendChild(glow);

    els.roomGrid.appendChild(wrap);
  });

  for (let i = room.length; i < totalSlots; i++) {
    const empty = document.createElement("div");
    empty.className = "card is-disabled";
    empty.innerHTML = `
      <div class="card-face card-front" style="display:flex;align-items:center;justify-content:center;gap:10px;">
        <div class="muted">Empty</div>
      </div>
    `;
    els.roomGrid.appendChild(empty);
  }
}

function describeCard(card) {
  const t = cardType(card);
  if (t === "weapon")
    return "Equip immediately. Resets weapon history; old stack is discarded.";
  if (t === "potion")
    return "Heals up to 20. Only one potion can heal per Room.";
  return "Fight it. Weapon damage is monster − weapon (min 0).";
}

export function renderLog(ui, items) {
  const { els } = ui;
  els.logList.innerHTML = "";
  for (const it of items) {
    const div = document.createElement("div");
    div.className = "log-item";
    div.innerHTML = `
      <div class="log-time">${it.time}</div>
      <div class="log-text">${escapeHtml(it.text)}</div>
    `;
    els.logList.appendChild(div);
  }
  els.logList.scrollTop = els.logList.scrollHeight;
}

export function appendLog(ui, item) {
  const { els } = ui;
  const div = document.createElement("div");
  div.className = "log-item";
  div.innerHTML = `
    <div class="log-time">${item.time}</div>
    <div class="log-text">${escapeHtml(item.text)}</div>
  `;
  els.logList.appendChild(div);
  els.logList.scrollTop = els.logList.scrollHeight;
}

export function openHelp(ui) {
  ui.els.helpModal.showModal();
}

export function openEnd(ui, state) {
  ui.els.endOutcome.textContent = state.outcome || "—";
  ui.els.endScore.textContent = String(state.score ?? "—");
  ui.els.endHealth.textContent = String(state.health);
  ui.els.endExplain.textContent = state.endExplanation || "";
  ui.els.endModal.showModal();
}

export function setDebugVisible(ui, on) {
  ui.els.debugPanel.hidden = !on;
  ui.els.btnDebug.setAttribute("aria-pressed", on ? "true" : "false");
}

export function renderDebug(ui, state, showDeckOrder) {
  ui.els.seedText.textContent = String(state.seed ?? "—");
  ui.els.deckOrderText.textContent = showDeckOrder ? "Visible" : "Hidden";
  ui.els.deckOrderPre.hidden = !showDeckOrder;

  if (showDeckOrder) {
    const lines = state.deck
      .map((c) => `${c.suit}${rankLabel(c.value)}`)
      .join(" ");
    ui.els.deckOrderPre.textContent = lines || "(empty)";
  }
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
