# Worklist: a recency sidebar for Herdr

Design, 2026-11-06. Status: awaiting Jeremy's approval.

A Herdr app mod named `worklist` that replaces the Spaces and Agents blocks
in Jeremy's sidebar with one list: a transient "Needs you" hot list on top,
then every space newest first, each with its agents folded underneath.

The agreed look is in `2026-11-06-worklist-mockup.html` beside this file
(open it in a browser; hover the sidebar and the titles). Where this text
and the mockup disagree about behaviour, this text wins; where they
disagree about look, the mockup wins.

Lines marked **(my call)** were decided by Claude while writing this up and
were not explicitly agreed. Everything else was said or confirmed by Jeremy.

## Why

Jeremy runs many projects and many simultaneous tasks. The shipped sidebar
groups spaces by project and lists agents in a separate block. An
in-progress task was lost because it sat below the fold, inside the eighth
project group, beside finished spaces that had never been cleared out. With
ADHD, out of sight is out of mind: the task only needed to be *seen*.

Two things caused it and both are addressed:

1. **Grouping hides recent work.** A list ordered by recency keeps what he
   is doing at the top without any upkeep.
2. **Finished spaces pile up** because removing one feels risky ("a QA issue
   might come back and I'll want this workspace as it was"). Removal has to
   be free and undoable, or it doesn't happen.

## Goals

- Live work is visible without scrolling or hunting, with no manual upkeep.
- Anything waiting on Jeremy, or finished since he last drove it, is in a
  hot list at the top until he has dealt with it.
- A space's title says what the work is (its branch, trimmed), and its
  project is findable at a consistent place.
- Each space shows its agents in place, with enough detail (model, effort,
  context, subagents, background commands) to judge them at a glance.
- Tidying a finished space is one right-click, reversible for seven days,
  and then happens by itself.

## Non-goals

- Anything from Over9k other than how agent rows look and what they show:
  no hand-off, no "clear + recap", no cache-expiry mark, no link chips, no
  project pinning or "not open" projects, no launcher, no switcher, no
  options screen.
- Acting on an agent from a hot card (approve, deny, reply, review diff).
  A card only takes him to the session.
- Git badges (ahead, behind, uncommitted) on space rows. **(my call)**
- Grouping by machine, nesting worktrees under their repo, and dragging
  spaces to reorder: all gone, since order is by recency.
- Pane back/forward history: a separate mod (`herdr-pane-history`).
- Agents other than Claude Code get status, name and age only. Their model
  and context are not attempted. **(my call)**

## Anti-goals

These would make it a failure even if it works:

- Live work hidden by default behind a fold, a group, or a collapsed
  section.
- A list that needs manual ordering or grooming to stay useful.
- Losing work: a worktree deleted without being asked for, a forced delete,
  or a soft-removed space vanishing before its seven days.
- A hot list that either nags (cards that never clear) or forgets (a Done
  card that disappears just because he glanced at the session).
- A sidebar that costs battery: polling Herdr's live data, or timers used
  for animation.
- Editing Herdr's shipped mods or layouts (they are replaced on every start).

## What he sees

Top to bottom, in the sidebar's list area (the brand header above, his
`projects` launcher button and the footer below, all unchanged):

### 1. Needs you

A section headed `NEEDS YOU · n` in the blocked colour, with a hairline
rule. The whole section is absent when there are no cards.

Each card is a square-cornered box, full width, containing:

- **Line 1:** the space's title (monospace, bold, truncated with an
  ellipsis), and at the right the age of the card ("2m").
- **Line 2:** the agent's program logo, the agent's name, and its context %
  (when known).
- **A status block** on a tinted background: a small mark and
  `Blocked — <what it wants>`, `Asks — <the question>`, or
  `Done — <summary>`, wrapping to at most two lines. A Done block has a
  small **Dismiss** button at its right.

The card's border takes its severity's colour in a muted tone: red for
Blocked, amber for Asks, green for Done. The tone sits one step brighter
than the status block's background and well below the text colour (the
block's own background was tried and is nearly invisible as a border). The
border brightens on hover.

