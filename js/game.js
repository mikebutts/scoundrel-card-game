// game.js
// All game rules + state transitions (no DOM).
//
// Key tricky rules (with examples) are commented where enforced:
// - Weapon non-increasing rule
// - Potion: max 1 per room
// - Avoid cannot be consecutive
// - Facing resolves exactly 3 cards; 4th carries forward

import { clamp, createRng, shuffleInPlace, cardType } from "./utils.js";

/**
 * Card shape:
 * { id: string, suit: '♣'|'♠'|'♦'|'♥', value: number }
 */

function makeId() {
  return Math.random().toString(16).slice(2) + "-" + Date.now().toString(16);
}

export function createNewGame(seed = Date.now()) {
  const rng = createRng(seed);

  // Build 44-card dungeon deck:
  // Monsters: all ♣ and ♠ (2–10, J=11, Q=12, K=13, A=14)
  // Weapons: ♦ 2–10
  // Potions: ♥ 2–10
  const deck = [];

  // Monsters
  const monsterRanks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  for (const suit of ["♣", "♠"]) {
    for (const v of monsterRanks) {
      deck.push({ id: makeId(), suit, value: v });
    }
  }

  // Weapons
  for (let v = 2; v <= 10; v++) {
    deck.push({ id: makeId(), suit: "♦", value: v });
  }

  // Potions
  for (let v = 2; v <= 10; v++) {
    deck.push({ id: makeId(), suit: "♥", value: v });
  }

  shuffleInPlace(deck, rng);

  const state = {
    version: 1,
    seed,
    turn: 1,
    health: 20,
    maxHealth: 20,

    // Weapon is null or:
    // { value: number, defeated: number[] }
    weapon: null,

    // Dungeon piles
    deck,
    discard: [],

    // Room
    room: [],

    // Room-level flags
    mode: "CHOICE", // "CHOICE" | "FACING" | "ENDED"
    resolvedThisRoom: 0,
    potionUsedThisRoom: false,
    lastActionWasAvoid: false,

    // UI conveniences / end state
    outcome: null, // "WIN" | "LOSS"
    score: null,
    endExplanation: "",
  };

  // Initial draw up to 4
  drawUpToFour(state);
  return state;
}

export function sanitizeLoadedState(state) {
  // Keep a light touch; reject clearly broken states.
  if (!state || typeof state !== "object") return null;
  if (state.version !== 1) return null;
  if (
    !Array.isArray(state.deck) ||
    !Array.isArray(state.discard) ||
    !Array.isArray(state.room)
  )
    return null;
  if (typeof state.health !== "number") return null;
  if (typeof state.turn !== "number") return null;

  // Clamp health in case older saves got weird.
  state.maxHealth = 20;
  state.health = clamp(state.health, 0, 20);

  // Normalize flags.
  state.mode = state.mode || "CHOICE";
  state.resolvedThisRoom = Number(state.resolvedThisRoom || 0);
  state.potionUsedThisRoom = !!state.potionUsedThisRoom;
  state.lastActionWasAvoid = !!state.lastActionWasAvoid;

  return state;
}

export function drawUpToFour(state) {
  // At the start of each turn, draw until 4 cards are visible (the Room).
  // If deck runs out, room may have fewer.
  while (state.room.length < 4 && state.deck.length > 0) {
    state.room.push(state.deck.shift());
  }
}

export function canAvoid(state) {
  if (state.mode !== "CHOICE") return false;
  if (state.lastActionWasAvoid) return false; // cannot avoid twice in a row
  if (state.room.length !== 4) return false; // avoid defined on full room
  return true;
}

export function canFace(state) {
  if (state.mode !== "CHOICE") return false;
  return state.room.length > 0;
}

export function startFacing(state) {
  if (!canFace(state)) return { ok: false, message: "Cannot face right now." };
  state.mode = "FACING";
  state.resolvedThisRoom = 0;
  state.potionUsedThisRoom = false;
  return { ok: true };
}

