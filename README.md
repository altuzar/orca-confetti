# Confetti for Orca

![Confetti panel in Orca with paper confetti and fireworks](images/cover.jpg)

Confetti throws confetti in [Orca](https://orca.dev) when good things happen: an agent finishes its task, a worker reports done, a pull request is opened or merged, checks go green, a commit lands or a new worktree is created. You choose what to celebrate, the style and how big. On macOS it can throw the confetti in from the edges of the whole Orca window, or the whole screen Orca is on.

It is an independent community plugin. It is not made or endorsed by the Orca team.

## Install

Requires Orca **1.4.248 or later**.

- **From the plugin directory:** open **Settings → Plugins**, search for **Confetti** and select **Install**.
- **From Git:** choose **Add plugin → From a Git URL…** and paste `https://github.com/altuzar/orca-confetti#v0.1.0`.
- **From the CLI:** `orca plugin install altuzar/orca-confetti`.

Orca shows what the plugin can do before you approve it. See [Permissions](#permissions).

Then open **Confetti** (the star icon) in the right sidebar to choose your settings. Celebrations play in that panel unless you set **Show on** to the Orca window or the whole screen.

## Settings

<img src="images/panel.png" alt="The Confetti panel: Amount slider with Preview, the style picker, Reduce Motion and the When to celebrate list" width="380" align="right">

**Amount** scales how many pieces fly, how big they are and how long they last: Off, Subtle, Lively or Party. **Preview** plays your usual style.

**Style** picks the usual look:

| Style | What you get |
| --- | --- |
| Classic | Ribbons, squares and dots of paper |
| Streamers | Long curly ribbons that drift down slowly |
| Stars | Twinkling stars in gold and teal |
| Hearts | Hearts that float up and sway like balloons |
| Emoji | A handful of party emoji tossed in the air |
| Fireworks | Rockets that climb and burst into sparks |
| Sparkle | Quiet glints that shimmer and fade |

**Reduce Motion** follows your system setting by default, or you can turn it on or off. With it on, every style glows in place for a moment instead of flying.

**Show on** picks where celebrations play: **This panel**, the **Orca window** or the **Whole screen** Orca is on. The last two are macOS only. See [Over the whole window](#over-the-whole-window-macos).

**When to celebrate** lists every trigger with its own switch, a style (**Usual style** or a specific one), a size (Small, Medium or Big) and a ▶ button to preview it.

**More** has a switch for the status bar button.

<br clear="right">

## When it celebrates

| Trigger | On by default | Fires when |
| --- | --- | --- |
| An agent finishes a task | Yes, Medium | An agent in an Orca terminal goes from working to done. Failed, cancelled or interrupted turns don't count. |
| A worker reports done | Yes, Small | An agent runs `orca orchestration send --type worker_done`, unless it reports `--outcome failed`. |
| A pull request is merged | Yes, Big | `gh pr merge` reports a merge, or a GitHub MCP merge tool succeeds. Auto-merge that is only queued doesn't count. |
| A pull request is opened | Yes, Medium | `gh pr create` or `glab mr create` prints the new pull request URL, or a GitHub MCP create tool succeeds. |
| Checks pass | Yes, Medium | `gh pr checks` or `gh run watch` shows every check passing. |
| Tests pass | No, Small | A common test runner (npm, pnpm, yarn, bun, vitest, jest, pytest, go, cargo, rspec, node `--test` and more) passes with no failures. |
| A commit is made | Yes, Small | `git commit` creates a commit. |
| A branch is pushed | No, Small | `git push` updates a remote branch. |
| A worktree is created | Yes, Small | Orca creates a new worktree workspace. |

Agent finishes and new worktrees come from Orca's own events. The other triggers watch the commands agents run in Orca terminals, through Orca's `agent.tool.after` hook, and only count a command when its output shows it worked. When several things happen at once (say `git commit && git push && gh pr create`), you get one celebration for the biggest one that is switched on.

You can also celebrate any time: run **Confetti: Throw confetti** from the command palette, or press the star in the status bar. It flashes the reason when a celebration fires:

![Status bar button, idle and flashing after a pull request merge](images/status-bar.png)

## Over the whole window (macOS)

![Paper confetti flying in from both edges of a window, next to the Confetti panel](images/overlay.jpg)

Set **Show on** to **Orca window** or **Whole screen** and confetti flies in from the edges instead of playing in the panel. Every style works, and Reduce Motion turns it into a soft glow around the edges.

![Streamers from the edges, and the Reduce Motion glow around the edges](images/more-overlay.jpg)

How it works: Orca plugins can only draw inside their own panels, so for each celebration the worker starts macOS's built-in `osascript` with [`overlay/overlay.jxa.js`](overlay/overlay.jxa.js). That short script opens a borderless, see-through window over the Orca window (or its screen) that ignores the mouse and never takes focus, plays [`overlay/stage.html`](overlay/stage.html) (the same renderer as the panel), and closes itself when the last piece lands, after 12 seconds at most. Nothing is compiled or downloaded, and no extra macOS permission is needed.

- **Orca window** follows the frontmost Orca window. If Orca is minimized or on another Space, the celebration plays in the panel instead.
- **Whole screen** covers the screen the Orca window is on, or your main screen when Orca isn't visible.
- It is off by default. On Windows and Linux the panel is always used.

## Styles

![Streamers, Stars, Hearts and Fireworks](images/styles.jpg)

![Emoji, Sparkle, Classic and the Reduce Motion glow](images/more-styles.jpg)

## Permissions

Confetti runs a small worker so it can hear Orca events while the panel is closed. When you install it, Orca asks you to approve:

| Access | Why |
| --- | --- |
| Runs its own code (`trusted-worker`) | Orca only delivers events and hooks to a worker. The worker is [`worker/main.mjs`](worker/main.mjs) and the trigger rules are in [`src/triggers.mjs`](src/triggers.mjs). |
| `agent:read` | To hear when an agent finishes (`agent.status.changed`). |
| `workspace:read` | To hear when a worktree is created (`workspace.created`). |
| `storage:own` | To save your settings. |
| Hook `agent.tool.after` | To see which commands agents ran and whether they worked. It only observes: it never changes or blocks a tool call. |
| Starts `/usr/bin/osascript` (macOS) | Only when **Show on** is set to the Orca window or the whole screen, to draw the overlay. See [Over the whole window](#over-the-whole-window-macos). |

Confetti makes no network requests, collects nothing and sends nothing anywhere. The panel runs in Orca's sandboxed frame with `connect-src 'none'`. Your settings stay in the plugin's own storage on your machine.

## Limits

- Orca's plugin API can't draw outside a plugin's panel. The window and screen overlays work around that with a separate macOS window, so they exist only on macOS. Elsewhere confetti plays in the Confetti panel, and if the panel is hidden you'll see the status bar flash instead.
- The overlay takes a moment to start, under half a second on a recent Mac.
- Command-based triggers need an agent running in an Orca terminal on this machine. Orca doesn't hook agents on SSH or WSL hosts yet.
- Orca doesn't expose bot or task events to plugins yet, so there is no "bot item done" trigger.

## Development

No dependencies and no install step. Source lives in `src/`, `worker/` and `overlay/overlay.jxa.js`. Orca's frames only accept inline scripts, so the panel and the overlay stage are each built into one self-contained file:

```sh
node scripts/build.mjs          # writes panel/index.html and overlay/stage.html
node --test tests/*.test.mjs    # triggers, settings, worker, renderer, overlay, builds
orca plugin validate .
orca plugin dev watch .         # load this folder into Orca and stream its logs
```

Fire a celebration at the running panel without waiting for a real event:

```sh
orca plugin dev request . confetti.fire --data '{"trigger":"pr-merged","style":"fireworks","size":"big"}'
orca plugin dev request . confetti.fire --data '{"stage":"screen","style":"streamers"}'
```

Or run the overlay by itself:

```sh
osascript -l JavaScript overlay/overlay.jxa.js "$PWD/overlay/stage.html" '{"target":"screen","celebration":{"style":"stars","size":"big","amount":"party"}}'
```

The icon, cover and screenshots are drawn by `scripts/art/*.html` with the plugin's own renderer. All artwork is original.

## License

[MIT](LICENSE)
