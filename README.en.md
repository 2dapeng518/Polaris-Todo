<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="build/brand/polaris-mark-dark.png" />
  <img src="build/brand/polaris-mark-light.png" alt="Polaris" width="88" />
</picture>

![English](https://img.shields.io/badge/English-0F766E?style=flat-square) [![简体中文](https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-334155?style=flat-square)](README.md)

# Polaris

**A local-first to-do app for Windows 11**

Dark like ink, light like paper · one teal signal color · your data stays on your own machine

[![Version](https://img.shields.io/badge/version-0.61.0-0F766E?style=flat-square)](https://github.com/2dapeng518/Polaris-Todo/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2011-334155?style=flat-square)](#installation)
[![License](https://img.shields.io/badge/license-MIT-0F766E?style=flat-square)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/2dapeng518/Polaris-Todo/total?style=flat-square&color=0F766E&label=downloads)](https://github.com/2dapeng518/Polaris-Todo/releases)

</div>

Polaris is a to-do app for Windows 11. It has no account system: your tasks live in a SQLite file on your own machine, offline by default, with nothing uploaded anywhere. The only network request it makes on your behalf is fetching a calendar subscription URL that you added and enabled yourself.

The interface stays quiet. Dark is cool ink, light is warm paper, and one teal signal color marks the thing you can act on. There's nothing to distract you from the tasks themselves.

It's also built for the keyboard — `N` to add, `Ctrl K` for the palette, `Ctrl Alt` plus a letter to switch views (`T` for Today, `C` for Calendar). Close the window and it waits in the tray; press `Ctrl Alt P` anywhere and it comes back.

<div align="center">
<img src="screenshots/en/main-dark.png" alt="Polaris main window · Nightfall theme" width="860" />
</div>

## Installation

Grab `Polaris-Setup-<version>.exe` from [Releases](https://github.com/2dapeng518/Polaris-Todo/releases/latest) and double-click it. It installs into your user directory (`%LOCALAPPDATA%\Programs`) — no admin rights, no path picker, no confirmation prompts — and launches itself when done. The installer UI is in Simplified Chinese.

After that it keeps itself current: it checks for updates at startup, every four hours, and when the window regains focus or the machine wakes from sleep (focus and wake checks are throttled to once every 30 minutes, so it won't hammer the network). New versions download in the background; click "Restart now" and it swaps itself silently. Not clicking is fine too — the update installs on the next normal quit. You can skip a version, or check manually from the tray or Settings at any time.

If you once installed the "all users" build under `C:\Program Files`, uninstall it via Windows Settings > Apps first. That old location forces a UAC prompt on every update; after migrating, updates are fully silent.

> [!NOTE]
> The installer isn't code-signed, so the first run may trip SmartScreen or an antivirus scan. The app icon comes from `build/icon.ico` and can be regenerated with `npm run make:icon`.

## Features

### Views & Organization

- **Eight views**: Today, Upcoming, Calendar, Matrix, All Tasks, Completed, Stats, Trash. The sidebar splits them into two groups — the working views on top, the review views (Stats, Trash) below a divider.
- **The title never scrolls away**: once the add box leaves the viewport, the top collapses into a compact "Today + date · weekday" bar with new-task, search, sort, display settings, and today's progress still on the right; the + jumps back to the top and focuses the add box, and scrolling back expands the full header again. The 160ms fade-and-rise transition takes no layout height, so the list never jumps.
- **Completed items stay out of the way.** Each list collapses its completed section into a single "Completed · N" row. Checking a task off only bumps the count; it never disturbs the list you're reading. Switch away and back, and it's folded again.
- **Stats are derived, not stored.** You get completed today, completed this week (Monday-based), lifetime completions, and the on-time rate, plus a 7-day bar chart and 30-day line for the trend, with value labels on the bars and ticks on the axis. The 7-day bars are stacked by project color, so you can see at a glance where each day went (with many projects, only the top three by completions keep their own color and the rest fold into "Other"); today's bar stays at full color while earlier days are dimmed, and hovering a bar lists how many of each kind were completed that day. Expand for a daily table and each project's share. Every number can be clicked through to Completed: the cards open today's, this week's or all completions, a day in the trend chart opens that day's, and a row in the project breakdown opens that project's. The Completed view shows the active filter under its title, with an × to return to everything. Older tasks without a recorded completion time still count toward lifetime totals and project shares, but not toward trends or the on-time rate — the UI tells you how many.
- **The matrix fills itself.** Important means medium/high priority, urgent means due today or overdue. Unfinished tasks land in Do now / Schedule / Quick wins / Later without any manual filing. No due date means not urgent, and the classification re-evaluates after midnight.
- **Calendar** has seven sub-views: year, month, week, day, agenda, multi-day, multi-week. The toolbar switches between them, and they share one anchor date, so switching never loses your month.
  - Year view is twelve mini month grids: days with tasks get a tint, today gets an outline. Click a day to open that month anchored to the day, click a month title to jump to the month view, arrow keys move day by day.
  - Month view drops tasks on their due dates, weeks start on Monday, and the grid is always 42 cells so flipping months never jumps. Each day shows up to three tasks inline; on shorter cells one row is given up, and the rest collapse into +N on the date row so every visible chip stays whole. Task chips take their project's color (light fill, solid left bar, matching the sidebar dots), overdue items turn a warning color, completed ones dim and strike through, and medium/high priority gets a small dot. The grid is fully keyboard-navigable: arrows move by day or week, Home/End jump to the week's edges, PageUp/Down flip months, Shift flips years, Enter opens the day's first task.
  - Week, day, and multi-day views are a 00–24 hour axis. Tasks sit as blocks at their scheduled start and end; tasks with only a due time render as a dashed one-hour block. Blocks use project colors too, overlaps split into columns, all-day tasks collect in a top row, and a red line marks now. Drag empty space to create (drag as long as you like, 15-minute snap), drag a block to move it, drag its bottom edge to resize — the due time moves with it.
  - Agenda groups tasks by day: overdue, today, tomorrow, specific dates, and undated. Undated tasks are included, and every row can be checked off or opened directly.
  - Click the month label for a year/month jump; the mini calendar toggles on or off (and remembers), and clicking a date takes every view with it.
  - Display settings can turn on lunar dates, solar terms, traditional festivals, statutory holiday badges (official schedules built in; years not yet covered stay silent), and ISO week numbers. Toggles apply instantly and are remembered.
  - The toolbar searches titles and filters by project or tag, and it applies across all calendar sub-views.
  - Print sends the current view to paper: it switches to the light theme for ink, hides the sidebar, toolbar, and quick-add shells, and leaves only the calendar. The theme restores when printing ends.
  - Weather is deliberately not built: it needs a persistent connection and an external service, which collides with "data stays on your machine" — decided on 2026-11-25, not scheduled. To carry Polaris tasks into another calendar, use the ICS export below as a one-way bridge.
- **Calendar subscriptions (read-only)**: Settings → Calendar adds a URL subscription (`webcal://` works) or imports a local `.ics` file. Events appear only on the calendar view — never in the task list, search, or stats — and disappear with the source. Each source shows its parsed event count, date range, and a Show in calendar shortcut that jumps straight to the month holding the events. Multi-day all-day events (holidays) are spread across every covered day as an independent colored bar at the bottom of the month cell — red for days off, green for makeup workdays — without taking space from task chips. URL sources auto-refresh every 6/12/24 hours or manually, and a failed fetch keeps the last cache; local files never touch the network.
- **Projects and tags**: create projects in the sidebar with six built-in colors. In the detail pane, open "＋" → Tags and press Enter to create and attach a tag; existing tags attach or detach with one click. The sidebar filters by tag (mutually exclusive with project filtering), and deleting a tag cleans up its associations instead of leaving orphans.
- **The sidebar collapses** into a 60px icon rail — view icons, project dots, tag initials, all on one center line — and hands the width to the list. Your choice is remembered. Settings stays pinned at the bottom, and About lives only inside the settings window.

### Task Editing

- **Quick add reads what you type.** Type "下周三下午3点交季度报告 #Polaris !高" or "Call mom tomorrow 3pm" and the due date, project, and priority are picked out automatically; the title keeps only "交季度报告" or "Call mom".
  
  Everything it recognized is listed under the input, each item cancellable on its own — and **not a single character of your input is ever rewritten**. Cancel one, and that text goes back into the title. Chinese and English both work regardless of the UI language. Time ranges work too: "3点到5点值班" records a 15:00–17:00 window. The full rules are in [Quick-Add Parsing Rules](#quick-add-parsing-rules).
  
  A toolbar sits under the input: date and time, priority, tags, move-to, and Add on the right. Dates, priorities, and projects are written back into the input as reversible tokens and become cancellable chips; tags have no text syntax and are attached when the task is created.
- **The detail inspector** is a right-hand column on wide screens and collapses to give the list room when closed; on narrow screens it becomes a drawer. Under the title sits one property row: due date, time window, reminder, recurrence, tags, project, and priority each appear as a small chip only once they are set, and clicking a chip edits it; the ones you haven't set wait behind the "＋" at the end of the row. Notes fill all the height between that row and the bottom instead of competing with fields; subtasks and attachments collapse into one line at the bottom, expand when they hold something, and can be folded away by hand to hand the space back to notes. Title and notes autosave; Esc saves and closes, and there is a collapse button in the top-right corner. Clicking another task while editing flushes the draft first and only then switches; a failed save keeps you on the current task with a retry, so the draft isn't lost. Dates and times use the app's own calendar and segmented time fields instead of system controls — system pickers can't be styled consistently and treat nearby clicks as outside clicks. Moving the due date shifts the reminder by the same offset.
  
  The Time chip sets a planned start and end (the end never precedes the start, and moving one end keeps the duration) plus an all-day flag. All-day looks at the date only and ignores clock times; turning it off restores them. Notes are rich text: the formatting toolbar normally takes no space — click "Aa" at the right end of the property row to float it out, with headings, bold, italic, underline, strikethrough, highlight, checklists, lists, quotes, code, and links. It opens on the opposite side of the page from your caret so it never covers the text you are changing, and closes with Esc or a click back into the notes. The button next to it enters immersive writing — full window, toolbar pinned at the bottom, Esc to exit. Pasted content goes through DOMPurify, and CSV export strips the formatting tags.
- **Attachments**: drop files into the detail pane, paste a screenshot, or click "Attachments" at the bottom and choose "Add attachment" to pick several. Images show as thumbnails and open in a lightbox with name and size; other files show name and size and open in their default app. The limits are 20 MB per file and 20 files per task. Files live under `attachments/` in the data folder, move with the data folder, and are cleaned up when a task is deleted for good (or expires from the trash). Recurring instances don't inherit attachments; full ZIP backups and automatic backups include attachments, while CSV / ICS exports and legacy JSON backups don't carry attachment bytes.
- **Subtasks**: click "Add subtask" at the bottom of the detail pane to open a lightweight step list. Enter keeps adding, each row checks off, renames inline, and deletes immediately. Task rows show "2/5"-style progress. A subtask is just a title and a done state; parent completion and subtask completion don't drive each other.
- **Reminders** pop a self-drawn window in the bottom-right corner at the due time; the scheduler targets the next reminder time precisely instead of polling every 30 seconds, and you can complete the task or snooze 10 minutes. Reminders missed while the app was closed fire on the next launch. A reminder doesn't move a due-dated task between views; a task with no due date but a reminder is bucketed by its reminder time into Today or Upcoming, under a separate "Reminders only" group, never marked overdue, and counted in today's progress.
- **Recurring tasks**: daily, weekdays, weekly, monthly, yearly. Completing an instance keeps it and generates the next one. A task can advance from its due date or from its completion date — the latter re-anchors the series at the moment you complete it, so early and late completions both count forward from that day. Reminders keep their offset from the due date (a reminder moment already past is not replayed), subtasks copy over reset to undone, and tags carry across.
- **Deletion is undoable.** For six seconds a bottom "Undo" toast waits (hovering or focusing pauses the timer), and `Ctrl Z` works too. Soft-deleted tasks sit in the trash for 30 days with per-item restore. "Delete forever" and "Empty trash" both ask for confirmation, and expired items are purged automatically.
- **Multi-select and bulk delete**: press and hold a task for about half a second to enter selection with it (or `Ctrl`/`⌘`-click), `Shift`-click to extend, `Ctrl A` to select the current view, `Esc` to exit. The bulk bar in the footer deletes every selected task at once, and one undo brings the whole batch back. The trash supports multi-select "Delete permanently" too, with the count spelled out in the confirmation.
- **Failed writes never vanish silently.** When a save, check-off, delete, undo, or read fails, an error appears at the bottom and any un-persisted change rolls back. It clears after the next successful read or write, or you can dismiss it.

### Data & Integrations

- **Local SQLite**: data lives in `polaris.db` inside the data folder (Electron's `userData` by default, relocatable to any drive or folder in Settings), in WAL mode, autosaved, local-only. Attachments sit in `attachments/` beside it. Everything about exporting, backups, and the data folder is in one place: Settings → Data & backup.
- **Full backup (ZIP)**: one-click export and import of a complete backup (exports `schemaVersion: 8` today; imports accept v1–v8) — projects, tasks, trash, subtasks, tag links, planned time windows, attachment files, and app settings (theme, language, shortcuts, close-to-tray, backup interval and quota, widget on/off and size; never any tokens). The ZIP holds `manifest.json` + `attachments/`, streamed both ways with a progress readout. Importing takes two steps: after picking a file you first see how many tasks and attachments it contains, and nothing is written until you confirm; if the backup carries app settings, a checkbox lets you restore them too. Import only adds: existing tasks are skipped, attachments are filled in by ID, and missing files are counted in the completion message. Files that cannot be read explain why (made by a newer version, damaged, not a Polaris backup, and so on). Legacy JSON backups (v1–v4) still import, just without attachments.
- **Automatic backups**: the app checks at startup and once an hour after that, and writes a new full ZIP backup (attachments included) only when the newest one is older than the configured interval — atomic write, keeping the latest 21, in a `backups/` folder that follows the data folder. When an automatic backup fails (disk full, folder not writable, and so on), the card shows when it last failed and why in a warning color, clearing after the next success; after a corrupted database is rebuilt from scratch, automatic backups never push your existing backups out with empty ones. The interval is adjustable right in the Backups card: off, every 12 hours, every 24 hours, every 3 days, every 7 days. A **Back up now** button in the same card writes a backup immediately without waiting for the interval (once the space quota is full it asks you to clear old backups first). The card also shows a draggable space quota (default 30 GB, or unlimited): at 80% it turns amber, at 100% it turns red and pauses new automatic backups without deleting old ones, and backups resume once usage drops below the quota. Once usage passes 80% of the quota, the backup list offers **Clean up old backups**: one confirmation deletes the oldest copies until usage is back under 80%, always keeping the newest one; you can still delete copies one by one. Every backup in the list shows its task and attachment counts and can be merged back in (after a preview confirmation; existing tasks are skipped, attachments are filled in by ID, current data is never overwritten), saved elsewhere, or deleted with confirmation. If the database file is corrupted, it gets renamed and quarantined — WAL sidecars included, never overwritten or deleted — a fresh database is rebuilt, and a bilingual notice explains what happened with a button that takes you straight to restoring. No silent data loss.
- **Data folder** (optional; the app-data folder by default): Settings → Data & backup → Data folder moves the database, attachments, and automatic backups together into any folder you pick — including a cloud-sync folder, if you accept the risk of a sync client touching a live SQLite file.
  
  If the target folder already contains a `polaris.db`, the app adopts it: **reinstall the software, point it back at that folder, and your whole history is there** — theme, language, and the MCP token all come with the database. An empty folder receives a copy of the current data. The app restarts itself to apply the change.
  
  The location is recorded in a `data-location.json` pointer file at the root of the default data folder; don't delete it by hand. If the pointed-to folder goes missing, the app falls back to the default location with a bilingual notice and leaves your data where it is. On quit the database is collapsed into a single file with a fingerprint, so the next launch can spot external changes (multi-device sync, unclean exits) and tell you about them; copies the app makes for a switch or reset record their own fingerprint and never trigger a false alarm. "Reset to default" copies the current data back to the default folder, moving the old default database aside first. Logs, browser caches, and other files always stay in the default app-data folder.
- **CSV export**: one click exports live tasks as a standard CSV — canonical columns, project, tags, indented subtasks, completion state, UTF-8 BOM so Excel opens it cleanly. Recurrence, reminders, attachments, and comments don't travel via CSV. CSV import was removed (2026-11-19); full ZIP backup or legacy JSON backup merge is the way in.
- **ICS calendar export**: one click writes an RFC 5545 `.ics` file. Dated tasks become VEVENTs: planned start/end as the event window, all-day tasks with an exclusive DTEND, project as LOCATION, tags as CATEGORIES, priority mapped per the RFC, completed tasks marked with an X-property. It imports into other calendar apps or serves as a subscription source. Reminders, recurrence, subtasks, and trashed tasks stay out. Importing ICS is out of scope — it's a one-way exit, same as CSV.
- **Local MCP server**: opt-in in Settings (off by default), serving an MCP Streamable HTTP endpoint at `http://127.0.0.1:3737/mcp`. With it on, an AI assistant can list, create, update, complete, and delete tasks, and query projects and tags. The eight tools call the same persistence logic as the UI — there is no second implementation.
  
  Clients must send `Authorization: Bearer <token>`. The token is generated when you first enable the server (`sk-` prefix) and displayed in Settings → Local MCP as a fixed first-four/last-four mask (`sk-` + first 4 hex + five stars + last 4 hex; the middle never reaches the screen). Copy grabs the full string in one click, and it survives restarts. "Reset token" invalidates the old token immediately. Prefix-less tokens from 0.16.1 and earlier keep working after upgrade, so existing client configs need no changes. The second card offers config summaries for Claude Code, Cursor, VS Code, and Codex, with the full snippet one click away; the on-screen snippet uses a `<token>` placeholder, and copying fills in the full token (endpoint and server key are prefilled), under the server key `polaris-todo`.

> [!IMPORTANT]
> MCP binds to the loopback address only and requires the bearer token: missing or wrong tokens get a 401, so other local processes can't touch your tasks without it. The token lives only in the local database, never in backup files. All MCP reads and writes happen on this machine, and the server runs with the app and stops when it fully quits (closing the window does not stop it).
> **Upgrade note (breaking)**: versions after 0.15.0 enforce token auth — existing MCP client configs must add the `Authorization: Bearer <token>` header to keep working.

### Desktop Experience

- **Tray**: closing the main window leaves it in the system tray, reminders still running. The menu has five entries: Open Polaris, Settings, Check for updates, Desktop widget, Quit. A manual update check always answers (a balloon tip); only a real update brings the main window back.
- **Desktop widget**: click Show desktop widget in the tray (it becomes Hide desktop widget while the widget is on), or turn it on in Settings → General, and a Today card appears on the desktop wallpaper. Tasks due today come first; overdue ones fold into a single "Overdue N" row that expands on click. Each task takes one line (title on the left, time on the right), with one-click completion, and clicking a row opens it in the main window. The header sums up today's count, the overdue count and how many are done, with a progress line underneath, and up to three Up next items follow below. Size defaults to Auto: the card is only as tall as its content, up to the Roomy height. Compact / Standard / Roomy remain fixed heights. Switch from the ⋯ menu, by double-clicking the header, or from the Desktop widget card in Settings → General (where Size is dimmed while the widget is off); dragging the bottom edge switches to the nearest fixed size. The + button opens the main window with quick add focused. It is parented to the Windows desktop layer, so it never covers other app windows; `Win+D` brings it into view. Drag the header to move it (position remembered); the × turns it off and destroys the window. If the desktop layer is unavailable, it falls back to a floating topmost window and says so in Settings.
- **Shortcuts are yours to change**: Settings → Shortcuts is a keycap list — one row per shortcut, keys drawn as keycaps, a pencil on the right to re-bind. There's a global quick add (default `Ctrl Alt P`: from any app it brings Polaris back to Today and focuses the input; can be disabled), in-app add `N`, the palette `Ctrl K`, undo `Ctrl Z`, and one `Ctrl Alt` letter per view (`T` Today, `N` Upcoming, `C` Calendar, `Q` Matrix, `E` All Tasks, `F` Completed, `S` Statistics, `R` Trash; modifier-prefixed by default so a stray key doesn't navigate, and each can be re-bound, bare keys included). Changes apply instantly and are remembered. If another app has taken the global combo, pick a free one and the conflict is gone.
- **Launch at login**: signs in and starts hidden to the tray with `--hidden`. Single instance — launching again summons the existing window instead of a second one.
- **Online updates**: GitHub Releases, background delta downloads (blockmap). The progress line shows speed, downloaded/total, and time remaining, in a permanent slot so flickering numbers never make the dialog jump. After 100%, the verification gap shows "Verifying package" in the same slot. Release notes render as rich text (DOMPurify-sanitized). The three choices are Skip this version, Later, and Restart now; restart first shows a "Restarting" acknowledgment before the process exits, and the default focus sits on Later so a stray Enter won't reboot you.
- **Splash animation**: about two seconds of brand motion — light points converge into a four-pointed star, the star ignites, an orbital ring travels, the wordmark settles. It uses your last theme with correct colors from the first frame, and the main window only appears once the animation has finished and the splash has fully exited, so you never see both or a white gap. Hidden on background auto-start.
- **Six themes**: three dark, three light, paired by color family (Nightfall ↔ Daylight, Dusk ↔ Sky, Pine ↔ Sand). A split toggle in the title bar swaps within the pair in one click; see [Themes](#themes).
- **Small screens work**: default and minimum sizes hug the screen's work area and re-clamp when the resolution changes. 1024×576-class screens get a compact layout with an independently scrolling sidebar, and Settings and About stay pinned to the bottom.
- **Settings is its own window**: a separate small window with a category nav on the left (Appearance, General, Shortcuts, Data & backup, Local MCP) and About pinned last, showing one category at a time. It's a non-modal child of the main window — always above it, but you can keep working. A singleton, so it never stacks; Esc closes it. The tray entry and the sidebar button open the same window.
- **Language**: Settings → Appearance switches between Simplified Chinese and English. UI text, date formats, and the tray menu update immediately and the choice is remembered; system notifications and native file dialogs follow it too.
- **Keyboard-first and accessible**: the palette and the narrow-screen drawer trap focus, while the wide-screen inspector leaves the list operable. There's a skip link and reduced-motion support. All ten inputs across the app share one focus language — a faint border with a soft halo — and focus rings never match their fill.
- **About and attribution**: the version number sits in the brand row on About. It shows the MIT license along with font and icon credits, and opens the notices folder in one click. Full third-party notices ship with the installer under `resources/NOTICE` and `resources/licenses/`.

## Screenshots

| Task detail inspector | Calendar view |
|---|---|
| ![Task detail inspector](screenshots/en/detail.png) | ![Calendar view](screenshots/en/calendar.png) |

| Eisenhower matrix | Stats review |
|---|---|
| ![Eisenhower matrix](screenshots/en/matrix.png) | ![Stats review](screenshots/en/stats.png) |

| Settings window | Command palette |
|---|---|
| ![Settings panel](screenshots/en/settings.png) | ![Command palette](screenshots/en/palette.png) |

<div align="center">
<img src="screenshots/en/widget-dark.png" alt="Polaris desktop widget · Nightfall theme" width="320" />
</div>

## Themes

Six color themes, three dark and three light, paired by family:

| Dark | Light | Character |
|---|---|---|
| Nightfall `dark` | Daylight `light` | Cold ink night ↔ warm porcelain day (classic neutral) |
| Dusk `dusk` | Sky `sky` | Deep blue tones ↔ clear-sky blue |
| Pine `green` | Sand `sand` | Pine-ink night, calm and easy on the eyes ↔ oat-warm sand, gentle daylight |

Switch from three places: the split toggle in the title bar (left segment flips within the pair and two clicks return to the original; the right arrow opens the six-way menu), the six theme cards under Settings → Appearance, or the palette's "Theme: Nightfall"-style commands.

Switching takes effect immediately and is remembered. With View Transitions support it does a soft ~200ms cross-fade; under reduced motion it switches directly. First launch follows the system's light/dark preference. The teal signal color stays the same across all themes while each canvas keeps its own temperature, and text contrast meets WCAG AA everywhere (`npm run verify:themes` checks it every time).

One pair per column, dark on top:

| Nightfall ↔ Daylight | Dusk ↔ Sky | Pine ↔ Sand |
|---|---|---|
| ![Nightfall](screenshots/en/theme-dark.png) | ![Dusk](screenshots/en/theme-dusk.png) | ![Pine](screenshots/en/theme-green.png) |
| ![Daylight](screenshots/en/theme-light.png) | ![Sky](screenshots/en/theme-sky.png) | ![Sand](screenshots/en/theme-sand.png) |

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `N` | Focus quick add (routes back to "Today" from Stats / Matrix / Calendar / Trash) |
| `Ctrl Alt P` | Global hotkey: summon Polaris from any app, land on "Today", focus quick add (customizable and toggleable in Settings) |
| `Ctrl K` | Open the command palette: search tasks (title, project, notes), switch views, create tasks or projects, quick-switch themes |
| `Ctrl Alt` + `T` `N` `C` `Q` `E` `F` `S` `R` | Switch to Today / Upcoming / Calendar / Matrix / All Tasks / Completed / Statistics / Trash |
| `Enter` | Save quick add / open the selected item |
| `Tab` | Move from quick add to the recognition chips |
| `Backspace` | On a recognition chip, cancel that recognition |
| `Esc` | Clear the quick-add draft; or save and close the detail pane; or close the palette / popover / confirm dialog |
| `Ctrl Z` | Undo the most recent deletion (inside inputs, native text undo is preserved) |

## Quick-Add Parsing Rules

Write dates, times, `#project`, and `!priority` directly in quick add — recognition results appear as clickable chips below the input. **Your input text is always preserved verbatim**; clicking a chip only cancels that recognition, and the cancelled text returns to the title.

### Supported Syntax

| Category | Examples |
|---|---|
| Chinese relative days | 今天、明天、后天、大后天、今儿、明儿 |
| Chinese relative day + period | 今晚、明早、明晚、后晨 |
| Chinese weekdays | 周三、下周三、本周五、下下周一、星期天、礼拜天、周3、下个星期三 |
| Chinese month-day | 11月20日、11月20号、十一月二十日、2027年1月5日 |
| ISO dates | 2026-11-20 |
| Chinese clock times | 下午3点、三点半、十点一刻、两点钟、10点15分、凌晨2点 |
| Chinese time ranges | 3点到5点、下午3点到5点半、晚上11点到凌晨1点、10:00-11:30 |
| 24-hour times | 15:00、下午3:00 |
| Bare Chinese periods | 上午、中午、下午、晚上、傍晚、凌晨、早上、早晨 |
| Chinese deadline suffixes | 明天前、周五之前、今天之内 |
| English relative days | today, tonight, tomorrow, day after tomorrow (short forms tmr, tmw) |
| English weekdays | friday, fri, next friday, this friday, on friday |
| English times | 3pm, 3:30pm, 3 pm, at 3, noon, midnight, morning, afternoon, evening |
| English time ranges | 3pm to 5pm, 3pm-5pm, 10:00 to 11:30 (an end without am/pm inherits the start's) |
| English offsets | in 2 hours, in 30 minutes, in 3 days, in 2 weeks |
| English month-day | dec 25, december 25, 25 dec, 12/25, jan 5 2027 (US month/day order) |
| Projects | `#Polaris` (matches existing projects, case-insensitive, longest name wins) |
| Priorities | `!高` `!中` `!低`, or `!3` `!2` `!1`, or `!high` `!medium` `!med` `!low` |

Full-width `＃` `！` `：` and full-width digits are treated as half-width. Date and time can be written separately — "明天 交报告 下午3点" works just as well. English and Chinese syntax can mix: "明天 3pm 开会" parses too.

### Leading and Trailing Clusters Only

Dates are recognized only in a **leading cluster** or a **trailing cluster**. The "下周三" in "把下周三的报告提前" sits mid-sentence and won't be consumed. Lead-in phrases like "记得 / 别忘了 / 提醒我 / 安排一下" are allowed at the start; they stay in the title.

### How Times Are Decided

- Date without a time → 23:59:59 that day; the chip shows only the date and weekday.
- An explicit clock time → that exact time. "今晚8点" means 20:00.
- Period only ("晚上买菜") → a default time (dawn 5, early morning 7, morning 9, noon 12, afternoon 15, dusk 18, evening 20); the chip marks the time as inferred. If that time has already passed and the date is explicit, it falls back to 23:59:59 that day rather than showing a made-up time.
- Bare hours 1–6 are read as afternoon ("3点开会" = 15:00); but if the result lands today and the morning reading hasn't passed yet, morning wins (saying "6点起床" at 5am = today 06:00). Saying "6点起床" at 19:00 yields tomorrow 18:00 — a known edge of this heuristic.
- Time only, no date, and the time has passed → rolls to tomorrow; the chip explicitly says "tomorrow".
- With an explicit date, never rolls forward: saying "今天下午3点" at 16:00 is simply overdue, and the chip says so honestly.
- Nothing recognized → the view's default applies (Today view 23:59, Upcoming view next day 09:00, others no date).
- **Time ranges**: phrases like "3点到5点" are parsed into a planned start/end (`startAt` / `endAt`) — the due date equals the start, and the range leaves the title. Both ends follow the same clock rules (bare 1–6 read as afternoon); when the end is not after the start it rolls to the next day ("晚上11点到凌晨1点" = 23:00 to 01:00 next day); weak periods like "今晚" apply to the end as well. Ranges render as blocks in the calendar week/day views. Mixed notations across the two ends (e.g. "3点到17:00") and the leading/trailing cluster rules are unchanged — a range in the middle of a sentence is never consumed.

### English Syntax

English syntax is independent of the UI language: "tomorrow 3pm" works in the Chinese UI, and "明天" works in the English UI.

- Date without a time (`tomorrow`, `dec 25`) → 23:59:59 that day, same as Chinese.
- Period only (`morning`, `afternoon`, `evening`) → default times 09:00, 15:00, 20:00 respectively, matching Chinese 上午/下午/晚上; the chip marks the time as inferred. `tonight` means 20:00, `noon` 12:00, `midnight` next day 00:00.
- `3pm`, `3:30pm`, `3 pm`, `at 3` all parse; `at 3` without am/pm uses the same bare-hour heuristic as Chinese (hours 1–6 read as afternoon).
- `in 2 hours`, `in 30 minutes`, `in 3 days`, `in 2 weeks` add the offset to the current moment; the chip shows the exact time.
- `next friday` means Friday of next week (aligned with 「下周五」); `this friday` is not recognized at all if this week's Friday has passed — the text stays in the title (aligned with 「本周五」); bare `friday` picks the nearest future Friday.
- Abbreviations are both weekday words and ordinary words: bare `sat`/`sun`/`mon` are consumed only when they look like dates (lowercase, not followed by an ordinary word, not preceded by a pronoun) — `Sat down`, `Sun Microsystems`, `SAT scores`, `Mon ami` all stay verbatim. Weekday words relax when paired with `next`/`this`/`on`.
- Month names count as dates only when adjacent to a day number: `May the force be with you`, `march forward`, `April is nice` are not dates; greetings like `good morning` are never recognized.
- English dates also honor leading/trailing clusters only: the mid-sentence `friday` in "call mom on friday please" stays untouched.

<details>
<summary><b>Deliberately unrecognized patterns</b> (so title words are never mistaken for dates)</summary>

None of the following are parsed:

- Past-directed: 昨天、前天、上周三、去年
- Recurrence phrases: 每天、每周三、每月15号、工作日 (use the recurrence rules in the detail pane instead)
- Quantifiers: 下周三个人来面试、本周三场比赛、一周三次、5点半价门票
- Ordinals and measure words: 第3点、3点注意事项、2点建议、3点方向
- Ranges: 周一到周五、3点到5点、15:00到17:00
- Vague / relative durations: 3天后、半小时后、10点差5分、10点左右、上午10点光景
- Decimal points: 沪指涨1.5点
- Elliptical forms: 15号、11月、11/20、11.20、2026-11-20T15:00
- Proper names and fixed words: 周六福、周一围、下午茶、早上好、今日头条、明早期瓷器、下周日程、今日志导出
- Purely numeric tags: `#123`, `issue#123`, `C#开发教程`

When `#project` matches no existing project, a non-clickable notice "未找到「X」" appears and the text stays in the title; when multiple projects share the name, it doesn't guess — it shows "有 N 个「X」，未指定项目".

</details>

<details>
<summary><b>Date-time picker & keyboard operation</b></summary>

The due-date and reminder popovers contain Polaris's own drawn calendar, not a system dialog. Quick chips on top, the month grid in the middle, and a time groove below (hour : minute + period word) with ±15-minute buttons. Use the "Clear due date" button to remove a date.

| Key | Action |
|---|---|
| `←` `→` | Previous / next day |
| `↑` `↓` | Previous / next week |
| `Home` `End` | This week's Monday / Sunday |
| `PageUp` `PageDown` | Previous / next month |
| `Shift PageUp` `Shift PageDown` | Previous / next year |
| `Enter` `Space` | Select the day and jump to the time field |

Type digits directly in the time field: "1830" takes four keystrokes, a lone "9" works too; filling the hour auto-advances to minutes. `↑` `↓` step ±1 within the field with wraparound (23→00, 59→00); `Shift ↑` `Shift ↓` equal the ±15 buttons — shifting 15 minutes as a whole without crossing the day. `Home` `End` take the field's min/max, `Enter` commits and closes the popover.

Three states look different on the grid: the selected day is solid teal, today is a teal outline with a dot below, and the draft day (when nothing is set) is a dashed teal frame. The "Today" button never sets a time in the past — if the current moment has passed the default, it rolls to the next 5-minute mark.

**Recognition bar keyboard & accessibility**: `Tab` moves from the input to "keep as text" and then across the chips; `Enter` or `Backspace` cancels a recognition; `Esc` clears the whole draft. After a keyboard cancel, focus stays inside the recognition bar instead of jumping back to the input. Date-only input like "明天下午3点" with no task name blocks `Enter` and announces "还差一个任务名" to screen readers. During IME composition, `Enter` does not submit.

</details>

## Tech Stack

| Category | Technology | Version |
|---|---|---|
| Runtime | Electron | 45.3 (Chromium 156 / Node 24) |
| Build | electron-vite / Vite / TypeScript | 6.0 / 8.3 / 7.0 |
| UI | React / Tailwind CSS / Motion / Zustand | 19.3 / 4.3 / 14.12 / 5.1 |
| Data | better-sqlite3 / rrule / zod | 13.0 / 2.8 / 4.6 |
| Updates | electron-updater / DOMPurify | 6.8 / 3.4 |
| Logging | electron-log | 5.4 |
| Packaging | electron-builder (NSIS) | 26.18 |
| Icons & dates | @phosphor-icons/react / date-fns | 2.1.10 / 4.4 |

Fonts: Manrope (headings), Inter (body), Noto Sans SC (Chinese), Geist Mono (numbers and time).

## Architecture

```text
┌────────────────────────────────────────────────────┐
│ Renderer (React 19 + Zustand + Motion)              │
│ Views / detail / palette / reminder / settings /    │
│ update dialog                                       │
└───────────────────┬────────────────────────────────┘
                    │ window.polaris (preload contextBridge)
┌───────────────────▼────────────────────────────────┐
│ Main (Electron 45)                                  │
│ IPC + zod · SQLite · reminder scheduling · tray ·   │
│ auto-launch · global hotkey · updates · local MCP · │
│ splash                                              │
└────────────────────────────────────────────────────┘
```

- The main process owns window lifecycle, SQLite, reminder scheduling, tray, launch-at-login, the global hotkey, online updates, and the local MCP server; the renderer runs under `contextIsolation` + `sandbox` with no direct Node access.
- `src/preload/index.ts` exposes a typed `window.polaris` via `contextBridge`; data IPC arguments are validated with zod in `src/main/ipc.ts`.
- `src/shared/` holds types, the theme registry, recurrence computation, quick-add parsing, attachment limits/helpers, CSV export, and ICS import/event expansion shared by both processes — no duplicated implementations.
- The database lives at Electron's `userData/polaris.db` in WAL mode; tasks use soft deletion, restored by undo and trash recovery, with retention rules in `src/shared/retention.ts`.
- The reminder window reuses the same renderer entry, loading `ReminderView` via `#/reminder/<taskId>`; the splash is a second renderer entry `splash.html` with theme, UI language, and version injected by the main process — correct colors and copy from the first frame. The page only reveals itself once styles and fonts are ready, and the main process waits for that signal before showing the window, so a cold dev start never flashes an unstyled page.
- Update state flows one way: the main process pushes snapshots over `update:state` (the app's only push channel); the renderer never derives progress on its own.
- There is no router in the renderer — views, project filters, the selected task, and palette state all live in Zustand.

For finer module boundaries and modification notes, see [CLAUDE.md](CLAUDE.md).

## Quick Start (Development)

Prerequisites:

- Windows 11 (target platform)
- Node.js and npm (verified dev environment: Node 26.13 / npm 11.20)

```bash
npm install
npm run dev
```

> [!TIP]
> If the Electron binary is missing after install (npm 11 blocks lifecycle scripts by default), run `node node_modules/electron/install.js`. The `allowScripts` list in `package.json` names the dependencies that need install scripts.

Common commands:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the electron-vite dev server |
| `npm run typecheck` | TypeScript checks for main + renderer |
| `npm run build` | Build to `out/` |
| `npm run smoke` | Launch the real app and run smoke tests (requires `npm run build` first) |
| `npm run verify:themes` | Theme contrast and registry invariant checks |
| `npm run verify:type` | Type scale invariant checks (14 `--type-*` steps, only 400/500/600 weights) |
| `npm run verify:datetime` | Date-time pure-function invariant checks ("Today" never lands in the past, etc.) |
| `npm run verify:pure` | Quick-add parsing + trash retention + MCP client config truth-table checks (pure Node, no Electron) |
| `npm run preview` | Preview the production build |
| `npm run build:win` | Build and produce the NSIS installer (`--publish never`, no upload) |
| `npm run build:mac` | Build and produce the macOS installer |
| `npm run release:win` | Build and publish to GitHub Releases (requires `GH_TOKEN`) |
| `npm run make:icon` | Regenerate app icons (png/ico/icns) and the tray icon |

During development, closing the main window only hides it to the tray; end `npm run dev` via the tray's "Quit" or `Ctrl+C`. First launch shows a one-time welcome page in the main window where you can pick a theme (change it anytime in Settings → Appearance); at the bottom, "On a new computer or after a reinstall? Restore from a backup" takes you straight to Settings → Data & backup to import one. It also seeds a set of step-by-step guides: from "Step 1 · Create a task" to "Step 10 · Delete it, then restore from Trash", one task per step, with the how-to in its notes — follow them once and you know the main flows. The guides are created once on first install; delete them and they never come back, and your own tasks and projects are untouched. In development, `POLARIS_WELCOME=1 npm run dev` forces the welcome page for preview (unpackaged builds only).

## Directory Structure

```text
src/
  main/        Electron main process, SQLite, IPC, reminders, tray, auto-launch, hotkey, updates, MCP
  preload/     contextBridge API
  shared/      Shared types, theme registry, recurrence, quick-add parsing, MCP client templates, CSV/ICS export, ICS import and event expansion
  renderer/
    index.html
    splash.html    Splash screen (separate small-window entry)
    src/
      components/  Views, detail, palette, reminder, settings, update dialog, toasts
      lib/         Date formatting, stats derivation, focus traps
      stores/      Zustand state
      styles/      Single stylesheet globals.css
scripts/       Smoke-test launcher, theme/date/pure-function verify scripts, icon generation
design-system/ Polaris brand system, tokens, component specs
build/         App icons and installer resources
```

## Development Workflow

The repo uses `main` as its primary branch, with no CI workflow — every check runs locally. Recommended flow:

1. Change code and verify interactions with `npm run dev`.
2. Run `npm run typecheck`.
3. Run `npm run build && npm run smoke`; if you touched themes add `npm run verify:themes`, if you touched font sizes or weights add `npm run verify:type`, if you touched `lib/dateTime.ts` add `npm run verify:datetime`, and if you touched `shared/quickAddParse.ts` / `shared/retention.ts` / `shared/mcpClients.ts` run the seconds-fast `npm run verify:pure` first for quick feedback.
4. For visual results, rebuild with the harness first via `POLARIS_HARNESS=1 npm run build` (production builds strip the screenshot code — shooting without it silently produces nothing), then `POLARIS_SHOT=<mode> npx electron .` to capture into the repo root (mode list in the collapsed block below); afterwards run `npm run build` once to restore the production state. Add `--user-data-dir` when verifying to avoid rewriting the theme in your real profile directory. For English-UI screenshots add `POLARIS_LOCALE=en` (first-launch seeds and capture selectors follow the language); they are archived in `screenshots/en/` and referenced by `README.en.md`.
5. Release: bump the version in `package.json` → commit and create an annotated tag → **push main and the tag first** (otherwise electron-builder may race and create the tag on an old HEAD) → set `GH_TOKEN` and run `npm run release:win`. After publishing, verify the Release has all three assets: `Polaris-Setup-<version>.exe`, `.blockmap`, `latest.yml` (electron-builder occasionally drops uploads silently — patch missing ones with `gh release upload --clobber`); if the Release sits in DRAFT, promote it with `gh release edit --draft=false`.

<details>
<summary><b>POLARIS_SHOT screenshot mode list</b></summary>

Modes include `detail`, `palette`, `projects`, `reminder`, `reminder-detail`, `settings` / `settings-general` / `settings-data` / `settings-mcp` / `settings-about` (each opens the standalone settings window on its own section; the MCP shot enables the service for the token row and client config card, then restores it), `sidebar-collapsed`, `theme-menu`, `palette-theme`, `toast`, `recurrence`, `parse`, `parse-past`, `parse-notice`, `parse-blocked`, `due-picker`, `due-clear`, `trash` and their `light-` variants, plus dark-only `trash-confirm` (the trash delete-forever confirm dialog), `welcome` (the first-run welcome with the six-theme picker), and `scrolled` (the compact title bar at the bottom of a list), `narrow` (shrinks the window to 1100×800 before shooting the detail pane), `calendar` (self-seeds eight tasks scattered across the current month including overdue and one completed, hard-deletes them afterwards), `matrix` (shoots the matrix with first-launch sample data) and `stats` (seeds a spread of completions across the past week before shooting stats, then cleans up), `themes` (captures all six themes' main view, the expanded theme menu, and the theme picker), and `splash` (captures the splash in all six themes without touching the main window's theme). Trash screenshots self-seed two deleted tasks and hard-delete them afterwards. README screenshots are archived in `screenshots/` (Chinese UI) and `screenshots/en/` (English UI).

</details>

Build artifacts:

- `dist/Polaris-Setup-<version>.exe`: NSIS one-click installer, installs into the current user's directory, no admin rights, auto-launches when done.
- `dist/Polaris-Setup-<version>.exe.blockmap` and `dist/latest.yml`: delta-download and version metadata for online updates, uploaded alongside the installer on release.
- `dist/win-unpacked/Polaris.exe`: portable unpacked build.
- `npm run build:mac` is also available (macOS packaging config, icon `build/icon.icns`); the primary target platform remains Windows 11.

## Testing

The repo has no unit-test framework like vitest/jest and no lint script. Automated checks are the smoke tests, theme verification, type-scale verification, date-time verification, and the fast pure-function verification:

```bash
npm run build
npm run smoke
npm run verify:themes
npm run verify:type
npm run verify:datetime
npm run verify:pure
npm run check:brands
```

- **Brand-term guard** (`npm run check:brands`, enforced by the pre-push hook) scans tracked files, every commit message, tag annotations, and historical blobs, failing on any protected brand term; the terms are stored encoded so the guard script itself carries no plaintext.
- **Smoke tests** (`scripts/smoke.mjs`) launch real Electron and drive the UI via `webContents.executeJavaScript` — 210 named assertions covering the full chain from quick add to online updates. They use a temporary userData profile, never touch your real data, exit non-zero on failure, and print `POLARIS_SMOKE_FAILED ["assertion", …]` separately.
- **Theme verification** checks WCAG contrast across all six themes, registry invariants, and cross-family pairing.
- **Date-time verification** imports the renderer's pure functions directly with an injected clock, using literal expectation tables plus a full-day scan of 5760 real moments, then covers every 2026 DST transition across 7 time zones (17280 real moments total) — pinning down edges like "the Today button never lands in the past" that UI runs would only hit by chance.
- **Fast pure-function verification** (`npm run verify:pure`) skips Electron entirely, importing `shared/quickAddParse.ts`, `shared/retention.ts`, and `shared/mcpClients.ts` directly in Node to run — in seconds — the same Chinese/English parsing truth tables, false-positive counterexamples, undo state machine, and retention boundary tables as the smoke harness, plus the four MCP client config shapes and the fixed first-four/last-four short mask. The parsing/retention tables must be maintained in sync with the harness originals (`src/main/harness/assertions.ts` stays; E2E still runs them); the MCP config table has `shared/mcpClients.ts` as its single source.

All expected values are written as literals, never computed through the code under test; cross-process waits use condition polling, never fixed delays. Height assertions use sub-pixel rectangles; smoke emulates 125/150/200% display scaling and a 1024×536 low-resolution viewport via CDP. Details like segment widths, dividers, and small-font Chinese still rely on manual review. Visual checks go through `POLARIS_SHOT` screenshots (rebuild with the harness first — see workflow step 4); screenshots and smoke tests must run locally.

<details>
<summary><b>Assertion coverage breakdown</b></summary>

**Main chain**: quick add, detail editing, completion, delete and undo, command palette, theme switching, theme menu, launch-at-login, recurring tasks, the "next instance created" toast, write-failure feedback, and the full trash chain (delete to trash, restore to the main list, delete-forever confirm dialog and Esc cancel, empty trash, empty-state copy). Write-failure visibility is exercised by temporarily detaching the `tasks:update` / `tasks:delete` / `tasks:restore` / `tasks:list` / `tasks:delete-forever` channels to cause real persistence failures, verifying error copy, optimistic rollback, the undo button surviving a failed undo, and the toast clearing after a successful retry or manual dismissal; the production IPC handlers are restored afterwards. Trash retention boundaries (null / 29 days / exactly 30 days / ±1 ms / invalid / future) are pinned by `runRetentionAssertions()` with literal expectation tables, and the `deletedAt` field chain verifies empty on create, stamped on soft delete, cleared on restore. A first-run welcome guard checks the six themes, Start/Skip, and the completion flag on a fresh profile.

**Subtasks**: add / check / inline rename / delete in the detail pane, literal progress values on task rows and in the detail pane, re-reading the database to confirm persistence, new recurrence instances reset while old ones persist, subtasks cleared after the parent is deleted forever, plus v2 backups carrying subtasks and v1 backups importing despite lacking the `subtasks` field.

**Tags**: creating and attaching tags in the detail pane, task-row chips, sidebar counts and filter hit counts, tag deletion cascading chip cleanup, new recurrence instances inheriting tags, plus v3 backups carrying tags and associations while v1/v2 backups still import.

**Notes and the property row**: the formatting toolbar is hidden by default, notes fill the detail pane (at least 400px tall), the "Aa" floating toolbar never shifts the notes, bold and strikethrough persist, one Esc closes only the toolbar, pasted content is sanitized, and immersive writing expands then returns the text to the pane.

**Data folder**: copy into an empty folder (online consistent backup + automatic-backup folder following + pointer written + the session stays on the default location), adoption of an existing database (no overwrite, no copy, backup folder untouched), the pendingRestart status line replacing the description, the reset entry appearing only in the custom state, confirm-dialog cancel leaving the on-disk pointer untouched, same-path and file-path rejections, and reset being a no-op while not customized; the actual restart is not exercised by smoke (single process) and is covered by manual acceptance.

**Matrix**: palette direct navigation, four self-seeded tasks landing in the four quadrants with literal expectations, quadrant title order, count badges consistent with rendered rows, clicking a task row opens the detail pane.

**CSV export**: pure-function truth tables (contract header, RFC4180 escaping, INDENT subtasks, four-way priority mapping, local wall-clock due, trash filtering, verbatim full-text equality) plus a main-process fixture line-by-line export check in smoke.

**Calendar**: palette direct navigation, 42 cells, tasks placed by due date, no-due-date tasks excluded, month-flip labels and cell counts, the Today button returning to the current month, chips opening the detail pane, month chips never clipped, and the last row never sitting under the footer (the chipsFit / lastRowVisible guards); the year view's 12 month grids, task-day tint, year paging and Today reset, day-to-month drill and month-title return.

**Local MCP**: real HTTP round-trips (bearer token fetched via IPC) — initialize / tools/list / create task / list tasks / complete task / GET returns 405 / missing and wrong tokens get 401 / after regeneration the old token gets 401 and the new one 200 / connections refused when disabled; token shape pinned to `sk-` prefix + 64 hex chars, repeated reads return the same value; client config templates (four clients' JSON/TOML shapes and the fixed first-four/last-four mask) are pinned by the `verify:pure` truth tables.

**Online updates**: pure-function truth tables; dev-mode manual check answers unsupported without a dialog; synthetic snapshots drive found→progress→ready→later-stays-quiet→skip-stays-quiet; skip persistence and footer re-opening; HTML release notes rendered as rich text (an injected `<script>` is sanitized and never executes); the dev-mode install guard errors without killing the process; zero-jitter update dialog guards (speed null→value→null→100% verification, four snapshots with zero displacement of the panel's top edge and height, verification copy landing in its slot, restart showing "Restarting" feedback first with the guard erroring without killing the process, error snapshots resetting buttons to clickable).

**Tray & hotkey**: post-build menu labels are exactly four items; tray "Settings" summons the window and opens the Settings window; manual-check balloon copy truth table across seven states; dev-mode checks neither popup nor summon; hotkey on by default (including the fresh-profile custom-combo meta assertion), Settings round-trip, conflict degradation notice, a global re-bind guard (probes a free combo and re-binds through the list pencil's inline recorder, works even where the default is taken, restores afterwards), a view-navigation guard (each of the eight views switches on its default key and the active sidebar view follows), an app re-bind guard (view-today re-bound to the bare key 9 persists + focus-reload applies it + a conflicting re-bind is rejected + restore), hidden-window summon lands on "Today" with the input focused.

**Layout & focus**: Settings-window guards — minimum window (720×520) × both languages × all seven category pages with zero horizontal overflow; the MCP-on worst case measures the two-card structure (service card + client card), the token row folded into the service card, the mask shape (`sk-` + first 4 + five stars + last 4), middle hidden, the 16ch-wide box, the note slot wrapping, and Copy token / Reset token right-aligned on the same row; the on-screen config uses a `<token>` placeholder and never contains the mask or full token, the summary shows the server key and endpoint, the copy button stays in the toolbar, and the expand control's `aria-expanded` is wired; the data page measures the inline backup-interval chips, the draggable space-quota slider, the usage bar's limit color/state, and per-card feedback; the same page also measures the interval / usage / quota grid alignment at the default and minimum window widths, the "∞ Unlimited" toggle round-trip without shifting, the 80% tick on the usage bar, the copy button sitting on the path row, one feedback slot per card, and **Back up now** declining at the quota and then writing a real backup file once the quota is lifted (quotaGridAligned / dataPageLayout / backupNowWorks); the backup-restore chain measures the content preview, app settings travelling with an import only when opted in, the final event of import and export progress, the preview confirmation before importing, the cleanup entry appearing and one-click cleanup executing, the single-line failure notice in the card header, and the six read-failure categories with their Chinese and English copy (backupRestoreWorks); the main list measures the compact title bar appearing at the bottom and collapsing back at the top (compactHeaderWorks), with all four controls (new task / search / sort / display settings) plus progress, the full header's controls hidden while scrolled, and the + returning to the top with the add box focused; a layout guard checks nav-left / content-right, seven categories, About pinned last, and the About page's version matching the main process; a lifecycle guard checks the singleton (two sidebar entries never stack a second window), the About entry switching an open window, Esc closing, and reopening; a sidebar-collapse guard checks the 60px icon rail, texts visually hidden yet still readable for accessibility, hover titles in collapsed mode, project dots / tag initials / add button / settings icon sharing one center line (aligned), and width restored on expand. A CSV guard pins Export CSV as a plain button (no split chevron or popover leftovers) and a main-process fixture compares the exported text line-by-line against literals (escaping/INDENT/priority/wall-clock/completion); the 1024×536 low-resolution compact tier applies with no sidebar/main overflow. A footer-pin guard seeds 40 fixtures and measures the status bar's bottom edge pinned to the main scroller's bottom minus its bottom padding across top/mid/end scroll (sticky pinning, zero hop when it returns to flow at scroll end, so long lists never scroll the hints and version out of view). While scrolling mid-list, rows dissolve into the background through a 40px conditional fade band above the pinned bar (lit only while unscrolled content remains below; off at scroll end and short content so resting states and archives stay pixel-identical); the same guard pins fade opacity 1 at top/mid and 0 at end. The backup zero-jitter guard expands the automatic-backup accordion with three fixture backups at 1024×576 and asserts the rows render inside the stretched card while panel content height, footer top edge, outer frame and right-column height stay pixel-identical across expand and collapse. The top-edge anchoring guard verifies at 1280×843 that opening/closing About leaves the panel top edge, footer top edge, outer height, content height, and content width pixel-identical (the zero-growth dialog contract). Focus-ring scans cover five states — main view, detail pane, date popover, expanded theme menu, trash confirm dialog — failing if any ring matches its own fill/border color.

**Themes**: pair quick-toggle returns to the original theme after two clicks (verified for all three pairs); the six-theme matrix's `data-theme` / persistence / token application; the title-bar theme menu (all six rows in fixed order, opening focuses the current row, selection persists, `aria-expanded` resets after unmount, focus returns to the arrow, Esc closes only the menu); and typing "主题" in the palette hits six direct commands that apply on selection.

**Data layer**: same due moment sorts by priority high→low without earlier moments being reordered by priority; `completedAt` empty on create, written on completion, untouched by later title edits (`updated_at` does change), cleared on un-completion, re-stamped with a new moment on re-completion; completing a recurring instance keeps its timestamp while the generated next instance has none.

**Completed collapse & list scale**: the completed section collapses by default into one "Completed · N" row (hidden entirely at N=0), checking off only bumps the count without auto-expanding, expand renders / collapse unmounts / view switch resets; a 1200-task seeded list renders windowed (`content-visibility`), with literal row heights in regular and compact tiers, stable scroll anchoring, an interactive bottom row, and off-screen check-offs and exit animations converging.

**Incremental refresh & field-level rollback**: focus revision gating — migration 7's triggers write a revision number, focus with an unchanged number skips the full fetch (main-process `tasks:list` call counts as the discriminator), external writes force a fetch on focus, and self-writes stamp the number so focus stays quiet; under a subtask concurrency race, a failed rename rolls back only the name field without erasing a concurrently successful check-off.

**Stats & projects**: stats view direct navigation; today / this week / lifetime / on-time rate consistent with seed-data literals; 7-day bars and 30-day line round-trip; bar value labels and y-axis ticks; an accessible daily data table; bars stacked by project color with a legend and hover breakdown, today's bar at full color with earlier days dimmed and restored on hover, falling back to the accent color when "no project" is the only kind; clicking a trend day, a project row or the This week card jumps to Completed with a filter whose row count matches the stat, and clearing it restores everything; tasks still mapped after a project rename in the UI, tasks falling to "no project" after UI deletion (confirm dialog) via foreign-key SET NULL.

**Date-time picker & reminder window**: no native `datetime-local` inside popovers; the calendar always has 42 cells and exactly one tab stop; all five popover forms stay under 420px with zero scrolling; selecting a day preserves hour/minute and zeroes seconds/ms; `aria-valuenow` always equals the persisted moment; up/down wraparound; the "1830" typing flow; ±15 hour carry and keyboard equivalence; half-typed digits never write wrong values; "Today" never lands in the past; Esc closes only the popover; clearing works. The reminder window uses `capturePage` to sample real painted pixels, verifying a single opaque surface filling the window with no padding, radius, or border, and the title not crushed under long project names; theme switches while the reminder is open verify cross-window sync. First-frame color assertions wait for "correct color", not just "ready" — otherwise painting wrong first and correcting later would pass.

**Quick-add parsing** runs in two layers:

- `runParseAssertions()` runs in the main process with a fixed clock: Chinese syntax truth tables + English syntax truth tables (relative days, weekdays, times, offsets, month-days, English priorities; fixed clock 2026-11-12 10:30), an English false-positive counterexample table (`May the force be with you`, `sat down`, `march forward`, `join 2 hours`, mid-sentence dates, etc. must stay verbatim), English recognition-cancel cases, invariant checks over 2000 randomly concatenated inputs (title must equal the original minus token spans, spans ascending and non-overlapping, at most 4 tokens), undo state-machine checks over 300 random edit sequences, priority values, duplicate project names, full-width project names, long-input performance, and format truth tables.
- The UI side verifies recognition chips, undo never eating characters, `#project` mapping, zero regression on view defaults, empty-title blocking and announcements, the IME guard, focus ownership after keyboard cancels (including cancelling the last chip), `Esc` inside the recognition bar while the inspector is open, case-insensitive cancels, priority persistence, drafts surviving view switches, cross-project receipts, the task list never moving when the recognition bar or submit receipt appears, the title and quick-add box never moving when switching between long and short lists, English input chip display and submission (`Call mom tomorrow 3pm` → title stripped to `Call mom`, due tomorrow 15:00, cancelling chips never rewrites the input), and the recognition bar not wrapping at 980px and 1280px (with the detail pane open). Failure receipts are verified by temporarily detaching the `tasks:create` channel in the main process to cause a real IPC failure.

**Motion end states**: the `checkDrawn` assertion requires the checkmark's `stroke-dashoffset` to be `0px`; `checkDrawnReduced` sets `prefers-reduced-motion: reduce` via CDP, remounts the checkmark, and asserts the end state. Details like segment widths, dividers, and small-font Chinese under reduce still rely on manual review.

</details>

## Coding Conventions

- TypeScript runs with `strict`; `@shared` and `@renderer` are relative-path aliases that must be maintained in both `tsconfig.*.json` and `electron.vite.config.ts`.
- Existing code style: 2 spaces, single quotes, no semicolons. The repo has no ESLint or Prettier — type checking is the primary static guarantee.
- New data operations must touch four places in sync: `src/shared/types.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/db.ts`, with zod validation on inputs.
- Database migrations append in `PRAGMA user_version` order; never modify already-released migration blocks.
- Times are stored uniformly as ISO UTC strings; date grouping and formatting happen only in the renderer.
- Recurrence follows RFC 5545 RRULE, advancing by local wall-clock time; COUNT and UNTIL are not accepted.
- UI copy is authored in Simplified Chinese (with English translations); when changing the UI, follow the existing tokens and component specs — don't introduce new visual directions.
- When behavior, commands, or known limitations change, update this README (and its Chinese counterpart) in the same change.

## Design System

The brand system lives in [`design-system/polaris-design/`](design-system/polaris-design/): one north star, one teal signal; night is cold ink, day is warm porcelain.

- [Design language & craft rules](design-system/polaris-design/SKILL.md)
- [Color, font, spacing, radius & motion tokens](design-system/polaris-design/references/tokens.md)
- [Component specs](design-system/polaris-design/references/components.md)
- [Platform & font-loading mapping](design-system/polaris-design/references/platform-mapping.md)

The live implementation (`src/renderer`) is this design system's applied screen preview.

## Known Limitations

**Quick add & dates**

- Only leading and trailing date clusters are recognized; mid-sentence dates are never touched. Bare hours 1–6 read as afternoon — saying "6点起床" at 19:00 yields tomorrow 18:00.
- Dates and weekdays are computed in the machine's local time zone. Outside China's time zone, colloquial Chinese "今天" / "周三" may fall on different day boundaries than expected.
- Recognition cancels are accounted by "how many times that text was recognizably present": deleting one occurrence lets another be re-recognized; same-text matches blocked by rules don't count.
- Quick add doesn't recognize tag syntax (`#` is taken by projects); tags are edited only in the detail pane. Tag and project filters are mutually exclusive — picking one clears the other.
- Natural-language parsing is bilingual and independent of the UI language: English date words work in the Chinese UI, and "明天" / "下周三" work in the English UI. English covers only the syntax listed in [English Syntax](#english-syntax); vague expressions like `next month` or `end of week` are not parsed; neither language parses recurrence rules (use the detail pane).

**Reminders & recurrence**

- Reminders require Polaris to be running; closing the window to the tray is enough, and reminders missed while quit fire on next launch. The global hotkey likewise works only while the app runs.
- Reminders use a self-drawn bottom-right window, not Windows Toast; system Do Not Disturb does not block them.
- Completing a recurring task advances the series; un-completing does not roll back an already-generated next instance. The next instance copies subtask titles and order but resets all check states to undone.

**Tasks & data**

- Subtasks have no drag-to-reorder — order is fixed to insertion order; subtasks don't participate in the stats view and aren't individually restorable from the trash (they persist or purge with their parent).
- Undo keeps only the most recent deletion; consecutive deletes overwrite the previous one.
- The trash retains items for 30 days; expiry purging happens at startup and when opening the trash, not on a background timer. "Delete forever" and "Empty trash" are irreversible. Restoring an overdue task re-arms its reminder per existing semantics.
- Completion timestamps (`completed_at`) are recorded since database migration 4. Older tasks completed before that have an empty field — the real moment was never stored, and `updated_at` is not used to guess it. The stats view counts these legacy tasks toward lifetime completions and project distribution but not toward today/this week, trends, or the on-time rate, noting the "no recorded time" count below the trend.
- Backups include subtasks since `schemaVersion: 2`, tags with associations since `schemaVersion: 3`, and attachment files since `schemaVersion: 5`; importing older backups still succeeds, just without the newer data.
- CSV export is a one-way exit (standard canonical columns + extensions): recurrence, reminders, attachments and comments are not exported. CSV import was removed (2026-11-19 decision); full ZIP import (merge by ID, attachments included) or legacy JSON import is the only way in.
- Automatic backups run on the configured interval (checked at startup and hourly while running; one is written whenever the newest exceeds the interval). Export manually for an immediate snapshot. The interval sits right on the automatic-backup card; past automatic backups live in the "View backups…" dialog under Settings → Data backup, where each can be imported, saved as a copy, or deleted (with confirmation).
- The data folder accepts any folder. When it lives inside a cloud-sync folder, the app collapses the database into a single file on quit (removing WAL-sidecar version skew) and checks for external changes at the next launch (another device's sync / an unclean previous exit, bilingual notice); but **concurrent use on multiple devices remains unsupported** — SQLite has no cross-machine locking, so simultaneous writes end in last-writer-wins plus the sync client's conflicted copies. Use devices serially. The location pointer lives at the root of the default app-data folder as `data-location.json`; deleting it falls back to the default location (your data remains in the original folder — point back at it to recover).
- Sample tasks are a one-time tutorial generated on first install only; deleting them does not bring them back, and there is no manual "Load samples" entry. To wipe everything, delete `polaris.db` in the data folder (visible under Settings → Data & backup → Data folder).

**Integrations & updates**

- Local MCP is off by default, binds only to 127.0.0.1, and requires `Authorization: Bearer <token>` (shown as a fixed first-four/last-four short mask in Settings → Local MCP; one-click full-string copy; missing or wrong gets 401). Existing client configs need the token header after upgrading; if port 3737 is occupied, Settings shows a notice.
- Task data is never uploaded: update checks reach GitHub Releases, but task content is never uploaded; when the data folder lives inside your cloud-sync folder, the upload is done by your own cloud-drive client (Polaris itself still never goes online or uploads). Updates apply only to packaged installs; dev / smoke / screenshot runs never check for updates (zero network requests).
- "Skip this version" only stops the automatic popup; that version still downloads and installs on quit.

**Window & themes**

- The window background stays opaque; Mica is not yet enabled as a visual layer. `backgroundMaterial: 'mica'` is reserved for a transparent-title-bar experiment once the UI stabilizes.
- The theme choice is stored in `localStorage` under `polaris-theme` (values `dark` / `light` / `dusk` / `sand` / `sky` / `green`); with nothing stored, the app starts from the system light/dark preference. The theme registry lives in `src/shared/themes.ts`, shared by main and renderer.
- In development the launch-at-login entry points at `electron.exe`; packaged builds point at the real install path.
- In dev mode Vite may note that the `React DevTools global hook` is shimmed and Fast Refresh is disabled; builds and runtime are unaffected.
