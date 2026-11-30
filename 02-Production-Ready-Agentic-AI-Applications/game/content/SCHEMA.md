# Content schema

Field-by-field definition of every content file of the Lab 02 game.
Public since 2026-11-30, with the content it describes. Until then the content was private, and
this file still speaks of "the public repository" and "the private pack" in places: read those as
the code of the game and the pack in this folder. The typed schema of the code (`packages/content-schema`,
section 5.5 of the engineering spec) is derived from this file.
The public schema types only what the game engine reads. The authoring fields inside `key`
(`settled_by`, `bears_on`, `trap`, `decoy_kind`, `red_herring` and the like) and the design rules
"checked by the renderer" exist only here and in `tools/render_key.py`, so the public repository
does not say how the puzzles are built.

Schema version 1, written in Step 1 (2026-11-16). Pouria approved the shapes at CP1 on 2026-11-16.
The details of each file are checked again when its phase is written, built and played.
Step 4 (2026-11-17) wrote the first real files of Phase 1 and added these authoring details:
`baseline_ref` in a `settled_by` entry, `tempting_tier` on a decoy, the tally as a tile of an
observation, the two inline marks, `background` and `thinking` on a problem, and the story
investigations (`key.role: story`, `key.story_note`, strength `echo`).
Round 7 of the Step 4 review (2026-11-18) changed Phase 1 at Pouria's request: two health systems
(`a` academic, `b` private practice), ten problems sorted into four classes in place of a ladder
report, one card that shows whether a problem is real, and a `justification` on every problem.
Round 10 of Play check 1 (2026-11-21) cut Phase 1 to seven problems (2, 2, 2 and 1) and ten
investigations per system, because ten problems were too many for ten minutes. The removed
items are in `parked/phase1_removed_2026-11-21.yaml`, outside the pack.
Sections 5.2, 5.3, 7, 10 and 11 were rewritten for it. The files of the two dropped systems are in
`archive/dropped-2026-11-18/`.
Step 6 (2026-11-22) replaced the slot board of Phase 2 by a map that the player builds on a grid
(Pouria, planning session). Sections 3, 5.4 and 8 were rewritten from
`review/PHASE2_CANVAS_CONTRACT.md`, which the build session works from too. `palette.yaml` is
gone. The Phase 3 sections (4, 5.5, 6 and the Phase 3 half of 8) still describe the design of
2026-11-17 and are rewritten in Step 8, when Phase 3 moves onto the same canvas.

`tools/lab_scoring.py` is the executable form of the scoring rules of Phases 1 and 3, and
`tools/canvas_scoring.py` of the canvas of Phase 2 (section 8). Where this text and a module
disagree, fix both in the same session. The game engine must return the same numbers as these
modules for the same inputs.

---

## 1. Conventions

**Files.** YAML, UTF-8, two-space indent. One folder per health system under `content/systems/`,
named `<id>-<slug>` (`a-academic`, `b-community`). System B became a private practice on
2026-11-18 and keeps its folder name, because the slug is only a folder name.

**Ids.** Lowercase, kebab-case, unique in the whole pack. Items inside a system carry the system
prefix and a type code:

| Item | Pattern | Example |
| --- | --- | --- |
| Problem | `<sys>-p-NN` | `b-p-03` |
| Investigation | `<sys>-i-NN` | `b-i-07` |
| Canvas fact | `<sys>-f-<word>` | `b-f-risk` |
| Canvas source | `<sys>-s-<word>` | `b-s-chart` |
| Canvas worker | `<sys>-w-<word>` | `b-w-agent` |
| Canvas model | `<sys>-m-<word>` | `b-m-max` |
| Canvas place to run | `<sys>-c-<word>` | `b-c-api` |
| Canvas prompt | `<sys>-pr-<word>` | `b-pr-goal` |
| Canvas action | `<sys>-a-<word>` | `b-a-connect` |
| Canvas case | `<sys>-k-N` | `b-k-3` |
| Canvas result | `<sys>-result` | `b-result` |
| Event | `<sys>-e-NN` | `b-e-05` |
| Character | `<sys>-<name>` or `hs-<name>` | `b-chair` |

The ids of pools (`rad`, `staff`), of the six notes and of the tiles of a map (`t1`) carry no
prefix. A tile id matches `^t[0-9a-z]{1,8}$`.

**Text.** Plain text. No HTML. A line break is `\n`. Two inline marks are allowed in the body and
the note of a tile, in a brief and in a letter (Pouria, 2026-11-17, so that a player can skim):
`**bold**` for the number or phrase that carries the tile, and `*italic*` for a qualifier. No
other Markdown. A tile uses them sparingly, on two to four places. Every text field has a word
limit in `game.yaml` under `text_limits`. The renderer reports any field over its limit.

**Public and key.** This is the rule that keeps answers on the server.

- A field named `public` holds what a player may see. The server sends it only when its trigger
  occurs (the table in section 12).
- A field named `key` holds ground truth and instructor notes. It is never sent to a player
  browser. The host console shows it behind the host passcode.
- Every other field is **mechanics**. The server uses it to compute results. It is never sent as
  is. Only computed results reach the player (a sub-score, a meter, a trace).
- The loader builds client payloads by whitelist. A field that is not `public` cannot leak by
  being forgotten.

**Sources.** Every scored item has a `source` list with one or more ids from the `sources`
registry in `game.yaml` (for example `[RG-T5, KH-CYBER]`). Scored items are problems, insights,
the sources, workers, models, places to run, prompts, actions and cases of the canvas, its
reference map and its traps, monitors, events and event options. An item may add `passage`, a
short paraphrase of the exact sentence it rests on.

**Numbers.** Two families, never mixed.

- *Scores and meters* run from 0 to 100 and higher is better. This holds for all four metric
  categories, so a high cost score means a cheap system and a high complexity score means a
  simple one.
- *Cost units and complexity points* are raw amounts on components and rules. Higher is worse.
  One cost unit stands for the same amount of money per case everywhere in a system. The cost
  ceiling of a system is the radiologist time per case that the system is meant to save,
  expressed in the same units (RG-T9, RG-TAB4).

---

## 2. `game.yaml`

Global rules. One file. Written in Step 1.

| Field | Meaning |
| --- | --- |
| `version`, `status`, `updated` | Bookkeeping. `status` is `cp1-approved` since 2026-11-16 |
| `story_time` | What the play time of each phase stands for in the story. No effect on scores |
| `game.title` | Public title, set with the first system content |
| `game.phase_order` | `[planning, development, maintaining]` |
| `game.health_systems` | `[a, b]` |
| `join.*` | Assignment, practice names, reconnect, late join (section 11) |
| `clock.*` | Time unit, time scale, host controls, warnings, auto-submit |
| `run_of_show` | The 60-minute schedule in minutes |
| `ladder` | The five rungs. Each has `rung`, `id`, `label`, `fits_when`, `example`, `source` |
| `scoring.normalization` | The three-anchor map from raw score to points (section 10) |
| `scoring.four_metric_score.weights` | Weights of validity, reliability, cost, complexity |
| `scoring.score_bands` | Bands of phase points used by letters and the report card |
| `phases.<id>` | Timers, budgets and the scoring numbers of each phase (sections 5, 7, 8) |
| `leaderboards.*` | The four columns (overall and one per phase), the refresh beat, tie-breaks, system score, winners |
| `text_limits` | Word limits per text field |
| `timing_model` | Reading speed and decision time used for the timing estimate |
| `sources` | Registry. Each id has `paper` (RG or KH), `locator`, `gist` |
| `public_source_labels` | How each paper is named to players |

The whole ladder is public. The scoring numbers are public in spirit (the rules slide explains
them) but the file is never sent whole.

---

## 3. `palette.yaml` (removed 2026-11-22)

Until 2026-11-22 this file held the components that a player could place in a slot of the dev
board. Phase 2 is now a map on a grid, and everything a player can place or choose is written
per health system in `build.yaml` (section 5.4): the workers, the models, the places to run and
the prompts. There is no global palette. The section number is kept so that the other numbers
do not move.

---

## 4. `monitors.yaml` (removed 2026-11-26)

**Phase 3 moved onto the canvas on 2026-11-26. The monitors, the credits and the four meters are gone. This section is kept as history. The format in force is the addendum "Phase 3 on the canvas" at the end of this file.**

The monitors a player can fund in Phase 3. One file, shared by all systems. Written with the
Phase 3 content of system B.

```yaml
monitors:
  - id: regression_set
    public:
      label: Regression test set
      description: ...            # what it watches, one sentence
      icon: ...
    credits: 2                    # price in monitor budget credits
    upkeep: {cost: -3}            # meter deltas applied once when funded, for the whole year
    key:
      catches: ...                # the kinds of event it reveals
      source: [RG-T8]
```

Monitor ids: `regression_set`, `override_tracking`, `cost_cap`, `drift_monitor`, `audit_sampling`.
A monitor can be funded at setup or in any later month, from the year's credit pool
(`phases.maintaining.credits`). It watches from the month after it is funded, and its upkeep
applies from the moment it is funded. The credits of all monitors must add up to more than half
of the pool. Every monitor has at least one negative upkeep value, because no monitor is free.

---

## 5. Health system files

### 5.1 `system.yaml`

```yaml
id: b
slug: b-community
public:
  name: ...                       # the health system
  setting: ...                    # one line, for the lobby and the big screen
  premise: ...                    # the paragraph every player of this system reads at join
  practice_profile:               # shown in the reading room
    - {label: Radiologists, value: 14}
    - {label: Studies per year, value: "210,000"}
  baseline:                       # the numbers the practice already knows about itself
    - {label: ..., value: ..., unit: ...}
  cast: [b-chair, b-lead-tech]    # character ids. Everyone of this system, extras included, in
                                  # the order of the list "People in your practice". The
                                  # order must not group the people who matter
key:
  flagship_problem: b-p-04
  summary: ...                    # one paragraph for instructors: the lesson of this system
  source: [RG-T1]
calibration:                      # raw-score anchors, see section 10
  planning:    {zero: 0, floor: 170, ceiling: 1000, provisional: true}
  development: {zero: 0, floor: null, ceiling: null, provisional: true}
  maintaining: {zero: null, floor: null, ceiling: null, provisional: true}
```

`provisional: true` means the anchor is an estimate. The simulator in the balance step overwrites the
anchors and sets `provisional: false`. A session cannot be opened for the event with provisional
anchors.

### 5.2 `problems.yaml` (Phase 1)

A list of exactly `phases.planning.candidates` problems (7). The player sorts each one into a
class. The classes are in `game.yaml` (`phases.planning.classes`): `not_real`, `no_ai` (ladder
rungs 1 and 2), `single_model` (rungs 3 and 4) and `agentic` (rung 5). Every system holds them
in the mix of `class_mix` (2, 2, 2 and 1).

