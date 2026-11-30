# Lab 02: Building Production-Ready Agentic AI Applications: A Review of the State of the Art in Radiology

**RSNA 2026 Deep Learning Lab**

| | |
| --- | --- |
| **Date** | Sunday, November 29, 2026 |
| **Time** | 2:30 – 3:30 PM (U.S. Central Time) |
| **Level** | Advanced |

> Dates and times may change. Please check the official RSNA 2026 Annual Meeting program for the latest schedule.

## Play the game

**The game is permanently hosted at [radagents.vercel.app](https://radagents.vercel.app).** You only need a laptop or a phone with a browser. There is nothing to install, no account to create and no passcode.

At RSNA 2026 a whole room played the game together in one live session. The game online is the same one for a single player. You start it yourself, play at your own pace, and can leave and come back, because your games are saved in the browser you play in. A full game takes about 55 minutes.

If you played in the session on November 29, your report card is still there. Open [radagents.vercel.app/result/8W6CSP](https://radagents.vercel.app/result/8W6CSP) and enter the rejoin code that is printed on your card. The address of the session, radagents.tech, forwards to the new one.

## Faculty

- **Moderator:** Pouria Rouzrokh, MD MPH MHPE — Yale University
- **Presenter:** Melina Hosseiny, MD — UCLA

## Overview

This year, Lab 02 is a game. You will not write or run any code.

AI coding tools can now write much of the code behind an agentic application. The harder questions are whether a radiology problem needs an agent in the first place, how to design a system that fits the clinical workflow, and how to keep that system safe after it goes live. These decisions rest with the people who know the practice, and they are the focus of this session.

Every participant takes the role of the AI director of a simulated radiology practice. In the session everyone played in the same live game, and online you play on your own. The game has three phases:

1. **Planning.** Investigate your practice, find its real problems, and decide which ones call for an agentic system and which are better served by something simpler.
2. **Development.** Design an agentic solution by combining agents, conventional models, rules, tools, and human checkpoints. Pilot it, read the results, and improve it.
3. **Maintaining.** Keep the system working over time as models are updated, data shift, and unexpected failures appear.

In the session a short discussion followed each phase, and a live leaderboard ran throughout. Online, a few slides follow each phase and show what was right and why.

If you are new to AI agents, we recommend [Lab 01: A Low-Code Introduction to AI Agents in Radiology](../01-Low-Code-Introduction-to-AI-Agents/) first. The game opens with a brief recap of the core concepts.

## Learning Objectives

By the end of this session, participants will be able to:

1. Decide which radiology problems call for an agentic system and which are better served by simple software, a single-task model, or a language model alone.
2. Design an agentic workflow that combines agents, conventional models, rules, tools, and human checkpoints, with appropriate data access and supervision.
3. Evaluate an agentic design for validity, reliability, cost, and complexity before it is deployed.
4. Maintain a deployed agentic system by monitoring for drift and silent failures and by responding to model updates.

## Materials

| Material | Link |
| --- | --- |
| Game | [radagents.vercel.app](https://radagents.vercel.app), permanently hosted, for one player |
| Source code and content | The [`game/`](./game/) folder holds the code of the single-player game and its whole content: the practice, its problems, the systems, the year and the slides. The answers are in there too, so play first |
| Slides | The slides are part of the game and appear on screen between its phases |

## Suggested Reading

- Faghani S, Moassefi M, Rouzrokh P, Khosravi B, Erickson BJ. Uncover This Tech Term: Agentic Artificial Intelligence in Radiology. *Korean Journal of Radiology* 2025;26(9):888-892. https://doi.org/10.3348/kjr.2025.0370
- Khosravi B, Rouzrokh P, Akinci D'Antonoli T, et al. Agentic AI in Radiology: Evolution from Large Language Models to Future Clinical Integration. *Radiology: Artificial Intelligence* 2026;8(2):e250651. https://doi.org/10.1148/ryai.250651
- Rouzrokh P, Rouzrokh P, Khosravi B, Faghani S, Moassefi M, Shariatnia M, Erickson BJ. Agentic AI in Radiology: A Practical Framework for Planning, Operating, and Evaluating Agentic Workflows. *RadioGraphics* (in press).

## What You Need

- A laptop with a recent version of the [Chrome browser](https://www.google.com/chrome/). A phone or tablet also works, although a laptop gives the best experience.
- You do not need a Google account, Google Colab, or any programming experience for this lab.

---

[← Back to all labs](../README.md)
