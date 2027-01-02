// The module's CSS, loaded with its code the first time one of its blocks shows (installStyle).

export const calendarStyle = `
.oi-calendar { position: relative; font-size: 0.9em; outline: none; user-select: none; -webkit-user-select: none; --oi-calendar-line: color-mix(in srgb, var(--oi-calendar-grid, var(--oi-color-border)) 75%, transparent); }
.oi-calendar-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px 0; }
/* a calendar taller than the window: its bar and the days' names stay at the top while you scroll through it (view.ts measures the bar); the all-day row goes with the hours, or it would cover them */
/* (over hours that scroll in a box of their own too: scrolled up, the page goes on where they end, wheel.ts, and uncovers the first ones) */
.oi-calendar-bar { position: sticky; top: 0; z-index: 5; background: var(--oi-color-background); }
/* at the calendar's end the days' names leave with it; the bar's margin is as high as they are, so it leaves with them, not after them with them sliding over it */
.oi-calendar-bar { margin-bottom: var(--oi-calendar-bar-hold, 4px); }
.oi-calendar-bar + * { margin-top: calc(4px - var(--oi-calendar-bar-hold, 4px)); }
.oi-calendar-week-head, .oi-calendar-month-head { position: sticky; top: var(--oi-calendar-bar-height, 0px); z-index: 4; }
/* a phone: the bar is rows high, so only the days' names stay */
/* (and two of them: the title and ⋯, then the views) */
@media (max-width: 640px) {
	.oi-calendar-bar > * { order: 2; }
	.oi-calendar-bar > :is([data-action="Today"], [data-action="Previous"], [data-action="Next"], .oi-calendar-title, [data-action="More"]) { order: 1; }
	.oi-calendar-bar > .oi-calendar-title { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.oi-calendar-bar > .oi-calendar-space { flex: 1 0 100%; height: 0; margin-top: -6px; }
	.oi-calendar-bar > .oi-calendar-segment-row { flex: 1 1 auto; }
	.oi-calendar-bar > .oi-calendar-segment-row > button { flex: 1 1 auto; padding-inline: 6px; }
	.oi-calendar-popover :is(input:not([type="checkbox"]), select, textarea) { font-size: 16px; }
}
@media (max-width: 640px) { .oi-calendar-bar { position: static; } .oi-calendar-week-head, .oi-calendar-month-head { top: 0; } }
.oi-calendar-title { font-weight: 600; font-size: 1.12em; margin-left: 4px; }
.oi-calendar-space { flex: 1; }
.oi-calendar-button { display: inline-flex; align-items: center; gap: 5px; font: inherit; font-size: 0.95em; padding: 4px 11px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); cursor: pointer; }
.oi-calendar-button:hover { background: var(--oi-color-surface2); }
.oi-calendar-button.primary { background: var(--oi-color-accent); border-color: var(--oi-color-accent); color: var(--oi-color-background); }
.oi-calendar-icon { display: inline-grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text); cursor: pointer; }
.oi-calendar-icon:hover { background: var(--oi-color-surface2); }
.oi-calendar-segment-row { display: inline-flex; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); overflow: hidden; }
.oi-calendar-segment { border: 0; background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 0.92em; padding: 4px 10px; cursor: pointer; }
.oi-calendar-segment + .oi-calendar-segment { border-left: 1px solid var(--oi-color-border); }
.oi-calendar-segment.active { background: var(--oi-color-accent-soft); color: var(--oi-color-text); }
.oi-calendar-event { position: relative; box-sizing: border-box; overflow: hidden; border-radius: var(--oi-radius-inline, 4px); padding: 2px 6px; font-size: 0.88em; line-height: 1.3; cursor: pointer; color: var(--oi-color-text); background: color-mix(in srgb, var(--oi-calendar-color) 20%, var(--oi-color-background)); border-left: 3px solid var(--oi-calendar-color); }
.oi-calendar-event:hover { background: color-mix(in srgb, var(--oi-calendar-color) 30%, var(--oi-color-background)); }
.oi-calendar-selected { box-shadow: 0 0 0 2px var(--oi-calendar-color); }
.oi-calendar-preview { opacity: 0.75; box-shadow: 0 4px 14px color-mix(in srgb, #000 22%, transparent); z-index: 3; }
.oi-calendar-allday-event { background: color-mix(in srgb, var(--oi-calendar-color) 32%, var(--oi-color-background)); }
.oi-calendar-event-title { display: flex; align-items: baseline; gap: 4px; white-space: nowrap; overflow: hidden; }
.oi-calendar-name { overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
.oi-calendar-time { color: var(--oi-color-text-muted); font-variant-numeric: tabular-nums; flex: none; }
.oi-calendar-mark { display: inline-grid; align-self: center; color: var(--oi-color-text-muted); flex: none; }
.oi-calendar-sub { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.92em; }
.oi-calendar-place { color: var(--oi-color-text-muted); }
.oi-calendar-sub .oi-calendar-time + .oi-calendar-place::before { content: ' · '; }
.oi-calendar-resize { position: absolute; left: 0; right: 0; bottom: 0; height: 7px; cursor: ns-resize; }
.oi-read-only .oi-calendar-resize { display: none; }
.oi-calendar-week { border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); overflow: hidden; overflow: clip; }
.oi-calendar-week-head, .oi-calendar-allday { display: grid; grid-template-columns: 52px repeat(var(--oi-calendar-days), 1fr); }
.oi-calendar-week-head { border-bottom: 1px solid var(--oi-color-border); background: var(--oi-calendar-head, var(--oi-color-surface1)); }
.oi-calendar-day-head { display: flex; flex-direction: column; align-items: center; padding: 5px 0; cursor: pointer; }
.oi-calendar-day-head:hover .oi-calendar-date { background: var(--oi-color-surface2); }
.oi-calendar-weekday { font-size: 0.8em; color: var(--oi-color-text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.oi-calendar-date { display: inline-grid; place-items: center; min-width: 28px; height: 28px; border-radius: 50%; corner-shape: round; font-size: 1.1em; font-weight: 600; font-variant-numeric: tabular-nums; }
.oi-calendar-today .oi-calendar-date, .oi-calendar-cell.oi-calendar-today .oi-calendar-cell-date { background: var(--oi-calendar-today, var(--oi-color-accent)); color: var(--oi-color-background); }
.oi-calendar-allday { border-bottom: 1px solid var(--oi-color-border); min-height: 30px; }
.oi-calendar-allday-label { font-size: 0.75em; color: var(--oi-color-text-muted); display: flex; align-items: center; justify-content: flex-end; padding-right: 6px; }
.oi-calendar-allday-lane { grid-column: 2 / -1; display: grid; grid-template-columns: repeat(var(--oi-calendar-days), 1fr); grid-template-rows: repeat(var(--oi-calendar-allday-row, 1), auto) 6px; gap: 2px 0; padding: 3px 0 0; position: relative; }
.oi-calendar-allday-cell { border-left: 1px solid var(--oi-calendar-line); cursor: cell; }
.oi-calendar-allday-lane .oi-calendar-event { margin: 0 2px; z-index: 1; align-self: start; padding: 4px 8px; font-size: 0.95em; }
/* as tall as its own name needs, up to two lines */
.oi-calendar-allday-lane .oi-calendar-event-title { white-space: normal; }
.oi-calendar-allday-lane .oi-calendar-name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.page.wide .oi-calendar-scroll { max-height: calc(100vh - 230px); }
.page.wide .oi-calendar-cell { min-height: 120px; }
.oi-calendar-scroll { max-height: min(68vh, 560px); overflow-y: auto; }
/* the bottom edge, dragged to make the hours taller (to the whole day: the page scrolls then); big enough for a finger */
.oi-calendar-edge { position: relative; height: 12px; margin-top: -6px; cursor: ns-resize; touch-action: none; z-index: 3; }
.oi-calendar-edge::after { content: ''; position: absolute; left: 50%; top: 4px; width: 36px; height: 4px; margin-left: -18px; border-radius: 2px; background: var(--oi-color-border); opacity: 0; transition: opacity 0.15s; }
.oi-calendar-week:hover .oi-calendar-edge::after, .oi-calendar-edge:active::after { opacity: 1; }
@media (pointer: coarse) { .oi-calendar-edge { height: 18px; margin-top: -2px; } .oi-calendar-edge::after { top: 7px; opacity: 1; } }
.oi-calendar-grid { position: relative; display: grid; grid-template-columns: 52px 1fr; }
.oi-calendar-hour-list { position: relative; }
.oi-calendar-hour { position: absolute; right: 6px; transform: translateY(-50%); font-size: 0.75em; color: var(--oi-color-text-muted); font-variant-numeric: tabular-nums; }
.oi-calendar-column-list { display: grid; grid-template-columns: repeat(var(--oi-calendar-days), 1fr); background-image: linear-gradient(to bottom, var(--oi-calendar-line) 1px, transparent 1px); background-size: 100% var(--oi-calendar-hour); }
.oi-calendar-column { position: relative; border-left: 1px solid var(--oi-calendar-line); cursor: cell; }
.oi-calendar-column.oi-calendar-today { background: color-mix(in srgb, var(--oi-color-accent) 5%, transparent); }
.oi-read-only .oi-calendar-column, .oi-read-only .oi-calendar-allday-cell { cursor: default; }
.oi-calendar-column .oi-calendar-event { position: absolute; }
.oi-calendar-now { position: absolute; left: 0; right: 0; height: 2px; background: var(--oi-calendar-now, var(--oi-color-danger)); z-index: 2; pointer-events: none; }
.oi-calendar-now::before { content: ''; position: absolute; left: -5px; top: -4px; width: 10px; height: 10px; border-radius: 50%; corner-shape: round; background: var(--oi-calendar-now, var(--oi-color-danger)); }
.oi-calendar-month { border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); overflow: hidden; overflow: clip; }
.oi-calendar-month-head, .oi-calendar-month-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.oi-calendar-month-head { background: var(--oi-color-surface1); border-bottom: 1px solid var(--oi-color-border); }
.oi-calendar-month-weekday { padding: 5px 8px; font-size: 0.8em; color: var(--oi-color-text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.oi-calendar-cell { min-height: 96px; padding: 3px 3px 5px; border-right: 1px solid var(--oi-calendar-line); border-bottom: 1px solid var(--oi-calendar-line); display: flex; flex-direction: column; gap: 2px; cursor: cell; min-width: 0; }
.oi-calendar-cell:nth-child(7n) { border-right: 0; }
.oi-calendar-other { background: color-mix(in srgb, var(--oi-calendar-other-month, var(--oi-color-surface1)) 60%, transparent); }
/* Saturday and Sunday: a tint laid over the day (none unless a theme gives one) */
.oi-calendar-weekend { box-shadow: inset 0 0 0 999px var(--oi-calendar-weekend, transparent); }
.oi-calendar-other .oi-calendar-cell-date { color: var(--oi-color-text-muted); }
.oi-calendar-cell-date { align-self: flex-start; border: 0; background: none; font: inherit; font-size: 0.9em; font-weight: 600; color: var(--oi-color-text); min-width: 24px; height: 24px; padding: 0 5px; border-radius: 12px; cursor: pointer; font-variant-numeric: tabular-nums; }
.oi-calendar-cell-date:hover { background: var(--oi-color-surface2); }
.oi-calendar-more { align-self: flex-start; border: 0; background: none; font: inherit; font-size: 0.8em; color: var(--oi-color-text-muted); cursor: pointer; padding: 1px 6px; border-radius: var(--oi-radius-inline, 4px); }
.oi-calendar-more:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-calendar-agenda { display: flex; flex-direction: column; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); overflow: hidden; }
.oi-calendar-agenda-day { display: grid; grid-template-columns: 7em 1fr; gap: 10px; padding: 8px 10px; border-bottom: 1px solid var(--oi-calendar-line); }
.oi-calendar-agenda-day:last-child { border-bottom: 0; }
.oi-calendar-agenda-date { display: flex; align-items: baseline; gap: 6px; border: 0; background: none; font: inherit; color: var(--oi-color-text); cursor: pointer; text-align: left; padding: 0; }
.oi-calendar-agenda-date b { font-size: 1.4em; font-variant-numeric: tabular-nums; }
.oi-calendar-agenda-date span { color: var(--oi-color-text-muted); font-size: 0.85em; }
.oi-calendar-agenda-day.oi-calendar-today .oi-calendar-agenda-date b { color: var(--oi-color-accent); }
.oi-calendar-agenda-list { display: flex; flex-direction: column; gap: 4px; }
.oi-calendar-agenda .oi-calendar-event { font-size: 0.95em; padding: 4px 8px; }
.oi-calendar-empty { margin: 0; padding: 18px; color: var(--oi-color-text-muted); text-align: center; }
.oi-calendar-own-text { margin: 0 18px 12px; padding: 8px 10px; font: 0.85em/1.5 var(--oi-font-code); white-space: pre-wrap; background: var(--oi-color-surface1); border-radius: var(--oi-radius-inline, 4px); }
.oi-calendar-message { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); padding: 6px 12px; border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-text); color: var(--oi-color-background); font-size: 0.9em; z-index: 4; pointer-events: none; }
.oi-calendar-held { outline: 2px solid var(--oi-color-accent); outline-offset: 1px; }
.oi-calendar-popover { position: fixed; z-index: 60; width: min(23em, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto; box-sizing: border-box; padding: 12px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 14px 40px color-mix(in srgb, #000 22%, transparent); font-family: var(--oi-font-body); font-size: 14px; }
/* one part of an open event (its head's picker): the rest of the form is there, out of sight */
.oi-calendar-popover[data-only] { width: auto; min-width: 15em; max-width: min(24em, calc(100vw - 16px)); }
.oi-calendar-off { display: none !important; }
/* the open event's head, on its panel under the calendar */
.oi-event-head { margin-bottom: 0.6em; padding: 6px 4px 8px 10px; border-left: 3px solid var(--oi-calendar-color, var(--oi-color-accent)); border-radius: var(--oi-radius-inline, 4px); background: color-mix(in srgb, var(--oi-calendar-color, var(--oi-color-accent)) 9%, var(--oi-color-background)); }
.oi-event-head-row { display: flex; align-items: center; gap: 4px; }
.oi-event-dot { flex: none; width: 14px; height: 14px; margin: 0 4px 0 2px; padding: 0; border: 0; border-radius: 50%; background: var(--oi-calendar-color, var(--oi-color-accent)); cursor: pointer; }
.oi-event-dot:hover:not(:disabled) { box-shadow: 0 0 0 3px color-mix(in srgb, var(--oi-calendar-color, var(--oi-color-accent)) 30%, transparent); }
.oi-event-name { flex: 1; min-width: 0; padding: 2px 6px; border: 0; border-radius: var(--oi-radius-control, 6px); background: transparent; color: var(--oi-color-text); font: inherit; font-size: 1.15em; font-weight: 600; }
.oi-event-name:hover:not(:read-only) { background: color-mix(in srgb, var(--oi-color-text) 6%, transparent); }
.oi-event-name:focus { outline: 2px solid var(--oi-color-accent-soft); background: var(--oi-color-background); }
.oi-event-icon { flex: none; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); cursor: pointer; }
.oi-event-icon:hover:not(:disabled) { background: color-mix(in srgb, var(--oi-color-text) 8%, transparent); color: var(--oi-color-text); }
.oi-event-icon:disabled { display: none; }
.oi-event-chip-row { display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 2px 0 0 18px; }
.oi-event-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 2px 8px; border: 0; border-radius: 999px; background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 0.9em; cursor: pointer; }
.oi-event-chip:hover:not(:disabled) { background: color-mix(in srgb, var(--oi-color-text) 8%, transparent); color: var(--oi-color-text); }
.oi-event-chip.empty { opacity: 0.55; }
.oi-event-chip:disabled { cursor: default; }
.oi-event-write { margin: 4px 0 0 18px; padding: 4px 8px; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 0.9em; cursor: text; }
.oi-event-write:hover { background: color-mix(in srgb, var(--oi-color-text) 6%, transparent); color: var(--oi-color-text); }
.oi-event-write[hidden] { display: none; }
@media (pointer: coarse) { .oi-event-icon { width: 40px; height: 40px; } .oi-event-chip { min-height: 36px; } .oi-event-dot { width: 18px; height: 18px; } }
/* the open event's notes are below the window: a tag at its bottom edge goes there */
.oi-event-tag { position: fixed; bottom: 18px; z-index: 50; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; max-width: 70vw; padding: 7px 14px; border: 1px solid var(--oi-color-border); border-radius: 999px; background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 6px 22px color-mix(in srgb, #000 18%, transparent); font: 500 13px/1.2 var(--oi-font-ui, system-ui, sans-serif); cursor: pointer; }
.oi-event-tag span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oi-event-tag:hover { border-color: var(--oi-color-accent); }
.oi-calendar-form { display: flex; flex-direction: column; gap: 8px; }
.oi-calendar-form input:not([type="checkbox"]), .oi-calendar-form select, .oi-calendar-form textarea { font: inherit; padding: 4px 7px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); min-width: 0; }
.oi-calendar-form textarea { resize: vertical; font-family: var(--oi-font-body); }
.oi-calendar-form input:focus, .oi-calendar-form select:focus, .oi-calendar-form textarea:focus { outline: 2px solid var(--oi-color-accent-soft); border-color: var(--oi-color-accent); }
.oi-calendar-name-input { font-size: 1.15em !important; font-weight: 600; border: 0 !important; border-bottom: 1px solid var(--oi-color-border) !important; border-radius: 0 !important; padding: 4px 2px !important; }
.oi-calendar-form-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.oi-calendar-form-row[hidden], .oi-calendar-end-field[hidden], .oi-calendar-form [hidden] { display: none !important; }
.oi-calendar-end-field { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.oi-calendar-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.oi-calendar-check input, .oi-calendar-weekday-toggle input { accent-color: var(--oi-color-accent); }
.oi-calendar-custom input[type="number"] { width: 4em; }
.oi-calendar-weekday-row { display: inline-flex; gap: 2px; }
.oi-calendar-weekday-toggle { display: inline-flex; align-items: center; gap: 2px; font-size: 0.85em; padding: 2px 4px; border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); cursor: pointer; }
.oi-calendar-label { color: var(--oi-color-text-muted); font-size: 0.9em; }
.oi-calendar-chip { display: inline-flex; align-items: center; gap: 3px; padding: 1px 4px 1px 8px; border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-surface2); font-size: 0.85em; }
.oi-calendar-chip button { display: grid; place-items: center; width: 18px; height: 18px; border: 0; border-radius: 50%; corner-shape: round; background: none; color: var(--oi-color-text-muted); cursor: pointer; }
.oi-calendar-chip button:hover { background: var(--oi-color-surface3); color: var(--oi-color-text); }
.oi-calendar-chip-button { font: inherit; font-size: 0.85em; padding: 2px 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-surface1); color: var(--oi-color-text); cursor: pointer; }
.oi-calendar-chip-button:hover { background: var(--oi-color-surface2); }
.oi-calendar-swatch { width: 20px; height: 20px; border-radius: 50%; corner-shape: round; border: 1px solid var(--oi-color-border); background: var(--oi-calendar-color); cursor: pointer; padding: 0; }
.oi-calendar-swatch[data-color=""] { background: linear-gradient(135deg, transparent 45%, var(--oi-color-text-muted) 45%, var(--oi-color-text-muted) 55%, transparent 55%); }
.oi-calendar-swatch.active { box-shadow: 0 0 0 2px var(--oi-color-background), 0 0 0 4px var(--oi-color-accent); }
.oi-calendar-note { margin: 0; font-size: 0.85em; color: var(--oi-color-text-muted); }
.oi-calendar-form-action { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.oi-calendar-source { padding: 2px 0 8px; }
`;
