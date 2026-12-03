# wh40k-helper — agent briefing

Private, offline-first PWA for playing Warhammer 40,000 11th Edition. One user (the owner),
never published, no backend, no accounts, no telemetry.

**Read these two files before doing anything:**

1. [docs/spec.md](docs/spec.md) — the full specification (v0.6) and the ground-truth Phase 0
   source verification in Appendix A. This is the contract; do not re-derive it.
2. [docs/PROGRESS.md](docs/PROGRESS.md) — what is built, what was learned the hard way, and what
   is next. **Update it at the end of every working session** so the next agent can continue.

**Current state (2026-09-14):** All six phases are built, plus the owner's feedback
round: role-grouped list builder with stats on every card, caps enforced in the unit editor
(evaluator `headroom`), detachment rules shown on the units they name, stat strips and a
Battle-shock step at the table, the 11e CP rule (both players gain 1 CP every Command phase), and
stratagems imported from Wahapedia's export (Dexie v8) into a per-phase panel. Since 2026-09-14 an
army may take **several detachments**, up to the Detachment Points budget the game system sets from
the battle size (never hard-coded — see the journal), and **Necrons** is a second fixture faction
the live suites run against automatically. The editor round of the same day added: attachment kinds
read from the association's own label (Leader / Support / whatever a codex invents — Necrons have
"Retainers"), units numbered per datasheet and renamable, an attach control that shows what a target
already holds plus a Detach button, an add-unit picker that stays open with running counts, a
**Reinforced** toggle that fills every model group (`roster/size.ts` — a mob is two groups, and
stopping at 19 of 20 models loses the data's bigger weapon allowance), and compulsory loadout groups
that can no longer be emptied. Everything was
walked through in headless Chrome on the real catalogue (recipe in the journal). The owner has
checked the app on the phone. **2026-09-15:** a faction state now ends when the rules say
(`play/duration.ts`; where a rule states no duration the grant control asks once) and comes off an
army in one tap; profiles are classified by their **characteristics**, not by the name of their
type, so psychic abilities and anything else a codex invents are no longer dropped
(`data/bsdata/profiles.ts`, `PARSER_VERSION` 6); compulsory wargear reads as "included" and a
one-of-N group reads as a choice instead of a row of steppers (`roster/compulsory.ts` — the data
writes a settled loadout both ways, 374 entries and 45 groups on the fixtures), and a weapon's
firing modes are folded into one weapon with one count, in the builder, at the table and in the
datasheet browser alike (the sources spell the mode marker three different ways — see
`play/weapons.ts` and the live test beside it). A faction **state belongs to the whole unit**: a
mob that is riled up takes its Leader and Support characters with it, one expiry for all. The list
builder warns when a unit is not one of the sizes its datasheet is priced at; Play Mode has
next/previous **turn** buttons, per-unit **situation toggles** that make conditional rules live
(`play/situations.ts` — only the situations that unit's rules react to are offered), and every
reminder can be expanded to the whole rule. Casualties are taken per model type on the unit sheet
(the weapons table follows them, and a wiped group stays listed so it can be healed back), and each
weapon has a `used?` tick that clears with the turn. A **Stratagem can be used on a unit** and a
reminder **put into effect** on one (`GameUnit.inEffect`): the rule's own text is read like any
other, so the stat strip, the weapons table and the card follow, and it lapses at the moment its
words name. The stratagem export bolds with `__`, addresses "your unit", and writes roll modifiers
("+1 to hit rolls"), which are their own kind of modifier and *also* shown on the BS/WS cell
(`skillMods` — better is lower, clamped to 2+…6+). "If you do" stays a condition; putting the rule
into effect is what settles it. **2026-09-15, later:** the game screen is
**five tabs** (Turn / Cues / Mission / Strats / Army) under a sticky strip that always shows the
round and phase with Next, reminders are **grouped by rule** with a tick per unit
(`reminders/derive.ts` `groupByRule`), stratagem rows fold to one line, roster cards have one
corner "⋯" for attach / Warlord / Remove, and wargear the datasheet settles is stated in one line
in the unit editor — all measured before and after in headless Chrome at 390 px (heights in the
journal). **2026-10-20:** after a month unused the browser evicted all
data (lists and faction) — the app had never asked for persistent storage. It now does at every
start (`data/persist.ts`), and Settings → Backup saves/restores everything the owner made as one
file (`data/backup.ts`); see the journal. **2026-11-03:** an ability the data hides unless the army
holds a detachment (extra psychic powers, a Deep Strike) carries `Ability.onlyWith`, and every
army-aware screen filters through `roster/armyAbilities.ts`. The same day, a four-agent audit
found ~18 app bugs and they were all fixed (journal: "Done 2026-11-03 - the audit fixed"). The main
changes: rules are scoped clause by clause whatever the keyword spelling; an attached unit is one unit
at the table (`play/attached.ts`); points come from the manual's bands (`roster/pricing.ts`);
`PARSER_VERSION` is 9. **2026-11-24:** BSData's 40k repos are gone from GitHub, so installing a
faction no longer works; installed ones keep working, and the owner wants no new source ("no need").
The data is archived outside the repo at `/home/viktor/wh40k-data-archive/` (fixtures come from
there). The same day: bold move and shooting types ("pulse jet move") open their definition, read
from the stratagem export (`stratagems/terms.ts`, `screens/Terms.tsx`). There is also a **Collection
tab** (planned / bought / assembled / painted models per datasheet with points, Dexie v10, in the backup) that
the add-unit picker can filter by. **2026-11-27:** the app needs a **log-in** (owner: "for fear of
bots"). The owner's **server** is a Cloudflare Worker + D1 (`worker/`, deployed at
`https://wh40k-helper-server.wh40k-relay-5058a9.workers.dev`). It holds the accounts (the first is
the admin; later ones need a one-time invitation code from Settings → Account), saves each person's
records automatically (`sync/engine.ts`, `sync/records.ts`), and relays Wahapedia for signed-in users.
The gist sync and the passphrase relay of the same day are gone. Price-list points
keep an enhancement's cost on top (`unitEnhancementPoints`). **2026-12-01:** points come from **Wahapedia's export** (Data → Points → Update
points, through the server relay); the table is a synced setting `points.<faction>`, so every device
of the account uses the same points (`data/wahapedia/points.ts`, `data/sharedPoints.ts`). **2026-12-03:**
**Age of Sigmar** stage 1 (of 3: browse+collect, list builder, play with buffs): AoS factions come
from Wahapedia's AoS export (`data/aos/`), shared to every device as the synced setting
`aos.faction.<id>`; a warscroll is a `Datasheet` with `parsed.game === 'aos'`, labelled through
`data/games.ts`. 40k-only screens (reminders, BSData reparse, the points update) skip AoS. Stage 2 (same day): the AoS
list builder (`aos/army.ts` rules from Army Composition 2026-27, `screens/AosListEditor.tsx`); AoS lists
live in the `rosters` table with `game: 'aos'` and 40k's `listRosters` skips them. Stage 3 (same day): AoS
play (`aos/effects.ts` reads buff wording into the 40k `StatMod`s, `aos/game.ts` turns/expiry/views,
`screens/AosGame.tsx`); AoS games live in the `games` table with `game: 'aos'`. Still open: a real game to tune the reminder defaults, and which factions come next. Leftovers are in the journal's "Next". `PARSER_VERSION` in `src/data/bsdata/parse.ts` must
be bumped whenever the parsed model changes — installed catalogues re-parse themselves from stored
raw text at start. Real-catalogue tests: `WH40K_FIXTURES=<dir>` with `gs.json` plus either one
faction flat (catalogue `.json`, its `.yaml`, libraries as `lib-*.json`) or a subdirectory per
faction sharing that `gs.json` — the live suites run over every faction they find, which is how a
second faction keeps catching single-codex assumptions (see `test/fixtures.ts`).

## Hard rules

- **No game data in this repo, ever.** Not unit names, ability text, points, or catalogues. The
  app downloads everything to the device at runtime. `npm run check:data` enforces this in CI —
  it matches source-format *markers*, never GW content. Scratch downloads go in the scratchpad
  directory, never in the working tree. **Two owner-approved exceptions (2026-09-13):** the
  deployed build ships the Chapter Approved mission deck and Wahapedia's stratagem export. The
  deploy workflow fetches both into `public/` (`missions-ca-2026-27.html`,
  `stratagems-wahapedia.csv` — git-ignored, exist only in a build) and the app imports them on
  first start. The files themselves are still never committed; the guard exempts exactly those
  two paths under `dist/`.
- **Nothing may be Ork-specific.** Orks are the v1 test faction; adding a faction must be a data
  install, not a code change. No faction names in code, no special-cased branches.
- **Offline-first, with an account (owner's decision 2026-11-27).** Everything works offline once a
  device has logged in. The network calls are the data updates on the Data screen, the Wahapedia relay,
  and **automatic saving** to the owner's server (`worker/`, `sync/engine.ts`), which runs a moment after
  each change and whenever the device comes back online. No other background traffic, no telemetry.
- **PC and phone are both first-class.** Lists are built at a PC and played from the phone; keep
  the content column readable at 1280 px wide as well as at 390 px.
- **IndexedDB for all primary state** (via Dexie). `localStorage` is never used for real data.
- **Mobile-first.** Portrait ~360–430px, 44px touch targets, 16px body floor, dark by default,
  colour never the only carrier of meaning.

## Commands

```sh
npm run dev        # http://localhost:5173/wh40k-helper/
npm run dev:host   # reachable from the owner's phone on the same Wi-Fi
npm run build      # tsc -b && vite build
npm run typecheck
npm run check:data # the no-game-data guard CI also runs
```

Node 24 is pinned in `.nvmrc`. The Claude Code Bash tool starts a non-interactive shell that does
**not** read the profile, so prefix commands with `source ~/.bashrc` to get Node 24 instead of the
stale machine-wide Node 18. Every Bash call prints a red fnm banner ("We can't find the necessary
environment variables…"); it is noise. Heredocs and inline multi-line scripts fail silently in
that shell — write files with the Write/Edit tools and commit with `git commit -F <file>`.

Real-catalogue tests: `WH40K_FIXTURES=C:/path/with/gs.json npm test` (Windows-style path; the
fixtures live in the scratchpad, never in the tree). The directory holds one faction flat, or a
subdirectory per faction beside the shared `gs.json`; every faction found is run.

## Deploying

Push to `main` → GitHub Actions builds and deploys to
https://palviktortamas.github.io/wh40k-helper/ in about a minute. The service worker uses
`registerType: 'prompt'`, so the installed app shows a "new version available" toast rather than
reloading mid-game.