The project is not shown on a card until the pointer is over the sidebar;
then a project chip appears over the right end of the title, exactly as in
the space list below.

### 2. Spaces

A header row: `SPACES`, then at the right a sort toggle chip (`↓ touched`
or `↓ created`), a removed toggle chip (`3 removed`, absent when there are
none), and the `+` that the shipped Spaces header has today, doing what it
does today.

Then one group per space, newest first:

- **Title row:** the title (monospace, semibold, one line, ellipsis), the
  age at the right. The shown space's title row has a highlight with square
  corners.
- **Project bar:** a 1px straight vertical line in the project's colour at
  the group's left edge. It is solid beside the title row and continues at
  about 30% opacity beside the agent rows beneath, so a space reads as one
  unit. A space with no agent rows has only the solid part.
- **Project chip:** hidden until the pointer is anywhere over the sidebar,
  then every chip appears at once, each over the right end of its title
  (left of the age) with a soft fade behind it so the title does not shift.
  Chips are the project's name in its colour on a dark tint of that colour.
- **Tooltip:** hovering a title shows the full original branch name (name
  prefix and `sc-` included), or the space's name when it has no branch.
- **Agent rows** under the title row (see below).

No rounded corners anywhere in the hot list or on the selected title row.
No borders on a space's right or bottom.

### 3. Agent rows

For each agent listed under a space, two lines:

- **Line 1:** a status mark, the agent's name, and at the right the time
  since its status last changed. Marks: a 12px spinner while working; a
  filled dot in the blocked colour or the done colour; a hollow dim dot
  when idle, with the name dimmed.
- **Line 2:** the program's logo, then `model · effort · context %` in
  small dim type, and at the right a count chip (`⑂ 2  ›_ 1`: subagents and
  background commands) when it has any. Context % is green below 50, amber
  from 50, red from 80. Parts that aren't known are left out; with nothing
  known the line shows only the logo and program name.

Under an agent, on a thin rail, one 22px row for each thing it started:

- a **subagent** (fork icon): its status mark, description, and age;
- a **background command** (prompt icon): a spinner, the command or its
  description in monospace, and age.

Clicking the count chip hides or shows those rows for that agent; they
start shown. **(my call)**

## How it behaves

### Titles

A space Jeremy named by hand is titled with that name. Otherwise, from the
space's branch (Herdr's `spaces()[i].branch`: the first terminal's):

1. Drop a leading path segment that is his name. The list of names is a
   constant in one obvious place; it starts as `jeremygiberson` and
   `jeremy-giberson` (both occur in his branches).
2. If the first remaining segment is a story id with an `sc-` or `SC-`
   prefix (`sc-36522`), drop the prefix. Only that segment: an `sc-` later
   in the branch stays.
3. Leave anything else alone.

So `jeremygiberson/sc-36522/aci-short-circuit-sc-31381-copies-the-carrier-fr`
becomes `36522/aci-short-circuit-sc-31381-copies-the-carrier-fr`;
`jeremy-giberson/2026-11-04-095021` becomes `2026-11-04-095021`;
`pointed-slice-f015bc2d` is unchanged. Steps 1 and 2 apply independently
(`sc-123/foo` with no name segment becomes `123/foo`). **(my call)**

- On `main` or `master`, the title is the project's name followed by the
  branch name dimmed.
- With no branch (not a repo), the title is the space's name as Herdr gives
  it (its folder; `~` at home).
- If a space's terminals are on different branches, the first terminal's
  wins, as in Herdr today.

### Project

- The project is the repo's name taken from the **main checkout**, not the
  worktree: `git rev-parse --git-common-dir` from the space's folder, then
  the name of the folder that holds that `.git`. Worktrees under
  `~/.herdr/worktrees/vizion/…` and `~/.superset/worktrees/vizion/…`, and a
  space sitting in the subfolder `vizion/vizion-api`, all read `vizion`.
