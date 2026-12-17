# SLAMDOWN! '00 — Arcade Pro Wrestling

A fast, juicy browser wrestling game in the spirit of the late-'90s PS1 grapplers: a hard-cam 3D ring,
chunky low-poly wrestlers, 3-hit combos, directional grapples, Irish whips off the ropes, timed reversals,
steel chairs, momentum-powered finishers and dramatic **1… 2… 2.9!** pinfalls.

Everything is rendered in real time on a plain HTML5 `<canvas>` with a tiny custom 3D projector and a
back-to-front "ordering table" polygon sort — no WebGL, no asset downloads. All sound effects, the crowd and
the music are synthesized on the fly with the Web Audio API.

> Fan-made homage with an original roster, names and art. Not affiliated with or endorsed by WWE, THQ, Yuke's
> or Sony. "PlayStation" and "SmackDown!" are trademarks of their respective owners.

## Features

- **4 playable wrestlers** with distinct stats, silhouettes and signature finishers
  (Stonebreaker, The Titan, El Relámpago, Iron Viper)
- **Championship gauntlet** — Opening Bout → #1 Contender → Intercontinental → World Title → endless title defenses
  with escalating CPU difficulty
- **Deep-enough arcade combat**: strikes, running attacks, rope rebounds, body slam / suplex / DDT / Irish whip /
  spinebuster, elbow drops, chair shots, taunts, timed counters, pins and button-mash kickouts
- **Juice everywhere**: hit-stop, directional screen shake, dynamic camera, particles, smear arcs, mat shockwaves,
  rope spring physics, crowd camera flashes, corner pyro, Titantron callouts
- **Scoring**: combo multiplier, 1★–5★ crowd-hype multiplier, round / speed / health bonuses
- **Local high-score table** (saved in `localStorage`, 3-letter initials)
- **Start screen, pause, game over with instant rematch**
- **Keyboard + touch** controls (virtual stick + PS-style button diamond), responsive portrait/landscape layout
- Runs at 60 fps on desktop and modern phones; fixed-timestep simulation with input buffering

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `WASD` / Arrow keys | Left virtual stick |
| Strike (3-hit combo / elbow drop on downed foe) | `J` or `Z` | ✕ HIT |
| Grapple (pick up chair / haul up downed foe) | `K` or `X` | ◯ GRP |
| Directional grapples | `↑`+`K` Suplex · `↓`+`K` DDT · `←→`+`K` Irish Whip | Stick + ◯ |
| Run / rope rebound | `L`, `C` or `Shift` | △ RUN |
| Block / timed reversal (tap) | `I` or `V` | □ BLK |
| Finisher (when an **S** is lit) / Pin / Taunt | `Space`, `U` or `E` | Context button (SLAM! / PIN! / TAUNT) |
| Kick out of a pin | Mash any action button | Mash any button |
| Pause | `P` / `Esc` | Pause icon |
| Restart | `R` (pause / game over) | On-screen buttons |

Tips: land hits to fill the momentum bar — a full bar banks a finisher stock. Opponents must be worn down
(or hit with a finisher) before they'll stay down for a three count. Mix up your moves for a variety bonus.

## Getting started

```bash
npm install
npm run dev       # local dev server with HMR
npm run build     # production build -> dist/index.html (single self-contained file)
npm run preview   # serve the production build locally
```

Requires Node.js 18+ (20 recommended).

## Deploying

The production build is a **single `dist/index.html`** with all JS/CSS inlined (via `vite-plugin-singlefile`),
so it can be hosted anywhere — GitHub Pages, Netlify, itch.io, a plain static folder — with no base-path
configuration.

A GitHub Pages workflow is included at `.github/workflows/deploy.yml`. To enable it:

1. Push the repository to GitHub (default branch `main`).
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` builds, type-checks and deploys the game automatically.

## Tech stack

- [React 19](https://react.dev/) + [Vite 7](https://vite.dev/) + TypeScript (strict)
- [Tailwind CSS 4](https://tailwindcss.com/) for the broadcast-style HUD and menus
- HTML5 Canvas 2D for the 3D arena (custom projection, lighting and painter's-algorithm sorting)
- Web Audio API for fully procedural SFX, crowd and music
- [lucide-react](https://lucide.dev/) icons

### Project layout

```
src/
├── App.tsx                 # HUD, menus, overlays, keyboard/touch wiring
├── components/
│   ├── TouchControls.tsx   # Virtual stick + action buttons
│   └── WrestlerBadge.tsx   # SVG roster portraits
└── game/
    ├── engine.ts           # Fixed-step simulation, state machines, AI, scoring, camera, VFX
    ├── renderer.ts         # Arena, ring, crowd, particles, callouts, post-processing
    ├── poses.ts            # Procedural skeleton poses for every move
    ├── wrestlerMesh.ts     # Low-poly wrestler / referee / chair geometry
    ├── math3d.ts           # Camera basis, projection, shading, easing helpers
    ├── audio.ts            # Procedural Web Audio sound engine
    ├── roster.ts           # Wrestler definitions and gauntlet order
    ├── scores.ts           # localStorage high-score table
    └── types.ts            # Shared types
```

## Credits

- Fonts: [Russo One](https://fonts.google.com/specimen/Russo+One) and
  [Chakra Petch](https://fonts.google.com/specimen/Chakra+Petch) via Google Fonts (SIL Open Font License).
  The game falls back to system fonts when offline.
- Everything else (geometry, animation, audio, UI) is generated in code — there are no third-party game assets.

## License

[MIT](./LICENSE)

---

## Кратко по-русски

**SLAMDOWN! '00** — аркадный браузерный рестлинг в духе PS1-классики: 3D-ринг на Canvas, четыре бойца,
комбо, броски, канаты, стулья, финишеры и драматичные удержания до трёх. Вся графика и звук генерируются
кодом, внешних игровых ассетов нет.

- Запуск: `npm install` → `npm run dev`; сборка: `npm run build` (на выходе один файл `dist/index.html`).
- Управление: `WASD` — движение, `J` — удар, `K` — захват (`↑`/`↓`/`←→` + `K` — суплекс / DDT / ирландский бросок),
  `L` — бег, `I` — блок/реверс, `Space` — финишер / удержание / таунт, `P` — пауза, `R` — рестарт.
  На телефоне — виртуальный стик и кнопки.
- Деплой на GitHub Pages настроен через `.github/workflows/deploy.yml` (Settings → Pages → Source: GitHub Actions).
