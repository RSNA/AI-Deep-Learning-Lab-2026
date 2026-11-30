# The agentic AI game of RSNA 2026 Deep Learning Lab 02

**Play it at [radagents.vercel.app](https://radagents.vercel.app).** It runs in a browser on a laptop or a
phone. You do not need an account, and nothing is installed.

You are the new AI director of a radiology practice, and the game has three phases:

1. **Planning.** Seven people want AI to fix something. You investigate, find out which problems
   are real, and decide which one needs an agent.
2. **Development.** You design an agentic system on a canvas from agents, models, tools, data
   sources and people, test it on real cases and improve it.
3. **Maintaining.** Your system goes live for a year. Models change, data drifts, the bills
   arrive, and you keep it working.

A room of radiologists played this game together at RSNA 2026 in Chicago, with facilitators, a
projector and a leaderboard. This folder holds the same game for one player. It has no server:
the game logic runs in your browser, and your games are saved in that browser.

## Run it on your own computer

Node 22 is required.

```sh
npm install
npm run dev        # http://localhost:5174
```

`npm run build` writes the site to `packages/standalone/dist`. It is plain files, so any static
host can serve it, as long as it sends `index.html` for an address that is not a file.
`vercel.json` holds the settings we use on Vercel.

## What is in this folder

| Folder | Holds |
| --- | --- |
| `content/` | The game itself as data: the practice, its seven problems, the canvas of Phases 2 and 3, the year of Phase 3, the letters, the slides and the report card. `content/SCHEMA.md` describes every field |
| `packages/engine` | The rules of the game: pure, deterministic logic with no clock and no network |
| `packages/content-schema` | The schemas of the content files and the loader that checks them |
| `packages/protocol` | The shapes of everything a screen shows, with strict schemas |
| `packages/client` | The screens of a player, in React, and the pixel-art reading room |
| `packages/standalone` | The site: the screens on a small server that runs inside the browser |
| `content-demo/` | A small made-up pack about two library networks. The tests run on it |
| `docs/ENGINEERING_SPEC.md` | The design of the whole game. It also describes the server, the facilitator console and the projector of the live session, which are not in this folder. Section 17 describes this standalone version |

The answers are in `content/`, in the fields named `key`. Play first if you want the game to
surprise you.

## Change the game

The content is data, so most changes need no code. Edit a file under `content/`, then run:

```sh
npm run check:content    # loads the pack and lists every error and warning
npm run dev
```

To play your own scenario, write a pack in the same format and point the game at it:
`CONTENT_DIR=<your folder> npm run dev`.

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Serves the game while you work on it |
| `npm run build` | Builds the site |
| `npm run check` | Type check, lint and tests |
| `npm run e2e` | Browser tests, in the Chrome installed on your computer |
| `npm run check:content` | Loads the pack in `CONTENT_DIR` (`content/` by default) and lists every error and warning |

## Sources

The teaching content follows two articles:

- Khosravi B, Rouzrokh P, Akinci D'Antonoli T, et al. Agentic AI in Radiology: Evolution from Large Language Models to Future Clinical Integration. *Radiology: Artificial Intelligence* 2026;8(2):e250651. https://doi.org/10.1148/ryai.250651
- Rouzrokh P, Rouzrokh P, Khosravi B, Faghani S, Moassefi M, Shariatnia M, Erickson BJ. Agentic AI in Radiology: A Practical Framework for Planning, Operating, and Evaluating Agentic Workflows. *RadioGraphics* (in press).

## Credits and licenses

The game was made by Pouria Rouzrokh for RSNA 2026 Deep Learning Lab 02, with Melina Hosseiny,
Bardia Khosravi and Amirali Khosravi as faculty of the session. The code and the content are
under the license of this repository. The art and the fonts have their own licenses, listed in
[`packages/client/ART.md`](packages/client/ART.md). The pictures of article title pages in
`content/art/slides/` belong to their publishers, and the portraits in
`content/art/slides/people/` belong to the people in them.