- Outside a repo it is the folder's name; `~` at home.
- Each project has a fixed colour derived from its name (a hash into a
  small palette), so the same project is the same colour every day and in
  both the bar and the chip. **(my call)**
- A space on another machine shows a small machine tag after its title.
  **(my call)** Git for it runs on that machine (`exec(..., { on })`).

### Order

- Two orders, switched by the header chip, remembered across restarts.
  Default: touched. **(my call on the default)**
- **Created:** newest space first. Herdr has no creation time for a space,
  so the mod records when it first sees each one. A space that already
  exists when the mod is first installed gets its oldest terminal's start
  time (`hc get <t> --json` has `created_ms`). **(my call)**
- **Touched:** most recently touched by Jeremy first. A mod cannot see
  keystrokes, so "touched" means either of: the space became the shown
  space, or a new turn started in one of its agents (`hc ls --json` gives a
  `turn` counter per agent terminal; it rising means a prompt was sent). An
  agent finishing by itself does not count. A space never touched sorts by
  its created time. **(my call, confirmed in conversation)**
- The age at the right of a title row is the time since touched, or since
  created, matching the chosen order. **(my call)**
- Soft-removed spaces are not in the order (see below).

### Which agents are listed

- Shells and other non-agent terminals are not listed. A space with none
  shows just its title row.
- Every agent that is working, blocked, has an undismissed Done card, or is
  the focused agent is always listed.
- Idle agents: the two most recently changed are listed; the rest fold into
  a dim `5 more idle ▾` line that expands in place, remembered per space.
  **(my call on "two")**
- An agent's name is its tab's name when the tab was named by hand, else
  the terminal title the agent set, else Claude Code's session name, else
  the program's name (the shipped `agents` mod's `title()` is the model).
- The mod calls `setAgentOrder` with the addresses in displayed order.

### Clicks

- A space's title row: show that space (`space.select`).
- An agent row: go to that agent (its space, tab and pane).
- A subagent row: Herdr's peek (`terminal.peek`) when it is a Herdr
  sub-agent terminal. A Claude Code internal subagent or a background
  command has nothing to open; its row does nothing. **(my call)**
- A hot card, anywhere but Dismiss: go to that agent's session. The card
  stays.
- Right-click a space's title row: a menu with what the shipped space menu
  has today (Rename, New worktree, Open worktree, Remove worktree where it
  applies, Close) plus **Soft remove**. The shipped `menu` mod cannot be
  extended, so the mod brings its own small menu and calls the same
  commands and the shipped `worktree` dialog.

### The hot list

One card per agent, keyed by its terminal. Herdr reports only a status word
per agent (`working`, `blocked`, `done`, `idle`), and turns `done` into
`idle` as soon as the session is looked at, so the mod keeps its own record
of Done cards.

- **Blocked / Asks:** a card exists while the agent's status is `blocked`.
  It goes when the status changes.
- **Done:** a card is created when the agent's status becomes `done`
  (Herdr's meaning: it finished while Jeremy wasn't looking at it). If he
  was watching when it finished, the status goes straight to `idle` and no
  card is made.
- A Done card is **not** cleared by clicking it, focusing the session, or
  Herdr turning `done` into `idle`. It clears when that session's next turn
  starts (its `turn` counter rises, or its status becomes `working`), when
  Dismiss is pressed, or when the terminal is gone.
- Done cards survive an app restart and a mod reload.
- Order: Blocked and Asks above Done; newest first within each.
  **(my call)**
- A space with a hot card also keeps its normal place in the list below.
- If cards would take more than about 45% of the sidebar's height, the hot
  list scrolls within that height so the space list never leaves the
  screen. **(my call)**

**What the status block says.** Herdr gives no reason text. For Claude Code
agents the mod reads it from Claude Code's own session files (the same
source as model and context, below):

- Blocked with a pending tool call that is a question to the user
  (`AskUserQuestion`): **Asks** and the question's text.
- Blocked with any other pending tool call: **Blocked** and
  `wants to run <Tool>: <command or description>`.
- Done: the first sentence or line of the agent's last message.
- When it can't be read (another agent program, files not found yet): the
  plain word, `Blocked` or `Done`, with nothing after it. Never a guess.