**The player is told the split (Pouria, 2026-11-18).** Each class has a `capacity` equal to its
share of the mix. The player is asked to find the two problems that are not real, the two
that need no AI, the two that need one model, and the one that needs an agentic system. A
class never holds more problems than its capacity.

**How the player sorts (round 8, Pouria, 2026-11-18).** There is no drag and drop and there are
no spots. "Your assessment" is one column with five sections: Unsorted, which holds all seven
problems at the start, and the four classes. A button on the problem card moves the card into a
class, and the card can go back to Unsorted or straight to another class until the board is
sent. Each class shows its count, such as "No AI · 1 of 2". A press on a full class asks which
of its problems goes back to Unsorted.

```yaml
- id: b-p-05
  public:
    title: ...
    description: ...              # what the practice experiences, in the words of the staff.
                                  #   It may carry the fix the staff propose, which is often wrong
  key:
    class: agentic                # not_real | no_ai | single_model | agentic. The scored answer
    real: true                    # is it a real problem in this practice
    tier: 5                       # the rung on the automation ladder, 1 to 5. null when real is false.
                                  #   Not scored. Shown at the reveal and used in Phase 2
    flagship: true                # exactly one per system, and it is the agentic problem
    trap: underbuilt              # none | overbuilt | underbuilt. Real problems only
    tempting_class: no_ai         # the wrong class the card pulls toward. On a decoy: the class a
                                  #   player who believes the staff would give it. null when none
    decoy_kind: null              # when real is false: not_happening | already_solved |
                                  #   someone_elses_problem | too_rare_to_matter
    burden:                       # what the problem costs this practice
      kind: patient_harm          # money | radiologist_time | patient_harm | complaints
      size: large                 # large | moderate | small | none
      note: ...                   # the number behind it, as the practice would measure it
    rationale: ...                # why this truth. The player reads it at the reveal, so it also
                                  #   says what solves the problem
    background: ...               # for the reviewer: the situation in the practice, one paragraph
    justification:                # for the reviewer: how the story earns the class (see below)
      fix: ...                    # what solves it, one line. For a decoy: why nothing is needed
      shown_by: ...               # what in the evidence proves that this class is enough
      tempting: ...               # what a player could propose instead, and why the story rules it out
    settled_by:                   # the ways a player can reach the truth
      - insights: [b-i-10]            # one insight, or two
        settles: real                 # real | not_real | class
        reasoning: ...                # how it reads, in one or two sentences
    source: [RG-T1]
```

**The story must justify the class (Pouria, 2026-11-18).** A player can always think of an AI
for a problem: a model that reads the worklist and ranks it, a model that predicts who will not
come. So a class is never right by assertion. The evidence the player can unlock has to show it.

- `no_ai`. The card shows a simple fix that is proven. It works at another site or in another
  program of the same practice, it worked here before, or the cause is a plain gap on a roster
  or in a rule. The card also shows why a model would add nothing, for example that the list
  already shows what the model would predict.
- `single_model`. The card shows that the simple fix was tried and fell short (a required field
  that gets one word, a checklist that changed nothing, a flag that is on every order), and that
  the work is one fixed task whose inputs are at hand.
- `agentic`. The evidence shows that the simple fix and the single fixed step both fall short,
  because what has to be found differs from case to case and each step depends on the last.
- `not_real`. The card shows the number next to what it should be.

`justification.tempting` names the strongest wrong answer honestly. Where the answer one class
away is defensible, the rationale says so, and the scoring gives it partial credit.

Rules checked by the renderer:

1. Exactly `candidates` problems, in the mix of `class_mix`.
2. `class` agrees with `real` and `tier` through the rungs of the classes. A decoy has no tier.
3. Exactly one item has `flagship: true`. It is on rung 5 and alone in the class with a capacity.
4. Every rung is used, so both kinds of fix without AI (a staffing or process change, and simple
   software) and both kinds of single model (a narrow model and a language model) appear.
5. At least one real item has `trap: overbuilt` and at least one has `trap: underbuilt`. An
   overbuilt trap has a `tempting_class` above its class in `class_order`. An underbuilt trap
   has it below, and not `not_real`.
6. Two or more problems beside the flagship look like agent territory (their `tempting_class`
   is the agentic class). Until 2026-11-21 one of them had to be a decoy. The cut to seven
   problems removed those two decoys, whose case rested on "another office owns it".
7. Every id in `settled_by` exists in `insights.yaml`, and that insight lists the problem.
8. **One card shows whether a problem is real.** Every problem has a `settled_by` entry with one
   insight that settles `real` or `not_real`, and that insight is measured, never an interview.
9. The class of every real problem has an entry with one or two insights, one of them measured.
   At most `evidence.two_card_classes_max` real problems need the second card.
10. The flagship is never classified from one card: the smallest set of insights that settles
    both `real` and `class` for it has `evidence.flagship_cards_min` cards or more.
11. A real problem has a burden of size `large` or `moderate`. A decoy has `small` or `none`,
    except the kinds `already_solved` and `someone_elses_problem`, where the burden may be large.
12. Every problem has a `justification` with its three parts written out.

The `rationale` and the `burden` of every problem are sent to the player at the reveal, so they
are written for the player: no ids, no instructor shorthand, and no reference to a file. A
rationale has at most `text_limits.rationale` words.

`trap` describes the pull on the player. An overbuilt trap is a real problem that sounds like it
needs more automation than it does. An underbuilt trap sounds simpler than it is. The flagship
is the underbuilt trap of both systems, because its card carries the staff's simple suggestion.
Each system also has a **look-alike** next to the flagship, a real problem that reads the same
on the chart and needs no AI (the fixed screening recall next to the nodule chase, the trial
protocols next to protocoling).

The player answers two questions for each problem. *How much does it cost the practice* tells
real from not real, and the burden is what the evidence measures. *What kind of work is it* sets
the class. The flagship is the problem that needs an agent. It does not have to be the problem
with the loudest voice behind it, and in both systems the loudest complaint is a decoy.

### 5.3 `insights.yaml` (Phase 1)

A list of exactly `investigations.per_system` investigations (10). Eight carry evidence.
`investigations.story` of them (2) are **story investigations** (Pouria, 2026-11-17): short, a
little funny, they settle nothing and at most repeat what another insight shows. They carry the
story and make the list a choice. The file order is the order the player sees, and the story
investigations are spread between the others.

```yaml
- id: b-i-02
  method: data_pull               # interview | data_pull | audit | observation
  character: null                 # for an interview: the character id who walks to the meeting table
  public:
    title: ...                    # the action, for example "Match recommendations to completed CTs"
    teaser: ...                   # what the player might learn, without the result. Ten words or so
  bandwidth: 2                    # 1, 2 or 3 blocks, held while it runs. Allowed levels per method are in game.yaml
  seconds: 15                     # must equal the seconds of that bandwidth level in game.yaml
  tile:                           # sent only after the investigation completes
    type: chart                   # stat | chart | quote | audit
    headline: ...                 # an observation. Never a verdict and never a class
    body: ...
    data: {...}                   # by type, see below
  key:
    bears_on:                     # one entry per problem and per thing shown
      - problem: b-p-07
        shows: class              # real | not_real | class
        class: single_model       # when shows is class: the class this evidence points to
        strength: piece           # piece: it is in a `settled_by` set of that problem for that
                                  #   thing. hint: suggestive, in no set. echo: repeats, in no set
        note: ...                 # what this tile adds, and what it still leaves open
    role: evidence                # evidence (the default) | story
    story_note: ...               # for a story investigation: why it is in the game
    yardstick: ...                # for a measured evidence tile: what the tile sets its numbers against
    reliability: measured         # measured | opinion. An interview is always `opinion`
    red_herring: false            # true when the tile invites a wrong reading
    source: [RG-T3]
```

**Methods.** `interview` gives a `quote` tile and plays in the reading room: the player clicks
the character, who walks to the meeting table and speaks in two or three speech bubbles (the `text`
of the quote, split on `\n`, each line within `dialogue_line`). The walk and the talk fill the
investigation's seconds. `data_pull` gives a `stat` or `chart` tile, `audit` an `audit` tile, and
`observation` (shadowing a shift, watching a worklist) a `stat` or `quote` tile, or an `audit`
tile used as a tally of what was seen. In a tally the findings may count different things
(calls, scans, films), so a finding that has its own denominator says so in its label.

**One card shows whether a problem is real (Pouria, 2026-11-18).** The phase is played in ten
minutes, in a rush, in a full room. A player must not have to hold two or three cards against
each other to see whether a complaint is true. So the card that measures a problem carries the
number and what to hold it against, in one of these ways.
- A target, a policy or a contract next to the number, or drawn on the chart as a series with
  one flat value and a name that says what it is ("Target (60 minutes)"). The game draws such a
  series as a dashed reference line.
- A regional, peer or typical figure.
- The practice's own earlier figure (before and after a change).
- Another site or another program of the same practice, where the same thing is done
  differently. This is the strongest comparison, because it also shows the fix.
- A raw count turned into what it costs ("a call every five minutes") or into a share that
  reads directly ("1 in 800").
This holds for decoys too. It reverses the rule of round 6, which kept the number that decides a
decoy off the tile. The practice card (profile and baseline) stays, as context, and no answer
depends on it alone.

**The same card shows the class** for every real problem except the flagship. It says what was
tried, what works elsewhere, or where the missing information sits (section 5.2). The flagship
takes two cards, one for its size and one for the kind of work, and that is the one place where
the player has to put two cards together.

**A tile is still an observation.** It states what was seen or said. It never names a problem as
real, never names a class or a rung, and never tells the player what to do. An interview is an
opinion: the speaker is sincere and may be wrong about the size or the cause, and a measured
card confirms or corrects them. In each system the loudest voice misleads on one problem.

**Accurate, and clear to a mixed room (Pouria, 2026-11-18).** Players are radiologists, so a
clinical detail that is out of date is noticed at once and costs trust. Check every clinical
claim against current practice before it goes on a card or a tile. Example: MRI protocoling
does not routinely need kidney function with today's contrast agents, so the game uses implant
details, operative and clinic notes and outside exams. A term that a card or tile depends on,
and that is not basic radiology, gets a few words of explanation where it first appears. Basic
terms are not defined.

Tile data by type:

| Type | `data` fields |
| --- | --- |
| `stat` | `value`, `unit`, `label`, `comparison` (optional, for example a benchmark) |
| `chart` | `kind` (`bar` or `line`), `x_label`, `y_label`, `series` (list of `{name, points: [[x, y], …]}`), `note` |
| `quote` | `speaker` (character id), `text` |
| `audit` | `sample_size` (how many units were looked at, in the unit the headline names: cases for a trace, shifts or days for a tally), `findings` (list of `{label, count}`), `note` |

