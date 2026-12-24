# StratiGraph redesign prompt

[StratiGraph](../../README.md) / [Desktop interface](../UI_UX.md)

Paste everything below the line into a new Claude Code session opened in this repository. The facts in it were checked on 2026-12-25 at commit `b81a140`.

---

Redesign the UI/UX of StratiGraph so it looks and feels clearly better on every screen, for every type of user. Work in this order: study the project, ask me questions, show me previews, get my approval, then build. Do not change any app code before I approve the plan.

StratiGraph is a local Windows desktop app for understanding unfamiliar code. The one flow that must feel great: **find a symbol → read its exact source → see what depends on it → trust the evidence.** Judge every design choice by whether it makes that flow faster or clearer.

## 1. Study the project first

If `docs/design/PROGRESS.md` exists, read it and continue from there. Otherwise read, in this order:

- `AGENTS.md` (the rules; there is no CLAUDE.md), `docs/UI_UX.md`, `docs/WORKBENCH_PLAN.md`, `docs/PRIVACY.md`, and the users table and FR-34 to FR-39 in `PRD.md`.
- `docs/WORKBENCH_RESULTS.md` for what was already tested and what is still open.
- `src/main.tsx` (app shell, Overview, Explorer, Settings), the other screens in `src/`, and all the CSS files.

Check git status and the current branch. If I have uncommitted work, tell me and ask. Never discard it.

### Facts to start from

Recheck anything you rely on. The code wins if it disagrees.

| Topic | What is there |
|---|---|
| Stack | Tauri 2, React 19, TypeScript, Vite, plain CSS. No router, CSS framework or component library. Icons are `lucide-react`. Graph layout is `d3-force` in a worker. Charts are hand-written SVG and HTML in `src/charts.tsx`. |
| Engine | Rust in `engine/` and `src-tauri/`. The UI calls it through one `request` command, using `api()` in `src/main.tsx`. |
| Screens | Overview, Explorer, Wiki, Architecture, Analysis, Impact, Evolution, Metrics, Investigations, ML Lab, Settings, and the welcome screen. |
| Wiki tabs | Repository guide, Reference, Types, Sequence, Walkthrough, plus the "Ask the wiki" panel with the Gemini approval step. |
| Dialogs | Track GitHub repository, source evidence (`structure.tsx`), indexed source (`evolution.tsx`), walkthrough export, edit investigation, delete investigation, remove model. File pickers are native Windows ones. |
| Charts | Language donut, scan outcome bars, graph timing line, ranked bars, hotspot treemap, revision trend line, dependency graph, note graph, walkthrough map. |
| Style | Colors are CSS variables in `src/style.css`, light by default with a dark theme. Font is Segoe UI, code is Consolas. |
| Window | Opens at 1190 × 780, minimum 760 × 520. Large Windows text size shrinks the real viewport further: 204% gave 373 × 255 CSS pixels. |
| Users | Developer, maintainer, team reviewer, researcher, student. There are no accounts or roles. |
| Tests | Vitest covers only layout, source spans and syntax. Nothing tests the screens, so you must check them by hand. |

### Problems already seen

Confirm these in the running app, then add your own.

- **Navigation:** eleven equal items in one row. They wrap to two rows at 760 px, and at 320 px to five rows that scroll inside themselves.
- **Explorer in small windows:** at 760 × 520 only one result and about seven lines of code fit. At 320 px the page buttons overlap the file name and the code disappears.
- **Emphasis:** almost everything is pink, so color says little. "Rescan" is the loudest button on every screen, although it is rarely the next step.
- **Architecture:** the repository graph opens as unnamed dots, many of them unconnected. You can't tell which file is which without clicking or hovering.
- **Analysis:** on this repository it lists 8,413 findings as large, nearly identical cards, with fewer than two visible at a time. Nothing helps people see what matters.
- **Wiki:** file names in the side list are cut off so neighbors look alike, and every reference is its own boxed button.
- **Empty screens:** Impact and Investigations open mostly blank, with little help on what to do first.
- **Wording:** raw engine errors such as ``invalid args `action` `` reach the user. The status bar says "SQLite". Terms like "provider path" and "sites" are not explained.
- **Field borders:** contrast is about 1.7:1 to 2.1:1 in both themes. WCAG asks for 3:1 where the border is what identifies the control.
- **Chart colors:** the five category colors fail the `dataviz` color check in both themes. Pink and teal next to each other are nearly the same for people with red-green color blindness (ΔE 0.8, target 8).
- **Hidden values:** charts show exact values through browser `title` tooltips, which keyboard users can't reach.
- **Type:** many hard-coded sizes between 11 and 13 px, and disclosure labels switch to a code font.

Then tell me in a few simple lines: what the app is, who uses it, its main screens, and the biggest design problems, ranked.