### Agent details

Model, effort, context %, subagents and background commands come from
Claude Code's files, the way Over9k does it (MIT licensed; adapt its
`claude-info.py`, `subagents.sh` and `tasks.sh` with attribution, or
rewrite; the builder chooses):

- `~/.claude/sessions/<pid>.json` lists each running Claude Code with its
  session id, folder and name. The process's `HC_TERMINAL_ID` environment
  variable names its Herdr terminal; on macOS `ps -wwE -p <pid> -o command=`
  shows it. Checked on this machine 2026-11-06: it works.
- The conversation file under `~/.claude/projects/<folder>/<session>.jsonl`
  gives the model and effort (the last API request), the context (the last
  reply's input tokens against the model's window), the pending tool call
  and the last message.
- `<conversation>/subagents/` gives Claude Code's subagents; the
  conversation gives background shell commands and monitors. Scheduled
  prompts and wake-ups are left out. **(my call)**
- Herdr sub-agents (terminals whose `parent` is the agent, from
  `terminals()`) are listed as subagents too.
- Needs `python3` and `jq`; both are on this machine. Without them the
  details are simply absent.
- Refresh when something could have changed (an agent's status or turn
  changed), plus one slow fallback timer (30 seconds or slower) while any
  agent is working. Never per frame, never to animate.

### Soft remove

- **Soft remove** (right-click a space) hides the space from the list at
  once. Nothing about the space changes: its terminals, agents and layout
  keep running.
- If the soft-removed space is the shown one, the mod shows the top space
  of the list instead. **(my call)**
- The `N removed` chip toggles a group of the soft-removed spaces at the
  bottom of the list, dimmed, each with the days left (`5d left`) and a
  Restore control. Right-click there offers Restore and Remove now (which
  asks first). **(my call on the bottom group and Remove now)**
- **Any activity un-flags it:** Jeremy showing the space (by any route,
  including clicking it in the removed group), or an agent in it changing
  state. It returns to the list as a normal space and must be removed again
  to hide it. If its agent needs him, the card appears like any other.
- **Seven days after soft removal it is hard-removed automatically:** the
  mod closes the space (`space.close {id, confirmed: true}`), which ends
  its terminals and agents, and posts a toast naming it. The worktree and
  branch on disk are left alone. The seven is a constant in one obvious
  place. Expiry is checked when the mod starts and about hourly.
  **(my call on the timing of the check)**
- Soft-remove records survive restarts.

### Worktree cleanup

A manual action in the Spaces header's own right-click menu
(`Clean up worktrees…`). **(my call on where)** Nothing here is automatic.

- It opens a dialog listing worktrees that have no space and where nothing
  has been modified for 30 days. Age comes from file times on disk at the
  moment the dialog opens, not from any record the mod keeps.
- Only linked worktrees under `~/.herdr/worktrees/` are considered: never a
  main checkout, never another tool's worktrees (Superset's under
  `~/.superset/worktrees/` are left alone). **(my call)**
- "Has no space" means no open space, soft-removed ones included, has a
  terminal whose folder is inside the worktree.
- Each row: project, title (by the title rules), age, and a flag when it
  has uncommitted changes or commits not on any remote. Clean rows start
  ticked; flagged rows start unticked. **(my call)**
- Confirming runs `git worktree remove <path>` for each ticked row, without
  `--force`. Git refuses a worktree with uncommitted changes; that row is
  reported as left alone. Branches are never deleted. The dialog ends with
  what was removed and what wasn't.

### Narrow sidebar

Folded (narrower than 160px), the mod draws a simple rail: the hot count
when there are cards, then one status mark per space on its project colour.
Clicking one shows that space. **(my call; the builder may simplify)**

## Constraints

- Herdr app mods are JavaScript describing native GPUI elements: no HTML,
  CSS or web view. `~/.config/herdr-app/AGENTS.md`, `herdr.d.ts` and
  `gpui-kit.d.ts` are the reference; the shipped `spaces`, `agents` and
  `menu` mods are worked examples. The mockup's colours stand in for theme
  colours (`theme().blocked`, `.working`, `.done`, `.border`, …): the mod
  must follow the theme.
