# Scoundrel (Browser-Only) — Solo Card Dungeon

A polished, accessible, mobile-first implementation of the solo card game **Scoundrel** using **vanilla HTML/CSS/JavaScript** (no frameworks, no build step). Runs entirely in the browser.

## How to run

1. Download / copy the project folder.
2. Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari).
3. Your run auto-saves in LocalStorage so you can refresh and resume.

## Game overview

You start at **20 health** and explore a shuffled dungeon deck made from a standard deck with removals:

- **Monsters (♣/♠)**: 2–10, J=11, Q=12, K=13, A=14 (26 total)
- **Weapons (♦)**: 2–10 (9 total)
- **Potions (♥)**: 2–10 (9 total)

You **win** by clearing the dungeon. You **lose** when health reaches **0**.

### Scoring

- Win: **score = remaining health**
- Loss: **score = negative sum of remaining monster values** still in the dungeon

## Room & turn loop

At the start of each turn, draw until **4 cards** are visible (the **Room**).

Choose one:

### Avoid the Room

- Put all **4 cards** onto the **bottom** of the deck **in order**
- **Cannot** avoid **twice in a row**

### Face the Room

- Resolve **3 of the 4 cards** in any order
- The remaining card **carries forward** as the first card of the next Room

## Resolving cards

### Weapon (♦)

- Equip immediately
- Discard your old weapon AND its defeated monster stack
- Weapon “history” resets

### Potion (♥)

- Heal by its value, capped at 20
- Only **one potion per Room** can heal
- Additional potions are discarded without effect

### Monster (♣/♠)

- Bare-handed: take damage equal to full monster value
- With weapon (if allowed): damage = monster - weapon (min 0)
  - If damage is 0, monster is defeated and added to your weapon’s defeated stack

#### Weapon non-increasing rule

A weapon can only be used against monsters with value ≤ your weapon’s **last defeated** monster value.

Example:

- If you defeat a 9, your “last defeated” is 9
- Next, you may only use that weapon against monsters **≤ 9**
- A monster with value 10 must be fought bare-handed (unless you equip a new weapon)

## Controls

- **Face Room**: start resolving
- **Avoid Room**: only when 4 cards are present, and not twice in a row
- Click (or keyboard activate) room cards while facing to resolve them
- Keyboard shortcuts:
  - **F** = Face Room
  - **A** = Avoid Room
  - **H** = Help

## Accessibility

- Fully keyboard-operable (all interactions are buttons)
- Visible focus styles
- Action log uses `aria-live="polite"` so screen readers get updates
- Respects `prefers-reduced-motion`

## Persistence

- Current game state saves to LocalStorage automatically
- **Restart** loads a saved snapshot from the start of the current run

## File responsibilities

- `index.html` — layout: HUD, controls, room grid, log, modals
- `styles.css` — theme variables, responsive layout, cards, animations, focus/ARIA-friendly UI
- `js/utils.js` — RNG, Fisher–Yates shuffle, card formatting helpers
- `js/storage.js` — LocalStorage save/load (current + restart snapshot)
- `js/game.js` — complete game rules + pure state transitions (no DOM)
- `js/ui.js` — rendering + DOM creation for cards/log + modals
- `js/main.js` — glue code: event handlers, persistence, rendering orchestration