Word limits (`text_limits`): a headline has at most 12 words, a body 45, a note 35.

Rules checked by the renderer:

1. The *work* of an investigation is its bandwidth times its seconds. The work of the 10
   investigations adds up to a value inside `investigations.total_work`. Each investigation uses
   a level that `investigations.method_levels` allows for its method, so an interview is light
   and an observation is heavy.
2. Every evidence insight bears on one problem or more. Every `piece` entry appears in a
   `settled_by` set of that problem for the same thing (`real`, `not_real` or `class`), and no
   `hint` or `echo` does. A story investigation has no `piece`, has a `story_note`, uses
   bandwidth 1 or 2, and exactly `investigations.story` of the investigations are story
   investigations.
3. The method mix follows `investigations.method_mix` (four to six interviews, and each other
   method at least once). Every interview names a character and has `reliability: opinion`. No
   `settled_by` set is made of interviews only.
4. A bundle *settles* a problem when it contains every insight of one of its `settled_by` sets.
   At least one bundle within reach settles the flagship (real and class) and every other
   problem's real or not real. The renderer lists the smallest such bundle.
5. (Moved to section 5.2, rule 10.)
6. Every investigation is within reach: the work of all investigations is at most
   `reachable_work`, and at an unhurried pace (half of the bandwidth in use) the last tile lands
   inside the first six minutes.
7. No tile text contains a rung label, a class label, or the words "real", "not real", "agent"
   or "agentic".
8. Every evidence tile with `reliability: measured` has a `key.yardstick` of twelve words or more.
9. At least one tile invites a wrong reading (`red_herring: true`), and it is an interview.

### 5.4 `build.yaml` (the canvas of Phases 2 and 3)

Rewritten 2026-11-22 from `review/PHASE2_CANVAS_CONTRACT.md` (Pouria, planning session of Step
6). The player builds a map: sources on the left, one result on the right, workers on a grid
between them, and lines. One file per health system. Every field under `key` and every number
of quality stays on the server.

```yaml
problem: b-p-05                   # the flagship problem this map solves

grid: {cols: 4, rows: 5}
budget: {money: 100, developers: 3}   # money in thousands of dollars
validate: {runs: 6, seconds: 12}
pools:                            # what the people of the practice can give, per case
  - {id: rad,   public: {label: Radiologist}, max: 3,  over: rush}   # the label names the people:
  - {id: staff, public: {label: Nurse},       max: 10, over: rush}   # "Radiologist: needs 6 min per patient, has 3"
                                  # over: refuse (the default) keeps a map that asks more from
                                  # being validated. over: rush lets it through, and the people
                                  # of the pool get through a share of the cases (section 8.1)
required:                         # optional. A map is ready only with a live tile of one of these kinds
  - {workers: [b-w-radiologist], text: ...}     # the sentence beside Validate until it has one
line_rules:                       # optional. Lines that come with a sentence
  - {from: b-s-images, to: b-w-agent, refuse: true, text: ...}    # not drawn, the sentence says why
  - {from: b-s-chart, to: b-w-radiologist, refuse: false, text: ...}   # drawn, with a word of advice
handoff: {keep: 0.96}             # what survives one line between two tiles
quality_cap: 0.99                 # a prompt cannot lift an AI worker above this

facts:                            # what a case needs. Never shown as such
  - id: b-f-risk
    miss:                         # shown with a missed case, each within miss_line words
      missing: ...                # nothing on the map can reach this fact
      weak: ...                   # the map reaches it, and loses it too often
    key: {note: ...}

sources:                          # six or seven fixed tiles on the left
  - id: b-s-chart
    public: {label: ..., description: ..., icon: ...}
    gives: {b-f-risk: 1.0}        # fact id to trust, 0 to 1
    effort: hard                  # easy | hard. How much digging it takes to find a fact here
    private_data: true            # it holds data that must be protected
    distracts: 1.0                # optional. Below 1, it lowers the judgment of every AI worker that reads it
    run: 0.1                      # money a month while a line leaves it, paid once (2026-11-27, night)
    key: {note: ..., source: [..]}

result:                           # the one fixed tile on the right
  id: b-result
  public: {label: ..., description: ...}   # the description says in one sentence what counts as right

workers:                          # the toolbox
  - id: b-w-agent
    kind: ai                      # ai | fixed | person
    public: {label: ..., short: ..., description: ..., icon: ..., cost_line: ...}
    needs_model: true
    by_model:                     # one entry per model this worker may carry
      b-m-max:  {fetch: {easy: 0.97, hard: 0.82}, decide: {plain: 0.93, hard: 0.80}, catch: 0.15}
      b-m-mini: {fetch: {easy: 0.97, hard: 0.82}, decide: {plain: 0.84, hard: 0.52}, catch: 0.08}
    load: {free: 4, factor: 0.90} # optional. Lines in beyond `free` each cost `factor` of the judgment
    calls: 4                      # model calls per case, multiplies the price of the model
                                  # (only in a pack with no `reading` block, see `reading` below)
    run: 0                        # fixed money a month
    complexity: 3
    key: {note: ..., source: [..]}
  - id: b-w-rule
    kind: fixed
    needs_model: false
    quality: {fetch: {easy: 1.0, hard: 0.0}, decide: {plain: 0.9, hard: 0.0}, catch: 0.0}
    complexity: 1
  - id: b-w-radiologist
    kind: person
    needs_model: false
    pool: rad                     # required for a person
    quality: {fetch: {easy: 1.0, hard: 0.95}, decide: {plain: 0.92, hard: 0.85}, catch: 0.6,
              knows: {b-f-guideline: 0.95}}   # optional (2026-11-25): what the worker holds of a
                                              # fact without a line. An AI worker has it per model
    minutes: {decide: 6, check: 2, per_line: {easy: 1, hard: 5}}   # required for a person
    complexity: 1
  - id: b-w-prep
    kind: fixed
    needs_model: false
    prepares: {image: 0.3}        # optional (2026-11-25), a tool only: a gain per kind of effort
    quality: {fetch: {easy: 0.0, hard: 0.0}, decide: {plain: 0.0, hard: 0.0}}

models:                           # a shelf, not tiles
  - id: b-m-max
    public: {label: ..., short: ..., description: ..., cost_line: ...}
    run: 0.10                     # money a month per call unit
    runs_on: [b-c-api, b-c-private]
    key: {note: ..., source: [..]}

compute:                          # the second shelf: places where a model can run
  - id: b-c-api
    public: {label: ..., short: ..., description: ..., cost_line: ...}
    protects_private_data: false
    price_factor: 1.0             # multiplies the price of every model that runs here. System B leaves it out (no multipliers)
    run_fixed: 0                  # money a month while any tile runs here. `public.bill_line` names it on a bill ("rent")
    key: {note: ..., source: [..]}

prompts:                          # three or four formats. The first one is the default
  - id: b-pr-line
    public:
      label: ...                  # two or three words
      description: ...            # one sentence on what this format is
      sample: ...                 # the opening lines of such a prompt, at most prompt_sample words
    fetch: 1.0                    # multiplies the fetching of the worker that carries it
    decide: 1.0                   # multiplies its judgment
    by_worker:                    # optional. Other numbers for one kind of worker
      b-w-step: {fetch: 1.0, decide: 1.1}
    key: {note: ..., source: [..]}

actions:                          # at most nine, over the four groups of game.yaml
  - id: b-a-connect
    group: build                  # learn | build | buy | negotiate
    public: {title: ..., teaser: ...}
    money: 20                     # paid when it starts
    developers: 2                 # held while it runs, free again when it ends. May be 0
    seconds: 30
    requires: []                  # action ids that must be done first
    unlocks: [b-s-exchange]       # item ids. An item that no action unlocks is open from the start
    insight: null                 # or a tile, in the format of a Phase 1 insight tile (section 5.3)
    story_time: ...               # what the wait stands for
    key: {note: ..., source: [..]}

cases:                            # the validation set: the patients that were worked by hand, in kinds
  - id: b-k-3
    weight: 6                     # patients of this kind
    public: {title: ..., text: ...}     # the vignette. Shown when the case is missed, and at the reveal
    needs: [b-f-nodule, b-f-outside, b-f-guideline]
    difficulty: hard              # plain | hard
    decision_miss: ...            # shown when the facts arrived and the judgment failed
    key: {tests: ..., source: [..]}

notes:                            # in order of priority. At most one is shown per validation
  - {id: rushed,       text: ...}     # people asked for more minutes than they have
  - {id: private_data, text: ...}
  - {id: overloaded,   text: ...}
  - {id: distracting,  text: ...}
  - {id: prompt,       text: ...}
  - {id: stray,        text: ...}

key:
  reference:
    map: {tiles: [...], lines: [...]}
    needs_actions: [b-a-connect, ...]   # what must be done before the reference map can be built
    public_summary: ...           # the announcement at the reveal, within reference_summary words
    rationale: ...
    source: [..]
  traps:
    - id: tracking-list
      kind: underbuilt            # overbuilt | underbuilt | shortcut
      map: {...}
      why_tempting: ...
      why_it_fails: ...
      source: [..]
  examples:                       # authoring only: maps that the review tools score beside the reference
    - {id: first-max, label: ..., map: {...}}
  review: {...}                   # authoring only: text for the review document
```

