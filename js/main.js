// main.js
// Glue: state lifecycle, event handlers, persistence, rendering.

import {
  createNewGame,
  sanitizeLoadedState,
  canAvoid,
  canFace,
  startFacing,
  avoidRoom,
  resolveCardById,
  forceEndCheck,
} from "./game.js";

import {
  createUI,
  render,
  renderLog,
  appendLog,
  openHelp,
  openEnd,
  setDebugVisible,
  renderDebug,
} from "./ui.js";
import {
  loadCurrent,
  saveCurrent,
  loadStartSnapshot,
  saveStartSnapshot,
} from "./storage.js";
import { nowTimeLabel } from "./utils.js";

const ui = createUI(document);

let state = null;
let logs = [];
let debugOn = false;

function log(text) {
  const item = { time: nowTimeLabel(), text };
  logs.push(item);
  // Keep log from exploding.
  if (logs.length > 200) logs = logs.slice(logs.length - 200);
  appendLog(ui, item);
}

function clearLog() {
  logs = [];
  renderLog(ui, logs);
}

function save() {
  // Persist current state (for resume) + keep current log separately in memory.
  // You can extend this to persist logs too, but it wasn't required.
  saveCurrent(state);
}

function hardRender(faceUp = true) {
  const view = {
    canAvoid: canAvoid(state),
    canFace: canFace(state),
    canResolve: state.mode === "FACING",
    canRestart: !!loadStartSnapshot(),
    faceUp,
  };
  render(ui, state, view);

  // Debug
  renderDebug(ui, state, ui.els.toggleDeckOrder.checked);
}

function newGame(seed = Date.now()) {
  state = createNewGame(seed);

  // Save a "start snapshot" for Restart button
  saveStartSnapshot(structuredClone(state));
  save();

  clearLog();
  log(`New game started (seed ${state.seed}).`);
  log(`Room drawn: ${state.room.length} card(s). Choose Face or Avoid.`);

  // Flip animation: render face-down then flip up.
  hardRender(false);
  requestAnimationFrame(() => hardRender(true));

  // End check (edge-case: empty deck - shouldn't happen)
  if (forceEndCheck(state)) {
    save();
    openEnd(ui, state);
  }
}

function restartFromSnapshot() {
  const snap = loadStartSnapshot();
  if (!snap) return;

  state = sanitizeLoadedState(structuredClone(snap));
  if (!state) return;

  save();

  clearLog();
  log(`Restarted run (seed ${state.seed}).`);
  hardRender(false);
  requestAnimationFrame(() => hardRender(true));
}

function resumeOrNew() {
  const loaded = loadCurrent();
  const ok = sanitizeLoadedState(loaded);
  if (ok) {
    state = ok;
    clearLog();
    log(`Resumed saved game (turn ${state.turn}).`);
    hardRender(true);

    if (state.mode === "ENDED") {
      // show summary if already ended
      openEnd(ui, state);
    }
    return;
  }

  newGame(Date.now());
}

/* -------------------- Actions -------------------- */

function onAvoid() {
  if (state.mode === "ENDED") return;
  const res = avoidRoom(state);
  if (!res.ok) {
    log(res.message || "Avoid not allowed.");
    hardRender(true);
    return;
  }

  log(`Avoided the room. Moved 4 cards to bottom of deck.`);
  log(`Turn ${state.turn}: drew ${state.room.length} card(s).`);

  save();
  hardRender(false);
  requestAnimationFrame(() => hardRender(true));
}

function onFace() {
  if (state.mode === "ENDED") return;

  const res = startFacing(state);
  if (!res.ok) {
    log(res.message || "Cannot face right now.");
    hardRender(true);
    return;
  }

  log(`Facing the room. Resolve 3 cards in any order.`);
  save();
  hardRender(true);
}

function onResolveCard(cardId) {
  if (state.mode !== "FACING") return;
  if (state.mode === "ENDED") return;

  const res = resolveCardById(state, cardId);
  if (!res.ok) {
    log(res.message || "Could not resolve.");
    hardRender(true);
    return;
  }

  // Emit events
  for (const e of res.events || []) log(e.text);

  // If room finished, we might have advanced the turn automatically in game.js.
  if (state.mode === "CHOICE") {
    log(
      `Room complete. One card carried forward. Turn ${state.turn}: drew ${state.room.length} card(s).`
    );
  }

  // If ended, show end modal
  if (state.mode === "ENDED") {
    log(`Run ended: ${state.outcome}. Score ${state.score}.`);
  }

  save();

  // flip new room when it changes (after finishing a room)
  if (state.mode === "CHOICE" && state.resolvedThisRoom === 0) {
    hardRender(false);
    requestAnimationFrame(() => hardRender(true));
  } else {
    hardRender(true);
  }

  if (state.mode === "ENDED") {
    openEnd(ui, state);
  }
}

/* -------------------- Events wiring -------------------- */

ui.els.btnNew.addEventListener("click", () => newGame(Date.now()));

ui.els.btnRestart.addEventListener("click", () => restartFromSnapshot());

ui.els.btnAvoid.addEventListener("click", onAvoid);
ui.els.btnFace.addEventListener("click", onFace);

ui.els.btnHelp.addEventListener("click", () => openHelp(ui));

ui.els.btnClearLog.addEventListener("click", () => clearLog());

ui.els.roomGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("button.card-btn");
  if (!btn) return;
  const id = btn.dataset.cardId;
  if (!id) return;
  onResolveCard(id);
});

// Keyboard: Enter/Space already activate buttons; we also allow F to Face, A to Avoid when not focused in inputs.
document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented) return;
  if (e.altKey || e.metaKey || e.ctrlKey) return;

  const tag =
    e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea") return;

  if (e.key.toLowerCase() === "f") {
    ui.els.btnFace.click();
  } else if (e.key.toLowerCase() === "a") {
    ui.els.btnAvoid.click();
  } else if (e.key.toLowerCase() === "h") {
    ui.els.btnHelp.click();
  }
});

// End modal quick actions
ui.els.btnEndRestart.addEventListener("click", () => restartFromSnapshot());
ui.els.btnEndNew.addEventListener("click", () => newGame(Date.now()));

// Debug panel
ui.els.btnDebug.addEventListener("click", () => {
  debugOn = !debugOn;
  setDebugVisible(ui, debugOn);
  renderDebug(ui, state, ui.els.toggleDeckOrder.checked);
});
ui.els.toggleDeckOrder.addEventListener("change", () => {
  renderDebug(ui, state, ui.els.toggleDeckOrder.checked);
});

// Help modal: close on Esc is default. Ensure focus returns to Help button.
ui.els.helpModal.addEventListener("close", () => ui.els.btnHelp.focus());

// Boot
resumeOrNew();
renderLog(ui, logs);
