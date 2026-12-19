# Progress journal

Running handoff log. The spec is [spec.md](spec.md); this file records what is actually built,
what was learned that the spec could not have predicted, and what comes next.

**Update the bottom three sections at the end of every working session.**

---

## Phase status

| Phase | Scope | State |
|---|---|---|
| 0 | Source verification | done — see spec Appendix A |
| — | Repo, PWA scaffold, Pages deploy | done |
| 1 | Data layer + datasheet browser | done (Wahapedia enrichment deferred to 1b) |
| 2 | List Builder + validation | done — review findings fixed 2026-09-13, verified on real data |
| 3 | Play Mode core | **built 2026-09-13** — needs a session on the owner's phone |
| 4 | Missions (CA 2026-27) | **built 2026-09-13** — import, browser, setup wizard, scoring, Tactical deck, card editor, card-state trackers; WHEN DRAWN unit picks and twist automation remain |
| 5 | Reminders | **built 2026-09-13 (late night)** — heuristics, per-rule overrides, in-game phase panel; needs a real game to tune the defaults |
| 6 | Polish + second-faction test | **built 2026-09-13 (late night)** — linked library catalogues, two more factions pass every suite, Update all + roster diff |
| 7 | Owner feedback round: UI redesign, rules fixes, stratagems | **built 2026-09-13 (night 2)** — role-grouped list builder with stats, caps enforced in the editor, detachment rules on units, stat strips at the table, 11e CP fix, Battle-shock step, stratagem import + panel |
| 8 | Several detachments per army (11e DP budget) + Necrons | **built 2026-09-14** — DP budget read from the data, checkbox picker, every consumer pluralised, Dexie v9, Necrons in the fixtures |
| 9 | Editor round: attachment kinds, unit names, picker, unit size | **built 2026-09-14** — Leader/Support/Retainers told apart, numbered and renamable units, annotated attach control with Detach, picker stays open with counts, Reinforced toggle, compulsory loadouts can no longer be emptied |
| 10 | Loadout round, in play | **built 2026-09-14** — weapon abilities the rules grant (with conditions, live when the state is on), profiles the unit cannot take dropped (`PARSER_VERSION` 5), loadout split by model type |
| 11 | Characteristics the rules change | **built 2026-09-14** — stat and weapon-profile modifiers read from both grammars, shown changed (lasting) or temporary everywhere a unit is shown; combined-weapon loadout bug fixed |
| 12 | Unarmed models, and moving around the game screen | **built 2026-09-14** — warning + one-tap repair for models with no wargear, empty loadouts no longer collapsed, jump rail in play, army-list scroll restored when a unit sheet closes |
| 13 | Phone ergonomics | **built 2026-09-14** — conditional modifiers no longer rewrite a number (or invent an invulnerable save), stat lines stay on one line, the roster summary condenses when stuck, the back control is always in reach |
| 14 | Detachment budget, battle sizes, custom points | **built 2026-09-14** — one detachment is always legal whatever its DP, the budget binds from the second on; presets are 1000/2000/3000 with a typed custom limit |
| 15 | Phone round: one screenful at a time | **built 2026-09-15** — the game screen is five tabs under a sticky phase strip, reminders grouped by rule, stratagem rows folded, roster cards down to one corner control, settled wargear stated in a line |

---

## Done

### Repo and hosting

- Public repo `palviktortamas/wh40k-helper`, deployed to
  https://palviktortamas.github.io/wh40k-helper/ by `.github/workflows/deploy.yml` on push to
  `main`. Pages source is set to "GitHub Actions" (not a branch).
- `scripts/check-no-game-data.mjs` runs in CI and fails the build if anything shaped like a
  BattleScribe catalogue, Wahapedia CSV or MFM dump appears in the tracked tree or in `dist/`.
  It matches *format markers* in data files and oversized files anywhere, so the guard itself
  stays free of GW content. See "Guard design" below for why markers do not count against code.

### App scaffold

- TypeScript + React 19 + Vite 8 + `vite-plugin-pwa` 1.3, TypeScript 7, React Router 7.
- Hash routing (`HashRouter`) — static host, no rewrite rules, survives PWA launch.
- `AppShell` with a four-tab bottom bar.
- Theme tokens in `src/index.css`: dark default, light and system variants. Settings screen is
  real (theme switcher + the About/attribution screen the spec requires).
- Dexie at `src/data/db.ts`, currently **version 5** (v1 settings, v2 catalogues/health/overrides,
  v3 rosters, v4 roster-shape migration, v5 games). Sync configuration and tombstones live in
  the `settings` store under `sync.*` keys.
- `worker/` holds the source of the owner's optional Cloudflare sync endpoint (spec §4.4). It is
  not part of the Vite build and holds no game data.
- Service worker registered with `registerType: 'prompt'` → "new version available" toast via
  `src/app/useServiceWorkerUpdate.ts`. Never reloads mid-game.
- Icons are generated from geometry by `scripts/generate-icons.mjs` (hand-rolled PNG encoder, no
  binary blob that cannot be regenerated). Placeholder art — fine to replace.

### Phase 1 - data layer

- `src/data/sources.ts` - source URLs and precedence. No game content, only addresses.
- `src/data/bsdata/schema.ts` - BattleScribe v2.03 types, verified against the live files.
- `src/data/bsdata/parse.ts` - catalogue to internal model. Keeps the raw constraint and
  association graph untouched for the evaluator.
- `src/data/mfm/parse.ts` - the MFM YAML: pricing bands, detachments, enhancements, eligibility.
- `src/data/link/merge.ts` - name normalisation, merge, discrepancy and unmatched reporting.
- `src/data/install.ts` - catalogue discovery and the full install pipeline.
- `src/data/worker/` - the worker plus a typed client. The worker never touches IndexedDB; it
  returns plain data and the client persists it, so Dexie stays in one place.
- Each catalogue keeps its raw source text next to the parsed model so a future app version can
  re-parse offline.
- Screens: Data (install/update/remove, per-source versions), datasheet browser with search and
  role filters, datasheet detail, Data Health.
- Tests: `npm test`. Synthetic-fixture unit tests always run. Two suites are gated so CI stays
  deterministic - set `WH40K_FIXTURES=<dir>` (a directory holding `gs.json` plus one faction flat
  or a subdirectory per faction; **use a Windows-style path such as `C:/Users/...`, Git Bash
  `/c/...` paths are not understood by Node**) for the real-catalogue tests, and `WH40K_NETWORK=1` for the ones that hit
  GitHub. Both gated suites must stay lazy: `describe.skipIf` still evaluates the callback body at
  collection time, so reading a fixture at the top level throws before the skip applies.

### Phase 2 - list builder

- `src/roster/types.ts` - Roster and Selection. A roster is a tree of selection instances that
  mirrors the catalogue entry tree. **`Selection.count` is per copy of the parent** (a model with
  count 9 whose weapon child has count 1 means nine weapons); the evaluator, export, editor and
  Play Mode all read it that way. `linkId` records which entry link an option came through;
  `attachedTo` + `associationId` record leader attachment.
- `src/roster/vocabulary.ts` - the handful of game-system category names the app must recognise
  (Configuration, Character, Warlord, Epic Hero) and the association-group id → label table.
  Game-system vocabulary, never faction vocabulary.
- `src/roster/resolve.ts` - flattens BSData's link graph into a buildable tree, memoised per
  catalogue. Exposes `rootEntryIds` (datasheets), `configurationEntryIds` (roster setup entries
  from both files), `forceEntries`, `catalogueId`, and `childOptions()` for walking a resolved
  entry's selectable children with the group they sit in.
- `src/roster/evaluate.ts` - **the generic constraint evaluator**, rewritten after the review
  (see "Constraint evaluator - semantics" below). `analyseRoster()` returns the evaluation plus
  the editor's questions: `isEntryAvailable`, `isGroupAvailable`, `leaderTargets`.
- `src/roster/defaults.ts` - `instantiate()` takes the choices the data marks mandatory;
  `bareSelection()` for a childless pick; `isSameOption()` matches a selection to an option row
  by link, then group, then entry.
- `src/roster/coreChecks.ts` - layer 2: points limit (skipped when the data's own force limit is
  live), exactly one Warlord who must be a Character, detachment chosen, Epic Hero uniqueness,
  unattached-Leader warning, unspent-points warning, evaluator gaps. Each message cites its rule.
- `src/roster/store.ts` - Dexie `rosters` store, CRUD, duplicate (re-points leader attachments),
  the single `validate()` every screen calls, and the roster-shape helpers: `normaliseRoster`,
  `withDetachment`, `withWarlord`, `withBattleSize`, `withToggle`, `detachmentOptions`,
  `removeUnit`. Catalogue graphs are cached by id **and revision**.
- `src/roster/export.ts` - plain-text export with evaluated unit costs, leaders nested under the
  unit they lead, enhancements, and a plain statement of any validation gaps.
- Screens: `Rosters`, `RosterEditor` (limit, detachment, an "Army configuration" panel with the
  data's own toggles and setup groups, leader "Attach to" select, Warlord button on Characters
  only, per-unit points), `UnitEditor` (availability-gated option groups, steppers, nested
  loadouts).
- Tests: `src/roster/evaluate.test.ts` (invented catalogue, CI) covers group min/max, army-wide
  caps, size-dependent costs, conditional limits, Requisition Thresholds, and the three review
  regressions. `evaluate.live.test.ts` (fixture-gated) adds: configuration normalisation, every
  datasheet instantiates without tripping an availability gate, the flagship deep-weapon cap,
  enhancements gated by detachment and capped, Warlord via the data's upgrade, leader
  eligibility, army-wide caps reported once.

### Phase 3 - Play Mode core

- `src/play/types.ts` - `Game` = frozen roster snapshot + live state. `GameUnit` holds
  `ModelGroup[]`, one per model type in the roster tree, each with total/alive, wounds per model,
  wounds on the current model, and per-model weapons. Undo depth 30, five battle rounds.
- `src/play/snapshot.ts` - roster + parsed catalogue + validation → units. Wounds come from the
  stat line whose name the model name starts with (longest match), else the first line. The
  damaged-profile threshold is parsed from an ability named "Damaged: 1-N …".
- `src/play/actions.ts` - one pure reducer, `apply(game, action)`. Every action records the
  previous state for undo and writes a log line. Phase/turn progression grants 1 CP at the start of
  each Command phase and records VP at the end of each round; going back a turn takes the CP back.
  Damage does not carry over between models. Turn-scoped statuses (Advanced, Fell back) clear when
  the turn ends.
- `src/play/store.ts` - Dexie v5 `games`; `newGame()` freezes the roster (recording whether it was
  legal when started).
- `src/play/useWakeLock.ts` - screen stays on while a game is open.
- Screens: `Play` (continue, start from a roster — illegal lists need a confirm, history with
  results), `Game` (tracker with big Prev/Next, two-player CP / primary VP / secondary VP,
  undo, log, army view with leaders nested under their unit, quick "−1 model" / "−1 W" when the
  choice is unambiguous and a per-model-type panel otherwise, status chips, destroy/revive,
  end-of-game summary with VP by round), `GameUnitSheet` (stats, weapons table with counts from
  the *surviving* models, abilities with once-per-battle checkboxes, attached leader merged in).
- Tests: `src/play/actions.test.ts`, `src/play/snapshot.test.ts` on invented data.

### Phase 4 - Missions (core)

- **No mission data in the repo.** The Chapter Approved deck is Wahapedia's published page,
  converted on the device by `src/missions/parseDeck.ts` (DOM-based; the page's card vocabulary
  is `cgCardCA7`, `ca7Name`, `caPmBlock`, `caPmWhen`, `caPmScore`, `caPmVP`, `caPmCumul`,
  `caPmVPPair` for FIXED/TACTICAL pairs, `caAct*` for objective actions, `caPmIntro` for
  WHEN DRAWN, `ca7Fixed` marks the fixed-eligible secondaries, `caFdRow` the disposition
  pairings; section boundaries are `<h2 id>`s and each deck sits in `.Columns2` wrappers — the
  interactive generator after the twist deck repeats every card and must not be read).
  Schema in `src/missions/types.ts`; `blockApplies()` reads a block header's round wording.
- Import paths (Data screen → Mission deck): **shipped with the build** (since 2026-09-13, late
  night, on the owner's say-so: `scripts/fetch-mission-deck.mjs` runs in the deploy workflow,
  saves Wahapedia's page to `public/missions-ca-2026-27.html` — git-ignored, so the text never
  enters the repo — and `ensureMissionDeck()` imports it at app start when the device has none;
  the Data screen has "Load / Reload the shipped deck"; a dev server has no deck unless the
  script is run locally), **through the owner's endpoint** — the Worker gained `GET /proxy?url=`
  restricted to `wahapedia.ru` — or **"Import saved page"** (save the page as HTML in a browser,
  pick the file). Dexie v6 `missions` store, one record. The bundled page is a same-origin fetch
  the service worker precaches, so it also works offline; a failed fetch in CI is a warning and
  the app falls back to the other two paths.
- Screens: `Missions` (cards by deck, deployment maps from Wahapedia's image URLs), `MissionSetup`
  (the battle sequence as a form: dispositions → derived primaries via the disposition card rows,
  deployment/twist draw or pick, D6 for central objectives, roll-off for attacker, Fixed or
  Tactical with two Fixed picks), `GameMission` inside a game (primary scoring assistant showing
  the blocks that apply this round as tappable "+N VP" lines with an undo, the opponent's primary
  for reference, the Tactical deck: Draw 2, per-line scoring, "Achieved — discard", "Discard (+1 CP
  once per own turn)", "Discard & redraw (1 CP, once per battle)", WHEN DRAWN shuffle-back; Fixed
  mode scores with FIXED values and never discards). The 15 VP per battle round secondary cap is
  enforced and resets on the new round.
- `Game.mission` (optional, absent on older games) holds the setup and the live deck state; all of
  it is undoable. The setup wizard prefills the player's Force Disposition from the roster.
- Tests: `parseDeck.test.ts` (jsdom; the real page is fixture-gated as `missions.html` in
  `WH40K_FIXTURES`), `blockApplies` cases, and reducer tests for the deck rules.
- Walked through in headless Chrome: file import → 25/18/6/6 cards → wizard → scoring → draw →
  achieve → discard for CP, no console errors.
- **Card editor** (spec §6.1, 2026-09-13 night): "Edit" on any primary, secondary or twist card in
  the Missions screen opens `MissionCardEditor` — name, legend, WHEN DRAWN, rules paragraphs,
  objective-action rows, every scoring block (applies-in header, when, lines with VP or
  Fixed/Tactical VP pair, cap, join, cumulative), notes; add/remove lines and blocks.
  `updateMissionCard` swaps the card by id and stamps `deck.editedAt`; the Missions and Data
  screens say so, and warn that a re-import replaces the edits (card ids are name slugs, so a
  running game keeps pointing at the edited card). A `merge()` helper treats `undefined` as
  "delete the field" because the schema is strict-optional.
- **Card-state trackers** (spec §6.2): `MissionState.cardCounters` / `cardNotes` keyed by card id,
  shown as a `− N +` counter and a note field under the primary and every active secondary
  (`CardTracker` in `GameMission.tsx`). The counter is an undo step with a log line; the note is
  not — and **undo now carries current notes forward** (card notes and unit notes), otherwise a
  note typed after a counter change was wiped by the next undo. Old games have no maps; readers
  default to `{}`.
- Also from the Phase 3 leftovers: **default casualty order** — `defaultCasualtyGroup()` picks the
  largest living model group (plain models first, the lone sergeant last), shown as a quick
  "−1 <model>" button on mixed units next to "Remove models…" — and a **Reserves "Arrive"**
  action that clears Reserves / Deep Strike with a log line.