**Additions of the second version (2026-11-22, after Pouria's review of system B).** The block
above shows the first version. A build file now also carries:

```yaml
# game.yaml, phases.development.money_unit: k$     written after every sum of money

reading:                          # optional (2026-11-28). A model is paid for what it reads
  handoff: 0.5                    # reading units of whatever a tile hands on that is not a prepared source
  tokens_per_unit: 1000           # for the screen only: a unit is shown as this many tokens
# With `reading`, every entry of `efforts` carries `size` (reading units, 0 or more), and the
# monthly price of the model of a tile is units x models[].run x compute.price_factor. The units
# are the sizes of its direct sources, the size of the kind it takes of each source behind a
# tool, and `handoff` for anything else handed on. An evaluation returns `reads` per tile.
# A tool behind a tool looks up `prepares` by the kind the tool before it made, then by the raw
# effort of the source.
efforts:                          # what it takes to get a fact out of a source. Never shown
  - {id: easy,   key: {note: ...}}       # a lookup
  - {id: search, key: {note: ...}}       # finding one patient's records across systems
  - {id: notes,  key: {note: ...}}       # long free text
  - {id: ask,    key: {note: ...}}       # an answer from a person
  - {id: image,  key: {note: ...}}       # the pictures
# A source names one effort. Every worker has one number per effort in `fetch`, and a person
# one in `minutes.per_line`. `easy` and `hard` alone are still valid.

toolbox_groups:                   # the headings of the toolbox, in this order
  - {id: operators, label: Operators}    # who does work and can judge: an agent, the people
  - {id: tools, label: Tools}            # what does one fixed job: an AI step, a narrow model, software, a rule
# Every worker has `group`. A tool of kind `fixed` with `decide` at 0 judges nothing and hands
# what it found to an operator. People are operators and never tools (Pouria, 2026-11-22).

grid.columns:                     # optional. One {label, hint} per column. System B dropped its
  - {label: ..., hint: ...}       # stage names after the demo of 2026-11-22: no names on the columns
workers[].public.task             # a few words on the job the worker does, shown in the toolbox
workers[].public.short            # the name on a tile, a chip and a part box: one or two words
compute[].key.kind                # public | contract | rented | owned, for the checks

prompts[].public.samples:         # shown on the card in place of `sample`
  - {label: For a worker that searches, text: ...}
  - {label: For a worker that decides, text: ...}
```

and `story.yaml` `briefs.development.opening: {hit: ..., missed: ...}`, a first paragraph for a
player who had the flagship in the agentic class in Phase 1 and for one who had not, each
within `phase_brief_opening` words. A player with no Phase 1 result reads `text` alone.

The rules checked by the renderer changed with it: six to eight sources; every source names a
declared effort and every worker has a number for each; operators are one agent and two people
in two pools, tools are three or more with a fixed AI step and a rule among them; one open
unprotected place, one contract, rented GPUs and one or more owned servers, where owned costs
less to run than the contract and the contract less than rented; a format of prompt that helps
shows two samples; no single change raises the reference by more than 0.2 points (a line that
only shows the checker a finding directly is left out of the reference to keep it readable).

A map:

```yaml
tiles:
  - {id: t1, kind: b-w-agent, col: 2, row: 2, model: b-m-mini, runs_on: b-c-api, prompt: b-pr-line}
  - {id: t2, kind: b-w-radiologist, col: 4, row: 2, model: null, runs_on: null, prompt: null}
lines:
  - {from: b-s-chart, to: t1}
  - {from: t1, to: t2}
  - {from: t2, to: b-result}
```

**Words.** A *source* is a place where facts are. A *worker* is a kind of tile: an AI worker, a
fixed rule or a person. A *line* from a source to a tile means "may read this", a line between
two tiles means "hands its work on" and only runs to a higher column, and the one line into the
result means "signs the result". A *live* tile is one from which the result can be reached. The
others are strays. An *item* is anything that can be locked: a source, a worker, a model, a
place to run, a prompt.

**What a player can do** (the exact rules are in the contract, sections 4.2 to 4.5).
- Change the draft map at any time. A map is refused as a whole when a tile is off the grid or
  shares a cell, a part is locked or does not fit (a model that cannot run at that place), a
  line runs backward, starts at a locked source, runs from a source straight to the result,
  more than one line enters the result, or a line meets a rule of `line_rules` with
  `refuse: true`. The screen then takes that one line off and shows the rule's sentence.
- Start an action when the money is there, enough developers are free and its `requires` are
  done. The money is paid at once, the developers are held for `seconds`, and it cannot be
  cancelled. When it ends, its items are unlocked and its insight card joins the player's view.
- Validate, when no validation runs, one is left and the draft is ready: a line enters the
  result, a live tile reads a source, every live AI tile has a model and a place to run, every
  entry of `required` has a live tile of one of its kinds, and no pool without `over: rush` is
  asked for more minutes than its `max`. A validation scores a copy of the draft
  (section 8) and returns the accuracy, one missed case with its reason, and at most one note.
- Choose which of their own validations is submitted. The default is the most accurate one.

**Money and time.** Money is in thousands of dollars. The price of an action is paid once. A
`run` is money a month and is only counted, never scored, in Phase 2. The waits and prices must
be believable for the six months of `story_time.development`, and each action says what its
wait stands for.

**The player keeps the map.** The submitted map, the money that is left and everything unlocked
go into Phase 3 (`phases.development.carries_over`). At the start of Phase 3 a player may take
the reference map of the health system in place of their own.

**Voice.** A description says what a thing is and never how good it is. Nothing on a prompt
card says which format is better. An insight card reports what was seen or said, as in Phase 1.
A person on a card speaks like a real person and never states a mechanic. The lines of a missed
case and the notes describe what happened to a patient or on the map, in plain words.

Rules checked by the renderer (`tools/canvas_review.py`):

1. Every id resolves and carries the system prefix. Every fact is given by a source, every case
   needs known facts, every worker lists known models, a person has a pool and minutes, a model
   names known places, and every action unlocks an item or returns an insight.
2. Six or seven sources. Exactly one is locked, and its action holds developers. Exactly one
   distracts, it is open from the start, and it gives nothing that a better source does not give.
3. Five to seven kinds of case, of both difficulties.
4. The toolbox holds one AI worker that can dig, one fixed AI step, one rule and two people in
   two pools. No person can do everything alone: such a map is not ready, or the person rushes
   and it scores under 15 percent.
4a. (2026-11-23) Every `required` entry names kinds of the toolbox, has its sentence, and the
   reference map has one. A line that is refused gets nothing, or next to nothing, out of its
   source, and every line from a source that fetches nothing has a sentence. No line of the
   reference map meets a rule. Every pool rushes, and the reference map asks nobody for more
   minutes than they have.
5. Four places to run: one open from the start that does not protect private data, and three
   safe ones, each behind an action. Among the safe ones, what costs more to get costs less to
   run, and the dearest also has the longest wait and holds a developer. Two models run only
   at the provider and one open model only on GPUs.
6. Three or four prompts. The first is the default, with both numbers at 1, and open. A long
   one that helps nothing and hurts is open too, and the better ones are locked. The reference
   map carries different prompts on two AI workers, and swapping them costs at least 3 points.
7. At most nine actions over the four groups, three or four with an insight card. All actions
   together cost at least 15 percent more than the budget. The reference map names the actions
   it needs, and the budget pays for them.
8. The reference map is accepted and ready, scores 85 to 92 percent, and no single change
   raises its accuracy (one part of one tile, the kind of one tile, one line more or less,
   another signer, one tile less). A search for the best map within the budget finds none above
   96 percent.
9. At least one trap of kind `overbuilt` and one of kind `underbuilt`. Every trap scores below
   the reference or cannot be validated.
10. A first map from the starting items scores 30 to 50 percent (the examples of the key that
    need no action; 45 until a first map had to end in a radiologist, 2026-11-23).
11. Every fact has its two lines, every case its vignette and its decision line, and the six
    notes are written, all inside their word limits.
12. Story: `briefs.development` is from a cast member, inside `phase_brief_development`, states
    no mechanic and says that the system will run for a long time. `letters.development_reveal`
    has a line for every band and the variant `empty`.
13. The anchors in `system.yaml` are the measured ones (section 10), and every scored item cites
    the registry.
14. Reading load: the letter, the sources, the toolbox, the shelves, the actions and the insight
    cards stay near 900 words, and a typical reader has a first validation by 3:00. Marked
    "review" when missed.

### 5.5 `maintain.yaml` (Phase 3, the design of 2026-11-17, replaced 2026-11-26)

**Replaced. The format in force is the addendum "Phase 3 on the canvas" at the end of this file. What follows is kept as history.**

```yaml
start: {validity: 86, reliability: 82, cost: 74, complexity: 70}   # meters at month 0

monitors:                         # local flavor for the global monitors, optional
  regression_set: {public: {local_note: ...}}

actions:                          # the two shelves, open all year
  - id: b-a-02
    kind: look                    # look | change
    public: {label: ..., text: ...}
    credits: 1
    once: true                    # default true
    months: {from: 1, to: 12}     # optional window
    reveals: [b-e-03]             # look: a one-time check. Listed events that are running and
                                  #   unrevealed are revealed next month, in early mode
    effects: {}                   # change: meter deltas that stay for the rest of the year
    disarms: []                   # change: event ids it prevents, if they have not started
    arms: []                      # change: event ids it sets in motion
    key: {verdict: good, rationale: ..., source: [RG-T6]}   # good | depends | poor

events:
  - id: b-e-03
    archetype: silent_vendor_update     # see the list below
    requires_trigger: false       # true: the event exists only if an option arms it
    onset: {month: 3}             # or {after_trigger: 2} for an armed event
    detect:
      loud: false                 # true: everyone sees it at onset
      monitors: [regression_set]  # any one of these, if funded, reveals it at once
      late_after_months: 5        # otherwise it surfaces this many months after onset. null: never
    drift: {validity: -4, reliability: -5}   # meter deltas per month while it runs. Optional
    public:
      early: {title: ..., text: ...}    # shown when a monitor or loudness reveals it
      late: {title: ..., text: ...}     # shown when harm surfaces without a monitor
    default_option: wait          # applied when the player does not answer in time
    options:
      - id: rollback
        public: {label: ..., text: ...}
        available: both           # both | early | late
        requires_monitor: null    # a monitor id, or null
        effects: {cost: -3}       # immediate meter deltas, they stay for the rest of the year
        stops_drift: true         # default false
        restore: 1.0              # share of the harm this event has done so far that comes back, 0 to 1
        arms: []                  # event ids that this option sets in motion
        disarms: []               # event ids that this option prevents, if they have not started
        grants_monitor: null      # a monitor id that becomes funded from now on
        key: {verdict: best, rationale: ..., source: [RG-T8]}   # best | acceptable | poor
    key:
      teaches: ...
      source: [RG-T8, KH-ROAD2]
```

Archetypes: `new_model_release`, `silent_vendor_update`, `data_drift`, `guideline_update`,
`tool_outage`, `prompt_injection`, `cost_creep`, `automation_bias`. A system uses 7 to 9 events
and at least six different archetypes.

**How a year runs.** Meters are the true state of the system. For each month from 1 to 12:

1. *Drift.* Every event that is armed, has started, and has not been stopped adds its `drift` to
   the meters. Meters are clamped to 0 to 100. What was really applied is remembered per event.
2. *Reveal.* An unrevealed event that has started is revealed now if it is loud, the practice
   funds one of its monitors or a one-time check found it (mode `early`), or if
   `late_after_months` have passed since onset (mode `late`). Reveals are decided once, on the
   state at the start of the month, for all events together. A monitor that is funded or
   granted during a month reveals what it watches from the next month.
3. *Response.* The player picks an available option within `event_response_seconds`. A pick
   applies when it arrives. Without an answer the default option applies when the window
   closes. The window may be longer than a month (60 seconds against 45), so a late pick or a
   default can land in the next month, after that month's drift. The option acts at once: `effects` are added, `restore`
   gives back that share of the remembered harm, `stops_drift` ends the drift, `arms` sets the
   onset of each armed event to this month plus its `after_trigger`, `disarms` cancels events that
   have not started, and `grants_monitor` funds the monitor and applies its upkeep.
4. *Action.* The player may take one action (`actions_per_month`). `fund:<monitor id>` funds a
   standing monitor: its credits are paid, its upkeep applies now, and it reveals what it watches
   from the next month. An action from the `actions` list pays its credits and applies its
   fields. An action the practice cannot afford, has already taken, or takes outside its window
   is refused.
5. *Health.* At the end of the month the health of the month is the four-metric score of the
   meters.

**Credits.** `phases.maintaining.credits` is one pool for the year. Monitors funded at setup are
paid from it, and so is every action. Credits spent early buy more months of effect. Credits
kept back can answer what the year brings.

**Look and change.** A *look* action gives insight and never moves a meter upward: it funds a
monitor or runs a one-time check. A *change* action alters the system without waiting for an
event. It may lift a meter above its starting value, and it must also lower another meter or arm
an event. Action ids follow the pattern `<sys>-a-NN`.

A monitor granted in the middle of the year reveals a running silent event at the next month.
An event that never surfaces before month 12 is reported in the annual review letter.

**A practice that does nothing** funds no monitor, takes no action and answers no event, so
every default applies when its window closes. This is the zero anchor of the phase.
`simulate_maintain` plays it when the policy is empty. An event that is in the policy is
answered in the month it is revealed, and `delays` moves a pick to a later month.

**What the player sees.** The player's meters leave out the drift of events that are not yet
revealed. On reveal, the hidden drift is shown for every month since onset, and the running score
drops at once. The final score always uses the true meters.

Rules checked by the renderer:

1. Every option either has a negative effect, or leaves a drift running, or arms an event. No
   option is free.
2. Every event has a default option with `available: both` and no `requires_monitor`.
3. Every monitor reveals at least one event, and at least three events are silent.
4. For every affordable set of monitors, no more than `max_events_revealed_per_month` events are
   revealed in one month.
5. The do-nothing year scores below the mean of random play, which scores below the best year.
   The renderer prints the three raw scores, the best monitor set and the best option per event.
6. The best year found does not fund every monitor, uses both kinds of action, and does not
   leave the credit pool unused. With actions the best year is found by search, so the renderer
   says how it searched.
7. `actions_per_system.min` to `max` actions, at least two of each kind. Every change action has
   a negative effect or arms an event. No look action raises a meter.
8. At least one silent event can be prevented by a change action taken before its onset, and at
   least one can be found by a one-time check and by no monitor that the best year funds.
9. Story time: the events of the year, their order and their spacing are believable for the
   span in `story_time.maintaining`.

### 5.6 `story.yaml`

Text only. **Nothing in this file affects a score.**

```yaml
briefs:                           # shown when a phase opens
  planning: {from: b-chair, title: ..., text: ...}   # the opening letter of Phase 1. It pops up
                                  # when the phase starts, states the split, explains the
                                  # bandwidth, and stays as the first evidence card
  development: {from: ..., title: ..., text: ...}    # the opening letter of Phase 2, within
                                  # phase_brief_development words. Story voice, no mechanic. It
                                  # carries the one sentence that the system will run for a
                                  # long time, the only warning of Phase 3 in this phase
  maintaining: {from: ..., title: ..., text: ...}
letters:
  planning_reveal:                # the letter from the Chair
    from: b-chair
    always: ...                   # everyone reads this: the true flagship and why
    variants: {rough: ..., steady: ..., strong: ..., outstanding: ...,   # by band of phase points
               empty: ...}        # for a board with fewer problems sorted than
                                  # phases.planning.submission.letter_empty_below
  development_reveal:             # shown at the Phase 2 reveal, with the player's map and the
    from: ...                     # reference map side by side
    always: ...                   # everyone reads this: the reference map in the chair's words
    variants: {rough: ..., steady: ..., strong: ..., outstanding: ...,   # by band of phase points
               empty: ...}        # for a player who never validated a map
  annual_review:
    from: ...
    always: ...
    variants: {...}
banter:                           # small talk in the scene, in the lobby and during play (round 8)
  - id: b-x-01                    # <system>-x-<nn>
    lines:                        # two or three lines, at least two speakers, all from the cast
      - {speaker: b-night-rad, text: ...}
      - {speaker: b-senior, text: ...}
dialogue:                         # speech bubbles in the reading room
  - id: b-d-01
    speaker: b-lead-tech
    text: ...
    trigger: {phase: planning, on: start}
      # on: start | idle | insight:<id> | run_result | trace:<case id> | event:<id> | month:<n> | reveal
announcements:                    # Phase 3 only since 2026-11-22: Phase 2 has no announcements and
                                  # no offers. The format is settled in Step 8
  - id: b-n-01
    phase: maintaining
    from: hs-cio
    text: ...
```

### 5.7 `characters.yaml`

One file for the whole pack. The first cast is written with the Phase 1 content of system B.

```yaml
- id: b-chair
  system: b                       # a | b | all
  public:
    name: ...
    role: ...                     # must not point at an answer (rule 2 below)
    portrait: b-chair             # art key. Since round 8 the portrait is the person's own pixel
                                  # character seen from the front, built from `look`. A drawn
                                  # portrait in content/art/portraits/ replaces it when it exists
  extra: true                     # optional. A person with no interview and no letter, who still
                                  # walks, talks and answers clicks
  look: {hair: grey, hair_style: short, skin: dark, top: navy, detail: glasses}
                                  # the pixel character. hair_style: short | long | bald | covered
  click_lines:                    # three or more. What the person says when a player clicks them
    - ...
  key:                            # for the writer and the artist, never sent to a browser
    voice: ...                    # how this person talks, two lines
    portrait_prompt: ...          # for a drawn portrait, if one is ever made
```

`extra`, `look` and `click_lines` are sent to the browser with the cast. They are not keys.

Rules checked by the renderer (round 8):

1. Every person of a system is in the `cast` of its `system.yaml`, and nobody is there twice.
2. **No role points at the agent project.** A word of a role that is also a word of the
   flagship's title must appear in the title of a problem of another class too. (The first cast
   of system B had a "Lung Screening Coordinator" and Pouria read the answer off the lobby.)