- Hover is `.on_hover` on the root; the tooltip is `.tooltip(text)`. Both
  exist in this version.
- Shipped mods and layouts are read-only. The change to the window is an
  edit to Jeremy's own `layouts/main-launcher.json`: the `spaces` block
  becomes `worklist`, and the `agents` block is removed. His `projects`
  launcher block (`slot: "sidebar"`) stays where it is. Putting the two
  shipped blocks back undoes it.
- Herdr's live data (`spaces()`, `agents()`, `panes()`, `terminals()`,
  `focused()`) re-renders the mod by itself; it is never polled. Animation
  is native (`.spin`, `.frames`, `.loop`).
- State that must survive (touched and created times, the sort choice, Done
  cards, soft-remove records, folds) is written under
  `~/.config/herdr-app`; the mod is the only writer.
- Known host facts that have cost time before:
  - a new mod folder needs its `mod.json` (`"place": "none"`) before any
    other file, or Herdr docks a stray block into the layout;
  - a mod with SVG icons must be installed as a copy, not a symlink (icons
    draw blank through a symlink);
  - mods cannot import across mod folders;
  - `herdr-app check mods/<name>` takes the folder;
  - a scroll region needs `h(N).min_h(0).flex_shrink(1).overflow_y_scrollbar()`;
  - `herdr-app shot` can return a stale frame.
- Home: its own repo at `~/gitprojects/herdr-worklist` (mod folder
  `mods/worklist`), like Jeremy's other mods; pure logic in modules with no
  Herdr imports, tested with `node --test test/*.test.mjs`.
  **(my call on the names; easy to change before building)**
- Every change under `~/.config/herdr-app` is recorded in
  `~/.config/herdr-app/CUSTOMIZATIONS.md` in the same change.

## Suggested order of work

Each step leaves a usable sidebar. **(my call)**

1. The list: titles, projects, bar and chips, both orders, agent rows from
   Herdr's own data, the hot list with plain status words, the layout swap.
2. Soft remove, the removed group, and the seven-day hard remove.
3. Agent details from Claude Code's files: model, effort, context,
   subagents, background commands, and the hot cards' status text.
4. Worktree cleanup.

## Left to the builder

- File layout, state file format, and how the helper scripts are packaged
  and scheduled.
- The palette for project colours, exact sizes and spacing (match the
  mockup closely), and icons.
- Whether to adapt Over9k's scripts or rewrite them.
- How the hot list's height cap and the folded rail are drawn.
- Light-theme appearance, as long as it follows `theme()`.

## Done when

- With several spaces open, the list is newest first under either order,
  the chip switches between them, and the choice survives a restart.
- Showing a space, or sending a prompt in it, moves it to the top under
  "touched"; an agent finishing by itself does not.
- The branch `jeremygiberson/sc-36522/aci-short-circuit-sc-31381-copies-the-carrier-fr`
  is titled `36522/aci-short-circuit-sc-31381-copies-the-carrier-fr`, its
  tooltip shows the whole branch, and a hand-named space shows its name.
- Project chips are invisible until the pointer enters the sidebar; the 1px
  bar is always there, solid by the title and faint beside the agents.
- An agent that blocks gets a card; answering it clears the card.
- An agent that finishes unwatched gets a Done card that survives clicking
  it, and clears on its next turn or on Dismiss.
- A Claude Code agent's row shows model, effort and context %, and a
  subagent or background command it starts appears beneath it.
- Soft remove hides a space; the chip shows it again; showing it restores
  it; a record older than seven days closes the space and leaves its
  worktree on disk.
- Worktree cleanup lists only unused, 30-day-old worktrees under
  `~/.herdr/worktrees/`, leaves flagged ones unticked, and never forces.
- `herdr-app check mods/worklist` passes, `herdr-app status` shows no
  errors, and the tests pass.
