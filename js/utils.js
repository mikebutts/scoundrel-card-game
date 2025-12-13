// utils.js
// Small utilities: RNG (seedable), Fisher–Yates shuffle, card formatting.

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// Simple deterministic PRNG (xorshift32) — good enough for a portfolio game.
export function createRng(seed) {
  let x = seed >>> 0 || 0x12345678;
  return function rng() {
    // xorshift32
    x ^= x << 13;
    x >>>= 0;
    x ^= x >> 17;
    x >>>= 0;
    x ^= x << 5;
    x >>>= 0;
    return (x >>> 0) / 4294967296; // [0,1)
  };
}

// Fisher–Yates (Durstenfeld) shuffle using supplied rng() => [0,1)
export function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function nowTimeLabel() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function suitSymbol(suit) {
  return suit; // already '♣','♠','♦','♥'
}

export function rankLabel(rank) {
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  if (rank === 14) return "A";
  return String(rank);
}

export function cardShort(card) {
  return `${card.suit}${rankLabel(card.value)}`;
}

export function cardType(card) {
  if (card.suit === "♦") return "weapon";
  if (card.suit === "♥") return "potion";
  return "monster"; // ♣ or ♠
}