- Walked through again in headless Chrome (driver #4 in the scratchpad): edit → save → reload →
  Data line; "−1 Boy" default; Deep Strike → Arrive; counter +2, note, undo keeps the note; both
  survive a reload; no console errors.

### Phase 5 - Reminders (spec §6.4)

- `src/reminders/types.ts` - the spec's trigger list (`start_of_battle` … `custom`), `Reminder`
  (stable id = the BSData profile/rule/entry id, owner unit/detachment/army, trigger, one-line
  text, `once: 'battle' | 'turn'`, enabled) and `ReminderOverride`.
- `src/reminders/heuristics.ts` - **keyword defaults**, generic game vocabulary only: an ordered
  regex table where the specific moment wins over the phase it happens in ("selected as the
  target" → `when_targeted` before "Shooting phase"; "arrives from Reserves"; "opponent's …
  phase"; "end of your turn"), `once per battle` / `once per turn` detection, HTML and `**bold**`
  stripped, text = first sentence cut to 140 chars. A rule with neither a moment nor a limit is
  `custom` and **starts disabled** — that is what keeps the panel glanceable (Leader, Support,
  invulnerable saves, Deadly Demise…). A once-per-battle rule with no phase becomes an "any time,
  once" reminder shown in the Command phase.
- `src/reminders/derive.ts` - `remindersForGame(game, catalogue, overrides)`: each living unit's
  datasheet abilities and taken enhancements (owner unit), the detachment's rules (owner
  detachment, matched by `game.detachmentName`), and the `faction`/`core` rules every datasheet
  links to **once** as army rules. `remindersForCatalogue` lists everything for the settings
  screen. `showsNow` maps phase × turn → triggers (your Command: command/start-of-battle in round
  1/once-per-*/custom; Movement: movement + arriving from Reserves; Fight: fight + end of turn;
  opponent's phases: `opponent_turn` always, `when_targeted` in their Shooting and Fight,
  `when_charged` in their Charge, `fight_phase` in their Fight). `doneKey` is per round+turn+owner,
  or `battle:` for once-per-battle; `isDone` also honours the datasheet's "used" checkbox.
- Overrides: Dexie **v7** `reminderOverrides` keyed by rule id (`src/reminders/store.ts`), plus
  the master switch in `settings` (`reminders.enabled`). Overrides survive data updates and apply
  to every copy of a datasheet.
- Data model additions: `Detachment.rules` (the detachment entry's own `rules` + rule infoLinks)
  and `ParsedCatalogue.enhancements` (every upgrade entry with an Enhancement cost, text from its
  Abilities profile, keyed by entry id). `GameUnit.enhancements` is filled at snapshot time from
  the roster's upgrade selections whose `entryId` is an enhancement.
- **Parser fix found on the way (PARSER_VERSION 2):** `collectProfiles` followed entry links into
  shared *groups* — the Crusade tree, Enhancements, Warlord — so every datasheet carried ~150
  abilities that were not its own (14 000 for the test faction; the datasheet screens showed them
  too). Datasheet abilities now come from the entry, its models and its infoLinks only; weapons
  still follow group links. `reparseStaleCatalogues()` runs once at app start and re-parses any
  installed record whose `parserVersion` is older **from the raw text it kept** — no download,
  works offline. Bump `PARSER_VERSION` whenever the parsed shape or content changes.
- Screens: `GameReminders` (panel between the tools and the Mission section: "Reminders — X
  phase", grouped by Army / detachment / unit, checkbox per item, once-per-battle chip turns into
  "used" and locks, "on the table" hint on arrival reminders for units not in Reserves,
  Silence/Unmute master switch); Settings → **Set up reminders** → `Reminders` screen (faction
  select when several are installed, search, groups as `<details>`, per rule: on/off, trigger
  select, text input saved on blur, "edited" chip and Reset to default).
- Reducer: `checkReminder` toggles `GameState.remindersDone[key]`; for a once-per-battle unit
  reminder it also syncs `usedOnce` so the datasheet checkbox agrees; undoable, logged.
- Tests: `heuristics.test.ts`, `derive.test.ts`, reducer case in `actions.test.ts`; fixture-gated
  `heuristics.live.test.ts` (prints the trigger histogram, asserts >60% of rules get a real
  trigger and once-per-battle is caught) and a live parser test for detachment rules /
  enhancement text.
- Walked through in headless Chrome (driver #5): settings list (90 groups for the test faction),
  search, enable a passive rule with a new trigger and text → survives reload; game panel per
  phase on both turns, tick, undo, silence; no console errors.

### Phase 6 - Polish and the second-faction test

The point of the phase (spec §8): install another catalogue and prove nothing is faction-specific.
Done with **two** others, chosen as tests only (the owner has not picked the next factions):
a self-contained one and one whose every datasheet lives in a shared library. Both exposed
generality gaps, all fixed:

- **Linked library catalogues.** Every BSData catalogue imports others through `catalogueLinks`:
  all import `Unaligned Forces` (`importRootEntries: true` — Legends fortifications), and some
  keep their content in a `Library - …` / `… Library` file — the faction file is then nothing but
  ~100 root `entryLinks`, with 0 shared entries. The install pipeline now follows the links
  (`fetchLibraries`: the link's *name* is the file name, recursive, a missing library is a
  warning), keeps the texts in `record.raw.libraries`, and the parser and the evaluator graph
  index `[gs, ...libraries, cat]` with the catalogue winning on collision. `PARSER_VERSION` is 3,
  so installed factions re-parse at start; they will lack libraries until re-installed (the raw
  text of a library was never downloaded) — the Data screen says "with N linked libraries" once
  it has them.
- **Datasheet discovery is by root entry link**, not by "shared entry with a primary category":
  `rootEntries()` = the catalogue's root links, plus the root links of `importRootEntries`
  libraries, plus its own shared roots as a fallback. Roots resolve *with* their root link
  (`resolve()` remembers `rootLinks`) so link-carried categories/costs apply — for the test
  factions the root links carry nothing, so numbers did not move. Imported datasheets and
  detachments carry `library: <name>`; the datasheet browser shows a "linked" badge, the Data
  card counts them apart, and the MFM match-rate test excludes them.
- **Roster setup entries come from the catalogue's own links/entries only** (the library's
  only when the catalogue has none). Otherwise Unaligned Forces' own Detachment picker sat next
  to the faction's and every roster showed two "Detachment: at least 1" errors.
- **A shared library holds several factions' detachments** (24 for the test file, 15 legal for
  the faction). The data hides the others with `instanceOf primary-catalogue` gates, so
  `availableDetachmentOptions(roster, graph, analysis)` asks the evaluator per option; the
  roster editor and the live tests use it. The one already chosen stays listed.
- **Evaluator fix: a group's owner is its first `ancestor`.** The library's Enhancements group is
  hidden with `ancestor notInstanceOf Character`. A group is not a selection, so its conditions
  are evaluated against the owning selection — and `ancestors(owner)` skipped the owner, hiding
  enhancements for every Character of that faction. `Context.groupOwner` is set while a group's
  own modifiers run and `countInstances` includes the owner then. Orks never tripped it because
  their gates are worded differently. Test: `src/roster/libraries.test.ts` (invented library +
  group).
- **Live tests are faction-agnostic now**: `test/fixtures.ts` loads `gs.json`, one catalogue,
  optional `.yaml`, and `lib-*.json` libraries; the flagship and enhancement cases skip or search
  where a faction lacks the structure; the heuristics threshold is 50% (the second faction's
  rules text is less phase-worded). All three fixture sets pass every suite (83 / 78 / 78 tests).
- **Update all** (Data screen, next to "Installed") and the **data-update diff**: updating an
  installed faction re-validates its rosters before and after (`rosterStates`: points and error
  count) and lists the ones that changed with links, or "N rosters unchanged".
- Walked through in headless Chrome: the library-only faction installs from the live index
  (1 + 102 datasheets, 2 linked libraries, 24 detachments of which 15 offered), datasheet with
  6 abilities, roster → detachment → unit → editor, 128 reminder groups; no console errors.

### Owner feedback round (2026-09-13, night 2) — UI redesign, rules fixes, stratagems

The owner loaded their faction and asked for: stats/abilities visible while building, units
grouped so they can be found, weapon caps enforced in the editor, an overall UI that scales to a
large army ("more colours"), base stats on the table cards, detachment rules shown on the units
they improve, the 11e rules read so nothing like the CP generation is wrong, and a stratagem
list in Play Mode. Everything below was walked through in headless Chrome on the real catalogue
(driver `walk.mjs` in the scratchpad; it uses a *persistent* Chrome profile so the installed
faction survives re-runs, and it imports the stratagem CSV through the file input).

- **Rules verified against the 11e Core Rules (Wahapedia) and two secondary sources.** Command
  phase = Start → **Gain Core CP: "Both players gain 1 CP"** → Battle-shock step → Command
  abilities → End. The app used to grant only the active player 1 CP; `advance()` now grants
  both (and `retreat()` takes it back from both), a new game starts with **1 CP each**. Also
  encoded: each Stratagem once per phase, one Stratagem per unit per phase, a Battle-shocked unit
  cannot be targeted by its controller's Stratagems (footnote on the panel). Spec §6.2 corrected.
  No 11e cap on CP gained from other sources was found; tournaments may add one.
- **Stratagems (spec §6.3).** BSData has none (verified: zero stratagem entries). They come from
  Wahapedia's `Stratagems.csv` — `src/stratagems/parseCsv.ts` (generic pipe-CSV: BOM, trailing
  pipe, header-keyed), `select.ts` (Core + chosen detachment by normalised name; phase/turn
  match; TARGET-keyword match per unit), `store.ts` (Dexie **v8** `stratagems`, one record for
  every faction; import by file or through the owner's endpoint proxy). **Data facts:** the 11e
  Core set is the ten rows typed exactly `Core Stratagem` (Command Re-roll, Counteroffensive,
  Crushing Impact, Epic Challenge, Explosives, Fire Overwatch, Heroic Intervention, Insane
  Bravery, Rapid Ingress, Smokescreen); rows typed `Core – <Category> Stratagem` are 10th-edition
  leftovers (Tank Shock, Grenade, Go to Ground…) and `Boarding Actions – …` / `Challenger – …`
  are other game modes — all dropped. The table also lists movement "abilities"; only rows whose
  type contains "Stratagem" are kept. Faction rows join by the `detachment` column, so
  `Factions.csv` is not needed. HTML text is converted once, at import, into the app's marked
  form (`**KEYWORD**` from `<span class="kwb">`, `__bold__` from `<b>`, bullets from `<li>`) by
  `src/stratagems/marked.ts`; `Marked.tsx` is the one renderer — no HTML is ever injected. The
  same renderer now shows BSData's `**bold**` ability text properly.
- **Play Mode:** `GameStratagems` panel (Now / All, CP chip, WHEN always visible, tap for
  TARGET/EFFECT/RESTRICTIONS, **Use** = `useStratagem` action: spends CP, marks
  `GameState.stratagemsUsed[round:turn:phase:id]`, undoable, tap again to take back);
  `BattleShockStep` panel in your Command phase (`belowHalfStrength()` in `play/types.ts`, plus
  units already shocked, with Ld; Failed/Passed toggle the status); unit cards carry a **stat
  strip** (`StatStrip.tsx`, first profile only on cards, live W for single models) and a role
  stripe; the unit sheet shows detachment rules that name the unit, enhancements with text, and
  "Stratagems for this unit".
- **Detachment rules on units** (`src/roster/detachmentRules.ts`): a rule's bold-caps tokens are
  read as keyword clauses — "friendly **X** units" first, "**X** units" as fallback, `/` as
  alternatives, multi-word tokens need every word, "excluding **Y**" negates, stat letters and
  weapon abilities are skipped — and matched against the datasheet's keywords + faction
  keywords. A rule naming no unit is army-wide (`undefined`). Shown with a detachment chip in the
  unit editor's Datasheet panel and on the in-game sheet. **Not done:** BSData's
  detachment-conditional *profile modifiers* (69 owners in the test faction append weapon
  keywords such as `[ASSAULT]` when a detachment is present) are still not evaluated; the rule
  text says what they do.
- **List builder redesign.** `RosterEditor`: sticky summary (badge, points meter, DP,
  detachment + Force Dispositions), detachment rule `<details>`, issues folded into one
  `<details>`, **By role / My order** toggle (setting `rosters.unitsView` in IndexedDB), units
  grouped by battlefield role with subtotal and colour (`src/roster/roles.ts` — game-system
  vocabulary: Character / Battleline / Dedicated Transport / Other / Fortification), attached
  leaders nested inside their unit in role view, cards with stat strip, roll-up, enhancement
  chips, Remove asks first. `UnitPicker`: grouped by role, role chips, points at every size from
  the pricing bands, stat strip per row, **i** expands abilities/weapons/keywords. `UnitEditor`:
  stat strip, two columns at ≥900 px (options | Datasheet panel: weapons carried via the shared
  `play/weapons.ts` + `modelGroups()`, abilities, detachment rules, enhancements).
- **Navigating a big list** (owner: "units still not grouped, barely navigable" — they were
  looking at the deployed app before the push; fixed anyway): three densities (**Cards /
  Compact / My order**, setting `rosters.unitsView`), role groups fold on tap of their heading,
  and the sticky summary carries a **jump bar** (one chip per group, anchors `#group-<role>`
  with `scroll-margin-top` clearing the summary). Group headings use fixed words for the known
  roles and the data's own name for the rest — never pluralised ("Infantry").
- **Every primary category is a group** (owner, 2026-09-14: "epic hero, monster and mounted
  groups should be also"). The test faction's roots use nine primaries — Epic Hero, Character,
  Battleline, Infantry, Mounted, Monster, Vehicle, Dedicated Transport, Fortification — and the
  game system also defines Beast, Swarm and Aircraft. `roles.ts` knows all twelve (order,
  heading, colour token `--role-<key>`); `groupByRole()` is the one grouping used by the roster,
  the picker and the datasheet browser, and an unknown primary still gets its own group under
  the data's own name. Roles are not keywords: a Character that is also Infantry sits under
  Characters because that is its primary category in the data.
- **Caps in the editor.** The evaluator now reports **headroom**: per selection, the smallest
  `max − actual` over its own `selections` caps, and — for caps scoped beyond the parent
  (`unit`, `force`, entry-id) — tightened onto every ancestor up to the scope (one more "Boy w/
  Rokkit launcha" is one more rokkit launcha in the unit: `max 1 @unit` lives on the *weapon*
  child, the model entry itself only has `max 2 @parent`). `groupHeadroom` per
  `owner:groupId`. The `+` is disabled at 0 and the group head reads "n / limit · full" (limit
  derived from the room, because the evaluator counts special-weapon models in "9-18 Boyz" while
  the editor lists them in another group). Second net: before any increment `tryChange` runs a
  trial validation and refuses if the count of "at most" errors inside the unit would rise.
- **Design.** Tokens added: `--surface-sunken`, `--accent-soft`, five `--role-*` colours (dark and
  light); shared `Units.css` (stat strip, role stripe/tag, group heads, keyword mark, rule chips,
  ability list, points meter). No web fonts — offline-first PWA, system-ui stays; hierarchy comes
  from weight, size and letter-spaced uppercase labels. Colour is never alone: every role colour
  sits next to its word, Inv/hurt cells carry the value, used stratagems say "Used ✓".
  Layout guards: `.shell__main{overflow-x:hidden}`, `minmax(0,1fr)` grids, wrapping counters —
  the first screenshots showed the editor and the score panel widening the phone page.
- Tests: `detachmentRules.test.ts`, `stratagems/parseCsv.test.ts` (invented export slice in the
  real shape; parser, marked text, detachment join, phase match), CP tests updated. 89 pass with
  the fixtures, 69 in CI.

### Constraint evaluator - semantics (the things that are easy to get wrong)

- **A scope query searches the scope's whole subtree.** `includeChildSelections` does not gate
  visibility. A weapon with `max 1 @unit` two levels below the unit must be found.
- **Counts are relative to the scope.** A node's absolute count is the product of the counts on
  its path; a query reports `absolute / scopeAbsolute`. This is what makes per-copy counts and
  unit-scope caps agree.
- **Children resolve through the parent's resolved options**, matched by `linkId`, then
  `groupId`, then entry id, so link-carried constraints/costs survive. Re-resolving the bare
  shared entry loses 236 divergences in the current catalogue.
- **Option groups are not selections.** They are evaluated against the owning selection; a child
  that recorded its `groupId` counts only in that group (two sibling groups can share an option
  list).
- **A `selections` constraint with no `childId` counts the owning entry; a cost-typed constraint
  with no `childId` sums everything.**
- **`set hidden` is a legality gate**, on entries and on groups. A hidden selection, or one taken
  from a hidden group, is an error. The editor asks `isEntryAvailable(parent, entry, group)` /
  `isGroupAvailable` before offering anything; the unit picker asks with no parent.
- **Requisition Thresholds are `localConditionGroups`**; `before` needs a total document order.
- **Force entries, force category links and category entries own constraints too.** They are
  evaluated as virtual nodes that see the whole roster. This is where the data's own points
  limit (`pts max 0 @parent` set to 1000/2000/3000 by battle size, or incremented by the
  "Points limit" override count), the DP budget, the Enhancements cap, the Character minimum and
  the Warlord min/max live. `pointsLimitChecked` tells layer 2 to stand down.
- **Roster configuration is part of the tree.** Battle Size (game system), Detachment
  (catalogue) and Force Disposition (game system) are `Configuration`-role shared entries; the
  roster holds one bare selection of each and the user's pick underneath. Leaf toggles ("Show
  Legends") are on by being present. `withBattleSize` mirrors `pointsLimit` into the data's
  battle-size option by the number in its name, using the data's own override entry (whose
  *count* is the limit) for other values.
- **The Warlord is the data's own `Warlord` upgrade** linked into every unit, hidden by the data
  unless the unit is a Character; the `Warlord` category carries min 1 / max 1 at roster scope.
  `withWarlord` adds/removes that selection.
- **Associations** (`action: 'group'`) on a leader describe eligible units; their conditions are
  tested against the *candidate* unit except those flagged `queryFromSelf`, which read the leader.
  A unit's `max 1 associations childId=<group id>` counts attached leaders by label via
  `ASSOCIATION_LABELS`. `traverseAssociationGroup` pools the leader with its bodyguard unit.
- `instanceOf @primary-catalogue childId=<catalogue id>` compares against `graph.catalogueId`;
  `ancestor` tests every ancestor; `forces` queries return 1 only for the app's own force entry
  (the first non-hidden one in the game system).
- `add error` / `add warning` modifiers become issues. Army-wide constraints report once.
- Modifiers must all be applied before any constraint is read, because a modifier's `field` can be
  a constraint id.

### The spec's acceptance example was corrected (v0.6)

Spec section 9 used to ask for a 20-model unit built as "17 + 2 special + 1 leader model". In
catalogue revision 3 the first option group is capped at 18 and the leader models sit in a
separate group of 1-2, so the legal 20-model build is 16 + 2 special + 2 leader models (verified
2026-09-13: 180 pts, a third special weapon errors, the 4th copy pays the Requisition surcharge,
the leader attaches, one detachment enhancement applies, over-limit errors from the data's own
force constraint). The owner agreed and §9 now states the current build.

---

## Learned the hard way

### The browser cleared everything after a month unused (2026-10-20)

The owner reopened the app after a month: every roster **and** the installed faction were gone.
No code path deletes either (rosters are only deleted by the user; a data update never touches
them), and both vanished together — the browser evicted the whole origin. The app had never
called `navigator.storage.persist()`, so its IndexedDB was "best effort" storage, which Chrome
clears under pressure and Safari clears after weeks without a visit. The spec's full backup
(§3) had also never been built, so there was nothing to restore from. Not recoverable.

Fixed by: `src/data/persist.ts` (asked once at every start in `AppShell`; Settings shows the
state and offers "Keep data on this device" when declined), and `src/data/backup.ts` — one JSON
file with rosters, games, settings, overrides, reminder overrides and an *edited* mission deck
(`kind: 'backup'`, same envelope as a roster). Restore never overwrites a newer record on the
device and never changes a setting already set here. The Rosters screen points at it when the
list is empty, and nudges when storage is not persistent and the last backup is over 14 days old.
Walked through in headless Chrome on the build: save → `deleteDatabase` → restore → the roster
is back. Headless Chrome reports storage as not persistent (it declines `persist()`); check the
real state on the phone in Settings → Backup.

### Confirming a deploy: key the wait to the commit, not to "the latest run"

`gh run list --limit 1` right after a push can return the **previous** run — the new one is not
registered yet — so waiting on that id reports success for the deploy before the one just pushed.
It happened on 2026-09-14: the deploy of "Share what an attached unit shares" failed
(`actions/deploy-pages` 403 fetching the artifact, a GitHub-side blip; the build step itself
passed), the session reported success, and the owner found the feature missing. Check by SHA:

```sh
gh run list --commit "$(git rev-parse HEAD)" --json databaseId,status,conclusion
# and confirm what is actually live:
curl -s https://palviktortamas.github.io/wh40k-helper/ | grep -o 'assets/index-[^"]*\.js'
# then grep that file for the commit: the build stamps __BUILD_COMMIT__.
```

A failed deploy is re-run with `gh run rerun <id> --failed`; nothing has to be rebuilt.

Things that cost time and are not obvious from the spec:

- **`.gitignore` patterns are not anchored by default.** The rule `data/` also matched
  `src/data/`, so `db.ts` silently never got committed and CI failed on an unresolvable import.
  Use `/data/` for repo-root-only ignores.
- **The owner's machine had Node 18.16 at `I:\Program Files\node js`,** machine-wide. Resolved by
  installing **fnm** (user scope) + Node 24, hooked into the PowerShell profile and `~/.bashrc`.
  - **The Claude Code Bash tool shell is non-interactive** → prefix with `source ~/.bashrc` or you
    silently get Node 18. Every Bash call also prints a red *"We can't find the necessary
    environment variables to replace the Node version"* banner from fnm; it is noise, not a
    failure — read the exit code and the real output.
  - **In this Bash tool, heredocs (`<<'EOF'`) and multi-line inline Python patches fail
    intermittently and silently** (the command reports success but writes nothing, or bash says
    "unexpected EOF"). Write files and patches with the Write/Edit tools, and give `git commit`
    its message with `-F <file>` written by the Write tool.
- **Do not blanket-`overrides` a transitive dep to work around a Node version.** Pinning
  `lru-cache` fixed workbox and broke Babel. Fix the Node version instead.
- **TypeScript 7 removed `baseUrl`** — path aliases now resolve relative to the tsconfig.
- **Vite 8's native config loader** needs `import pkg from './package.json' with { type: 'json' }`.
- GitHub Actions can fail with *"job was not started because it repeatedly failed to be
  acquired"*. That is runner-allocation flake, not the build. Re-run it.
- **Verify a root-cause attribution by execution before acting on it.** The Phase 2 review first
  blamed the flagship false pass on link re-resolution; it was the scope-search bug. Both were
  real, both were fixed, but a fix aimed at the wrong one would have "worked" by accident.

### Source data - corrections to spec Appendix A

Appendix A was written against an earlier catalogue revision. Verified 2026-09-13 against
catalogue revision 3; **prefer these findings over Appendix A where they conflict**:

- **Leader and Support attachment are structured data, not prose.** Selection entries carry an
  `associations` array (`action: 'group'`, `childId: 'unit'`, `scope: 'force'`, `min`/`max`,
  `label: 'Leader' | 'Supported by'`, and condition groups that gate eligibility). Units declare
  `max 1` against association ids `1556-9b56-fba6-4370` (Leader) and `7dcd-7f61-69a7-0294`
  (Support); **those ids are defined nowhere in either file** — the constraint's `childName` is
  the only join to the association `label`, hence `ASSOCIATION_LABELS`.
- **The MFM mirror exposes `leaderTo` and `supportTo` as structured fields.**
- **The `NDP Detachment` category no longer exists.** Detachments are the entries carrying a
  non-zero `Detachment Points` cost (type id `82ae-1066-5107-6ae0`); exactly 15, same as the MFM.
- **Roster setup is data.** `Configuration`-role shared entries: Battle Size (with a "Battle Size"
  group of point-limit options and an "Override points limit?" → "Points limit" numeric entry
  whose count is the limit), Force Disposition, the "Show …" visibility toggles (game system,
  `import: true`), and the catalogue's Detachment picker (group of 17 options, each with DP cost
  and Force Disposition categories). The force entry "Army Roster" carries the pts / DP /
  Enhancements limits, modified by battle size.
- **The Warlord is an upgrade entry** (`Warlord` category, min 1 / max 1 at roster on the
  category) linked into every unit and hidden unless the root entry is a Character.
- **Every unit links in the whole Crusade option tree** (hundreds of upgrades under "Crusade",
  "Battle Traits", "Relics" groups), hidden unless a Crusade force exists. The hidden-group gate is
  what keeps the unit editor usable; do not remove it for speed.
- **Extra scopes the appendix omits:** `ancestor` (352 uses), `primary-catalogue`,
  `model-or-unit` and `upgrade`. `set hidden` is the most common modifier (466).
- **`modifier.field` can be a constraint id**, a cost type id, `hidden`, `name`, `annotation`,
  `defaultAmount`, `error`, `warning`, `category`.
- **A datasheet is a shared selection entry with a `primary` category link**; 52 of the current
  73 roots are of type `model`, 21 `unit`. Play Mode treats a `model` root as its own single model
  group.
- **BSData tags variants in brackets** ("... [Legends]", "... [Crucible]"); normalisation strips
  them or a fifth of the catalogue fails to join.
- Match rates after all of the above: **every detachment joins**, and ~93% of datasheets. The
  remainder are genuinely one-sided and are surfaced on the Data Health screen.

### Guard design

The no-game-data guard first flagged the parser and the docs for *naming* schema fields. Naming a
field is code, not data. Format markers now only count against files that could themselves be a
datafile (`.json`/`.yaml`/`.csv`); everything else is judged on size.

---

## Review findings - Phase 2 (2026-09-13) — all fixed

The independent review found 13 issues that produced false "Legal" badges. All are fixed in
commit "Fix the evaluator's false-legal bugs from the Phase 2 review" and covered by tests;
the semantics section above is the durable record. Summary of what changed per finding:

1. subtree scope search · 2. resolve children via the parent's options + `linkId` · 3. `set hidden`
gate + configuration in the tree · 4. force/category constraints as virtual nodes, detachment DP
counted · 5. link/group-aware option matching · 6. per-copy counts, absolute through the tree ·
7. `add error/warning` · 8. Warlord = data upgrade, Character required · 9. battle size in the
tree · 10. `ancestor`, `forces`, local-group `childId`, army-wide dedupe · 11. cost-typed
constraints default to "any" · 12. export prints evaluated costs and says "validation gaps" ·
13. graph cache keyed by revision.

---

## Done 2026-09-14 - several detachments per army, and Necrons

### An army takes as many detachments as its Detachment Points budget allows

The 11th-edition modular detachment system was already fully described by the data; the app was
what assumed one. **The budget is never written in code.** The game system puts a `max` on the
`Detachment Points` cost type on the force entry and moves it with the battle size: **2 DP base,
3 at Strike Force (2000 pts) or at Incursion if a 3DP detachment is taken, 4 at Onslaught**. The
detachment group is `min 1 / max -1`. So the generic evaluator enforces the budget with no new
check — `coreChecks` now asks only for *at least one* detachment, and nothing anywhere knows the
numbers 2, 3 or 4.

What changed:

- `EvaluationResult.detachments` (plural) plus `detachmentPointsLimit`, read off the resolved
  `max` constraint **after** modifiers — that is what makes it follow the battle size.
- `withDetachmentToggled(roster, graph, entryId, on)` adds/removes one; `withDetachment` is kept
  as "replace them all with this one" for the `pendingDetachmentId` migration path.
- Roster editor: a checkbox list with a `spent / limit DP` meter, options that would overspend
  shown **disabled but visible with "over budget"** rather than erroring after the fact. One rules
  section per chosen detachment.
- Downstream: stratagems are Core plus the union, under **one heading per detachment** at the
  table; reminders and datasheet rules come from every detachment, each tagged with its source;
  the export prints `Detachments: A (1 DP), B (2 DP) — 3/3 DP`.
- **Dexie v9**: `Game.detachmentName` → `detachmentNames: string[]`. The logic is a plain function
  (`src/play/migrate.ts`) so it is tested without an IndexedDB — there is no fake-indexeddb in this
  repo and adding one for this was not worth it. **The upgrade was also run for real**: a git
  worktree at the previous commit served the old app on the same port, its own Dexie database was
  seeded with an in-progress game, and the new app then opened it — round, phase, CP, VP and log
  all kept, `detachmentName` became `detachmentNames: ["Hand of the Dynasty"]`, and the Play screen
  listed the game. Worth repeating for any future migration; note that a **hand-built** IndexedDB
  at v8 is not a valid stand-in (Dexie drops stores it has no metadata for, and the game vanishes —
  that is the harness lying, not a bug).
- Force Dispositions needed no work: the picker is gated by the data, so two detachments widen the
  choice for free (verified — Take and Hold *and* Purge the Foe offered).

### Necrons, and fixtures that run every faction

`test/fixtures.ts` assumed one catalogue per directory, so "the second-faction test" was a manual
`WH40K_FIXTURES` swap nobody would repeat. It now reads either the old flat layout **or a
subdirectory per faction sharing one `gs.json`**, and the three live suites `describe.each` over
what they find. Necrons (rev 22, 68 datasheets + 23 from a linked library, 12 detachments, DP
costs 1–3) passes parsing, reminder heuristics and the constraint evaluator **unchanged** — the
hard rule that a faction is a data install, not a code change, held.

