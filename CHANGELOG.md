# Changelog

## Unreleased

### Added

- Tokens left before compaction, the number Gentle Shell 5.1 shows as `N to compact` in the status bar Fisi Dock replaces: the `context` row reads `6% · 172k to compact` (muted, amber at 20% of the window or less, red at 0) with a mark on the meter where compaction starts, or `compact off` when auto-compaction is disabled; the narrow top row adds ` · 172k` after the percent. Worked out from Pi's settings the way Gentle Shell does.
- Live subagent progress from Gentle Shell 5.0's agents service: a line under each running or waiting agent with the tool it runs, its turns, tokens and cost (`↳ edit · 9 turns · 61k · $0.31`), its tool calls in `/dock`, and the agents' total cost on the section's top rule. Fisi Dock only reads the service.
- Gentle Shell 5.1's Controlled Engineering on the profile row: `claude · controlled` (`· ctrl` when short).

### Changed

- Tested with Gentle Shell 5.1.0.
- The profile row updates as soon as the profile changes, through Gentle Shell 5.1's profile observers.

### Fixed

- In Gentle Shell 5.1's follow mode (`GENTLE_PI_PROFILE_FOLLOW=1`) the profile row no longer shows the profile recorded at startup, which Gentle Shell ignores there; only a profile chosen for this session shows.

## 0.6.0

### Added