## 2. Run the real app safely

The app only works inside its Tauri window. In a normal browser at `localhost:1420` every engine call fails, so don't judge the design from there.

My real indexes, notes and GitHub tracking live in `%LOCALAPPDATA%\app.stratigraph.desktop`. **Never open, scan, change or delete that data, and never start the normal app or `npm run tauri dev` without the test identifier below.** Changing the `LOCALAPPDATA` variable protects only the CLI, not the desktop app.

1. In your scratch folder, create `iso.json` with `{"identifier":"app.stratigraph.design"}`. This gives the test app its own data folder.
2. Make test projects in the scratch folder: a `git clone` of this repository (real files and history), a tiny Rust project, an empty folder, and one with very long paths, non-English names and a syntax error.
3. Build with a separate target folder. The shared `target/debug` can link an outdated engine, and then Architecture and Metrics fail with "unknown field".

```powershell
$env:CARGO_TARGET_DIR = "$scratch\target"
npm.cmd run tauri build -- --debug --no-bundle --config "$scratch\iso.json"
```

4. Start it with a test project and a debug port, then control it over the Chrome DevTools Protocol. Node 24 has `fetch` and `WebSocket` built in, so this needs no new package.

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9333"
$app = Start-Process "$scratch\target\debug\stratigraph.exe" "`"$scratch\fixture`"" -PassThru
```

- Wait until the page at `http://127.0.0.1:9333/json` has loaded `http://tauri.localhost/`. Use `Emulation.setDeviceMetricsOverride` for sizes and `Page.captureScreenshot` for pictures.
- Rebuild after each UI change, because this build has the frontend inside it. The first build takes about 3 minutes and later ones about 30 seconds.
- To fill every screen: scan, index two commits in Evolution, save two linked investigations, and open both graph modes. Otherwise Metrics trends, comparisons and graph timings stay empty.
- Stop only the process you started (`$app.Id`). Use only synthetic projects or this repository in screenshots.
- Don't use a GitHub token. Windows Credential Manager is shared with my real app. Don't send a Gemini request; test that flow up to the preview, then discard it.

## 3. Ask me questions

Use the question tool with clear choices, up to 4 questions at a time. Put your recommendation first and explain each choice in simple words. Skip anything already answered here or in the docs. Ask follow-ups if my answers are unclear or conflict.

**Round 1: the goal**
- What is the main reason for the redesign?
- Which user comes first? Suggest the developer tracing a symbol.
- Which screens matter most, and is any off limits? Suggest Explorer, Architecture, Overview and Wiki.
- StratiGraph runs only on Windows desktop. Should "phone and tablet" mean small windows and large text (recommended), or do I also want phone and tablet layouts for a possible future version?

**Round 2: the look**
- The project docs require "pink claymorphism". Keep it but refine it, keep pink only as an accent on calmer neutral surfaces (recommended), or replace it?
- How far should it go: a light polish, a clear upgrade, or a completely new look?
- Which moods should the previews explore? Suggest 3 or 4 that suit reading code for hours.
- Are the name, logo and icon final? The PRD calls the name proposed.

**Round 3: the details**
- What do I like now and want to keep? I may paste screenshots.
- What should it never look like? Are there apps I like?
- How dense should it be: compact like a code editor, roomy, or a setting?
- Which extras do I want: new fonts, richer motion, illustrations, a command palette, resizable panels? Both themes stay either way.

**Round 4: the limits**
- May the navigation change, for example a grouped side rail in place of eleven tabs? May screens be merged or renamed?
- May steps or page layouts change, or only the look?
- May the engine or its commands change? Assume no.
- Which numbers matter most, and what should they help people decide?

Packages: assume none may be added unless I say so. Branch name: use `design_prototype` unless I give another.

After the last round, repeat my answers as a short list and let me correct them.

## 4. Write down the decisions

Create these in `docs/design/`, in plain and simple English, and commit them with the work:

- **DECISIONS.md:** every decision, the reason and who made it. Never mark something as my decision unless I said it.
- **PROGRESS.md:** current stage, branches, test results, problems, next step, and how to run the app. Update it after every branch and before every stop, so a new session can continue.
- **SCREENS.md:** every screen, tab, dialog, exported file and state, with who uses it, its branch and whether it's checked. States include no project, first scan, rescan, cancelled, failed, no matches, changed source, unavailable value and limited coverage.
- **CHARTS.md:** each chart and graph, the question it answers, where its data comes from, its current form and the form you recommend.

`docs/UI_UX.md` stays the official interface guide. When a decision replaces something in it, such as the pink claymorphism section, update it in the same branch, along with any mention in `docs/WORKBENCH_PLAN.md` and `tasks/phase_tasks.md`. Keep requirement and task IDs. Don't ask me again about anything written down.