Fixture layout, for the next agent:

```
<dir>/gs.json
<dir>/orks/Orks.json      <dir>/orks/orks.yaml      <dir>/orks/lib-*.json
<dir>/necrons/Necrons.json <dir>/necrons/necrons.yaml
```

### The bug a second detachment found

The roster summary read **"TAKE AND HOLD / Purge the Foe"**. The MFM mirror shouts Force
Dispositions, BSData title-cases them, and which one is stored depends on whether the merge found
a discrepancy for *that* detachment — so one detachment could never show the clash and two could.
Both parsers now title-case at the boundary. **`PARSER_VERSION` → 4**; installed catalogues
re-parse themselves from stored raw text at start.

### Walked through in headless Chrome, on Necrons

Install Necrons from GitHub → new roster at 2000 pts → picker reads **0 / 3 DP** and lists all 12
detachments with costs → take Hand of the Dynasty (1 DP) → **1 / 3** → take Annihilation Legion
(2 DP) → **3 / 3**, the other ten disabled with "over budget" → both rule sections shown, summary
reads both names → untick one and the budget, summary and rules all follow → four units → export
correct → Force Disposition offers both detachments' → Warlord → start a game → stratagems under
**HAND OF THE DYNASTY (3) · ANNIHILATION LEGION (6) · CORE (10)** → reminders name both. **No
console errors.**

Recipe notes beyond the 2026-09-13 one: use `launchPersistentContext` with a profile in the
scratchpad so the faction install survives between runs; the roster name field is
`getByPlaceholder('New army')`; units are picked via `.picker__main`; the export goes to the
clipboard, so grant `clipboard-read` and read it with `navigator.clipboard.readText()`; starting
an illegal roster raises a `confirm`, so attach a `dialog` handler. For the stratagem panel in dev,
run `node scripts/fetch-mission-deck.mjs` first — `public/stratagems-wahapedia.csv` only exists in
a build, and its 404 is the one console error you can ignore.

---

## Done 2026-09-14 (later) - the editor round

### Attached characters are not all Leaders

Everything that joins another unit does so through an association whose `action` is `group`, and
the app flattened them: the warning, the card chip and the attach label all said "Leader". The kind
now comes from the **association's own label**, and deliberately not from a list of two — Necrons
attach Cryptothralls to a Cryptek as **"Retainers"**, which is neither. A live test over both
factions demands every attaching datasheet resolve to a kind: **Orks 17 Leader / 7 Support,
Necrons 13 / 6 / 2 Retainers, none unrecognised**. `'Supported by'` is shown as "Support"; anything
else is shown exactly as the data labels it.

The per-kind caps were already enforced — a second Leader did fail — but with **"Mob: at most 1
points in this selection (has 2)"**, because `describe()` in the evaluator called every
non-`selections` field "points". It now names the rule: "at most 1 Leader".

### Units are numbered, and can be renamed

`unitNames(roster)` derives "Boyz #1 / #2 / #3" from the roster rather than storing it, so deleting
one renumbers the rest and a lone unit keeps its plain name. `Selection.customName` overrides it
(optional field, no migration); clearing the field restores the numbering. The names reach the
cards, the attach picker, the unit editor, the text export and the **game snapshot**, so the table
shows what the list showed.

### The attach control, and Detach

"Attach as Leader" / "Attach as Support", each target annotated with what it already holds —
`Boyz #1 · Leader taken by Warboss` (disabled) or `Boyz #1 · free · Leader: Warboss` when a support
character looks at the same unit. Capacity comes from the association's own `max`. Detach is its
own button; it used to be a "— not attached —" line buried in the dropdown, which is why the owner
thought it was missing.

### The picker stays open

Picking no longer closes it, each row carries a running "n in list" count, and the back control
says Done.

### Reinforced: one tap to full size

The owner's report was "the weapon limit should change when the unit is reinforced". **The
evaluator was already right** — a probe showed Special Weapons room 3 at 10 models and 6 at 20. The
trap is that a mob is *two* model groups: pressing + on the troopers alone reaches 18 Boyz + 1 Nob
= **19 models, already charged at the 20-model price of 180 pts**, and the data's
`increment 3 when the unit has ≥ 20 models` never fires.

`roster/size.ts` fills **every** model group by asking the evaluator for `headroom` and
`groupHeadroom` and taking what it offers, one model at a time so a shared group cap is never
overshot. Nothing here knows any unit's sizes. Size means *models directly under the unit*, so
weapon options hanging off those models are untouched — a bigger mob is not a better-armed one.
Shrinking reads the minimum off a freshly instantiated copy, which keeps the loadout.

Verified in the browser: 10 models · 90 pts · Special Weapons **0/3** → tick → 20 models · 180 pts ·
**0/6** → untick → back to 10 · 90 · 0/3. A live test grows and shrinks every resizable unit in both
factions (31 in total) without adding a single error, and records which allowances actually grow
with size: **Orks Special Weapons 3→6** and Grot Tank extra weapon 1→2; Necrons has none, which is
why that assertion is asked of the fixtures as a whole rather than per faction.

### A compulsory loadout cannot be emptied

Taking a `min 1 / max 1` group to zero left an illegal unit **and hid the nested options of
whatever was removed**, so there was no way back — the owner's "I have to choose a loadout, can't
choose none". `−` is now disabled at the group's minimum, with the reason in the tooltip. Because
`+` is greyed while such a group is full, that alone would make switching impossible, so in a
one-of-N group **`+` on another option swaps to it** (and skips the increment guard, since a swap
does not grow anything).

### Reading before choosing (2026-09-14, later still)

Three complaints with one shape: the app knew things it was not showing.

- **An enhancement can be read before it is taken.** `OptionTree` carries an optional
  `texts: Map<entryId, string>`; any option the catalogue has rules text for gets an `i` that
  expands in place. Built from `catalogue.enhancements`, so it costs nothing and will cover
  whatever else the parser learns to carry.
- **A detachment says what it gives you.** Its `<details>` now has three sections — Rules,
  Enhancements (name, points, full text) and Stratagems (CP, turn/phase, effect).
  `roster/detachmentInfo.ts` does the join the sources force: the **mirror** lists a detachment's
  enhancements by name and price, **BSData** carries the text, and only the name connects them, so
  it matches through `normaliseName` (the same matcher the cross-source merge uses) and still lists
  an enhancement whose text it cannot find rather than dropping it. The Core stratagems are left
  out on purpose: they belong to every army and say nothing about *this* detachment.
- **A unit shows who has joined it.** The unit editor lists its attached characters with kind and
  points, and every ability and enhancement they bring appears in the Abilities section tagged
  `WARBOSS · LEADER`. Which of a character's abilities confer to the bodyguard is a judgement the
  rules make in prose, so everything is listed and tagged rather than guessed at.

Watch out when testing enhancements: a detachment's enhancements are often gated ("WAGON unit
only"), so an empty Enhancements group on a Warboss is the *data* being right. Blitz Brigade shows
none; War Horde offers four.

### Loadouts on a full-size unit (2026-09-14, later still)

Three bugs, one root: **a special-weapon model replaces an ordinary one**. "Boy w/ Rokkit launcha"
is not an extra Boy, it is one of the mob's Boyz carrying a rokkit. The data says so by nesting the
Special Weapons group *inside* the size group — worth knowing, because the editor renders those
rows against the **unit**, not against the Boy, so the plain Boy is their *sibling*, not their
parent. An hour went into that; the DOM nesting suggests otherwise.

1. **Taking a special weapon at full size was refused.** The unit is 18/18, so adding one breaks the
   size cap and the increment guard says "At the limit the data allows for this option" while the
   owner has zero of them. `OptionRow` now, on refusal, offers the evaluator a version that takes
   one from a sibling model (largest first) and uses the first it accepts — hint: "Replaced one
   Boy". Which sibling is the right donor is never assumed; the evaluator decides.
2. **Two Nobz shared one loadout.** Two models are one selection with `count: 2`, so the loadout
   hanging off it is shared. `roster/split.ts` separates a pick into one selection per model, each
   with its own copy, and `GroupEditor` then renders a row per copy ("Nob 1 of 2"). `mergeSelection`
   puts identical copies back, so it is not a one-way door; copies equipped differently refuse to
   merge rather than silently discarding one. The offer is capped at **6 copies** — sixteen
   expandable loadouts is not an editor, and a big unit's variation is what the data's own
   special-weapon entries are for.
3. **Reinforcing a mob that already had a special weapon overshot to 19/18** — my own bug from the
   Reinforced toggle. `withUnitSize` grew the replacement model too (changing the loadout) and could
   not see the size cap, because that model's group is the nested one. Growth now skips models
   outside the unit's own size groups **and** offers every step to the evaluator, largest first,
   keeping the first that adds no error. No group topology is hard-coded.

Fixture note: a synthetic catalogue only reproduces this if the special-weapons group is nested in
the **size group**, not in the model entry. Put it in the model entry and the evaluator will happily
allow 21 models, and the test will lie.

### Faction states, and four smaller fixes (2026-09-14, evening)

**Marks — states a codex names, granted and read from the data.** The owner asked for Ork
"riled up": choose which unit a Warboss riles up, rile the whole army with a Waaagh!, and see the
5+ invulnerable it grants. None of that is in code as Ork anything. `src/play/marks.ts` discovers
the states from the installed catalogue, using the data's own convention: it bolds **KEYWORDS** in
capitals and writes states in prose (**riled up**).

A phrase counts as a state only when something **sets** it *and* something **reads** it — a state
nothing can put a unit into is a turn of phrase, and one nothing reacts to changes nothing. On the
owner's data that yields **Orks: 7 states, 95 granting abilities (85 self, 8 chosen, 2 army-wide);
Necrons: none**, which is correct — the Necron codex invents no such state.

Hard-won details, all of which cost a wrong first attempt:

- A rule's subject is often a line above the grant ("That unit: — Is no longer battle-shocked. —
  Is **riled up** until…"), so the "is this about a unit?" test must read the **whole rule**, not
  the words before the mention. Scoped to the sentence it found 14 grants instead of 95.
- "If this unit is on the battlefield, friendly ORKS units are **riled up**" *grants*; "While this
  unit is **riled up**, …" *reads*. The difference is whether the if/while clause runs unbroken to
  the mention — a comma between means the condition was about something else.
- A rule that only grants a state is not an effect of having it. An effect is a rule that mentions
  the state somewhere that is **not** a grant. That one line is what keeps "War Cry" out of the
  list of things being riled up does for you.
- "selected to shoot" is a moment, not a state; `damaged` is the wounds threshold the app already
  tracks. Both are excluded by name-shape and by the core-state list.

In Play: a unit sheet offers the states that can reach it, shows every rule that speaks about them
tagged with the state, and badges an invulnerable save the state grants (`5+ invulnerable save
while riled up`). A reminder whose rule grants a state gets the control to do it — a unit picker
showing who already has it for "select one friendly unit", a "Make all N riled up" button for an
army-wide sweep, and the duration in the rules' own words. Marks are cleared by hand; expiry from
prose ("until the start of your next turn") would be guesswork, so the wording is shown instead.