export function avoidRoom(state) {
  if (!canAvoid(state)) return { ok: false, message: "Avoid not allowed." };

  // Place all 4 cards on the bottom of the deck in order
  // (Left-to-right order as displayed == array order).
  const moved = state.room.splice(0, state.room.length);
  state.deck.push(...moved);

  state.lastActionWasAvoid = true;
  state.turn += 1;

  // New room draw
  drawUpToFour(state);
  return { ok: true, moved };
}

export function resolveCardById(state, cardId) {
  if (state.mode !== "FACING")
    return { ok: false, message: "Not facing the room." };
  const idx = state.room.findIndex((c) => c.id === cardId);
  if (idx === -1) return { ok: false, message: "Card not found in room." };

  const card = state.room[idx];

  // Remove chosen card from room immediately.
  state.room.splice(idx, 1);

  const t = cardType(card);
  let events = [];

  if (t === "weapon") {
    events = events.concat(equipWeapon(state, card));
  } else if (t === "potion") {
    events = events.concat(usePotion(state, card));
  } else {
    events = events.concat(fightMonster(state, card));
  }

  // Card goes to discard after resolving (monsters/weapons/potions)
  // Weapon stacks are handled on equip (old weapon defeated stack dumped to discard).
  state.discard.push(card);

  state.resolvedThisRoom += 1;

  // End game immediately if health <= 0.
  if (state.health <= 0) {
    endLoss(state);
    return { ok: true, events, ended: true };
  }

  // If 3 cards resolved, carry remaining card (if any) and advance turn.
  if (state.resolvedThisRoom >= 3) {
    finishRoomAndAdvance(state);
  }

  // If deck empty and no more room cards, win.
  if (
    state.mode !== "ENDED" &&
    state.deck.length === 0 &&
    state.room.length === 0
  ) {
    endWin(state);
    return { ok: true, events, ended: true };
  }

  return { ok: true, events, ended: state.mode === "ENDED" };
}

function equipWeapon(state, card) {
  const events = [];
  const newVal = card.value;

  if (state.weapon) {
    // Discard old weapon AND its defeated monster stack.
    // (Rules: "discarding your old weapon and its defeated monster stack")
    const stackValues = state.weapon.defeated || [];
    if (stackValues.length > 0) {
      // We do not have the original monster card objects here; but gameplay only needs values.
      // For discard count integrity, we record them as "virtual" discard entries.
      // (UI/score never uses discard, so it's safe, but maintains discard count.)
      const virtualMonsters = stackValues.map((v) => ({
        id: makeId(),
        suit: "♣", // suit irrelevant; treat as monster
        value: v,
        _virtual: true,
      }));
      state.discard.push(...virtualMonsters);
      events.push({
        type: "info",
        text: `Discarded old weapon stack (${stackValues.join(", ")})`,
      });
    }

    // Also discard the old weapon itself (as a virtual card entry to count it)
    state.discard.push({
      id: makeId(),
      suit: "♦",
      value: state.weapon.value,
      _virtual: true,
    });

    events.push({ type: "info", text: `Unequipped ♦${state.weapon.value}` });
  }

  // Equip immediately; reset history
  state.weapon = { value: newVal, defeated: [] };
  events.push({
    type: "good",
    text: `Equipped ♦${newVal} (weapon history reset)`,
  });

  return events;
}

function usePotion(state, card) {
  const events = [];

  // Potion restriction: Only one potion per room may be used; additional potions are discarded without effect.
  if (state.potionUsedThisRoom) {
    events.push({
      type: "warn",
      text: `Discarded extra potion ♥${card.value} (already used one this Room)`,
    });
    return events;
  }

  const before = state.health;
  state.health = clamp(state.health + card.value, 0, state.maxHealth);
  const healed = state.health - before;

  state.potionUsedThisRoom = true;
  events.push({
    type: "good",
    text: `Used potion ♥${card.value} (+${healed} health)`,
  });

  return events;
}