## 5. Use my skills and do research

First check which skills are installed. Load each one when you reach its step. Skip one only if it doesn't fit or isn't installed, and tell me why. If two skills repeat a step, do it once. If they disagree, follow my answers, then `AGENTS.md` and the project docs, then `dataviz` for charts and `impeccable` for everything else.

1. `impeccable` (init, document): record the product and its current style in `PRODUCT.md` and `DESIGN.md`. Use its **Operate** mode: this is a work tool, not a marketing page.
2. `design-critique`, `accessibility-review`, `impeccable` (critique, audit): review the running app, not only the code. `accessibility-review` covers WCAG 2.1, so check the new 2.2 rules yourself: target size, focus not hidden, and dragging alternatives.
3. Research, then `impeccable` (shape) and `frontend-design`: plan the new directions.
4. `design-system` and `impeccable` (extract): colors, type, spacing, shared components and all their states, before any screens.
5. `dataviz`: load it BEFORE making any chart, number card or chart color. Run its color check for both themes on the real panel colors.
6. `data:data-visualization` and `data:validate-data`: only for advice on chart choice and for checking numbers. Build charts in the existing React and SVG code, not Python.
7. `impeccable` (layout, typeset, colorize, distill, bolder or quieter where needed): redesign the screens.
8. `ux-copy` and `impeccable` (clarify, onboard, harden): labels, errors, and empty and loading states.
9. `impeccable` (adapt, animate, delight): small windows, large text, and useful motion.
10. `impeccable` (optimize, polish), then `accessibility-review` again: final pass.
11. `simplify` and `code-review`: clean up and check the code.

Use Figma only if it's connected; don't wait for it.

**Research.** Look at current official docs and screenshots before drawing directions. Learn how they solve a problem; don't copy their look. Save what you learned, with links, in DECISIONS.md. Start here:

