# Lab 02 game: rules for working in this folder

This folder holds the standalone single-player game of RSNA 2026 Deep Learning Lab 02 and its
content. `README.md` says what is where. `docs/ENGINEERING_SPEC.md` is the design, and its
section 17 describes this version.

This folder is a copy. The game is developed in the lab director's own repository, which also
holds the server of the live session, and this copy is made from it by a script. A change made
here by hand is lost at the next copy, so send changes to the lab director.

## The rules of the code

1. The engine is pure: no clock, no network, no storage, no randomness. Time is an argument.
2. Content is data. Code never names a content id. A new number or text needs no code change.
3. Only `packages/engine/src/project/` turns pack data into something a screen may show.
4. The client imports `protocol` only. The standalone package is where the client and the
   engine meet.
5. Every message to a screen passes its strict schema before it is sent.
6. Every wait is in game time. Nothing reads the wall clock except the clock of a game.
7. Every action works by tap on a phone. Drag is an extra.
8. The page loads nothing from another origin.

## Working here

- Node 22. npm workspaces. TypeScript in strict mode.
- `npm run dev` runs the game. `npm run check` must pass before a change is merged.
- Tests run on `content-demo/`. The real pack is `content/`.
- No secret in the repository.
- Art is CC0 or made for this project. Fonts may be under the SIL Open Font License. Each asset
  is listed in `packages/client/ART.md`.
- Touch only `02-Production-Ready-Agentic-AI-Applications/`. The repository holds seven other labs.