- A `sessions` section in the side panel, under `agents`: one short row per other live Gentle Shell session with unfinished agents (read from Gentle Shell 4.9's presence headers every ~5 s), with a glyph, its name and its counts (`⠹2 ○1 !1`); an amber `!` and the highlight when one of its agents waits for you. At most 3 rows, then `+N more  /dock all`; `/dock` lists them all. It is the first section to step aside on short screens, and one more section in `/fisi-dock settings` (`8 of 8`); a look saved before it gets it right after `agents`. The settings menu keeps room for its longest list, so with the eighth section its preview sits one row lower on every screen. The narrow agents card adds a row for each session with a waiting agent, with its waiting time.

### Changed

- Tested with Gentle Shell 4.9.0.

### Fixed

- Subagent rows read Gentle Shell 4.9's presence activity files up to its 16 MiB limit (8 MiB before), and no longer take a stale file when Gentle Shell marks the session's activity too large to publish.
- The welcome card finds Gentle Shell's version when the agent home is reached through a link: Gentle Shell 4.9 records it under the home's real path.

## 0.5.2

### Changed

- Tested with Gentle Shell 4.8.0.

### Fixed

- A newer Fisi Dock taking over an older one keeps Gentle Shell's original part, so turning the dock off gives it back.
- Repository names and changed paths with terminal control sequences are drawn without them in the heads-up and the changes list.
- The state file is replaced in one step, so a failed write keeps the previous settings; `/fisi-dock on` that cannot save still gives the theme in use back on `off`. A symlinked state file keeps its link and its mode, and two saves in the same millisecond no longer get in each other's way.
- CI keeps two workflows apart when their cleaned names match, and a detached HEAD clears the previous branch's runs and stops polling them. A `gh` too old to know a workflow's id still shows CI.
- Agent start times are forgotten with the agent list, a continued agent's clock restarts, a refused continuation is rolled back, and a waiting agent's time keeps ticking in the narrow agents card.
- Todo progress counts no longer keep stale numbers.
- The heads-up re-checks a branch's merge verdict when the default branch moves to a new commit with the same tree, and does not list the current worktree as another one when Pi starts from a link to it.
- An MCP tool counts for one server only, by its declared namespace, then the longest matching `mcp__<server>` prefix.
- The settings menu keeps the selected row visible on short screens.
- The branch row keeps its `↑N` when the heads-up section is hidden.
- Clicks on the rows above the prompt box reach Gentle Shell at the right column, and the box comes back when a label that did not fit gets shorter.
- Wide symbols such as `⌚` take two columns, and a combining mark stays with its base character when a line is cut.

## 0.5.1

### Fixed

- The heads-up no longer counts a local branch already merged by squash or rebase as `branch not merged`: `git branch --no-merged` still lists it, so Fisi Dock now drops each listed branch whose merge into the default branch would leave it unchanged (`git merge-tree --write-tree`, git 2.38+; at most 20 branches per read). A branch with real changes, a conflicting one, or one git cannot check stays listed. Each answer is remembered per branch tip until that branch or the default branch changes, so the idle re-reads every 10 s do not run `git merge-tree` again.

## 0.5.0

### Added

- The welcome card names Fisi Dock's version after the brand, muted: `with Fisi Dock 0.5.0`, read from its `package.json`. It drops before the brand when the title is short.
- The side panel's session section ends with a `skills` row: how many skills Pi loaded and how many per scope, `skills   ▸ 25 loaded · 16 package · 9 user`, each count in its scope's color (package lilac, user blue, project green); a muted `skills   none loaded` when there are none. The counts are Pi's own (`pi.getCommands()`), re-read at session start, after each turn and on a model change, so they can differ from Gentle Shell's `Skill registry refreshed` notice.
- `/skills`, or `ctrl+alt+s`, unfolds that row in the rail: the skill names grouped by scope, wrapped under each other; `/dock` shows one row per skill with what it does, so a skill can be found by its description. `/skills` or `ctrl+alt+s` again folds it.
- Under the `skills` row a muted line says how to unfold it, `ctrl+alt+s or /skills to unfold` (`to fold` while unfolded), so the shortcut can be found where it is used, at any panel width.

## 0.4.1

### Changed

- Tested with Gentle Shell 4.7.0.
- Drawing the side panel takes less than half the time, which matters while a request runs and the rail repaints about 25 times a second: a rail draw of a busy session went from 2.9 ms to 1.1 ms, a short-screen one from 5.5 ms to 1.8 ms and `/dock` from 3.7 ms to 1.5 ms (`npm run bench`, best of three runs, Node 24 on Windows). What the panel draws is unchanged.
- The side panel's `agents` section and `/dock` show each running or waiting agent's time, `m:ss`, before its model label, ticking each second like the narrow-screen agents card (`0:42 opus · high`). Before, only the card showed it.
- A running subagent's row in `agents`, `/dock` and the agents card shows its model while it runs (`opus`), read from Gentle Shell's presence activity file about a second after the task starts; its effort joins once the task's result arrives (`opus · high`). Before, a task-mode subagent showed neither until it finished. The reload seed now also reads that file in the shape Gentle Shell 4.7.0 writes it.

## 0.4.0

### Added

- `/fisi-dock settings`: a look menu over the whole screen with the rail drawn under it as a live preview. ↑↓ (or k j) move between `logo`, `frames`, `colors`, `accent`, `divider`, `motion` and `sections`, ←→ (or h l, and Enter) change the value, Esc (or q) closes. Each change repaints the rail, `/dock`, the cards, the prompt box and your messages at once. The plain `/fisi-dock` picker offers `settings` after `on` and `off`, and `/fisi-dock ` suggests it.
- `logo`: `braille` (the wordmark as before), `text` (one bold `GENTLESHELL` row) or `none` (the panel starts at its first section).
- `frames`: `faded` (as before), `classic` (the flat gray boxes of 0.3.1) or `none` (each title on a fading rule, a blank row between sections; on short screens those blank rows go first). The prompt box and the box around your messages follow it too: `faded` fades their frame like the rail's, `classic` is their flat gray box as before, `none` keeps only their top line as a fading rule with the same labels (`you`, the working label, mode, model, effort, hints), no sides and no bottom rule.
- `colors`: `vivid` (as before) or `soft`, the pastel tones from before 0.3.0 on the panel titles and counters, the prompt labels and petal and `you`, with the new `Fisi-Dock-Soft` theme (the `Fisi-Dock` theme of 0.2.1). The menu switches between the two themes when it closes, only while one of them is in use; neither is ever remembered as your theme.
- `colors` `light`, for a light terminal background, with the new `Fisi-Dock-Light` theme (generated by `npm run build:themes` from `Fisi-Dock`, never remembered as your theme): everything Fisi Dock paints repaints for it, the rail, `/dock`, the narrow cards and strip, the prompt box and the line under it, your messages, the top row, the welcome card, the `loaded` box and the menu. Text turns dark, the frames and the divider fade toward the light background, muted and every section color read at least 4.5:1 on `#fafafa` (decorative frames keep the contrast they had on dark), and the highlight row is light. One light theme for every accent: the accent still paints Fisi Dock's own pink there, darkened for the light background. `vivid` and `soft` are unchanged.
- `accent`: `pink` (as before), `teal`, `lilac`, `amber` or `green`. Each comes as a full variant of the theme in vivid and in soft, `Fisi-Dock-Teal` and `Fisi-Dock-Teal-Soft` and so on (eight new themes, generated by `npm run build:themes` from the two pink ones, never remembered as your theme), and the panel's own pink follows it: the highlight bar and the active todo spinner, `you`, the prompt label wave and petal, the logo's SHELL and the menu. Section titles keep their colors and the permission mode stays red. The menu switches Pi's theme for a changed accent when it closes, like `colors`.
- `divider`: `medium` (as before), `off` (no divider line; its blank column stays so the panel does not move), `subtle` (dimmer) or `strong` (brighter). Only the rail's divider changes; the box frames keep their fade.
- `motion`: `on` (as before) or `off`: spinners, the ODD orb and its shine, the prompt label wave and petal stand still on one frame, and new rows appear at once without their entrance; every state keeps its glyph. The timers that only animate stop; data reads go on.
- `sections` (`7 of 7`): → or Enter opens a list of the rail sections, `heads-up`, `odd`, `rdd`, `ci`, `agents`, `todo` and `changes`, each `[x]` or `[ ]`; Space shows or hides one, Shift+↑↓ (or K / J) moves it, Esc goes back. A hidden section is not drawn on the rail or in `/dock`, even with data; the order applies to both, and `session` stays first. Short screens leave out the same sections in the same steps, wherever they are. The default is every section in today's order.
- The look is saved under `"look"` in `state.json` and survives restarts and `/fisi-dock on|off`: every write to the file now keeps the keys it does not set. The defaults are the look before, so nothing changes until you pick something.

### Changed

- The prompt box and your message boxes now fade their frame by default, like the rail's sections (the default `frames` is `faded`); `/fisi-dock settings` → `frames` → `classic` brings back their flat gray frame.
- Side rail (design sidebar-chrome/02): the section frames keep their boxes but fade, each edge a neutral gray brightest at its middle that sinks into the background at the corners; titles, counters and rows keep their colors. `/dock` draws the same frames; the narrow-screen todo and agents cards keep the flat gray frame.
- A divider line runs between the chat and the panel in the rail's first column, brightest halfway down and fading out at the top and bottom, with a blank column before the panel (the panel is two columns narrower than the rail). The rail fills the screen's rows so the divider spans them.
- The session section drops its group labels (`where ──`, `usage ──`, `connections ──`): project, context, profile, memory and mcp follow each other. On short screens the spacer rows between ODD steps and RDD reviews are now the first to go.

## 0.3.1

### Changed

- The clock wave on the prompt box's working label (`ODD checking…`) passes in its pastel tones again (pink `#f2a7c9` at the head, lilac `#c3a6ff` beside it): the vivid ones were too strong inside the box. The mode, its dot, the effort and the petal stay vivid.
- `you` on the top rule of your messages draws in vivid pink.
- The side panel's section titles and counters (rail, `/dock`, the narrow-screen todo and agents cards) are a little calmer: 75% of the way from their own color to the vivid one (`panelVivid`), so pink is `#f4549d` instead of `#f5388e`. The prompt labels and the theme stay fully vivid.

## 0.3.0

### Vivid labels

- The labels take the vividness of the cover title `#F43888`, each on its own hue: HSL saturation 90% and lightness 59%, lighter in steps of 0.01 (at most 0.80) only where a hue would read under 4.5:1 on the `#161616` background. One helper, `vivid` in `lib/palette.ts`.
- Panel section titles (`session`, `heads-up`, `ODD`, `RDD`, `CI`, `agents`, `todo`, `changes`) and the counters on their top rule (`3/7`, `on`, the agents card's count) draw vivid on the rail, in `/dock` and on the narrow-screen todo and agents cards. Frames stay gray, rows keep their colors, and gray counters (`1 to commit`, the CI sha, `off`) stay muted.
- On the prompt box, the permission mode and its dot (vivid red), the effort (vivid blue) and the clock wave on the working label (`ODD checking…`, vivid pink and lilac) draw vivid; the model stays muted. The line under the prompt paints the same labels, and the petal Fisi Dock turns with the wave takes the vivid theme tones, like the one Gentle Shell paints from the theme. Gentle Shell's own label and hint keep its colors; words, compaction and layout are unchanged.
- The `Fisi-Dock` theme's accents `pink`, `deepPink`, `teal`, `coral`, `amber`, `lilac`, `green`, `blue` and `red` take their vivid values (amber `#e0af68` -> `#f5a838`, blue `#7b9cff` -> `#4c76f6`, and the rest); neutrals and backgrounds stay.

## 0.2.1

### Project

- Published on npm: `gentle-shell install npm:fisi-dock`.
- `docs/screenshot.png`, a cover with the GENTLESHELL wordmark, the name and the ODD, agents and todo sections, set as the package's `pi.image` preview for the Pi package gallery. It stays in the repository and out of the npm package.
- The security policy says fixes reach `main` and the latest release.

## 0.2.0

### Start screen

- A welcome card replaces Gentle Shell's rose banner: `Gentle Shell <version>` with `with Fisi Dock`, `Ready in <project> on <branch>.`, the five commands to begin with (`/resume`, `/new`, `/changelog`, `/hotkeys`, `/quit`) and the alt+k tip. It shows only when Gentle Shell's `gentle:banner` command exists; without Gentle Shell, Pi keeps its own startup header and listing.
- Under the card, Pi's list of loaded skills, prompts and extensions is one `loaded` box in the card's frame: one row per kind with its count and as many names as fit, and `<key> lists them` on the bottom rule. The key is your real expand key: the one Pi's editor holds, else the `app.tools.expand` (or legacy `expandTools`) binding in Pi's `keybindings.json`, else Pi's default `ctrl+o`; a key unbound with `[]` drops the hint. Pressing it shows Pi's full listing.
- Pi's warnings (`[Skill warnings]`, `[Prompt conflicts]`, `[Extension issues]`, `[Theme conflicts]`) always print under the box. A Pi listing of a shape Fisi Dock does not recognize is left as it is.
- `/fisi-dock off` and session shutdown give Pi's own header and listing back.

### Session section

- Grouped (design session-section/02): `where ──`, `usage ──` and `connections ──` labels instead of a flat list, with one key column. On short screens the three labels are the first rows to go.
- The context meter and its `5% · 53.5k/1M` readout share a row (the readout moves under the bar on a 34-column rail); filled cells in the state color, empty ones a thin faint `─`. The cost sits flush right on the `profile` row.
- New `memory` row for Engram (gentle-engram's `mem_*` tools, not MCP): `○ not installed`, `● connected · N saved` from this session's successful `mem_save` calls, or `✗ unreachable` after a failed `mem_*` call until the next one succeeds. Nothing is spawned.
- MCP servers get one row each (`● connected`, `◌ connecting`, `✗ failed`); no MCP config says `mcp none configured`.
- Many MCP servers: the rail shows at most 4 `mcp` rows. With 5 or more, 3 servers keep a row (failed first, then connecting, then connected, config order within each) and the fourth sums up the rest: `+7 more · 2 connecting · 5 connected`, the counts dropping from the right on a narrow rail. `/dock` still lists every server.

### Prompt box on narrow screens

- The labels compact instead of vanishing: tight separators (`● SUPER-YOLO opus-5.5·high`), then no effort (`● SUPER-YOLO opus-5.5`), then the mode alone (the model alone in normal mode), each tried beside Gentle Shell's hint first. Working at 40 columns reads `╭─ ✿ working… ─ ● SUPER-YOLO opus-5.5 ─╮`. The line under the prompt compacts the same way before it is cut.
- On a phone, idle, the mode, model and effort stay: too tight for them beside `waiting for input`, the rule drops the label's words and keeps the petal (`╭─ ✿ ──── ● SUPER-YOLO  opus-5.5 · high ─╮`).
- The idle label is told by how Gentle Shell paints it (whole; not the working scan, `queued`, an ODD phase or the `↑ 3 more` scroll indicator), not by the words `waiting for input`, so a translated, custom or clipped idle label (`waiting for i…`) gets the same rule.

### Wordmark

- The rail logo reads GENTLESHELL, joined, GENTLE gray and SHELL in Gentle Shell's Gentleman-Sexy pink (#F43888), drawn in braille dots (gray fade, Sexy pink to its deep pink #BF0F50). The 55-column rail gets the wide 51-column mark; the official 47-column rail gets the 45-column compact one (the same G, N and L, a narrower E, T, S and H), centered with one blank column on each side. Narrower rails show one bold text row, letters spaced (`G E N T L E S H E L L`) down to 21 columns and joined below.

### Fixes

- The first start applies the `Fisi-Dock` theme once and remembers yours first, so `/fisi-dock off` gives back exactly the theme you had instead of `Gentleman-Cute`: `Fisi Dock applied its theme · /fisi-dock off puts your theme dark back`. Installs from before get it once on their next start; later starts keep any theme picked in `/settings`. The state file records it as `"themeApplied": true`. Skipped while off, in delegated child sessions, when Pi lacks the theme or cannot set it (tried again next start), and when the state file cannot be written.
- On Gentle Shell builds that card rail parts (its `main` branch, transparent surface) the panel no longer loses its right border to a `…`.

### Tests and CI

- `tests/configs.test.ts`: simulated user configurations (another language, no Engram, ten MCP servers, Vim on, a 30-column screen, a remapped or unbound expand key, all at once, and no Gentle Shell) drive the extension end to end, and every surface is checked at every width from 0 to 140.
- The Gentle Shell key check finds the package Gentle Shell itself loads (the one its launcher injects, else the `gentle-shell` launcher's own on PATH, pnpm included) before the global npm root, preferring the version provisioned in `~/.gentle-shell/config.json`. It no longer skips on a pnpm install, and still skips with no Gentle Shell (CI).
- CI runs `npm ci` before the tests, so they get Pi's real TUI classes and source.

### Project

- Contributing guide, security policy, issue forms for bugs and ideas, and a pull request template.

## 0.1.0

First release.

- Side panel in Gentle Shell's fullscreen rail: `session` (project, branch, context, model profile, cost, MCP servers), `heads-up`, `ODD`, `RDD`, `CI`, `agents`, `todo` and `changes`, with short-screen shapes.
- Prompt box with the working label, permission mode, model and effort on its border.
- Narrow screens: top row, strip, agents and todo cards; `/dock` for the whole panel.
- `/fisi-dock on` | `off`, remembered across restarts; off puts your previous theme back.
- `Fisi-Dock` theme.
- Tested with Gentle Shell 4.6.0.