3. A system has at least three extras. An extra gives no interview and writes no letter.
   Everyone else has an interview, a brief or a letter, or speaks on the insight card of a
   Phase 2 action. The extras also hold roles that belong
   to other problems, so the list of people does not single one out.
4. Every person has a `look`, and no two people of a system share one.
5. Every person has three or more `click_lines`, each within `click_line` words.
6. **Small talk carries nothing.** No click line and no line of `banter` holds a number or a
   content word from the title of one of the seven problems. A system has eight or more
   exchanges, each of two or three lines within `banter_line` words, and every person of the
   cast speaks in at least one. The lines are jokes about coffee, computers and each other.

---

## 6. The four-metric score

One formula scores the health of a month in Phase 3. Until 2026-11-22 it also scored a design
in Phase 2, which is now scored on the accuracy of the submitted map alone (section 8.1). V, R, C and X are
the validity, reliability, cost and complexity scores, each 0 to 100.

```
score = 0.30 × V + 0.20 × R + (V ÷ 100) × (0.25 × C + 0.25 × X)
```

The weights live in `game.yaml`. Half of the score is whether the system works. The other half
is what it takes, and it is scaled by validity. Sources: RG-T7 to RG-T10 and RG-TAB3.

---

## 7. Phase 1 scoring

A board is a mapping from problem id to class id. A problem may stay unsorted. A class holds at
most its `capacity` in problems (2, 2, 2 and 1).

```
classify = for each sorted problem:
             95 in its true class
             35 when the problem is real, the chosen class is one of the three real classes,
                and it is one step from the true class in class_order
             0 otherwise (real called not real, a decoy called real, two classes off)
flagship = 285 if the true flagship is the problem in `flagship_class` (agentic), else 0
economy  = round(50 × (classify + flagship) ÷ 950 × (10 − started) ÷ 10)
raw      = classify + flagship + economy           (0 to 1000)
```

An unsorted problem scores 0. There are no negative points. Because every class is limited, a
problem in the wrong class takes the place of another, so one mistake usually costs two.

**Economy (Pouria, 2026-11-22: the same sorting with fewer investigations is better).**
`started` is the number of investigations the player started, of the 10 of a system. The part
is paid in proportion to the sorting points, so a board that is sorted badly earns little for
having looked at nothing: random boards with no investigation earn 15 of the 50 on average,
and that is the floor anchor, so guessing gains nothing. `economy.max` (50) stays below
`exact − adjacent` (60), and the loader refuses a pack where it does not. So one more problem in
its true class is always worth more than every investigation saved, and investigating is never
a mistake. A player who sorts every problem right earns 950 with all ten investigations, 960
with the eight that carry evidence, and 1000 only with none at all, which is a lucky guess.

The reveal letter (`letters.planning_reveal` in `story.yaml`) adds one line by the band of the
player's points. A board with fewer problems sorted than `submission.letter_empty_below` (4)
gets the `empty` line instead, because a line about the player's judgment says nothing true
about a board that was not filled. A player never sees a band id, the raw score or the word
provisional. They see the three parts of the score (sorting, the agent project, and economy
with the number of investigations they ran), the total and the `label` of the band.

---

## 8. Phase 2 and Phase 3 scoring

### 8.1 Phase 2: scoring a map

```
Phase 2 raw = 1000 × the accuracy of the submitted map
```

The submitted map is the player's most accurate validation, the earliest on a tie, unless they
choose another of their own. A player with no validation whose draft is ready at the end has the
draft validated. A player with none scores 0 and has no map. Running cost, people's minutes and
complexity are counted from the same map and are scored in Phase 3.

Everything below is an expected value. Nothing is random, so one map always gets one score. The
executable form is `tools/canvas_scoring.py` (`evaluate`, `map_errors`, `ready_reasons`), which
the engine must match within 1e-9.

**Quality of a tile.** For a live tile `n` with worker `w`:

- A worker without `needs_model` has the numbers of `w.quality`. A worker with `needs_model` has
  the numbers of `w.by_model[model]`, with `fetch` multiplied by the prompt's `fetch` and
  `decide` by the prompt's `decide`, each then held at `quality_cap`. `catch` is not changed by
  the prompt. A prompt with an entry for this worker under `by_worker` uses the numbers of that
  entry. A tile whose prompt is null carries the first prompt.
- `mult(n)` starts at 1. When `w.load` exists and more lines enter `n` than `load.free`, it is
  multiplied by `load.factor` once for every line beyond. For a worker of kind `ai` it is also
  multiplied by the `distracts` of every source with a line into `n`.
- Load and distraction lower the judgment (`decide`, `catch`) and never a fetch.