**Follow-ups the same evening:** who a state reaches is a property of the **whole rule**, not of
the sentence that grants it — an army rule names its audience once at the top ("Friendly ORKS with
this ability can: …") and grants the state three bullets later, so reading the sweep from the
granting sentence made the Waaagh! offer a unit picker instead of applying to everyone. Fixing that
also corrected the split on real data: the army rule is repeated on every datasheet, so the counts
moved from 85 self / 2 army to 12 self / 75 army, which is what the data actually says. A game in
progress can now be deleted from the Play screen; only finished ones could be.

**Four smaller fixes:**

- Stratagems say who they can be used on: "Target:" on the row in Play, and Target/When/Effect in
  the detachment section when building a list.
- Secondaries showed the other mode's scoring. A card can price a deed differently in Fixed and
  Tactical *and* carry lines that exist in only one — one scores per character killed in Fixed and
  all-or-nothing in Tactical, on the same face. `missions/scoring.ts` picks the lines and the value
  for the mode being played.
- **"Once per battle round" matched "once per battle"** — one word apart, a whole game in
  consequence: the ability was filed as once-per-battle and vanished after its first tick.
- An ability that fires when a model is destroyed is not a reminder; it surfaced in whatever phase
  its text happened to name. Those start switched off (31 abilities in one faction, 23 in the
  other) and can be switched on in Settings like any other.

### Reminder quality, and three Play fixes (2026-09-14, late)

The owner read the reminders one by one and found them full of errors. Two root causes, both
measurable, both now guarded by live tests over the real catalogues.

**Phase vocabulary was being read as a moment.** `TRIGGER_RULES` matched things like
`ranged (attack|weapon)s?` and `melee attacks`, so a passive modifier — "Ranged attacks that target
this unit have -1 D" — was filed under Shooting and shown every Shooting phase. That is why
reminders appeared "on the whole page". The patterns now match **moments** ("in your Shooting
phase", "selected to shoot", "has shot") and never bare vocabulary.

**A rule's duration was being read as its trigger.** "In your Shooting phase, …, until the end of
the turn" matched the `end_of_turn` rule, which sat above the phase rules, and landed in the wrong
panel. A rule that *opens* by naming its phase now wins outright — checked against the rule's own
text, because `infer` prepends the ability name and its full stop breaks an anchored match.

**And a reminder must be worth having at the table** — but "passive" is *not* the test, which the
first attempt got wrong. Requiring an action switched off "Attacks that target this unit with a S
greater than its T have -1 to wound rolls", which is exactly what you need reminding of the moment
you are shot at. What is genuinely useless is what is settled **before** the first turn, so only
that is dropped: army composition ("in the Muster Armies step", "can be attached to the following
unit") and a rule whose entire content is granting a keyword.

**The BATTLELINE example was not a useless rule at all — it was a useless summary.** "Adrenaline
Junkies" opens with a list-building aside and carries its real content in the next bullet ("when a
friendly SPEED FREEKS unit is selected to make an advance/fall-back move…"), and the panel quoted
the first sentence. A reminder is now summarised by **the clause that says when to act**, so it
shows the half that matters. Same rule, and its trigger also moved from Charge to Movement once
"eligible to declare a charge" stopped counting as a moment — that phrase describes the state a
move leaves a unit in.

Measured on the owner's data: rules that state a phase and are filed elsewhere went **3 → 0**
(Necrons) and **4 → 0** (Orks); passive-but-enabled went **13 → 4** and **42 → 6**. Both examples
the owner named are fixed — one is no longer a reminder at all, the other moved to the phase it
states. Two live assertions now hold the line: zero misfiled, and fewer than 45% of a codex enabled.

Note the older assertion "most rules must get a trigger" had to be inverted: most of a codex *is*
passive, so it now checks a band rather than a floor.

**Three Play fixes:**

- **Opening a unit landed wherever the list was scrolled.** `window.scrollTo` does nothing here —
  the app scrolls the shell's `<main>`, not the document. `screens/scrollToTop.ts` finds the
  scrolling ancestor rather than naming it. Measured: 3879 → 0.
- Stratagems are gone from the unit sheet. The phase panel already lists them, and repeating them
  pushed the stat line off the screen.
- Every stratagem row expands, including those not timed for this phase. They always could — they
  simply had no affordance, so a chevron is now on every row and the dimmed ones keep it in the
  accent colour: dimmed is not disabled, and their rules are worth reading before committing to a
  turn.

---

## Done 2026-09-14 (later still) - the loadout round, in play

The owner opened a mob at the table and found the loadout section the weakest part of the app:
weapons showed none of what the army's rules give them, profiles appeared that the unit has no
access to, and a twenty-model mob was one undifferentiated wall of numbers.

### Weapon abilities the rules grant (`src/play/grants.ts`)

A weapon's printed keywords are half the story: a detachment says "friendly ORKS units' melee
attacks have [SUSTAINED HITS 1]", the faction rule grants [ASSAULT] while a unit is in a state,
and the datasheet's own ability grants [LETHAL HITS] only after a charge. None of that is on the
profile, so the table showed a strictly weaker weapon than the one being rolled.

The sources write every one of those in a single grammar — `<scope> [melee|ranged] attacks have
**[ABILITY]**` — with the condition, when there is one, in the clause before it or in the colon
heading above it. `weaponGrants()` reads exactly that and nothing else; anything else a rule does
(+1 to hit, re-rolls) stays in the rule's own text, which the sheet already shows in full. No
faction is named anywhere, and it works unchanged on Necrons (Hypermotility Protocols,
Tools of Dominion).

- The chips sit on the weapon row, in the accent colour and prefixed with `+` (never colour
  alone). A conditional one is muted and marked `*`, and every grant is spelled out below the
  table with its rule, its source and its condition.
- `resolveGrants()` marks a grant **live** when its condition is a state the unit is already in:
  toggle "riled up" and the faction rule's `[ASSAULT]*` becomes a plain `[ASSAULT]`. One ability
  granted twice shows once, the live grant winning.
- Sources fed in: the detachments the army took (filtered by `ruleAppliesTo`), the unit's own
  datasheet and faction abilities, its enhancements, and the rules of the states it is in. An
  attached Leader gets its own set.

### Profiles the unit has no access to

Every datasheet in the game links the game system's shared Crusade-relic trees, so
`collectProfiles` was reaching them and each unit carried a Vortex Grenade it can never take.
Weapons are now flagged `shared` when they are reachable *only* through a shared group link — the
same distinction the abilities already made — and a shared profile is listed only when a model
actually carries it. That keeps enhancement weapons (which arrive the same way) working when
taken. **`PARSER_VERSION` is 5**; installed catalogues re-parse themselves at start.

The collapsed section is now "Options not taken", and on the owner's mob it holds exactly the
weapons Boyz can take and did not (big shoota, both rokkit modes, burna, power klaw, big choppa).

### Loadout by model type (`loadoutByModel`)

A mob is several model types at once. The counted table never says *which* models carry the
special weapons, which is what you need when removing casualties or choosing who shoots. The
sheet now opens with a Loadout block, one card per surviving model group — "7× Boy · R Slugga ·
R Shoota · M Choppa", "2× Nob · …" — ranged before melee, R/M markers rather than colour, dead
groups dropped, and `alive/total` shown once a group has taken casualties. Every firing mode of a
multi-mode weapon is listed, so the rokkit launcha's Busta/Blasta choice is in front of the
player. Shown only when a unit has more than one model group; a single-model sheet is unchanged.

### Also fixed here

- `rulesAboutMark` considered **every** detachment in the codex, so a unit's state showed effects
  from detachments the army never took (and, once grants existed, weapon abilities it does not
  have). It now takes the army's detachment names.
  **Half a fix, as the owner found the same evening:** a parsed catalogue's `rules` array is
  *every* rule the catalogue holds — the detachments' own among them — so filtering the detachment
  list let them straight back in through there. Riling up a unit showed Shoota Boyz' "Dakka!
  Dakka! Dakka!" to a War Horde army. Now a rule that belongs to a detachment counts only when
  that detachment was taken; rules belonging to no detachment are the army's and stay. If anything
  else ever reads `catalogue.rules` as "the army's rules", it needs the same treatment.

### Walked on the real catalogue

Headless Chrome at 390×844, on the owner's own Orks roster: a 20-model mob in War Horde shows
three model groups, `+[SUSTAINED HITS 1]` from the detachment on both melee weapons, `+[LETHAL
HITS]*` from Tide of Muscle with its condition, `+[ASSAULT]*` from Waaagh! that goes live when
"riled up" is toggled, and no Vortex Grenade anywhere. Full suite green over both fixture
factions.

### Noticed, not fixed

In the unit editor a Reinforced mob's "Boy" stepper is disabled with "This choice is compulsory —
pick another instead", so the special-weapon models (which replace Boyz) cannot be added at full
size without first shrinking the mob some other way. Worth a look next session.

---

## Done 2026-09-14 (night) - the numbers a unit actually has

Follow-up to the loadout round, from the owner: "unit stats are still not changing — an
enhancement that gives Boyz a 4+ save does not show; colour them differently for temporary and
for not-default; the same when building the roster; and the Boyz loadout is still wrong."

### Characteristics the rules change (`src/play/mods.ts`)

The sibling of `grants.ts`, reading the other half of the same grammar:

- the 11e shorthand — "This unit has 4+ **Sv**", "This model has +2\" **M**", "this model's melee
  attacks have +1 **D**", "While this unit is riled up, +3\" **R**";
- the spelled-out form the older text uses — "Add 2 to the Attacks characteristic of melee weapons
  equipped by the bearer", "improve the Armour Penetration characteristic of that attack by 1".
  Necrons are written this way, and produced *zero* modifiers until it was supported.

Three signals keep it honest, and each earned its keep on the real catalogues:

- the characteristic must be **bold** in the source (so "11+ models" is not a Wounds change);
- a *unit* characteristic is taken only when the clause's subject is this unit, so "a **TRANSPORT**
  unit this unit is embarked within has +2\" M" does not speed up the passenger;
- armour is not a weapon: "attacks that target this unit have -1 **AP**" and "each time an attack
  is **allocated** to this model, subtract 1 from the Damage characteristic" are skipped, as are
  auras ("while a friendly unit is within 6\" of this model, that unit has +1 OC" is for the
  others) and modifiers that count something ("+2 **A** for each model embarked").

`applyMod` prints the result: a save is set rather than added to and the best one wins, "+1 AP" is
one *better* (the rules' convention, not arithmetic), and a value that is not a number keeps its
text with the change after it ("D6+1") rather than being invented.

### Shown the same way everywhere

`play/effects.ts` turns one list of rules into `{ grants, mods }`, and every screen that shows a
unit uses it: the in-game sheet (and an attached Leader's), the unit editor while building, and
the roster card. A changed number is shown changed — printing the datasheet's number would print a
stat line the unit does not have — and marked twice over, never by colour alone:

- **lasting** change: accent colour, bold, dotted underline;
- **temporary** (a condition, a state): warning colour, dashed underline, a `*`, and a line under
  the strip or table saying what it hangs on and which rule it came from. A state the unit is in
  right now adds "— now".

An invulnerable save that only a rule grants is a cell the datasheet does not have: it appears on
the full sheet, where the legend explains it, and not on a card in a list.

### The loadout bug behind "melee weapons are counted wrong"

A combined weapon ("Kustom Choppa and Kombi-skorcha") holds one child per part, and the child is
either the part or the choice taken in its place. `weaponsOf` used to subtract the children's
*names* from the container's name, so a Nob who swapped his choppa for a Power Klaw kept both —
and the leftover string "Kustom Choppa Kombi-skorcha" then matched three profiles by word, giving
the mob phantom Kombi-skorchas and an extra Choppa each. Now each child accounts for one part,
named after it or not, and only the parts nothing accounts for are carried, each as its own
weapon. On the owner's mob: melee went from "17 Choppa, 2 Kustom Choppa, 2 Power Klaw" to the
truth, "15 Choppa, 2 Power Klaw".

**A game in progress keeps its snapshot** (that is the point of a snapshot), so the fix shows in
games started after it.

### Noticed, not fixed

- A rule that puts a state on an *enemy* unit ("that unit has -1 Ld while zapped") reads as the
  unit's own modifier if the player marks their own unit with that state. It is conditional and
  names its rule, so it is legible rather than wrong-looking; tighten if it ever bites.
- Enhancements still show up under "Other wargear" in the weapons list, because some of them are
  weapons. Harmless, slightly noisy.

---

## Done 2026-09-14 (late night) - unarmed models, and getting around the game screen

Owner's next round: "on default Boyz had 0 weapons — Big Shoota, Choppa, Slugga start at 0, and
those are not options, they are must-pick. Warn when units have no weapons. In play I want a fast
navigation on the side. And closing a unit should come back to where I was."

### Models with nothing to fight with

The cause was not reproducible from the app as it stands: a fresh Boyz, a Reinforced one, a
special-weapon model added at full size (which takes a Boy from a sibling group), a split and a
merge all come out with their compulsory wargear. Rather than guess, the shape of the problem is
now caught and repaired wherever it came from:

- **A warning names it**, per unit and per model type: "Boyz: 16× Boy, 2× Nob, 1× Boy w/ Big
  shoota have no weapons or wargear chosen." A model whose datasheet gives it nothing to choose is
  never warned about — only models whose entry offers something and holds nothing
  (`unarmedModels` in `coreChecks.ts`).
- **One tap repairs it**: `fillCompulsoryLoadouts` (roster/defaults.ts) gives every empty model
  what its own data calls compulsory, keeping the selection's id and count — the same models, now
  holding what they were meant to hold. The unit editor offers it in a banner when there is
  anything to fix, and the banner disappears when there is not.
- **An empty loadout is no longer folded away.** A model's "Loadout" `<details>` was `open` only
  when it already held something, so the one case that needed looking at was the one hidden.

Verified end to end by stripping a mob's models in IndexedDB and reloading: the warning appears on
the roster, the editor offers the repair, and one tap restores 18 sluggas, 16 shootas and the
special weapons.

### The jump bar (play)

A game screen is tracker, score, tools, Battle-shock, reminders, mission, stratagems, then twenty
units; a phone scrolls that a screen at a time. A sticky toolbar at the top edge jumps to
**Turn / Cues / Miss / Strat / Army**; entries appear only when their section does. Labels, not
coloured dots.

First built as a fixed rail down the right edge, which the owner rejected the same evening: it
cost a column of every screen it was on (`.game` had to take a 3 rem right padding so card
buttons did not sit under it), which is exactly the width a stat line and a unit's buttons want.
Horizontal costs height only, shares the line with the way back, and scrolls sideways rather than
wrapping on a 320 px phone. The jump targets carry `scroll-margin-top` so a heading lands below
the bar instead of behind it.

### Coming back where you left

Opening a unit swaps the whole screen and the sheet scrolls itself to the top (it must — the stat
line is why you opened it), so the army list came back at the top. The list's scroll offset is now
remembered when a unit is opened and restored in a layout effect when it closes. `scrollToTop.ts`
grew `scrollParent`, since the app scrolls the shell's `<main>` rather than the document.

---

## Done 2026-09-14 (night, later) - phone ergonomics, and a save they do not have

Owner, on the phone: the roster's summary widget is half the screen and frozen there; the back
button is only reachable by scrolling up; stat lines break onto two rows; and Boyz look like they
have a 5+ invulnerable save when they only have one while riled up.

### A conditional characteristic is not a characteristic

`applyMod` now changes a number only for modifiers **in force**: unconditional, or whose condition
is a state the unit is in right now. A modifier still waiting comes back as `pending`, and the
screen leaves the printed number alone, marks it with a `*` that carries the rule in its `title`,
and spells it out in the list under the strip. The invulnerable-save cell follows the same rule:
it appears when the datasheet prints one, or when a rule in force has granted one — never for a
save the unit would only have under a condition. That also un-hides a real invulnerable save,
which a conditional grant used to overwrite.

Toggling the state at the table is what makes it real: mark a mob riled up and the Inv cell
appears (amber, `*`, "— now" in the legend); unmark it and it is gone.

### One line, always

A stat line that wrapped read as two units. The row is now a column of *(who)* + one nowrap strip
of cells; the cells share the width they have (`flex: 1 1 0`) and the numbers use `clamp()` so
they shrink with the screen instead of breaking the line. Seven cells (with Inv) fit at 390 px.

### The summary is slim, full stop

First attempt (same day): keep the whole widget sticky and condense it once stuck, via an
IntersectionObserver sentinel. **That is a trap** — a sticky box keeps its space in the flow, so
shrinking it while stuck shortens the page under the thumb, which brings the sentinel back into
view, which un-shrinks it. A light scroll landed in that oscillation and was bounced back to the
top; only a hard flick escaped. Reported by the owner within the hour.

What is there now has no moving parts: the sticky widget holds legality, points, the facts line
and the meter and is the same 96 px always; the detachment line and the role-group jumps moved out
of it and scroll with the page. **Rule of thumb: never change the height of a sticky element as a
function of scrolling past it.**

### The bottom bar is one row

Icon above label made the tab bar two rows tall for one row of information (57 px of a phone
screen). Icon beside label now: 45 px on a phone, still clearing the 44 px touch target, and the
labels fit unclipped down to 320 px. A pointer gets 48 px from 900 px up.

### The way back is always there

`.sheet__back` is a sticky pill at the top of the scrolling area on every screen that has one. The
one screen where two sticky things would fight — the roster editor, with its summary — keeps its
back link in the flow (`section:has(> .summary) > .sheet__back`), because there the points are the
thing worth pinning.

---

## Done 2026-09-14 (night, last) - the detachment budget, battle sizes, custom points

Owner: "at 1000 points you can take one 2 DP, or one 3 DP detachment, or two 1 DP ones. Only
1000/2000/3000 as battle sizes. And let me type a custom limit instead of stepping it."

### One detachment is always yours

The data's Detachment Points cap is a cap on **combinations**: a single detachment is legal
whatever it costs, and the budget only binds from the second one on. That is exactly the owner's
three cases at a 2 DP battle size — {2}, {3}, {1,1} legal, {1,2} not — and it stays data-driven:
the budget itself is still read from the game system (Incursion 2, Strike Force 3, Onslaught 4 on
the owner's data; Ork detachments cost 1 DP except War Horde at 3).

- `evaluate.ts` skips a `max` on the Detachment Points cost type while the army holds one
  detachment or none.
- The picker no longer greys out an unaffordable detachment when nothing is chosen yet — which is
  what actually blocked the owner from taking War Horde at 1000 — and the budget figure only reads
  as over when more than one detachment is taken.

Walked on the real catalogue at 1000 pts: War Horde alone → 3/3 DP, no errors, everything else
then blocked; Blitz Brigade + Bully Boyz → 2/2 DP, no errors; War Horde on top of a 1 DP
detachment → "over budget", blocked.

### Battle sizes and a typed limit

`POINTS_PRESETS` is now 1000 / 2000 / 3000 — the sizes the game defines. Anything else is
"Custom…", which reveals a number field (`PointsLimitField`, shared by the new-roster form and the
editor). A custom size used to mean pressing the data's own numeric stepper a hundred points at a
time. The battle-size entry the data gates the DP budget on still follows the number, and a custom
limit survives a reload as Custom.

---

## Done 2026-09-14 (night, last +1) - the card is the unit too

Owner: "in play the quick stats should update as well, not only the opened unit — Waaagh, and
whatever else changes a stat for a while. And an attached Support character should say Support,
not Leader."

- `play/unitEffects.ts` now holds the one function that turns a unit into `{ grants, mods }` from
  the detachments the army took, its own abilities, its enhancements and the states it is in. The
  in-game sheet, the leader's sheet and **every card in the army list** read it, so the quick stats
  and the opened datasheet can no longer disagree. The states are discovered once per catalogue and
  passed down; a card only reads the rules of a state its unit is actually in, which keeps a
  twenty-unit list cheap.
- The snapshot remembers **how** a character is attached (`attachedAs`), from the association the
  roster used, or the datasheet's own first joining association for an older roster. The chip on
  the card and in the sheet says what the data says — Leader, Support, or whatever a codex invents
  — instead of calling everything a Leader. A game already in progress keeps its snapshot, so the
  label appears in games started after this.

---

## Done 2026-09-14 (night, last +2) - the same bar while building a list

Owner: "the jump bar in the roster editor too, and remember the scroll there when opening and
closing a unit."

- `screens/JumpBar.tsx` is now shared by the game screen and the roster editor, its styles with it
  (in `Units.css`; only the per-screen `scroll-margin-top` stays local). The roster's chips are
  **Top / Det / Setup** and then one per role group, so a 2000-point list is one tap deep.
- Inside the bar the back pill is `position: sticky; left: 0`: once the chips outgrow a phone the
  bar scrolls sideways, and the way back must not scroll away with them.
- The roster summary is **no longer sticky**. One sticky thing per screen — with two, content
  slides through the band between them — and the bar's "Top" chip brings the points back in a tap.
- Opening a unit (or the picker) still lands at the top; closing one restores the list's scroll,
  the same way Play Mode does. Measured: 2164 before, 2164 after.

---

## Done 2026-09-14 (night, last +3) - an attached unit is one unit

Owner: "when a unit gets an enhancement (or another buff), its Support and Leader characters
should get it too, if applicable — in the builder, in play, and on the quick look."

The rules already say so: a unit and the characters attached to it are one unit, so what a rule
gives **"this unit"** reaches all of them, while what it gives **"this model"** or **"the bearer"**
stays with the model carrying it. That distinction is now read and carried:

- `grants.ts` and `mods.ts` record a `subject` (`unit` | `model`) for every ability and every
  characteristic change. The subject is the one *nearest the effect*, not anywhere in the clause —
  "If this unit made a charge move this turn, **this model's** melee attacks have +3 A" is the
  model's, and a bulleted rule that names its owner once in the heading above ("this model's melee
  attacks have: - +3 A. - +2 S.") carries that heading down to the bullets. Some forms name the
  owner *after* the effect ("Ranged weapons equipped by the bearer have…"), so the rest of the
  clause is the fallback.
- `attachedFamily()` (play) and `familyOf()` (builder) give the rest of the unit: for a bodyguard
  its characters, for a character the unit it joined **and the other characters on it** — a
  Leader's enhancement reaches the Support character beside it.
- `effectsForUnit` pools those members' unit-subject effects into the unit's own, deduplicated,
  with the source saying whose it is: "M +2\" Follow Me Ladz · Enhancement · Warboss". Colours are
  the usual ones: lasting in the accent, conditional in the warning colour with its `*`.

Wired through the army list cards, the in-game sheet (and each attached character's section), the
roster cards and the unit editor. On the owner's roster: giving the Warboss "Follow Me Ladz" puts
M 8" on the mob, the Warboss and the Painboy, everywhere, while the Warboss's own "Might is Right"
(+3 A to *this model's* melee attacks) stays on the Warboss.

---

## Done 2026-09-15 - states that end, abilities that were never there, loadouts that are not choices

Owner, after a game: "the Waaagh! lasted indefinitely, it should last one round, and I want to take
it off by hand anyway. Units miss abilities — the Weirdboy had no psychic abilities, and a missing
ability I cannot look up at all. And the loadout is buggy: compulsory wargear looks optional, and a
rokkit launcha's two modes are counterproductive to read."

### A state now ends when the rules say it ends (`src/play/duration.ts`)

The previous round decided that reading a duration out of prose would be guesswork, and left every
state to be cleared by hand. It is not guesswork: durations are written in a small closed
vocabulary, and a census of both fixture factions turns up exactly seven shapes — end of the
phase / of the turn / of the (your) next turn, start of your next turn, start of your next
<phase> phase, start of the next battle round, end of the battle. Every one of those names a
moment the tracker already has, so `expiryFor()` turns the phrase into the last moment the state
holds and `nextPhase` drops whatever has lapsed, one log line per unit. A phrase outside the
vocabulary ("until that move is finished") still keeps no expiry.

Two details worth keeping:

- "Until the start of your next Shooting phase", said **in** your Movement phase, ends this turn:
  "next" is of the *phase*, not of the turn. Said in the Shooting phase it means next turn's.
- Moments compare as one number — `((round-1)*2 + which half) * 5 + phase` — with the halves in
  the game's own order, so the side with the first turn is not assumed to be the owner.

**And the rule the owner actually used says no duration at all.** The faction rule reads "become
**riled up**, as stated in other rules", and the rule that states it (War Cry, "until the end of
the next turn") belongs to a datasheet this army does not have. Guessing there would be wrong as
often as right, so the grant control carries a **lasts** picker — five wordings, the rules' own,
defaulting to "until I take it off" — and the chosen phrase goes through the same reading. The
owner picks once and the state comes off by itself. Where the rule *does* state a duration the
picker is not shown; the wording is.

Also: an army-wide state comes off the army in one tap (**No longer riled up (4)**, beside the
apply button), states appear as chips on the army-list cards in the accent colour rather than only
inside a unit sheet, and a sheet says when a timed state ends ("ends after round 1, the opponent's
fight phase").

Walked on the owner's own game: applied in R4 Movement with "until the start of my next turn", the
four units keep it through the opponent's whole turn and lose it at R5 Command, with four lines in
the log.

### Profiles are what their characteristics say they are (`src/data/bsdata/profiles.ts`)

The parser trusted `typeName`, which is "Abilities" on most of the data — and silently dropped
everything a codex files under a type of its own invention. On the two fixture factions that was
**six psychic abilities, three engine abilities, three aura abilities, eight D6-table rows and
three weapon profiles**: the Weirdboy's Da Jump and Warpath were simply not in the app, which is
the one failure the owner cannot work around at the table.

`classifyProfile()` reads the characteristics instead: Wounds and no Range is a stat line, Range
and Attacks is a weapon (melee if it rolls WS), Capacity is transport, anything else carrying text
is an ability. That also recovers weapons a codex files under its own heading — a star god's
attacks were being dropped the same way. The heading is kept as `Ability.group` and shown as a
chip, because a D6 row called "1-2" means nothing without it. **`PARSER_VERSION` is 6**; installed
catalogues re-parse themselves at start.

A live test now holds the line per faction: every profile *printed on* a datasheet that carries
rules text must come out as one of its abilities. (Profiles reached only through the shared option
trees every datasheet links are Crusade upgrades, not the unit's abilities — the test walks the
source without following links, the same distinction the parser makes.)

### A loadout the data settles is not offered as a choice

- **Compulsory wargear was removable.** A Boy's slugga, choppa and shoota are `min 1 max 1` entries
  and the editor rendered each as a 0/1 stepper: two taps and the model rolls nothing. That is also
  the unexplained "models with no weapons" from two sessions ago. `roster/compulsory.ts` reads the
  entry's own floor; a fixed one is **stated** ("included") instead of stepped, and anything with a
  floor cannot be stepped below it. Model *counts* are deliberately left alone — unit size has its
  own rules, controls and evaluator.
- **A weapon with two firing modes read as two weapons.** Both rows carried the full count, so a
  mob with two rokkit launchas showed 2× Busta *and* 2× Blasta — four weapons' worth of numbers,
  looking like an option nobody had chosen. `groupModes()` folds the modes into the weapon: one
  name, one count, the modes indented under it with "pick one profile each time it attacks". Same
  in the by-model loadout list ("Kombi-skorcha — Skorcha / Shoota (pick one)"). Two weapons whose
  names merely begin alike stay two weapons: only a profile that actually names a mode joins one.

### The same fix everywhere it belongs (2026-09-15, later)

Owner: "fixed for Boyz, but only them — fix them for all; I won't say which is wrong, because if
you fix one again I can't test it." Fair, and the right correction: the morning's round fixed each
symptom where it was *seen* rather than everywhere the data writes it. So this round started with a
census of both fixture catalogues instead of a screen.

**The data writes a settled loadout two ways, and only one was handled.** Rank-and-file wargear is
an entry that is `min 1 max 1` inside a model — a Boy's slugga and choppa — which is what got
fixed. A character's loadout is written the other way round: a **group** that must hold exactly
one, with the alternatives inside it ("Weapon: Lord's blade / Staff of light"). Counted on the
fixtures: 374 entries of the first shape and 45 groups of the second, so skipping either leaves
half the army wrong. `groupShape()` (roster/compulsory.ts) reads the group:

- everything it offers is compulsory → the rows are **stated** ("included"), no steppers;
- exactly one of several → the rows *are* the choice: a `take` / `✓ taken` control, the header
  reads "choose one of 3", and picking another swaps (the swap already worked — it was hiding
  behind a stepper that read as an optional counter);
- anything else → counts, as before.

It reads the cap **the evaluator gives**, not the raw constraint: "one rokkit per ten models" is
`min 1 max 1` in the file and 2 once the mob is twenty strong, and freezing that would be the same
bug from the other side. On the owner's Warboss the Wargear section is now two choices of 2 and 3;
the Painboy's fixed gear is two "included" rows; a swap to Power Klaw and back leaves the datasheet
and the points right.

**Two more places the morning's fixes had not reached**, found by asking "where else does this
render?" rather than by waiting to be told:

- `DatasheetDetail` had its **own copy** of the weapons table, so in the datasheet browser a
  rokkit launcha was still two weapons. It now uses the shared `WeaponTable` (with the count
  column off), which also gives it the granted-ability chips and the proper keyword separators.
- A state switched on from the **unit sheet's own chips** took no duration, so the one place you
  would rile up a single unit was the one place the state never came off. The sheet carries the
  same "lasts" picker as the reminder panel; `DURATIONS` moved to `play/duration.ts` so there is
  one list.

Rule of thumb for the next session: when a fix is about how the *data* is written, count the shapes
across every fixture faction before writing the fix, and grep for every screen that renders the
thing. The owner should not have to be the one who finds the second half.

### A weapon the source spells slightly differently, and a state that stops at the bodyguard (2026-09-15, later still)

Owner: "still not fixed for units like Deffkopta — his weapons are in optional loadout, but they
shouldn't be. And when a unit gets Waaagh! its Inv is updated, but the attached characters only
update when they already had an Inv; with none they showed nothing."

Both were the same shape of mistake as before — a fix that held for the case in front of me — so
both are now guarded by a live test over every datasheet of every fixture faction, not by an
example.

**The Deffkopta's rokkit launcha was written `➤ Rokkit Launcha- Busta`.** One profile, one
datasheet, one missing space. The mode split required the exact `" - "`, so that profile did not
belong to the weapon the model was holding: the Blasta mode was counted, the Busta mode sat under
"options not taken", and the unit's own gun read as an option it had failed to take. The separator
is now a hyphen with whitespace on **either** side — the hyphen inside a name ("Kombi-rokkit",
"Kustom Mega-blasta") has no space beside it, which is exactly what keeps it out.

The live test written for it immediately found a **second** case the owner had not reached yet:
Squighog Boyz carry a "Stikka", and its two profiles are `Stikka (ranged)` and `Stikka (melee)` —
the same idea written with a bracketed qualifier instead of a dash. Neither matched the weapon, so
the loadout showed "Also carried: 1× Stikka" and both profiles sat in "options not taken". A
trailing qualifier now reads as a mode when there is no dash.

The test states the invariant rather than the examples: **a profile whose name opens with the name
of a weapon a model is holding must never be listed among the options not taken.** It runs over
every datasheet of every fixture faction, with each unit instantiated at its compulsory loadout.

**A state stopped at the bodyguard.** A mob that is riled up gets the faction rule's 5+
invulnerable; its Leader did not. Two causes, both fixed:

- A state belongs to the **unit**, and a unit is the bodyguard *and* every character attached to
  it. Applying, toggling or taking one off now lands on the whole family (`wholeUnit` in
  actions.ts), with one expiry for all of them, and `effectsForUnit` reads the states of the family
  as well as of the unit — so a game already in progress, where the state sits on one member only,
  reads right too.
- **The character's own copy of the rule shadowed the live one.** A faction rule is printed on
  every datasheet, so the Leader carried "while riled up, 5+ InSv" itself — waiting on a state it
  was not in. The family's live copy was then dropped as a duplicate, by a key that does not
  include whether the condition is met. With the state read from the whole unit, both copies are
  live and the question disappears.

On the owner's roster: riling up the mob now shows `INV 5+` on the Warboss (its own save, so
unchanged), and `INV 5+*` in the temporary colour on the Big Mek and the Painboy, which print none
— plus the "riled up" chip on every member of the unit.

### Next

- The reminder defaults still want a real game (unchanged from the last session).
- `DatasheetDetail` prints raw `**bold**` markers in ability text — it is the one screen that does
  not use `<Marked>`. Cosmetic, noticed here, not fixed.

---

## Done 2026-09-15 (later) - four from the table

Owner, after building and playing: warn when a unit is not a whole unit (five Deffkoptas instead of
six, and nothing said); the Adrenaline Junkies reminder leaves out the important half; give me a
next/previous **turn** button; and give me toggles — charged, advanced, fell back, embarked,
arrived — that actually change the unit's numbers, hiding the ones no rule on that unit reacts to.

### A unit that is not one of the sizes it comes in

BSData writes a squad of three-or-six as a 3-to-6 group, so four and five pass every constraint —
and cost the six-model price while fielding one model short. The statement of what sizes exist is
the **price list**: "3 models … 80 pts, 6 models … 160 pts" *is* the composition. `coreChecks` now
warns when a unit's model count is not one of them ("Deffkoptas has 5 models; the datasheet comes
in 3 or 6"), and says nothing on a device that has not downloaded the points mirror. `validate()`
takes the datasheets for it; every screen that validates passes them.

A single-model datasheet has no model selections at all, which is why the check skips a count of
zero rather than warning about every character in the army.

### A reminder has to say what to do, not only when

"Adrenaline Junkies" is a moment as a **heading** with its content in the bullets under it, and the
summary quoted the heading: *when* something happens and not *what*. The summary now carries the
clauses its moment governs, stopping only at a clause that states a phase of its own — a
consequence names phases freely ("…have [ASSAULT] until the end of the turn"), and breaking on that
put it right back at the heading. The cap for a summary is 240 characters where a one-liner is 140;
two short lines on a phone.

And every reminder whose rule says more than its summary now has **▸ the whole rule** under it. At
the table that is sometimes the only thing that settles an argument, and it was three taps away in
Settings.

### A whole turn at a time

`nextTurn` / `prevTurn` step every phase internally — the Command phase CP, the turn-scoped
statuses and the states that lapse all happen exactly as they would one tap at a time — but as one
undo step. "Back" goes to the start of the current turn first and to the previous turn from there,
the way a track skips back. Two smaller buttons under the phase pair, which stays where the thumb
is.

### Situations: the toggles that change the numbers (`src/play/situations.ts`)

The app tracked *Advanced* and *Fell back* and did nothing with them: a rule reading "if this unit
made a charge move this turn, [LETHAL HITS]" kept its `*` and its grey chip whatever the player
ticked. Now:

- Two statuses were missing and are core-rules situations: **Charged** and **Arrived** (the
  `arrive` action sets the latter). Both clear at the end of the turn with the others.
- Each situation carries the **phrases the rules are written in** ("made a charge move",
  "advance/fall-back", "arrives from"). Switching one on adds those phrases to the states the
  effects resolve against, so the conditional grant goes live, the `*` disappears and the legend
  says "— now". Verified at the table view: toggling Charged turns the mob's `[LETHAL HITS]*` into
  `[LETHAL HITS]`.
- `situationsForUnit` offers **only the situations that unit's own rules react to**, read from
  every rule that reaches it — its datasheet, the detachments the army took, its enhancements, its
  states, and its attached family's. On the fixtures: Necrons 31 of 68 datasheets offer one (most
  of them none), Orks 73 of 74 — because the Ork army rule itself is about advancing, which is a
  property of the codex and not a bug. What the live test holds is that the row *discriminates*: a
  unit whose rules mention none is offered none, and no unit is ever offered the whole list.
- A situation belongs to the whole attached unit, like a state: the mob charged, so the Leader in
  it charged.

**And conditions are now read with a negation guard** (`play/conditions.ts`). Half a codex is
written "if this unit is **not** battle-shocked"; a plain substring test turned every one of those
live at exactly the wrong moment. A negation counts only when it sits right in front of the mention
— widen the window and an unrelated "not" earlier in the clause swallows the mention after it.

---

### Casualties where the weapons are, and a tick per weapon (2026-09-15, last)

Owner: "more toggles: battle-shocked. And let me mark units died/returned — for Boyz I can mark
that one burna died and the weapon profile updates, so it is easier to count what I can shoot with.
And a simple done/not-done toggle per weapon, reset every round, so I know which I have shot with."

**Battle-shock is always offered.** A situation is normally offered only where the unit's own rules
react to it, but the core rules' own states earn an exception: Battle-shock changes a unit's OC,
its Leadership and what it may spend CP on wherever it happens, so waiting for a codex to say the
word is the wrong test. `Situation.always` marks it; the live test now measures the *derived* half
(Necrons 29 of 68 datasheets, Orks 73 of 74) and separately asserts the core state is on every
unit. Its phrases are the bare word, because half the rules that care are written "if this unit is
**not** battle-shocked" and the negation guard already handles those.

**Casualties are taken where the weapons are.** Removing models has been possible since Phase 3 —
in the card's "Remove models…" panel, two taps away from the weapons table it changes. The Loadout
block on the unit sheet already lists one card per model type with the weapons that model carries,
so the − and + belong there: tap − on "Boy w/ Rokkit launcha" and the table above goes from 2× to
1× under the same thumb. Walked on the owner's mob: 18 sluggas → 17, rokkits 2 → 1, and back. The
block now shows for any multi-model unit, not only one with several model types.

**A tick per weapon, cleared with the turn.** `usedWeapons` on the unit, keyed by the profile the
weapon is listed under, with a `used?` / `✓ used` toggle on each weapon row and the row dimmed once
it is ticked (dimmed *and* marked, never colour alone). It clears when the turn does, beside the
turn-scoped statuses — both answer "what has already happened this turn", and a stale answer is
worse than none. The owner said "every round"; a turn is what the question actually means, and the
tick would otherwise survive into the phase where it is asked again.

The toggle appears only where a handler is passed, so the builder's identical table is unchanged,
and an attached character's weapons tick off against its own unit.

---

## Done 2026-09-15 (last) - a rule in effect on a unit

Owner: "let me revive models when none are left, I can heal units back up. And let me use a
stratagem on a unit — +1 A to the Boyz — so its stats update. True for some other stratagems, and
for some reminders, like the Deffkoptas' +1 to hit."

### A model type nothing survives in is still on the list

`loadoutByModel` dropped a group once its last model died — right for the weapons table, wrong for
the screen that *takes* the casualties, because a group that has vanished cannot be healed. It now
takes a flag, and the unit sheet passes it: the group stays, dimmed, with its + still there. Adding
a model to a destroyed unit already un-destroys it (the reducer recomputes that from the models),
so this is the whole of the fix.

### A rule the player puts into effect (`ActiveRule`)

The mechanism the owner asked for twice over — a Stratagem used on a unit, an ability activated —
is one thing: **a rule in effect on a unit for a while**. `GameUnit.inEffect` holds the rule with
its text (a Stratagem's text lives in another store, and a game must keep working when that store
is gone), `applyRule` / `clearRule` put it on and take it off, it lands on the whole attached unit
like a state does, and it lapses by itself at the moment its own words name (`until the end of the
phase` → `duration.ts`). `effectsForUnit` reads it like any other rule, so the stat strip, the
weapons table and the army-list card all follow at once.

- **Stratagems**: each row gains an "on …" unit picker; using it with a unit chosen spends the CP
  *and* puts the effect on that unit, with its own duration.
- **Reminders**: a reminder whose rule actually changes a number or a weapon ability gets "Put it
  in effect" (and "Take it off the numbers" after). Which reminders those are is asked of the
  rule, not listed anywhere.
- The unit sheet shows an **In effect** row of chips; tapping one ends it, and the expiry is
  spelled out underneath.

### Four things the readers could not read, all found by trying it

The export a Stratagem comes from writes in a different dialect from the datasheets, and none of it
was being read — using a Stratagem changed nothing at all:

1. **`__M__` is bold too.** The datasheets bold with `**`, Wahapedia's stratagem export with `__`
   (132 of its 1570 effects). Both markers now count.
2. **"Your unit" is a subject.** A Stratagem addresses the player — "Your unit has +2\" M" — where
   a datasheet says "this unit". Both the subject test and the self-mention test now accept it,
   and, just as importantly, so does the *incoming*-attacks test: "attacks that target your unit
   have -1 to wound rolls" must not give our attacks -1.
3. **Roll modifiers are not characteristics.** "+1 to hit rolls" is the commonest thing a rule
   gives and was read by nothing. It is now its own kind of modifier (`HIT`, `WOUND`), shown beside
   the weapons it applies to and named as what it is — *not* folded into BS/WS, because a +1 to hit
   and a better Ballistic Skill are not the same thing and the app must not claim they are. The
   bold marks are optional here, unlike a characteristic's: "+1 to hit rolls" cannot be mistaken
   for anything else, and the sources write it three different ways.
4. **"If you do" is not a condition.** It points back at the choice the rule just offered ("you can
   use this ability. If you do, …"). Read as a condition it marked the effect as waiting on
   something — when the thing it waits on is the player having used it, which is exactly what
   putting the rule into effect means.

Walked on the owner's game: FUNGUS-FUEL INJECTION used on the mob puts **M 8"** on the card and the
sheet with "M +2\" FUNGUS-FUEL INJECTION · Stratagem" under the strip, and Ammo Runts put into
effect shows "+1 to hit" on the ranged table with no asterisk. Both come off with one tap.

---

### The hit modifier belongs on the skill cell (2026-09-15, last +1)

Owner: "the +1 to hit is not visible on the weapon's BS stat (maybe true for melee too)."

It was a deliberate choice and the wrong one. A "+1 to hit" is not a better Ballistic Skill — the
two come apart when several modifiers meet — so the modifier was shown beside the weapon and named,
with the cell left at the printed number. But what a player reads off that table is *the number they
roll against*, and a 5+ with +1 to hit is rolled against 4+. Doing that arithmetic mid-phase is the
job this app exists for.

`skillMods` maps a HIT modifier onto the cell the half of the datasheet rolls — BS for ranged, WS
for melee — with the sign flipped, because better is lower. The modifier itself stays a HIT
modifier everywhere else, so the line under the table still reads "+1 to hit", which is what the
rule says. Two guards came with it: a one-die characteristic never prints better than 2+ or worse
than 6+ however many modifiers pile on, and a weapon that does not roll to hit ("N/A" on a Torrent
weapon) is left alone rather than given an invented number.

**And a correction to the round before.** That round made "if you do" a non-condition, on the
grounds that putting a rule into effect answers it. That is true of the *activated* copy and false
of the printed one — so every optional ability on every datasheet read as permanently on, and the
owner's Boyz hit on 4+ all game without anyone using anything. "If you do" is a condition again;
what settles it is `effectsOfActive`, which clears a back-reference *only* on a rule the player has
actually put into effect. The printed copy is then dropped as the same rule answered, so the table
shows one modifier rather than "+1 to hit*" beside "+1 to hit".

On the owner's mob: Ammo Runts printed but unused reads BS **5+\*** with "+1 to hit* If you do";
put into effect it reads **4+** with "+1 to hit"; taken off again it is back to 5+*.

---

### Ingress is what the rules call arriving (2026-09-15, last +2)

Owner: "Deff from Above is still not adding the +to hit."

The modifier was read correctly and could never come true. The rule is "In your Shooting phase, if
this unit made an **ingress move** this turn, this unit's ranged attacks have +1 to hit rolls" —
and the Arrived situation's vocabulary knew "arrives from strategic reserves" and not the word the
core rules actually use for it (20.04, an *ingress move*). So the Deffkoptas were offered no toggle
that could satisfy the condition. The situation now knows both, and is labelled **Arrived /
ingress** so the connection is visible rather than inferred.

**Then the census, instead of waiting to be told the next one.** Every condition on every mod and
grant of both fixture factions, filtered to those no toggle can satisfy: Necrons 9, Orks 17. Most
are correct — the marks answer "while this unit is riled up", `inEffect` answers "if you do", an
aura's "within 6\"" is a judgement only the player can make. Two were the app refusing to answer a
question it already knows the answer to, and those are now facts rather than toggles
(`conditions.ts`):

- **"while this unit contains 10 or more models"** — the app knows exactly how many are alive, and
  it changes as they die. A toggle here would ask the player to keep a switch in step with the
  model count, which is asking them to be the bug.
- **"while this model is leading a unit"** — it knows that too.

Both respect the negation guard, and both stay conditional when the fact is unknown rather than
guessing.

**Still unanswered, deliberately** (the next session's candidates): "while a model's remaining
wounds are equal to or less than X" (15 rules on Orks — the damaged profile, which the app tracks
separately), auras, and "in your Shooting phase" as a *partial* condition — the tracker knows the
phase, but half-satisfying a two-part condition would light up a rule whose other half does not
hold, which is worse than leaving it marked.

---

## Done 2026-09-15 (last +3) - one screenful at a time

Owner: "too cluttered, easy to get lost; in Play Mode the page is too long." Measured first, in
headless Chrome at 390 px on the owner's own six-unit roster: the game screen was **5,569 px**
tall — reminders 1,516, stratagems 1,408, the army 1,512, the score 323 — and the roster editor
2,864, the unit editor for a 20-Boy mob 6,568. Everything below is screenshots-before,
screenshots-after; the recipe is unchanged (persistent profile `profile-orks`, dev server on 5173).

### The game screen is tabs (`Game.tsx`, `.gametabs`)

The jump bar scrolled a very long page. Now there is no long page: **Turn / Cues / Mission /
Strats / Army** are tabs, one on screen at a time, each with a count (cues due this phase,
stratagems timed for it, units standing, Battle-shock tests waiting — amber). Above them a slim
strip that is always there: `‹ Play`, "Round 2/5 · your turn / Shooting phase", and **Next ›** —
so the turn moves on from whichever tab is open. The Turn tab keeps the full tracker (Prev, both
Turn jumps), the score, Battle-shock, Undo, the log. Heights after: Turn 805, Cues ~1,050, Strats
741, Army 1,562 (the army was already its own thing; the tabs simply stop it sharing the page).
Switching a tab scrolls to the top; the tab survives opening a unit sheet, because it is state on
the same component. The same layout at 1280 px, on purpose — one screen to learn.

`JumpBar` stays for the roster editor, whose sections are worth scrolling between.

### One rule, however many units carry it (`reminders/derive.ts` `groupByRule`)

Three Boyz mobs with Ammo Runts were three copies of the paragraph, each with its own "the whole
rule" and its own "Put it in effect" button. Grouped by owner kind and rule id (an army rule and a
unit rule that share an id stay apart), a rule is read once and ticked per unit: a row per member
with its box and its own **Put in effect** chip, so what is on Boyz #2 and not on Boyz #1 stays
legible. A single-owner rule keeps the box on its heading with the owner as a small tag; the
per-owner section headings are gone. Tested on invented reminders (`derive.test.ts`).

### Stratagem rows fold (`GameStratagems.tsx`)

Folded: CP · name · the target on one clipped line · **Use**. The timing line shows only when it
is not implied (the All view, or a row not timed for this phase). Expanded: the **Use on** unit
picker, When, Effect, Restrictions, legend. Use reads "Use on…" once a unit is picked and says
which in its title. Four stratagems are four rows now.

### Roster cards are units again (`RosterEditor.tsx`, `.units__dots`)

Edit / Warlord / Remove / arrows / the Attach select were a second card under every card. The
card is tap-to-edit, with one **⋯** in its top-right corner opening a panel: the attach control
(with Detach), Make Warlord, Remove. "Leads X" / "Joined by" stay on the card as a quiet line;
the order arrows appear only in the "My order" view, where they are the point. Export moved up
beside the Limit so the toolbar (Add unit + view switch) is one row. 2,864 → 2,081 px.

### Settled wargear is stated, not offered (`UnitEditor.tsx` `PlainGroup`)

A Boy's Choppa · Slugga · Shoota were three "included" rows under every model group of every mob.
A group whose every entry is taken, childless and without rules text of its own — the option
tree's direct group when every entry is a fixed loadout, or a group editor of shape `all` — is one
line: "Wargear — included: Choppa · Slugga · Shoota". Anything with something to read or step into
keeps its rows. The mob's editor: 6,568 → 6,349; the rest of that height is the two-column data
of a 20-model unit with six special-weapon rows, which is the unit.

### Also

- The unit card at the table had two buttons opening the same panel ("Remove models…" and
  "More…"); one remains. The transport's Embark select moved into that panel.
- Verified: `npm test` with both fixture factions (405 passing), typecheck, build, `check:data`.

---

## Done 2026-09-21 - the number the rule is about

Owner, from the couch: "when abilities are [ability] X, the X is not shown for the units. For
example a trukk doesnt show how many units it can transport and how many can shoot."

### A linked rule is named once and numbered per unit (`parse.ts` `linkedName`)

A shared rule lives once in the catalogue under a bare name. Every datasheet that links it appends
its own value through a `name` modifier **on the link**, not on the rule:

```json
{ "name": "…", "targetId": "…", "type": "rule",
  "modifiers": [{ "field": "name", "type": "append", "value": "D3" }] }
```

The parser read `rule.name` and threw the link's modifiers away, so the owner got the rule with the
answer cut off — the distance, the count, the roll, the one part of it that differs per unit. 110
such links across the two fixture factions. `linkedName(base, modifiers)` now applies the
**unconditional** `name` modifiers (`append`, `set`) of a rule link, both on a datasheet and on a
detachment's rules. Conditional renames are left alone: those depend on what a roster settles,
which is the evaluator's business, not a datasheet's.

Two traps the data sets:

- `value` is sometimes a JSON **number** (`12`), sometimes a string (`"D3"`, `"5+"`, `"6\""`).
- there is **no separator** in the data. 8 of the 110 links ask for `join: " "` (a
  non-breaking space); the other 102 give no join at all and plainly do not mean the name and its
  value run together into one unpronounceable word, so the default is an ordinary space.

### A transport's capacity is an ability

It was parsed (`Datasheet.transportCapacity`) but shown in only two places: a `· transport …`
fragment in the datasheet browser's subtitle, and inside the **Embark a unit** control at the
table — which is behind "More…" and only exists while the transport is alive. The unit sheet, the
one thing read at the table, listed every ability except that one. The capacity is printed on a
real datasheet like any other rule, so it is now pushed into `abilities` under the source's own
heading (`typeName`, "Transport" — not a name any code spells out), while `transportCapacity`
stays a field for the embark control. The subtitle fragment is gone: the capacity is a sentence,
not a subtitle.

### Verification

- `PARSER_VERSION` 6 → **7**; installed catalogues re-parse from stored raw text at start.
- New `src/data/bsdata/parse.test.ts`: synthetic catalogues, six cases — append a string, append a
  number, honour a `join`, ignore a modifier to another field, skip a conditional rename, and the
  transport ability (present, and absent when there is no capacity).
- Two new live tests in `src/data/live.test.ts`, run per fixture faction: **every** unconditional
  name-append on a datasheet's rule links must survive into an ability name (with a floor on how
  many were checked, so the guard cannot quietly pass on a catalogue that dropped the construct),
  and every datasheet with a capacity must list it as an ability.
- `npm test` with both fixture factions: 415 passing. Typecheck, build, `check:data` clean.

---


## Done 2026-10-20 - two reports from the owner on the new Ork data

**A Nob that could not change its loadout.** The Tankbustas' Boss Nob has a Wargear group of
exactly two from Rokkit Pistol (up to two) and Smash Hammer (one). `groupShape` counted options,
not what each may be taken: two options for two slots read as `'all'`, so the editor stated
"pistol · hammer included" and offered nothing. It now sums each option's own cap (capped by the
group's): `'all'` only when that sum is no more than the minimum. That alone left a deadlock —
at 2/2 with a floor of 2 nothing may be raised (full) or lowered (floor) — so an exact-count
group now **trades**: "+" on one option takes one from the option with the most to spare
(`tradeDonor`, never below what an option must keep). Walked through in headless Chrome:
2 pistols → + hammer → pistol + hammer → + pistol → 2 pistols, no issues raised.

**More Dakka not on the weapons.** The Big Mek's ability is written as a heading and bullets —
"This unit's ranged attacks have: - [IGNORES COVER]. - If this unit is riled up, [SUSTAINED
HITS 1]." — and `weaponGrants` only read keywords in the same clause as "attacks have". A clause
ending "attacks have:" now opens a list; each bullet's bracketed abilities are granted with the
bullet's own condition, else the heading's. `grants.live.test.ts` finds every ability written
that way in every fixture faction and requires one grant per bracketed keyword (it fails on the
old reader, on exactly this ability). Seen at the table: a Big Mek leading Tankbustas puts
[IGNORES COVER] on every ranged weapon and [SUSTAINED HITS 1]* "if this unit is riled up".

Noticed, not done: BSData also writes these as profile modifiers with an `affects` path
(`self.entries.group.recursive.profiles.Ranged Weapons`, ~70 on Orks, mostly detachment weapon
keywords and stat bumps). The app ignores `affects` entirely and reads the rule text instead,
which covers the leader abilities; evaluating `affects` would be the data-driven alternative.
In this Ork data a Big Mek can lead only Tankbustas.

## Done 2026-11-03 - a detachment's psychic powers on every army

**Owner report:** "Without taking the detachment which gives more psychic powers, the psychic
units still get those as traits." The data links the extra powers onto each psyker with a
`set hidden = true` modifier whose condition is "the force holds fewer than 1 of <detachment>"
(scope `force`, field `selections`, `lessThan 1`). `collectProfiles` followed the link and dropped
the modifier. The same shape gives a Necron datasheet its Deep Strike with one detachment only.

- `parse.ts` `onlyWith`: a hidden modifier whose *every* condition has that shape becomes
  `Ability.onlyWith: string[]` (detachment names, resolved from the entry id, falling back to the
  link's `childName`). This covers profile links (on any nested entry) and the datasheet's rule
  links. Any other hide condition is left alone, so the rule is still listed. The other shapes in
  the census: `instanceOf force Boarding Actions` (hidden *in* Boarding Actions, so a normal game
  is right to list it), `associations` counts (attached-unit rules) and condition groups on
  Leader. **`PARSER_VERSION` → 8.**
- `roster/armyAbilities.ts` `abilitiesInArmy(abilities, detachmentNames)` is the one filter, used
  by reminders (`derive.ts`), unit effects, `rulesAboutMark`, the game unit sheet, the unit editor
  (its own and an attached character's abilities) and the add-unit picker preview. The datasheet
  browser has no army, so it lists them all with an "Only with <detachment>" chip. The
  catalogue-wide readers (`remindersForCatalogue`, the mark vocabulary, the reminder text index)
  still see everything, which they should.
- On the fixtures: three Ork psykers × two powers with Wurrband, and one Necron Deep Strike.
  `armyAbilities.live.test.ts` requires every such ability to name a detachment the catalogue
  offers, and to be missing from an army without that detachment.

Not walked through in the browser. The filter is the same function at every site, and the tests
cover it.

Noticed, not caused here: `grants.live.test.ts` fails for **Necrons** on today's upstream data
(no ability written as "attacks have:" any more). It fails the same way on unchanged `main`.
The assertion that every faction has one is a per-faction assumption the fresher data broke.

## Done 2026-11-03 - the audit fixed (five agents, merged and checked together)

Every app finding below is fixed; the upstream ones stay upstream. Five agents worked on separate
branches by area and were merged into `main` without conflict. Full suite: 446 synthetic tests, 538
with both fixture factions, all green (the Necron `grants.live` failure is gone: the test no longer
assumes every faction writes an "attacks have:" list). **`PARSER_VERSION` → 9.** Not walked
through in the browser; the screens changed only in what they are handed.

- **Parser.** Abilities the data hides unless a character is attached (`associations` condition)
  carry `Ability.onlyWithAttached` (datasheet names; empty = any character).
  `abilitiesInArmy(abilities, detachments, attachedNames?)` drops them when the caller says who
  stands with the unit. Every army-aware site now passes it (unit effects per member, game unit
  sheet, reminders, unit editor, picker = nobody); the browser labels "Only with X attached".
  Entries with an Enhancement cost no longer lend their profiles to the unit. Rule links on nested
  *model* entries are collected (only models: weapon entries link their keyword rules). `damagedThreshold`
  reads "Damaged N" as well as "Damaged: 1-N". Identical weapon profiles are merged at parse time.
  Relic weapons sold as enhancements get their profile as text.
- **Scope** (`detachmentRules.ts`). `normalise` brings bold, plain caps and `^^**X^^**` to one
  `**PHRASE**` form, and merges the export's one-bold-span-per-word. Each clause is scoped on its own;
  a clause naming nobody follows the one before it. `ruleTextFor(text, keywords)` hands a unit only
  its clauses, and `detachmentRulesFor` uses it. "You can only select an X unit if…" no longer
  defines a stratagem's target. `detachmentRules.live.test.ts` fails on any rule that names units
  but reads as army-wide. Open: other factions' small-caps spellings in the stratagem export
  (`PROSEcUTORS`) stay unscoped.
- **Mods and grants** (`mods.ts`, `grants.ts`). The bullet marker is stripped before reading the
  condition. A heading's melee/ranged half, weapon filter and target carry to its bullets. Enemy-subject
  effects and auras for other units stay off the carrier. Target conditions ("attacks that target a
  MONSTER unit", "against ranged attacks") are conditions, flagged `against` so no tick makes them
  live. `StatMod.weapon` ({keyword, except, name}) confines a bonus to the weapons it names. `applyMod`:
  dice keep their count (`2D6`+1 = `2D6+1`), stat floors, "Melee" untouched, improve/worsen flip
  the sign on BS/WS/Sv, an `instead` mod replaces the other delta. Always-on mod rows on the fixtures
  went from 28 to 19, and none were added. Open: grants (not mods) have no weapon filter yet, and "if
  your unit has the VEHICLE keyword" has no fact to answer it.
- **Roster and attached units.** `checkHidden` skips a hidden entry under the roster's own
  configuration (3000-pt Onslaught). A unit is a Character when any model is (Silent King). `fillGroup`
  takes a nested group's first option when a required group holds only nested groups (Crucible).
  Associations accept `childId: model-or-unit`, and a scope-self `instanceOf` also sees the characters
  attached to the candidate ("a unit led by a CRYPTEK"). `src/play/attached.ts`: "effectively
  attached" while the host stands (`hostOf`, `wholeUnitOf`), so a destroyed bodyguard frees its
  character and revive restores it. Battle-shock and half-strength are per attached unit. Each member's
  rules are read with its own `leading` and the whole unit's model count. Points come from the manual's
  bands (`roster/pricing.ts`), so Lokhust Heavy Destroyers cost 50/100/165.
- **Reminders and markup.** `start_of_round` shows every round; `end_of_turn` /
  `end_of_opponent_turn` / `end_of_each_turn` are separate. A phase stated anywhere in the text beats
  implied ones (18 of 685 reminders moved, all checked). `normalizeMarks` (stratagems/marked.ts)
  is the one place markup spellings are folded, and `plainTextKeepingBold` (grants.ts, now also used by
  marks.ts) calls it, so a `^^X^^` keyword is bold to the effects readers. The datasheet browser
  renders through `Marked`.
- **Coordinator follow-up.** A rule put into effect drops its "Until …" condition
  (`effectsOfActive`): that is its duration, which `duration.ts` tracks, not something to meet.

## Audit 2026-11-03 - findings (four agents, Orks + Necrons, today's data)

All fixed except the upstream ones; see the section above. Agents ran the roster/play modules on the real fixtures and compared with
Wahapedia 11ed; the starred ones were re-checked by hand.

**Wrong rule on the wrong unit (table-facing, widespread)**
1. ★ Necron detachment rules are army-wide: their text names keywords in plain caps (no `**`),
   so `detachmentRules.ts` `ruleScope` finds none → all 12 detachments land on every unit.
2. Abilities that come only with an attached leader are always listed (Warriors/Immortals/Destroyers
   FNP 5+, Lychguard Fights First, Gretchin Stealth/Infiltrators): hidden-link condition on
   `field: associations`, not handled by `parse.ts` `onlyWith`.
3. Necron enhancements nested in a unit's Enhancements group are read as its own abilities
   (Immortals "Tools of Dominion", Warriors "Enlivened Sentinels", Obelisk, Tomb Blades).
4. ★ A bullet's condition is lost in `mods.ts` `statMods` (it keeps the leading "- ", `grants.ts`
   strips it): Shoota Boyz +3" R always on for 36 Ork infantry; Flyboyz +1 hit; Squigbuggies'
   enemy -1 hit applied to themselves. Melee Range then shows `Melee+3"` (`applyMod`).
5. A detachment rule's clauses are scoped as a union: Green Tide's Boyz-only [SUSTAINED HITS 1]
   reaches Big Mek and 36 other units (also Taktikal Brigade, Kult of Speed).
6. "Targets a MONSTER/VEHICLE unit" style conditions are not seen (`INCOMING` only knows
   "targets this/that/your"): Da Big Hunt +1 AP, Killa Kans, Kommandos, Wartrakks shown as always on.
7. Psychic-only "+1 S" lands on every weapon; "+1 A, WS and S" keeps only A; `2D6 +1` → `3D6`;
   prose "improve WS by 1" worsens it; M/OC not floored at 0; Territorial Obsession reads +1 OC on
   a Vehicle (should be 3); "Instead … if it Advances" read as unconditional.

**List building**
8. ★ Every 3000-pt list is invalid: the game system's Onslaught entry is `hidden: true`, and
   `withBattleSize` selects it, so `checkHidden` errors.
9. The Silent King can never be Warlord (no Character category on the unit; the model has it).
10. Crucible characters (Dynastic Conqueror, Hyperscientist, Triarchal Overseer) start with
    "Abilities: at least 1 selections" because `instantiate` skips that group.

**Attached units**
11. Necron Cryptothralls / Canoptek Tomb Crawlers can never attach: association
    `childId: model-or-unit` is not accepted (`evaluate.ts` ~515), and the instanceOf-Cryptek
    condition must see the attached Cryptek. The "not attached" warning can't be cleared.
12. A leader's "while leading" rules are not live on the bodyguard's card (`unitEffects.ts`
    reuses the host's `facts.leading`); Skorpekh Lord's melee [LETHAL HITS] never reaches the
    Destroyers; FNP etc. granted to "models in that unit" is text only.
13. Battle-shock and half-strength are per member, not per attached unit; a dead bodyguard leaves
    its character `leaderOf` set (still "leading", nested in a destroyed card).

**Reminders and stratagems**
14. "At the start of the battle round" is read as start of battle → round 1 only (Da Boss CP,
    Silent King). "End of your opponent's turn" shows only in your turn; Eldritch Nightmare and
    two Ork rules land in Command because `STATED_PHASE` stops at the first full stop.
15. Stratagem targets with multi-word keywords split into one bold span per word keep only the
    last word: Immortals excluded from Nanosaturation, Destroyer Cult from Insanity's Ire, Mounted
    from Fungus-Fuel Injection; Heroic Intervention excludes Infantry.

**Display**
16. ★ "Damaged 6" (16 Ork vehicles/monsters) never sets `damagedAt` — `snapshot.ts` `DAMAGED`
    wants "Damaged: 1-N".
17. Markup leaks: `^^**X**^^` (72 texts), `<ins>`, single-star italics, stray `*` after every
    Deadly Demise example; the datasheet browser renders ability text without `Marked` at all.
18. Two identical weapon profiles on one unit give two rows (Kommandos/Stormboyz Slugga, Tomb
    Crawlers). The Silent King lacks Deadly Demise (rule link on the model entry is not collected).
    Three Ork relic weapons are listed as enhancements with empty text.

**Upstream data (BSData/MFM), not app bugs**: Lokhust Heavy Destroyers priced 50 flat in BSData
(MFM 50/100/165 — the app trusts BSData costs, so totals are off); Pantheon of Woe has no
enhancements in BSData; Boyz special weapons capped at 2 per type regardless of size (rules: 1 per
10 models); Sentry Gun/Searchlight/Breaching Robot have no copy limit.

Checked clean: who-can-lead-whom (45 characters match MFM and Wahapedia), Leader/Support caps,
points and Requisition bands (except Lokhust Heavy), DP budget, Epic Hero/Rule of 3/Battleline
limits, every non-Crusade option addable, stats/weapons/keywords on 27 datasheets.

## 2026-11-24 - the BSData source is gone; everything archived

**`BSData/wh40k-11e` and `BSData/wh40k-11e-mfm` return 404**: the repos, their raw files and the
API alike, and the BSData account has no 40k repos left. So the Data screen can no longer install or
update a faction. Catalogues already installed keep working, because they re-parse from the raw text
stored on the device. The owner asked to save the data while it is still there. Everything is in
`/home/viktor/wh40k-data-archive/2026-11-24/`, **outside the repo** (README there):
- full git clones of the freshest surviving copy (`momper14/wh40k-11e`, upstream to 2026-11-11)
  and an older one;
- the MFM points mirror (`richardsolomou/wh40k-11e-mfm`, v1.6);
- Wahapedia's whole CSV export (20 files, which include datasheets with points), the mission deck,
  the core rules and the export format page.

Fixtures for the live suites are built from that archive now. Both factions pass as before.

Owner question answered: Da Gobshot Thunderbuss (a Brute Bosses enhancement) is hidden unless the unit
carries the **WARBOSS keyword**, which is a category, not one datasheet. The app offers it on Warboss,
Warboss in Mega Armour, Warboss on Warbike, Beastboss, Beastboss on Squigosaur and Deffkilla Wartrike,
and on no other character. That matches Wahapedia ("Warboss model only"; those units carry the keyword).

**Open, the owner's call:** where the app gets catalogues now. One option is a file import on the Data
screen, fed from the archive. Another is a configurable source URL; the obvious one is a stranger's fork,
which may vanish too. A third is to build catalogues from the Wahapedia export, which would be a new
parser.

The owner's answer: **"no need"**. Installed factions keep working, and the archive is the fallback.

## Done 2026-11-24 - move types explained, and a Collection tab

**"Pulse Jet is missing its description."** It wasn't the ability: its text was there all along.
What was missing was the term it names. 11th edition defines every move, shoot and fight type once
("pulse jet move", "surge move", "advance move", "snap shooting", …), and abilities just name them
in bold. BSData carries none of those definitions. Wahapedia's stratagem export lists them in the
same table, typed "Movement Ability" / "Shooting Ability": 22 on today's file, some printed twice,
once with a non-breaking hyphen.
- `stratagems/terms.ts` `parseRuleTerms` reads them (first copy wins; each section's `</div>` is a
  line break). `termFor` matches a rule's bold words whatever the case, hyphen or spacing.
- `StratagemSet.terms`, set on every import. `wantsBundledImport` re-imports the shipped export on
  start for a set saved before terms existed, so installed phones pick them up on the next start.
- `screens/Terms.tsx` `TermsProvider` (around the routed screens in `AppShell`) holds them. `Marked`
  turns a bold phrase that names one into a dotted-underlined button, which opens the definition in a
  bottom sheet (Escape, the backdrop or Close shut it). That is every screen that shows rules text.

**Collection tab** (`/collection`, a fifth nav tab, which fits at 390 px).
- Per faction, one record per datasheet: `bought` ≥ `assembled` ≥ `painted` models
  (`collection/types.ts`). `withCount` keeps them nested both ways. A row whose bought count drops to 0
  is deleted.
- Points per stage come from `pointsForModels`: whole units from the price list, biggest size first
  (30 models = 20 + 10), any leftover at the smallest unit's per-model rate, and `basePoints` per model
  without a list.
- The screen shows three stat tiles (points, models, % of bought points), an "Add a unit you own…"
  search that starts a row at the unit's smallest priced size, and role-grouped rows with − / typed
  number / + per stage. The faction choice is remembered (`collection.catalogue` setting).
- Dexie **v10** adds `collection: 'id, catalogueId'`. The backup carries it, and a restore takes only
  what is newer (`planRestore`); the Settings text says so.
- The add-unit picker loads the roster's faction collection. When there is any, it shows chips (All
  units / Bought / Assembled / Painted, `hasStage`) and an "own 30 · 10 painted" pill per row.

Walked through in headless Chrome at 390 px. The archived catalogue was served where the app looks for
BSData (Playwright `route`), so installing worked. The walk:
- install Orks;
- add Boyz 30/20/10 and a painted Warboss;
- tiles 355 / 270 (76%) / 185 (52%) pts;
- reload keeps both rows;
- the picker's Painted filter shows only the Warboss;
- Wazdakka's sheet has PULSE JET MOVE, INGRESS MOVE and ADVANCE MOVE as buttons, and the sheet opens
  and closes.

No console errors. Not yet seen on the phone.

**Later the same day, owner's ask: "add planned to buy too."** `planned` is a fourth count, models not
bought yet, so it stands *apart* from the bought ≥ assembled ≥ painted chain (`withCount` moves it alone).
- It is optional on the record, so rows saved before it read as 0 (`countOf`); no Dexie bump.
- A row is kept while anything is bought *or* planned.
- The add search offers "+ N own" and "+ N plan" per match.
- There is a fourth stat tile (points and models; the percentages stay shares of bought). The counters
  sit two by two on a phone and four across from 600 px.
- The picker gets a Planned chip and a "plan N" pill.
- Checked in headless Chrome: planning Wazdakka and 20 more Boyz gives 370 pts planned. The rows read
  "200 pts planned" and "255 pts · 85 painted · 170 pts planned", and the Planned filter shows exactly
  those two units. Viewed at 390 and at 1280 px.

**Then: "let me filter the collection too."** The Collection tab has chips: All / Planned / Bought /
Assembled / Painted, plus the hobby backlog **To assemble** (bought > assembled) and **To paint**
(assembled > painted) (`rowMatches`, `ROW_FILTERS`). Each chip carries how many rows it would show.
The stat tiles keep counting the whole faction. Checked in headless Chrome on Wazdakka (planned),
Warboss (all painted) and Boyz (30/20/10): each chip showed exactly the rows it should.

## Done 2026-11-27 - enhancement points under the price list, and sync through a gist

**Points bug** (found while reviewing the owner's 1000-pt list). `withMfmPoints` replaced a unit's
*whole* catalogue cost with the price-list price. An Upgrade enhancement on a squad (10 pts on the
Squigbuggies) was inside that cost and vanished, so the list read 990 instead of 1000. The evaluator now
reports `unitEnhancementPoints` per unit (nodes carrying an Enhancements cost), and the list price
gets them added on top. Two synthetic tests. Checked on the owner's list: the Squigbuggies show 95 and
the total is 1000. Characters were never hit: a single-model datasheet has no model children, so
`modelCount` is 0 and the price list is skipped for it.

**Sync: "can you make saving work across devices? only I use this."** The Cloudflare Worker was never
deployed (it needs an account and a CLI deploy), so sync now goes through a **private gist in the
owner's own GitHub account**: nothing to host, one token per device.
- `sync/merge.ts` `mergeForSync(here, there)` is pure. Each record keeps its newest copy by its own
  stamp (`updatedAt`, `decidedAt`, `editedAt ?? importedAt`). A tombstone newer than a record deletes it
  everywhere (rosters, games and, new, collection rows, recorded in `saveEntry`). Settings are kept as
  the device has them, and missing ones arrive. `syncableContents` never lets `sync.*` keys (the token!)
  or `backup.last` leave the device.
- `sync/gist.ts` `syncWithGist`:
  - The gist is the remembered id; failing that, the one holding `wh40k-helper-sync.json`; failing
    that, a new one, created `public: false` with `{}`, which `readSyncText` reads as empty.
  - It applies the local changes in one Dexie transaction, then PATCHes the merged file.
  - A truncated (>1 MB) file is read from its `raw_url`.
  - GitHub's CORS allows all of this from the Pages origin (checked with curl: preflight allows
    `Authorization`, `PATCH`; raw gist sends `access-control-allow-origin: *`).
- UI:
  - Settings → "Sync between your devices": a token link prefilled with only the `gist` scope, the
    token field, and **Sync** (`screens/SyncButton.tsx`).
  - The Rosters screen shows Sync once a token is saved and reloads on the `wh40k:synced` event.
  - The old endpoint URL and passphrase moved under "Your own endpoint (optional, for fetching
    Wahapedia files)", because the Data screen's proxy fetches still use them.
  - The Worker sync client (`syncAll`) is removed.
- Walked through in headless Chrome with **two browser profiles and an in-memory fake of GitHub's gist
  API** (Playwright `route`):
  - Device A installs Orks, imports the owner's list and owns Warboss + Boyz, then syncs. The gist is
    created private and 11 kB, and the token is not in it.
  - Device B, fresh, syncs: 3 received, and the roster and both rows are there.
  - B removes the Warboss and syncs. A syncs: 1 removed, and A's shelf is just Boyz.
  - No console errors.
  - The walk found two bugs, both fixed with tests: the new gist's `{}` was refused, and a deletion sent
    from here read as "Already the same everywhere".
- **Not yet run against real GitHub**: the owner pastes a token and taps Sync on both devices.

**Then: "set up the Cloudflare relay too."** The owner made a Cloudflare account.
- `worker/` is now **relay-only**: `/proxy` for wahapedia.ru behind the passphrase. The sync routes and
  the KV binding are gone, because the gist does sync. The Worker is renamed `wh40k-helper-relay`.
- `wrangler login` needed three tries:
  - the first link timed out waiting for approval;
  - the second was approved from the first, expired tab (CSRF mismatch);
  - the third worked. WSL's `localhost:8976` callback does reach the Windows browser.
- The account had no workers.dev subdomain and wrangler could not pick one, so `wh40k-relay-5058a9`
  was registered through the API (`PUT /accounts/:id/workers/subdomain`, with the wrangler OAuth token).
- Deployed at `https://wh40k-helper-relay.wh40k-relay-5058a9.workers.dev`, with the passphrase secret
  set. The passphrase is in `~/.wh40k-relay-passphrase` (mode 600) on the PC.
- The new hostname took about 2 minutes to resolve.
- Checked with curl: no or a wrong passphrase gives 401; example.com gives 403; `Stratagems.csv`
  comes back 200 with `access-control-allow-origin: *` and 1,039,164 bytes (the same as the archive);
  the mission deck page carries the card markers; the CORS preflight gives 204.
- Not yet clicked in the app: the owner enters the URL and passphrase under Settings → Sync → "Your own
  endpoint", then uses the Data screen's "through my endpoint" refreshes.

## Done 2026-11-27 (later) - accounts, a log-in, and automatic saving

**Owner:** "Can we make it easier: be able to create users, and you have to log in for doing
anything — for fear of bots. Then saving is easier than the relay." Asked who may sign up, the owner
answered: **"me plus people I invite"**. This replaces the gist sync and the passphrase relay from
earlier the same day (both removed: `sync/gist.ts`, `sync/merge.ts`, `screens/SyncButton.tsx`, the
endpoint settings, the `wh40k-helper-relay` Worker, `~/.wh40k-relay-passphrase`).

**Server** (`worker/src/index.js`, `worker/schema.sql`, D1 `wh40k`), deployed at
`https://wh40k-helper-server.wh40k-relay-5058a9.workers.dev`.
- **Accounts:**
  - The first account becomes the admin with no code (`/auth/status` says whether it is the first).
  - Every later account needs a one-time invitation code made by an admin (`POST /invites`,
    12 characters `XXXX-XXXX-XXXX` without look-alikes, valid 14 days; case, dashes and spaces are
    ignored).
  - Passwords are PBKDF2-SHA256 (100k iterations, the Workers maximum) and need 10+ characters.
  - Sessions: a random 32-byte token on the device, only its SHA-256 on the server, and a 365-day
    sliding window.
  - Failed logins are counted per name (10) and per address (40) over 15 minutes; after that, 429.
- **Records:**
  - `records(user_id, collection, id, updated_at, deleted, data, seq)`. An upsert keeps the newer
    `updated_at`, and `seq` is the per-user change counter.
  - `POST /sync {cursor, items}` stores what is newer and returns changes after the cursor, 500 at
    a time, with `more`.
  - Kinds: rosters, games, collection, reminderOverrides, overrides, missions, settings.
- **`/proxy`** is the Wahapedia relay, for signed-in users only.
- **CORS** answers only GitHub Pages and the local dev origins.
- `worker/src/server.test.js` runs the real handler against Node's built-in `node:sqlite` shaped
  like D1 (9 tests: first account is admin; invites needed, single-use and admin-only; lockout;
  logout; newer-wins and deletions; users kept apart; login required for sync and relay; paging).

**App.**
- `AppShell` shows `screens/Login.tsx` until a session exists: log in, or create an account (the
  first one with no code). After that, the header says **Saved / Saving… / Offline — kept on this
  device / Not saved**.
- `sync/engine.ts`:
  - Dexie hooks on every personal table (settings only for non-device keys) schedule a save 2 s after
    the last write. A save also runs on start, on log-in, and on the `online` event.
  - A save sends `localChanges` since `sync.pushedAt` plus the tombstones, applies `planApply` for
    what comes back (only newer copies), fires `wh40k:synced` so Rosters and Collection reload,
    and prunes the tombstones that were sent.
  - A 401 ends the session.
- **Settings are now dated:** `setSetting` stamps `updatedAt`, so a newer choice wins across
  devices. `isDeviceSetting` (`auth.*`, `sync.*`, `backup.last`) never leaves the device: not in a
  sync, and now **not in the backup file either** (it used to include everything; tested).
- **Deletion records** cover rosters, games, collection rows and reminder overrides.
- **Logging out** (Settings → Account) saves first, refuses when offline, then clears the person's
  records from the device. Logging in as someone other than the last user also starts the device
  clean (`adoptAccount`), so accounts never mix.
- **Settings → Account** shows who is logged in, Save now, Log out, and for an admin "Make an
  invitation code".
- **The Data screen** buttons are "Fetch/Refresh from Wahapedia" through the server, enabled once
  logged in.

**Checked.**
- Full suite: 481 tests, and 528 with the fixtures. Build and guard pass.
- Walked through in headless Chrome against the local server (`wrangler dev --local`, local D1),
  using three browser profiles:
  - A creates the first account (admin), installs Orks, imports the owner's list, owns a Warboss:
    **Saved**. It makes an invitation code.
  - B logs in as the same person and gets the list and the Warboss. B removes the Warboss, and A gets
    the removal on its next start.
  - A goes offline and adds Boyz: "Offline — kept on this device". Back online, it saves, and B has
    the Boyz.
  - A bot with a made-up code is refused. The invited friend gets an empty account and no invite
    button.
  - B logs out and is back at the log-in screen.
  - No console errors.
  - The one failure on the way was the script reading a stale "Saved".
- Live server, checked without creating any account (the first one must be the owner's):
  `firstAccount: true`; sync, relay and invites without a login give 401; CORS allows only the
  Pages origin.
- **The owner created the first (admin) account on the live server the same day.** The server now
  reports `firstAccount: false`, so sign-up needs an invitation code. Still to do: logging in on the
  phone.

## Done 2026-11-27 (evening) - the app's own dialogs instead of the browser's

**Owner:** "I really hate this kind of alerts, can you remove them? or implement a native one?" (a
screenshot of the browser's `confirm()` box). All 13 `confirm()` / `alert()` calls are gone:
- deleting a roster, a game or a game in progress;
- removing a unit, a faction or the stratagems;
- logging out, ending a game, and starting an illegal list;
- the "imported" and "copied" notices;
- the text export and the share fallback when the clipboard is blocked. These now show the text in a
  selectable box.
- `src/app/dialogs.ts` is a queue any code can use: `ask({title, message, confirmLabel, danger})`
  resolves true or false, and `tell({title, message, text})` resolves on dismissal. One dialog
  shows at a time, in order. Tested on its own.
- `src/app/DialogHost.tsx`, mounted in `AppShell`, draws the front one as a native `<dialog>` with
  `showModal()`, so the browser handles focus, Escape and the screen reader. Escape and a tap on the
  backdrop count as Cancel. Confirm buttons say what they do ("Delete", "Remove", "Log out", "Start
  anyway", "End game"); destroying ones are the danger colour, with the words carrying the meaning.
- Checked in headless Chrome against the local server, on Log out: Cancel, Escape and the backdrop
  keep you logged in, the confirm button logs out. **Zero browser popups** seen, no console errors.

## Next

### Step 1 - a session on the owner's phone

Still the top item. The tabbed game screen (2026-09-15), the grouped reminders and the roster
cards' corner control have only been seen at 390×844 in headless Chrome, never under a thumb —
in particular whether the sticky strip's **Next** is what gets pressed at the table, and whether
the Cues count on the tab is enough of a nudge once the panel is no longer in the scroll path.
The multi-detachment picker and the per-detachment stratagem headings likewise; the detachment list is now
twelve rows on Necrons, which is the first screen here that may want scrolling on a phone.

**Done in headless Chrome (2026-09-13, evening), not yet on a phone.** A Playwright-core driver
against the dev server, at a 390×844 viewport, went through: install the faction from GitHub →
new roster → detachment → the spec §9 20-model unit built with the steppers (180 pts) → a leader
added, nominated Warlord, attached via "Attach to" → an enhancement from the detachment's group
→ Force Disposition picked → **✓ Legal, 305 pts, no console errors** → start a game → remove one
model of a specific type → weapons table → six phase steps → undo → log. Screens render cleanly at
phone width. Two bugs found and fixed there, both in the in-game weapons table (see Phase 3 notes:
name matching is now most-specific-first, and a combined-weapon container counts only the part of
its name its children do not cover).

Recipe, for the next agent: `npm install playwright-core` in the scratchpad, launch with
`executablePath` pointing at the system Chrome, drive `http://localhost:5173/wh40k-helper/#/…`,
screenshot to the scratchpad and Read the PNGs. The script names real units, so it lives in the
scratchpad, never in the tree. Do **not** pass `hasTouch: true` — the first click was swallowed.

Still to do **on the phone**: open an *old* roster (created before v4) and confirm
`normaliseRoster` converts it; install-to-home-screen and offline behaviour of the new screens;
feel of the steppers and the "Remove models…" panel with a thumb; unit-editor speed on a large
unit (every group asks `isGroupAvailable`; memoise per render in `UnitEditor` if it lags — it did
not in Chrome).

### Done 2026-09-13 (late) - owner decisions and spec v0.6

The owner decided: **transports are v1**, the **§9 example is updated** to the current data,
and the app must **move lists between a PC and the phone** and be **pleasant on a desktop
browser**. Spec v0.6 records all four (§2, §3, §4.4, §9, §10). Built the same evening and
walked through in headless Chrome:

- **Embarking (Play Mode).** `GameUnit.embarkedIn`; `embark` / `disembark` actions; a
  transport's card (any unit whose datasheet has a transport capacity) offers an "Embark a unit"
  select with the capacity text as a reminder (not enforced — it mixes counts and keywords);
  passengers render inside the transport like leaders inside their unit; a destroyed transport
  spills its passengers with a log line; undo restores. Leaders always ride with their unit.
- **Transfer by text (`src/roster/transfer.ts`).** "Share" on a roster card puts a versioned JSON
  envelope on the clipboard (share sheet on touch devices only — desktop Chrome has
  `navigator.share` too and opens the Windows dialog, which is not what you want at a PC);
  "Import" on the Rosters screen accepts paste or a file, adopts the roster with a fresh id and a
  non-colliding name, and warns when the faction is not installed on this device.
- **Sync (`src/sync/client.ts`, `worker/`).** Settings → "Sync between your devices": endpoint
  URL + passphrase, "Sync now". One `POST /sync/rosters` and one `/sync/games` per tap; the
  Worker (Cloudflare, KV, source and deploy steps in `worker/README.md`) merges by `updatedAt`
  and returns the merged set; the client applies newer records and honours tombstones (local
  deletions are recorded in a `sync.tombstones` setting by `deleteRoster` / `deleteGame`).
  **The owner has not deployed the Worker yet** — the client was only tested against a dead URL
  (clean error) and by reading the code; test against a real deployment is the next step.
- **Desktop layout.** Content column max 760 px, header and tab bar follow it above 900 px.
- Duplicate Warlord messages: layer 2 stands down when the data's Warlord category minimum is
  live (`warlordChecked`), as it already did for the points limit.

### Step 2 - Phase 3 leftovers

- **Sync Worker — deferred by the owner** (late 2026-09-13: "not needed now, maybe later"). The
  client and `worker/` stay as they are; do not push for deployment. When the owner picks it up:
  deploy per `worker/README.md`, sync PC ↔ phone once, fix what that shows, then consider syncing
  on opening the Rosters screen (spec allows it "once trusted"). The endpoint proxy for the
  mission deck and Wahapedia rules text (Phase 1b) wait for the same moment.
- **Phone check done by the owner** (late 2026-09-13) after all six phases were built, with no
  problems reported. The shipped mission deck arrived after that check.
- ~~Model-removal default order~~ and ~~Reserves "arrive"~~ — done 2026-09-13 night (see Phase 4
  notes). The default is by group size; if a faction has a mixed unit whose plain models are not
  the largest group, that unit needs the "Remove models…" panel, which is still there.
- ~~Stratagems per detachment on the in-game datasheet~~ — done 2026-09-13 night 2 via the
  Wahapedia stratagem import (see "Owner feedback round"). **The owner decided (2026-09-13, night 2) that the
  build ships `Stratagems.csv` too:** `scripts/fetch-mission-deck.mjs` fetches it into the
  git-ignored `public/stratagems-wahapedia.csv`, the guard exempts exactly `dist/missions-ca-*.html`
  and `dist/stratagems-wahapedia.csv` (`SHIPPED_IN_BUILD`), Workbox precaches `.csv`, and
  `ensureStratagems()` imports it at app start when the device has none (a dev server has none
  unless the script is run locally). File import and the endpoint proxy remain as fallbacks.
- Weapon-profile matching (`weaponCounts` in `GameUnitSheet.tsx`): per loadout entry, exact
  name or the weapon a "➤ X - Mode" sub-profile belongs to first, else whole-word containment
  for combined weapons. Profiles no survivor carries are folded into "Other profiles".
  Verified on the real 20-model unit after casualties; watch other factions' naming.

### Step 3 - Phase 4 leftovers

Built (see "Phase 4 - Missions (core)"), including the card editor and the card-state trackers
(2026-09-13 night). Still to do, in rough order of value:

- **Adding a whole house-rule card** — the editor edits existing cards only. Would need an
  "Add card" per deck plus a delete; the Tactical deck shuffles `deck.secondaries`, so a new
  secondary would join it automatically.
- **Preserving edits across a re-import** — today the import replaces the deck and the edits.
  A diff of edited cards against the fresh import, re-applied by id, would keep them.
- **WHEN DRAWN prompts** that pick a unit or objective (Beacon, A Tempting Target, Burden of Trust)
  are shown as text; wiring them to the army list is the next step.
- **Twist effects on setup**: Mirrored World (shared primary, D6 table) and Scrambled
  Communications (swap primaries) are shown as text, not applied automatically.
- The Data screen's "Refresh through my endpoint" is untested until the owner deploys the Worker.
- Secondary scoring for the opponent is a plain number (spec §6.2 says so); fine.

### Step 4 - Phase 5 leftovers

Built (see "Phase 5 - Reminders"). What a real game will tell:

- **Tune the heuristics** with the owner: which defaults are wrong or noisy. The Reminders
  settings screen is the escape hatch meanwhile. Candidates: core-rule abilities (Deep Strike,
  Scouts, Stealth…) currently land as *army* rules because BSData links them as shared rules;
  showing them per unit would need the parser to keep the link per datasheet (it does — they
  are in `sheet.abilities` with kind `faction`; `derive.ts` chooses to pool them).
- **Stratagems** are imported now (Wahapedia export, Data screen); the in-game panel filters by
  phase. Turning them into reminders (the heuristics already understand the WHEN wording) is a
  small follow-up if the panel proves too far from the reminders list in a real game.
- **Detachment-conditional weapon keywords** (BSData profile modifiers, e.g. `[ASSAULT]` while a
  detachment is present) are not evaluated; the detachment rule text is shown on the unit instead.
- **Role grouping** is on the roster, the picker and the datasheet browser; Settings → Reminders
  still lists units flat.
- The unit-sheet's "Stratagems for this unit" is a keyword match on the TARGET line; Wahapedia's
  `Datasheets_stratagems.csv` (datasheet id → stratagem id) would be exact but needs the
  Wahapedia datasheet ids joined to BSData by name.
- **Weapon keywords** (spec lists them as reminder sources) are not reminders yet — Sustained
  Hits, Lethal Hits etc. are visible in the weapons table; a per-unit "keywords in play" line in
  the Shooting/Fight panel would be the cheap version.
- The panel shows every copy of a datasheet separately; a "×2" merge for identical units would
  shorten it.

### Phase 1b - deferred, needs a proxy

Wahapedia sends no CORS headers, so its rules text and the mission deck need the small user-owned
Cloudflare Worker (spec 4.2) or the manual file-import flow. Not started.

### Step 5 - Phase 6 leftovers

- **Re-install the owner's faction once** after this update so its linked library (Legends
  fortifications) is downloaded; until then the re-parsed record simply lacks them.
- A shared library's other factions still appear in Settings → Reminders (detachment groups)
  and as "linked" datasheets in the browser; gating them by the evaluator's availability there
  is possible but was not needed for play.
- Legends fortifications from Unaligned Forces are datasheets now; the roster picker hides them
  behind the data's own "Show Legends" toggle as before.
- PWA offline hardening was reviewed, not changed: hash routing, `registerType: 'prompt'`,
  Workbox precaches the build, data lives in IndexedDB. Confirm on the phone with the checklist.

### Not yet built from Phase 1/2's own scope

- ~~"Update all" button~~ and ~~re-validating rosters after a data update~~ — done in Phase 6.
- Per-item overrides on the Data Health screen, still unwired.
- The alias table for names normalisation cannot join.

### Open questions for the owner

- Which two factions come next (only needed to pick a Phase 6 test catalogue)?

Answered 2026-09-13: transports are v1 (built); the §9 example is updated in spec v0.6.

## Done 2026-11-30 - the collection filter counts what the list already fields

- Owner: when building a roster with the Assembled (or any stage) filter on, a unit whose
  assembled models are all in the list already should not be offered again.
- `hasStage(entry, filter, modelsInList, sheet)` in `collection/collection.ts`: with a stage
  chosen, the roster's models of that datasheet (summed `modelCount` per unit) count against the
  stage, and the datasheet drops out once what is left cannot make a unit of its smallest priced
  size (25 assembled, 20 in the list, sold in 10s → hidden). "All units" ignores the collection.
- The picker stays open while adding, so the last copy disappears as soon as it is added.
- Fix the same day (owner's screenshot: a Warboss, 1 in list, 1 owned, still offered): a
  single-model datasheet is itself the `model` selection with no model rows under it, so
  `modelCount` said 0. The filter now uses `modelsOnTable` (`roster/size.ts`).

## Done 2026-11-30 - the add-unit picker's "i" shows the whole datasheet

- Owner: the info button in the add-unit picker should write out the whole sheet. The datasheet
  browser's body is now `screens/DatasheetBody.tsx` (points, characteristics, weapon tables,
  composition, abilities in full, attachment, keywords), used by `DatasheetDetail` and by the
  picker preview. The picker passes only the abilities the army can use (`abilitiesInArmy`) and
  hides the stat table unless the sheet has several profiles (the row already shows the strip).
- Checked in headless Chrome at 390 px on the real Orks catalogue: a Warboss preview lists all
  sections, no console errors, no sideways page scroll.

## Done 2026-12-01 - points from Wahapedia, the same on every device

- Owner: "need to update where unit costs are loaded from — if I log in from different devices I
  can have different versions." Points came with each faction's install, from the MFM mirror,
  which is gone (BSData's 40k repos, 2026-11-24); each device kept whatever it installed.
- `data/wahapedia/points.ts` builds a points table from Wahapedia's export (`Datasheets.csv`,
  `Datasheets_models_cost.csv`, `Detachments.csv`, `Enhancements.csv`, `Last_update.csv`) in the
  mirror's own shape (`MfmCatalogue`): price bands per datasheet ("YOUR 1ST TO 3RD UNITS COST"),
  Detachment Points, Force Dispositions, enhancement costs. A size range ("6-10 models") is priced
  at its top, wargear lines ("per Killsaw") are skipped (the mirror had them too, the app never
  priced them). A name in several factions is taken from the faction that holds most of the book.
  On the archive it reproduces MFM v1.6 exactly for Orks and Necrons (0 of 131 datasheets differ;
  unpriced: Legends/Crucible only). Live test: `WH40K_WAHAPEDIA=<dir with the CSVs>` beside
  `WH40K_FIXTURES` (`points.live.test.ts`).
- Data → **Points → Update points** fetches the five files through the server relay, saves one
  table per installed faction as the synced setting `points.<faction name>`
  (`data/sharedPoints.ts`), and applies it: `raw.points` on the catalogue record, merged after the
  MFM in `buildFromText` (`mergeMfm(…, 'wahapedia')`), `versions.pointsVersion` = the export date.
  `applySharedPoints` runs at start, after every sync, and after an install, so another device
  picks the table up without fetching. The card says "Points: Wahapedia, <date>" or that it is
  still on the install's MFM; a roster before/after diff shows what the update changed.
- Pricing fixes found on the way (`roster/pricing.ts`): a single-model datasheet (a character) had
  no model rows, so it skipped the list and kept the catalogue's cost — now `modelsOnTable`. And
  enhancement costs now come from the list too (`enhancementPrices(detachments)`, passed into
  `validate` as a 4th argument), only where the catalogue marks an enhancement.
- Walked through in headless Chrome with two devices on one account against `wrangler dev
  --local`, the relay served from the archive with the Warboss raised to 105: device A's list went
  1000 → 1005 with the diff shown; device B logged in, installed Orks, fetched nothing, and showed
  "Wahapedia, 2026-11-23" and 1005.

## Done 2026-12-03 - Age of Sigmar, stage 1: factions, warscrolls, collection

Owner: "It should support Age of Sigmar too, so I can build a Daughters of Khaine army in it, and
play in it, and collect units too. … really important to be able to set what buffs are active and
on what unit." Owner's choices (asked): **matched play, 2000 pts** (not Spearhead, not Armies of
Renown for now); order **browse + collect → list builder → play with buffs**; buffs **change the
unit's numbers** at the table and lapse by their own words (like 40k's `inEffect`).

- **Source:** BSData has no AoS repo. Wahapedia's AoS 4th export is live
  (`https://wahapedia.ru/aos4/<File>.csv`, spec: `/aos4/Export%20Data%20Specs.xlsx`): Factions,
  Warscrolls (Move/Save/Control/Health/Ward/UnitSize/Cost, regiment_options, notes), abilities with
  `condition` (timing), `ability_phase`, `ability_type`, `is_reaction`, keywords, casting/chanting
  value; weapons (Rng Atk Hit Wnd Rnd Dmg + abilities); keywords; Faction_abilities (battle traits,
  formations, lores, heroic traits, artefacts, armies of renown, spearheads, by type/subtype).
- **The export cuts every description at 1024 chars of HTML** (94 warscroll abilities, 208 faction
  rules across all factions — e.g. the blessings table). `data/aos/fullText.ts` reads the site's own
  pages (faction page for faction rules, a warscroll's `link` page for its abilities — same
  `abBody` blocks), only those with a cut text, and keeps the whole HTML by name in the bundle.
  What cannot be completed ends with "… (cut short in the export)".
- `data/aos/parse.ts`: `cutBundle` (one faction's rows, export format kept) → `parseAosFaction` →
  a `ParsedCatalogue` with `game: 'aos'`. A warscroll is a `Datasheet`: Move→`m`, Save→`sv`,
  Control→`oc`, Health→`w`, Ward→`invSv`; weapon Hit/Wnd/Rnd→`skill`/`s`/`ap`. Labels per game in
  `data/games.ts` (StatStrip, WeaponTable, DatasheetBody take `game`). Points: UnitSize at Cost,
  plus a reinforced size at double unless `no_reinforced`. `legendsFrom` from the notes' date;
  `isLegends` hides them. Heroes get role `Hero` (new role key `hero`, "Heroes"). Virtual rows
  and Regiment of Renown rows are skipped (builder stage). Faction rules →
  `parsed.aos.ruleGroups` (type, name, abilities with timing/value). Multi-span keywords
  ("DAUGHTERS OF KHAINE" in three spans of three classes) are merged. `AOS_PARSER_VERSION` 1.
- `data/aos/install.ts`: Data → **Age of Sigmar → Check → Install** fetches 7 CSVs + the pages
  through the relay, saves the bundle as the synced setting `aos.faction.<id>` (~190 KB for
  Daughters of Khaine; server allows 2 MB a record) and `applyAosFactions` builds the catalogue
  record (start, every sync, after install). Other devices never download: same version
  everywhere. Remove empties the setting (removes everywhere). BSData reparse and the 40k points
  update skip `game === 'aos'`; 40k rosters and reminder settings don't offer AoS factions.
- Browser: warscroll list with AoS stat strip, faction rules folded by type, ability chips (timing,
  Reaction, casting/chanting value, keywords), regiment options, notes. Collection works unchanged
  (points from the same pricing shape); the faction picker says "(Age of Sigmar)".
- Live test: `WH40K_AOS=<dir with the export CSVs>` parses **every** faction (`parse.live.test.ts`).
- Walked through in headless Chrome, two devices, local `wrangler dev`, relay served from the
  2026-12-03 download: A installed (13 relay fetches, 18 texts completed), browsed (7 blessings
  whole, Crown of Serpents whole), added a unit to the Collection; B logged in and had the faction
  and the collection row with **no** download.

### Next (AoS)
- ~~Stage 2 — list builder~~ done (below). Was: regiments (a hero + up to 3 units by `regimentOptions`; Coven
  Matriarch, "(required)" companions like a monster that comes with its rider), the General,
  heroic trait + artefact (enhancements), battle formation, spell / prayer / manifestation lore,
  reinforced units, Regiments of Renown (`Warscrolls_RoRfactions.csv`, not yet fetched), points
  limit 2000, unit caps. Separate model from the BSData roster (no option tree in the export).
- **Stage 3 — play:** AoS turn (start of turn, hero, movement, shooting, charge, combat, end),
  priority roll, command points; per-unit **buff toggles** read from the rule text: +1 hit/wound,
  Rend +X, Attacks +X, Move +X", WARD (X+), Crit (Auto-wound / 2 Hits / Mortal), Charge (+1
  Damage), save +1, ignore negative save modifiers, STRIKE-FIRST/LAST; durations "for the rest of
  the turn" / "until the start of your next turn" / "for the rest of the battle"; army-wide states
  that stack (a faction's blessings, with a use count some warscrolls read); chant/cast results
  with thresholds ("if the chanting roll was 7+") picked when applied; one marked hero
  ("anointed"); counters on a unit (tokens). The owner asked to go through every Daughters of
  Khaine unit one by one — the inventory was done from the export on 2026-12-03 (regenerate it
  from the data; no names here).

## Done 2026-12-03 - Age of Sigmar, stage 2: the list builder

Rules read from Wahapedia's core rules, **Army Composition 2026-27** (current battlepack: General's
Handbook 2026-27), not remembered: 1-5 regiments, each 1 HERO + 0-3 non-HERO units (0-4 in the
general's); heroes may join another's regiment in place of a unit ("join an eligible regiment as a
Coven Matriarch", or "join X's regiment"); a WARMASTER must be the general; reinforced = double
size and points (never min-size 1, UNIQUE, or "cannot be reinforced"); UNIQUE once; one Regiment of
Renown (its units never the general, no enhancements); auxiliary units any number, **+20 points
cumulative per unit after the first** (errata), heroes with a required companion cannot be
auxiliary; one faction terrain; one enhancement per table on an eligible non-unique unit, each once;
up to one spell, prayer and manifestation lore; points limit, **no unit over half of it**;
underspend by 50+ = +1 CP in round 1 (shown as info). Battle tactic cards are not in the builder.

- Parser (`AOS_PARSER_VERSION` 3) adds `Datasheet.aos` (`AosProfile`): regiment options parsed
  (`parseRegimentOptions`: "0-1 X", "Any X", bare "X", "X (required)", "None"), `joinsAs`,
  `joinsRegimentOf`, `onlyInRegimentOf`, `armyOfRenownOnly` ("can only be included in … Army of
  Renown"), `season` ("legal … General's Handbook 2025-26" — only the current season's
  warscrolls are offered: `currentSeason`, turning over on 1 June), `onePerUnitOf`, `excludes`,
  a non-hero's own regiment keywords, `unique`, `warmaster`, `reinforceable`. "Legends Warscroll"
  at the head of the notes = Legends. Rule groups carry their subtype line (who may take an
  enhancement: "HERO only", "non-HERO DAUGHTERS OF KHAINE units"). Two more export files:
  `Faction_ability_subtypes.csv`, `Warscrolls_organisation.csv`, `Warscrolls_RoRfactions.csv`.
- **Regiments of Renown**: their real rows are `virtual` with a Cost; `cutBundle` takes the ones
  `Warscrolls_RoRfactions` opens to the faction plus their members' warscrolls from other
  factions (marked `renownOnly`, never offered as the faction's own). 31 for Daughters of Khaine;
  bundle ~375 KB. Older installs say "Press Update to get: …" on the Data card
  (`parsed.aos.missing`).
- `aos/army.ts` (pure, `army.test.ts`): `matchesSelector` (keyword phrases, several in a row,
  `non-`, names; titled names match their short form, `namesUnit`), `heroCandidates`,
  `regimentCandidates` (respects 0-1 limits after seating), `auxiliaryCandidates`,
  `renownCandidates`, `factionOptions` (formations / lores / enhancement tables; a type whose groups
  are named like rule sections is an Army of Renown or Spearhead and is left out),
  `eligibleFor`, `pointsOf`, `validateAosList`. Live test over **every** faction: every current
  hero leads a legal regiment with its required companions (`army.live.test.ts`,
  `WH40K_AOS_REPORT=<file>` writes what each hero can take).
- Lists (`aos/types.ts` `AosList`) live in the synced `rosters` table with `game: 'aos'`
  (`aos/store.ts`); 40k's `listRosters` skips them. No server change needed.
- Screen `screens/AosListEditor.tsx` at `/aos/:listId`: regiments with a General toggle, unit rows
  (stat strip, points, Reinforced, Remove, the whole warscroll on tap, Collection "own" badges),
  pickers with search and "i", auxiliary units, formation / lores / terrain / Regiment of Renown
  with their rules folded under the choice, one select pair per enhancement table. The Rosters
  screen creates AoS lists (faction says "(Age of Sigmar)") and shows them with points and a
  legal badge.
- Walked through in headless Chrome on the real export (local server + relay stub): Slaughter
  Queen regiment (reinforced Witch Aelves, Hag Queen as Coven Matriarch, Blood Hags = 640),
  Morathi-Khaine (Shadow Queen added at 0; "must be your general" until made general), Melusai
  regiment, two auxiliaries (+20), lores, terrain, Khinerai Death Flight; over the limit flagged;
  enhancements offered only on non-unique heroes. 390 px: no sideways scroll.

## Done 2026-12-03 - Age of Sigmar, stage 3: playing with buffs

Owner's priority: "really important to be able to set what buffs are active and on what unit".
Owner's choice: a buff **changes the unit's numbers** and ends by its own words.

- `aos/effects.ts` `readEffects(ability)` reads AoS 4th wording into the 40k `StatMod`s / weapon
  grants / notes: +/-N to hit or wound rolls for the unit's (combat|shooting) attacks; incoming
  ("attacks that target…") as notes, including the aura form ("…friendly units within 12\" of it");
  Attacks / Rend / Damage characteristics (lists too, `X` tied to another ability's use count —
  `counter`); Move; save rolls (shown as a better/worse Save); ward rolls; WARD (N+) (spaced or not;
  "against …" stays a note); control score; weapon abilities granted (Crit (…), Charge (…),
  Anti-…); notes for crits on N+ (with "if the target …"), Strike-first/last (not when it is
  about a target or "after the first"), fight twice, ignore negative save modifiers, first damage
  point, Fly, re-roll charges, charge after running, charge/shoot after retreating, +1 cast/chant.
  Target: enemy (not a buff) / friendly (picked in Declare or in the Effect) / aura / army / self.
  Duration: phase, turn, nextTurn ("until the start of your next turn"), battle, passive, manual
  (auras). "If the chanting roll was N+" → thresholds; bullet lists → choices; choices + the word
  "active" → an **army switch** (a faction's blessings). Conditions: charged this turn; "while …
  wholly within N\" of X" → a per-unit "in range" switch.
- `aos/game.ts` (+ `gameTypes.ts`, pure, `game.test.ts`): `newAosGame` (Regiment of Renown members
  play as units), `advance` through start/hero/movement/shooting/charge/combat/end, then the other
  turn, then a new round (priority asked: "I go first / They do"; CP back to 4). Expiry: phase at
  the next phase, turn when the turn changes, nextTurn when *my* next turn starts; charged resets
  each turn. `buffOptions` (own self-buffs, other units' friendly-target rules, the list's lores /
  formation / traits / enhancements, and each army-switch option on one unit — for a hero that
  grants "a blessing that is not active"), `unitView` (own passives incl. conditional, the
  enhancements it carries, active army options, buffs with the thresholds ticked; a granted
  "Charge (+N Damage|Rend|Attacks)" becomes that number once charged), `phaseCues` (non-passive
  rules of this phase for whose turn it is).
- Display: `woundMods` puts wound modifiers on AoS's Wound column (a roll, clamped 2+..6+); `RND`
  counts Rend up from "-"; StatStrip labels Rend/Wound. AoS games live in the `games` table with
  `game: 'aos'` (`aos/gameStore.ts`); 40k `listGames` skips them.
- Screens: Play → "New Age of Sigmar game"; `screens/AosGame.tsx` at `/aos-game/:id`: sticky strip
  (phase, round, whose turn, CP, Next), tabs Units / This phase / Army. Unit card: health or models
  with −1/+1, stat strip with the changes, Charged and "in range" switches, buff chips with source
  and how long, × to remove, "+ Buff" picker by source (asks which roll thresholds were reached),
  tap the name for the weapons table (with the changes) and the rules. Army tab: each army switch
  with a used-this-battle counter (switching one on counts a use).
- **The one-by-one review** (owner's request) was run on the full texts of every Daughters of
  Khaine warscroll and rule; it found and fixed: Ward written "( 5+ )", cast/chant and after-retreat
  bonuses, a Rend +1 said twice, a "near X" condition, "friendly … units have" as army-wide, the
  X-attacks-per-blessing count, a later fight's Strike-last, a target's condition on crits, a
  friendly target picked inside the Effect, and an artefact's passive on its bearer. What stays a
  cue only: movement/summoning/healing/mortal-damage rules (no number to change), the anointed
  hero, prophecy tokens, Honoured Among Sects.
- Walked through in headless Chrome on the real export: a hero-phase Catechism of Murder (7+) and
  Mindrazor on reinforced Witch Aelves ([Crit (Auto-wound)], [Charge (+1 Damage)], "Crits on 5+"),
  Blessing of Hatred on (Wnd 4+ → 3+), Charged (Rend - → 1 from Frenzied Fervour, Dmg 1 → 2);
  both prayers last through the opponent's turn and end when my next turn starts; the blessing
  stays. 390 px: no sideways scroll, no console errors.

### Next (AoS)
- Owner to try a real game; tune what the reader misses from that. Ideas left: the anointed hero
  as a marked unit, Honoured Among Sects (all blessings on the anointed), prophecy tokens as a
  per-unit counter, enemy debuffs as a list of reminders, a game log/undo like 40k's.

## Done 2026-12-03 - a season's alternative warscrolls: one choice per list, one row in the collection

Owner: the seasonal alternative warscrolls must not count separately in the Collection, and a list
decides at the start whether it uses them — if it does, only them. The current General's Handbook
is looser (one unit kind never mixes both versions; alternatives may be mixed with other units'
printed warscrolls; rules naming the printed unit name the alternative too). The owner's
all-or-nothing choice is always legal, so the builder does it that way and also checks the
handbook's rule.

- Parser (`AOS_PARSER_VERSION` 4): a warscroll with a `season` whose name is another warscroll's name
  after a prefix is that one's alternative: `aos.variantOf` (id), `baseName`, `variantLabel` (the
  prefix, read from the data, never written in code).
- `AosList.seasonal` (set on the new-list form, changeable in the editor; the switch appears only
  when the faction has this season's alternatives, labelled from the data). `AosBook.seasonal`
  steers the pickers: a seasonal list is offered the alternative wherever one exists and never the
  printed one; a regular list never the alternative. Checks: an alternative in a regular list, a
  printed unit that has an alternative in a seasonal list, and both versions of one unit together.
  Regiment options, required companions, "join X's regiment", "only in X's regiment", one-per and
  excludes treat an alternative as its printed unit (`nameMatches`, `baseName` in the tags).
- Collection: the add search leaves alternatives (and Regiment of Renown rows) out; rows saved under
  an alternative fold into the printed unit's row when the faction is opened (`foldVariantRows`,
  `foldVariants`); the builder's "own N" badge reads the printed unit's row (`collectedUnder`).
- Walked through in headless Chrome on a fresh download of the export.
- Open: lore, battle formation and some enhancement **points** are printed only on the faction
  page's battle profiles, not in the export's CSV files, so the builder does not count them yet.
  (Done the same day, below.)

## Done 2026-12-03 - formation, lore and enhancement points; enhancements for non-hero units

- The faction page's "BATTLE PROFILE" tables (`PitchedBattleProfile` blocks, rows of name and
  points) are read by `battleProfilePoints` (`data/aos/fullText.ts`); the install now always reads
  the faction page, and the bundle keeps `profilePoints` by name key. The parser
  (`AOS_PARSER_VERSION` 5) puts them on rule groups (`AosRuleGroup.points`: formations, lores) and
  on faction abilities (`Ability.points`: enhancements). Older bundles say "Press Update to get:
  the points of formations, lores and enhancements" on the Data card.
- `pointsOf` returns `extras` (formation, lores, each enhancement taken) and counts them in the
  total; the builder shows each choice's cost in its select and "Includes …" under the total.
- Enhancement tables: a line in plurals ("given to MONSTERS", "… HEROES") now matches the singular
  keyword; Path to Glory tables and Spearhead regiment-ability tables are no longer offered as
  matched-play enhancement tables. The non-hero tables already worked once installed with their
  subtype lines; an install from before the list builder lacked them (and so fell back to heroes
  only) until updated.
- Walked through in headless Chrome on the real export: costs on the formation and lore choices,
  the total including them, a non-hero table offering only the non-hero unit, a hero table only
  the hero.

## Done 2026-12-03 - the AoS game screen redone: back a phase, magic, commands, manifestations

Owner: "UI is awful, things are missing like going back a phase, stratagems, unit blocks look bad
too. While playing I want to be able to add manifestations, see my spells and prayers, and other
buffs like enhancements."

- **Commands** (AoS's counterpart to stratagems): the core rules page's command blocks carry their
  timing in the block header and a command-point badge (`abCommandPointsN`); `commandBlocks`
  (`data/aos/fullText.ts`) reads them at install (the bundle's `coreCommands`; `AOS_PARSER_VERSION`
  6 puts them in `parsed.aos.commands`, phase read from the timing). The game's `commandOptions`
  adds the faction's own (`valueType` Command), says which fit now (this phase and turn, or a
  reaction), `useCommand` spends the points and marks the command used for the phase
  (`commandsUsed`, cleared by `advance`), and `commandBuff` puts a command's readable change on a
  unit.
- **Back a phase**: `advance` keeps the game as it was (`history`, 20 deep); `back` restores it.
- **Magic**: `magicOptions` lists the lores' spells (known by WIZARD units) and prayers (PRIEST
  units) and units' own, with casting/chanting value, who can use it now, its change on a friendly
  unit, and the manifestations its text sets up (`summonsOf`). `summon` adds a manifestation as a
  game unit (`manifestation: true`), `banish` removes it.
- **Enhancements at the table**: `enhancementsOf` (a ✦ badge on the bearer's card, the rule under
  its details, an Enhancements section in the Army tab); a carried enhancement that buffs others is
  offered as "<name> — <bearer>".
- Screen (`screens/AosGame.tsx`, `AosGame.css`): a sticky bar (Play, ◀ back a phase, phase and
  round/turn/CP, Next ▶ or the priority question) and five full-width tabs (Units, Magic,
  Commands, Army, Phase). Unit cards are compact: name with tags, a −/+ health or model stepper, the
  stat strip, buffs and notes as pills (× to remove), Charged / in-range / + Buff / Banish chips,
  details for weapons and rules. Units grouped Heroes / Units / Manifestations / Destroyed. Every
  picker is one bottom sheet (a native dialog), asking the unit and then the roll thresholds.
- Walked through in headless Chrome at 390 px on the real export: an enhancement offered and applied
  as a buff, a prayer put on a unit at its higher roll, a manifestation summoned, a command used
  (points down, marked used), back a phase; no sideways scroll, no console errors.

## Done 2026-12-03 - the owner's second look at the AoS game screen

- Phase tab: spells, prayers and commands are left out (`phaseCues` skips what `magicKind` names
  and `valueType` Command) — they have tabs of their own; it went from 11 rules to 2 on a hero phase.
- Commands: every command is listed (this phase's first, then the others, nothing folded). The
  core commands are also kept for the account as the synced setting `aos.coreCommands` (written at
  any install, or by "Load the commands" on the tab, `loadCoreCommands`), so a faction installed
  before the commands were read still has them (`getCoreCommands`; the game's book falls back to
  it).
- Unit cards: the action chips (Charged, in range, + Buff, Banish) show only once the card is
  opened; a charged unit says so in its pills.
- List builder: a chosen formation, lore or enhancement says its cost beside its name ("— 20 pts",
  "— free"), and a faction installed before the costs were read shows a note linking to Data.

## Done 2026-12-03 - an Update that changed nothing, units moving to Legends, picker filters

- **Bug (owner: "it loads Coven of Blood as free … I updated data and refreshed")**: a device
  rebuilt an AoS faction from the account's bundle only when the export date or the parser
  version differed. An Update that reads more from the site (costs, commands) keeps the export
  date, and the device had already rebuilt with the new parser at start — so the new bundle was
  never applied. `needsRebuild` (`data/aos/install.ts`, tested) also rebuilds when the bundle was
  saved after the device built the faction (`installedAt` is the bundle's save time). The builder
  says "free" only for a cost of 0, never for an unknown one.
- Units announced for Legends (a future `legendsFrom`) are left out of the pickers unless the list
  switches "Show units moving to Legends" on (`AosList.showRetiring`); they stay legal. A notes date
  spaced with non-breaking spaces is now read (`AOS_PARSER_VERSION` 7). (40k rosters already start
  with the data's own "Show Legends" switch off.)
- The AoS add-unit picker filters by type (role groups) and by the Collection stage (All / Planned /
  Bought / Assembled / Painted), counting the list's own models against the collection as the 40k
  picker does (`hasStage`, a season's version under its regular unit).
- Magic tab: Spells, Prayers and Manifestations (whatever sets one up, spell or prayer) apart.

## Done 2026-12-03 - Legends warscrolls known by their publication

Owner: some units offered were not valid. They were Legends: the export files them under the
"Legends Warscrolls" publication (`Warscrolls.source_id` → `Source.csv`), while their notes say
nothing about it. The bundle now carries the sources it uses (`files.sources`), and the parser
(`AOS_PARSER_VERSION` 8) makes a warscroll Legends when its publication's name says Legends, as
well as when its notes do. An older bundle reports "which warscrolls are Legends" as missing until
updated. On the 2026-12-03 export this marks five units of the test faction, and no battletome unit.

## Done 2026-12-03 - change a regiment's leader

Owner: remove a regiment's leader without deleting the whole regiment. Each regiment's hero row has
**Change leader** (a hero picker); `changeLeader` (`aos/army.ts`, tested) keeps the regiment and its
units, drops units that could only be in the old hero's regiment, adds the new hero's required
companions, moves the general to the new leader, and drops what was given to the old one
(enhancements). Units the new hero cannot take stay for the checks to flag.

## Done 2026-12-14 - wounds on multi-wound models, and leaving a game away from Next

- Owner (40k): "the warbiker models: I can't remove wounds from them." The game model always tracked
  wounds on the model taking damage, but the unit sheet's Loadout (where casualties are taken) had
  only − / + for whole models; the wound buttons sat in the card's "More…" list. The Loadout now
  shows, for every model type with more than one wound, "Wounds left n/N" with −1 W / +1 W
  (`ModelLoadout.wounds` / `currentWounds`, tested), and a card with several model types offers
  "−1 W" beside "−1 <model>" in its quick row. Checked on the archived Orks data in headless Chrome:
  a Warbiker went 3 → 2 → 0 and the next one started at 3/3.
- Owner: the button back to the main menu sat in the bar beside Next, too easy to hit. Both game
  screens (40k and AoS) now have no leave link in the sticky bar; "‹ All games" is at the foot of
  the page (and the bottom menu's Play tab still leads there). The AoS bar is ◀ back a phase,
  where the game is, Next ▶.
- The 40k card's quick buttons (−1 model, −1 W, More…) stay on one line: `.unit__quick` no longer
  wraps, the buttons share the width and shrink, a long model name ellipsizes first. Measured at
  390 px: each row 44 px high. An attached character keeps its own row under its bodyguard.
- 40k unit sheet (owner): the "This turn" row (Advanced / Fell back / Embarked / Battle-shocked) is
  gone from the sheet — the same switches stay on the card's "More…" — and the sections read stat
  line, Keywords, weapons, other wargear, abilities, attached characters, Loadout (casualties) last.
- The faction-state toggle (and its "lasts" select) is gone from the 40k unit sheet too: a state is
  given and taken off from the Cues, by the rule that grants it. The sheet still shows, while the
  unit is in a state, when it ends, the save it gives and the rules that come with it.
- 40k game tabs in the owner's order: Army, Turn, Mission, Strats, Cues; the game opens on Army.
- The AoS game screen now uses the 40k parts: the `gametabs` bar (round/turn/CP over the phase,
  Next ›, with ◀ back a phase), tabs Army · Magic · Commands · Cues · Rules, and unit cards in the
  40k markup (`units__item unit role-stripe`, stat strip, models or health line, chips for what is
  on the unit, a one-line quick row −1 model / −1 W and More…; More holds +1 model / heal, Charged,
  + Buff, in range, Banish, the buffs with × to remove, weapons and rules).
- (Later renamed the AoS Commands tab to Cmds.)
- **Wargear that costs points** was dropped when the price list restated a unit: `withMfmPoints`
  replaced the catalogue's whole unit price with the band price, wargear included. The evaluator now
  reports `unitWargearPoints` (costed upgrades that are not enhancements) and pricing keeps them on
  top; Wahapedia's "WARGEAR OPTIONS / per X" lines are read into `Datasheet.wargearPoints` and win
  where they name the option (counts multiply down the tree). A device keeps the catalogue's wargear
  costs until the owner runs Update points again. `PARSER_VERSION` 10.
- Wargear that is not a weapon but changes one (its rule names a weapon on the sheet) is said on that
  weapon's row in the weapons table, in play and in the unit editor (`play/weapons.ts`
  `wargearOnWeapons`), instead of under "Other wargear".
- Under each weapons table at the table, the army's stratagems that would change those weapons are
  named, one line each with CP and when (`stratagems/weapons.ts`); "in effect" once used on the unit.
  This reverses the old "no stratagems on the unit sheet" rule only for weapon-changing ones.

## Done 2026-12-18 - AoS Update takes unit points from the warscroll pages

- **Bug (owner: "AoS got a new point update, but Update doesn't get it")**: Wahapedia's site had the
  December Battle Profiles, but the export's `Warscrolls.csv` `Cost` column (and `Source.csv`) still
  held October's — e.g. Witch Aelves 120 in the CSV, 110 on the page. Update only re-downloaded the CSV.
- Fix: `installAosFaction` now also reads each priced warscroll's own page (4 at a time, through the
  relay) and keeps "Points : N" from its battle profile as `AosBundle.pagePoints` (by warscroll id,
  `warscrollPagePoints` in `fullText.ts`). `parseAosFaction` prefers it over the CSV cost; a page that
  fails keeps the CSV cost. `AOS_PARSER_VERSION` 9. Checked live on four Daughters of Khaine pages.
- Not done: Regiments of Renown (virtual rows, no page of their own) still use the CSV cost; no check
  yet that *every* unit's page agrees with the rule above (spot-checked four).

## Done 2026-12-19 - AoS battle tactics cards and battleplans (builder + game)

- **Owner asked:** "add battle plans in the builder and in the play mode: all original 6 in the Scourge of
  Aqshy season plus the christmas one". On Wahapedia's General's Handbook 2026-27 page, the six original
  items plus a December one turned out to be **battle tactics cards** (1–6, and Scorched Earth from the
  10 Dec Christmas countdown). The rules have you pick up to 2 at army composition, mark them on the
  roster, and complete them in the game, which matches "builder and play mode". The page's 12
  **battleplans** (Table 1 and Table 2) are read too and picked in the game.
- `data/aos/battlepack.ts` `parseBattlepack(html)`: every block the page labels "Battle tactics card…"
  or "Battleplan…" (no names in code): a card's set-up text, its granted abilities, and the 3 tactics
  (tier, name, text, VP); a plan's twist and scoring text, its abilities apart, and the map image URL
  (online only; the relay returns text, so no offline maps). `latestHandbookPage` picks the newest
  `general-s-handbook-YYYY-YY` the core rules page links to, so a new season is picked up by itself.
  Gotcha: a section title uses the same `h2_ArmyOfRenown` div with no `<h3>` after it, so the label
  pattern is `[^<]*` or it swallows card 1. Kept as the synced setting `aos.battlepack`, read on every
  AoS faction install/Update (`install.ts`, after the core rules) and by a "Read them from Wahapedia"
  button in the builder and the game (`loadBattlepack`).
- Builder: `AosList.tacticsCards` (ids = page anchors), a checklist capped at 2, each card foldable; a
  card the pack lost (new season) is flagged with "Take off". Game: new **Plan** tab
  (`screens/AosBattlepack.tsx` shared parts): VP for both sides (`AosGame.victoryPoints`), the
  battleplan select grouped by table, and the two cards with "Completed (+N VP)" on the next tier.
  `aos/tactics.ts` (tested) enforces Affray › Strike › Domination, one per card per turn, only in your
  turn, and none in the turn you **seized the initiative**: `advance` sets `seizedRound` when you go
  second and then choose to go first, unless the opponent leads by 11+. Back a phase undoes it.
  Undo takes back a completion and its VP. The game copies the list's cards at start (`tacticsCards`).
- Live test `battlepack.live.test.ts`: `WH40K_AOS` dir with `general-s-handbook.html` and
  `core-rules.html` saved from the site. All 7 cards and 12 plans pass.
- Walked through in the in-app browser at 390 and 1280 px against `wrangler dev --local --persist-to
  <scratchpad>` (keeps `.wrangler` out of the tree) with `VITE_SERVER_URL`, real relay: DoK install
  read the battlepack and the warscroll page points (Witch Aelves 110, Sisters 100); picked 2 cards (the
  rest disabled); the game's Plan tab blocked tactics in Bob's turn, completed an Affray (+5), blocked
  the second tier that turn, blocked both after "I go first" from second, and Back restored it.
- Not done: the opponent's battle tactics (only their VP is kept); battleplan maps offline; the list
  view and the JSON share don't print the cards yet.
