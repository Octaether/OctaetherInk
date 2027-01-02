// How the bar, the box around what is picked, and what is drawn over the page look.

/** What is pressed on the page whatever the tool: a button, a link, a box to tick. The pointer says so over it. */
export const pressSelector = 'button, a[href], summary, [role="button"], input[type="checkbox"], input[type="radio"]';

export const toolStyle = `
.oi-tool-bar { position: fixed; z-index: 45; display: flex; flex-direction: column; align-items: center; gap: 6px; width: max-content; max-width: calc(100vw - 16px); color: var(--oi-color-text); font: 13px/1 var(--oi-font-ui, var(--oi-font-body)); pointer-events: none; user-select: none; -webkit-user-select: none; }
.oi-tool-bar[hidden] { display: none; }
.oi-tool-row, .oi-tool-option { display: flex; align-items: center; gap: 2px; padding: 4px; max-width: 100%; box-sizing: border-box; position: relative; background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 12px); box-shadow: 0 8px 28px rgb(0 0 0 / 0.14); pointer-events: auto; touch-action: manipulation; }
.oi-tool-row, .oi-tool-option { flex-wrap: wrap; justify-content: center; }
.oi-tool-option { box-shadow: 0 4px 16px rgb(0 0 0 / 0.1); }
.oi-tool-option[hidden] { display: none; }
.oi-tool-bar button { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 32px; height: 32px; padding: 0 6px; border: 0; border-radius: var(--oi-radius-control, 8px); background: none; color: inherit; font: inherit; cursor: pointer; }
.oi-tool-option button { min-width: 28px; height: 28px; padding: 0 5px; }
.oi-tool-bar button:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-tool-bar button:focus-visible { outline: 2px solid var(--oi-color-accent); outline-offset: -2px; }
.oi-tool-bar button[aria-pressed="true"] { background: var(--oi-color-accent-soft, rgb(127 127 127 / 0.18)); color: var(--oi-color-accent); }
.oi-tool-bar .oi-tool-word { padding: 0 9px; white-space: nowrap; }
.oi-tool-gap { flex: none; width: 1px; height: 20px; margin: 0 4px; background: var(--oi-color-border); }
.oi-tool-gap:first-child, .oi-tool-gap:last-child { display: none; }
.oi-tool-bar button[aria-pressed="true"] .oi-tool-swatch { box-shadow: 0 0 0 2px var(--oi-color-background), 0 0 0 3.5px currentColor; }
.oi-tool-width { border-radius: 50%; corner-shape: round; background: currentColor; }
.oi-tool-hint { padding: 7px 10px; color: var(--oi-color-text-muted); }
.oi-tool-place { position: fixed; z-index: 46; padding: 5px 10px; translate: 10px 12px; pointer-events: none; border: 1.5px dashed var(--oi-color-accent); border-radius: var(--oi-radius-control, 6px); background: color-mix(in srgb, var(--oi-color-accent) 10%, var(--oi-color-background)); color: var(--oi-color-accent); font: 600 12px/1.2 var(--oi-font-ui, var(--oi-font-body)); white-space: nowrap; }
.oi-tool-place[hidden] { display: none; }
.oi-tool-empty { position: fixed; z-index: 4; transform: translateX(-50%); width: max-content; max-width: 80vw; color: var(--oi-color-text-muted); font: 14px/1.5 var(--oi-font-body); text-align: center; pointer-events: none; }
@media (max-width: 760px) { .oi-tool-row .oi-tool-gap { display: none; } }
.oi-tool-scroll, .oi-tool-end { display: contents; }
/* a phone: each row in one line, its tools scrolling; the grip, Undo, Redo, and Close stay in sight */
@media (max-width: 640px) {
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) :is(.oi-tool-row, .oi-tool-option) { flex-wrap: nowrap; justify-content: flex-start; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) :is(.oi-tool-scroll, .oi-tool-option) { overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-scroll { display: flex; flex: 1 1 auto; gap: 2px; min-width: 0; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-end { display: flex; flex: none; padding-left: 4px; border-left: 1px solid var(--oi-color-border); }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-option > * { flex: none; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-scroll button { min-width: 38px; height: 38px; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-end button { min-width: 34px; height: 38px; }
	.oi-tool-bar:is([data-dock="Bottom"], [data-dock="Top"]) .oi-tool-option button { min-width: 34px; height: 34px; }
	.oi-tool-scroll::-webkit-scrollbar, .oi-tool-option::-webkit-scrollbar { display: none; }
}
@media print { .oi-tool-bar, .oi-tool-box, .oi-tool-layer, .oi-tool-empty, .oi-tool-angle { display: none !important; } }
/* over the page: what is being drawn, lines where things line up */
.oi-tool-layer { position: fixed; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 43; color: var(--oi-color-text); }
.oi-tool-marquee { fill: color-mix(in srgb, var(--oi-color-accent) 8%, transparent); stroke: var(--oi-color-accent); stroke-width: 1.2; stroke-dasharray: 4 4; }
.oi-tool-guide { stroke: var(--oi-color-accent); stroke-width: 1; stroke-dasharray: 4 3; }
.oi-tool-align { fill: color-mix(in srgb, var(--oi-color-accent) 6%, transparent); stroke: color-mix(in srgb, var(--oi-color-accent) 60%, transparent); stroke-width: 1.25; }
.oi-tool-goal { fill: none; stroke: var(--oi-color-accent); stroke-width: 1.5; }
.oi-tool-spot { fill: var(--oi-color-background); stroke: var(--oi-color-accent); stroke-width: 1.5; }
.oi-tool-spot[data-taken] { fill: var(--oi-color-accent); stroke: var(--oi-color-background); }
.oi-tool-on-arrow { fill: var(--oi-color-accent); stroke: var(--oi-color-background); stroke-width: 1.5; }
.oi-tool-new { fill: color-mix(in srgb, var(--oi-color-accent) 8%, transparent); stroke: var(--oi-color-accent); stroke-width: 1.5; }
/* the box around what is picked: only its handles take presses */
.oi-tool-box { position: fixed; z-index: 42; box-sizing: border-box; border: 1.5px solid var(--oi-color-accent); border-radius: 4px; pointer-events: none; }
.oi-tool-box[hidden] { display: none; }
.oi-tool-box[data-kind="Arrow"] { border: 0; }
/* several picked: the box around them all is faint, and each one shows by itself */
html[data-oi-picked-many] .oi-tool-box { border: 1px dashed color-mix(in srgb, var(--oi-color-accent) 60%, transparent); }
html[data-oi-picked-many] .oi-frame[data-oi-picked]:not([data-oi-type="Arrow"]) { outline: 1.5px solid var(--oi-color-accent); outline-offset: 2px; border-radius: 2px; }
html[data-oi-picked-many] .oi-frame[data-oi-picked][data-oi-type="Arrow"] .oi-arrow-shape, html[data-oi-picked-many] [data-oi-picked-part] { filter: drop-shadow(0 0 1px var(--oi-color-accent)) drop-shadow(0 0 1.5px var(--oi-color-accent)); }
html[data-oi-tool-drag] .oi-tool-handle, html[data-oi-tool-drag] .oi-tool-connect { visibility: hidden; }
.oi-tool-handle, .oi-tool-connect { position: absolute; box-sizing: border-box; width: 11px; height: 11px; margin: -5.5px 0 0 -5.5px; background: var(--oi-color-background); border: 1.5px solid var(--oi-color-accent); border-radius: 3px; pointer-events: auto; touch-action: none; }
.oi-tool-handle::before, .oi-tool-connect::before { content: ""; position: absolute; inset: -6px; }
.oi-tool-handle.oi-tool-dot { position: fixed; border-radius: 50%; cursor: move; }
.oi-tool-handle[data-handle="Bend"] { background: var(--oi-color-accent); cursor: grab; }
.oi-tool-turn { display: inline-flex; align-items: center; justify-content: center; left: 50%; top: -42px; width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%; color: var(--oi-color-accent); box-shadow: 0 1px 4px rgb(0 0 0 / 0.18); cursor: grab; }
.oi-tool-turn:hover { background: var(--oi-color-accent); color: var(--oi-color-background); }
.oi-tool-box[data-below] .oi-tool-turn { top: calc(100% + 42px); }
.oi-tool-handle[data-handle="Radius"] { top: 0; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #f2b01e; border-color: var(--oi-color-background); box-shadow: 0 0 0 1px #b27c00; cursor: ew-resize; }
.oi-tool-angle { position: fixed; z-index: 48; padding: 4px 8px; border-radius: 6px; background: var(--oi-color-text); color: var(--oi-color-background); font: 600 12px/1 var(--oi-font-body); font-variant-numeric: tabular-nums; pointer-events: none; }
.oi-tool-handle[data-handle="NW"] { left: 0; top: 0; cursor: nwse-resize; }
.oi-tool-handle[data-handle="NE"] { left: 100%; top: 0; cursor: nesw-resize; }
.oi-tool-handle[data-handle="SW"] { left: 0; top: 100%; cursor: nesw-resize; }
.oi-tool-handle[data-handle="SE"] { left: 100%; top: 100%; cursor: nwse-resize; }
.oi-tool-handle[data-handle="W"], .oi-tool-handle[data-handle="E"] { top: 50%; width: 7px; height: 18px; margin: -9px 0 0 -4px; cursor: ew-resize; }
.oi-tool-handle[data-handle="W"] { left: 0; }
.oi-tool-handle[data-handle="E"] { left: 100%; }
.oi-tool-handle[data-handle="N"], .oi-tool-handle[data-handle="S"] { left: 50%; width: 18px; height: 7px; margin: -4px 0 0 -9px; cursor: ns-resize; }
.oi-tool-handle[data-handle="N"] { top: 0; }
.oi-tool-handle[data-handle="S"] { top: 100%; }
.oi-tool-connect { width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; border-color: color-mix(in srgb, var(--oi-color-accent) 55%, transparent); cursor: crosshair; }
.oi-tool-connect:hover { background: var(--oi-color-accent); border-color: var(--oi-color-accent); }
.oi-tool-connect[data-side="north"] { left: 50%; top: -18px; }
.oi-tool-connect[data-side="south"] { left: 50%; top: calc(100% + 18px); }
.oi-tool-connect[data-side="west"] { left: -18px; top: 50%; }
.oi-tool-connect[data-side="east"] { left: calc(100% + 18px); top: 50%; }
/* the page under a tool: text isn't selected by a drag, the pointer says what a press does */
html[data-oi-tool] .oi-board-area > .oi-frame:not([data-oi-entered], [data-oi-editing]) { user-select: none; -webkit-user-select: none; }
html[data-oi-tool="Select"] .oi-board-area > .oi-frame:not([data-oi-entered], [data-oi-editing], [data-oi-type="Arrow"], [data-oi-type="Ink"]) { cursor: default; }
html[data-oi-tool="Select"] .oi-board-area > .oi-frame[data-oi-picked] { cursor: move; touch-action: none; }
html[data-oi-space] :is([data-oi-canvas], [data-oi-pages]), html[data-oi-space] :is([data-oi-canvas], [data-oi-pages]) * { cursor: grab !important; }
html[data-oi-tool="Text"] :is(.oi-note, [data-oi-canvas], .oi-note *) { cursor: text !important; }
/* a note that is a Board: its page is paper, and Select points as anywhere else */
html[data-oi-tool="Select"] [data-oi-board-page] :is(.page, .oi-note.oi-board-area, .oi-board-pages, .oi-board-page) { cursor: default; }
/* the tool's own cursor over the page, between blocks too (the page there would be a text cursor) */
html:is([data-oi-tool="Shape"], [data-oi-tool="Arrow"], [data-oi-tool="Chem"]) :is(.page, .oi-board-area, [data-oi-canvas], .oi-note) { cursor: crosshair; touch-action: none; }
html:is([data-oi-tool="Shape"], [data-oi-tool="Arrow"], [data-oi-tool="Chem"]) .oi-note .oi-frame:not([data-oi-editing], [data-oi-editing] *) { cursor: crosshair !important; }
html[data-oi-tool]:not([data-oi-tool="Select"]) .oi-note.oi-note :is(${pressSelector}), html[data-oi-tool]:not([data-oi-tool="Select"]) .oi-note.oi-note :is(${pressSelector}) * { cursor: pointer !important; }
/* no piece of math or chemistry waits for a press: what is drawn goes to its whole block, which is outlined */
html[data-oi-tool]:not([data-oi-tool="Select"]) .oi-note, html[data-oi-tool="Select"] .oi-board-area > .oi-frame:not([data-oi-entered], [data-oi-editing]) { --oi-hover: transparent; }
html[data-oi-tool] .oi-frame[data-oi-arrow-held] > .oi-content { opacity: 0.25; }
html[data-oi-tool] .oi-frame[data-oi-entered] { outline: 1.5px solid var(--oi-color-accent); outline-offset: 4px; border-radius: 2px; }
html[data-oi-tool] .oi-board-edit { display: none !important; }
`;