| Question | Look at |
|---|---|
| How do people move between a map and its source? | [Sourcetrail](https://github.com/CoatiSoftware/Sourcetrail): one symbol in the center, its direct links around it, code beside it |
| How should eleven destinations be organized? | [Windows navigation guidance](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview): a side pane suits 5 to 10 items, a top bar suits 5 or fewer |
| How should panels relate? | [Dev tool layout rule](https://evilmartians.com/chronicles/devtool-layout-rule): left controls right, top controls bottom |
| How should tabs, side panels and tables behave? | [Dev tool UI patterns](https://evilmartians.com/chronicles/keep-it-together-5-essential-design-patterns-for-dev-tool-uis) |
| How should search, hotspots and dependencies read? | The Sourcegraph, CodeScene and Understand links in `docs/WORKBENCH_PLAN.md` |
| What are the exact accessibility rules? | [Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) |

The ChatGPT "visual references brief" linked in the docs refuses access. Don't spend time on it; ask me for screenshots if you need them. Never put my code, paths or project data into a search or an online tool.

## 6. Show me before building

- Take "before" screenshots of every screen, dialog and main state, in both themes, at 1190 × 780 and 760 × 520. Keep screenshots and previews out of git.
- Show me the main problems, ranked, with screenshots.
- Show me 3 clearly different directions as real rendered previews. Use Explorer with a symbol selected, Architecture, Overview or Metrics, and one hard state such as a failed scan. Show both themes, at 1190 × 780 and 760 × 520.
- Each direction needs its own colors, fonts, corners, depth and navigation idea, within my answers. Fill them with real results from the test project, never invented ones.
- Say which one you recommend and why. I may mix parts of them.
- STOP and wait for me to pick.
- Then give me a short plan of the branches and what each one changes. Make sure every item in SCREENS.md belongs to a branch. STOP and wait for my approval.
- After that, keep going without asking about small things. Record your choices in DECISIONS.md.

## 7. Design rules

**Look**
- Every screen should feel like one product: same type, spacing, buttons, fields, tables, charts and messages.
- Source code and evidence are the heroes. Everything around them stays quiet. One clear main action per screen.
- Avoid the generic AI look: purple gradients, glowing effects, glass cards, identical card grids and decorative icons everywhere.
- Use a small set of text sizes and spacing values. Size text in `rem` so it follows Windows text size. Keep all colors, including the chart and heat colors now inside `charts.css` and `metrics.css`, in one shared place with a value for each theme.
- Fonts must be free, open-license and bundled with the app. The app's security policy blocks outside fonts, images and scripts; don't loosen it.

**Evidence (never break these)**
- Keep the repository, snapshot and scan status visible on every screen.
- Observed, derived, inferred, predicted and unresolved results must look different, with words and not only color. Keep static dependencies, historical co-change and model rankings separate.
- "Unavailable" must never look like 0. Always show limited coverage and cut-off results.
- Never highlight source that changed since the scan. Show the warning instead.
- Don't add health scores, invented percentages, placeholder charts or fake graphs.
- The Gemini approval step must keep showing the destination and exact payload before sending. Don't make "send" easier to press by accident.

**Keep working**
- Keep all features, calculations, limits and engine commands unless I approved a change. Keep the app fully offline.
- Keep what already works: the skip link, focus moving to the new screen's heading, focus returning after a dialog closes, screen reader announcements, keyboard control of the graph, lists that mirror the graph and charts, and high-contrast mode support.
- Keep the code viewer fast on large files. It draws only visible lines and relies on a fixed 23 px line height in both `main.tsx` and `style.css`; change them together.

**Accessibility**
- Meet WCAG 2.2 AA in both themes: readable contrast, visible field borders and focus, and full keyboard use. Never show meaning by color alone. Turn motion off for people who prefer less.
- Click targets are at least 24 × 24 px, and 32 px or more for frequent actions. Use 44 px if I choose touch layouts.
- No sideways page scrolling down to 320 px wide. Code, the graph and wide tables may scroll inside their own area.

**Words and charts**
- Use plain words and the same word for the same thing everywhere. Explain technical terms where they first appear. Turn engine errors into what happened and what to do next, with the original text under "Details".
- Design the empty, loading, error, very long path and very large number states.
- Charts use real data only. Start bars at zero, label units, and keep the same color for the same language everywhere. Show exact values on hover, click and keyboard focus, and give a table or text version. Check that numbers match the engine.

## 8. Branches and commits

- Create the final branch from the latest `main`. Make one topic branch per area, for example `design/foundation`, `design/shell` (navigation, header, status bar, welcome), `design/explorer`, `design/graph`, `design/charts`, `design/wiki`, `design/history` (Impact, Evolution), `design/notes-and-lab`, `design/states` and `design/polish`.
- Test each one, then merge it into the final branch with `--no-ff` before starting the next.
- Make many small, focused commits with clear messages, using my configured git author.
- NO co-author lines and no "Generated with" lines in any commit, merge or description. This overrides any default you have.
- Push the topic branches and the final branch once, when done. Every push starts a full Windows build on GitHub.
- Don't commit to `main` while working. At the end, show me the result and ask. After I say yes, merge the final branch into `main` with `--no-ff`, run the checks on the merged result, push without force, and confirm that GitHub has the new commit and its checks pass. Don't open a pull request unless I ask.

## 9. Safety

- Use only the test app and throwaway projects from section 2. Never print or commit secrets, private paths, indexes or screenshots.
- StratiGraph must never change or run code from the project it analyzes. Keep it that way.
- Don't stop programs you didn't start. At the end, stop your own. Before deleting a test folder, check that it is the one you made.
- Ask before adding any package, even for tests, unless I already approved it.

## 10. Testing

For each branch, and again on the final branch, run:

```powershell
npm.cmd test
npm.cmd run build
git diff --check
```

If you touch anything in Rust or Tauri, also run these. Run them once at the end even if you didn't:

```powershell
cargo fmt --all -- --check
cargo check --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
```

- If a test fails because the design changed on purpose, update it without weakening what it protects. Add a small test when you add logic.
- Look at every changed screen in the real app, in both themes, at 1190 × 780, 760 × 520, 1440 × 900 and 1920 × 1080, plus 320 px wide and about 373 × 255 for large text. Look at the screenshots yourself and fix what looks wrong.
- Do these from start to finish by mouse, then by keyboard only:
  1. Open a project, scan it, cancel a rescan, and confirm the old results still work.
  2. Find a symbol, read its source, open its graph, open the evidence, and return to the same place.
  3. Trace what depends on a file, and compare two commits.
  4. Pick a file from Metrics and open it.
  5. Write, link and delete an investigation.
  6. Change a source file and confirm the app warns instead of showing a wrong highlight.
- Folder and file pickers are native windows that the debug port can't control. Pass the project as a start argument, and tell me what you couldn't check.
- Record the build size before and after. It was 384 kB of JavaScript and 26 kB of CSS (119 kB and 7 kB compressed). Explain any large increase.
- Update `docs/UI_UX.md`, `PRODUCT.md`, `DESIGN.md` and the README to match. Add a completion record to `tasks/phase_tasks.md`, and tick a task only if you really checked it.

## 11. When you finish

- Leave the redesigned test app open on a scanned test project and tell me how to start it again. There is no web link, because it's a desktop app.
- Show me before and after screenshots of the main screens.
- Tell me simply what changed, what didn't, which checks passed or failed, and anything you couldn't verify. Be honest and keep it short.
- Ask me whether to merge into `main`.
- Give time estimates as your own working time, not a human team's.

Start with section 1, then ask me the first round of questions.
