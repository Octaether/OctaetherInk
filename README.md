<p align="center">
  <img src="app/web/public/icon.svg" width="88" height="88" alt="Octaether Ink icon">
</p>

<h1 align="center">Octaether Ink (OI)</h1>

<p align="center">
  <b>Local‑first, block‑based notes.</b> Plain‑text <code>.oi</code> files you own, with text, math, chemistry, code, TikZ drawings, tables, plots, calendars, boards, pictures, videos, and callouts in one note, and an AI of your own to write them.<br>
  Works in the browser today; desktop, iPad, and phone apps come next.
</p>

<p align="center">
  <a href="https://ink.octaether.com"><b>Open the web app</b></a> ·
  <a href="#quick-start">Run it locally</a> ·
  <a href="#using-octaether-ink">User guide</a> ·
  <a href="#deploy">Deploy</a> ·
  <a href="#roadmap--todo">Roadmap &amp; TODO</a> ·
  <a href="#specification">Specification</a> ·
  <a href="#support">Support</a> ·
  <a href="#license">License</a>
</p>

![A note about the SN2 reaction in a vault: file sidebar, properties at the top, a callout, and an electron-pushing mechanism](doc/Edit.png)

> **Current version: 1.5.5**, file format `Format: Oi 1`. See the [roadmap](#roadmap--todo) for future plans.

## Contents

- **Start**
  - [Highlights](#highlights)
  - [Quick start](#quick-start)
- **Use**
  - [Using Octaether Ink](#using-octaether-ink)
    - [1. Get started](#1-get-started)
    - [2. Write](#2-write)
    - [3. Blocks](#3-blocks)
      - [Table](#table)
      - [Plot](#plot)
      - [Calendar](#calendar)
      - [Board](#board)
      - [Ink](#ink)
      - [Chemistry](#chemistry)
    - [4. Find your way](#4-find-your-way)
    - [5. Theme](#5-theme)
    - [6. AI](#6-ai)
    - [7. Make it yours](#7-make-it-yours)
    - [8. Good to know](#8-good-to-know)
  - [Syntax at a glance](#syntax-at-a-glance)
- **Project**
  - [Roadmap & TODO](#roadmap--todo)
    - [Done](#done)
    - [Next](#next)
    - [Later](#later)
    - [Known limits](#known-limits)
  - [Deploy](#deploy)
  - [Support](#support)
- **Design** · [Specification](#specification)

<details>
<summary><b>Specification: every section</b> (§1–16)</summary>

- [1. Goal & principle](#1-goal--principle)
  - [Requirement](#requirement)
  - [Non-goal (for now)](#non-goal-for-now)
  - [Principle](#principle)
- [2. Naming convention](#2-naming-convention)
- [3. Architecture](#3-architecture)
- [4. Tech stack & dependency policy](#4-tech-stack--dependency-policy)
- [5. Data layer](#5-data-layer)
  - [5.1 Vault layout: your notes + one `.oi/` folder](#51-vault-layout-your-notes--one-oi-folder)
  - [5.2 A note, end to end](#52-a-note-end-to-end)
  - [5.3 Syntax rules (normative)](#53-syntax-rules-normative)
  - [5.4 Property syntax (the same everywhere: note top, block `{…}`, meta files)](#54-property-syntax-the-same-everywhere-note-top-block--meta-files)
  - [5.5 Reserved block properties (the envelope, owned by the host)](#55-reserved-block-properties-the-envelope-owned-by-the-host)
  - [5.6 Layout: every container is a module, so new layouts plug in](#56-layout-every-container-is-a-module-so-new-layouts-plug-in)
  - [5.7 Style, preset, per-block theme](#57-style-preset-per-block-theme)
  - [5.8 Asset & data (large data stays out of the note)](#58-asset--data-large-data-stays-out-of-the-note)
  - [5.9 Macro](#59-macro)
  - [5.10 Robustness, versioning, portability](#510-robustness-versioning-portability)
  - [5.11 Bundle (`.zip`)](#511-bundle-zip)
  - [5.12 Meta file & setting precedence](#512-meta-file--setting-precedence)
- [6. Rendering layer](#6-rendering-layer)
  - [6.1 Pipeline](#61-pipeline)
  - [6.2 Incremental rendering: re-render only what changed](#62-incremental-rendering-re-render-only-what-changed)
  - [6.3 Layout protocol (container modules)](#63-layout-protocol-container-modules)
  - [6.4 Theme protocol (mandatory for every module)](#64-theme-protocol-mandatory-for-every-module)
  - [6.5 Math: own parser → MathML with a source map](#65-math-own-parser--mathml-with-a-source-map)
  - [6.6 Chemistry: own structure syntax, and chemfig, parsed and drawn from zero](#66-chemistry-own-structure-syntax-and-chemfig-parsed-and-drawn-from-zero)
  - [6.7 Plot & TikZ](#67-plot--tikz)
  - [6.8 Table, Calendar & Event](#68-table-calendar--event)
  - [6.9 Built-in render engine](#69-built-in-render-engine)
  - [6.10 Export](#610-export)
- [7. Editing layer](#7-editing-layer)
  - [7.1 Interaction model](#71-interaction-model)
  - [7.2 Editor kind (a module picks one or more)](#72-editor-kind-a-module-picks-one-or-more)
  - [7.3 Styling: four entry points, one command system](#73-styling-four-entry-points-one-command-system)
  - [7.4 Resize, move, align](#74-resize-move-align)
  - [7.5 Operation, undo, save (collaboration‑ready from day one)](#75-operation-undo-save-collaborationready-from-day-one)
  - [7.6 Handwriting (the Notability replacement)](#76-handwriting-the-notability-replacement)
  - [7.7 Mobile](#77-mobile)
  - [7.8 Editing part of a rendered block (source map)](#78-editing-part-of-a-rendered-block-source-map)
- [8. Module & plugin platform](#8-module--plugin-platform)
  - [8.1 Module vs plugin](#81-module-vs-plugin)
  - [8.2 Manifest (`Manifest.oi`, a property document)](#82-manifest-manifestoi-a-property-document)
  - [8.3 Interfaces (TypeScript, abridged)](#83-interfaces-typescript-abridged)
  - [8.4 Host guarantee vs author obligation](#84-host-guarantee-vs-author-obligation)
  - [8.5 Extension point: plugins (and modules) extending modules](#85-extension-point-plugins-and-modules-extending-modules)
  - [8.6 Switch (almost) everything on and off](#86-switch-almost-everything-on-and-off)
  - [8.7 Sandbox & permission](#87-sandbox--permission)
  - [8.8 Distribution: open to everyone, no hosting cost](#88-distribution-open-to-everyone-no-hosting-cost)
  - [8.9 Catalog](#89-catalog)
- [9. Transfer, sync, collaboration, history](#9-transfer-sync-collaboration-history)
  - [9.1 Transfer path (the fastest available one wins)](#91-transfer-path-the-fastest-available-one-wins)
  - [9.2 Pairing & session](#92-pairing--session)
  - [9.3 Sync protocol (one protocol for send and sync)](#93-sync-protocol-one-protocol-for-send-and-sync)
  - [9.4 Merge rules (no IDs needed)](#94-merge-rules-no-ids-needed)
  - [9.5 Network reality (these will happen)](#95-network-reality-these-will-happen)
  - [9.6 History: a git‑like version tree (`History` plugin)](#96-history-a-gitlike-version-tree-history-plugin)
  - [9.7 Real-time collaboration (`Collab` plugin)](#97-real-time-collaboration-collab-plugin)
  - [9.8 Bluetooth details](#98-bluetooth-details)
- [10. Code execution](#10-code-execution)
- [11. UI, theme, hotkey, setting](#11-ui-theme-hotkey-setting)
  - [11.1 Minimal by default, everything reshapeable](#111-minimal-by-default-everything-reshapeable)
  - [11.2 Command, hotkey, gesture, keymap preset](#112-command-hotkey-gesture-keymap-preset)
  - [11.3 Theme & palette](#113-theme--palette)
  - [11.4 Setting: every setting explains itself](#114-setting-every-setting-explains-itself)
  - [11.5 International from day one](#115-international-from-day-one)
  - [11.6 Accessibility](#116-accessibility)
  - [11.7 Theme CSS](#117-theme-css)
- [12. Platform & packaging](#12-platform--packaging)
  - [12.1 Capability matrix](#121-capability-matrix)
  - [12.2 Target & distribution](#122-target--distribution)
- [13. Performance budget](#13-performance-budget)
- [14. Security, privacy, testing](#14-security-privacy-testing)
  - [14.1 Security & privacy](#141-security--privacy)
  - [14.2 Testing](#142-testing)
- [15. Risk](#15-risk)
- [16. Decision log & open question](#16-decision-log--open-question)

</details>

- [License](#license)

---

## Highlights

- **Your notes are plain text.** A `.oi` file reads in any editor and diffs in git. Markdown lines are blocks by themselves; any other block starts with its type and a colon (`Math: x^2`, `Code: Python`), with its settings in braces before the colon (`Math {Numbered: True}:`), the same for every block.
- **Markdown's symbols still work.** Three backticks and `$$` are *aliases* of `Code:` and `Math:`, so Obsidian notes open as they are. Every alias can be switched off or changed.
- **Everything is a block, and blocks hold blocks.** Paragraphs, list items, math, code, mechanisms, TikZ drawings, tables, plots, calendars, boards, pictures, callouts, columns, and properties. Any block type also works inline: `{Chem: 2H_2 + O_2 -> 2H_2O}`.
- **Tables, plots, and calendars that work together.** Type into a table like a spreadsheet, or edit a `.csv` or Excel sheet in place; plot functions and table columns like Desmos, in 2D and 3D; plan in a calendar with repeats and breaks. A plot or a calendar finds a table by its title and follows it.
- **Themes that reshape the app.** *Classic* (as in Obsidian), *Folio* (Swiss), *Desk* (paper on a desk), *Dock* (one calm column), *Notebook* (as in OneNote), *Paper*, and *HighContrast*, each in light and dark. Change any of them (layout, colors, fonts, each block's colors), keep yours on the device or in the vault, share it as a file, and give one note or one block its own.
- **Obsidian‑style app.** A vault is a folder on your disk. Tabs, split panes, a file sidebar, search, a graph view, `[[links]]`, and an optional Property block. No folder at hand? A **quick note** stays in the browser until you move it into a vault.
- **Handwriting, kept as text.** A pen, a pencil, and a highlighter with pressure, and an eraser; strokes are picked, moved, turned, scaled, and recolored like anything on a Board. Write on a Board, between blocks (a writing area appears), on a paragraph (the ink follows its word), or in the margin; import a PDF or PowerPoint slides, write on their pages, and export them back with the ink. Each stroke is one line of the note.
- **Own renderers.** TeX → MathML, our own chemistry syntax and chemfig, a TikZ subset, Markdown, an HTML cleaner, and a code highlighter, all themed and click‑to‑edit. A drawing tool, like ChemDraw, edits structures and boards.
- **An AI of your own.** Connect Claude, OpenAI, Gemini, DeepSeek, OpenRouter, or a model on your computer with your own key; it writes real blocks, previewed before anything enters the note, and works in your vault in a chat. No account and no server of ours.
- **Every key is yours, everything switches off.** Rebind any command, chain commands in macros; `Ctrl+Z` works everywhere. Every block type comes from a module and every system function from a plugin, each with its own switch and settings.

---

## Quick start

**Use it:** open **[ink.octaether.com](https://ink.octaether.com)**. In Chrome or Edge a vault is a folder on your disk; every browser keeps quick notes. It installs as an app, opens at once, and works offline. **Open the welcome guide** on the start screen: a small vault with a note per block, each with steps to try, and examples that combine them.

**Develop:**

```bash
npm install
npm run dev       # web app at http://localhost:5173
npm test          # 825 tests: format, model, vault, expressions, editing, every module and plugin, render host, app
npm run test:slow # the same tests with every part that loads when first needed coming late: a test that reads too early always fails
npm run check     # TypeScript type-check of every package
npm run check:linux # before a push: all that CI runs, on Linux in Docker as on GitHub, side by side (Docker Desktop open)
npm run build     # production build of the web app → app/web/dist
npm run size      # the main bundle's size, gzipped (fails over 200 kB)
npm run single    # the whole app as one HTML file (app/web/dist-single/OctaetherInk.html): send it to try a version before it is deployed
npm run e2e       # 172 browser tests on the build (Playwright, Chromium); -- --update-snapshots writes the color references
npm run preview   # serve the production build locally
```

The *Check* workflow (`.github/workflows/check.yml`) runs all of these on every push and pull request; a failing browser test uploads its trace. Before the first `npm run e2e`, `npx playwright install chromium` fetches the browser.

Requires Node 22+ and no global installs. The repository is an npm workspace ([§3](#3-architecture)). The dev server doesn't reload the page when the app saves notes into `sample/`, so the editor and its undo history stay.

---

## Using Octaether Ink

**In this section:** [1. Get started](#1-get-started) · [2. Write](#2-write) · [3. Blocks](#3-blocks) · [4. Find your way](#4-find-your-way) · [5. Theme](#5-theme) · [6. AI](#6-ai) · [7. Make it yours](#7-make-it-yours) · [8. Good to know](#8-good-to-know) · [↑ Contents](#contents)

This is the reference. For a tour with steps to try, open the **welcome guide** in the app (start screen → *Open the welcome guide*): *Basic* (writing, organizing, themes, AI), a note per *Block*, and *Example* notes that combine them (a gym tracker, a budget, a lecture note, a lab report, a semester planner), in English and Chinese.

### 1. Get started

**The start screen** lists what you can do, the first choice standing out:

| Choice | What it does | Where it works |
|---|---|---|
| **Create new vault** | Name it and choose where it goes; the app makes the folder and opens it | Chrome, Edge (the desktop app later) |
| **Open folder as vault** | A folder of notes you have becomes a vault; the app writes only inside one hidden `.oi/` folder there | Chrome, Edge |
| **Quick note** | A note kept in this browser, with no folder: jot now, file later | Every browser, phones too |
| **Open file** | Edits one `.oi`, `.md`, or `.txt` file (saved in place in Chrome and Edge, downloaded elsewhere) | Everywhere |
| **Open the welcome guide** | A vault in memory that shows every feature; changes vanish when it closes | Everywhere |

![The start screen (Folio, the default theme): a Swiss poster, the actions numbered, and what was open under Recent](doc/Start.png)

**Vaults and quick notes**

- **Recent** lists what you opened (**×** takes an entry off; nothing is deleted), on the start screen, in the sidebar while no vault is open, and in the vault switcher, all kept in step: a vault that can't be found (renamed, moved) leaves every list at once. The last vault reopens by itself, with its tabs; a folder may need one click to allow access again after a browser restart.
- **Switch vaults** from the vault's name at the bottom of the sidebar (or *Switch vault* in the palette).
- **Other devices:** a vault is an ordinary folder, so one in iCloud Drive, OneDrive, or Dropbox follows you, with no account here.
- **Quick notes** live **only in this browser** (a warning on their sidebar says so): clearing site data deletes them. **Move to a folder** makes them a vault; **Download .zip** saves a copy.

**Files**

| To | Do |
|---|---|
| Make a note | `Alt+N` in a browser tab, `Ctrl+N` in the app. It starts as "Untitled" with the name selected; a blank Untitled note is never kept, and `Ctrl+Z` right after takes the new note back (a new folder too: named, it stays; Escape or `Ctrl+Z` in its name leaves none). Renaming, moving, and deleting are undone with `Ctrl+Z` too |
| Save | Automatic, 0.6 s after you stop typing (and on switching notes, and when the page hides). `Ctrl+S` or a click on the status bar saves now |
| Rename | At the top of the note, `F2`, or the menu. `[[links]]` to it are rewritten; `Ctrl+Z` renames it back |
| Move | Drag notes and folders in the sidebar; links follow |
| Delete | Asks first, then moves it to the vault's trash, `.oi/Trash/`; **Undo** in the message puts it back, *Open the trash* in the palette restores later. Quick notes have no trash |

**Export and import**

| What | Where | What you get |
|---|---|---|
| A note as OI | Note ⋯ → *Export* → *OI note* | The `.oi` file as it is |
| A note as Markdown | Note ⋯ → *Export* → *Markdown* | Text, lists, math (`$`, `$$`), code fences, callouts, pipe tables, pictures, and front matter; blocks Markdown can't hold (a structure, a plot, a board) go beside it as pictures, in one `.zip` |
| A note or a block as a picture | Note ⋯ → *Export* → *Picture*; a block's menu → *Save as picture* | A PNG in the theme in use, at twice the screen's size |
| A note as PDF | Note ⋯ → *Export* → *Print or save as PDF* | The browser's print dialog |
| A vault as `.zip` | The vault's name → *Export this vault as .zip* | Every file at its path, with the vault's settings and hotkeys, without its trash |
| A vault from `.zip` | The vault's name → *Import a vault from .zip*, or *Open file* | Chrome and Edge: a new folder you place; elsewhere: the notes join your quick notes |

An imported `.zip` is checked first: paths that leave the vault or can't be file names are left out and counted, system files are skipped, and nothing is unpacked beyond 20,000 files or 2 GB.

### 2. Write

**Three views** (the buttons at the top right; `Ctrl+E` toggles Edit and Read, `Ctrl+Shift+E` opens Source):

| View | What you see | Use it for |
|---|---|---|
| **Edit** (default) | Rendered blocks. Click anywhere and that block turns into its own source **at that spot**, header included (`Math: x^2`), with an outline (the block around it dashed); a paragraph stays as it looks while you type in it (live preview) | Writing |
| **Source** | The whole `.oi` file, like VS Code: line numbers, colors, a block's lines folded under its header, `Tab` indents lines, math typing in Math blocks | Big edits, repairs, pasting |
| **Read** | Rendered blocks that never turn into text; links, tags, and to‑dos still work | Reading, presenting |

![The Source view](doc/Source.png)

**Live preview:** a paragraph you type in looks as it does on the page: bold words bold, links as links, headings at their size, bullets and to‑do boxes drawn, `{Math: x^2}` drawn. The marks (`**`, `[`, `](…)`) show only while the cursor is in them, and `{Math: …}` opens as its text in the line, with a box above the line drawing it as you type. *Setting → Editor → Live preview* off gives the plain Markdown.

**Links and copying:** in the Edit view a click on a link puts the cursor in it to edit it, and the **link card** stands over it: where it goes (a note, a file, `example.org/page`, or "No note … yet"), **Open** (**Create** for a note not made yet, **Search** for a `#tag`), the other way (⧉), *Copy the link*, and *Remove the link* (its text stays). The same on a phone, where there is no Ctrl: tap the link, then Open. `Ctrl+click` opens it here, `Ctrl+Shift+click` and a middle-click in a tab behind, and `Alt+Enter` / `Alt+Shift+Enter` open the link the cursor is in: these are the keys of three commands, *Open the link here*, *in a new tab*, and *in a tab behind*, and a click is a key of theirs like any other (recorded in *Setting → Hotkey* with the button and keys held, and written by its button: `Mod+LeftClick`, `MiddleClick`, `RightClick`, or a plain `LeftClick`, which then opens links instead of editing them; a right-click not bound gives the block's menu). The card's Open does what `Ctrl+click` does, its second button what `Ctrl+Shift+click` does, and a click in the Read view opens as `Ctrl+click` does. Text selected on the page copies as the note's own text: Markdown, an equation's TeX, whole blocks with their headers; `Ctrl+X` takes it out as one step.

**Edit as text** (`Ctrl+/`, or *Edit as text* in the block menu): any block's own text in place, its drawing kept beside it: a table's lines, a calendar's events, a column with the blocks in it. `Ctrl+/` again goes back; in a paragraph it switches between the live look and the plain Markdown.

**Blocks**

- `Enter` at the end of a line makes a new block, `Backspace` at the start joins it with the one above, `Tab`/`Shift+Tab` nest and un‑nest.
- **Lists type as in Obsidian:** `Tab` and `Shift+Tab` nest and un‑nest an item wherever the cursor is in it (un‑nesting from the middle of a list keeps the order: the items after it go under it); `Backspace` right after the bullet or number takes the mark away and leaves the line where it is in the list, and once more at its start brings it out a level; `Enter` on an empty item ends the list. Numbers count on by themselves after `Enter`, `Tab`, and `Backspace`, and a list made by `Tab` starts at 1. On a touch screen, *Outdent* and *Indent* sit over the keyboard while you type in a list. `Tab` never leaves the page for the app's buttons.
- **Text between two blocks that aren't text** (below a table, between two tables, above a plot at the top): point at the gap between them and a line with **+** shows; click it (tap it on a touch screen) and an empty paragraph opens there. With a block selected (`Esc`), `Shift+Enter` does the same below it, and the block menu has *Add text above* and *Add text below*. A paragraph opened this way and left empty goes again.
- **A block starts with its type and a colon** (`Math: x^2`, or `Code: Python` with the code indented below); settings go in braces before the colon (`Callout {Kind: Tip}: Title`). A header or an alias (three backticks, `$$`) typed alone in a paragraph, then `Enter`, turns it into that block; `Math: ` with its space does it at once, for a type whose header line holds what it says (Math, Chem; not `Code: Python`, which names a language), and `Ctrl+Z` gives the text back. Text that reads as blocks, pasted on an empty line, becomes those blocks.
- **`/` on an empty line** opens the block menu, each entry under the module that gives it; typing searches them.
- **Settings every block takes:** `Color`, `Background`, `Font` (a family, or a theme's role: `Body`, `Heading`, `UI`, `Code`, `Math`), `Size`, `Weight`, `Width`, `Align`, `Padding`, `Margin`, `Border`, `Radius` (a length, or a kind of corner from the theme: `Radius: Card`), `Theme`, `Wide` ([§5.5](#55-reserved-block-properties-the-envelope-owned-by-the-host)).
- **Undo and redo work everywhere** (`Ctrl+Z`, `Ctrl+Shift+Z`): while typing, on the page, for renames, and for settings.

**Moving blocks**

- **Hold `Alt` (`Option` on a Mac) and drag** any block from anywhere on it. While `Alt` is held the block under the pointer is outlined with its type (over a part that `Alt` + drag takes on its own, that part, named: a table's cell or the cells picked, a plot's entry, a calendar's event), and **`Alt` + the scroll wheel** steps out to the block around it (a column, a callout, a board) and back. On a free Board the block moves under the pointer (or the finger, after a hold), out past the Board's edge too (to grow it; more room at the sides than above and below), and the arrows to it and blocks placed next to it follow as it goes, the Board keeping its size meanwhile.
- **`Esc`** while writing selects the whole block, `Esc` again the block around it; a selected block drags from anywhere. **On touch**, hold a block, then drag it (let go without moving for its menu).
- **Where it lands:** a line shows the spot. Over a block's middle it goes inside; **on its left or right edge the two go side by side** in columns (an emptied column goes away). On a board a block lands where you drop it; on a Masonry wall a card goes before or after the nearest.
- The `⋮⋮` handle and `+` come back with *Setting → Editor → Show the block handle*.
- *Setting → Editor → Blocks start empty*: a block picked from `/` comes without its example (a table without rows, a board with nothing on it), for when you know how each one works.

**A block's menu** (right‑click, or long‑press on touch): *Turn into* (on a block of text you write, a paragraph, a heading, math, code, chemistry, TikZ, Markdown, HTML: into another of those, its text going along; `BlockTypeDefinition.textBody`), *Ask AI*, *Edit as text*, *Add block below*, *Add text above/below*, *Full width* (a top‑level block wider than the text, `Wide: True`), **Theme** (this block in a theme of its own, see [5. Theme](#5-theme)), *Save as picture*, *Add column left/right*, *Duplicate*, *Move up/down*, *Nest*, *Move out*, *Copy as OI text*, *Delete*.

**Text** is Markdown. Select text for the format bar (bold, italic, strikethrough, highlight, code, math, link, color); with text selected, `Delete` removes it and typing replaces it. Obsidian's `> [!tip] Title` is a callout. The character under the pointer is lit, so you see where a click lands (*Setting → Appearance*).

**Pictures, videos, Markdown, HTML**

| Block | Write | Notes |
|---|---|---|
| Image | `Image {Width: 320}: Cell.png`, the caption below | A name alone finds the file anywhere in the vault; a web address loads from the web; in Read a click shows it full size. In text: `![caption](Cell.png)`, `![[Cell.png\|300]]` |
| Video | `Video {Start: 90}: https://youtu.be/…` | YouTube (privacy‑enhanced), Vimeo, or a file; `Loop`, `Muted` |
| Markdown | `Markdown:` and the document below | A whole Markdown document kept as one block |
| HTML | `HTML:` (or `{HTML: …}` inline) | Cleaned first: no scripts, forms, frames, or event handlers; `style` keeps colors, sizes, and spacing |

**Paste or drop** a picture or video on a note: it is saved in the vault's `Attachment` folder, named after the note, in an Image or Video block. A file dragged from the sidebar does the same (any other file becomes a link).

**The top of a note**

- **The name is the file's name:** edit it to rename the file.
- **Properties are an optional block:** *+ Add property* (or `/property`, or `Ctrl+;`) adds a **Property** block of fields: tags as pills, and Text, List, Number, Checkbox, Date, or Date & time values, kept as plain `Key: value` lines.
- **The note's own header** (`Created`, `Id`, `Format`, `Layout`, `Theme`) belongs to the app and shows only in Source.
- **Page layout:** an empty note offers *Document* or *Masonry* (a wall of cards); ⋯ → *Page layout* changes it later. **Page theme:** ⋯ → *Page theme* gives one note a theme of its own.

### 3. Blocks

**In this section:** [Table](#table) · [Math](#math) · [Plot](#plot) · [Calendar](#calendar) · [Board](#board) · [Ink](#ink) · [Chemistry](#chemistry) · [↑ Contents](#contents)

The welcome guide has a note for each block. What each holds, in short:

| Module | Block | For |
|---|---|---|
| Text | Markdown lines | Paragraphs, headings, lists, to‑dos, quotes, tables |
| Layout | `Callout`, `Grid` + `Column` | A titled box (ten kinds, foldable); columns |
| Board | `Board`, `Arrow`, `Shape` | Blocks placed freely, shapes and the arrows that follow them (flowcharts); a whole note as a canvas or as pages; a Masonry wall of cards; a picture, a PDF, or slides behind its pages |
| Ink | `Ink` | Handwriting: strokes with pressure, one line each; on a Board, bound to a block, or on a page |
| Math | `Math`, `$$` | TeX to MathML: numbered, macros, matrices, colors; `^^` and `__` put a script right above or below anything, `Limit: Above` or `Side` for a whole block; a `\` list of symbols, shortcuts as you type (`ppt` → ∂▢/∂t), symbols kept as characters (`\pi` → π) |
| Chemistry | `Chem` | Structures, reactions, mechanisms; chemfig from LaTeX; in a line a structure or a formula, told apart by the text (`{Chem: -30 (<90 O) -330 -30}`, `{Chem: H_2O}`) |
| Code | `Code`, three backticks | Highlighted code in 30 languages and any of your own (*Setting → Module → Code → Code languages of your own*, a small file in `.oi/CodeLanguage/`); typed in place, in its own colors and font, as in a code editor (`↑` on the first line, or the language in the corner, for its `Code: Python` line); line numbers (**#** in its corner, `LineNumber: True`, or `LineNumber: 10` to start at 10), wrapping, a copy button |
| TikZ | `TikZ` | A TikZ subset: paths, nodes, arrows, `\foreach`, math labels |
| Table | `Table` | A spreadsheet in the note or in a `.csv`/`.xlsx` file |
| Plot | `Plot` | Functions, sliders, charts of tables, vector fields, 3D; sequences, cobwebs, orbit diagrams, solution curves, complex functions; folders |
| Calendar | `Calendar`, `Event` | Month, week, day, agenda; repeats, breaks, time zones |
| Property | `Property` | A note's fields |
| Image, Video, Markdown, HTML | as above | Media and documents |

#### Table

- **Rows kept as CSV in the note**, with an optional **title** (first in the bar) that plots, calendars, and other notes find it by.
- **Picking, as in a spreadsheet:** a first click picks a cell (so it can be copied); a click on the cell picked types there with the caret where you clicked (its text lights character by character as you point, as text does; a number or date too, at the place you clicked in what is written; a month's name lights whole), and a drag in it selects text until it leaves the cell, then cells. The cell typed in keeps its size: its editor lies over it, and text that grows covers the rows below. A click outside the table lets go; typing on a picked cell replaces it, `Enter` or `F2` types at its end (`Tab`, arrows move). Drag across cells, or `Shift`+click, for a range with its count, sum, and average. A row's handle picks the whole row and a column's name the whole column (`Shift`+click for several, `Shift`+`Space` and `Ctrl`+`Space` from the keyboard); a click on what is picked opens its menu, as a right‑click does anywhere: clear, insert rows above or below, duplicate, delete rows or columns. `Delete` empties picked cells and takes picked rows or columns out (a CSV's; a table of notes keeps its notes), one undo step. Paste rows from a spreadsheet (at the top left of the cells picked); one cell of a Math, Chemistry, or Code column copied pastes in a sentence as `{Chem: …}` and on an empty line as its block (and `Alt` + drag moves a cell, or the cells picked, the same way: out as a block of its kind, a table of several, or into a sentence where it is let go, or onto another cell, the cells left emptied; `Ctrl` as you let go copies; a block dragged onto a cell goes in it), and a `Chem:` block or `{Chem: …}` pasted into a Chemistry cell gives its body; drag a row by its handle or a column by its name (one line shows where it goes). *New* adds a row; **+** adds a column with its type.
- **A column's menu:** type, each with its icon (Text, Plain text, Number, Date, Date and time, Checkbox, Tag, Link, Math, Chemistry, Code, and *New formula column*: `Calorie - Burned`), sort, filter, group (by day, week, month, year), summary (Sum, Average, Count, Median, Min, Max), unit, decimals, *Analyze* (mean, median, spread, and a labeled histogram, in a window you can move), hide, move, delete. The bar's *Filter* chip is typed in where it is and says at once when it doesn't read; a click on the *Group* chip picks another column or period.
- **Dates** are written `2026-11-04` and shown as *Setting → Editor → Dates* says, else as the theme's `Date.Format` (Theme editor → Type → Dates; one choice for every date shown, not a table's own): `Nov 4, 2026` (Short), `November 4, 2026`, `4 Nov 2026`, `2026-11-04`, `11/04/2026`, `04/11/2026`, `2026年11月4日`; a column's own `Format: ISO` comes first. A date cell typed in has a calendar beside it, in the theme's colors.
- **Tags in cells:** a Tag cell holds one or more tags, separated by commas (spaces stay inside a tag; a tag with a comma is quoted). *Edit tags* reorders, colors, and renames them in one panel; **a tag's color is the vault's**, the same in text, properties, and every table.
- **Layouts:** *Board* (lanes by a Tag column; drag a card to change its tag), *Gallery* (cards), *List* (lines).
- **In a file:** `Table: Expense.csv` shows a `.csv`, a `.tsv`, or a sheet of an `.xlsx` (`Sheet: Budget`) and writes what you type back; in a workbook only the changed cells are written, keeping its styles, formulas, and other sheets. The note keeps how it looks, the file the rows. ⋯ moves rows *to a CSV file* or *brings* a file's rows into the note.
- **A table of notes:** `Source: "Reading/"` or `Source: "tag:Book"` makes each note a row and its properties the columns; a changed cell is written into that note. *Rows from* in the bar shows its folders and tags as chips: **×** takes one away, **+** adds one of the vault's. Rows can be dragged into an order of the table's own (`Order:`, links to the notes, so a rename follows; the notes stay as they are); columns are moved, added, and renamed (a rename renames the property in every note listed, after saying how many). *New* with a tag makes a note beside this one with that tag.
- **Kinds of content:** a *Text* column draws each cell as a paragraph's line (**bold**, links, `[[notes]]`, `#tags`, `{Math: x^2}`, `{Chem: H_2O}`, `{Chem {Kind: Structure}: &1 =30 …}` for a structure in line); *Math*, *Chemistry*, and *Code* columns draw each cell as that block; *Plain text* shows it as it is (a `.csv` from elsewhere starts so). Text wraps at the column's width and a drawn cell takes the height it needs. Widths are automatic: a column is never narrower than its header's words, and columns of the same kind (dates, numbers) share one width; *Width* in a column's menu (Narrow, Normal, Wide) sets steps instead of dragging.
- **Undo across notes:** every change a table, a calendar, or a `From` block makes in other notes or in a file (a cell of a table of notes, a `.csv`, an event that is a note, a note made for a row) is one step of `Ctrl+Z`; clearing cells in several notes says so, with Undo.

#### Math

- **Symbols as you type:** `\` opens a list of symbols and structures (the app's menu, in the theme), group by group, each drawn (a fraction, an accent on a letter, a matrix), narrowed as you type a name with the closest first; `↑` `↓`, `Page Up`/`Page Down`, the wheel, and a click choose, `Enter` or `Tab` puts it in, `Esc` keeps what you typed. A symbol becomes its character as you finish its name: `\pi)` is `π)`, no space needed. The note keeps the character, which reads exactly as its command (`∑` is `\sum`, with its limits; `Γ` upright as `\Gamma`); Markdown export writes the commands back. Singular names read too: `\exist`, `\imply`, `\limit`, `\nolimit`, `cases` as `case`.
- **Shortcuts:** words that become TeX when you finish them: derivatives (`ddt`, `ppt`, `pp2x`, `ppxy`), accents after a letter (`xdot`, `xbar`, `xvec`, `xhat`, `xtilde`), `sq`, `//`, `sum`, `int`, `lim`, matrices (`pmat`, `bmat23`). `{}` and `#` in what a shortcut makes are places: the cursor goes to the first, `Tab` to the next, then out. *Setting → Module → Math → Shortcut* lists them by group (Greek, Relation, Arrow, Set and logic, Operator, Big operator, Accent, Derivative, Fraction and root, Matrix, Font and text, Your own): search, turn on or off, change, give a row more triggers after a space in its first field (`\varepsilon :e`, as in LaTeX Suite; one that starts with a sign becomes math the moment it is typed), remove a built-in one (*Removed*, at the end, puts it back), make groups (*New group*; rename, delete, drag up or down by ⋮⋮) and drag rows into them, add your own (*Add* opens the new row where you pressed it, each group has its own *+ Add*; `pi` → `π` as a whole word), export and import as CSV; `3/4` → `\frac{3}{4}` is there, off. `Ctrl+Z` right after a change gives back what you typed and leaves that word alone. Typing in a Math block, `{Math: …}` in a sentence, and a plot's lines alike.
- **Tab in math:** the next cell of a matrix (past `\end` from the last), out of a `{…}` group, out of `{Math: …}`; `Shift+Tab` back; at a line's start it still lines things up. `Enter` in a matrix adds a row with as many cells.
- **Where limits go:** a script's own `^^`/`__` (or `\limits`, `\nolimits`), then the block's `Limit:`, then *Setting → Module → Math* (∑ ∏ lim and ∫ ∮, in a block and in a sentence; *Theme* follows the theme), then the theme (Type part → Math: `Math.LimitBlock`, `Math.LimitInline`, `Math.IntegralBlock`, `Math.IntegralInline`).
- **Accents** use the math font's small marks (ˆ ˜ ˉ), set a little right over a slanted letter as TeX does, and a vector's arrow is drawn small. The pointer's hover in math follows the theme's *Hover* (a caret bar, or the piece lit).

#### Plot

- **One line per thing, as in Desmos:** `y = a sin(x)`, `a = 1 {Slider: [0, 5]}`, `f(x) = x^2`, `x^2 + y^2 = 4`, `y < f(x)`, `r = 1 + cos(θ)`, `(cos t, sin t)`, points (`P = (2, 3)`, draggable), comments (`# …`).
- **Edit under the plot:** the lines are typeset and edited in place: click one to change it, `Enter` for a new one, `/` in the blank last line lists what can be added. Click a slider's number to type it, its ends for range and step; ▶ plays it (several at once). Click a line's dot to hide or show it, right‑click it (or hold it on a touch screen) for its color. Drag a row (or `Alt` + drag it) to move its line (onto a folder's name: into the folder; one `Ctrl+Z`); pulled out past the plot's edge, the line becomes a Math block where you let go. A line's formula is drawn as big as a Math block's.
- **TeX in lines:** `\frac{a}{b}`, `\sqrt{x}`, `x^{2n}`, `a_{12}`, `\mu`, `\cdot`, and sums and products `∑_{k=1}^{n} k^2` read as in Math, so a formula copied from a Math block works. `r = …` is a polar curve, unless another line reads `r` as a number (`y = r x(1 - x)`) or it has a slider: then it is a number; `Polar: False` makes `r` and `θ` plain names.
- **Dynamical systems:** `x_{n+1} = r x_n (1 - x_n)` is a sequence (`x_0 = 0.2`, a slider, is where it starts), drawn against n; `{Cobweb}` draws its map, `y = x`, and the cobweb; `{Orbit: r, Skip: 300, Keep: 150}` its orbit (bifurcation) diagram over `r`. `y = cos(x) {Cobweb: 0.2}` puts a cobweb on a function. `(1, 0) {Flow: F}` draws the path from that point through a field `F(x, y) = (…)`, both ways in time (backward fainter), with arrows the way time runs, ending where it settles or closes a loop; drag the point. `{Flow: 4}` on a field draws paths from a 4 × 4 grid: on a point, `Flow` names the field it moves through; on a field, how many starts per side.
- **Complex functions:** `w = z^2 + 1` paints `f(z)` over the plane, the hue its angle and the light its size (dark at a zero, bright at a pole); `i` is the imaginary unit.
- **Folders:** `Folder: Name`, with lines indented under it: its dot hides them all, ▸ folds them away in the list. **Points** are round, square, crosses, or rings (`Shape:`, else the theme's `Plot.PointShape`; Folio's are square), and a line of points' dot is one of them.
- **The view:** the box button on a plot opens its view menu (shape, equal units, grid, axes, ranges, back to its own), which stays open while you set one thing after another; `Aspect: 4:3` or `1:1` shapes the box, `1:1:0.5` a 3D box. Drag the bottom edge to resize: it snaps to 1:1, 4:3, 3:2, 16:9, 2:1, and nothing stretches (a range written in the block grows with the box). On a plot you clicked, arrows move, `+` and `−` zoom, `0` goes back, `E` switches equal units (Plot.* in *Setting → Hotkey*). A field's arrows: *Fewer* to *Dense* in its menu.
- **Charts of tables:** `Plot {Data: Gym log}` finds a table by title (one that shows a file too), or reads a file by its name (`Data: Expense.csv`); `(Date, Weight) {Kind: Line, Trend: Linear}` uses its columns. `Kind`: Scatter, Line, Bar, Area, Pie, Donut; `Group: Month` with `Combine: Sum` gives totals per period; `Trend` (Linear, Quadratic, Exponential) adds a fitted line with R². Axes are named after the columns with units. A table's ⋯ → *Plot this table* sets it up.
- **Colors per slice or bar:** a slice's swatch in the legend, or right‑click a slice or a bar for the palette (`CategoryColor: {Rice: #c0643c}`); that one's color wins over the line's, a gradient, a tag's, and the theme's. The line's dot: one color, or the palette's *Color by value* for bars colored by height with a gradient (`Gradient: [Teal, Gold]`; the gradient picker's *One color* goes back).
- **Corners of dots and bars:** the dots in the list and the legend's keys follow the theme's *Inline* corners, a bar's end its *Control* corners (Shape); the theme editor's Block → Plot sets them apart (`Plot.DotRadius`, `Plot.BarRadius`), and a plot or one of its lines can say its own (`DotRadius: 0`, `BarRadius: Card`, `Round`): the line's, then the plot's, then the theme's. Drawn with the app's continuous corners.
- **Vector fields:** `F(x, y) = (-y, x)` (and `F(x, y, z)` in space) draws arrows on the plot's own grid, colored by strength along the theme's gradient until it has its own (`Gradient: […]`, from its color strip): the color says how strong, so every arrow is the same length. In one color (`Color: Teal`, or `Gradient: None` for the theme's color for it) its dot is a dot again and an arrow is as long as the field is strong. With sliders, strength is measured against the strongest the field gets over the sliders' ranges, so a slider that only makes it stronger shows as it plays. ⋯ → *Arrows* sets the density.
- **3D:** `z = sin(x) cos(y)`, implicit surfaces, curves, and three‑column points make it 3D; drag to turn, `Shift` + drag to move. A surface is colored by height along the theme's gradient, or its own (`Gradient: [Navy, Teal, Gold]`, from its dot); `Color` (or `Gradient: None`) gives it one color.
- **The theme's gradient:** `Color.Gradient` (the Color part's *Gradient*, a whole gradient made in the gradient picker; `var(--oi-color-gradient)` for a theme's CSS), which plots use through `Plot.Gradient` (Block → Plot) until that has its own. The gradient picker's *One color* and the color picker's *Gradient* switch between the two in place.
- **Moving around:** drag to move, click then scroll to zoom (pinch and `Ctrl` + scroll always), double‑click to go back, *Keep this view* to write it in; `Interactive: False` fixes it. Each move (a drag, a burst of scrolling, a button, going back) is one step of the note's `Ctrl+Z`. A plot is a graph or a chart, one at a time; a line of the other kind offers *Move to a new plot*.

#### Calendar

- **Views:** Month, Week, Day, Agenda (keys `M` `W` `D` `A`, `T` today, `J`/`K` next and previous, `C` new; rebindable).
- **Events:** click an empty time (or drag across times), type a name, `Enter`. Drag to move, drag the bottom edge to resize, `Alt` + drag to copy. Pick *End* or *Duration*, a repeat (daily, weekly on days, weekdays, monthly, yearly, until a day), and skipped days for breaks; changing one day of a repeat asks *this event*, *this and following*, or *all*.
- **An event's notes:** click an event and it opens **under the calendar**, as part of the page, which stays where it is (when that is below the window, a tag at its bottom edge goes down to it). On top, its details: the name to type over, then when, how it repeats, and where, each opening a small picker of its own; the dot changes its color, ⋯ has its menu (duplicate, skip a day, save as its own note, delete), and ⌃ hides the panel, as `Esc` or a second click on the event does. Below, its notes, drawn and edited like any other text (lists, math, links, `/`), growing with what they hold and scrolling with the page; *Write notes* starts them on an event that has none. A new event is made on a small card by the pointer, then opens there too; an event kept in a note of its own or in a table opens on that card. A wide calendar's notes are as wide as the page's text (`NoteWidth: Wide`: as wide as the calendar). They are the Event block's own blocks, so they hold anything a note holds, except another calendar. A `[[link]]` in them is a link of the note the calendar is in, in the graph too.
- **Taller hours:** drag the bottom edge of the Week or Day view to show more hours (`Height: 700px`), up to the whole day (`Height: Full`), where the calendar no longer scrolls inside and the page scrolls instead; a double-click on the edge goes to the whole day and back. Its bar (‹ › *Today*, the views) and the days' names stay at the window's top while you scroll through it (on a phone, the days' names). Where the hours scroll inside, the wheel goes through them first, then on to the page in the same motion; a turn of the wheel that began on the page goes past the calendar. An all-day event is as tall as its name needs, up to two lines; their row scrolls away with the hours.
- **Time zones:** the zone button shows the calendar in another place's time, daylight saving included; the note doesn't change.

| Where an event is kept | Made by |
|---|---|
| An `Event` block inside the Calendar block | A click or drag on the calendar |
| Its own note (`Start`, `End`, `Repeat` as properties), in the calendar's *Folder* | *Save as its own note* |
| A table's row, by its first date column | `Data: Gym log` |

- **Room:** a note that is only a table or a calendar uses the window's width; elsewhere *Full width* makes one wider. *Move to its own note* leaves `Calendar {From: "[[Classes]]"}` behind, which shows and edits it there; *Bring into this note* brings it back. Tables do the same.

#### Board

- **Free** (the default): each block sits at its `X` and `Y` (or `Near: c, Side: Below`), with **Arrow** blocks between them, for whiteboards, diagrams, and mechanisms. Text on an arrow sits above or below it, or on its line (`Side: Center`, a flowchart's words), anywhere along it (`At: 0.25`).
- **One bar of tools** works on every Board: a block (*Edit board*), a canvas, pages. Its first row never changes: Select (`V`), the pens and the eraser, Text (`T`), Shape (`S`), Arrow (`A`), **+** for any other block (`/`), Chemistry (`C`), Page. The row above shows only what the tool in use, or what is picked, can do. Double-click empty space to type.
- **Select:** click picks, `Shift` adds, a drag on empty space (or the lasso, `L`) picks what it covers; drag moves, with lines where things line up (`Ctrl`: none); the round handle turns, corners scale; a second click types in it, or uses its own controls (a table, a plot).
- **Flowcharts:** `Shape {Kind: Diamond}` (box, diamond, parallelogram, cylinder, document, ellipse, hexagon, triangle; a box's corners as round as `Radius`) with words in it, and under them any blocks (a list, math, a table: Enter after the words), the words placed by `TextAlign` and `TextPlace`; it grows when they need more room. Arrows run straight, curved, or in right angles (`Route: Elbow`) and follow. With Arrow over a block, its four places to join show, the one it would take filled: the middle of the side near the pointer, or over the block's middle the side nearest the other end; `Shift` joins it right where the pointer is (`^a.37`, degrees round its middle). The dots beside a picked block pull out an arrow to another; a click on one makes the next shape.
- **Text near an arrow** goes along it when let go there, with the tools or with `Alt` + drag, and shows there while it is held: in the arrow's middle, on its line when right over a flowchart's arrow; moved along its own arrow, or with `Ctrl`, where it is let go.
- **Masonry** (`Board {Arrange: Masonry}`): each block is a card, each card goes to the shortest column (`ColumnWidth`, 15em; `Gap`, 12px); `Alt` + drag puts it in any column, at any place, an empty slot showing where while only the cards under it make room. The order of the file says where cards go; a card that the order alone wouldn't put in its column gets `Lane: 2`. A whole note can be a wall (*Page layout → Masonry*).

````text
Board:
	Text {X: 0, Y: 0}: An idea
	Text {X: 220, Y: 60}: Another
	Arrow {From: ^a.east, To: ^b.west}:
		Text {Side: Above}: leads to

Board {Arrange: Masonry, ColumnWidth: 12em}:
	A card

	Math: E = mc^2
````

- **Paper:** `Paper: Roll` is a writing area as wide as the page (`Height`, growing as you write near its bottom); `Paper: Page` is sheets one under another, blank (`Page: A4`, `Letter`, `[w, h]` in px, 96 to the inch; `PageCount`, *Add page*; `Roll: True` joins them with nothing between, and adds more as you write) or a file's (`Background: Lecture 3.pdf`, a `.pptx`, or a picture as a template; a file of one page is on every page). `Lines: Lined`, `Grid`, `Dotted`, `Triangle` (equilateral), `TriangleDot` (a dot at each of their corners, isometric), `Hexagon` (a honeycomb), `Cube` (each hexagon three parallelograms, one shaded, so they stand as cubes), or `Octahedron` (Octaether's octahedra filling the plane, their lower left faces filled as the mark's) rules the paper, each drawn from one tile, the same in Page setup's small pictures, `LineGap` px apart in `LineColor`. **Page setup** opens all of it in one window in the middle: from the small bar at the bottom right of pages and of a canvas (a canvas's template is a picture, again and again at its own size, under its paper: `Background`), and from the corner of a writing area or a Board of pages, with the tools out or not. It has the usual sizes with their numbers and any other (in mm, inches, or px), portrait or landscape, page after page or a roll, a template, the paper, the lines' color and the paper's own (`PaperColor`), each the theme's until chosen (its *Paper lines* and *Paper* colors, its *New paper* for new pages), with colors of your own added and taken away, and the spacing (typed in px). What is changed shows at once behind it. A page of its own turned sideways: `Sideways: [2]`. Blocks on a page sit there in its px (`Page: 2`, `X`, `Y`) and scale with it. *Writing area* and *Graph paper* are in `/`; what the pen makes between blocks starts with *Setting → Module → Board → Paper for writing*.
- **A whole note:** *Page layout → Canvas* (`Layout: Board {Paper: Infinite}`) goes on in every direction: the wheel pans, `Ctrl` + wheel or a pinch zooms, `Shift+1` fits everything in. *Pages* makes the note paper. Changing the layout keeps every block where it was; a note in sections (two headings or more) becomes a canvas with each section a column of its own, side by side. Back to a document, blocks are read in order (rows top to bottom, a row's columns left to right, each column down), so a block added anywhere goes where it is read; ink over a block goes with that block; what else can't stand in a document (arrows, shapes) goes back into it on a Board.
- A Board is as wide as its column, all of it to draw on; its bottom edge, dragged, makes it taller (`Height`). While its tools are on it nothing on it moves by itself. One wider than its column scrolls sideways at its own size (or shrinks: *Setting → Module → Board*).
- **Pages are moved and zoomed** as paper on a desk (*page-view.ts*): `Ctrl` + wheel, a pinch, or the bar at the bottom right zooms where the pointer is. The window's width (edge to edge) and the text's are stops: a zoom that comes near one, or goes past it, holds there until it goes a tenth further, and nothing moves by itself afterwards; narrower it stands in the middle, and wider it leaves no gap at one side (`Shift+1` goes between the text's width and the window's). At a stop it keeps to the middle, sideways too. Off them it goes to either side by hand, its edge as far as the middle of the window, and stays there; a finger's sideways drag is the page's own, the paper a little behind the finger and going on only a short way after it, and a drag keeps to the way it started (up and down, or sideways). The window is what the list of pages leaves of it, and paper as wide as it stays so when a sidebar, the list, or the window changes. The pages are laid out that much bigger, so ink and text stay sharp; a PDF's page is stretched until the size stays, then drawn again. One page sideways among upright ones is wider, and the others stay as big. How big and where is kept for each note while the app is open.
- **The list of pages** (the bar's last button, or *Page setup → Page list*) stands beside the page, or floats over it in a theme whose sidebar does, and shows each page small: a click goes there, a drag moves the page with everything on it, its buttons turn it sideways, copy it (with names of its own, its arrows following), or delete it; each is one step. A file's pages stay in the file's order.
- **On a canvas** a mouse's wheel zooms where it points, two fingers on a trackpad pan and pinch (*Setting → Module → Board*), and a small map shows where everything is.
- **On a document** every tool draws over the page, and the page under it is not typed in: a shape, an arrow, or text put over a paragraph, or in the margin beside it, stays with that block (`Board {On: ^id}` right under it in the file, its blocks' `X` and `Y` from the block's top left), and so does ink. Before a press, where it would go is lit: the block, its margin, a Board, or the space that would be made between blocks.
- **Several picked:** each one shows by itself, inside a faint box around them all.
- **Each tool has its cursor** on a canvas and on pages too: the pen a dot of its color, the eraser a ring as big as what it takes (drawn on the page, sharp on any screen), Select the arrow.
- **A note's properties** on a canvas or pages are a block of it, put where you see it and dragged as any other. *Add property* left without a name stays as an empty block, to drag where it goes and fill later. A name is the note's once: one already in another Property block is shown there. `Alt` + drag moves a row, as it moves any block; rows picked with `Shift` (or `Ctrl`) on their icon go together, and dragged out of the block they make a Property block of their own. A Property block, or rows, let go on another one join it (`BlockTypeDefinition.join`; a Math block let go on a plot is a line of it the same way).
- **Between two blocks** the pen (or a shape, or text) makes a space to draw in there; both blocks are outlined before you press (*Setting → Module → Board → Draw between blocks*). Within a few px of a block it is that block's (an underline). The empty lines between two blocks are one box: `Enter` adds a line, `Backspace` and `Delete` take one, the arrows and a click go to any of them. Words typed on one split it into the lines above and below them, and deleted they join it again; left empty it is space above the next block. In the file it is blank lines, two for each besides the one between blocks (`NoteModel.spaceOf`, `Block.Gap.Set`), and a note's blank lines show as that much space.
- **On a canvas** the right button (or the middle one, or `Space`) held moves it. The shape and arrow options of the second row, and the pen's widths and colors, are commands to give keys of your own (*Setting → Hotkey*). Shapes are see-through with square corners until you say (the theme's *Inside of shapes*).
- **Anywhere:** the bar's dots drag it to any side of the page, the four places it can go showing, the bar standing or lying as it would there as it comes near one (*Setting → Module → Board → Where the tools are*; a theme says where it starts, `Layout: {Bar: Left}`, the bottom in every built-in one; another theme, or a place chosen in the theme editor, wins over where you dragged it). The Dock theme's dock of the app's buttons moves the same way, following the pointer (its dots); the theme's `DockSide` says where it starts, and where you drag it is kept for that theme. In the chemistry tool the bar's keys (`V`, `E`, `P`…) are the bar's, and a letter over an atom still makes it that element (`C` on a corner of a skeleton writes its carbon out, again a corner); your own colors are added and taken away as steps of `Ctrl+Z`; `Alt` + drag moves what is under any tool, which stays; what is picked turns in steps of 15° (`Ctrl`: any angle); the colors are one list, the theme’s or a palette of yours: the palette button after them opens the Palette’s panel (*Color*, below), for another list, any color, and the list’s own added, changed, moved, and taken away, and a right click on one changes it or takes it away; however many there are, they scroll in a row that stays as long; two fingers tapped undo, twice they redo.
- `Rotate` (degrees) and `Scale` on a block of a Board turn and scale it around its centre. A structure turned has its angles rewritten instead, so its letters stay upright.

#### Ink

The pen (`Ctrl+Alt+P`, or the pen in the ribbon) writes on the page: **Pen**, **Pencil**, **Highlighter**, and **Eraser** (only what it passes over, or whole strokes; highlighter only) are on the Board's bar (`P`, `N`, `H`, `E`), their colors and widths in the row above. A real pen writes and a finger scrolls (*Setting → Ink → Finger*), the pen's eraser end erases, and so does a pen touching with its side button held (an S Pen on Android, a Surface pen; the Apple Pencil's squeeze is an iPad app's only, Safari doesn't pass it on). Where it lands decides where the ink goes:

| It lands | The ink |
|---|---|
| On a Board | An `Ink` block at its `X` and `Y` (strokes near one join it) |
| Between blocks, or below them | A writing area (`Board {Paper: Roll}`) appears and grows |
| On a paragraph, list, code, table | `Ink {On: ^id, At: 132, X, Y}` right under that block in the file (written elsewhere, it goes there): drawn from the character `At`, which follows typing and rewrapping |
| On a picture, plot, structure | `Ink {On: ^id, Width: 640, X, Y}`: scales with the block |
| In the margin | `Ink {On: ^id, X, Y}`: beside that block |
| On a page | `Ink {Page: 2, X, Y}` in the page's px, 96 to the inch |

A paragraph split with `Enter` takes its ink to the part the word went to, and one joined to the paragraph before takes it along; one step of `Ctrl+Z` with the text (the note's `follow`). A block taken away takes what is bound to it (its ink, the shapes over it) in the same step, whatever is on (core/model `dropBound`); moved, they go along. With the tools out, `/` (or **+** on the bar) lists every block, and the one picked follows the pointer until a click or a tap puts it there: over a paragraph, in a space between blocks, on a Board, or on a wall of cards before the card there, in its column (the cards make room as it moves); `Esc` puts nothing. `Esc` with nothing picked puts the tools away on a document; on a canvas or pages it goes back to Select.

Select picks strokes one by one (a click never opens their numbers), a box or the lasso (`L`) several: drag to move, the round handle turns (`Shift`: 15° steps), a corner scales, and the row above the bar recolors, deletes, or **Converts**: your AI reads the strokes' picture and gives text, `Math`, or `Chem`, previewed, then *Replace* or *Insert below* (one step of `Ctrl+Z`). It has a model of its own, apart from the chat’s (a small one is enough; *Setting → AI → Model for Convert*, or *Change* on its card, which reads it again). Each stroke and each gesture is one step of `Ctrl+Z`.

**PDFs and slides** are the Board module's, as its pages are, so they show with Ink off: *Import a PDF or slides* (a note's ⋯ menu) keeps the file in the vault and opens a note whose pages are the file's; a PDF or `.pptx` opened from the sidebar shows its pages with *Write on it*, and dropped on a note becomes pages there. Ink adds *Export as PDF with ink*, which gives the original pages with the strokes as vector lines (its text still selectable); *Export as slides with ink* gives the deck with each stroke a freeform shape. PDFs are drawn by pdf.js, slides by our own reader (theme colors and fonts, placeholders, text, shapes, pictures, tables).

````text
Ink {X: 40, Y: 120}:
	Pen Text 2: 120 40, 3 1, 4 2, 5 0            ← tool, color, width: the start, then steps
	Pencil #555 1.5: 60 20 .4 35, 1 1 .5 35       ← pressure third, the pencil's tilt fourth
	Highlighter Yellow 12: 80 96, 40 0            ← under everything else
	Pen Red 2 {Head: End, Dash: Dashed}: 10 10, 90 0
````

#### Chemistry

A **Chem** block holds one structure, drawn with the drawing tool and kept as one short line: atoms (named with `@c`), bonds with their direction in degrees (`-0` right, `<215` a wedge, `<:250` a hash), branches in parentheses; hydrogens are added by themselves ([§6.6](#66-chemistry-own-structure-syntax-and-chemfig-parsed-and-drawn-from-zero)). A formula (`2H_2 + O_2 -> 2H_2O`) or chemfig works too. A **mechanism** is a Board of Chem blocks and arrows that start at an atom (`c`), a lone pair (`o.lp`), or a bond (`cb`):

````text
Board:
	Chem {X: 14.7, Y: 37.8}: O@o^-:3
	Chem {X: 76.4, Y: 0}: H >35 C@c (-0@cb Br@br) (-100 H) <:250 H
	Arrow {From: o.lp, To: c}:
	Arrow {From: cb, To: br, Curve: 70}:
````

- **The drawing tools** work like ChemDraw: tools in groups (hold one for the rest), bonds snapping to 30°, **a bond drawn over a bond makes it double, then triple**, rings fusing onto bonds. A **right click does the opposite of the tool** (or opens a menu). One structure in a document opens in a window (*Edit*) with every tool, arrows and words too: while it is one structure the block stays a Chem block, with more it becomes a Board. A Board of chemistry alone (a mechanism, a scheme) has *Chemistry* beside *Edit board*, for drawing it in a window of its own, its text beside it. On a Board they draw right where you are: the Chemistry button (`C`), its tools in the bar's second row, each change written into the note as it is made; a press with it on a structure of a document puts that structure on a Board of its own, in its place.
- **Keys** on an atom or bond: `C` `H` `N` `O` `S` `P` `F` `I`, `L` (Cl), `B` (Br), `1`–`3` bond order, `+`/`-`, `Delete`. Elsewhere a key picks a tool: `V` select, `E` erase, `1` `2` `3` bonds, `W`/`Shift+W` wedge and hash, `R` benzene, `6` `5` `4` rings, `D`/`Shift+D` lone pair and radical, `A`/`Shift+A` curved and fishhook arrows, `Y` straight arrow, `T` text, `G` color. Rebind in *Setting → Hotkey*. On touch, hold for what a right click does.
- **From LaTeX:** chemfig draws as it is; *Convert to Board* turns it into a Board with everything pinned.

![The Board editor](doc/Draw.png)

### 4. Find your way

**Tabs**

- Every note opens in a tab, and so do the vault's pictures, videos, and sounds; an open note is shown in its tab rather than opened twice.
- **A click** shows a note in the tab in front; **a double‑click** in the sidebar gives it a tab of its own (the tab in front keeps its note, where you were in it); **`Ctrl`+click or a middle‑click** opens it in a tab **behind**.
- New tabs go where Chrome puts them: the ones opened from a note line up right after it, in the order you opened them; going to another tab starts afresh; a new note's tab goes last.
- Drag to reorder (the others slide aside; on touch hold first; `Esc` puts it back); middle‑click or `Alt+W` closes; right‑click for *Close every other tab*, *Copy link*, and more; `Alt+PageDown`/`PageUp` step through. Each tab has its own Back and Forward, which come back to where you were in each note, and keeps its scroll.

**Split panes**

- *Split right* (`Ctrl+\`) or *Split down*, from a tab's menu or ⋯; or **drag a tab** onto a pane: near a side for a new pane, in the middle to join its tabs (a soft outline shows where).
- Each pane has its own tabs and view; drag the line between panes to resize, double‑click it to share evenly. **One note in two panes is one note** (one save, one undo); its Source beside its Edit view scrolls together.

![Three panes: a note in Edit view, its source scrolled to the same place, and another note below](doc/Panes.png)

**Find, search, links, and the graph**

| To | Keys |
|---|---|
| Find in the note (inside rendered blocks), replace (match case, regular expressions) | `Ctrl+F`, `Ctrl+H` (`⌘⌥F`) |
| Search the vault; `tag:Exam` for a tag, `tag:` alone lists every tag (right‑click one for its color or *Rename everywhere*) | `Ctrl+Shift+F` |
| Quick switcher (a new name makes a note) | `Ctrl+O` |
| Graph: notes as dots on springs, links as lines, tags and unlinked notes on or off, folder colors | `Ctrl+G` |

`[[Note]]` links (a missing note is offered for creation), `[[Cell.png]]` opens a picture, `#Tag` and `#[Tag With Space]` are tags.

![The graph view with tags](doc/Graph.png)

### 5. Theme

**Themes.** A theme is a whole design: where the ribbon, sidebar, and tabs sit, its start screen, the corners, the fonts, how headings look, colors for light and dark, and how blocks such as plots and tables are drawn. *Setting → Appearance* shows each as a small picture of the app with its colors; *Match system · Light · Dark* sets the mode.

| Theme | Layout and start screen | Look |
|---|---|---|
| **Folio** (the default) | Ribbon across the top, tabs underlined, folders numbered; a Swiss poster to start | Grotesque type, Swiss red, ruled headings, square corners |
| **Classic** (built in; the one with the Theme plugin off) | Ribbon left, file sidebar, tabs on a line | As in Obsidian, warm greys around gold |
| **Desk** | A floating sidebar, rounded tabs, the note as a sheet of paper | A walnut desk, a serif page, soft corners |
| **Dock** | No tab row, the sidebar slides over the page, tools in a floating dock; tiles to start | Sage green, rounded type, round corners, one calm column |
| **Notebook** | Notebooks and sections in their folder colors; tabs filled with their note's folder color, the open one solid over a band of its color, as OneNote's sections | Raspberry, Calibri, nearly square corners, as in OneNote |
| **Glass** | A floating sidebar, rounded tabs, the note as a sheet | Liquid glass over a warm wallpaper: a clear frame and sidebar, a frosted sheet |
| **Paper** · **HighContrast** | Classic's | Warm paper and cocoa, crisp printed boxes · pure black on white and white on black, surfaces parted by lines not grays, one vivid accent (blue by day, yellow by night), every color at least 7:1 (WCAG AAA), sharp outlines |

On a phone every theme keeps the phone's layout with its colors, fonts, tabs, and start screen. **The tab's icon follows the theme:** the official logo is the mark Facet (a solid crystal, the lower left face in the accent) in Folio's flat design, also on the start screen in the theme's colors; every other theme has a design of its own (Classic's gold (on black when dark, on ivory when light), Desk's sheet on a walnut desk with a brass nib (lamp-lit at night), Dock's soft round button, Notebook's cover with rings and section tabs, the crystal stamped on it, Glass's frosted pane, Paper's letterpress, HighContrast's heavy lines), in its colors, light and dark; a theme of yours takes its base's design in its own colors. The browser's bar (a phone's, an installed app's title bar) takes the window's color; an installed app's own icon is the official logo. Every design comes from one file, [`logo.ts`](app/web/src/logo.ts).

![Setting → Appearance: every theme as a small picture of the app, its colors under it](doc/Theme.png)

![Classic's start screen: the actions in one column, as in Obsidian](doc/Start-Classic.png)

- **Start from one color:** in the editor's *Color* part, pick a *Background* (it tints every layer in its hue, light and dark, keeping text readable) or an *Accent*, then change any one color. With the Theme plugin off, *Setting → Appearance* has the same two as *Accent color* and *Background color* over Classic; turned on, any you had there go into a copy of your theme (`MyGlass`), once.
- **The editor** is under the theme cards, always on the theme in use, with its picture on top. A built-in theme shows as it is, so you can look through its choices; the first change makes it a theme of yours (`MyDesk`, built on Desk, in this browser) and goes on there, and `Ctrl+Z` takes that back too. Every change shows at once; `Ctrl+Z` and its arrows undo. Everything about how the app looks is here, in *Setting → Appearance*; the Theme plugin's own page links to it.

  | Part | What it sets |
  |---|---|
  | **Layout** | Ribbon (Left, Right, Top, Bottom, Dock, Hidden) · Sidebar (Left, Right, Float, Overlay) · Tabs (Line, Underline, Pill, Section, Breadcrumb) · File tree (Plain, Index, Notebook) · Page (Flat, Sheet) · Start screen (Plain, Index, Sheet, Tile, Notebook) · Board tools (Bottom, Top, Left, Right: where the bar of tools is until you move it) · Dock side (where a Dock ribbon floats) · three rows of chips, as tags are added (**×** takes one off, **+** adds one of the others, a drag moves one): the *Status bar*'s items (the app's and every module's and plugin's, such as the word count), the *Ribbon buttons* (the app's and the plugins'; Setting and the guide always stay), and the *Header buttons* (Back, Forward, Edit/Read/Source, More). A theme that never chose shows them as the app has them |
  | **Surface** | A small window drawn in each layer's color, then each layer you see, a row each, every slider the same width: *Wallpaper* (behind everything), *Window* (ribbon, tab row, status bar), *Sidebar*, *Page* (the note's paper, the open tab), *Card* (Masonry, Board, and table cards), *Block* (callouts, code, plots, lanes). Each has its **Color** (per mode; a block's are its kind's own, in the Block part), and over a wallpaper its **Transparency** and **Blur**. Above: the wallpaper, per mode (a gradient: Warm, Sage, Ember, Ocean, Stone, or your own picture, made at most 2560 px and kept in the theme file), or **Or take the backdrop from** another theme (its wallpaper, glass, and text shadow at once, one undo step; *None (solid)* takes it out). *Style*: **Frosted** or **Liquid** (the layers that float bend what is behind them at their edges like a thick lens, with a lit rim; Chrome and Edge, frosted elsewhere), with **Depth** (how thick the edge looks) and **Lift** (how far it floats). Last, the *Text shadow*'s color and size. Without a wallpaper the sliders wait, dimmed. A device set to reduce transparency keeps every layer solid |
  | **Color** | *Start from one color* (Background, Accent), then the rest for light and dark, grouped (Control, Text, Accent, Signal, Link and cursor), each saying where it shows; right‑click takes yours back. Signal's Red, Green, and Orange are also the color menu's Theme row; *Link and cursor* has the link, the text cursor, and the focus ring (each the accent's until you choose). *Gradient*: the theme's own, a whole gradient made in the gradient picker (plots' fields and surfaces are colored along it; a theme's CSS can use `var(--oi-color-gradient)`). *Pointer*: how the Edit view shows where a click lands: **Character** lights the letter under the pointer, **Caret** draws a bar where the cursor will go, before or after it, or **None**; and its color |
  | **Type** | *Language* first (it is beside Light and Dark at the top of Appearance too): the app's and the welcome guide's, for every theme (not kept in it). *Text size* (a slider, 13–22px: the note's text; math, chemistry, and diagrams grow with it). Text, heading, and interface fonts, each shown in itself; a font on the device by name; or **Import a font file** (.woff2/.woff/.ttf/.otf, up to 2 MB), kept in the theme file. Heading weight, case, and rule, then **each level its own** size, weight, and color (H1 to H6; *Auto* keeps the shared ones). *Text*: line height, the space between blocks, the page's width, the title's size and alignment. *Lists, quotes, and marks*: links (Solid, Dotted, Hover, None), to‑dos (Square, Round, Check), bullets (Dot, Dash, Square, Arrow), numbers (Decimal, Alpha, Roman), quotes and callouts (Bar, Fill, Card), tags (Fill, Outline, Text), dividers (Line, Dotted, Ornament, Space). A table: each kind of text (Text, Headings, Interface, Code) has a font for each writing system, **Latin** and **Chinese**, as Word has a Latin and an East Asian font. A character one font has no shape for takes the other's: Chinese in English text, English in Chinese. Every theme has Chinese faces of its own to suit it (Paper: 宋体 text, 楷体 headings; Folio: 思源黑体; Notebook: 等线), each a list led by that face with others after it for devices without it; a cell names the face this device draws it in. Chinese fonts by their own names (苹方, 微软雅黑, 等线, 思源黑体, 圆体, 宋体, 思源宋体, 楷体, 仿宋, 霞鹜文楷; one this device lacks is dimmed) (`Font.Chinese.Body` …) |
  | **Shape** | Eight kinds of corner, each on a small picture with where it shows (`Inline`, `Control`, `Highlight`, `Block`, `Card`, `Menu`, `Window`, `Tag`), one by one or all at once (*Square*, *Soft*, *Round*); the page's shadow. *Frame*: how much room (Normal, Compact, Roomy: the file tree's rows, the tabs), the sidebar's width, icons' size and line, scrollbars (Normal, Thin, Hidden), motion (Normal, Less, None) |
  | **Block** | Each kind of block's colors (Plot, Table, Calendar, Code, Callout (each kind), Text (headings, links, inline code, quotes, bullets), Board (card edges), Chemistry (bonds, atoms, oxygen, nitrogen, sulfur, phosphorus, halogens, hydrogen, arrows), Math) on a live picture of it: point at a part to see its color, click it to change it. Plot also has its *Gradient* (the theme's until set) and two corners beside its colors, its dots and legend keys and its bars' ends, each a slider (right‑click: back to Shape's); its picture has bars, legend keys, and the gradient to point at. Code has *language rules*: **+** adds one by the language as a block writes it (`Code: Python`; case‑sensitive), with its own colors, background, and fonts (Latin and Chinese, each in the same picker as the Type part), falling back to every language's; **×** takes one away. Ink has two *palettes* in order, the pens’ (shapes, arrows, and text have it too) and the highlighter’s, each in the Palette's own panel in place: click a color and the field changes it, drag it to move it, *Edit* puts **×** on each, **+** adds the field's; a palette of yours chosen in its list gives its colors, *Keep as a palette* goes the other way, and a line says when the bar has one of yours instead in this theme |
  | **This theme** | Shown only for a theme that gives itself options (`Option:` in its file): its own toggles, choices, lengths, colors, numbers, and pictures, read by its CSS. A theme can show only some parts (`Editor: [Color, Type, ThisTheme]`) |

- **Your themes:** kept *In this browser* (for every vault opened here; not a file) or *In this vault* (`.oi/Theme/<Name>.oi`); **Export** and **Import** as files; ⋯ on a card's picture duplicates, reorders (or drag), or deletes it. **Delete themes** puts a red × on each of yours (one press deletes it) and offers **Delete all yours**; each is undone from its note or with `Ctrl+Z`.
- **Three reaches, the narrowest wins:** the app (`Theme.Active`); a note's page (⋯ → *Page theme*, `Theme: Desk` in its header); a block and the blocks in it (block menu → *Theme*, `Theme: Folio` in its braces). The block menu's *Colors of every block of this kind* opens the editor on that block's colors.
- **Folder and note colors:** right‑click a folder → *Folder color*: its notes take it in the graph, and Notebook draws its notebooks, sections, and tabs in it. A note has its folder's color (the nearest folder with one), or one of its own: right‑click it in the sidebar, or its tab, or note ⋯ → *Note color* (its name in that color in the sidebar). The open note's bar in the sidebar takes its color, else its folder's; a note with neither shows the accent. Both are kept with the vault's settings (`Folder.Color`, `Note.Color` in `.oi/Setting.oi`, and this browser's), follow renames and moves, and are undone with `Ctrl+Z`.
- **CSS of your own:** for what the settings can't do. A theme can bring CSS (a `CSS:` section at the end of its file), and *Setting → Appearance → CSS snippets* holds yours: each on or off, edited in place (it applies as you type), kept in `.oi/Snippet/<Name>.css` with the vault, or in this browser when no vault is open (every vault opened here can use those; they aren't files, so clearing the site's data deletes them), and moved either way from the snippet's own row. Nothing in CSS can load from the web: such parts are taken out, and the snippet says what went. CSS names the app's parts by names kept from version to version (see [§11.7](#117-theme-css)), so it keeps working after an update; a turned‑off plugin's rules do nothing. Importing a theme with CSS says so.
- **Safe mode:** if CSS hides what you need, `Ctrl+Shift+Alt+S` (or `?safe` at the end of the address) turns the theme's CSS and every snippet off, with a notice no CSS can hide; the same keys turn them on again.

A theme names its **Base** and holds only what it changes ([§11.3](#113-theme--palette)):

````text
Kind: Theme
Name: Forest
Format: Oi 1
Base: Desk

Layout:
	Tab: Underline
Light:
	Color:
		Accent: #2f6b4f
		Chrome: #e3e9e0
Dark:
	Color:
		Accent: #7cc39a
````

![Folio: a masthead, numbered sections, ruled headings](doc/Folio.png)

![Desk: the note as a sheet of paper on a desk](doc/Desk.png)

![Notebook in the dark: colored notebooks and sections, tabs in their folder's color](doc/Notebook.png)

**Color.** One panel, from the **Palette** plugin, everywhere a color is picked (the format bar, the drawing tool, the pens, tags, plots, themes, a setting's color): the theme's colors (which follow the theme), a palette, recent colors, any color by its code (a hex code, an `rgb()`, or a name typed; the dropper takes one from the screen where the browser has it) or in a field of its own (a **square**, a **ring** around one, or a **wheel**, kept as you chose), folded under the code's ▾ until opened (it stays open once opened, and opens while a color is changed), and *No color*. Swatches come first and nothing explains itself in sentences: **+** and **✎** (Edit) end the palette's row. Where a gradient fits (a vector field, a surface, bars by value), its *Gradient* opens the **gradient picker** in its place, in the same look and one window: the bar (a click adds a color there) with *Reverse* beside it, its colors under it to drag, a click on one changing it in the same color field, its place typed or *Remove*, one grid of gradients (ready ones, each dark to light or around a light middle, none muddy halfway; then yours, **+** to keep this one, *Import* GIMP `.ggr`, SVG, CSS), and *One color* to go back to the color menu in place. **Palettes**: one at a time, the others listed under its name in two parts: *Themes*, every theme's own colors (this theme's first and tagged; a theme of yours with colors of its own too), and *Yours*, kept in this browser. A click uses a color; **+** adds the field's color, a drag moves one, and *Edit* (or a right click on a color, held on a touch screen) puts **×** on each and has a click change a color in the field. Under the palette's name the others are listed, with New, Import (Adobe .ase, GIMP .gpl, hex codes), Rename, Duplicate, and Delete; each change a step of `Ctrl+Z`. A theme's colors are always there (all of yours deleted, still there) and change only in its editor: changed in the panel, they become a palette of yours. In *Setting → Plugin → Palette* your palettes are beside their colors, and a click picks colors instead (`Shift`: all between), to change, move, or take away together; under them, **Gradients**: yours as rows (a click changes one in the gradient picker, its name typed, *Delete*), *New*, *Import*, and every theme's gradient and the ready ones, a click keeping a copy as yours (in the gradient picker, every theme's gradient comes first too). A list something uses one at a time (the pens) has the theme's first, and the panel stays open: a click uses the color and the field changes it at once. Which list is used is kept for each theme, so another theme brings its own colors; the theme's, changed, become a palette of yours for that theme, and the theme itself changes only in its editor (the same panel, in place: `ColorPicker.mount`).

**Language.** *Setting → Appearance → Language*: English or 简体中文, or *Match system*. The app changes at once, with no restart, and the welcome guide shows its notes in it; `Ctrl+Z` changes it back, in order with the rest of what you did. What a note is written in (`Math:`, properties, `True`) stays the same in every language. Adding a language is one file per package; see [§11.5](#115-international-from-day-one).

### 6. AI

The **AI** plugin lets a model you connect write and format notes as real blocks, and work in your vault in a chat. Your browser talks straight to the provider, with your key: no Octaether account or server.

| Provider | Needs |
|---|---|
| Anthropic (Claude) · OpenAI · Google Gemini · DeepSeek · OpenRouter | An API key from the provider (*Get a key* opens its page). A chat subscription (Claude Pro, ChatGPT Plus) is not an API key |
| Ollama (on this computer) | No key; start Ollama with `OLLAMA_ORIGINS` set to the site's address |
| Another (OpenAI‑compatible) | An address, and a key if it wants one (LM Studio, Groq, Mistral, a gateway); it must allow web pages (CORS) |

- **Connect once** in *Setting → Plugin → AI*: provider, key, *List models* (which tests the key), model, and **effort** (Default, Low, Medium, High, Extra high, Max). *Model for Convert*, in the same form while the Ink module is on (`HostContext.feature('Ink')`), is a field like the model's, with the same list: the one that reads handwriting (Claude Haiku with an Anthropic key until you say; empty: the chat's). A saved key shows only by its end, with *Change* and *Forget*.
- **Ask** (`Ctrl+J`, or *Ask AI* in a block's menu) is about **what is selected**: highlighted text, a selected block, or the whole note. Ready requests: *Format*, *Fix writing*, *Shorten*, *Continue*, *Summarize*, *Explain*; or type anything. The answer is drawn in a **Preview** and enters the note only on **Replace** or **Insert below**, in one undo step; type a change to revise it.
- **The chat** (✦ in the ribbon) sits in a pane beside the note. There the AI lists, reads, searches, creates, edits, moves, and deletes notes; reads a module's guide before writing its blocks; looks at a note as drawn; changes any setting when asked (folder, note, and tag colors and the CSS snippets that are on included); designs themes with every token the theme editor has (its guide lists each kind of block's tokens and the status and button ids from the app as it is, so a new module's show at once); writes CSS snippets, code languages, and your keys and macros; and, with Claude and *Search the web*, searches the web with sources. **+** attaches a note or a file (text, a picture, a PDF).

  | Mode | What happens |
  |---|---|
  | **Manual** (default) | Each change is shown with the lines it removes and adds, and waits for **Allow**, **Allow all**, or **Deny** |
  | **Plan** | It only looks, then proposes a numbered plan to carry out |
  | **Auto** | Changes are made at once |

  Every change has its **Undo** in the chat; deletes go to the trash. The AI writes into `.oi/` only what it designs, each checked before it is written: a theme (`.oi/Theme/`), a CSS snippet (`.oi/Snippet/`), a code language (`.oi/CodeLanguage/`), and the keys and macros (`.oi/Hotkey.oi`).
- **Kept in the vault:** **Memory** (`.oi/AI/Memory.oi`, read before every chat), chats (`.oi/AI/Chat/`, with archive and delete), and attachments and drawn pictures beside their chat (**Save to vault**, **Insert in note**).
- **Privacy and cost:** the key stays in this browser. A request sends the note (or only the selection), the memory, your words, and what the AI reads with its tools to the provider you chose, nowhere else; the provider bills your key, so give it a spending limit.

![Ask AI: the answer drawn as blocks, before anything is written into the note](doc/AI.png)

![The AI chat in Manual mode: a change waits for Allow, with the lines it removes and adds](doc/Chat.png)
- **Seeing the app:** *Let the AI see the app* (off at first) lets it take a picture of the whole window to check how a theme or CSS looks. It never controls the window: the app copies the page as it is at that moment and draws the copy into a picture off screen (a note it looks at is drawn off screen the same way, at 760 px, as *Save as picture* makes it: the whole note, which a long one makes small, or one block of it, `Plot 2` or words from it, to check a plot or a table up close). The picture shows everything in the window and goes to your AI provider; in Manual mode you see each picture and allow it first, and fields with a key are left blank. **Every picture the AI takes stays in the chat**, under the step that took it, so you see what it saw. It also writes CSS snippets and languages for code blocks, each checked before it is written.
- **Skill for other AI apps:** *Setting → Plugin → AI → Skill for other AI apps → Export* (or *Export the AI skill* in the command palette) downloads what this AI knows as an [Agent Skill](https://agentskills.io): `octaether-ink/SKILL.md`, how to work in a vault from outside the app, and a file for the format, every block type that is on, themes (with each block's tokens and the ids a theme orders), CSS, code languages, keys, settings, and commands. Unzip it into `~/.claude/skills/` for Claude Code, or upload the zip as a skill in the Claude app, and that AI works in your vault's files with your own subscription, no key here. It is made each time from the same guides the chat reads, so it is never out of date with the app that made it; it holds none of your notes, settings, or keys.

### 7. Make it yours

**Your setup in one file:** *Setting → About → Export setup* writes everything you set (settings, the modules' and plugins' too, which are on, hotkeys and macros, the language, your themes and their order, CSS snippets, palettes, gradients; never the AI key) into one file; *Import setup* on another device shows what it brings, each part to keep or leave out, and the app starts again with it (the toast after takes it all back). A part for a module or plugin you don't have is kept, and works once you add it.

**Hotkeys** (on a Mac, `Ctrl` is `⌘` and `Alt` is `⌥`):

| Action | Keys | | Action | Keys |
|---|---|---|---|---|
| New note | `Alt+N` (tab) · `Ctrl+N` (app) | | Bold · italic | `Ctrl+B` · `Ctrl+I` |
| Close tab · next · previous | `Alt+W` · `Alt+PageDown` · `Alt+PageUp` | | Strikethrough · highlight | `Ctrl+Shift+X` · `Ctrl+Shift+H` |
| Quick switcher | `Ctrl+O` | | Inline code · inline math | `Ctrl+Shift+C` · `Ctrl+Shift+M` |
| Save now | `Ctrl+S` | | Link | `Ctrl+K` |
| Command palette | `Ctrl+P` | | Duplicate block | `Ctrl+D` |
| Setting | `Ctrl+,` | | Move block up · down | `Alt+↑` · `Alt+↓` |
| Edit ⇄ Read · Source | `Ctrl+E` · `Ctrl+Shift+E` | | Delete the selected block | `Delete` |
| Find · replace | `Ctrl+F` · `Ctrl+H` | | Undo · redo | `Ctrl+Z` · `Ctrl+Shift+Z` |
| Search every note | `Ctrl+Shift+F` | | Add a property | `Ctrl+;` |
| Graph view | `Ctrl+G` | | Next theme | `Ctrl+Shift+L` |
| Back · forward | `Ctrl+Alt+←` · `Ctrl+Alt+→` | | Rename note | `F2` |
| Ask AI | `Ctrl+J` | | Split right | `Ctrl+\` |
| Edit the block as text | `Ctrl+/` | | | |

- **Rebind anything** in *Setting → Hotkey*, like a game's controls screen: **+** records keys (two chords in a row work), a key used twice turns red, **↺** restores the default (and goes when the keys are the default again). The filter finds a command by its name or its keys, written any way (`ctrl+shift+c`, `cmd + /`, `⌘K`), and the keyboard button beside it takes the keys you press and shows exactly what uses them. For the commands that open a link, **+** takes a click too (the button and the keys held). While **+** waits (`Esc` stops it, the window stays), a key can also be typed as text (`ctrl+shift+k`, `Cmd+K`, `Ctrl+K Ctrl+C`, `middle-click`): what it reads as shows as you type, or why it can't be read, and `Enter` adds it. A browser tab can't use a few keys the browser keeps (`Ctrl+N`, `Ctrl+T`, `Ctrl+W`).
- **Macros** are commands of your own: a name and steps (*Toggle a setting*, *Switch theme*, *Set the view*, `AI.Ask` with a request), shown in the palette and given keys. Keys and macros are kept in the browser and in `.oi/Hotkey.oi`:

```text
Kind: Hotkey
Format: Oi 1
Binding:
	- {Command: Graph.Open, Key: Mod+G}
Macro:
	- {Id: Macro.LectureMode, Title: Lecture mode, Step: [{Command: Setting.Toggle, Argument: Code.LineNumber}, {Command: View.Set, Argument: Read}]}
```

**Setting** (`Ctrl+,`): Editor, File, Appearance, Hotkey, Module, Plugin, About. Every setting explains itself, and `Ctrl+Z` takes back the last change. Values are kept in the browser and, in a vault, in `.oi/Setting.oi` (only those that differ from the default).

| Setting | Choices (default first) | What it does |
|---|---|---|
| `Editor.ClickToEdit` | SingleClick, DoubleClick, HotkeyOnly | How a block turns into its source |
| `Editor.LivePreview` | On, Off | A paragraph being typed in looks as it does on the page (Markdown marks shown only at the cursor, inline blocks drawn); the Source view folds and colors on the same editor. Off: plain text fields |
| `Editor.DefaultView` | Edit, Read, Source | The view notes open in |
| `Editor.DateFormat` | Theme, Short, Long, DayMonth, ISO, US, DayFirst, Chinese | How dates show (`Nov 4, 2026`, `04/11/2026`, `2026年11月4日`); Theme: the theme's `Date.Format` |
| `Editor.ReadableWidth` · `SyncScroll` · `BlockOutline` · `BlockHandle` | On/Off | Line width about 750 px · panes of one note scroll together · outline the block being edited · `⋮⋮` and `+` beside blocks |
| `Appearance.FontSize` | 16px, a slider from 13 to 22px | With the Theme plugin off: the note's text size. On, it is the theme's (`Size.Body`, the Type part's *Text size*), and a size set here goes into a copy of the theme |
| `Appearance.AccentColor` · `BackgroundColor` | The theme's own, or any color | With the Theme plugin off: links, buttons, outlines · a tint for every layer. On, a theme has its own (*Start from one color*), and these go into a copy of it |
| `Appearance.HoverHighlight` · `HoverColor` | On, Off · any color | With the Theme plugin off: lights the character under the pointer. On, a theme has its own (`Hover.Style`, `Color.Hover`), and these go into a copy of it |
| `Theme.Active` · `Theme.Mode` | Folio, then every theme (Classic with the Theme plugin off) · System, Light, Dark | How the app and every note look · light or dark |
| `Appearance.Snippet` | A list of names, `[Exam, Wide]` | The CSS snippets that are on (Appearance → CSS snippets) |
| `AI.ViewApp` | Off, On | The AI may take a picture of the whole window (Manual mode shows each first) |
| `Folder.Color` · `Note.Color` · `Tag.Color` | A list of `Biology: #3d8a7a` (`Biology/Cell.oi: Danger`) | A folder's color · a note's own, over its folder's · a tag's color, everywhere (the AI sets them too) |
| `File.OpenLast` · `NewNoteLocation` | On, Off · VaultRoot, CurrentFolder | Reopen the last vault · where new notes go |
| `File.DeleteTo` · `ConfirmDelete` · `UpdateLink` | Trash, Permanent · On, Off · On, Off | Where deleted files go · ask first · renaming rewrites `[[links]]` |
| `File.AttachmentFolder` | `Attachment` | Where pasted pictures and videos go (empty: next to the note) |

**Each module and plugin has its own page** with its switch, settings, features, and aliases:

| Module or plugin | Settings |
|---|---|
| Text · Property | `Text.TaskToggle`, `TagPill`, `SpellCheck` · `Property.ShowType`, `TagHash` |
| Math | `Math.Font`, `Numbering` (Numbered, All, None), `ShowError`, alias `$$` |
| Code | `Code.LanguageLabel`, `CopyButton`, `LineNumber`, `Wrap`, `Highlight`, `TabSize`, aliases ```` ``` ~~~ ```` |
| Chemistry · TikZ | `Chem.BondLength`, `LabelAvoid`, `ShowProblem`, feature *Drawing on Boards* · `TikZ.Scale`, `ShowProblem` |
| Table · Plot · Calendar | `Table.MaxRow` · `Plot.Interactive`, `Height` · `Calendar.WeekStart`, `Snap`, `Duration` |
| Image · Video · HTML · Layout | `Image.Align`, `Zoom` · `Video.Width` · `HTML.Style` · `Layout.StackWidth` |
| Theme · Palette (plugins) | None: Theme adds the themes and keeps yours; Palette keeps its palettes in the browser |
| AI (plugin) | *Connection* (kept in the browser), `AI.Context` (Note, Selection), `AI.Mode` (Manual, Plan, Auto), `AI.Web`, *Memory* |

![Setting → Hotkey](doc/Hotkey.png)

### 8. Good to know

- **Status bar** (bottom right): the cursor position in Source, the word and character counts (of the selection too), and the save state (click to save). Modules add items; each switches on or off for a theme in the theme editor's *Layout* part (with the Theme plugin off, in *Appearance*).
- **When a block can't render**, nothing is lost: its text stays, in a **dashed outline**, amber when its module is off ("the Math module is off (Setting → Module)"), red when the content has a mistake, explained. Its text is all of it, the blocks in it too (Board off, a flowchart is its source). What is drawn over a block (`Ink {On: ^id}`, `Board {On: ^id}`) is its text right under that block, so nothing is hidden and nothing is in the way; on a Board a long one is folded to its name and opens when pointed at or tapped. A note laid out by a module that is off is a plain document until it is on.
- **Offline and install:** the web app is a **PWA**: it opens offline and installs as an app (Chrome or Edge: the install icon; iPad and iPhone: Safari → Share → *Add to Home Screen*); installed on a computer, it opens `.oi` files. It opens at once from the browser's copy and **updates itself** when that loses nothing; while you write, a message with **Reload** waits instead.
- **On phones** the ribbon becomes a bottom bar, the sidebar a drawer, and columns stack.
- **Another app writing your notes** (Claude Code in the vault's folder, a sync client): what it changes goes into the open note at once, beside what you are typing, line by line; the view and the cursor stay where they were, and a save never writes over a change it hasn't taken in. Only when you both changed the same lines does a message say so (once), with yours kept there and *Use the file's version* to take theirs.
- **Tabs keep their place:** a tab switched back to opens at the block that was at the top of it, even before its math and plots have drawn; Back does the same, and the Source and Edit views keep the same part of the note at the top when you switch between them.
- **Where notes live:** in your vault's folder, or, for quick notes, in the browser's storage (IndexedDB), which browsers can clear: move quick notes into a vault or download them.

<img src="doc/Phone.png" width="300" alt="The welcome guide on a phone">

---

## Syntax at a glance

A note is a `.oi` file. The full grammar is in [§5.3](#53-syntax-rules-normative).

````text
---
Created: 2026-09-29 10:02 -04:00
Id: 01j9zq3k7x4m2v8r6t0b5n1c9d
Format: Oi 1
---

A paragraph is a Text block. **Bold**, *italic*, ==highlight==, `code`, [[Another Note]], #Tag,
inline math {Math: e^{i\pi} + 1 = 0}, any block inline {Chem: 2H_2 + O_2 -> 2H_2O}, [colored]{Color: Accent}.

- A list item is a block.
	- A deeper line is a child of the block above:
		Math: a^2 + b^2 = c^2

Math {Numbered: True}: E = mc^2

Code {LineNumber: True}: Python
	def rate(k, a, b):
	    return k * a * b

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

Image {Width: 240}: Attachment/Benzene.png
	The caption, in *Markdown*.

Property:
	Tag: [Organic, Lecture 05]
	Course: CHEM 2310

Callout {Kind: Warning}: Callouts hold blocks
	Any block, including this text and a table.

Grid {Gap: 16px}:
	Column {Width: 60%}:
		Chem: &1 =30 -330 =270 -210 =150 -&1
	Column {Width: 40%}:
		TikZ:
			\draw[->] (0,0) -- (2,1) node[right] {$v$};

Table {Title: Gym log, Column: {Calorie: {Unit: kcal, Summary: Average}}}:
	Date,Workout,Calorie
	2026-11-02,Legs,520

Plot {Data: Gym log}:
	(Date, Calorie) {Kind: Line, Trend: Linear}
	y = a sin(x)
	a = 1 {Slider: [0, 3]}

Calendar {Show: Week}:
	Event {Start: 2026-09-07 09:00, End: 10:30, Repeat: {Every: Week, On: [Mon, Wed]}, Skip: [2026-11-23..2026-11-29]}: Linear Algebra
		Room 204
````

| Write | Get |
|---|---|
| A Markdown line | A Text block: heading, list item, to‑do, quote, table, or paragraph |
| `Type {Props}:` + indented lines | A typed block; its body is raw text (`Math`, `Chem`) or child blocks (`Callout`, `Grid`, `Board`) |
| `Code {Wrap: True}: Python` | A type with a **header argument** (`Code` → `Language`, `Image`/`Video` → `Source`, `Table` → `File`) |
| ```` ```Python ```` … ```` ``` ```` · `$$ … $$` | **Aliases** of `Code` and display `Math` |
| `{Type: …}` · `[text]{Props}` | Any block inline · a styled span |
| `![caption](Cell.png)` · `![[Cell.png\|300]]` | A picture in text |
| `[[Note]]` · `[[Note#^id]]` · `#Tag` | A link · a link to a block · a tag |
| `^id` after a header or text | A block ID, written only when something links to the block (or ink is bound to it) |
| `Pen Red 2: 120 40, 3 1` in an `Ink` block | A stroke: tool, color, width, then its start and steps (pressure and tilt as third and fourth numbers) |

---

## Roadmap & TODO

**In this section:** [Done](#done) · [Next](#next) · [Later](#later) · [Known limits](#known-limits) · [↑ Contents](#contents)

Updates are numbered `1.Update.Fix`: the first number stays 1, and each update raises the second (1.3, 1.4, 1.5, …). Tick an item in the change that ships it. New tasks go under **Next**, bigger ideas under **Later**.

### Done

**Quality now:** 825 unit tests and 172 browser tests, run on every push; strict TypeScript; the main bundle 200 KB gzipped (the live editor, the textarea Source view, the settings, the graph, panes, the theme editor, the drawing tool, math typing with its shortcut table, an Event's card, the pen, ink's drawing, pages, pdf.js, pdf-lib, the slide reader, and Find load when first used) + 17 KB CSS gzipped; every review checked in Chromium, WebKit, and Firefox at desktop and phone sizes

#### 1.5 (current)

- [x] **Ink: handwriting kept as text:** an `Ink` block holds strokes, one line each (`Pen Red 2: 120 40, 3 1, …`: tool, color, width, the start, then steps; pressure and the pencil's tilt as third and fourth numbers; `Dash`, `Opacity`, `Head` in braces); a color is written as its `#hex` on light paper and drawn lighter on a dark page, its hue the same (`Red`, `Blue`, and the theme's `Text` work too); the theme says which ones the bar offers; a highlighter is drawn under everything, a pencil is grainy
- [x] **The pen:** `Ctrl+Alt+P` or the pen in the ribbon; Pen, Pencil, Highlighter, Eraser (`P`, `N`, `H`, `E`, yours to change), colors and three widths each; drawn while the pen moves on a low-latency canvas with every point the device reports and a few ms predicted, steadied (*Smoothing*, *Prediction*), then saved as text, each stroke one step of `Ctrl+Z`; a real pen writes and a finger scrolls once a pen is seen (*Finger*: Auto, Draw, Scroll), the pen's eraser end or its side button held erases
- [x] **The pen decides by where it lands:** on a Board (strokes near an Ink block join it); between blocks or below them, a writing area (`Board {Paper: Roll}`) appears and grows as you write near its bottom; on a paragraph, list, code, or table the ink follows the character under it as you type before it or the text rewraps (`Ink {On: ^id, At: 132}`, right under that block in the file, the block given an ID in the same step); on a picture, plot, or structure it scales with the block; in the margin it stays beside its block
- [x] **Eraser:** only what it passes over (a stroke cut in two keeps both ends), whole strokes, or highlighter only, one step per gesture
- [x] **One Board, one bar of tools:** a Board block, a canvas, and pages share one bar, its first row always the same, the row above it only what the tool or the selection can do; Ink and Chemistry add their tools to it (`registerBoardKit`). Select picks blocks and single strokes (click, box, or lasso), moves them with guides where things line up, turns and scales, resizes shapes and the width of text, nudges, copies, duplicates, and puts in front or behind; a second click types, or uses the block's own controls; each gesture one step of `Ctrl+Z`
- [x] **Canvas:** `Layout: Board {Paper: Infinite}`, a note that goes on in every direction: pan and zoom (wheel, `Space`, pinch), text where you double-click, any block from `/`; pictures pasted or dropped go where you point
- [x] **Flowcharts:** the `Shape` block (ten kinds, a color inside or only its edge, words with math) and arrows that run straight, curved, or in right angles (`Route: Elbow`), keep off the boxes they join, and follow as they move; the dots beside a block pull out an arrow or the next shape; a *Flowchart* template
- [x] **Chemistry in place:** one button on the bar; structures, electron-pushing arrows, and their labels are drawn right on any Board at its own size and zoom, each change written into the note; a bond drawn over a bond makes it double, then triple; a structure turns by its angles (letters upright) and scales whole
- [x] **Page layouts that keep everything:** Document, Canvas, and Page turn into each other with every block where it was, as one step
- [x] **Convert:** picked strokes are read by your AI as text, math, or chemistry, previewed as drawn, then *Replace* or *Insert below* in one step (any provider that reads pictures; a writing area emptied by Replace goes with its strokes)
- [x] **PDFs and slides to write on:** *Import a PDF or slides* keeps the file in the vault and opens a note whose pages are the file's (`Layout: Board {Paper: Page, Background: Lecture 3.pdf}`), drawn as they come into view (pdf.js for PDFs, our own reader for `.pptx`: theme colors and fonts, placeholders with what they inherit, bullets, shapes, pictures, groups, tables); ink on a page is in its px (`Ink {Page: 2}`); a PDF or `.pptx` opened from the sidebar shows its pages with *Write on it*, and dropped or pasted on a note becomes pages there
- [x] **Export with the ink:** *Export as PDF with ink* writes the original pages with every stroke as a vector line (pdf-lib; the text still selectable), or the blank pages, the roll, or the picture written on, at their size; *Export as slides with ink* writes the deck back, every part as it was but the slides with ink, where each stroke is a freeform shape PowerPoint can move, recolor, or delete
- [x] **Paper:** pages (`Paper: Page`: `Page: A4`, `Letter`, `[w, h]`; *Add page*, or one long roll), blank until you choose lines (`Lined`, `Grid`, `Dotted`) or a background: a picture as a template, a PDF, slides; a writing area (`Paper: Roll`); *Page layout → Page* or *Canvas* makes a whole note paper (a new note offers both); a file's pages stay white with ink in its print colors in dark mode
- [x] **Easier every day:** a block dragged onto a Board (or *Put on a board* in its menu) is one step and comes back with `Ctrl+Z`; a card moved on a Masonry wall shows an empty slot where it goes; a table shows *New* and **+** when pointed at, and a summary row only once a column has one; a control in an HTML block (a fold's arrow, a checkbox, a player) works without opening the source; the language is beside Light and Dark at the top of Appearance too
- [x] **For modules:** the page on screen (`PageAccess`; `PageView.edit`, `insert`, `pickTemplate`, `menu`), tools on the Board's bar (`registerBoardKit`), a document's pages behind a Board (`Board.Page`), a file's bytes (`AssetResolver.blob`), files of any kind saved (`VaultFile.addFile`), a message (`PopupMenu.notify`), the AI reading a picture (`AI.Read`), the caret helpers in the SDK; a layout may keep its area when empty (`emptyArea`)
- [x] **1.5.4, everyday editing:** another app's change to an open note (Claude Code writing the vault) merges line by line with yours instead of asking, the app's own saves no longer read as such a change, and a save never writes over one; frames after a changed block stay where they are, so the editor keeps its focus and the page doesn't jump; blocks scrolled into view only as far as needed; a tab comes back to the block at its top; lists type as in Obsidian (`Tab`, `Shift+Tab`, `Backspace`, numbers that count on, item 10 on one line) with *Outdent* and *Indent* over a phone's keyboard; `Tab` stays in the page; text between two blocks that aren't text (the gap line, `Shift+Enter`, *Add text above/below*); a calendar's event under it, its head its details and its notes edited as the page is, and its Week and Day views taller by their edge, up to the whole day, with the bar and days staying at the top; tabs placed as Chrome places them, Back and a double-click in the sidebar returning to where you were, Source and Edit keeping the same part of the note at the top

#### 1.4

- [x] **One editor for typing:** paragraphs and the Source view are typed in CodeMirror 6, loaded a moment after the start (about 70 KB gzipped, never in the first download) and kept behind the app's own text field, so no module knows it; the note's history stays the only undo, and the plain fields stay as the fallback (*Setting → Editor → Live preview*)
- [x] **Live preview:** Markdown marks hidden until the cursor is in them; headings, bullets, to‑do boxes (a tick is one step of `Ctrl+Z`), code, highlights, tags, and links drawn as on the page; `{Math: …}` and pictures drawn, opened as text in the line when the cursor reaches them, with a preview box above the line that never covers the `\` list; `↑`/`↓` leave a wrapped paragraph only from its first or last row; Chinese and Japanese input methods
- [x] **Math in a sentence as `$x^2$`** too, as in Obsidian (money stays money: `$5 and $10`; `\$` is a dollar sign), drawn on the page and in the live editor, with the `\` list inside it; brackets in TeX colored by depth (a Math block, an equation in a sentence, the Source view), one left open marked
- [x] **Links and copying:** a click on a link in the Edit view edits it and a card over it opens it (the same tap then Open on a phone), `Ctrl+click` follows it, `Ctrl+Shift+click` and a middle-click in a tab behind, `Alt+Enter` from the keyboard (clicks are keys of the three link commands, recorded with **+**); Setting → Hotkey finds commands by their keys (typed any way, or pressed), and a key can be typed as text where it is recorded, read as it is typed; text selected on the page copies (and cuts) as the note's own text, whole blocks with their headers
- [x] **Edit as text:** `Ctrl+/` and the block menu open any block's own text in place, the drawing kept beside it (tables, calendars, properties, columns and boards with the blocks in them)
- [x] **Math in LaTeX's own font:** Latin Modern Math comes with the app (fetched only when math is drawn), so roots join their bars and accents sit as in LaTeX; `\overline` and `\underline` drawn as rules as wide as their group, `\widehat` stretches
- [x] **Table cells and plot lines in the live editor:** a click on a cell's text types there at that character (beside it, the cell is picked), every cell's text lit under the pointer; a click on a plot's formula opens its line with the caret at the piece clicked, each piece lit under the pointer; a Text cell looks as it is drawn while typed (bold, links, `$x^2$`), a Math cell and a plot's line get the math typing and colored brackets; a number among words in a cell is text (`$x^2$` made a column a Number column)
- [x] **Tables typed as a spreadsheet:** a first click picks a cell, a click on the picked cell types there; numbers and dates are typed where clicked too (`1,200.5 kcal` opens as `1200.5`, the caret at the digit clicked; a date with a calendar beside it); a drag in a cell's text selects in it, and out of the cell it picks cells; `Enter` on the last row adds a row (left empty, it goes again, as an empty list item does); `Shift+Tab` goes to the cell before; dates shown as Setting or the theme says (`Date.Format`: `Nov 4, 2026`, `04/11/2026`, `2026年11月4日`, …), a calendar in the theme's colors; a click outside a table lets its cells go; the cell typed in keeps its column's width; a paste goes to the top left of the cells picked (picked upward, it went one column off); one cell of a typed column pastes as `{Chem: …}` in a sentence or a block on an empty line; the Type menu with icons and *New formula column*; the Filter chip typed in place with what doesn't read said; the Group chip changes column or period; Analyze in a window that moves, its histogram labeled; a dragged column shows one line where it goes; Math's limits and Plot's points in the theme editor's Block part
- [x] **Blocks as you type and paste:** `Math: ` with its space is a Math block at once; a block's text pasted on an empty line is that block; a table's cells dragged with `Alt` move out as a block, a table of them, into a sentence, or onto other cells (`Ctrl` copies), and a block dragged onto a cell goes in it; `Alt` outlines a cell, the cells picked, a plot's entry, or a calendar's event as it does a block; math in a line as tall as the text beside it; every cell lights its letters under the pointer (a first click picks, a second types); `Ctrl+/` works on a table being used, and a click on an empty part of a table (its bar, around the grid) picks the table as a block; a table cell shows the arrow, not the spreadsheet cross over its letters; a row dropped where it was is no longer left faded; the open tag cell on plain paper; ticking a box in a table of notes no longer moves its columns
- [x] **Fixes:** text being typed kept the size it is drawn at (a table on the page made every text field smaller); `Ctrl+Z` while typing takes back a theme or setting changed since the last edit, as it does outside the text
- [x] **Keys and folding:** `Ctrl+Home`/`Ctrl+End` go to the start or end of the block being typed in, then of the note (the Edit view and the Source view); the Source view folds a heading's section and any line with deeper lines (a list item's items), its arrows centered and bigger, `…` to open
- [x] **Every block's text in the live editor** (Math, Chem, Plot, TikZ, …, and *Edit as text*); Code typed in place keeps its colored copy
- [x] **Typing help for every module:** a field says what it is for (`data-oi-typing`) and modules add help to every such field; Math typing (the `\` list, symbols, shortcuts, `Tab` through places) is now the Math module's, and works in a table's Math and Text cells and in the Source view's Math blocks too
- [x] **Source view:** on the same editor, with a block's lines folded under its header, Find marks, `Ctrl+Home`/`Ctrl+End`, and `Ctrl+Z` going to the note's history; only the lines in view are drawn, so a long note stays quick

#### 1.3

- [x] **Math typing:** a `\` list of symbols and structures in the theme's menu; symbols become their characters as you finish their names, and read exactly as their commands; shortcuts by group, yours to change, add, remove, regroup (groups of your own, dragged), give other triggers (`\varepsilon :e`), export, and import (derivatives, accents, matrices, sums), each drawn in the list; `Tab` through a shortcut's places, a matrix's cells, out of a group; `Enter` adds a matrix row; `Ctrl+Z` gives back what you typed; singular names (`\exist`)
- [x] **Math look:** where limits go for sums and for integrals, in a block and in a sentence, from the theme or your setting; accents from the math font, set over a slanted letter's top; the hover follows the theme's caret
- [x] **Plot:** TeX in lines (`\frac`, `\mu`, sums and products); `r` a number where another line reads it as one (or `Polar: False`); sequences, cobwebs, orbit diagrams; solution curves through a field with arrows; complex functions by domain coloring; folders; lines dragged to reorder, into and out of folders; hide with a click on the dot, color with a right‑click; point shapes from the theme; the box's shape (`Aspect: 4:3`, `1:1:0.5`) from a view menu or the bottom edge, nothing stretched; keys on a plot; finer arrow density; formulas as big as a Math block's
- [x] **Setup file:** settings, hotkeys, themes, snippets, palettes in one file, imported with a look at each part first and Undo after
- [x] **Fixes and speed:** a new folder in a folder vault stayed only a moment (the folder watcher redrew the tree and dropped the name field); a vault that can't be found leaves every Recent list at once, with **×** in the sidebar and the vault switcher too; switching tabs keeps the last notes drawn, and blocks far off screen wait to be laid out and drawn (a long note with 30 plots: opening about 1 s → 0.2 s, back to its tab about 660 → 40 ms, closing the vault about 660 → 170 ms); the `/` menu's two‑line entries (a field and its point, a sequence and its start) kept only the first line; a plot moved where blocks flow lost its own range (`X: [-6, 6]` was taken for a place on a Board, which is one number)

#### 1.2

- [x] **Themes:**
  - Themes that reshape the app (Classic, Folio, Desk, Dock, Notebook, Paper, HighContrast), each with its own colors, fonts, and start screen, in Light and Dark with a Mode setting
  - The theme editor: layout, colors grouped by use, fonts shown in themselves (a device font, or a font file kept in the theme), eight kinds of corner (each theme its own), a backdrop (a wallpaper, and glass over it; the Glass theme), and each block's colors on a live picture of it; its own Undo; themes on the device or in `.oi/Theme/`, imported and exported
  - A theme for one note (*Page theme*) or one block (block menu → *Theme*); module tokens for plots, tables, calendars, and code; a background color; folder colors; your themes ordered, duplicated, and deleted from their cards
- [x] **Polish:** settings taken back with `Ctrl+Z`; tabs dragged with a ghost, a split guide that glides, panes that morph, a new tab that grows in; a springier graph; the hover outline kept under the tab bar and following blocks that move; centered tag chips, tag and folder colors undoable; slice and bar colors, bars colored by value; Masonry cards that never overlap
- [x] **Under the hood:** `main.ts` split into feature files that each get one `AppContext`; one `Ctrl+Z` router for the note's history and Setting's; the settings and theme files of earlier versions read in one place each, by version; plugins keep their things through a `Storage` extension (the AI's key as a secret) and the app asks `platform.ts` what the place it runs can do; a note another app changes shows the change (Chromium); Chem's and TikZ's drawing load on first use and every package is free of side effects, so the main bundle is 170 kB gzipped (was 199); browser tests in the repository and a *Check* workflow (types, tests, build, size, browser tests) on every push
- [x] **Theme CSS and more controls:** CSS in themes and your own snippets, made safe (nothing loads from the web) and placed in layers after the app's, with safe mode; names for CSS kept from version to version (Hook 1); a theme's own options, editor parts, ribbon and header buttons; each heading level, line height, page width, links, lists, quotes, callouts, tags, dividers, density, icons, scrollbars, motion; code colored per language with fonts per language and writing system, 30 languages and your own; table columns drawn as text, math, chemistry, or code, widths by kind
- [x] **Typing and undo:** a block's header line becomes the block when you leave it; Backspace beside a block selects it instead of skipping it; Backspace right after a line became a block brings it back; properties that don't read are kept as typed, with *Make it a list*; changes in other notes and files are steps of `Ctrl+Z`; a table of notes' sources as chips, its rows in an order of its own; toasts that let clicks through
- [x] **AI and guide:** the AI changes settings and themes (one block's too), writes a note's header, keeps pictures a model draws, and knows *Full width*; the welcome guide in folders (Basic, Block, Example), each note with steps to try, five worked examples, in English and Chinese; the drawing tool loads on first use
- [x] **Code, AI, logo:** a code block typed in place in its own colors, with line numbers as a property (`LineNumber`) and an icon to copy; the AI's guides drawn from the app itself (every theme token, list settings such as folder colors, hotkeys and macros), a picture of one block of a note, every picture it takes shown in the chat, its skills exported as an Agent Skill (*Export AI skill*) for Claude Code and other agents; Folio the default theme; a new logo (Facet) and the tab's icon drawn in each theme's own design; HighContrast pure black and white, every color at 7:1 or more

#### 1.1

- [x] **Language, export, import:** a language switcher with Simplified Chinese (the app and the welcome guide), one file per language; a note as Markdown or a picture, a block as a picture; a vault as `.zip`, out and back in
- [x] **AI chat:** a chat in a tab where the AI works in the vault with tools (read, search, write, edit, move, delete, see a note drawn, run commands, the web with Claude), in Manual, Plan, or Auto mode with a diff and Undo for every change; memory and chats kept in `.oi/AI/`
- [x] **Tabs and languages:** a double‑click opens a tab, `Ctrl`+click a tab behind; every module's own controls in Chinese, each module with its own word list; a test that finds words drawn without `t()`
- [x] **Split panes:** any number, side by side or stacked, each with its tabs and view; one note in two panes is one note, scrolled together
- [x] **Tables, plots, calendars:** Tag columns (several per cell, names with spaces, colors), a typed new column, columns dragged, vault‑wide tag colors; vector fields in 2D and 3D with gradients, 2D lines in 3D, one kind per plot, the `/` line, sliders playing together; clearer event notes; chemistry arrows in 15° steps (`Alt` for any angle)
- [x] **AI and tags:** the connection in Setting (the key shown only by its end), effort, a themed model list; the chat beside the note with everything under its field, attachments (notes, text, pictures, PDFs), chats archived and deleted; the Ask AI box kept as a chat, *Open in chat*; one tag rule (commas, quotes), the vault's tags suggested, vault‑wide colors, *Edit tags* in one panel, `tag:` listing tags, *Rename everywhere*

#### 1.0

- [x] **Format and core:** `.oi` files (`Oi 1`) with a byte‑exact round trip; undo across text and renames; a render host with an error boundary per block; vaults (folder, quick notes, memory) with trash, link rewriting, backlinks, tags, graph, and search; one registry for modules, plugins, and settings
- [x] **App:** start screen and vault switcher, file sidebar, tabs with their own history, three views, find, search, quick switcher, palette, graph, rebindable hotkeys and macros, a settings page per module and plugin; a PWA on Vercel
- [x] **Modules:** Text, Property, Layout, Board, Math, Code, Chemistry, TikZ, Table, Plot, Calendar, Image, Video, Markdown, HTML. **Plugins:** Theme, Palette, AI
- [x] **AI:** your own model with your own key, straight from the browser (Anthropic, OpenAI, Gemini, OpenRouter, Ollama, any OpenAI‑compatible address); requests about the selection or the note, answers previewed as blocks, written on Replace or Insert in one undo step; a guide from every module, an instruction note
- [x] **Tables, plots, and calendars:** spreadsheet‑style tables and `.csv`/`.xlsx` files, tables found by title (*Plot this table*), Desmos‑style plots in 2D and 3D, pies and bars, calendars with repeats and time zones, `From:` references, full‑width notes; module code loaded on first use
- [x] **Boards and the drawing tool:** arrows between atoms, lone pairs, and bonds; tool groups, pan, and touch; `Alt` + drag for any block
- [x] **Support:** GitHub Sponsors and Ko‑fi links, the repository's Sponsor button, an automatic `Sponsor` label

### Next

**Apps**, so handwriting and transfer can start:

- [ ] Ink's latency measured on an iPad with Apple Pencil (the writing-feel page; Safari's Pencil input against Notability), then a native wet-ink layer if the web's falls short
- [ ] Ink: shapes that straighten when held, a ruler, text, shapes, and other blocks on pages in the exported PDF (only ink is exported now), the Pencil's double-tap and squeeze in the native app
- [ ] A Tauri shell (`app/native`), Windows first, with a native vault backend (WebViews have no File System Access, and no service worker on Tauri's scheme)
- [ ] A release workflow: a tag builds Windows, macOS, and Linux into a GitHub Release with the desktop updater; a Download page on the site
- [ ] iPad and iPhone through CI to TestFlight; Android (APK and a Play closed test); Support links hidden in store builds

**Features:**

- [ ] Files: empty the trash after a set number of days; another app's changes seen in Safari and Firefox (they have no folder watching)
- [ ] Links and panes: block links (`[[Note#^id]]`, `![[Note#^id]]`, *Copy link to block*), backlinks and outline panes; a pane without the focus that edits on the first click
- [ ] Editing: selection across blocks, an inspector panel, a keyboard toolbar on phones (lists have *Outdent* and *Indent* there since 1.5.4); calendar and property fields typed in the live editor too (today plain fields)
- [ ] Media: paste into a single file, crop and resize, renaming a picture rewrites its blocks; recording video and audio
- [ ] **Files a module opens:** a module says which files it opens in a tab of their own (`fileTypeList` on its definition: Image → pictures, Video → videos, Code → source files), so the app's file view asks the registry instead of knowing each kind; a module that is off leaves its files to open as plain text or download
- [ ] **Code opens source files:** a `.py`, `.js`, `.ts`, `.css`, `.json`, … file of the vault opens in a tab as one big code block, typed in place in its colors (the in-place editor of a code block), line numbers, find, and saved back as it is (no OI around it); new file from the sidebar with a language
- [ ] **Code languages with rules of their own:** a language file names its own groups of words beside Keyword, Type, and Builtin (`Word: {Decorator: ["@property"], Unit: [px, em]}`), and the theme editor's language rule shows a sample in that language (what is a comment, a keyword, a type, each pointed at) and styles each group: color, weight, italic, and, for the drawn block, size and font (`Code.Kotlin.Decorator`, `Code.Kotlin.Decorator.Weight`). Size and font change a character's width, so they show when drawn and not while typed in place (the colors and weight do). Today's files and themes already open in that version: unknown keys are kept
- [ ] Tables, plots, and calendars: Calendar Timeline, `Remind`, `.ics`; tables over 200 rows in `.oi/Data`; plots as pictures on Boards
- [ ] Boards: a generic editor in the Board module (today the Chem module gives it)
- [ ] Theme: palettes kept with the vault; labels beside the ribbon's icons; a page list beside the Notebook tree (OneNote's third column)
- [ ] Language: Traditional Chinese
- [ ] Export: a picture without the Edit view's controls (a table's bar, a plot's panel)
- [ ] `Card`: a flashcard module, as in Quizlet (a deck in a block, flip and shuffle in place)
- [ ] Setting: search, a "where does this value come from" badge, a toolbar editor, keymap presets, a module dependency view
- [ ] Math `\eqref` and `\ce{}`; chemistry `‡` brackets and SMILES
- [ ] AI: a browser in the desktop app that the AI can drive (open pages, read them, click) beside your notes; web search with providers other than Claude; sign in with OpenRouter (OAuth, no key to paste); the key in the OS keychain in the native apps

### Later

- **Phase 1, one lecture note from iPad to laptop:** `Transfer` over QR and LAN, a whole note exported to PDF by our own layout (today: the browser's print; a Board in pages exports with pdf-lib), `History`, Obsidian import, settings with live demos
- **Phase 2, the study workflow:** native wet ink, `Audio`, `Sync` with block merge, BLE transfer, `Collab` on a LAN, TikZ presets, slide decks (`Layout.Deck`)
- **Phase 3, power features:** running code (JavaScript, then Python) and reactive cells, `Collab` over the internet, the module registry, handwriting recognition, more exporters, an own PDF writer

### Known limits

- Safari and Firefox can't open folders, so they hold only quick notes and single files. A folder vault asks for access again after a browser restart.
- Deleted files go to the vault's `.oi/Trash`, not the system's recycle bin. A pasted picture needs a vault; web pictures and videos need the network.
- With the Chem module off, a free Board has no editor (its blocks still move with `Alt` + drag).
- Edits through `From:` join undo only while the other note is open in a tab; edits to a data file can't be undone. A note another app changes takes the change in at once in Chrome and Edge (merged with what you are typing; where you both changed the same lines yours stay, with *Use the file's version*); elsewhere, when the note is opened again or saved (a save reads the file first, so it never writes over a change).
- The AI's key is kept apart from everything else, as a secret; a web page has no keychain, so in the browser that is plain text in its storage: use a key with a spending limit, and *Forget* it on a shared computer. A provider that refuses requests from web pages needs a gateway that allows them.
- The AI searches the web only with Claude (Anthropic runs the search); with other providers it works with your notes only. On the web the AI can't use a browser of its own; that needs the desktop app.
- A pane without the focus shows its note but doesn't edit it: the first click gives it the focus, the next edits. It shows a picture, the graph, or a plugin's page only once it has the focus.
- A chat's Undo buttons last while the app is open; afterwards a change is undone like any other (`Ctrl+Z` in an open note, the trash for a delete).
- Slides are drawn by our own reader: charts, SmartArt, animations, and video show only as the picture the file keeps for them, if any, and a font the device lacks is replaced. A PDF page turned in the file (`/Rotate`) takes ink as shown, but its export draws the ink unturned. Typed blocks on pages aren't in the exported PDF or deck yet (ink is).
- Arrows join blocks on the same page of a note in pages, not across pages. The PDF export has the ink, not the text and shapes on the pages. Ink's Convert needs an AI that reads pictures.
- No native apps yet.

---

## Deploy

The web app is a static site, deployed to **[ink.octaether.com](https://ink.octaether.com)** with Vercel. Everything it needs is in this repository:

| File | Purpose |
|---|---|
| [`vercel.json`](vercel.json) | `npm ci`, `npm run build`, serve `app/web/dist`; security headers (a strict Content‑Security‑Policy: scripts only from the site, no eval, media from the web and the vault, frames only for YouTube and Vimeo, requests only to the site, to `https:` addresses, and to this computer, for the AI you connect), long caching for `/assets/*`, none for `sw.js`, every path served by `index.html` |
| [`app/web/public/manifest.webmanifest`](app/web/public/manifest.webmanifest) | Installable app, with a file handler for `.oi` |
| [`app/web/public/sw.js`](app/web/public/sw.js) | Offline and instant start: the cached page at once, refreshed in the background; open pages then show the new version by themselves, or offer Reload while you are writing |
| `app/web/public/icon*.svg/png` | App icons: the official mark, D Facet (a solid octahedron in the text color, its faces parted by fine lines, the lower left one in the accent where the nib writes), in Folio's design; maskable and Apple touch. Drawn from [`logo.ts`](app/web/src/logo.ts); the tab's icon is drawn in the theme's design and colors at run time |

**First deployment (about 10 minutes):**

1. Put the repository on GitHub, with `package-lock.json` committed.
2. Import it at [vercel.com/new](https://vercel.com/new). *Framework Preset*: **Other**; leave the root, build, and output settings empty (they come from `vercel.json`); set *Node.js Version* to **22.x** or newer.
3. Deploy, and open the `*.vercel.app` address to check the start screen.
4. Add the domain: *Project → Settings → Domains* → `ink.octaether.com`, and at the DNS host add a CNAME `ink` → `cname.vercel-dns.com` (or the value Vercel shows; on Cloudflare, *DNS only*). HTTPS follows within minutes.
5. Check `https://ink.octaether.com`: open the welcome guide, then reload with the network off; it should still open, and Chrome should offer to install.

**After that:** every push to `main` deploys, and every pull request gets a preview address (or `vercel --prod` from a terminal).

**If something goes wrong:** a failed build shows the same output as `npm ci && npm run build` locally; a blank page means the Content‑Security‑Policy blocked something loaded from elsewhere (bundle it instead); an old version shows *A new version is ready* with **Reload**; a slow first visit is the connection (compare `curl -w "%{time_total}\n" -o /dev/null -s https://ink.octaether.com`).

---

## Support

Octaether Ink is free and open source, with no ads and no account. If it helps you, you can support its work:

| Where | How | Fee |
|---|---|---|
| **[GitHub Sponsors](https://github.com/sponsors/Octaether)** | Monthly or once, with a GitHub account | None from a personal account |
| **[Ko-fi](https://ko-fi.com/octaether)** | Once or monthly, by card or PayPal, no account needed | None on one‑time gifts (card or PayPal fees apply) |

Money goes to development time, the Apple and Google developer accounts the iPad and phone apps need, and test devices. Starring the repository, reporting issues, and telling a friend help too.

The same links are on the start screen and in *Setting → About*. They live in one list, [`app/web/src/support.ts`](app/web/src/support.ts), and [`.github/FUNDING.yml`](.github/FUNDING.yml) gives the repository its **Sponsor** button. Issues opened by Backers ($10 a month or more) get the `Sponsor` label by themselves ([`.github/workflows/sponsor-label.yml`](.github/workflows/sponsor-label.yml), which needs a `SPONSOR_TOKEN` secret).

---

## Specification

The rest of this README is the design. Section numbers (§) are stable, so code comments can refer to them.

1. [Goal & principle](#1-goal--principle) · 2. [Naming convention](#2-naming-convention) · 3. [Architecture](#3-architecture) · 4. [Tech stack & dependency policy](#4-tech-stack--dependency-policy) · 5. [Data layer](#5-data-layer) · 6. [Rendering layer](#6-rendering-layer) · 7. [Editing layer](#7-editing-layer) · 8. [Module & plugin platform](#8-module--plugin-platform) · 9. [Transfer, sync, collaboration, history](#9-transfer-sync-collaboration-history) · 10. [Code execution](#10-code-execution) · 11. [UI, theme, hotkey, setting](#11-ui-theme-hotkey-setting) · 12. [Platform & packaging](#12-platform--packaging) · 13. [Performance budget](#13-performance-budget) · 14. [Security, privacy, testing](#14-security-privacy-testing) · 15. [Risk](#15-risk) · 16. [Decision log & open question](#16-decision-log--open-question)

**In short:**

- **One vault = your folder of notes + one hidden `.oi/` folder** for what the app owns: settings, hotkeys, trash, themes, stored files, history, cache.
- **One syntax for everything.** Notes and settings share one format: Python‑style indentation, YAML‑style `Key: value`, **PascalCase** names, case‑sensitive. Markdown lines are blocks; other blocks start with `Type:`; modules may add aliases.
- **Blocks hold blocks, anything can be inline,** and **no IDs in the file unless something links to a block** (the app tracks blocks with in‑memory keys).
- **Three layers:** data (text ⇄ block tree) → render (an engine per block type, only what changed, Light/Dark mandatory) → edit (click anywhere to edit a block's own source at that spot).
- **Module vs plugin:** a module adds a block type (`Math`, `Chem`, a third‑party `Sheet`); a plugin adds a system function (`Transfer`, `History`, `Palette`) and can extend modules. Almost everything can be switched off.
- **We own the renderers where control matters,** so fonts, colors, themes, and "edit just this part" work the same everywhere.
- **Transfer needs no server** (QR pairing, encrypted LAN, Bluetooth LE), and **collaboration and a git‑like history are first‑class goals** (every edit is a mergeable operation).

---

## 1. Goal & principle

**In this section:** [Requirement](#requirement) · [Non-goal (for now)](#non-goal-for-now) · [Principle](#principle) · [↑ Contents](#contents)

### Requirement

| Id | Requirement |
|---|---|
| R1 | One block‑based note mixes text, handwriting, math, chemistry, plots (2D, 3D, sliders), tables, code cells, images, audio, video, PDF pages, HTML, slides, boards, and events, replacing the Notability + Obsidian + Notion split |
| R2 | Portable: plain text is the source of truth, readable, git‑friendly; large data is stored by reference |
| R3 | Each block carries metadata: type, placement, font, colors, size, format, and an optional per‑block theme |
| R4 | A render engine per block type re‑renders only what changed, in Light and Dark at least |
| R5 | Inline editing, explicit styling (hotkeys, buttons, menus), resizing with content aligned, and editing part of a rendered equation or mechanism |
| R6 | Export to PDF and a lossless `.zip`; themes and palettes; a reshapeable UI, editable toolbars, user hotkeys |
| R7 | The same features on the web, desktop, iPad/iPhone, and Android, with the smallest possible core |
| R8 | Modules (content) and plugins (system functions) switch on and off with their own settings; an open, safe ecosystem |
| R9 | Fast device‑to‑device transfer with no paid server: QR, Bluetooth, temporary LAN link |
| R10 | Run code (JS, Python) in configured environments; everything else is rendered in‑house |
| R11 | Every setting has an explanation and a demo, and settings live in their own meta files |
| R12 | Real‑time collaboration, and history as a git‑like version tree |
| R13 | International from day one: any language, input method, script direction, and locale |
| R14 | Calendar: events are objects that hold any content, in day, week, month, and timeline views, analysed by tables |

### Non-goal (for now)

- Full LaTeX, TikZ, or chemfig compatibility (we support defined subsets plus importers).
- Opening proprietary files (Canva, Notability, GoodNotes); we import their PDF/PNG/SVG exports.
- Note encryption (decided: none), and a paid cloud service (possible later as an option).

### Principle

1. **Text is truth.** Indexes, thumbnails, and caches are rebuildable and never synced.
2. **Lossless round‑trip.** An unchanged note is written back byte for byte; an unknown or disabled block is kept verbatim.
3. **Everything is a block, from a module; every system function is a plugin.**
4. **Local‑first.** No account; the network is optional.
5. **Small core, lazy everything.** A feature costs nothing until it is on and used.
6. **Commands, not hard‑wired buttons.** Buttons, menus, hotkeys, gestures, and macros all name commands.
7. **Tokens, not raw colors,** so every block type follows Light, Dark, and custom themes.
8. **One naming convention** (§2).

---

## 2. Naming convention

**What users see or type is PascalCase and singular; what lives in the repo follows its tools' norms (kebab‑case files, TypeScript conventions), also singular.** Everything is case‑sensitive.

| What | Rule | Example |
|---|---|---|
| Product | "Octaether Ink", short "OI", repo `OctaetherInk`, web app ink.octaether.com | — |
| Note · bundle · system folder | Any title + `.oi` · `.zip` with `Manifest.oi` · exactly one `.oi/` | `Lecture 05.oi`, `.oi/Setting.oi` |
| Block type, property, value, module, plugin, layout, theme | **PascalCase, singular; an acronym keeps its capitals** (`Id` is a word) | `Math`, `Tag`, `Fixed`, `HTML`, `PDF` |
| Hierarchical name (setting, command, token, status item) | PascalCase segments, general → specific; a command is `Object.Action` | `Editor.ClickToEdit`, `Color.Text`, `Block.Insert` |
| Macro · keyword | `Macro.` + a name · `True`, `False`, `None` | `Macro.LectureMode`, `Numbered: True` |
| List‑valued property | Still singular | `Tag: [Chem, Lecture 05]` |
| Generated ID | Lowercase, compared case‑sensitively | block `^k8f2` (only when linked), note ULID, asset hash |
| Unit | CSS style | `12pt`, `55%`, `320px` |
| File inside `.oi/` | PascalCase, singular | `.oi/Theme/Midnight.oi`, `.oi/Trash/` |
| Repo file, npm package | kebab‑case, singular, `@octaether/<area>-<name>` | `core/format/src/document.ts`, `@octaether/plugin-palette` |
| TypeScript | camelCase values, PascalCase types; arrays end in `List`, never a plural | `childList`, `BlockNode` |
| CSS custom property · locale | `--oi-` + kebab of the token · BCP 47 | `--oi-color-surface1` · `zh-Hans` |

**Tool‑mandated exceptions:** `node_modules/`, `package.json`, `tsconfig.json`, `vercel.json`, and `manifest.webmanifest` field names, `.github/workflows/`, `README.md`, `LICENSE`. Disks that ignore case can't hold two names that differ only by case, so the app refuses them.

---

## 3. Architecture

```text
┌──────────────────────────── UI shell (app/web) ───────────────────────────┐
│ start screen · ribbon · sidebar · views · palette · setting · status bar  │
├──────────────────────────── EDIT layer (core-edit) ───────────────────────┤
│ command · hotkey · selection · editor session · drag · undo               │
├──────────────────────────── RENDER layer (core-render) ───────────────────┤
│ tree walk · layout protocol · theme protocol · style cascade · registry   │
├──────────────────────────── MODEL (core-model) ───────────────────────────┤
│ block tree · runtime key · operation · undo · change event                │
├──────────────────────────── DATA layer (core-format, core-vault) ─────────┤
│ .oi ⇄ tree · property syntax · meta file · vault · link · trash · search  │
├──────────────────────────── PLATFORM adapter ─────────────────────────────┤
│ Web: File System Access / IndexedDB     │ Native (Tauri, Rust, later):    │
│      / service worker                   │ file · LAN · BLE · crypto       │
└───────────────────────────────────────────────────────────────────────────┘
 MODULE = new block type; plugs into DATA + RENDER + EDIT (+ theme protocol)
 PLUGIN = system function (transfer, history, palette, export…); can extend modules
```

**Edit cycle:** a keystroke becomes an operation on a block key → the model patches that block → only it is re‑parsed and re‑rendered → its containers arrange again if a size changed → dependents (macros, embeds, bindings) are invalidated → autosave writes a minimal patch.

**Repository layout** (npm workspaces):

```text
core/
  format/   @octaether/core-format   .oi parser + serializer, header argument, alias, property syntax, ID
  model/    @octaether/core-model    block tree, operation, undo, change event
  render/   @octaether/core-render   registry (settings, features, alias), render host, layout + theme protocol
  edit/     @octaether/core-edit     command, hotkey, editor session, block action
  sdk/      @octaether/core-sdk      public types for module and plugin authors, extensions
  vault/    @octaether/core-vault    file-system interface, vault, trash, link, search
  expression/ @octaether/core-expression  math and data formulas → compiled functions, no eval (Table, Plot)
module/     text, property, layout, board, math, code, chem, tikz, table, plot, calendar, media (Image, Video),
            markdown, html (built) → ink, pdf, audio
plugin/     theme, palette (built) → transfer, sync, history, export-pdf, export-zip, import-obsidian, collab
app/web/    Vite app (and the frontend of native shells): main.ts makes the parts and installs the features
            (below); workspace.ts, sidebar.ts, tab-bar.ts, note-head.ts, source-editor.ts, gutter.ts…;
            e2e/ the browser tests, script/ the bundle size check
sample/     Guide/ (the welcome guide), Reference.oi (used by tests)
doc/        screenshots for this README
```

**Inside the web app.** `main.ts` makes the parts (the registry, the workspace, the edit session, the sidebar, tabs, header, panes) and the view state (Source, Edit, Read; what is on screen), then installs each feature from a file of its own. A feature exports `installX(app)`, gets one `AppContext` (`app-context.ts`: the parts as getters, read when used, so a feature installed before a part is made still finds it), and returns its own functions, which join `app` for the others:

| File | Feature |
|---|---|
| `chrome-theme.ts` | The theme and mode the settings ask for, its colors and layout on `<html>`, the wallpaper and glass, a note's own theme on its page, the editor settings (text size, hover) |
| `vault-open.ts` · `note-open.ts` · `file-view.ts` | Folders, new vaults, quick notes, recent vaults, the welcome guide, the vault switcher · opening notes here, in a tab, or behind; the quick switcher; `[[links]]` · a picture, video, or data file on its own |
| `block-action.ts` · `media-drop.ts` · `color-menu.ts` · `note-menu.ts` | The block menu, insert, turn into, format, page layout and theme · pictures pasted or dropped · tag and folder colors · the tab and note menus |
| `command.ts` · `keyboard.ts` · `history.ts` | The commands, their default keys, macros · hotkeys and the keys a module looks up · which history `Ctrl+Z` takes back |
| `app-extension.ts` · `note-target.ts` · `panel.ts` | What modules and plugins get: assets, the note index, menus, commands, the vault's files, settings · the note on screen for a plugin that writes into it (the AI) · plugin pages in tabs |
| `platform.ts` · `migration.ts` · `trash.ts` · `app-update.ts` · `scroll-hold.ts` | What differs where the app runs (below) · settings of earlier versions (§5.10) · the trash · a new version offered · scroll boxes that keep their length when what they hold gets shorter |

**Undo** has two histories: each note's (its text, properties, renames, and a tag's color chosen on it) and Setting's (settings, a theme edited or deleted, the language). `history.ts` takes back whichever step is newer and makes them again in the opposite order; a field typed into and not kept yet is put back first; Setting, while open, has only its own.

**Platform.** `platform.ts` says what differs between a browser and a native shell: where small things are kept and secrets go (`Storage`), whether a folder opens as a vault, whether a folder tells of files another app changed (`FileSystem.watch`: `FileSystemObserver` in Chromium), and whether `Ctrl+N` reaches the app. Plugins keep their things through the `Storage` extension (`storageOf(context)`), never `localStorage` directly, so a native shell swaps the place (and the system keychain for the AI's key) without touching them.

**Loading.** The main bundle stays under 200 kB gzipped (`npm run size`, in CI). A module's drawing code loads the first time it is drawn (`lazyRenderer`, `lazyCode` in the SDK: Plot, Table, Calendar, Chem, TikZ) and is fetched when the page is idle; when it arrives, the registry draws every block again, so an inline drawing that showed its text draws itself. Every package is `"sideEffects": false`, so what nothing uses is left out.

---

## 4. Tech stack & dependency policy

| Concern | Choice | Why |
|---|---|---|
| Core language | **TypeScript (strict)** | One codebase for the web and every native WebView |
| Native shell | **Tauri 2** (desktop, iOS, Android) | Small binaries; Rust for LAN, crypto, zip, BLE, print. Capacitor is plan B for mobile |
| Block surface | **Own keyed reconciler, no framework** | Per‑block updates; modules depend on no UI framework |
| App chrome | Plain DOM now → SolidJS if the UI outgrows it | Fine‑grained, ~7 KB |
| Math font | **Latin Modern Math** (GUST Font License), bundled as WOFF2 and fetched only when math is drawn; a copy on the device first | LaTeX's own look; its roots and accents are placed cleanly by every browser, unlike the system fonts |
| Text editing | **CodeMirror 6** (`@codemirror/state`, `@codemirror/view`, MIT), loaded after the start, behind the SDK's `TextField`; a plain textarea as the fallback | Caret, selection, IME, and widgets inside text (live preview); the note keeps the only history |
| Build & test | npm workspaces, Vite, Vitest, happy‑dom, Playwright | Standard, no global installs |
| Math | **Own TeX parser + macro engine → MathML Core** with a source map | Control of macros, fonts, themes, partial selection (§6.5) |
| Chemistry, plot (SVG, WebGL 2 for 3D), TikZ, table, calendar, ink | **Own**, with our own zip and `.xlsx` reader | Consistent styling, per‑part editing, themes; module code loads on first use |
| PDF view · PDF export · slides | **pdf.js** (Mozilla, Apache‑2.0) draws PDF pages, its worker a file of the app; **pdf‑lib** (MIT) writes ink onto a PDF; **own** `.pptx` reader and writer (DrawingML, our zip); all in the Ink module, loaded with the first PDF, export, or deck | The PDF stays the background and the ink is text in the note; a deck's slides go back byte for byte, the ink as shapes |
| Zip · collaboration | Own zip · Yjs, lazy inside their module or plugin | Standard, permissive, replaceable |
| History · crypto | Own git‑like store · Noise (`snow`) natively, `@noble/*` on the web | Works everywhere; E2E transfer |
| HTML sanitizing | **Own whitelist cleaner** in the `HTML` module | Only listed tags and attributes are rebuilt into fresh nodes; the CSP is a second wall |
| Hosting | **Vercel**, static | Free for a static site, previews, HTTPS |

**License: MIT,** the simplest for an open ecosystem and App Store distribution.

**Dependency policy:** the core has **zero runtime dependencies**; the web app's are the text editor (CodeMirror 6), loaded after the start and never in the first download, and the Ink module's PDF engines (pdf.js, pdf‑lib), loaded when a PDF is first shown or exported. Third‑party libraries must be permissive (MIT/BSD/Apache/MPL), lazy‑loaded inside a module, a plugin, or the editor, and behind our own interface (modules type through `TextField`, never CodeMirror). No GPL in shipped packages. No external installs except optional code kernels (§10). Fonts are bundled, and their licenses checked before embedding in exports.

---

## 5. Data layer

**In this section:** [5.1 Vault layout: your notes + one `.oi/` folder](#51-vault-layout-your-notes--one-oi-folder) · [5.2 A note, end to end](#52-a-note-end-to-end) · [5.3 Syntax rules (normative)](#53-syntax-rules-normative) · [5.4 Property syntax (the same everywhere: note top, block `{…}`, meta files)](#54-property-syntax-the-same-everywhere-note-top-block--meta-files) · [5.5 Reserved block properties (the envelope, owned by the host)](#55-reserved-block-properties-the-envelope-owned-by-the-host) · [5.6 Layout: every container is a module, so new layouts plug in](#56-layout-every-container-is-a-module-so-new-layouts-plug-in) · [5.7 Style, preset, per-block theme](#57-style-preset-per-block-theme) · [5.8 Asset & data (large data stays out of the note)](#58-asset--data-large-data-stays-out-of-the-note) · [5.9 Macro](#59-macro) · [5.10 Robustness, versioning, portability](#510-robustness-versioning-portability) · [5.11 Bundle (`.zip`)](#511-bundle-zip) · [5.12 Meta file & setting precedence](#512-meta-file--setting-precedence) · [↑ Contents](#contents)

### 5.1 Vault layout: your notes + one `.oi/` folder

```text
My Vault/
├─ Lecture 05.oi                   notes, in any folders you like
├─ Attachment/SN2.png              pictures and videos added to notes, named after the note   [built]
├─ Paper/smith-2020.pdf            your own files stay where you put them
└─ .oi/                            the ONLY hidden folder the app creates
   ├─ Setting.oi  Hotkey.oi        vault settings, keys and macros                            [built]
   ├─ Trash/                       deleted notes and folders, with their paths                [built]
   ├─ Vault.oi                     vault id, format version, enabled modules/plugins
   ├─ Toolbar.oi  Command.oi  Preset.oi  Layout/<DeviceClass>.oi  Theme/  Macro/  Template/
   ├─ Environment/  Module/  Plugin/  Device/<device-id>.oi
   ├─ Asset/<hash>.<ext>           files the app makes itself (a PDF page background, converted media)
   ├─ Data/<note-id>/<block-id>    large, changing block data (handwriting, big tables, outputs)
   ├─ History/                     version tree (§9.6)
   └─ Cache/                       index, thumbnails, sync state: rebuildable, never synced
```

- **Pictures and videos you add are your files,** in a visible folder under readable names (`File.AttachmentFolder`), as in Obsidian.
- **Data the app makes itself** goes in a content‑addressed store: deduped, unmoved by renames (keyed by note and block ID), skipped by transfers that already have it.
- **Back ends** (one `FileSystem` interface): a real folder (File System Access), the browser's quick notes (IndexedDB), and memory (tests, the guide); native shells add the OS file system. A git vault gets `.oi/.gitignore` with `Cache/`.
- **Trash:** a delete moves a file or folder to `.oi/Trash/` with its path; restoring puts it back (under a free name if needed). A delete for good first copies what goes into memory (up to 200 MB) so **Undo** works right after.

### 5.2 A note, end to end

````text
---
Created: 2026-09-29 10:02 -04:00
Macro: [Chem.tex]
Id: 01j9zq3k7x4m2v8r6t0b5n1c9d
Format: Oi 1
---

Property:
	Tag: [Chem, Lecture 05, Organic Chemistry]
	Exam: 2026-10-12

Plain paragraphs are Text blocks. [Inversion]{Color: Accent} happens at carbon,
and any block works inline: {Math: v = k[\mathrm{OH^-}]} or {Chem: CH_3Br + OH^- -> CH_3OH + Br^-}.

- Each list item is its own block.
	- A deeper line is a child of the block above it,
	Math: v = k\,[\mathrm{CH_3Br}]\,[\mathrm{OH^-}]

Callout {Kind: Tip}: One step, one transition state
	The nucleophile and the substrate both appear in the rate law.

Board:
	Chem {X: 14.7, Y: 37.8}: O@o^-:3
	Chem {X: 76.4, Y: 0}: H >35 C@c (-0@cb Br@br) (-100 H) <:250 H
	Arrow {From: o.lp, To: c}:
	Arrow {From: cb, To: br, Curve: 70}:

Code: Python
	import numpy as np
	print(np.linalg.eigvals([[2, 1], [1, 2]]))

## Worked example ^ex1

Image {Width: 320}: Attachment/TS geometry.png
	The transition state: nucleophile, carbon, and leaving group in a line.
````

- The header between `---` lines is the app's (`Created`, `Id`, `Format`, and `Layout` when the page isn't Flow); the title is the file name. Your own fields go in an optional `Property` block.
- Text is plain Markdown, one block per heading, list item, paragraph, quote, or table. A typed block is `Type {Props}:` with an indented body (or a short body after the colon). Lines one level deeper are children.
- The only ID is `^ex1`, because another note links to it (`[[SN2 mechanisms#^ex1]]`).

### 5.3 Syntax rules (normative)

```text
document := front? body
front    := "---" NL property-line* "---" NL
body     := item*                                      # at level 0
item     := block | alias | text | blank-line
block    := LEVEL(n) Type ["@" version] [" ^" id] [" " props] ":" [" " after] NL
            ( LEVEL(n+1) line NL )*                    # Raw type: verbatim body · Item type: child items
after    := inline-body                                # a one-line body (Math: x^2), or an Item's title
          | argument                                   # a type with a header argument (Code, Image, Video)
argument := text | quoted-string                       # one value, as written: Image: My photo, 2.png
alias    := LEVEL(n) MARKER opening NL ( LEVEL(n) line NL )* LEVEL(n) MARKER' NL      # ```Python … ```
          | LEVEL(n) MARKER tex MARKER NL                                           # $$x^2$$
          | LEVEL(n) MARKER [tex] NL ( LEVEL(n) line NL )* LEVEL(n) [tex] MARKER NL   # $$ … $$
opening  := [argument] [" " props] [" ^" id]           # ```Python {Wrap: True} ^k8f2
props    := "{" flow-map "}"  |  "{" NL property-line* LEVEL(n) "}"
text     := LEVEL(n) markdown ( NL continuation )* [" " props] [" ^" id] NL
            ( LEVEL(n+1) item )*                       # deeper lines are the text block's children
inline   := "{" Type [" " props] ": " content "}"  |  "[" text "]" props
LEVEL(n) := n × TAB                                    # 4 spaces also read as one level
```

- **Header or text?** A line is a block header when it matches `block` **and** its type is known, or it has an `^id` or `{props}`, or it ends in a bare `:` with a deeper next line. So "Summary:" or "Note: bring a calculator" stays text.
- **Text blocks are Markdown.** A heading is one line; each list item is a block; a paragraph, quote, or table runs to a blank line, a heading, a list item, or an alias. Two Text blocks one under the other need a blank line between them, or they are one paragraph.
- **One place for settings:** the braces before the colon, in the property syntax of §5.4, for every type. A long set goes on lines of its own between `{` and `}:`.
- **Header arguments:** a module may name the property the text after the colon sets (`Code` → `Language`, `Image`/`Video` → `Source`), taken as written or quoted. Such a type's body always goes below. Canonical: the argument after the colon, the rest in braces.
- **Aliases** are symbols a module owns that open its Raw blocks (```` ``` ```` and `~~~` for Code, `$$` for Math). An *Argument* alias (a fence) holds the argument, props, and ID on its opening line and closes with an equal or longer run; a *Body* alias (`$$`) holds the body (a blank line inside means it wasn't math). Each can be switched off or given other symbols (no letters, digits, or Markdown starts); a clash goes to the module listed first. A block keeps the form it was written in (unless the alias is off or can't hold its props); new blocks start as `Type:`.
- **Raw vs Item content** is the module's choice: `Math`, `Code`, `Chem`, `TikZ`, `Table`, `Plot`, `Image`, `Video`, `Markdown`, `HTML`, `Property` keep a raw body; `Text`, `Flow`, `Grid`, `Column`, `Callout`, `Board`, `Arrow`, `Calendar`, `Event` hold child blocks. An unknown or disabled module's block keeps its body verbatim (§6.2).
- **Types are PascalCase; IDs are lowercase** `[a-z0-9]+`, unique within the note.
- **Escapes:** a text line that would read as a header or alias starts with `\`; text that really ends in `{Key: v}` or ` ^abc` is written `\{Key: v}` or ` \^abc`.
- **Canonical form:** TAB indentation, a blank line between top‑level blocks, props on one line up to 100 characters, an inline body when short. Untouched blocks keep their original bytes, so diffs stay minimal.
- **Why most blocks have no ID:** while you edit, the app tells blocks apart by runtime keys in memory (undo, dragging, and re‑rendering use them). An ID is written only when something must find the block later (a link, an embed, block data in `.oi/Data/`). Merges align blocks like a line diff (§9.4). So a note without links reads like Markdown, and a diff shows only your words.

### 5.4 Property syntax (the same everywhere: note top, block `{…}`, meta files)

| Value | Syntax |
|---|---|
| Keyword | `True`, `False`, `None` (case‑sensitive; `true` is a string) |
| Number · length | `12`, `-3.5`, `1e-3` (a leading zero such as `05` stays a string) · `12pt`, `55%`, `20mm`, `320px`, `1.2em` |
| Color | `#e6e6e6`, `oklch(0.7 0.14 250)`, or a theme token such as `Accent` or `Color.Text` |
| Date/time | `2026-09-29`, `2026-09-29 10:02 -04:00` |
| String | `Lecture 05`, or `"SN1, SN2"` (quotes only for `,` `{}` `[]` inside a list or map, or edge spaces) |
| List · map | `[Chem, Lecture 05]` or `- item` lines · `{Width: 1px, Color: Border}` or indented `Key: value` lines |
| Multi‑line text | `Key: \|` and indented lines |

- **Comments** are whole lines starting with `#`, so `Color: #e6e6e6` needs no quotes.
- **`Tag`** is an ordered, case‑sensitive list of free text; inline tags are `#Chem` or `#[Lecture 05]`.
- **Where properties live:** your fields in a `Property` block; the app's in the `---` header (new header fields go before `Id` and `Format`). Your own fields found in the header still count for tags and search.

**Inline syntax:** `{Math: x^2}` (`$` is always a dollar sign), `{Chem: 2H_2 + O_2 -> 2H_2O}` or any type with an inline renderer, `{Code {Language: Python}: print(1)}`, a styled span `[words]{Color: #b5452c}`, pictures `![a caption](Cell.png)` · `![[Cell.png|300]]`, and Obsidian callouts `> [!tip]- Title`. **Inline items are blocks too:** rendered by the same module, with the same settings and theme, and clicking one opens the text at that spot.

### 5.5 Reserved block properties (the envelope, owned by the host)

| Group | Property |
|---|---|
| Identity & theme | `^id` (only when linked), `Preset`, `Theme` (for this block and its children) |
| Placement (read by the parent layout, §6.3) | `Position`, `X`, `Y`, `Width`, `Height`, `Layer`, `Rotate`, `Align` (`Start`/`Center`/`End`/`Stretch`), `Margin`, `Break`; on a Board `Near`, `Side`, `Gap`; inside an `Arrow` `Side`, `At` |
| Box & content | `Padding`, `Fit`, `TextAlign`, `VerticalAlign` |
| Text style | `Font`, `Size`, `Weight`, `Italic`, `Underline`, `Color`, `Background`, `LineHeight`, `Opacity` |
| Border · data · state | `Border`, `Radius` · `Source`, `Asset`, `Name`, `File`, `From` · `Locked`, `Hidden`, `Collapsed` |
| Room | `Wide: True`: a block at the top of the note wider than the text around it (built) |

A module may start its blocks with envelope values of its own (`defaultProperty`: `Image` starts `Align: Center`); a block's own property always wins. A type may keep `Height` for itself (`ownHeight`: a Calendar's hours), so its frame isn't sized by it and the blocks it holds still show below it. Every other property belongs to the module and is validated by its schema; a module may not redefine a reserved name.

**Reserved note properties:** `Tag`, `Alias` (other names for the note), `Title` (the name a calendar shows), `Created`, `Macro`, `Default` (per‑type defaults), `Layout` (the root container, written like a block header: `Layout: Board {Arrange: Masonry}`; what you see of it, such as zoom, is kept per device in `.oi/`), `Id`, `Format`, and the event fields `Start`, `Date`, `End`, `Duration`, `AllDay`, `Repeat`, `Skip`, `Place`, `Color` (§6.8).

**A page as wide as the window:** a Masonry page, or a note whose only block (a Property block aside) is of a type that says `fillPage` (Table, Calendar).

### 5.6 Layout: every container is a module, so new layouts plug in

A note's root is a container of the type in `Layout:` (default `Flow`). **Each container declares which placement properties it reads from its children:**

| Container | Places children by | Reads from each child | Use |
|---|---|---|---|
| `Flow` (Layout, default root) | Vertical flow | `Width`, `Align`, `Margin`, `Break` | Typed notes |
| `Grid` → `Column` (Layout) | Columns side by side, stacking below `Layout.StackWidth` (a container query) | `Width`: a share (`60%`) or a size (`240px`) | Side by side |
| `Callout` (Layout) | A titled box (`Kind`: Note, Info, Tip, Success, Question, Warning, Danger, Bug, Example, Quote; Obsidian's names map to these), foldable | as `Flow` | Tips, warnings, examples |
| `Board` (the Board module) | `Arrange: Free` (default): each child at its `X`/`Y`, or next to a named point (`Near: c, Side: Below, Gap: 6`); arrows between named points; as wide as its column, as tall as what is on it or its `Height`. `Arrange: Masonry`: cards in columns about `ColumnWidth` wide (15em), `Gap` apart (12px), each to the shortest column in order; as a page it takes the window's width. Boards hold Boards | `X`, `Y`, `Width`, `Rotate`, `Layer`, `Near`, `Side`, `Gap` | Whiteboards, mechanisms, mood boards |
| `Page` (later) | Fixed coordinates on fixed paper (`Size: A4`, `Paper: Grid5mm`, a PDF `Background`) | `X`, `Y`, `Width`, `Height`, `Layer`, `Rotate` | Notability‑style pages |
| `Deck` → `Slide` (later) | Fixed 16:9 slides, presenter mode, `SpeakerNote` | as `Page` | Decks |

- **Board is a module of its own** (`module/board`, with `Arrow`), so it can be switched off and needs no chemistry. Chemistry relies on it for *Drawing on Boards* (§8.6).
- **Adding a layout** (a Word‑like `Document`, kanban, `Timeline`) is a new container module implementing §6.3; storage keeps unknown child properties, render asks the container to arrange, edit asks it for handles.
- **Units:** `px`, `mm`, `pt`, `%`, `em`. `Page`, free `Board`, and `Slide` keep their own coordinates, so their content never reflows (which is why handwriting lives there, §7.6).

### 5.7 Style, preset, per-block theme

- **Tokens:** `Color.Text`, `Color.TextMuted`, `Color.Background`, `Color.Surface1…3`, `Color.Accent`, `Color.Danger`, `Color.Warning`, `Color.Success`, `Color.Border`, `Color.Ink1…12`, `Font.Body`, `Font.Math`, `Font.Code`. `Color: Accent` is short for the token. Blocks styled with tokens follow every theme with no re‑render (CSS variables).
- **Raw colors** (`#e11d48`) are allowed; with `Theme.AdaptColor` they are remapped in dark themes so black text stays readable.
- **Module tokens** (`Table.HeaderBackground`) have Light and Dark defaults that themes can override. **`Theme: Midnight`** on a block re‑themes just that block and its children (block menu → Theme); in a note's `---` header it re‑themes that note's page (the window keeps the app's).
- **Font files** (`ThemeDefinition.font`, `FontFile:` in a theme file: a PascalCase family → the file in base64, written last) are added to the page with `FontFace` while the theme is yours, so a block's `Font: InterVar` finds them too. `Font:` on a block also takes `Heading` and `UI`.
- **Cascade** (low → high): theme → module default → `Preset` → note `Default` → block properties → inline span.

### 5.8 Asset & data (large data stays out of the note)

- **`Source`** (built) names your own file or a URL, found as Obsidian does: from the vault's top, from the note's folder, then a name alone anywhere (the nearest wins). Pasted and dropped files are written to the attachment folder, named after the note (`SN2.png`, `SN2 1.png`).
- **`Asset`** is a file the app makes or converts (HEIC → JPEG, recordings → M4A/MP4), stored as `.oi/Asset/<first 16 hex of SHA‑256>.<ext>`, deduped; `Name` keeps the original name for export.
- **Data files** (built): a Table may show a file of your own, `Table: Expense.csv` (`File`), a `.csv`, `.tsv`, or `.xlsx` (`Sheet` picks one), and writes edits back into it; in a workbook only the changed cells (value and type; the style kept, new rows take the style above), with `fullCalcOnLoad` set and a stale `calcChain` dropped, every other part copied byte for byte.
- **Block data** is large, changing data owned by one block, in `.oi/Data/<note-id>/<block-id>.<ext>` (OI syntax for our formats, `.csv` for tables). Small data stays inline (ink under 16 KB, tables under 200 rows).
- **A block from another note** (built): `From: "[[Classes]]"` (or `"[[Classes#Spring term]]"`, a block by its `Title`) on a Table or Calendar shows that note's block, edited through the note's live model (its tab's when open, otherwise read from the file and written back at once); the reference's own properties lie on top (a different `Show`, `Wide`).
- **Ink uses the same syntax, one stroke per line,** with raw points (first absolute, then deltas in 0.1 px, pressure 0–255, time in ms; about 8–12 bytes per point), so strokes can be restyled, replayed, or recognized, and merge by stroke ID:

```text
---
Kind: Ink
Unit: px
Quantum: 0.1
Channel: [X, Y, Pressure, Time]
Format: Oi 1
---

Stroke ^a1 {Tool: Pen, Color: Ink1, Width: 1.8}: 1203,455,128,0 3,1,4,8 4,2,2,8 5,1,0,7
```

### 5.9 Macro

- **Scopes** (narrower wins): built‑in → `.oi/Macro/*.tex` → note `Macro:` → inside a block.
- **Math:** `\newcommand`, `\renewcommand`, simple `\def`, `\DeclareMathOperator`; chemistry fragments (`\Ph`) and text snippets (`{{Date}}`) use the same scopes.
- Each block records the macros it used, so editing one re‑renders only those. Expansion depth ≤ 100, output ≤ 1 MB per block; cycles are errors, never hangs. (Command macros, §11.2, are a different thing.)

### 5.10 Robustness, versioning, portability

- **Never lose data:** a broken block shows its source with an outline; unknown types round‑trip verbatim.
- **Versions:** `Format: Oi 1` versions the syntax; `Chem@2:` versions one module's body. Migrations run when a block is next edited, so old files stay byte‑identical until changed.
- **Encoding:** UTF‑8; reads tolerate a BOM, CRLF, and 4‑space indentation; writes use LF and TAB.
- **File names:** NFC, no Windows‑forbidden characters or reserved names, paths under 240 characters, no names differing only by case. A note's `Id` is independent of its name. "Last changed" comes from history, not file times.
- **Earlier versions' settings and files** are read as this one writes them, each step in one place with the version it reads, so it can go once files that old no longer need to carry over (they then fall back to the default):

| Reads what was written before | Carries over | Where |
|---|---|---|
| 1.1.0 | The TikZ module was called Diagram: its on/off switch, and `Diagram:` blocks | `app/web/src/migration.ts` · `module/tikz` |
| 1.2.0 | `Theme.Active: Light`, `Dark`, `System` mean Classic in that mode | `app/web/src/migration.ts` · `core-render` (`ThemeRegistry`) |
| 1.2.0 | Accent and background colors, the hover highlight, and the text size set over every theme go into the theme in use, once (Theme plugin on) | `app/web/src/fold-look.ts` |
| 1.2.0 | The AI's keys, kept in its connection list, move to the secrets (`Storage.writeSecret`) | `plugin/ai/src/connection.ts` |
| 1.2.0 | Theme files: one `Font.Chinese`, `Board.Card`, liquid glass's single blur, a sidebar's glass from the frame's | `plugin/theme/src/migration.ts` |
| 1.2.0 | The open tabs saved as one pane's list (`pathList`, `active`) are still written beside the panes | `app/web/src/workspace.ts` |

### 5.11 Bundle (`.zip`)

A bundle is **a small vault in a standard zip**: notes at their paths with the assets and data they use, settings and themes only if you opt in, and a `Manifest.oi` (versions, entry notes, SHA‑256 of each file, required modules). DEFLATE is enough (notes are small, media is already compressed, ink is delta‑encoded). Import rejects `..`, absolute paths, symlinks, and zip bombs, checks hashes, renames on collisions, and rewrites links.

### 5.12 Meta file & setting precedence

A meta file is a **property document**: an `.oi` file starting `Kind: …`, with no `---` and no blocks, nested or flat keys alike (`Editor:` / `ClickToEdit:` = `Editor.ClickToEdit:`).

| File | Scope | Synced |
|---|---|---|
| App profile (browser storage; `Profile.oi` natively) | All vaults on this device | No |
| `.oi/Setting.oi`, `Hotkey.oi` (built), `Toolbar.oi`, `Command.oi`, `Preset.oi`, `Theme/*` | Vault | When you choose |
| `.oi/Layout/<DeviceClass>.oi` | Desktop / Tablet / Phone | Yes |
| `.oi/Device/<device-id>.oi` | One device | Never applied elsewhere |

**Precedence** (low → high): schema default → profile → vault → device → note → block. Only changed values are written, in place, keeping comments and order.

---

## 6. Rendering layer

**In this section:** [6.1 Pipeline](#61-pipeline) · [6.2 Incremental rendering: re-render only what changed](#62-incremental-rendering-re-render-only-what-changed) · [6.3 Layout protocol (container modules)](#63-layout-protocol-container-modules) · [6.4 Theme protocol (mandatory for every module)](#64-theme-protocol-mandatory-for-every-module) · [6.5 Math: own parser → MathML with a source map](#65-math-own-parser--mathml-with-a-source-map) · [6.6 Chemistry: own structure syntax, and chemfig, parsed and drawn from zero](#66-chemistry-own-structure-syntax-and-chemfig-parsed-and-drawn-from-zero) · [6.7 Plot & TikZ](#67-plot--tikz) · [6.8 Table, Calendar & Event](#68-table-calendar--event) · [6.9 Built-in render engine](#69-built-in-render-engine) · [6.10 Export](#610-export) · [↑ Contents](#contents)

### 6.1 Pipeline

```text
parse (worker) → resolve → render → arrange → paint
  resolve: preset/style cascade → theme tokens → macro scope → asset URL → dependency edges
  render:  one frame <div data-oi-key data-oi-type> per block, the envelope as CSS variables,
           then the module renderer inside it; a block with children gets a child area
  arrange: each container module places its child frames (§6.3)
```

### 6.2 Incremental rendering: re-render only what changed

- **Render key** = hash(type, version, body, props, style, theme, macro revision, asset hashes); a frame re‑renders only when it changes. Frames are keyed by runtime key, so moving a block moves its frame, and a parent's key leaves out its children.
- **Settings:** a changed module setting re‑renders every block of that type, inline items too.
- **Arranging:** after a change, every container around the block arranges again, innermost first; a `ResizeObserver` re‑arranges when a size really changed (a picture loads). A change of the note's `Layout` starts the root clean.
- **Dependency graph:** macros, embeds, and data bindings invalidate exactly their dependents.
- **Virtualization** (later): only frames near the viewport mount; our own find (built, through the source map and the CSS Highlight API) sees unmounted blocks. **Workers** run parsing and heavy compute.
- **Error boundary per block** (built): a block keeps its text and gets a dashed outline with `data-oi-broken` = `Off`, `Missing`, or `Error`; content mistakes (`data-oi-problem`) get a red one. **Read‑only mode** marks the note `oi-read-only`. Rendering is deterministic.

### 6.3 Layout protocol (container modules)

```ts
interface LayoutProtocol {
  coordinate: 'Flow' | 'Fixed';                      // does content reflow, or keep coordinates
  childPropertyList: readonly string[];              // placement properties it reads from children
  arrange(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], context: LayoutContext): void;
  paginate?(childList: readonly ChildFrame[], page: PageSize): PageBreak[];   // PDF export hints (later)
}
```

- The host knows no concrete layout; `Flow`, `Grid`, `Callout`, `Board`, and later `Page` and `Deck` are modules. `LayoutContext` gives settings (`Layout.StackWidth`), `resolveColor`, and the theme.
- **ChildFrame:** each child's key, element, properties, type, `id`, and `anchor(name, toward?)`, a named point inside it on screen (`RenderHandle.anchor`): how a Board's arrows reach atoms inside Chem blocks.
- **The root:** `Layout:` is written like a block header (`Board {Arrange: Masonry}`), and its properties reach the root container.
- **Editing a Board (built):** one bar (`module/board/src/tool.ts`, loaded with the first Board note, the pen, or *Edit board*) for a Board block, a canvas (`canvas.ts`: the page is a window, the note's area one CSS transform), and pages (`page.ts`). It hears the page's presses first (window capture), so blocks need nothing for it; a second click edits a block in place (`PageView.edit`) or enters it. Modules add tools with `registerBoardKit({name, order, toolList, load})`: a kit's code gets presses with its tools, gives the second row (HTML or an element of its own), picks parts of its blocks (`part`: Ink's strokes), takes over editing, and turns and scales its blocks (`editList`, `edit`, `transform`: Chem). Every change is a transaction of the note (`change.ts`), so undo is the note's. A Masonry Board has no tools: its cards are edited in the note.

### 6.4 Theme protocol (mandatory for every module)

```ts
interface ThemeContext { name: string; mode: 'Light' | 'Dark'; token: Record<string, string> }
```

Every renderer must look right in at least `Light` and `Dark` (the conformance kit checks contrast). Either use CSS variables (`var(--oi-color-text)`, no re‑render) or implement `theme(context)` to repaint. Modules declare their own tokens; the host scopes a per‑block `Theme`; plugins can add theme variants to any module (§8.5).

### 6.5 Math: own parser → MathML with a source map

1. An own TeX tokenizer and parser keep **every node's source span**; 2. the macro engine applies §5.9; 3. the output is **MathML Core** (laid out natively by Chromium, WebKit, and Gecko) with source offsets on each element.

- **Color and themes:** `\color{Accent}` resolves tokens; everything else is `currentColor`. **Fonts:** an OpenType MATH font chosen by `Math.Font` (per block or theme too).
- **Edit part of an equation:** a click selects that piece's source; styling rewrites only that range.
- **Written as** `Math:`, the `$$` alias, or `{Math: …}`. **Settings:** `Math.Font`, `Math.Numbering`, `Math.ShowError`. **Next:** `\eqref` across blocks, `\ce{…}` from Chem.
- **Risk:** engines differ slightly; an own box‑layout backend can replace MathML behind the same tree (§15).

### 6.6 Chemistry: own structure syntax, and chemfig, parsed and drawn from zero

A `Chem` block is **a structure in our own syntax** (`path.ts`, what the drawing tool writes), **formula text** (`2H_2 + O_2 -> 2H_2O`, no `\command`), or **chemfig** (a body with `\commands`, for pasted LaTeX).

**Structure syntax:** one dense line from atom to atom. The drawing tool is the editor; the text is for storage and repair.

```text
Chem: O@o^-:3                                    hydroxide: named o, charge −1, three lone pairs
Chem: C@c (-100 H) (<215 H) (<:250 H) -0@cb Br@br
Chem: &1 =30 -330 =270 -210 =150 -&1             benzene: bare vertices, a ring closed with &1
```

| Part | Syntax |
|---|---|
| Atom | `label [@name] [^charge] [:lonePair] [.…] [[color]] [&ring]`: `C`, `NH_2`, `{t-Bu}`, `C@c`, `O^-`, `N^{2+}`, `O:3`, `C.` (a radical), `O[Danger]`, `O[#c0392b]` (a color for its label and electrons), `C&1`. Hydrogens, their side, and where lone pairs sit are worked out (`O` with a bond to its right shows `HO`; alone, `Br` is `HBr`, `O^-` is `OH⁻`). Lone pairs and single electrons have no cap but the 8 places around an atom |
| Bare vertex | A bond after a bond (or before a branch) is joined by a skeleton vertex; `*` writes one where needed |
| Bond | `kind angle [*length] [@name] [[style]] [&ring]`: `-30`, `=0*1.5`, `<215`, `-0@cb`, `-0[Dashed, Accent]`, `-&1` |
| Bond kind | `-` single, `=` double, `#` triple, `<` wedge and `<:` hash (`>` `>:` the other way), `.` invisible |
| Angle, length | Absolute degrees, 0 = right, counter‑clockwise; length in bond lengths (1 by default) |
| Branch, ring | `( … )` branches from the atom before; `&n` marks an atom and `-&n` closes the ring to it |

- **Exact and canonical:** the writer walks from the leftmost atom, the biggest side as the chain, neighbours by direction, so the text depends only on the drawing and reads back to itself. **Mistakes** are explained with their place; a body that isn't a structure is drawn as formula text. The graph goes to the same painter as chemfig (`svg.ts`).
- **chemfig** (a row per line, rows stacking down): `\chemfig{…}` (bonds, wedges, angles `[2]`/`[:30]`/`[::30]`, branches, rings `*6(…)`, charges, names `@{c}`), `\lewis{0:2|,O}`, `\schemestart … \arrow{->[above][below]} … \+ … \schemestop`, electron‑pushing `Arrow from -> to {Curve, Kind, Color}` lines and `\chemmove`, and `Label target {Side}: text` (a Text block placed in the drawing, kept clear of atoms and arrows by `Chem.LabelAvoid`). Every piece keeps its source span for click‑to‑edit.
- **Mechanisms are Boards** (§5.6): structures are Chem blocks, arrows `Arrow` blocks (`Kind`: Single, Fishhook, Equilibrium, Retro, NoReaction, Line; `Head`: End, Start, Both; `Curve` in degrees, bowing away from what's around when not given; a hop shorter than a bond keeps an arc of some size, and one onto a labelled atom, like a bond to its own atom, is a hook up from the bond and down onto the label, taller as `Curve` grows to 170; an arrow from a lone pair leaves its dots outward), text any block. A Chem block names its atoms, lone pairs (`o.lp` faces the arrow's way, `o.lp2` is the pair at 2 × 45°), bonds, edge points (`c.north`), and points between names (`a!0.5!b`) through `RenderHandle.anchor`; `^id.east` is a point on any block's box. Text inside an arrow sits on a `Side` at `At` along it, stacking outward when several share a spot.
- **Converting chemfig** (`convert.ts`): *Convert to Board* on a chemfig block that is more than one structure makes it a Board with every item pinned where it was drawn (within a fraction of a pixel); Done replaces the block in one undo step.
- **Drawing tool** (`editor.ts`), on one structure (`loadStructure`) or a whole Board (`loadBoard`: every Chem block's atoms in one graph, each atom knowing its block; after an edit each changed structure is written again and its `X`/`Y` follows its atoms, a bond between structures joins them, a fragment drawn apart becomes a new Chem block):
  - **Tools** in groups that open beside the bar (above it on a phone): Select, Erase, Arrows (curved, fishhook, reaction, equilibrium, retrosynthesis), Text, Bonds, Rings, Electrons and charges, Elements, Color. A Board without Chem blocks gets Select, Erase, curved and straight arrows, Text, and Color only. Color (only with the Palette plugin) opens the Palette's menu on each click, then paints with the choice.
  - **Select:** an atom reshapes, a bond picks up its structure, an arrow or block moves, a box picks a chunk; a picked arrow's ends drop onto names (giving `a1`, `b1` to unnamed atoms and bonds) and its middle sets `Curve` (on a short arrow that handle sits clear of the ends, and the nearest handle wins). The tool draws atoms, bonds, and electrons with the note's own code (`paint.ts`) and finds named points with the note's `sceneAnchor`, so the two always look the same. An arrow's text dragged alone lands on the nearest arrow within 2.5em (`At` in steps of 0.05, `Side`) or becomes free text; free text dropped within 1em of an arrow joins it.
  - **Arrows and atoms:** while a curved arrow is drawn (or a picked arrow's end dragged), what each end will land on lights up: a lone pair when the pointer is nearer its dots than its atom's centre, else the atom, or a bond. *Other* on the top bar opens the tool's own popover (never the browser's prompt): more elements, groups drawn as written (Ph, CO₂H), or any text; *Change the label* uses it too. Lone pairs sit right at the atom; a formal charge is raised above them beside it (Ö:⁻), moving past only dots as high as itself, in the note and the tool alike. Arrowheads line up with the line as drawn, and a curved arrow onto an atom aims at its centre. The canvas's cursor is the tool: a crosshair with the tool's icon (an element's or label's text) beside it, an arrow for Select, a text bar for Text.
  - **Right click** (a held finger on touch): the tool undone where it touches, or a menu (an arrow's shape, kind, head, color, text; an atom's or bond's). A right or middle drag pans. Touch targets are 1.7× bigger.
  - Bonds snap to 30°; keys act on the atom or bond under the pointer, and otherwise pick a tool (the `Drawing.<tool>` commands, in the `Drawing` context: listed and changed in Setting → Hotkey, asked for through `HotkeyLookup`, never run in the note); one undo step per gesture; the note's text sits under the canvas, editable. The panel always fits the window.
- **Settings:** `Chem.BondLength`, `Chem.Charge` (Plain + and −, as IUPAC recommends, or Circled ⊕ and ⊖; the tool's charge buttons follow), `Chem.LabelAvoid`, `Chem.ShowProblem`; feature `Chem.Board` (*Drawing on Boards*, needs Board). Strokes use `currentColor`, so themes just work. **Later:** brackets with `‡`, SMILES, `\ce{}`.

### 6.7 Plot & TikZ

- **Plot (built), one line per thing, as in Desmos** (`module/plot`, its drawing code loaded on first use): `y = …` and `x = …` sampled adaptively (more points where the curve bends, a break where it jumps across the view); implicit curves `F(x, y) = G` by marching squares (a jump isn't a crossing; the pieces joined into lines, so dashes run along them) and regions `<`, `<=`, `>`, `>=` (exact for `y < f(x)`, by cells otherwise, the edge dashed when strict); polar `r = f(θ)` (`Theta`) and parametric `(x(t), y(t))` (`T`, default 0…2π); points and lists of points, named by `P = (2, f(2))` (the name is the label; parts are any expression); your functions `f(x) = …`; numbers with sliders (`a = 1 {Slider: [min, max, step]}`, a plain number gets one; ▶ plays it; letting go writes the number, one undo step); lines without a variable show their value.
- **Data:** `Data: Gym log` (or a list) names tables by their titles (`Gym#Gym log` in another note), a table that shows a file giving the file's rows with its own settings on top, or a data file by its name (`Data: Expense.csv`, as it is); their columns become names the lines use, a name with a capital first never being split into letters (`(Date, Weight)`; `Body fat` is `Body_fat`). They are read through `TableData` (redrawn when the table changes); the axes take the column's name, unit, and how it is combined; `Kind` is Scatter, Line, Bar, or Area; `Group: Month, Combine: Sum` for totals by period; text on x gives categories; `Trend: Linear | Quadratic | Exponential` draws a least‑squares line with its equation (or change per day on dates) and R² in the list.
- **Look:** SVG, theme colors, "nice number" ticks or date ticks, `X`, `Y`, `Aspect: Equal | Free` (equal for functions, free for data), `Grid`, `Axis`, `Height`, `Legend: False`. The axes are named after the table columns drawn, with how they are combined (`Amount (sum by month)`), unless `XLabel` and `YLabel` say. Style per line `{Color, Width, Style: Dashed | Dotted, Opacity, Label, Domain, Hidden}`. The list of lines under the plot shows each as typeset math (from the expression tree) or, for data, by its columns ("Weight by Date, line"), with a value, trend, or mistake; a click on a line edits it, a click on its color dot opens the Palette and writes `Color`. The hover shows the point under the pointer; over a bar, that bar is lit (the others dimmed) with its value and unit (`Food · $17.50`).
- **Pie:** `Kind: Pie` (or `Donut`, `Hole: 0.5`) draws one data line's categories or periods (combined, Sum by default) as slices with their shares on the big ones, a legend of every slice with its value (and unit) and share (beside the pie, under it when narrow), and the total in a donut; hovering a slice or its legend row lights it and names it (`Bus · $5 · 23%`), a click keeps it lit (a tap on a phone). There are no axes, no zoom buttons, and no panning.
- **3D:** a line with `z` or a point with three parts (or `Dimension: 3`): surfaces `z = f(x, y)` (a 72² mesh colored by height), implicit surfaces `F(x, y, z) = 0` (marching tetrahedra on 36³), curves in space (ribbons), and points from three columns, in WebGL 2 with a depth buffer, our own shaders; the box with ticks on the edges nearest you; `Camera: {Yaw, Pitch}`, `Z`. A plot off screen gives its WebGL context back and shows its last picture, so a note can hold many.
- **Sliders play** from a position kept unrounded, so each frame moves it however small the step.
- **Three layers.** *Data*: the block's text, changed only through pure edits (`source.ts`: set, insert, or remove a line; set a line's style; replace numbers at their places; set a slider's range). *Render*: the 2D or 3D stage draws what the text says. *Editing*: the panel under the plot, as in Desmos: a click edits a line in place (drawn as you type, written on `Enter`, `↑`/`↓`, or leaving; `Enter` starts a new line, an emptied line goes); *Add* (or `/` alone in a line) lists what can be added (function, number with a slider, point with a free name, curve, region, polar, parametric, surface, note, and charts of the `Data` tables by their columns, or *Chart a table*, which asks for a title); each line's ⋯ menu sets Color, Line (Solid, Dashed, Dotted), Thickness, Label, Hide/Show, and for data Kind, Group by, Combine, Trend line, or opens *Range and step*, *Edit*, *Delete*, all written as the line's `{…}`; a number with a slider is one row, `a = [2.5]  0 ━●━ 5  ▶` (the slider about 220 px; `Legend: False` keeps these rows), its number typed (the range grows to hold it), its ends opening `min ≤ a ≤ max` and a step (empty: any value); a point whose parts are written numbers or sliders has a ring and is dragged (snapped to what the zoom shows; written when let go). Each edit is one undo step. A line's mistake marks the block (`data-oi-problem`) only when there is one, never while a line is merely being typed.
- **Interactive** (`Interactive`, default `Plot.Interactive`): drag moves (in 3D turns; `Shift` or a right drag moves), the wheel zooms only after a click on the plot (a focus ring shows it; pinch and `Ctrl` + wheel always), +/− buttons, double‑click goes back; *Keep this view* writes `X`, `Y` (`Z`, `Camera`). Each move of the view is a step of the note's history (`NoteModel.record`): a drag when let go, the wheel after a pause, a button, a reset; Undo puts the view back. A plot draws again when the theme changes (its bars' corners and its 3D colors are read from it). Fixed (`Interactive: False`): exactly the block's view, the pointer does nothing. A Plot on a Board gives anchors at plot coordinates (`^p.(1, 2)`).
- **Expressions** (`core/expression`, shared with Table): parsed to a tree and compiled to functions, no `eval`; implicit multiplication (`2x`, `a x`, `sin 2x`), names split as Desmos does (`ax`), Greek names, subscripts, piecewise `{x < 0: -x, x}`, lists and statistics, dates as days.
- **TikZ (built): a TikZ subset from zero**, to SVG, with HTML labels (math and Markdown); TikZJax snippets paste as they are. The module was called *Diagram*; `Diagram:` blocks still draw.

```text
TikZ:
	\draw[->] (-3.2,0) -- (3.4,0) node[right] {$x$};
	\draw[thick, Accent, domain=-3:3, samples=80] plot (\x, {sin(\x r)});
	\node[draw, circle] (a) at (0,1) {A};  \node[draw] (b) at (2,1) {B};  \draw[->] (a) -- (b);
```

| Part | Supported |
|---|---|
| Command | `\draw`, `\fill`, `\filldraw`, `\path`, `\node`, `\coordinate`, `\foreach`, `\begin{tikzpicture}[scale=2]` |
| Path | `--`, `-\|`, `\|-`, `.. controls ..`, `rectangle`, `circle`, `ellipse`, `arc`, `grid`, `to[out,in]`, `cycle`, `plot[domain]`, `node`, `coordinate` |
| Coordinate | `(x,y)`, `(angle:radius)`, named nodes and anchors, `+(…)`, `++(…)`, maths anywhere |
| Style | Arrow tips, line widths, `dashed`, `dotted`, `opacity`, colors (`red!40!blue`, tokens like `Accent`), `fill`, node shapes and placement |

Lines between named nodes stop at node edges; unknown commands are reported with their position (`TikZ.ShowProblem`). **Next:** presets for geometry, graphs, commutative diagrams, flowcharts, circuits.

### 6.8 Table, Calendar & Event

- **Table (built):** a Raw block, with a `Title` its bar shows and edits (what `Data` and `TableData` find it by, any case), whose body is CSV (header first; quotes as spreadsheets write them; spaces around a cell ignored; rows nobody changed written back byte for byte), or a data file (`File`, §5.8), or notes as rows (`Source`: a folder, `tag:X`). `Column: {Name: {Type, Unit, Decimal, Summary, Formula, Tag, TagColor, Width}}` (Tag: the tags in order; `Choice`, `ChoiceColor`, and the types Choice and List still read) (types guessed from the values otherwise), `Sort: {Date: Down}`, `Filter: "…"` (an expression; a name with a space is written with `_`), `Group: Name` or `{Date: Month}`, `Hidden`, `Show: Table | Board | Gallery | List`. Summaries: Count, Filled, Empty, Unique, Sum, Average, Median, Min, Max, Range, Deviation, Checked. A `Structured` editor: the grid in place, keyboard like a spreadsheet, paste of tab‑separated rows, selection stats, a row form, the CSV a click away. Plot and Calendar read tables through `TableData` by title (`Gym log`, `Gym#Gym log`), after Filter and Sort.
- **Calendar (built):** an Item block holding `Event` blocks (drawn by the calendar, hidden as frames; an Event elsewhere shows as a card). Views Month, Week (three days on a phone), Day, Agenda; `Show` is the view it opens with, `Date` the day, `Hour` where the day starts; switching views and moving through dates change nothing in the note. `Source` adds notes (folder, `tag:X`, `/` for all) by `Start` or `Date` (`DateProperty`), with `Title` as their name; `Data` adds tables by their titles (one or a list), each row on its first date column (read‑only); `Folder` is where linked notes go (named after the calendar's note when first needed).
- **An event:** `Start` (a date alone: all day), `End` (a time: the same day; a date: the last day) or `Duration` (`1h30m`), `Repeat` (`Week`, or `{Every: Day | Week | Month | Year, Interval, On: [Mon, Wed], Until, Count}`; a month without the date is passed), `Skip` (dates and `a..b` ranges), `Color`, `Place`, `Tag`; times are wall‑clock, an offset in the text is read and not written. The event's children are what it holds: its notes, shown under the calendar when the event is picked (the calendar's `arrange` shows that one Event's frame and hands the calendar view its blocks as they are, `calendarViewMap`, so a note read anew after another app wrote it never leaves the view on old blocks; the view draws the frame's head over its card: the name typed over, when, repeat, and place opening the event's form with that part alone (`data-only`), the color dot, ⋯, ⌃; *Write notes* sends `insertTextEvent` for an empty paragraph inside it; which one is open is view state; the page isn't scrolled, an IntersectionObserver shows a tag at the scroll box's bottom while the head is below it). `NoteWidth` (`Wide`): a wide calendar's open event as wide as it (else the column's width). They are edited by the page's editor, so they hold any block but a Calendar (a Calendar inside an Event shows its text and why, and `/` there leaves Calendar out). `Height` (`700px`, or `Full` for the whole day) is how tall the Week and Day views' hours are, dragged by their bottom edge.
- **Making and changing:** a click or a drag on empty time opens a card by the pointer (Name, date, times, *End* or *Duration* with 30m/1h/1h30m/2h, All day, repeat, until, skips, place, color, *Save as its own note*); `Enter` saves, and the new event opens under the calendar. An event of the calendar's own opens in its panel (a click on it, or *Edit* in its menu), whose parts open the same form with that part alone; one from a note or a table opens the card. Drag moves (snapped to `Calendar.Snap`), the bottom edge resizes, `Alt` + drag copies (the calendar's grid keeps `Alt` + drag from the block mover with `data-oi-own-alt`). One day of a repeat: *this event* (the series skips it, a copy gets the change), *this and following* (`Until` the day before, a new series from it), *all events*. Copies keep the exact name. *Save as its own note* / *Keep in the calendar instead* convert an event and a note both ways (the note to the trash, with Undo). Keys are the `Calendar.*` commands in the `Calendar` context.
- **Time zones (built):** a calendar is in its `TimeZone` (a place such as `America/New_York`, whose daylight saving is followed through `Intl`; or a fixed offset typed as `UTC+9`), else this device's; an event may say its own `TimeZone`. The zone button (labelled with the offset now, `UTC−5`) lists places by their offset now, with their cities, found by them; choosing one shows the calendar in its time: timed occurrences are converted (with daylight saving, through `Intl`), all‑day ones stay on their day, and nothing is written. An event made, pasted, or moved while another zone is shown keeps its own zone, its times written in it.
- **Later:** a Timeline view, `Remind` (the `Reminder` plugin), `.ics` import and export, cloud calendar sync.

### 6.9 Built-in render engine

| Block type | Body | Engine | Screen | Export |
|---|---|---|---|---|
| `Text` | Markdown + spans, links, inline blocks, tags, pictures, callouts | Own | HTML | HTML/PDF |
| `Property` | `Key: value` lines | Own (rows, pills, pickers) | HTML | Text |
| `Callout`, `Grid`, `Column` | Child blocks | Own (Layout) | HTML | HTML/PDF |
| `Board`, `Arrow` | Child blocks at `X`/`Y`, or cards | Own (Board) | HTML + SVG arrows | SVG |
| `Math` | TeX + macros | Own → MathML | MathML | PDF, TeX |
| `Chem` | Structure, formula, or chemfig (§6.6) | Own | SVG + HTML labels | SVG, chemfig |
| `TikZ` (`Diagram`) | TikZ subset | Own | SVG + HTML labels | SVG |
| `Table` | CSV, or a `.csv`/`.tsv`/`.xlsx` file, or notes | Own (grid, cards, own zip and `.xlsx`) | HTML | CSV |
| `Plot` | One item per line | Own sampler, SVG; WebGL 2 for 3D | SVG / Canvas | SVG / PNG |
| `Calendar`, `Event` | Event blocks, notes, tables | Own | HTML | — |
| `Code` | Code + stored output | Own highlighter (11 languages) | HTML | HTML/PDF |
| `Image`, `Video` | `Source` + caption | Native; YouTube and Vimeo players | HTML | Image / poster + link |
| `Markdown`, `HTML` | A document · cleaned HTML | Own | HTML | HTML/PDF · snapshot |
| `Ink`, `PDF`, `Audio` (later) | Their own syntax | Own (pdf.js for PDF) | SVG/Canvas/HTML | Per type |
| Link/embed | `[[Note#^id]]` / `![[Note#^id]]` | Host (cycle‑safe) | Frame | Inlined |

### 6.10 Export

**PDF** is primary: print mode (every block mounted, `Break` hints) through each platform's print‑to‑PDF; on the web, *Print or save as PDF* in the note menu (built). **`.oi` download**, **Markdown** (a `.zip` with pictures of the blocks Markdown can't hold), **PNG** of a note or a block (the drawn page copied into an SVG `foreignObject`, painted on a canvas), and a **vault `.zip`** out and in are built (*Export and import* in the user guide); the full **`.zip` bundle** with `Manifest.oi` is §5.11. A Board in pages exports with its ink (built, the Ink module): **PDF** through pdf‑lib (the original pages kept, each stroke a vector path, or blank pages at their size) and **`.pptx`** (the deck's parts as they were, each stroke a freeform shape on its slide). HTML, LaTeX, `.ics`, `.csv`, and PNG/SVG are optional export plugins.

---

## 7. Editing layer

**In this section:** [7.1 Interaction model](#71-interaction-model) · [7.2 Editor kind (a module picks one or more)](#72-editor-kind-a-module-picks-one-or-more) · [7.3 Styling: four entry points, one command system](#73-styling-four-entry-points-one-command-system) · [7.4 Resize, move, align](#74-resize-move-align) · [7.5 Operation, undo, save (collaboration‑ready from day one)](#75-operation-undo-save-collaborationready-from-day-one) · [7.6 Handwriting (the Notability replacement)](#76-handwriting-the-notability-replacement) · [7.7 Mobile](#77-mobile) · [7.8 Editing part of a rendered block (source map)](#78-editing-part-of-a-rendered-block-source-map) · [↑ Contents](#contents)

### 7.1 Interaction model

- **Three views** (built): **Source** is the whole note in the live editor (colored by the same tokenizer as before, folding, Find, typing help; only the lines in view drawn), sending `Note.Text.Set` operations a moment after typing stops, with `Ctrl+Z` stepping the note's history (the textarea version is the fallback); **Edit** opens the clicked block at the clicked character (§7.8); **Read** edits nothing.
- **A block's own source** (built): a paragraph turns into its Markdown in place in the live editor, drawn as it looks (§7.2), nothing jumps; `Ctrl+/` (*Edit as text*) opens any block's text, a container's with its blocks (written when it closes); any other block opens as its source, header included, on a soft panel in the code font, so typing `Chem:` over `Math:` changes its type at once (`Block.Source.Set`, one undo step, same key). Math, Chem, TikZ, and Plot keep a live preview. Text that no longer reads as one block becomes what it reads as when the editor closes.
- **Outlines** (`Editor.BlockOutline`): the block being edited gets an accent outline 5px out, with its type as a badge; the block around it a dashed one (skipping a parent just as big, such as a column holding only it, for the next one out). The hovered block gets a box in the same place and shape, softer (`.hover-box`), never on the block being edited, kept within the block around it.
- **Entering and leaving:** `Editor.ClickToEdit` is `SingleClick`, `DoubleClick`, or `HotkeyOnly`. `Esc` leaves the block and selects it, `Esc` again selects the block around it (at the top, nothing), and `Enter` re‑enters. Containers are selected rather than edited; a `Callout` edits its title.
- **Creating blocks:** `Enter` at a line's end, `/` on an empty line, a header or alias typed alone then `Enter` (`Math: ` with its space at once), a block's text pasted on an empty line, a table's cells dragged out with `Alt`, a click below the last block, or *Add block below*. With `Editor.BlockHandle` on, `+` and `⋮⋮` show in the left gutter.
- **Picking a block up** (built, `gutter.ts`): `Alt` + drag (`Option`) from anywhere on a block with a mouse or pen; while `Alt` is held the box is strong and names the type, `Alt` + the wheel goes out a level (up) or in (down), and letting go of `Alt` starts again at the innermost block; `Alt` + click selects. A selected block drags from anywhere (a click that doesn't move still edits). On touch, a finger held still 0.45 s lifts the block (a short buzz where the device has one): moving drags, letting go opens the menu, moving first scrolls. `⋮⋮` drags too.
- **Dropping:** the place is found from the pointer's height alone; moving right over a block drops inside it. The outer 18% of a block's width (at most 48px, 20px on touch) puts the two side by side (a new `Grid`, or a new column beside a column) where blocks flow, never on a Board or in an arrow. An emptied column goes, a grid of one column becomes its blocks, and a column dropped outside a grid gives up its blocks, all one undo step. On a free Board (or a page that is one) a block moves by the distance dragged, following the pointer; text dragged off an arrow onto its Board becomes free text at the spot. On a Masonry wall a card goes before or after the nearest card. A block moved where blocks flow loses its placement properties (`X`, `Y`, `Near`, `Side`, `Gap`, `At`, `Rotate`, `Layer`). The page scrolls near its edges.
- **Keyboard:** `↑`/`↓` at a block edge moves to the neighbour, `Alt+↑`/`↓` moves the block, `Mod+D` duplicates, `Tab`/`Shift+Tab` nest; Markdown shortcuts work. Inside a block editor `Mod+Z` steps through the whole note's history. **Next:** cross‑block text selection.

### 7.2 Editor kind (a module picks one or more)

| Kind | Used by | Behaviour |
|---|---|---|
| `InlineText` | Text, Callout title | Live preview (built): Markdown marks shown only while the caret is in them, inline blocks drawn and opened in the line, a preview box above the line for `{Math: …}` and `{Chem: …}` |
| `SourcePreview` | Math, Chem, Plot, TikZ, Code, Image, Video, Markdown, HTML | The block's own source with a live preview |
| `Structured` | Property, Table, Calendar (built), the drawing tool | A GUI editor, always with the source a view away |
| `Surface` | Ink, Page, Board, Slide | Tools, lasso, handles, snapping |

The host edits a block's own source the same way for every kind; only the edited block mounts an editor, so 1,000‑block notes stay light.

### 7.3 Styling: four entry points, one command system

1. **Format bar** (built): over selected text, with bold, italic, strikethrough, highlight, code, math, link, and color (the Palette's menu; no color button without the plugin).
2. **Right‑click or long‑press menu** (built): Format and Color for selected text, then Turn into, Add block below, Add column, Duplicate, Move, Nest, Copy as OI text, Delete.
3. **Hotkeys** (built): `Mod+B`, `Mod+I`, `Mod+Shift+X`, `Mod+Shift+H`, `Mod+Shift+C`, `Mod+Shift+M`, `Mod+K`; every action is a rebindable command.
4. **Inspector** (next): every property, with its explanation.

### 7.4 Resize, move, align

Flow blocks get width handles and alignment; fixed blocks get 8 handles and rotate, with snapping, smart guides, `Shift` for aspect ratio, arrow‑key nudges, and exact numbers in the inspector. Content follows `Fit`, `TextAlign`, `VerticalAlign`, and `Padding`.

### 7.5 Operation, undo, save (collaboration‑ready from day one)

- **Operations** on block keys: `Block.Insert` (after a sibling, not at an index), `Block.Delete`, `Block.Move`, `Block.Body.Set`/`Splice`, `Block.Gap.Set` (the blank lines above it), `Block.Property.Set`, `Block.Source.Set`, `Note.Property.Set`, `Note.Text.Set` (from the Source view; unchanged blocks keep their keys). They drive undo, autosave, sync, and collaboration, and become a **minimal text patch** of the file.
- **Undo** per note: inverted operations, typing coalesced, and steps outside the text (a rename) in the same history.
- **Autosave** (built) 0.6 s after the last edit, on switching notes, and when the page hides; writes are atomic. **New notes** are not written until they have content, and a blank Untitled note is removed for good when you leave it; a new folder left unnamed goes the same way. Making either is a step of the app's history (`Workspace` `record`), so `Ctrl+Z` takes it back while the note is blank or the folder empty. **Single files** without write access download on `Mod+S` and keep a draft.
- **Delete** (built) saves first, then moves to the trash (or deletes for good), with Undo while that vault is open. **Switching vaults** (built) reads the next vault first, then in one step saves and closes the open notes, applies its settings, and brings back its tabs.
- **Notes changed on disk** (built, 1.5.4): a note without unsaved edits shows the file (one step of `Ctrl+Z`); one with edits is merged three ways (§9.4), the base being what was last saved; what the app itself wrote in the last seconds (the write under way too) is never taken for another app's change (`Vault.isOwnWrite`), and every save reads the file first and merges a change not yet told. `Note.Text.Set` keeps the keys of blocks that read the same, edited ones and those inside a changed block included, so their frames, the open editor, and the view stay.
- **Next:** pasted blocks keep their IDs unless taken; moving a linked block rewrites links to it. An ink journal is flushed every ≤ 250 ms.

### 7.6 Handwriting (the Notability replacement)

- **Strokes as text (built):** an `Ink` block holds one stroke per line, `Tool Color Width {Extra}: x y [pressure [tilt]], dx dy …` (Pen, Pencil, Highlighter; a theme color, one of Ink's, or `#hex`; px at 100%). Steps keep a moved stroke cheap (its first point changes) and the file short; points the eye can't see are dropped as it is saved. The eraser and the lasso change strokes and aren't stored.
- **Tools (built):** pen, pencil, highlighter, eraser (partial: a stroke cut in two keeps both new ends; whole strokes; highlighter only); strokes are picked with the Board's Select (move, turn, scale, recolor, delete, *Convert* through the AI). **Input:** Pointer Events with pressure and tilt, coalesced and predicted points, a `desynchronized` canvas for the stroke being written, palm rejection by pointer type (a finger scrolls once a pen is seen), the pen's eraser end and side button. Next: shape snap, ruler.
- **Where ink lives (built): the pen decides by where it lands.** On a Board, at its `X` and `Y`; between blocks, a writing area (`Board {Paper: Roll}`) that grows; on text that reflows, bound to the character under it (`Ink {On: ^id, At: n}`, right under its block in the file: core/format `isBound` holds it after the others while the note is open, so the blocks on either side stay neighbours; `At` follows edits as the note's own change, not a history step, so `Ctrl+Z` of the text takes it back too); on a drawn block, scaled with it (`Width`); in the margin, beside its block; on a page (`Board {Paper: Page}`), in the page's px.
- **Paper (built):** `Paper: Roll`, `Page` (A4, Letter, any size; `Roll: True`; a picture, a PDF's, or a deck's pages behind, `Background`), `Infinite` (a canvas, for a whole note); ruled `Lined`, `Grid`, `Dotted`; a whole note through *Page layout*, its blocks kept in place (`relayout.ts`).
- **Rendering:** each Ink block is one SVG, kept line by line (a stroke written or erased changes only its own part; a block is full at about 40 KB and the next stroke starts another), vector at any zoom, in pictures and exports; the stroke being written is on a canvas over the page until its block draws it. Measured in Chromium (2026‑12): 15,000 strokes on a canvas, or 800 shapes with 770 arrows, pan and write at 60 frames a second, a stroke saved in under 50 ms. No `:has()` over the note in CSS: with it, each stroke restyled every block. **Latency** (top risk, §15): web ink first, measured on real iPads (the writing-feel page), then a native wet‑ink overlay with the same stroke algorithm.
- **Audio** is a core module; writing‑synced replay (`Audio.WritingSync`) is optional and later. **Recognition** (built): *Convert* sends the strokes' picture to the AI you connected and inserts its answer as blocks after a preview; offline recognition is later.

### 7.7 Mobile

On phones (built) the ribbon is a bottom bar, the sidebar a drawer, long‑press opens the block menu, a held finger lifts a block, a tap in the gap between two blocks opens text there, and *Outdent* and *Indent* sit above the keyboard in a list. Next: a fuller toolbar above the keyboard, Pencil double‑tap and squeeze (native), iPad keyboard shortcuts and Scribble; fixed layouts pan and zoom, grids stack.

### 7.8 Editing part of a rendered block (source map)

**Every** renderer tags each rendered piece with its source offset (`data-oi-s`, and `data-oi-e` when it isn't a 1:1 copy). A click asks the browser for the character under the pointer and maps it to the exact source offset (hidden syntax such as `**` lands on the nearer edge). Selections, find matches, and style commands map the same way, so recoloring one arrow of a mechanism rewrites only its range. A module may add `locate(point) → span` for pieces without DOM text.

---

## 8. Module & plugin platform

**In this section:** [8.1 Module vs plugin](#81-module-vs-plugin) · [8.2 Manifest (`Manifest.oi`, a property document)](#82-manifest-manifestoi-a-property-document) · [8.3 Interfaces (TypeScript, abridged)](#83-interfaces-typescript-abridged) · [8.4 Host guarantee vs author obligation](#84-host-guarantee-vs-author-obligation) · [8.5 Extension point: plugins (and modules) extending modules](#85-extension-point-plugins-and-modules-extending-modules) · [8.6 Switch (almost) everything on and off](#86-switch-almost-everything-on-and-off) · [8.7 Sandbox & permission](#87-sandbox--permission) · [8.8 Distribution: open to everyone, no hosting cost](#88-distribution-open-to-everyone-no-hosting-cost) · [8.9 Catalog](#89-catalog) · [↑ Contents](#contents)

### 8.1 Module vs plugin

| | **Module** | **Plugin** |
|---|---|---|
| Adds | A **block type**: `Math`, `Chem`, `Table`, a third‑party `Sheet` | A **system function**: `Transfer`, `Sync`, `History`, `Search`, `Graph`, `Palette`, exporters, runtimes |
| Implements | Storage + render + edit + the theme protocol | Commands, panes, events, its files, and **extensions** others use |
| Data · folder | Its blocks in notes · `module/<name>`, `.oi/Module/` | Its files in `.oi/` · `plugin/<name>`, `.oi/Plugin/` |

Both share one manifest shape, switch, permission model, and settings schema, and both are lazy‑loaded. A full name is `Publisher.Name` (`Octaether.Chem`).

### 8.2 Manifest (`Manifest.oi`, a property document)

```text
Kind: Module
Name: Chem
Publisher: Octaether
Version: 1.4.0
Api: ^1.0
BlockType:
	- {Name: Chem, BodyVersion: 2, Container: False, Editor: SourcePreview}
Entry: {Storage: storage.js, Render: render.js, Edit: edit.js, Worker: worker.js}
Permission: []
Feature:
	- {Name: Board, Use: [Board], Default: True}
Provide: [Anchor]
Use: [ColorPicker]
Token:
	Chem.Bond: {Light: "#1f2937", Dark: "#e5e7eb"}
Format: Oi 1
```

### 8.3 Interfaces (TypeScript, abridged)

```ts
interface BlockModule<Body> {
  storage: { parse(source, context): { body; problemList }; serialize(body): string; migrate?; assetList?; plainText?; merge? };
  render: { mount(frame: HTMLElement, block: ResolvedBlock<Body>, context: RenderContext): RenderHandle };
  edit?: { kind: EditorKind };
  layout?: LayoutProtocol;                        // containers only (§6.3)
  argument?: string;                              // the property the text after the colon sets: Code → Language
  aliasList?: { marker: string; opening: 'Argument' | 'Body'; repeat?: boolean }[];
  guide?: string | (() => Promise<string>);       // how to write it, for an AI (§8.5 BlockGuide); loaded on first use
}
interface RenderContext {
  setting(id: string): PropertyValue | undefined;
  readOnly(): boolean;
  feature(id: string): boolean;                   // a feature of this module is active
  extension<T>(name: string): T | undefined;      // the AssetResolver, the ColorPicker…
  replaceWith(source: string): void;              // this block → the blocks in OI text, one undo step
  dragOut?(drag: DragOut): boolean;               // a drag leaving the block (OI text + take) goes on as a block moved; false: no note takes it
}
interface ModuleDefinition {
  // …
  typing?: { kindList: TypingKind[]; load(context): Promise<TypingAddOn> };   // help while typing (Math's \ list) in every field of these kinds
}
type TypingKind = 'Math' | 'Plot' | 'Text' | 'Note';   // a field says it with data-oi-typing; Note: the Source view
interface TypingAddOn {
  input?(field: TypingField, input: { inputType: string; data: string | null }): void;
  key?(field: TypingField, event: KeyboardEvent): boolean;   // true: taken
  leave?(field: TypingField): void;
}
interface TextField {                             // what the app hands out for typing: a textarea, or the live editor (CodeMirror)
  element; focusElement; value; selectionStart; selectionEnd;
  setSelectionRange(start, end); setRangeText(text, start, end, select?); setValue(text); changed();
  caretRect(at); selectionRect(); atEdge(direction: -1 | 1); focus(); hasFocus(); refresh(); destroy();
}
interface RenderHandle {
  update(next: ResolvedBlock<unknown>): 'Done' | 'Remount';
  anchor?(name: string, toward?: Point): Point | undefined;   // a named point (Chem: atoms, lone pairs, bonds)
  theme?(context: ThemeContext): void;
  locate?(x: number, y: number): SourceSpan | undefined;
  destroy(): void;
}
interface Definition {                            // modules and plugins
  settingList?; statusItemList?; featureList?;   // a feature: { id, title, use?, settingList? }
  provide?: string[]; use?: string[];             // abilities given and relied on, for a dependency view
  activate?(context: HostContext): void | (() => void);   // registerCommand, registerTheme, registerExtension(name, value, feature?)
}
interface CommandDefinition {
  id: string; title: string; run(argument?: unknown): void;
  key?: readonly string[];                        // default keys, changed in Setting → Hotkey
  when?: string;                                  // a context the module handles itself ('Drawing'): not in the palette
}
```

### 8.4 Host guarantee vs author obligation

| The host guarantees | Every module must |
|---|---|
| Envelope, IDs, placement, style, children, save, sync, undo | Round‑trip losslessly |
| Unknown or disabled type → verbatim, outlined placeholder | Never throw from `parse`; report problems |
| Error boundary, lazy loading, workers, render‑key cache | Render deterministically |
| Tokens, macros, asset URLs, settings, read‑only mode | Support Light and Dark; provide `plainText` and alt text |
| Settings UI from the schema | Explain every setting and feature |
| The guides of the modules that are on, put together for an AI | Say how its blocks are written (`guide`), with examples that parse (a test reads them) |

The **conformance kit** in `core-sdk` tests round‑trip, determinism, contrast, migration, and fuzzing.

### 8.5 Extension point: plugins (and modules) extending modules

A plugin can extend a block type without replacing it: commands, toolbar and inspector items, hotkeys, status items, theme variants for that type, render options, import/export formats, recognizers, and macros (`Chem` gives `Math` `\ce{}`). An extension is registered by name (`registerExtension`) and read with `context.extension`.

- **`ColorPicker`** (the Palette plugin, built, its panel loaded when first opened): one color panel (theme colors, a palette, recent colors, any color in its field) that the drawing tool and the format bar open; it gives back a theme color's name (`Accent`) or `#rrggbb` (`plain`: hex codes only). `palette` gives it a list something uses one at a time (the theme's, and which is used), `edit` opens it to change that list, `onChange` hears a color changed. With the plugin off there is no color choice (the Board's bar and Setting fall back to the browser's own).
- **`Palette`** (the Palette plugin, built): your palettes, for what uses one (`PaletteAccess`: `list`, `add`, `set`; they are changed in the `ColorPicker` panel). The Board's bar has the theme's colors until you pick a palette there, for the pens and for the highlighter, kept for each theme (`barPaletteKey`: `{ Folio: { Pen, Highlighter } }`); the theme's, changed on the bar, become a palette of yours for that theme, and the theme itself changes only in its editor.
- **`GradientPicker`** (the Palette plugin, built, loaded when first opened): colors along a line, weak to strong, each at its place (dragged, shown in %, or typed; added on the bar; picked from the color menu without *No color*), ready gradients and your own (saved, or imported from GIMP .ggr, SVG `<linearGradient>`, CSS `linear-gradient`, or hex codes), Reverse, Undo and Redo (your keys for them);  applied as it changes (`onChange`), kept with Done, put back with `Esc`; a vector field's color strip opens it. `readGradient`/`writeGradient` in core-sdk read and write `[Blue, "Teal 40%", Red]`. Any module that colors by how much can ask for it.
- **`Hotkey`** (the app, built): `HotkeyLookup.commandFor(event, when)` gives the command your keys (or the defaults) bind to a keydown in a module's own context, so the drawing tool's and the calendar's keys are rebindable like any other.
- **`NoteIndex`** (the app, built): the vault for modules: `noteList()` (each note's properties: its first Property block over its header), `subscribe`, `setProperty`, `createNote`, `trashNote`, `readNote`, `modelOf(path)` (a note's live model, for `From`), `resolve`, `open`, and files (`findFile`, `readFile`, `writeFile`, `createFile`). `linkedBlock` and `linkedProperty` in core‑sdk read a `From`.
- **`TableData`** (the Table module, built): `read(context, "Gym log" | "Gym#Gym log")` gives typed columns after Filter and Sort, `watch` tells when they change.
- **`BlockGuide`** (the app, built): `list()` gives every block type that is on and written by hand, with its module's `guide` (plain words and `<example>` blocks, loaded when first asked for), its header argument, its aliases as set now, and its templates (the fallback for a module without a guide). The AI plugin builds what the model reads from it, so nothing about a module is written in the plugin.
- **`VaultFile`** (the app, built): the open vault's files as a plugin changes them, the app's way: `list`, `read` (an open note with its unsaved edits), `write` (an open note changes in its tab, one undo step), `makeFolder`, `move` (links follow), `trash`, `search`, `open` (in the background too), `picture` (a note drawn off screen, as PNG), `currentPath` (the note on screen, or shown last); each change gives back its `undo`. `.oi/` is listed only when asked for.
- **`Panel`** (the app, built): a plugin's own page in a tab (`register`, `open`), kept with the vault's tabs and its state (which chat), drawn once and kept while other tabs are in front. The AI's chat is one.
- **`Command`** (the app, built): the palette's commands, listed and run by a plugin (the AI's `run_command`).
- **`NoteEditor`** (the app, built): `capture()` gives the note on screen and its selection (`Text`: highlighted characters, `Block`: a selected block with what it holds, `Note`), with `apply(source, 'Replace' | 'After')`, which writes OI text there as one undo step and refuses when the place has changed; `preview(element)` draws OI text read‑only with the real modules.
- **`Menu`** (the app, built): the app's menus (`open` with items, ticks, submenus) and its text prompt, so module menus look like the app's.
- **Loading on first use** (built): `lazyRenderer(() => import('./view'))` mounts a placeholder until a module's code arrives; the page names those files as prefetch links, so the service worker keeps them for offline use.

### 8.6 Switch (almost) everything on and off

| Level | Example | When off |
|---|---|---|
| Module | `Chem`, `Math`, `Board` | Blocks show their source with an outline; data untouched |
| Plugin | `Palette`, `Theme`, `AI`, later `Transfer` | The function disappears; its files stay |
| Feature | `Chem.Board` (Drawing on Boards), later `Code.Run` | Only that part is off, and it is off while a module it needs is off |
| Setting · status item | `Code.LineNumber` · `Text.WordCount` | — |

**Features** (built) are a module's parts, each with its switch (a setting with its id), settings, and needed modules (`use`); `Registry.isFeatureActive` decides. Extensions and templates can belong to a feature. A module's page lists its features with "Needs …" links, and a module others need shows "Used by …". The core, `Text`, and `Flow` are always on.

### 8.7 Sandbox & permission

First‑party code runs in‑process. Verified third‑party code runs storage and compute in a Worker and renders through a restricted API, with permissions confirmed on install. Community code runs in a Worker and a sandboxed iframe, talking by messages only.

### 8.8 Distribution: open to everyone, no hosting cost

A public GitHub repository holds the registry index (`Registry.oi`); packages are GitHub Releases of each author's repo, checked by hash and signature. Safety comes from permissions, the sandbox, the conformance kit, and static checks on registry pull requests ("Verified" later). On iOS, downloaded code runs only in WebKit, with a report button.

### 8.9 Catalog

| Module | Now | P1 | P2 | P3 |
|---|---|---|---|---|
| `Text`, `Layout` (`Flow`, `Grid`, `Column`, `Callout`), `Property`, `Board` (Free, Masonry, `Arrow`) | ✓ | | | |
| `Math`, `Code`, `Chem`, `TikZ`, `Image`, `Video`, `Markdown`, `HTML` | ✓ | `\eqref`, `\ce`, brackets | recognition, run code, SMILES, TikZ presets | |
| `Table`, `Plot` (2D and 3D), `Calendar`, `Event` | ✓ | Timeline, `.ics` | | |
| `Ink`, `PDF`, `Layout.Page` | | ✓ | | |
| `Audio`, `Layout.Deck` | | | ✓ | |

| Plugin | Now | P1 | P2 | P3 |
|---|---|---|---|---|
| `Theme`, `Palette`; `Search`, `Graph` (in the shell for now) | ✓ | theme files | | |
| `AI` (your own model and key) | ✓ | OpenRouter sign‑in, pictures | vault‑wide questions | |
| `Transfer`, `ExportPDF`, `ExportZip`, `ImportObsidian`, `History`, `Backlink` | | ✓ | | |
| `Sync`, `Calendar`, `Reminder`, `ICS`, `Collab` (LAN) | | | ✓ | |
| `RuntimePython`, `Collab` (internet), `Registry`, more exporters | | | | ✓ |

---

## 9. Transfer, sync, collaboration, history

**In this section:** [9.1 Transfer path (the fastest available one wins)](#91-transfer-path-the-fastest-available-one-wins) · [9.2 Pairing & session](#92-pairing--session) · [9.3 Sync protocol (one protocol for send and sync)](#93-sync-protocol-one-protocol-for-send-and-sync) · [9.4 Merge rules (no IDs needed)](#94-merge-rules-no-ids-needed) · [9.5 Network reality (these will happen)](#95-network-reality-these-will-happen) · [9.6 History: a git‑like version tree (`History` plugin)](#96-history-a-gitlike-version-tree-history-plugin) · [9.7 Real-time collaboration (`Collab` plugin)](#97-real-time-collaboration-collab-plugin) · [9.8 Bluetooth details](#98-bluetooth-details) · [↑ Contents](#contents)

All of this works **without any server**; a relay is only an optional later add‑on.

### 9.1 Transfer path (the fastest available one wins)

| Path | When | Speed |
|---|---|---|
| **QR pair → direct LAN** (encrypted) | Both have the app and share Wi‑Fi or a hotspot | 10–100+ MB/s; the default |
| **Bluetooth LE** | No shared network, small notes, discovery, key exchange | ~10–100 KB/s |
| **OS share** (AirDrop, Quick Share) | Apple↔Apple, Android↔Windows | Fast; sends a `.zip` |
| **Browser page** | The other device has no app (a QR for a LAN address) | LAN speed |
| **WebRTC** | One side is the web app; signaling by two QR codes | LAN speed |
| **Folder sync** (iCloud, Dropbox, Syncthing, git) | You use one already | Plain files; conflicts get a block merge |

`Transfer.Mode` is `Send` (one‑shot) or `Sync` (continuous with paired devices); `Transfer.IncludeSetting` asks, always, or never.

### 9.2 Pairing & session

```text
1. A: "Send/Receive" → short-lived session; shows QR:
   oi://pair?v=1&device=<name>&id=<device-id>&key=<X25519 public key>&token=<128-bit>
            &address=192.168.1.23:53871&ble=<session-uuid>&expire=<+5 min>
   and advertises <session-uuid> over BLE (camera-less pairing: pick from list + 6-digit code)
2. B scans → both try BOTH directions on the LAN (whoever can accept inbound hosts); else stay on BLE
3. Noise XX handshake with keys pinned from QR/BLE → encrypted channel; token burned
4. "Remember device" → keys in the OS keychain → next time: auto-discovery, one tap
5. Listener closes after the transfer or 2 idle minutes; nothing listens otherwise
```

### 9.3 Sync protocol (one protocol for send and sync)

**Hello** (IDs, versions, modules) → **manifest** (path → note ID, hash, version clock; a Merkle tree for big vaults) → **delta** (only changed files, chunked, resumable, assets skipped by hash) → **apply** the merge rules, acknowledge, and commit to history. "Send" is a sync of chosen notes that never propagates deletions.

### 9.4 Merge rules (no IDs needed)

**Built for a note changed on disk while open (1.5.4):** a three-way merge of the note's lines (`@octaether/core-format/merge`, loaded when first needed). A note's text is written the same way every time, so changed lines are changed blocks; changes on different lines all go in; where both sides changed the same lines, yours stay and one message offers the file's. The rest of this section is the plan for sync.

One side changed: fast‑forward. Both changed: a **3‑way merge per block**: block lists aligned like a line diff (matching by type and content, IDs as anchors), properties key by key, bodies by the module's `merge()` or a line diff3. Ink stroke sets are unioned. A real conflict keeps both versions, marked ⚠, with a side‑by‑side resolver. Assets never conflict (named by hash).

### 9.5 Network reality (these will happen)

| Reality | Mitigation |
|---|---|
| Campus/café Wi‑Fi **client isolation** | Detect fast; offer a hotspot, or BLE for small notes |
| Windows Firewall blocks inbound | The laptop dials out; both directions are tried |
| iOS Local Network permission | Explain before the prompt |
| An HTTPS page can't reach `http://192.168.x.x`; no `crypto.subtle` on plain HTTP | WebRTC or a top‑level navigation; JS crypto with the short‑lived token |
| Web Bluetooth is Chromium‑only and central‑only; iOS BLE is limited in the background | The web app connects to a native app that advertises; transfers run in the foreground |

### 9.6 History: a git‑like version tree (`History` plugin)

An object store in `.oi/History/` (blobs by SHA‑256, trees, commits with parents, time, device), deduped. Commits after 5 idle minutes, on close, and on every transfer; merges from other devices make merge commits, so history is a **tree across devices**. A per‑note timeline, block‑level diff, restore, and branching. `History.Retention`, `History.Sync` (off by default), `History.MirrorGit` (desktop).

### 9.7 Real-time collaboration (`Collab` plugin)

Block bodies map to Yjs texts and the tree to Yjs structures keyed by the session's own block IDs (not written to the note); every peer writes the `.oi` file. LAN with auto‑discovery everywhere; over the internet, WebRTC with link or QR signaling and public STUN (strict NATs need a TURN relay later). Presence, remote carets, optional soft locks for ink pages.

### 9.8 Bluetooth details

A GATT service with `Control` (write + notify) and `Data` (write‑without‑response + notify) characteristics, negotiated MTU, and L2CAP channels where available (2–5× throughput). Desktop Rust `btleplug` is central‑only, so the tablet or phone advertises.

---

## 10. Code execution

- **`Code` blocks work like Jupyter cells,** in notes and slides: `Code {Language: Python, Runtime: Pyodide}:`. **Outputs are stored**, so notes render and export without re‑running.
- **Runtimes:** JavaScript (a Worker, built in) and Python (Pyodide, the `RuntimePython` plugin, ~10 MB on first use) everywhere; later R (webR), SQL (DuckDB), and local Jupyter kernels on desktop.
- **Environments** are property documents in `.oi/Environment/` (`Runtime`, `Package`, `Network`, `Timeout`, `Memory`), picked with `Environment: Science`. Features `Code.Run` and, later, `Code.Reactive`.
- **Trust:** received notes don't run until marked trusted; runtimes live in Workers with timeouts; on iOS everything runs in WebKit.

---

## 11. UI, theme, hotkey, setting

**In this section:** [11.1 Minimal by default, everything reshapeable](#111-minimal-by-default-everything-reshapeable) · [11.2 Command, hotkey, gesture, keymap preset](#112-command-hotkey-gesture-keymap-preset) · [11.3 Theme & palette](#113-theme--palette) · [11.4 Setting: every setting explains itself](#114-setting-every-setting-explains-itself) · [11.5 International from day one](#115-international-from-day-one) · [11.6 Accessibility](#116-accessibility) · [11.7 Theme CSS](#117-theme-css) · [↑ Contents](#contents)

### 11.1 Minimal by default, everything reshapeable

- **Start screen** (built): *Start* (create a vault, open a folder, quick note, open file, the guide) and *Recent* (removable). Where folders can't be opened, the vault actions are disabled with the reason. *Create new vault* asks for a name and a place and refuses a folder that already holds files.
- **Default screen** (built, Obsidian‑style):
  - a **ribbon** (sidebar, switcher, search, graph, new note, palette; help and settings below);
  - a **sidebar** with *File* (a tree: drag to move, rename in place, a context menu, sort, collapse, resize) and *Search*, and the **vault switcher** at the bottom; quick notes add their warning box on top; with no vault open it offers vaults to make or open;
  - a **tab bar**, a **view header** (back, forward, path, view buttons, the note menu: save, rename, property, page layout, find, export, print, copy link, trash, close), the **note area** (readable width, the name on top), and the **status bar**.
  - Popups (menus, format bar, palette, find bar, settings, dialogs, toasts) float above the page and never push content.
- **Next:** outline and backlink panes; split panes with tabs and dockable panels; layouts per device class (`.oi/Layout/Desktop.oi`) and named presets; a customize mode that edits toolbars into `Toolbar.oi`.

### 11.2 Command, hotkey, gesture, keymap preset

- **Commands:** every action is a command (§2), registered by the app, modules, and plugins; the palette (`Mod+P`) lists them with their keys.
- **Macros** (built): `Macro.<Name>` with steps, each a command and an optional value chosen from a list (`Setting.Toggle` → a setting, `Theme.Switch` → a theme, `View.Set` → a view).
- **Hotkeys** (built): **+** records keys (chord sequences too), **×** removes, **↺** resets; clashes in the same context turn red. Bindings have a `When` context (`NotTyping`, `BlockSelected`); `Mod` is Cmd on Apple, Ctrl elsewhere. A browser tab can't take browser‑reserved keys, so "New note" is `Alt+N` there. Only changed commands are written (`.oi/Hotkey.oi`, see [Hotkeys](#7-make-it-yours)).
- **Keymap presets** (next): `Obsidian` (the current default), `VsCode`, `Notion`.

**Commands now:** `Note.Create`, `Note.Switch`, `Note.Save`, `Note.Rename`, `Note.Delete`, `Note.Export`, `Note.Quick`, `Page.Flow`, `Page.Masonry`, `Tab.Close`, `Tab.Next`, `Tab.Previous`, `Guide.Open`, `Property.Add`, `File.Open`, `Vault.Create`, `Vault.Open`, `Vault.Switch`, `Vault.Close`, `Trash.Open`, `Command.Palette`, `Setting.Open`, `Setting.Toggle`, `Sidebar.Toggle`, `View.Source`, `View.Edit`, `View.Read`, `View.Toggle`, `View.Set`, `Find.Open`, `Find.Replace`, `Search.Vault`, `Graph.Open`, `Navigate.Back`, `Navigate.Forward`, `Edit.Undo`, `Edit.Redo`, `Format.Bold`, `Format.Italic`, `Format.Strike`, `Format.Highlight`, `Format.Code`, `Format.Math`, `Format.Link`, `Block.Insert`, `Block.Delete`, `Block.Duplicate`, `Block.MoveUp`, `Block.MoveDown`, `Theme.Switch`, `Theme.Cycle`, every `Macro.*`, and the drawing tool's `Drawing.Select`, `Drawing.Erase`, `Drawing.Single`… (one per tool, in the `Drawing` context).

### 11.3 Theme & palette

- **Who owns what:** the app (`core-render` and `app/web`) owns everything a theme *is* and everything needed without the Theme plugin: the tokens and their CSS variables, Classic, the layout knobs and their CSS (`layout.css`, `layout-grid.ts`), choosing a theme and its mode, painting the window (`chrome-theme.ts`), and the colors made from one color (`core-sdk/color`). The Theme plugin owns everything *more*: the other built-in themes, theme files and their library, the editor, and reading theme files of earlier versions (`plugin/theme/src/migration.ts`). Switched off, the app shows Classic with Appearance's accent, background, hover, and text size; switched on, those live in the theme.
- **Choosing** a theme is the app's job, in one place (*Appearance*, *Switch theme*), through the settings `Theme.Active` (the design) and `Theme.Mode` (System, Light, Dark); **adding** themes is open to everyone (`registerTheme`): the app has **Classic**, the Theme plugin adds Folio, Desk, Dock, Notebook, Paper, HighContrast, and the themes you make. A theme whose plugin goes off falls back to Classic. `Theme.Active: Light`, `Dark`, or `System` (earlier versions) read as Classic in that mode.
- **A theme** (`ThemeDefinition`): `token` shared by both modes (fonts, `Radius.*`, `Heading.*`), `color.Light` and `color.Dark` (a theme with one set is that mode only), `layout`, and `base`. `ThemeRegistry.resolve(name, mode)` flattens Classic → base → the theme → its colors for the mode, so modules still see one flat `ThemeContext`.
- **Tokens** (all `--oi-*` variables): `Color.Text`, `TextMuted`, `Background` (panels, menus), `Page` (the page), `Chrome` (ribbon, tab row, status bar, the desk under a Sheet), `Sidebar`, `Card` (Masonry, Board, and table cards; each theme gives every one its own, so changing one never changes another), `Hover` (the pointer's highlight), `Surface1–3`, `Border`, `Accent`, `AccentSoft`, `Danger`, `Success`, `Warning`, `Highlight`, `Selection`; `Font.Body`, `UI`, `Heading`, `Math`, `Code` (Latin) and `Font.Chinese.Body`, `Heading`, `UI`, `Code` (each kind of text's Chinese); `Size.Body`; `Radius.Inline`, `Control`, `Highlight`, `Block`, `Card`, `Menu`, `Window`, `Tag` (`999px` is round); `Heading.Weight`, `Case`, `Spacing`, `Rule`; `Shadow.Page`; `Glass.Frame`, `Sidebar`, `Page`, `Card`, `Block` (how opaque, `100%` solid) and `Glass.FrameBlur`, `SidebarBlur`, `PageBlur`, `CardBlur`, `BlockBlur` (each part's frost), `Glass.Blur` (the wallpaper's own), `Glass.Style` (`Frosted`, `Liquid`), `Glass.Depth` and `Glass.Lift` (liquid glass, `0%`–`100%`), `Glass.TextShadow` with `Color.TextShadow`; `Hover.Style` (`Character`, `Caret`, `None`); `Wallpaper.Gradient` (a CSS gradient or color, per mode); a theme's pictures go in `WallpaperFile:` (`Light`, `Dark`, base64), and a mode without one shows the other's.
- **Status** (`ThemeDefinition.status`, `Status: [App.Cursor, Text.WordCount, App.Save]` in a theme file): the status bar's items a theme shows, left to right (`[]`: none); without one, its base's, else as Setting has them (`Status.<id>`, each item's default). An item whose module is off stays in the list, unseen.
- **Layout** (`ThemeDefinition.layout`, written as `data-oi-ribbon`, `-sidebar`, `-tab`, `-tree`, `-page`, `-start`, `-bar` on `<html>`; `layout.css` acts on them, the window's grid made from the ribbon's and sidebar's places by `layout-grid.ts` (`--oi-app-columns`, `-rows`, `-areas`; a theme card's picture uses the same), phones keep their own placement): Ribbon (Left, Right, Top, Bottom, Dock, Hidden), Sidebar (Left, Right, Float, Overlay), Tab (Line, Underline, Pill, Section, Breadcrumb), Tree (Plain, Index, Notebook), Page (Flat, Sheet), Start (Plain, Index, Sheet, Tile, Notebook), Bar (Bottom, Top, Left, Right: the Board's tools; *Setting → Module → Board* goes before it), DockSide (the same, for `Ribbon: Dock`; *Setting → Appearance → Where the dock is*).
- **Module tokens** (`BlockTypeDefinition.token`, Light and Dark defaults that may name a theme token, `var(--oi-color-accent)`): `Plot.Background`, `Grid`, `Axis`, `Color1`–`Color8` (the colors lines take in turn); `Table.HeaderBackground`, `Border`, `Stripe`; `Calendar.Today`, `Head`; `Code.Background`, `Keyword`, `String`, `Comment`, `Number`, `Function`. A theme sets them under `Module:`, or per mode under `Light:`/`Dark:` → `Module:`. Each token may have a `title` (what it colors: `Grid`, `Every other row`), and the block type a `tokenSample()`: a small SVG or HTML picture of the block whose parts carry `data-token="Plot.Grid"` and are painted with that token's variable (`var(--oi-plot-grid)`); the editor's *Block* part shows it, lights a token's parts up when pointed at, and changes a part's color when it is clicked. `Ink.Pen` and `Ink.Highlighter` are lists (`Text, #d93025, #1a5fd0`): the colors the bar offers, in order.
- **Precedence:** a block's `Theme` > the note's `Theme` (its page only) > the app's theme; by name, a vault's theme file > the device's > a built‑in one.
- **Your colors** (built): the editor's *Start from one color* writes a theme's colors from a background (OKLCH: the seed's hue, a lightness for each layer in each mode) or an accent (and its soft shade), in `@octaether/core-sdk/color`. With the Theme plugin off, `Appearance.AccentColor` and `Appearance.BackgroundColor` lay the same over Classic.
- **Colors for content** come from the Palette plugin (§8.5): theme colors first (they follow the theme), then palettes and any hex code.
- **Theme files** (`Kind: Theme`) in `.oi/Theme/<Name>.oi` or the device's library (`OctaetherInk.Theme`), made by a change to a built-in theme in the editor (`MyClassic`), *Duplicate*, *Import*, or the AI; *Export* writes one (a built-in theme's too). **Next:** themes for one module; a theme from 1–3 seed colors with contrast checks.

```text
Kind: Theme
Name: Midnight
Format: Oi 1
Base: Folio
Explain: Swiss, by night

Layout:
	Page: Sheet
Font:
	Math: STIX Two Math
Radius:
	Window: 4px
Light:
	Color:
		Accent: #8a4b16
Dark:
	Color:
		Text: #e6e6e6
		Page: #0f1115
		Accent: #e0b456
Module:
	Table.HeaderBackground: #1b2130
```

### 11.4 Setting: every setting explains itself

- **Setting UI** (built): sections on the left, details on the right; every setting has a title and an explanation; Module and Plugin list each with its switch and open its own page (settings, features with their needs, aliases and clashes, "Used by"). The footer says where values are saved.
- **Schemas** ship with the app and every module (`settingList`; a property document in packages: `Title`, `Type`, `Choice`, `Default`, `Scope`, `Explain`, `Demo`, `Related`).
- **Next:** search, a badge for where each value comes from, a "changed" filter, per‑item reset, and live demos (tiny notes rendered at A vs B); short clips only for gestures.

### 11.5 International from day one

The app speaks English and Simplified Chinese (the app, every module and plugin, and the welcome guide), with `Intl` for plurals, dates, and numbers (word counts use `Intl.Segmenter`); right‑to‑left scripts through logical CSS and `dir="auto"` per block; native text areas so IMEs work; NFC everywhere with fallback fonts; sorting by `Intl.Collator`, equality exact.

**Adding a language** is one file: copy [`app/web/src/language/zh-Hans.ts`](app/web/src/language/zh-Hans.ts) to `<id>.ts` (a BCP 47 tag such as `ja` or `es`), translate its right‑hand sides, and add a line to `languageList` in [`language/index.ts`](app/web/src/language/index.ts). The guide's notes go in `sample/Guide/<id>/` at the same paths (`Block/Plot.oi`; one left out shows in English). `npm test` lists every text a language still lacks: those written in code, and those it finds drawn when it drives the app through its screens in that language. In code, the app's words go through `t('English text')` or tr\`…${value}…\` from `core-sdk`; the English text is the key, so code reads as before and a missing translation shows the English.

**Each module and plugin brings its own words** (`language` in its definition: one file per language, such as [`module/table/src/language/zh-Hans.ts`](module/table/src/language/zh-Hans.ts), loaded only when that language is chosen), so a module from anyone translates itself, and the app's file holds only the app's words. A module without a language shows its words in English; its block types and properties stay the same in every language.

### 11.6 Accessibility

The target is **WCAG 2.2 AA**: everything reachable by keyboard with visible focus, enforced contrast, MathML for screen readers, alt text on images and ink, and reduced motion honoured.

### 11.7 Theme CSS

Themes are settings first (§11.3). CSS is a layer over them for what the settings can't reach.

**Where it comes from.** A theme's `CSS:` section (the last in its file, on tab‑indented lines; a copy gets its base's CSS first), and your snippets (`.oi/Snippet/<Name>.css`, or this device's; `Appearance.Snippet` lists the ones that are on). The filter is loaded only when there is some.

**The order styles win in** is fixed by cascade layers, declared first in `index.html`, whatever order the styles arrive in: `oi.base` (the render host's), `oi.app` (`app.css`), `oi.module` (each block type's and plugin's), `oi.layout` (`layout.css`: the themes' layouts), `oi.theme` (a theme's CSS), `oi.snippet` (yours). So a plain selector in a theme beats the app's and a module's, a block's own settings in a note (inline) beat every theme, and `!important` in the app is the one thing a theme can't beat.

**The filter** (`core/render` `css-safe.ts`) reads CSS as a browser does (comments, strings, escapes such as `\75 rl(`) and writes it back from what it read, so nothing slips through between two readings:

- Nothing may load from outside: `url()`, `image-set()`, `src()`, `cross-fade()` keep only `data:` pictures and fonts; `@import`, `@namespace`, `@charset`, and `@layer` go. A rule that loads only when it matches (`.tree-item[data-path^="Diary/"] { background: url(…) }`) would tell a server what is on screen.
- `expression()`, `behavior`, and `-moz-binding` go; a string can't close the `<style>` it is in; more than 256 KB is refused.
- What went is said in a sentence (in the snippet's list, to the AI, on import). After the CSS is in the page, what the browser made of it is looked at again.

**Names a theme's CSS may use (Hook 1).** Kept from version to version; anything else (other class names, the order of elements) can change. The list is one source (`app/web/src/hook-list.ts`, and each block type's `hookList`) for this table, the AI's `read_skill ThemeCss`, and a browser test that every name is on the page.

| Name | What it marks |
|---|---|
| `:root[data-oi-theme]`, `[data-oi-mode]`, `[data-oi-ribbon]`, `[data-oi-tab]`, … | The theme in use, Light or Dark, its layout |
| `:root[data-oi-on~="Calendar"]` | A module or plugin that is on: rules for one that is off do nothing |
| `var(--oi-color-accent)`, `var(--oi-font-body)`, … | Every theme token (`Color.Accent` is `--oi-color-accent`); a theme's options as `--oi-option-<name>` |
| `[data-oi-part="Ribbon"]`, `Sidebar`, `TabBar`, `ViewHeader`, `View`, `Start`, `NoteHead`, `StatusBar`, `Menu`, `Modal` | The app's parts |
| `[data-oi-part="TreeRow"]` with `[data-kind]`, `[data-depth]`, `[data-active]`, `[data-path]` | A row of the file tree |
| `[data-oi-part="Tab"][data-active]` | A tab, the open one |
| `[data-oi-part="Page"]` with `[data-oi-tag~="Exam"]`, `[data-oi-folder]`, `[data-oi-property-status]` | A note's page, by its tags, folder, and properties |
| `[data-command="Graph.Open"]` | A button, by its command (a plugin's too) |
| `[data-oi-block="Plot"]`, `[data-oi-module]`, `[data-oi-property-kind="Pie"]` | A block that draws, its module, its simple properties |
| `[data-oi-part="BlockOff"]` | A block whose module is off (shown as its text) |
| `.oi-code[data-oi-language="Python"]`, `.oi-code-keyword`, … · `.oi-text :is(h1, …, h6)`, `.oi-tag`, `.oi-wikilink` · `.oi-table-grid td` · `.oi-callout-box` · … | Each block type's parts (its `hookList`) |

**A theme's options** (`Option: {BannerHeight: {Title: Banner height, Kind: Length, Default: 160px}}`; kinds: Toggle, Choice, Length, Color, Number, Picture; a title may be given per language) are shown in the editor's *This theme* part and are on the page for its CSS: `--oi-option-banner-height`, and for a Toggle or a Choice `data-oi-option-banner-height` on `:root`. A value set on a built‑in theme makes your copy, as any change does. `Editor: [Color, Type, ThisTheme]` shows only those parts; `RibbonButton: [Note.Create, Graph.Open]` and `HeaderButton: [Back, View]` choose and order the buttons (Setting and the guide always stay; `Ctrl+,` opens Setting whatever a theme does).

**Corners:** every rounded shape has continuous corners where the browser draws them (`corner-shape: superellipse(1.5)`, Chrome and Edge): the curve eases into the straight edge instead of meeting it with a kink. Circles and pills keep `corner-shape: round`; a theme's CSS may set `corner-shape` on anything (`round` for the classic circular corner). Shapes drawn in SVG, which CSS `corner-shape` doesn't reach (a plot's bars, a pie's legend swatches, the theme editor's previews), draw the same curve as paths (`smoothRectPath` in the SDK), with the theme's radius: a bar rounds its far end by `Radius.Control`, so a square theme keeps square bars.

**What isn't there is ignored quietly:** a token, an option, or a button of a module or plugin that is off is kept in the theme and does nothing; the editor keeps it when it saves.

**Plugins' buttons:** a module or plugin lists `buttonList` (`{command, place: 'Ribbon' | 'NoteMenu', title, icon}`); the app draws them as its own, so every theme styles them and a theme's `RibbonButton` can place them.

**Safe mode:** `?safe` in the address, or `Ctrl+Shift+Alt+S` (handled before anything else, not rebindable), turns the theme's CSS and every snippet off for the session. Its notice is in a closed shadow root with its look inline, so no CSS can hide it.

---

## 12. Platform & packaging

**In this section:** [12.1 Capability matrix](#121-capability-matrix) · [12.2 Target & distribution](#122-target--distribution) · [↑ Contents](#contents)

### 12.1 Capability matrix

| Capability | Web Chromium | Web Safari/Firefox | Desktop | iPad/iPhone | Android |
|---|---|---|---|---|---|
| A real folder as vault | ✓ (built) | ✗ quick notes and files (built) | ✓ | ✓ app folder, Files, iCloud | ✓ |
| Durable storage | ✓ | ⚠ Safari may evict | ✓ | ✓ | ✓ |
| Offline, installable | ✓ PWA (built) | ✓ PWA | ✓ | ✓ | ✓ |
| Pen pressure/tilt | ✓ | ✓ Safari iPad | ✓ | ✓ + native wet ink | ✓ + native wet ink |
| Bluetooth LE · LAN | Central only · WebRTC | ✗ · WebRTC | ✓ | ✓ foreground | ✓ |
| PDF export · reminders when closed | Print dialog · ✗ | Print dialog · ✗ | ✓ | ✓ | ✓ |

Unavailable features appear **disabled with a one‑line reason**, never silently missing.

### 12.2 Target & distribution

| Target | Minimum | Package |
|---|---|---|
| Web | Last 2 versions of Chrome, Edge, Safari, Firefox | Static PWA on Vercel: **ink.octaether.com** ([Deploy](#deploy)) |
| Windows · macOS · Linux | 10 (WebView2) · 11+ · WebKitGTK 4.1 | NSIS/MSI (signed) · DMG (notarized) · AppImage, deb, Flatpak |
| iPadOS/iOS · Android | 16+ · 8.0+ | App Store/TestFlight · Play + APK |

**Versions** are `1.Update.Fix`, and every commit raises one of them: the second number for anything new or changed, the third for a fix to that update (1.1.0 → 1.1.1 → 1.2.0). The first stays 1. The number is written once, in the repository's [`package.json`](package.json); the app shows it on the start screen and in *Setting → About*.

**Small core:** the desktop installer targets < 10 MB and the web core < 200 KB gzipped (with every module and plugin, 192 KB of JS gzipped, checked by `npm run size` in CI; the drawing code of Table, Plot, Calendar, Chem, and TikZ, the settings, the graph, panes, the theme editor, and the guide's notes load on first use). Everything beyond the core loads only when switched on or first used.

---

## 13. Performance budget

| Metric | Target |
|---|---|
| Cold start → editable | Desktop < 800 ms · mobile < 1.5 s · web (cached) < 1 s |
| Open a 1,000‑block note (first screen) | < 200 ms cached · < 500 ms cold |
| Keystroke → pixels · Math/Chem re‑render | < 16 ms · < 30 ms, never blocking typing |
| Pen‑to‑pixel | < 25 ms web ink · < 15 ms native |
| Idle memory | Desktop < 150 MB · iPad < 250 MB |
| Parse + serialize · search 10,000 notes | ≥ 20 MB/s · < 50 ms per query |
| Save · iPad → laptop, 5 MB, same Wi‑Fi | ≤ 1 s after the last edit · < 3 s |

---

## 14. Security, privacy, testing

**In this section:** [14.1 Security & privacy](#141-security--privacy) · [14.2 Testing](#142-testing) · [↑ Contents](#contents)

### 14.1 Security & privacy

- **Local‑first:** no account, no telemetry, crash reports only if you opt in, no note encryption (your disk's applies). The web app never uploads notes, with one exception you start yourself: a request to the AI you connected sends the note you are on (or the selection) to that provider, from your browser, with your key.
- **The AI's key** is kept as a secret through the app's `Storage` (the system's keychain in a native shell; this browser's storage on the web), apart from the connection's other details, never in a setting (settings travel with the vault), and is sent only to the address of the provider it belongs to; a provider's address can't be changed in storage, only a local or custom one. Answers are OI text: they pass the same parsers and the HTML cleaner as anything typed, and are never run. Text in a note can try to instruct the model (prompt injection), which is why nothing is written without Replace or Insert.
- **Headers** (`vercel.json`): a strict CSP (scripts only from the site, no `eval`, frames only for YouTube and Vimeo; `connect-src` is the site, `https:`, and localhost, opened for the AI plugin, as `img-src` already allowed `https:`), `nosniff`, a strict referrer policy, no camera, microphone, or location.
- **Untrusted input:** HTML goes through our whitelist cleaner (fresh nodes, no scripts, forms, frames, handlers, `class`, `id`; `style` limited; links only `http(s)`, `mailto`, and relative, in a new tab). Pictures load through `<img>` (no scripts in SVG); videos play in sandboxed frames. Code doesn't auto‑run, macros are limited, zip imports are validated, and parsers are fuzzed.
- **Transfer:** Noise E2E with keys pinned by QR or BLE, one‑time tokens that expire in 5 minutes, LAN only, no listener outside a session, a visible log; keys in the OS keychain. Modules and plugins have permissions, signatures, and sandboxes (§8.7).

### 14.2 Testing

| Area | Method |
|---|---|
| Format | Grammar and round‑trip tests on every sample, fuzzing, a backward‑compatibility corpus |
| Modules and plugins | Unit tests per package, the conformance kit (§8.4) |
| Vault and app | Workspace tests on an in‑memory vault (blank notes, autosave, rename, trash, Undo, quick notes, vault switches), setting and hotkey files, and app tests booting the real app in happy‑dom |
| The app in a browser | `app/web/e2e` (Playwright, the production build in Chromium): every Guide note in English and Chinese draws with no problem; every ribbon place with every sidebar place, the window and the theme card's picture; each built-in theme's colors in Light and Dark against references in `e2e/snapshot`; the theme editor (a built-in theme made yours by its first change and back with `Ctrl+Z`, one Light/Dark, delete and Undo, each surface its own color and in the Surface picture, the status bar for a theme, the language in Type, text size, the plugin off); Section tabs in their folder's color over a band; the language switched and back with no word left; `Ctrl+Z` across a note and Setting; modules that load on first use |
| On every push | The *Check* workflow: types, unit tests, the build, the main bundle's size, the app as one file, the browser tests |
| Engines | WebKit and Firefox, and phone sizes, checked by hand for every review's changes |
| Later | Visual snapshots in Light and Dark, performance benchmarks against §13 (a 10% regression fails), a device matrix for pen and transfer, end‑to‑end tests on desktop and mobile |

---

## 15. Risk

| # | Risk | Mitigation |
|---|---|---|
| 1 | **Scope:** every content type is years of work, for one person and AI, on and off | Small steps that each end usable; tests and this README as memory; the roadmap as a checklist |
| 2 | **Handwriting feel on iPad** (WebView latency) | Measure first, then a native wet‑ink overlay with the same algorithm |
| 3 | **Own renderers** (a full TeX/TikZ/chemfig clone is unrealistic) | Defined subsets; MathML for math layout, with a replaceable backend |
| 4 | **Engine differences** (MathML spacing, fonts, CSS, print) | Bundled fonts, a conservative CSS subset, tests on all three engines |
| 5 | **Bluetooth and networks without a server** (slow BLE, client isolation, firewalls, NAT) | BLE for small things, both‑direction dialing, hotspot guidance, LAN‑first; a relay later |
| 6 | **Same note on two devices** | Block‑level 3‑way merge, stroke union, never drop data, history to recover |
| 7 | **Web durability** (Safari evicts; only Chromium opens folders) | Vaults are folders; quick notes under a warning, with *Move to a folder* and *Download .zip*; `persist()` and backups next |
| 8 | **Tauri mobile maturity, App Store review, iOS memory** | A swappable platform layer, Capacitor as plan B; WebKit‑only code with a report button; virtualization and tiled ink |
| 9 | **Recognition, block editor text UX** (cross‑block selection, IMEs) | Off‑by‑default features; one editor per block with an IME test suite |
| 10 | **Format lock‑in, history growth** | A small `Oi 1` with versions and migrations; dedupe, compression, retention |

---

## 16. Decision log & open question

The decisions behind the design, by topic (from eight reviews; the history of each is in git):

| Topic | Decision |
|---|---|
| Product | Open source (MIT); a paid optional service (backup, sync, relay, verified registry) may come later. You + AI, no deadline, so small steps and this README as the source of truth |
| Platforms | The web app first (it is also the native shells' frontend), then desktop and iPad, then Android and iPhone. Hosted at ink.octaether.com on Vercel |
| Name, files | Octaether Ink (OI): notes `.oi`, bundles `.zip` (no custom compression), one `.oi/` folder. American spelling (*color*); singular labels everywhere; an acronym keeps its capitals (`HTML`) |
| Format | Python‑style indentation and PascalCase names. One place for a block's settings: braces before the colon; a header argument takes only the main setting (`Code: Python`, `Image: Cell.png`). Markdown's symbols are aliases that modules own, each switchable. Inline blocks are `{Name: text}` (no `$` math). Blocks hold blocks. IDs only where something links. The first format is `Format: Oi 1` |
| Data | A content‑addressed store in `.oi/` for files the app makes; your pictures in a visible `Attachment` folder. Ink as text, one stroke per line. Settings per vault, sent with transfers when you choose |
| Accounts and devices | No account. Other devices are reached by keeping the vault in a cloud folder now, and by a direct, temporary link between two devices later (QR pairing, no server; an iPad's handwriting showing on a laptop that types into the same note). An account‑based sync may come as a separate, optional service if sponsors carry it |
| Updates and versions | The cached app updates itself when nothing would be lost, and asks while you write. `1.Update.Fix`, raised with every commit |
| Vaults and files | A vault is a folder (*Create new vault*, *Open folder as vault*); browsers keep only **quick notes**, under a warning, movable into a folder or downloadable. The trash is `.oi/Trash` with Undo right after a delete; quick notes have none. A blank Untitled note is never kept. Switching vaults never flashes the start screen. The app opens from its cache at once and offers Reload |
| Look and app | Obsidian's look; the start screen is a centered column in the Swiss manner (large type, hairlines, square corners, one filled action), no longer VS Code's small top‑left lists, which read as unfinished on a note app. It shows nothing off before the actions. Layouts like OneNote's or Obsidian's are to come from themes, not from the app; a gold octahedron‑and‑nib logo on warm greys, no blue or purple; an accent color of your own. Tabs with their own history; files opened on their own; one note per module in the guide |
| Views and editing | Source, Edit, and Read. A block opens as its own source, header included, so its type changes in place. The caret lands exactly where you click, in every block. Selected text is deleted or replaced, never the block. `Ctrl+Z` works everywhere, renames included. Every key is rebindable, with macros |
| Blocks | Picked up by `Alt` + drag from anywhere (`⌃` and an always‑on `⋮⋮` were hard to use on small and nested blocks), with `Alt` + wheel or `Esc`, `Esc` for the block around and hold‑then‑drag on touch; the handle is a setting, off. Side drops make columns. The hover box sits where the editing outline goes, and the dashed outline skips a parent just as big as the block |
| Properties | An optional Property block of YAML's basic types (tags as pills); the `---` header is the app's (`Created`, `Id`, `Format`, `Layout`) |
| Layout | `Callout` replaced `Group`. Free placement is a generic **Board** (not `Canvas`, which looks plural), a module of its own with `Arrow`; `Arrange: Masonry` is the Pinterest wall. One bar of tools works on a Board block, a canvas, and pages: its first row never changes, its second shows only what the tool or the selection can do, and a module adds one button or a few (chemistry is one button), so there is never a board editor inside a window. A whole note can be a Board; an empty note offers Document, Masonry, Pages, or Canvas, and the ⋯ menu changes it |
| Ink | Strokes are readable text, one line each (`Tool Color Width: start, steps`), not a binary or SVG; the pen decides by where it lands (a Board, a block, a margin, the space between blocks); ink bound to a block is written right under it and follows its character (`At`), kept as the note's own change rather than a history step; PDFs and slides are a Board's background (`Paper: Page`), the ink in page points, exported back with pdf‑lib or as `.pptx` shapes; recognition goes through the AI you connected (*Convert*), not a model of ours |
| Chemistry | Own parsers from zero. `Chem` holds one structure in our dense syntax (chemfig stays for pasting LaTeX; no `Molecule` type); mechanisms are Boards with arrows between named atoms, lone pairs, and bonds. The drawing tool has Photoshop‑style groups, right click to undo the tool, right drag to pan, and touch. A Board without chemistry is edited without chemistry tools; a Masonry Board in the note. Arrow text has `At` and is dragged along, across, off, or onto arrows |
| Modules and plugins | Plugins extend modules (themes, actions, extensions). A module's parts are features with their own switch and needs (Chem's *Drawing on Boards* needs Board); modules declare `provide`/`use` for a later dependency view. Colors come from the **Palette** plugin: one menu, palettes with import, removable recent colors, and no color UI when it is off |
| AI | Bring your own model: the key is typed into the browser and requests go straight to the provider (Anthropic's Messages API; OpenAI's Responses API for OpenAI's own models in the chat, since its older chat API refuses tools with reasoning; the OpenAI chat shape for everyone else and for local models), so the site stays static, with no account, no proxy, and no cost to host. The key lives in browser storage only, never in settings, which travel with the vault. The AI answers in OI text that is previewed first and written only on Replace or Insert, as one undo step. What it knows comes from the modules (`guide` on each block type, loaded on first use), so new modules teach it by themselves. The price: `connect-src` now allows `https:` and localhost |
| AI chat | Claude Code's way in a note app: tools over the vault through the app (so open notes, links, undo, and the trash all behave as when you do it), three modes with Manual as the default, a diff before every change in Manual, and Undo after. Conversations are stored as the API sent them and only ever added to, which Claude's thinking needs. Memory is a note in `.oi/AI/`, like a CLAUDE.md for the vault. Modules are the AI's skills: one line each up front, the whole guide when the AI asks for it. The chat is a tab, like VS Code's |
| Tabs | A click shows a note here, a double‑click gives it a tab of its own, `Ctrl`+click and a middle‑click open it behind, as in a browser |
| Split panes | VS Code's editor groups: a layout of rows and columns, each pane with its tabs and its view. The pane with the focus has the one editor (the app's own parts move into it), so every command, key, and find works as before; the others draw their note live, read only. A note open twice is one model, watched once (closing one tab doesn't stop the other's saving) |
| Tags in tables | Choice and List became one Tag type: a cell is a comma list (names keep their spaces), typed like property tags. A Board shows a card in each of its tags' lanes and a drag changes only that tag |
| One tag rule | A tag is a name: commas separate, quotes only around one with a comma, the same in property lists, table cells, and both editors (`#word` stays the way to tag inside text). A tag of the same name is one tag everywhere, so its color is the vault's only (`Tag.Color` in `.oi/Setting.oi`); a column's old `TagColor` is read until a color is set. Managing tags lives where tags are found: `tag:` in search and the graph, each with *Rename everywhere* |
| AI layout | Claude Code's input: everything under the message field (nothing on top), so the chat fits a narrow pane beside the note; the connection is a setting's page, not part of the chat; the quick `Ctrl+J` panel stays for answers about a selection that go into the note, kept as a chat so either can go on |
| Plot kinds | A plot is a graph or a chart: they don't share axes, so a line of the other kind is listed with the reason and a one‑click move to a plot of its own, never silently dropped. A 2D line in a 3D graph lies on z = 0 (`Z` moves it) |
| Language | The English text is the key (`t('Cancel')`), so code reads as it did and a missing word shows in English; one file per language, loaded only when chosen; a test drives the app in each language and lists what is missing. Block types and properties are syntax and never translated. Changing the language restarts the app |
| Export | Markdown keeps what Markdown can say and makes pictures of the rest, so nothing is lost and nothing is fenced as unreadable code when a picture can be made; a vault `.zip` trusts nothing it reads |
| Themes | The app chooses (one list in *Appearance*); plugins and modules add themes. A theme is a whole design: a layout (Ribbon, Sidebar, Tab, Tree, Page) written as `data-oi-*` on `<html>` that CSS acts on, so the app's parts never change for a theme; shapes and fonts; and colors for Light and Dark with a separate Mode (Light, Dark, System of earlier settings read as Classic in that mode). All five designs are built; Classic stays the default until one is chosen. Yours live on the device and in `.oi/Theme/` (vault over device over built in), as theme files with a `Base`. A note's `Theme` changes its page only (block > note > app); the window keeps the app's |
| Motion | One curve for the app (`--oi-ease-out`, a spring for small things), 160–240 ms; a dragged tab is a ghost on pointer events (not the OS's drag), panes morph with view transitions where the browser has them; nothing moves when the device asks for less |
| Undo of settings | Settings keep a history of their own (a theme and its mode chosen together are one step; a color dragged is one step); `Ctrl+Z` takes back whichever is newer, the last setting or the note's last edit. A tag's or folder's color with a note open is a step of that note's history. In *Setting*, `Ctrl+Z` takes back settings; in the theme editor, the editor's own changes |
| AI and the app | The AI changes settings through the app's own `SettingAccess` (its own connection excluded) and may write only `.oi/Theme/` inside `.oi/`; a note it creates gets the app's header; a picture a model draws is kept beside the chat and never sent back as a picture (no API takes one from the assistant) |
| Tables | Rows as CSV in the note by default (readable, diffable); a table may instead show a `.csv`, `.tsv`, or an `.xlsx` sheet and edit it in place, the note keeping only the view. Excel files keep their styles: only changed cells are written. Tables of notes for database‑like use. Board, Gallery, and List layouts |
| Plot | Desmos‑like lines (one thing each, style in braces at the end), sliders written back on release, our own sampler; 3D in WebGL 2 now (surfaces, implicit surfaces, curves, points); interactive by default, the wheel zooms only after a click so notes still scroll; *Keep this view* writes the view |
| Calendar | Events are Event blocks inside the calendar by default; *Save as its own note* and both‑way conversion for Notion‑style event notes. Copies keep their name (no "(1)"). One day of a repeat asks this / following / all. `Alt` + drag copies inside the calendar |
| Room and references | Blocks don't break out of the margins unless set *Full width*; a note that is only a table or calendar fills the window. A table or calendar can live in a note of its own and be shown elsewhere with `From`, moved out or brought back from its ⋯ menu |
| Diagram → TikZ | The module is named for its syntax; `Diagram:` still reads, so old notes keep working. Its templates say *(TikZ)*, so they aren't taken for Plot |
| Block menu | Grouped under each module's name, entries indented; a search lists them all with the module at the right |
| Referencing a table | By its title only (`Data: Gym log`, then columns by name); the `^id.Column` form is gone, so there is one way. *Plot this table* writes it for you |
| Time zones | The picker shows offsets with cities (as asked), but each entry is a place, so daylight saving follows it; a typed `UTC+9` stays fixed |
| Editing a Plot | Three layers: the text (data), the stage (render), and a Desmos‑like panel (editing) whose every change is a text edit |
| Plot look | No raw code on screen: axes named after columns (and how they are combined), lines typeset, colors picked from a dot (a slice's or a bar's from the legend or a right‑click, `CategoryColor`); bars by value with a `Gradient` |
| Planned content | Handwriting on `Page` by default (never over reflowing text); PDFs as `Page` backgrounds; `Audio` core, synced replay later; recognition off by default; TikZ presets from geometry to circuits; `Deck` and `Board` for slides and canvases; Jupyter‑like code (JavaScript and Python first); a calendar Timeline and `.ics` |
| Sharing | No server needed: QR + LAN, Bluetooth, OS share; send or sync, your choice; collaboration (CRDT‑ready from the start) and a git‑like history tree; an open registry on GitHub, safe by permissions and sandbox |
| Fonts in a theme | A font file imported in the editor goes into the theme file (`FontFile:`, base64, written last), so a shared theme brings its fonts; registered with `FontFace` from bytes (no URL, so the CSP needs nothing new); up to 2 MB, and a theme too big for the browser's storage is kept in the vault instead |
| Corners by kind | Eight kinds (`Radius.Inline`, `Control`, `Highlight`, `Block`, `Card`, `Menu`, `Window`, `Tag`), each with where it shows, instead of Small and Large, which said nothing about what they changed; every corner in the app and its modules (about 260) uses one, so a theme reaches all of them. Circles, dots, and layout shapes (a Pill tab, the Dock) stay as they are. A block's `Radius` can name a kind |
| A wallpaper, and glass | A picture or a CSS gradient behind the window; the frame, page, cards, and blocks see-through over it, each on one scale. The frosting blurs the wallpaper itself, once, behind the whole window: a blur per part left the gaps between parts (a floating sidebar's margin) sharp and of another tone, and a filter on a part would trap a pop-up fixed inside it. A text shadow is drawn only when it has a size: one of none still showed its color at the letters' edges. A web page can't see the desktop behind the browser; real see-through windows wait for the desktop app. No video wallpaper: a Light and a Dark picture is the dynamic part, at no cost to battery |
| Liquid glass | Real refraction needs a backdrop filter through an SVG `feDisplacementMap`, which only Chromium draws, so it is a choice (`Glass.Style: Liquid`) that falls back to frosted. Each floating part's map is drawn once for its size on a canvas: the distance to its rounded edge, a squircle rim's slope, sides against the window's edge or another part left straight; red, green, and blue moved a little apart split the colors at the rim. Never the page: a lens over a tall, scrolling surface is drawn again on every frame of a scroll (measured: 28 ms a frame, 67 ms at worst, against 16.7 without). Frost is a layer per part, there only when it blurs, so a still part costs nothing. `glass.ts` loads only when wanted |
| Chinese in a theme's fonts | A theme's fonts have no Chinese characters, and what a browser picks by itself may be a thin old Song or another language's shapes. Applying a theme adds a Chinese font before each stack's last word: for each kind of text its own (`Font.Chinese.Body`, `Font.Chinese.Heading`, …, picked by its Chinese name), else one of the same kind; a stack that names its own is left alone. A block with a font of its own (`Font: Georgia`) gets the text's after it. Scripts are a list (`fontScriptList`): another (Japanese) is an entry there and a column in the editor |
| The app in files | `main.ts` had grown to 3,600 lines holding every feature. It now makes the parts and installs features from files of their own, each given one `AppContext` whose parts are getters (read when used, so the order they are made in doesn't matter) and each declaring what it gives the others as an interface. Not a framework: plain functions, so a feature is read top to bottom |
| One way back | Two histories stay (a note's lives with it; Setting's spans notes), but one place decides which `Ctrl+Z` takes, by which step is newer, and makes them again in reverse; tested without a page and in the browser |
| Where things are kept | The app asks `platform.ts`; plugins use the `Storage` extension, with secrets apart, so the desktop and phone apps change the place, not the plugins. A note another app changes reloads when you hadn't changed it (a step of its `Ctrl+Z`), and keeps yours with *Show theirs* when you had |
| Loading | A module's drawing code loads on first use and is fetched when idle; the registry draws again when it arrives, so nothing waits on a placeholder. The main bundle's limit (200 kB gzipped) is checked in CI, not by hand |
| Tests in the repository | The browser checks written for each review lived outside the repository and were lost; they are now Playwright tests run on every push, with each theme's colors as reference files, so a change that moves one color fails |
| No Customize | A button to copy the theme before you could change it made you choose a theme to make before you knew what you wanted. The editor now shows any theme as it is; looking makes nothing, and the first change makes your copy (one step of `Ctrl+Z`, which takes it away again). The status bar's items are part of a theme's layout (a calm theme can show none), and the language sits in the editor's Type part, beside the fonts for each writing system, so Appearance is the cards and the editor |
| Every action a step | A new note left blank went away by itself, but a new folder stayed, and `Ctrl+Z` after making either (or renaming a folder) took back something older. Now everything you do is a step of one of the two histories: a note's own (its edits, and its rename while it is in front) or the app's (settings, themes made, imported, edited, or deleted, keys and macros, modules switched on or off, and files: a note or folder made, anything renamed, moved, or deleted). `Ctrl+Z` closes a new note while it is blank, removes a new folder while it is empty, and puts a deleted file back; a delete's own Undo button and `Ctrl+Z` are the same step. A new folder left as it came (Escape, `Ctrl+Z` in its name, or clicked away from Untitled) goes, as a blank note does; once a new note is left, its making is no longer a step |
| Scrolling that stays | A part, page, or folder that got shorter while you were near its end pulled the view up, so what you were looking at moved. `scroll-hold.ts` keeps the length that went as empty space at the end (Setting's page, the file tree, the note), which goes as you scroll up into the content; code that goes somewhere on purpose (another page, note, or vault) says so (`scrollBoxTo`). The kept space is never the browser's scroll anchor (`overflow-anchor: none`), or a folder opened above it would pull the view down to it. A row of the file tree starts at its own indent, so its highlight stays inside its folder's guide line |
| The app as one file | To let someone try a version before it is deployed, `npm run single` builds the app with nothing loaded later (`codeSplitting: false`) and writes its script, styles, and icon into one HTML file (1.6 MB) that opens from a folder by double-click. A file page has no service worker (no offline copy, no update notice), keeps its settings in the browser's file pages, and opens folders as vaults only in Chrome and Edge; a browser test opens it from disk |
| A copy when dragging | Tabs had a copy under the pointer; tags, property rows, and the theme editor's status chips only dimmed. They now lift a copy too (`startDragGhost` in the SDK, for any module or plugin), drawn as the original was, a note's own theme included, set down on the drop line |
| Tabs as OneNote's sections | The Section tabs had a thin line of the folder's color; OneNote fills each tab with its section's color, the open one solid, over a band of that color under the row. White or near-black text on the open tab is picked in CSS from the color's lightness (`oklch(from …)`), so a light folder color stays readable |
| A new language without a restart | A restart drew every part again surely, but it lost the undo history, flashed, and forgot where Setting was. Now the translator of what is drawn keeps what it changed (its English), so another language translates it all again in place, a word drawn in the language before goes back to its English through that language's words, and the parts that write their own (the sidebar, the tabs, the status bar, the blocks, Setting) draw again. It is a step of `Ctrl+Z` like any other |
| One Light and Dark, one history | The theme editor's Light and Dark are Appearance's mode (one setting, one step). A choice made twice in a moment (Dark, then Light) is two steps; only a value dragged (a color, a number) joins into one. A theme deleted is a step too, and comes back in use, its editor open |
| Delete without asking | A theme deleted can come back (Undo in its note, or `Ctrl+Z`), so it goes at one press; asking first would only add a step |
| The theme in one place | A layer's color, transparency, and blur were in two parts (Color, Backdrop), and a floating sidebar quietly took the page's color. Now each layer is a row of the Surface part with all three, the sidebar and cards have colors of their own (`Color.Sidebar`, `Color.Card`), and no layout swaps colors. The editor stays in Appearance (the Theme plugin's page links there): one home, not two to keep apart. The two colors over every theme became the editor's *Start from one color*, kept as settings only for the fallback with the plugin off |
| One block's theme from its menu | The block menu's *Theme* writes `Theme:` in the block's braces (the property existed); the colors every block of a kind takes stay in the app's theme, opened from the same menu |
| Module colors on a picture | Each module draws a small sample of its block in its own tokens (`tokenSample`, parts marked `data-token`), so the editor shows which color is which and needs no knowledge of modules; a module without one gets a plain list |
| The guide in folders | Basic, Block, and Example under Welcome (alphabetical in the sidebar, so the basics come first); every note has *Try it* steps, then reference tables; a language mirrors the paths |
| Tokens first, CSS second | A theme's settings are safe to share, keep working after updates, and drive the editor, Light and Dark, a note's or a block's theme, and the AI; CSS can do anything but none of that. So themes stay settings, and CSS is a layer over them for the rest: in a theme's `CSS:` section or your snippets, made safe first (nothing loads from the web: a rule that loads only when it matches would tell a server what is on screen), in cascade layers after the app's so a plain selector wins, with safe mode for when it hides what you need |
| Names for CSS, kept | A theme's CSS that named the app's class names would break on any change to them. The app marks its parts (`data-oi-part`), each block that draws (`data-oi-block`, never a turned‑off module's stand‑in), and each simple property (`data-oi-property-kind`, as steady as the notes, since they hold those names); the list (Hook 1) is one source for the README, the AI, and a test |
| The app's picture off at first | A picture of the window shows file names and notes, and goes to the AI's provider. So it is a setting, off until you turn it on; in Manual mode each picture is shown and waits for Allow |
| Widths by kind, not by hand | Dragging columns to the same width is fiddly. Columns of the same kind share one width, a column is never narrower than its header's words, and a width is a step (Narrow, Normal, Wide) when you want one |
| Leaving a line is like Enter | A header typed in the Edit view became its block only on Enter, so leaving it saved escaped text (`\Table`), unlike the Source view. Now leaving a line that is just a header makes the block too, Backspace beside a block selects it rather than skipping it, and a property list that doesn't read is kept as typed rather than erased |
| One step for many notes | A table of notes or a calendar wrote into other notes with no way back. Every write through the note index joins the step of its moment (each file's content before and after), so one `Ctrl+Z` puts them all back |
| Math typing | Typing aids live in the editor, never the renderer: the note keeps standard TeX, or a symbol's character, which reads exactly as its command (a test draws every one both ways), so notes stay readable elsewhere and Markdown export writes the commands back. `\` (not `/`, which is division) opens the list. A word fires when finished (a space, Tab, or any other character), so `ppx` never cuts off `ppxy`; triggers that end in a sign (`//`), or start with one (`:e`, as LaTeX Suite's), fire at once; a row can take other triggers rather than copies of itself, written in its one trigger field after a space (a separate *Also* column read as a second, unexplained box). Shortcuts are a table by group with places written `{}` and `#`, not code (LaTeX Suite's JavaScript is hard to set up); built‑ins stay apart from yours, so an update adds new ones without touching yours. The groups are yours too: a built-in row taken away is kept as `Removed` under its trigger (so an update doesn't bring it back, and *Removed* puts it back), and your order of the groups is kept in the same setting as one-item entries (`[Physics]`), so a change to the groups and the rows it moves is one `Ctrl+Z`; the `\` list goes in that order |
| Limits | Where a big operator's limits go is typesetting, so the theme says it (four tokens: sums and integrals, in a block and in a sentence) and a setting can choose over it; then a block's `Limit:`, then a symbol's own `^^`/`__` |
| Theme and setup | A theme is the look, a setup is everything else; they stay apart so trying a theme never resets hotkeys or shortcuts, and sharing a theme never hands over a personal setup. One setup file carries both for moving to another device |
| Plot and TeX | One syntax for Math and Plot by teaching Plot to read TeX (Math stays standard for portability); `r` is polar only until a line reads it as a number |
| Plot's box | Dragging the edge never stretches what is drawn: the units stay, the range written in the block grows with the box. A ratio (`4:3`) and `Equal` share one property; `1:1:0.5` is a 3D box |
| Plot's dot | A click hides or shows the line, as in Desmos; color moved to a right‑click (or a long press), since a double‑click would make every click wait |
| Points and dots | The dot in the list is a control (the theme shapes it); a point is data, Round unless the theme or the line says Square, Cross, or Open, and a line of points' dot previews its shape |
| Tabs that stay drawn | Switching tabs threw every block away and drew it again. The last six notes now stay drawn while another is in front (their frames off the page, their blocks as they were), and only blocks that changed meanwhile draw again; a plot off the page doesn't redraw at a guessed width |
| Drawn as you scroll | A long note laid out and drew every block at once, again on each return and on each theme change. The app's own notes mark their root (`data-oi-lazy`, kept by the host through resets): top‑level blocks get `content-visibility: auto` (the browser skips laying out and painting those far off screen and remembers their size), except a Board, whose arrows measure the blocks on it; a plot draws when within 800 px of the box that scrolls the note, and a theme or width change while away waits for its return. A picture of a note (export, the AI's view) and printing draw everything first (`oi-draw-all`, `beforeprint`), and a note drawn off screen for a picture is not lazy |
| Reordering a plot's lines | A row drags by itself (5 px of movement, or a held finger on a touch screen, whose hold no longer starts the block mover there: `data-oi-own-drag`); `Alt` + drag on a row moves the line too, as everywhere Alt + drag moves the thing under it (the list keeps Alt: `data-oi-own-alt`; Alt + drag on the graph moves the whole plot: the note takes Alt + drag and Alt + the wheel before any block sees them, so no block has to give way to Alt itself and the view in a plot never moves with them). While a line moves, a copy of it follows the pointer and the row is lit; the note's outline of the whole block steps aside (`oi-inner-dragging` on the page's body, as `dragging` is for a block). Dropped between rows a line takes the indent of the row under it, so it goes into that row's folder or out of one; dropped on a folder's name it goes in at its end; a folder moves with its lines. The text is rewritten as one step. A line pulled past the plot's edge is handed to the note's block mover (`RenderContext.dragOut`: OI text, `Math: <its TeX>`, and what takes it out of the list), which drops it where any block drops and runs both in one undo step; the Plot module writes Math's text but uses none of its code, so neither needs the other (with Math off it shows as its text) |
| Typing math loads apart | The shortcut table, the catalog, and the typing helpers are `@octaether/module-math/typing`, imported only by what loads on first use (the editor's typing help, the shortcut page, Markdown export), so they stay out of the main bundle. Each row of the `\` list and of the shortcut page is drawn from its TeX (letters in its places, □ where you type), not described in TeX |
| One text editor (1.4) | Each kind of field had its own text input, so typing help was written per field (math typing special-cased plot lines) and a paragraph could not show its own Markdown while typed. Paragraphs and the Source view are now typed in CodeMirror 6 (state and view only: no language package, no history), loaded a moment after the start and kept behind the SDK's `TextField`, so modules and the edit session never import it and a native editor could replace it. The note stays the only history (CodeMirror's is off; `Ctrl+Z` goes to the note's, coalesced as typing was); a plain textarea is the fallback while it loads, where it can't, and with *Live preview* off (the unit tests run on it, the browser tests on the live one) |
| Live preview (1.4) | Obsidian's way: Markdown marks (`**`, `[`, `](url)`) are hidden until the caret touches the piece; inline blocks (`{Math: …}`) and pictures are drawn by the same code as the page and open as text in the line when the caret reaches them (the line may wrap), with a box above the line drawing the equation as it is typed; the `\` list opens below the caret, and with no room above the box hides while the list is open. Where the pieces are is read by `module-text/outline`, which follows the renderer's own rules, so what is drawn while typing is what the page draws. Bullets and to-do boxes stay drawn while you write after them; a heading's `#` shows while the caret is on its line |
| Edit as text (1.4) | `Ctrl+/` and *Edit as text* in the block menu open any block's own text in place with its drawing kept beside it, so the GUIs (a table's grid, a calendar) are conveniences over text that is always a key away. A block holding blocks (a column, a Board) opens with them, as its lines in the note, and what that text reads as takes its place when the editor closes (written then, not as you type, since its blocks' keys change) |
| Typing help as add-ons (1.4) | A field says what it is for (`data-oi-typing`: Math, Plot, Text, Note) and a module's `typing` add-on gets its keys and what is typed, through one `TypingField` whatever the field is (an input, a textarea, the live editor). Math typing moved from the app into the Math module that way, and reaches a table's Math and Text cells and the Source view's Math blocks with no special case in the app. Plot lines and a table's Text and Math cells type in the live editor too (`RenderContext.textField`); a calendar event's fields and property values are still plain inputs |
| Another app in the vault (1.5.4) | Claude Code editing notes in the vault folder while one is open showed "changed outside the app" again and again: the app's own saves came back through the folder watcher while a later save was under way. The vault now remembers what it wrote (the write under way too), a real change merges line by line with what you are typing, a save reads the file first so it never writes over one, and the one message left (same lines changed on both sides) replaces itself instead of stacking |
| A page that keeps still (1.5.4) | A block replaced (an outside change, an undo) made the host move every frame after it, which took the focus from the editor and moved the view; frames of blocks no longer there are now stepped over. A block scrolled into view is moved only as far as needed (never snapped to an edge when taller than the window). A tab comes back to the block at its top, held there while late blocks draw. Blocks far off screen keep `content-visibility` only where the browser has scroll anchoring (not Safari, where they made the page jump as they took their real size) |
| Lists as in Obsidian (1.5.4) | `Tab`/`Shift+Tab` anywhere in an item; `Backspace` after the mark removes the mark, then the level; numbers renumbered in the same step (`renumber`), a list made by `Tab` from 1; un-nesting from the middle takes the following items along so nothing reorders. The number's box no longer wraps `10.` onto two lines (it overflows to the left, as the drawn list does) |
| Text between blocks (1.5.4) | Between two blocks that aren't text there was no place to click. A line with **+** in the gap, only where a side isn't text and only while pointed at, keeps the page clean; a tap does it on touch (read from where the finger is: the browser moves a tap's click to a button nearby); `Shift+Enter` and the block menu for the keyboard. Left empty, the paragraph goes without leaving a blank line |
| Event notes (1.5.4) | The notes were a small plain textarea in the popover. They are the Event's blocks already, so they now show under the calendar, edited by the page's editor: they hold anything but a Calendar (one rule, no list to keep), and their links are the note's links, so the graph needs no switch. The Week and Day views' hours grow by their edge up to the whole day (`Height`, kept by the Calendar for itself: `ownHeight`). A click on an event first opened a card over the page as well as the panel: the card stayed put as the page scrolled and closed when you typed in the notes. One place now: the panel, its head being the details (each part its own picker, ⌃ to hide, as × read as delete), the page not moved by a click; the card is only for making an event and for events kept elsewhere |
| Tabs and places (1.5.4) | New tabs went right after the tab in front, so the last opened was nearest. They go as Chrome's do: after the tab they were opened from and after the ones opened from it before; a new note's last. A note left in a tab kept no place: Back, and the tab under a sidebar double-click (whose first click showed the note there), went to the top. Each history entry keeps where it was, by the block's place in the note (keys are made anew when a note is read again). Switching Source and Edit kept the pixels, which in a long note land at the other view's end: the line at the top and the block it is in are carried instead |
| Other | Fully international, WCAG 2.2 AA, a customizable keymap with presets, no encryption, the smallest possible core, PDF as the main export |

**Still open:** 10–20 real notes (LaTeX, chemfig, TikZJax, handwriting PDFs) would pin down the supported subsets.

---

## License

[MIT](LICENSE) © Octaether