**Facts and drafts.** Live tiles are visited in order of column, then row.

```
A_n(f)    = the larger of: the best fetch_n(s.effort) × s.gives[f] over the sources s with a line into n,
            and the best A_u(f) × keep over the tiles u with a line into n
have      = the product of A_n(f) over the facts that case k needs
own       = have × decide_n(k.difficulty) × mult(n)
up        = the largest D_u(k) × keep over the tiles u with a line into n, or 0
D_n(k)    = the larger of  own  and  up + (1 - up) × catch_n × mult(n) × own
solved(k) = D_signer(k)
accuracy  = the sum of k.weight × solved(k), divided by the sum of the weights
```

In words: a tile works from the facts it can fetch and the facts handed to it. When a draft
arrives from the left, the tile checks it, and what it catches it does again itself.

**People who rush (2026-11-23).** For a pool with `over: rush` that the map asks more minutes
of than its `max`, `hurry = max ÷ minutes`. A person tile of that pool gets through that share
of the cases and does its whole job on them. On the others it adds nothing and passes on what
it was handed:

```
A_n(f)  = hurry × (the A_n(f) above) + (1 − hurry) × (the best A_u(f) × keep handed to it)
D_n(k)  = hurry × (the D_n(k) above, with `have` taken over the unhurried facts) + (1 − hurry) × up
```

A radiologist asked for 23 minutes who has 3 solves about an eighth of what she would. Two
looks by the same pool are both cut short. Every placed person counts for the minutes.

**Three additions of 2026-11-25 (after Play check 2).**

- *What a worker knows* (`knows`, per fact, in `quality` or in the numbers of a model). The
  best of a fact that a tile fetches starts at what its worker knows: `best(f) = max(knows(f),
  the fetches above)`. A radiologist knows the guideline, a language model knows it roughly, so
  no map loses every patient for want of one line.
- *A tool that prepares* (`prepares`, a gain per kind of effort, on a `fixed` worker). When
  such a tile hands to tile `n`, each of its sources `s` whose effort it names reaches `n` as
  if by a line: `n` fetches it with `own = fetch_n[effort(s)]`, raised to `own + (1 − own) ×
  gain`, with no loss of a handoff. The source counts as a line into `n` for its load (a tile
  that prepares counts as its prepared sources, at least 1), and a person behind it pays
  `per_line[effort(s)]`. A gain of 0 is a connector that changes nothing in the reading (an MCP
  server).
- *`unhurried`.* When some pool rushes, a validation also carries the accuracy that the same
  map reaches with every `hurry` set to 1. The screen says both, so that a player sees that
  the people were short of time and not of skill. It is null when nobody rushes.

**A reference source.** A document that is the same for every patient (a guideline, the web)
has an effort of its own, here `reference`, with `per_line` 0 for every person: it is read
once and not per patient.

**What the map takes to run**, counted over every placed tile and line, live or stray.

- Money a month: for every tile `w.run`, plus for a tile with a model and a place
  `w.calls × model.run × compute.price_factor`, plus `source.run` once for every source that a
  line leaves, plus `compute.run_fixed` once for every place that a tile uses. The same sum is
  returned line by line as the bill (PHASE3_CONTRACT.md, section 12).
- Minutes per case, by pool: for every person tile `minutes.check` when a tile has a line into
  it and `minutes.decide` when none has, plus `minutes.per_line[source.effort]` for every line
  from a source into it.
- Complexity: the `complexity` of every tile, plus 1 for every line, plus 1 more for every line
  between two tiles, plus the number of different models in use minus 1, plus the number of
  different places in use minus 1.

**Flags.** `private_data`: a tile that runs at a place which does not protect private data and
receives it, from a source or from a tile that received it. `overloaded`: a live tile with more
lines in than its `load.free`. `distracting`: a live AI tile that reads a source with
`distracts` below 1. `prompt`: a live tile whose prompt helps nothing and hurts something.
`stray`: a tile that is not live. `rushed`: every person tile of a pool that rushes.

**The missed case and the note.** The loss of a case is `weight × (1 - solved)`. The case shown
is the one with the highest loss that this player has not seen, or the highest when all were
seen. Its reason is read at the signer: `missing` with the first needed fact that never
arrives, otherwise `weak` with the weakest needed fact when that fact is weaker than the
judgment, otherwise `decision`. The text is the vignette of the case with the matching line of
the fact or the `decision_miss` of the case. The note is the first entry of `notes` whose flag
is raised and that this player has not seen.

### 8.2 Phase 3

```
Phase 3 raw = 10 × mean of the 12 monthly health values, on the true meters
```

This was the design of 2026-11-17. Since 2026-11-26 Phase 3 calls the scoring of a map for
every period of two months, on tables that the events of the year have changed:

```
value of a period = 100 × validity × reliability − what the radiologists take off
score of the year = mean of the six values − money spent ÷ cost_per_point
Phase 3 raw       = 10 × the score of the year, never below 0
```

The rules are in the addendum "Phase 3 on the canvas" at the end of this file and in
`review/PHASE3_CONTRACT.md`. The executable form is `tools/maintain_scoring.py`.

---

## 9. Teaching files

### 9.1 `teaching/deck.yaml` (round 8, replaces `teaching/help-slides.yaml`)

**There is no separate slide deck (Pouria, 2026-11-18).** Every slide of the session is content
of the game. The big screen shows the deck, the host console drives it, and outside a phase
every player's screen can mirror the slide on show. The opening, Phase 1 and its recap, the
references and the closing are written (round 11). The sections after Phases 2 and 3 hold
placeholders until those phases exist.

```yaml
sections:                         # one deck, in the order of the session
  - id: intro
    title: Welcome
    stage: intro                  # the engine stage at which the deck opens at this section:
                                  # intro | break.planning | break.development |
                                  # break.maintaining | reflection. One section per stage
    slides:
      - id: s-intro-01
        title: ...                # within slide_title words
        layout: bullets           # optional (round 11): bullets (the default) | title | cards |
                                  # figures | closing | standings | phase | shot. See the list
                                  # under this block
        kicker: Phase 2           # optional, a short line over the title (within slide_title words)
        subtitle: ...             # optional, within slide_bullet words
        bullets: [...]            # up to four, each within slide_bullet words. A plain slide
                                  # needs at least one; a slide with other parts may have none
        cards:                    # optional, up to 4 boxes side by side
          - {tag: "1", tone: sky, title: ..., text: ..., points: [...]}   # title within
                                  # slide_title, text within slide_card words, up to 4 points
                                  # of slide_bullet words each, shown under the text.
                                  # tone: go | sky | sun | lav | rose
          - {system: a, tag: Ashgrove, title: ...}   # a box about one health system: name the
                                  # system and leave the tone out. The box takes the color and
                                  # the shape of that system (blue circle for A, orange square
                                  # for B), the same as everywhere in the game (Pouria,
                                  # 2026-11-22: each team looks for its own color)
        people:                   # optional, who gives the session (the title layout)
          - {name: ..., role: ..., photo: slides/people/x.png}   # photo optional, a file under art/
        figures:                  # optional, up to 3 rows: a picture, its title and a caption
          - {image: slides/x.png, title: ..., caption: ...}      # without an image the caption
                                  # stands in a colored box, or `mark` (a few words, such as
                                  # "in press") with the caption beside the title
        qr: {show: join, label: ...}     # optional. join: the join link of the session.
                                  # {show: link, url: https://..., label: ...}: a link of ours;
                                  # without url the slide shows an empty frame for it
        references: [...]         # optional, lines to read later (the closing layout)
        image: null               # optional, a file under art/ (png or webp)
        images: [slides/y.png]    # optional, up to two more pictures beside `image` (layout shot)
        live_stat: sorting_by_class      # optional, a room statistic the big screen fills in,
                                  # or a list of two: [sorting_by_class, flagship_by_system]
        notes: ...                # optional, for the host only
        placeholder: true         # optional. The checker reports how many are left
        source: [RG-T1]           # optional
```

The layouts (round 11, Pouria asked for designed slides): `bullets` is the plain slide, with a
picture, a live number or a live chart beside the bullets. `title` is the welcome slide: a
large title, the people with their photos, and the QR code of the join link. `cards` puts up
to four colored boxes side by side, with short bullets under them. `figures` shows up to three
rows, each a picture with its title and caption, used for the heads of the articles. `closing`
has the references and a QR code of a link. `standings` is the leaderboard of the game.
`phase` opens a part of the session: the kicker as a large tag, the title very large and the
subtitle under it. `shot` gives most of the slide to its picture, such as a screenshot of the
game, with a few bullets beside it. A word between two pairs of stars (`**money**`) is marked
on the slide. Every picture is a file under `content/art/`, which is public by definition, so
no answer may ever be in a picture. The pictures of the game (`game-*.png`) are taken by
`tools/screen_walk/slide_shots.mjs` from a practice that builds a first map of its own.

Room statistics that are drawn so far: `flagship_hit_rate` (one number), `sorting_by_class`
(bars, the share of each class that the room placed right), `sorting_by_problem` (one bar for
every problem, the share of the room that placed it right, by class once the phase is scored)
and `flagship_by_system` (bars, the share of each health system that found the agent project). Two charts on one slide stand side
by side under the bullets. Before the phase is scored a chart shows its frame without numbers.
The others draw nothing yet.

A slide fills its height (Pouria, 2026-11-22): boxes grow to the foot of the slide and the
bullets of a slide with boxes become a strip across its foot, so write one or two short
bullets there as the thing to take away. The projector shows the slide number in its header
while slides are up, so that people can ask about "slide 7".

A slide of a section that comes after a phase may state answers of that phase, because the
host in charge is asked before shared slides run ahead of the game. Say so in the `notes` of
such a slide.

The deck keeps its place. When the host brings the slides up, the slide shown last is on
screen, so a break can pick up where the last one stopped.

Rules checked by the renderer: slide and section ids are unique, the intro and the break after
every phase each have a section, no stage has two, and titles and bullets are inside their
limits.

(Step 11 replaces the Phase 2 statistics of this list, which belong to the old slot board, by
statistics of the canvas.)
Room statistics available to a slide: `flagship_hit_rate`, `most_reported_decoy`,
`class_confusion` (true class against chosen class), `median_pilot_runs`, `most_common_trace`,
`pilot_to_heldout_drop`, `share_overbuilt`, `monitors_funded`, `silent_events_caught_early`,
`most_missed_event`. Each is computed over the room or per health system.

### 9.2 `teaching/report-card.yaml` (teaching step)

```yaml
sections:
  - id: planning
    title: ...
    lines:                        # each line is shown when its condition holds
      - when: {flagship: missed}  # conditions use the report-card facts listed below
        text: ...
        source: [RG-T1]
closing: {rough: ..., steady: ..., strong: ..., outstanding: ...}   # by band of total points ÷ 3
links: [{label: ..., url: ...}]
```