function fightMonster(state, card) {
  const events = [];
  const m = card.value;

  // If no weapon equipped, take full damage.
  if (!state.weapon) {
    state.health = clamp(state.health - m, 0, state.maxHealth);
    events.push({
      type: "bad",
      text: `Fought bare-handed vs ${card.suit}${m} (took ${m} damage)`,
    });
    return events;
  }

  const w = state.weapon.value;
  const last = getWeaponLastDefeatedLimit(state.weapon);

  // Weapon non-increasing rule:
  // A weapon can only be used against monsters with value ≤ last defeated monster value.
  // - If you have no defeated monsters yet, you may use the weapon on ANY monster.
  // Worked example:
  //   defeated: [9, 7] => last=7 => only monsters <=7 can be fought with the weapon.
  // If monster is > last, you MUST fight bare-handed (full damage).
  const canUseWeapon = last === null ? true : m <= last;

  if (!canUseWeapon) {
    state.health = clamp(state.health - m, 0, state.maxHealth);
    events.push({
      type: "warn",
      text: `Weapon blocked (need ≤ ${last}). Fought bare-handed vs ${card.suit}${m} (took ${m} damage).`,
    });
    return events;
  }

  const dmg = Math.max(0, m - w);
  state.health = clamp(state.health - dmg, 0, state.maxHealth);

  if (dmg <= 0) {
    // Defeated: stack monster on weapon and update last defeated value
    state.weapon.defeated.push(m);
    events.push({
      type: "good",
      text: `Defeated ${card.suit}${m} with ♦${w} (took 0 damage). Last defeated is now ${m}.`,
    });
  } else {
    // Not defeated: does not update weapon history
    events.push({
      type: "bad",
      text: `Hit ${card.suit}${m} with ♦${w} (took ${dmg} damage). Monster not defeated (no stack).`,
    });
  }

  return events;
}

function getWeaponLastDefeatedLimit(weapon) {
  if (!weapon) return null;
  if (!Array.isArray(weapon.defeated) || weapon.defeated.length === 0)
    return null;
  return weapon.defeated[weapon.defeated.length - 1];
}

function finishRoomAndAdvance(state) {
  // At this point, room has 1 card remaining (carry), or 0 if fewer existed.
  // The remaining card (if any) becomes the first card of the next Room.
  state.mode = "CHOICE";
  state.resolvedThisRoom = 0;
  state.potionUsedThisRoom = false;

  state.lastActionWasAvoid = false; // facing breaks avoid streak
  state.turn += 1;

  // Draw back up to 4 including the carried card.
  drawUpToFour(state);
}

export function computeLossScore(state) {
  // Loss score: negative sum of remaining monster values left in the dungeon.
  // Spec says "left in the deck"; we treat "still in dungeon" as deck + current room cards.
  // (Discard pile doesn't count; resolved things are gone.)
  const remaining = [...state.deck, ...state.room];
  const monsterSum = remaining
    .filter((c) => c && (c.suit === "♣" || c.suit === "♠"))
    .reduce((acc, c) => acc + (c.value || 0), 0);
  return -monsterSum;
}

function endWin(state) {
  state.mode = "ENDED";
  state.outcome = "WIN";
  state.score = state.health;
  state.endExplanation = `You cleared the dungeon deck. Score = remaining health (${state.health}).`;
}

function endLoss(state) {
  state.mode = "ENDED";
  state.outcome = "LOSS";
  state.score = computeLossScore(state);
  state.endExplanation = `Health reached 0. Score = negative sum of remaining monster values (${state.score}).`;
}

export function forceEndCheck(state) {
  if (state.mode === "ENDED") return true;
  if (state.health <= 0) {
    endLoss(state);
    return true;
  }
  if (state.deck.length === 0 && state.room.length === 0) {
    endWin(state);
    return true;
  }
  return false;
}