Report-card facts: phase points and bands, `flagship` (hit or missed), counts of decoys reported
and of problems placed too high or too low, the kind of the submitted design (near a listed trap
or near the reference), the pilot to held-out drop, monitors funded, events caught early or late,
and the option verdict per event.

---

## 10. From raw score to points

Each `system.yaml` carries three anchors per phase.

| Anchor | Meaning | Points |
| --- | --- | --- |
| `zero` | Raw score of a practice that does nothing | 0 |
| `floor` | Mean raw score of random play (Phase 2: a plain first map) | `floor_points` (270) |
| `ceiling` | Best raw score any play can reach | `max_points` (1000) |

```
raw ≤ zero             points = 0
zero < raw < floor     points = 270 × (raw − zero) ÷ (floor − zero)
floor ≤ raw < ceiling  points = 270 + 730 × (raw − floor) ÷ (ceiling − floor)
raw ≥ ceiling          points = 1000
```

Points are rounded half up, once per phase. The total is the sum of the three phase points.

How the anchors are measured:

- *Phase 1.* Zero is 0. Floor is the mean of random boards (the seven problems shuffled into the
  four classes at their capacities, no investigation started, so the economy part is paid in
  full on what little the board earns). Ceiling is 1000.
- *Phase 2.* Zero is 0, the score of a player with no validated map. Floor is 1000 times the
  accuracy of the practice as it works today: the required person alone on the easy sources
  (B: 714, the example `first-rad-alone`). It lies within what the first-map examples of
  `key.examples` score (B: 704 to 758), because since 2026-11-25 most patients of a pack are
  routine and no sensible map scores near zero. Until then the floor was a plain first map
  at 400 (Pouria, 2026-11-23), and before that random ready maps. Ceiling is 1000 times the accuracy of the
  best map that the budget can pay for, found by a search (`--balance`), so it is a lower
  bound until Step 12 measures it again.
- *Phase 3.* Zero is 0. Floor is the raw score of a practice with no deployed map all year
  (the radiologists alone, on this year's patients). Ceiling is the best year found by
  `python3 tools/maintain_balance.py --search`.

---

## 11. Sessions, joining and clocks

These rules are in `game.yaml` and the engine implements them. They are listed here so that
content writers know what a player can and cannot do.

- A new player goes to the health system with the fewest players, and a tie goes in `tie_order`.
  With two systems that is A, B, A, B in order of arrival.
- In a session of a mode listed in `join.choose_system_in_modes` (test and rehearsal) the join
  page lets the player pick the health system. In an event session the game assigns.
- State resets between Phases 1 and 2, and only points carry over. From Phase 2 into Phase 3
  the player keeps the submitted map, the money that is left and what was unlocked.
- Every wait is in game seconds, so a time scale changes only the clock.
- A pause freezes phase timers, investigations, actions, validations and simulated months.
- At zero the game submits what is on screen.
- A late player gets the full budget of the current phase and the time that is left. A phase
  that ended before they joined scores 0. In Phase 3, months before they joined count as a
  practice that did nothing.

---

## 12. What reaches a browser, and when

| Content | Sent to the player |
| --- | --- |
| `system.yaml` `public` | At join |
| Ladder | At join |
| Problem `public` | When Phase 1 opens |
| Insight `public` and `bandwidth`, `seconds` | When Phase 1 opens |
| Insight `tile` | When that investigation completes, to that player only |
| Problem `key`: `class`, `tier`, `flagship`, `rationale`, `burden` | At the Phase 1 reveal, for every problem |
| The canvas: grid, budget, pools with their `max`, validations, the `public` of every source, worker, model, place to run and prompt, a source's `private_data`, a place's `protects_private_data`, a worker's `kind`, `needs_model`, models, `pool` and `minutes`, a model's `runs_on`, the action list (`public`, group, money, developers, seconds, `requires`, `unlocks`, `story_time`), `briefs.development` | When Phase 2 opens |
| The insight tile of an action | When that action ends, to that player only |
| The draft's ready state, the tiles that are stray, incomplete or send private data unprotected, and (when `show_running`) money a month, minutes by pool and complexity | With the player's own draft |
| The accuracy, one missed case (its `public` and one line of why), at most one note, the rank | In each result of the player's own validation |
| Every case `public` with its solved share, the reference map and `public_summary`, the letter | At the Phase 2 reveal |
| The canvas of Phase 3 (the build file with what `maintain.yaml` adds), the periods, the rounds, the reference maps with their test accuracy, the label of the baseline, `cost_per_point` | When Phase 3 opens |
| A report: the two numbers, the test accuracy, the interruptions, the sentences, one failed patient, the part that failed most, the symptom of the worst change, the cause only with its lens, the lens tables only with the lens | At each round boundary, to that player |
| A letter or memo of `news` | At the start of its round |
| Every event with its `reveal` text and whether it cost the player something, the year of each reference map left alone | At the Phase 3 reveal |
| Letters, dialogue, announcements | When triggered |
| The cast with `look` and `click_lines`, and `banter` | At join, with the health system |
| A slide of the deck (title, bullets, image, statistic) | When the host shows it. `notes` reach only a host console |
| Report card | At the end, the player's own |

Never sent to a player before the Phase 2 reveal: the facts, what a source gives, its effort,
its trust and its `distracts`, every number of quality, load, calls and price, the numbers of a
prompt, `handoff.keep`, `quality_cap`, the cases with their weights, needs and difficulty, the
per-case results, the flags `overloaded`, `distracting` and `prompt`, the reference map and the
traps. A case reaches a player one at a time, as the missed case of a validation.

Never sent to a player at all: the numbers above (the reveal sends shares and texts, never the
tables), event `drift`, `detect`,
option `effects`, action `effects`, `reveals`, `arms` and `disarms`, any `key`, the `calibration` block, and this file.

---

## 13. Review instrument

`python3 tools/render_key.py` rebuilds `review/answer-key.html` from `content/`. It runs the
scoring self-test, checks `game.yaml`, and prints the result of each check. A check passes,
fails, or is marked "review" when the content misses a tunable target.
`python3 tools/render_key.py --check <id>` checks one system and writes nothing.
`python3 tools/phase2_report.py` writes `review/phase2-review.pdf`, the one document of the
Phase 2 content: what a player reads, the numbers behind it, the reference map and the traps as
drawings, the named maps with their scores, the balance targets and the open questions. The
checks and the section are in `tools/canvas_review.py`, which the answer key uses too.
`python3 tools/canvas_scoring.py --balance <build.yaml>` prints the balance report of one build
file on the terminal.
`python3 tools/phase1_report.py` writes `review/phase1-review.pdf`, one document with every
problem, investigation and insight of every system, the exact text a player sees, the key and
the reasoning, for Pouria's content review. Since Step 4 the page has
one section per health system with its world and cast, the checks of sections 5.1 to 5.3 and
5.7, the key at a glance, every problem with its justification and its sets, the evidence
matrix, every investigation with its tile, the reachability numbers, the first timing estimate
of Phase 1, and example boards scored on the real key. The checks listed
above for the system files, and the system sections of the page, are added phase by phase, each
in the content step that writes the first files of that phase for system B. Regenerate the page before every content review.

`tools/canvas_scoring.py` has the same two modes for the canvas (`--vectors`, `--score`), and
`--random` for the floor anchor of Phase 2.
`tools/lab_scoring.py` has two more modes for the parity tests of the game engine.
`--vectors <file>` writes test vectors computed on a neutral toy pack. That file holds no game
content and is committed to the public repository under `packages/engine/test/vectors/`.
`--score` reads a request as JSON from standard input and prints the result, so the engine
tests can compare the engine with the reference on the real content, on the Mac only.
Regenerate the vectors whenever a scoring rule changes.

---

## Addendum of 2026-11-25, second round after Play check 2 (sections 5.4 and 8.1)

- **Lines between tiles run in any direction**, also inside one column. The lines between
  tiles must not form a loop (`line_loop`, which also covers a tile joined to itself). The
  old rule that a line goes to a higher column (`line_backward`) is gone. Tiles are scored in
  the order of the handoffs: a tile after every tile that hands to it, and among tiles free to
  come next the one nearer the top left first (column, row, id).
- **`prepares` names a kind of effort, not a gain.** `prepares: {<effort>: {as: <effort>,
  load: <0 to 1>}}` on a `fixed` worker. The tile behind such a tool reads each of its
  sources itself, with its own number for the kind `as`, with no loss of a handoff. The source
  counts toward the load of that tile with the weight `load` (1 when absent), and a person
  pays `per_line[as]`. So a pack carries, for every worker, a number for the raw kind and one
  for each prepared kind (`easy_rx`, `search_id`, `notes_kw`, `notes_vec`, `image_prep` in
  system B), and the prepared one is never lower: a tool that finds nothing passes the whole
  input on. An overloaded worker's judgment is `factor` to the power of the weight beyond
  `free`.
- **The tools of a pack are of two kinds.** Tools that stand between a source and its reader
  (`prepares`, all fetch numbers 0) and tools that read or decide themselves (a measurement
  model, a structured-output call, a rule). `key.guide` says for each its best use and the
  wrong choices, and `tools/facilitator_guide.py` prints both groups apart. Since release
  `20261125-224315-0c0f69c` the game reads `key.guide` too (`{<worker id>: {best, wrong}}`):
  a host who looks at a player in Phase 2 can press the name of a tile and read both lines.
  Keep each to one or two sentences, and give every worker an entry. No player view carries it.
- **A prompt may carry `public.short`**, the name on a tile.
- **`grid`** of system B is 5 by 5.

## Addendum of 2026-11-25, Play check 3 (section 5.4): the three text tools take any text

Pouria, while reading the key document: a regex can do everything a keyword search can, on any
text, and better. A vector search index also takes any text, costs more, and is sometimes less
exact than a regex and sometimes much better. The hover of a tool must not say where it goes.

- **A new prepared kind, `notes_rx`**: long free text behind a regex. Every worker has a number
  for it between `notes_kw` and `notes_vec`, and a person pays the minutes of `notes_kw`. On
  long free text the three stand apart on purpose (Pouria, second message of Play check 3: a
  vector search beats both others by a good margin there, and a regex beats a keyword search
  everywhere): an agent reads 0.82 raw, 0.85 behind a keyword search, 0.88 behind a regex and
  0.95 behind the vector index, a single model call 0.45, 0.58, 0.66 and 0.88. The prepared kinds of both systems are now `easy_rx`,
  `search_id`, `notes_kw`, `notes_rx`, `notes_vec` and the image kind (`image_prep` in B,
  `scan_clean` in A).
- **`prepares` of the three text tools, the same in A and B.** Regex: `easy` as `easy_rx` and
  `notes` as `notes_rx`, each with `load: 0.5`. Keyword search: `notes` as `notes_kw` and `easy`
  as `easy`, each with `load: 0.5`. Vector search index: `notes` as `notes_vec` and `easy` as
  `easy`, each with `load: 0.5`. For all three, `search` and `reference` pass through unchanged
  with their full weight. So a regex is never worse than a keyword search, and the vector index
  is the best on long free text and no better than a keyword search on a fixed-format record.
- **Line rules.** A text tool takes a line from every text source, the open web included, with
  no sentence of advice (the advice told the player where the tool belongs). The refusals that
  stay are the sources that are not text: images or scans, and a person who has to be asked.
- **`public.description` of a text tool** says what the tool is, that it takes any text, one
  example of what it is given (words, a pattern), that it stands between a text source and
  whoever reads it, and that the whole text goes through when it finds nothing. It names no
  source and gives no number. `key.guide` and `key.note` carry the best use and the numbers.
- **The reference maps** carry the regex before the long free text (the chart in B, the clinic
  notes in A), where the keyword search stood.
- **Two things to read (Pouria, second message of Play check 3).** A term that a radiologist
  may not know is explained by a cheap action to learn from: `<sys>-a-blog-text` (keyword
  search, regex and vector search in three lines) and `<sys>-a-blog-mcp` (what an MCP server
  is and is not), 1 of the budget and 10 seconds each, a quote of the developer. A pack now
  has 21 actions, seven of them to learn from, and `tools/canvas_review.py` allows 22.
- **System A's source of long free text is "EHR clinical notes"** (it was "Clinic notes", which
  read as the notes of the ordering clinic).

## Addendum of 2026-11-26, Play check 3, second round

- **One health system.** `game.yaml` lists `health_systems: [b]`. System A and its people are in
  `archive/two-systems-2026-11-26/`. The public name of system B is RadFreaks
  (`tools/rename_practice.py` changes it everywhere).
- **Tools in a row.** A source that reaches a tile with `prepares` through another such tile
  goes on through it. Each tile of the row that names the source's effort adds a candidate
  `(as, load)`, in the order from the source to the reader. The reader takes the candidate it
  fetches best, among equals the lighter, among equals the first, and a person pays the
  minutes of that kind. So a second tool on the same text earns nothing and loses nothing, and
  its tile and lines count toward complexity. A pack no longer refuses a line between two such
  tools.
- **A line may carry the side it leaves and the side it enters** (two optional fields, set by
  the game when a player chooses a dot). They never change a score, and the reference scorer
  ignores them.
- **Ten kinds of case** are allowed (it was eight).
- **Prices.** Money is what is paid outside the practice. Reading and watching cost no money and
  may hold a developer.

## Addendum of 2026-11-26: Phase 3 on the canvas (replaces sections 4, 5.5, 6 and 8.2)

Pouria, 2026-11-26 (`review/phase3_notes.md`): Phase 3 is Phase 2 played on. The full rules,
with every field of `maintain.yaml`, are in `review/PHASE3_CONTRACT.md`, which the build worked
from. This addendum is the summary for content writers.

- **Time.** `phases.maintaining` has `rounds` and `round_seconds`. `maintain.yaml` lists
  `rounds + 1` periods. Report 1 is made when the phase opens, a report at the end of every
  round. An action records the reports seen when it started and when it finished, and counts
  for the report of period `p` when it finished before that report.
- **`maintain.yaml`** holds: `periods`, `grants`, `validate`, `alarm_from`, `baseline` (the map
  of a practice with no system), `score` (`cost_per_point`, the pool of the radiologists,
  `extra_look`, `rushed`), `reliability` (a risk for every worker, for a custom line from
  every source, for a handoff, for every place to run, the `connectors`, `new_map`,
  `hardening`, `interruption`), `lenses`, the `workers`, `line_rules` and `actions` that Phase
  3 adds (an action may carry `repeat` and `run`), `world` (patches that hold all year),
  `events`, `news`, `incidents`, `report` and `key` (`guide`, `strategy`).
- **An event** has `from`, optional `to`, optional `needs` (it acts only on a map that has one
  of these parts), `patches` (to the tables of Phase 2: `weights`, `fetch_as`, `worker`,
  `knows`, `gives` with `unless_through`, `compute`, `model`), `risks` (to lines from sources
  with `behind_connector`, to tiles, to the whole system), `fine`, `repaired_by`, `symptom`,
  `cause` (with the lens that shows it), `alarm`, `reveal` and `key` (`teaches`, `coach`,
  `source`).
- **A repair mends what has already broken.** An action of `repaired_by` counts only when it
  was started after the player saw the report of the event's first period.
- **`build.yaml` `key.references`**: the reference maps that the reveal of Phase 2 shows and
  Phase 3 offers, each `{id, public: {label, summary}, needs_actions, map}`. The first is
  `key.reference`. They are built by `tools/maintain_maps.py`.
- **`story.yaml`**: `briefs.maintaining` (the letter that opens the phase and says how the year
  works) and `letters.maintaining_reveal` (the annual review, `always` and five variants).
- **Voice.** A letter or memo is written by a person of the cast and names no mechanic. A
  `symptom` says what was seen in the reading room and never the cause. A `cause` names the
  part and why. An incident sentence is one concrete failure of one part.
- **Hovers (decision 23, 2026-11-26).** No tool's description says where it goes or what it
  gains. Patient identity matching, CT preprocessing and the MCP server say what they are and
  that they stand between a source and its reader. The place is in `key.guide`.

Rules checked by `tools/maintain_review.py` (printed in the answer key): every id resolves;
every part has a risk and an incident sentence; every text is inside its limit; the reference
maps are ready, score alike on the test set and end the year apart when left alone; the
reference map of Phase 2 left alone ends near a practice with no system; the best year is
played behind the standard connector; the anchors in `system.yaml` are the measured ones;
every event costs a named map something; a repair before the break changes nothing; the
drift shows as a clear drop and only on a map with the measurement model; the best year can
be paid and fits its rounds.

Tools: `tools/maintain_scoring.py` (reference scorer: `--selftest`, `--vectors`, `--score`),
`tools/maintain_balance.py` (the table of named maps and strategies, `--search` for the
ceiling), `tools/maintain_maps.py` (the reference maps), `tools/maintain_review.py` (the
checks), `tools/phase3_key.py` (the Phase 3 section of the answer key) and `tools/facilitator_guide.py` (the guide, `review/facilitator-guide.pdf`).

### Addendum of 2026-11-27: the revision of the year, and what is on the board

The rules are in `review/PHASE3_CONTRACT.md`, section 9. What changed in the files:

- **`maintain.yaml`** gained `models` (models that exist from Phase 3 on: the fields of a model
  of `build.yaml`, `by_worker: {worker: quality}` with their numbers on the test set, and
  `appears`). An action may carry `appears: {round, requires, found}` (not on the board until
  then) and `finds: [{event, insight}]` (what a look finds, with the card that replaces its own
  `insight`). A news item may carry `if_event` (it goes only to a practice on whose map in
  service that event acts). `alarm_from`, the lenses `case_mix` and `drift_alarm` and the
  `alarm` of an event are no longer used by system B. The engine still knows them.
- **A patch** of `op: worker` or `op: model` may give a factor as a list, by periods since the
  event began (the last one holds). `op: model` may change what the workers do with a model
  (`fetch`, `decide`, `catch`) beside its price (`run`).
- **An event** may carry `needs.models` and a risk `{models: [...], tile: x}`. Its `cause` may
  have no `lens`: it is then shown once an investigation has found the event.
- **`build.yaml`.** `requires` of an action now hides it until those actions are done (it was
  shown as blocked). System B uses it twice: the MCP server after the blog post on MCP, and
  "Develop skills for our agents" after the guide on agent skills. `key.references` is a two by
  two since this date: hand-made connections or the MCP server, one gatherer or two (`lean`,
  `two-gatherers`, `connector`, `connector-two`).
- **Voice.** A letter that announces a change says what a person of the practice would know
  that day. The developer's letter on the drift says that sizes look off and names no cause.
  The announcement of a new model quotes its makers.

Rules checked by `tools/maintain_review.py` since this date (32 checks): nothing new in the
first two reports; the developer writes in the round the drift first shows, the price is
announced a round ahead and ShallowSeek 2.0 comes last; what is hidden until something is found
can be found; skills need their guide; the drift costs little in its first report and more
with every report (the reference map loses 1.7, 4.9, 9.0 and 11.4 points of validity);
retraining in the round the drift shows repairs it for the next report; a map without the
measurement model does not drift; the price of Jenson AI is felt only on its models;
ShallowSeek 2.0 validates about 3 points higher than 1.0 and loses clearly in service; left
alone, the reference maps end the year 3 points or more apart; the reference map of Phase 2
left alone gives back about half of what a careful year keeps.

## Addendum of 2026-11-27, later: the clock of Phase 3

- `phases.maintaining.play_seconds` is the play time: at least `rounds x round_seconds` and
  less than one round more. The last round takes the rest. Now `rounds: 7`, `round_seconds:
  120`, `play_seconds: 900`.
- `maintain.yaml` `periods` lists one period for every report of the planned year
  (`rounds + 1`). `calendar: {cycle, first_year}` (optional) says how they repeat: the first
  `cycle` periods are one calendar year. A report that added time brings after the listed
  periods is named from it ("May and June 2028", "May–Jun ’28"). Without a calendar it is
  called "Period 9".
- An event with no `to` holds for good. Nothing may be announced after round 5 (Pouria).
- The rules are in `review/PHASE3_CONTRACT.md`, section 10.

## Addendum of 2026-11-28: tags of an action, and the passcode on a slide

- An action of `build.yaml` or `maintain.yaml` may carry `marks: [{on, tag, short, tip}]`. Once
  the action is done, the board shows `tag` on every worker, model, place to run and prompt
  named in `on` (the shelf, the toolbox, the choosers, the tile and the list of systems).
  `short` is the one word a tile has room for, and `tip` is the sentence a chooser writes out.
  Use it for an action that changes parts a player already has, so that they see their purchase
  did something (Pouria). Such an action counts for the system in service from the next report
  on, with no new validation and no new deployment (`review/PHASE3_CONTRACT.md`, section 14).
- A slide of `teaching/deck.yaml` may carry `solo_passcode`, a sentence with `{passcode}` in it.
  The server fills it with the passcode that a single-player game asks for at that moment and
  leaves the sentence out when anybody may play. The passcode is never written into the pack.
- Validated maps are named "System 1", "System 2" and so on by the game, and the reference map
  is the "Proposed system" in every text a player or a facilitator reads. The ids and the field
  names of the pack keep the word `reference`.
