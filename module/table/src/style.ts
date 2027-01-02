// The module's CSS, loaded with its code the first time one of its blocks shows (installStyle).

const hueList = ['#b8860b', '#c0643c', '#7a8a35', '#3d8a7a', '#b5546a', '#a08a5a', '#5f8a5f', '#8a5a3c'];

export const tableStyle = `
.oi-table { position: relative; font-size: 0.92em; outline: none; }
.oi-table-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; min-height: 28px; }
.oi-table-title { border: 0; background: none; color: var(--oi-color-text); font: inherit; font-size: 1.1em; font-weight: 650; padding: 2px 6px 2px 2px; margin-right: 4px; border-radius: var(--oi-radius-control, 6px); cursor: text; }
.oi-table-title:hover:not([disabled]) { background: var(--oi-color-surface2); }
.oi-table-title-empty { color: var(--oi-color-text-muted); font-weight: 400; font-size: 0.92em; }
.oi-table-title[disabled] { cursor: default; }
.oi-table-segment-row { display: inline-flex; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); overflow: hidden; }
.oi-table-segment { border: 0; background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 0.88em; padding: 3px 9px; cursor: pointer; }
.oi-table-segment + .oi-table-segment { border-left: 1px solid var(--oi-color-border); }
.oi-table-segment.active { background: var(--oi-color-accent-soft); color: var(--oi-color-text); }
.oi-table-segment:hover:not(.active) { background: var(--oi-color-surface2); }
.oi-table-chip { display: inline-flex; align-items: center; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-surface1); font-size: 0.85em; max-width: 22em; }
.oi-table-chip-text { border: 0; background: none; color: inherit; font: inherit; padding: 2px 4px 2px 9px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oi-table-chip-source { padding: 2px 9px; color: var(--oi-color-text-muted); }
.oi-table-chip-remove { display: grid; place-items: center; width: 20px; height: 20px; border: 0; background: none; color: var(--oi-color-text-muted); border-radius: 50%; corner-shape: round; cursor: pointer; margin-right: 2px; }
/* the filter typed in its chip; what doesn't read is said beside it */
.oi-table-chip-editing { padding-left: 9px; gap: 4px; max-width: none; border-color: var(--oi-color-accent); }
.oi-table-chip-label { color: var(--oi-color-text-muted); }
.oi-table-chip-input { min-width: 12ch; max-width: 60ch; padding: 3px 9px 3px 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-family: var(--oi-font-code); font-size: 0.95em; }
.oi-table-chip-editing:has([aria-invalid]) { border-color: var(--oi-color-danger, #c0392b); }
.oi-table-chip-problem { font-size: 0.8em; color: var(--oi-color-danger, #c0392b); }
.oi-table-chip-problem:empty { display: none; }
/* cells dragged out of the table (Alt + drag): a copy of them follows the pointer */
.oi-table-cell-ghost-grid { border-collapse: collapse; background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); box-shadow: 0 8px 24px color-mix(in srgb, #000 16%, transparent); }
.oi-table-cell-ghost-grid td { cursor: grabbing; }
/* a column dragged: lifted, one line where it goes */
.oi-table-scroll { position: relative; }
.oi-table-column-lifted { opacity: 0.4; }
.oi-table-column-drop { position: absolute; z-index: 4; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--oi-color-accent); pointer-events: none; }
.oi-table-chip-remove:hover { background: var(--oi-color-surface3); color: var(--oi-color-text); }
.oi-table-bar-space { flex: 1; }
.oi-table-search { width: 9em; font: inherit; font-size: 0.88em; padding: 3px 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); }
.oi-table-search:focus { width: 13em; outline: 2px solid var(--oi-color-accent-soft); }
.oi-table-button { font: inherit; font-size: 0.88em; padding: 3px 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-surface1); color: var(--oi-color-text); cursor: pointer; }
.oi-table-button:hover, .oi-table-button.active { background: var(--oi-color-surface2); }
.oi-table-button.primary { background: var(--oi-color-accent); border-color: var(--oi-color-accent); color: var(--oi-color-background); }
.oi-table-icon { display: inline-grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); cursor: pointer; }
.oi-table-icon:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-table-ask { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 6px; padding: 6px 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); background: var(--oi-color-surface1); }
.oi-table-ask label { color: var(--oi-color-text-muted); font-size: 0.88em; }
.oi-table-ask input { flex: 1; min-width: 10em; font: inherit; font-family: var(--oi-font-code); font-size: 0.88em; padding: 3px 7px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); }
.oi-table-scroll { overflow-x: auto; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); }
.oi-table-grid { border-collapse: separate; border-spacing: 0; width: 100%; min-width: max-content; }
.oi-table-grid th, .oi-table-grid td { border-bottom: 1px solid var(--oi-table-border, var(--oi-color-border)); border-right: 1px solid color-mix(in srgb, var(--oi-table-border, var(--oi-color-border)) 60%, transparent); padding: 0; text-align: left; vertical-align: middle; height: 30px; }
.oi-table-grid th { background: var(--oi-table-header-background); color: var(--oi-table-header-text, inherit); font-weight: 600; position: sticky; top: 0; z-index: 1; }
.oi-table-grid tbody tr:nth-child(even) td { background: var(--oi-table-stripe, transparent); }
.oi-table-grid td { padding: 4px 9px; min-width: 5em; max-width: 26em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: default; }
/* text wraps at the column's width instead of being cut; a drawn cell (math, a structure) takes the height it needs */
.oi-table-grid td:is([data-type="Text"], [data-type="Plain"]) { white-space: normal; overflow-wrap: break-word; }
.oi-table-grid td:has(.oi-table-rich) { white-space: normal; overflow: visible; text-overflow: clip; }
.oi-table-rich { display: inline; line-height: 1.5; }
.oi-table-rich .oi-chem-inline { font-size: 1em; }
.oi-table-grid td[data-type="Number"], .oi-table-grid td[data-type="Formula"] { text-align: right; font-variant-numeric: tabular-nums; }
.oi-table-grid th[data-type="Number"] .oi-table-head { justify-content: flex-end; }
.oi-table-grid tbody tr:last-child td { border-bottom: 0; }
.oi-table-grid tfoot td { border-top: 1px solid var(--oi-color-border); border-bottom: 0; background: var(--oi-table-footer, transparent); }
/* the row under the pointer: laid over the stripe, not instead of it */
.oi-table-grid tbody tr:hover td { box-shadow: inset 0 0 0 999px var(--oi-table-hover, transparent); }
.oi-table-head { display: flex; align-items: center; gap: 5px; width: 100%; border: 0; background: none; color: inherit; font: inherit; padding: 5px 9px; cursor: pointer; white-space: nowrap; }
.oi-table-head:hover { background: var(--oi-color-surface2); }
.oi-table-type { display: inline-grid; color: var(--oi-color-text-muted); }
.oi-table-sort { color: var(--oi-color-accent); }
.oi-table-handle { width: 22px; min-width: 22px !important; padding: 0 !important; border-right: 0 !important; text-align: center !important; }
.oi-table-row-handle { display: grid; place-items: center; width: 22px; height: 26px; border: 0; background: none; color: var(--oi-color-text-muted); opacity: 0; cursor: grab; }
tr:hover .oi-table-row-handle, .oi-table-row-handle:focus-visible { opacity: 0.8; }
@media (hover: none) { .oi-table-row-handle { opacity: 0.5; } }
.oi-table-add-column { width: 32px; min-width: 32px !important; text-align: center !important; padding: 0 !important; }
/* picked cells: over the stripes and the row pointed at */
.oi-table-selected, .oi-table-grid tbody tr td.oi-table-selected { background: var(--oi-table-selected, color-mix(in srgb, var(--oi-color-accent) 12%, transparent)); }
/* a cell typed in: plain paper under what is typed (its chips, its text), not the picked tint */
.oi-table-grid tbody tr td.oi-table-selected.oi-table-editing, .oi-table-grid tbody tr:hover td.oi-table-selected.oi-table-editing { background: var(--oi-color-background); }
.oi-table-active, .oi-table-grid tbody tr:hover td.oi-table-active { box-shadow: inset 0 0 0 2px var(--oi-color-accent); }
/* several picked: one outline around them, its edges on the cells along it; the cell typed into stays untinted */
.oi-table-many .oi-table-grid tbody tr td.oi-table-selected, .oi-table-many .oi-table-grid tbody tr:hover td.oi-table-selected {
	box-shadow: inset 0 var(--oi-edge-top, 0px) 0 0 var(--oi-color-accent), inset 0 calc(-1 * var(--oi-edge-bottom, 0px)) 0 0 var(--oi-color-accent), inset var(--oi-edge-left, 0px) 0 0 0 var(--oi-color-accent), inset calc(-1 * var(--oi-edge-right, 0px)) 0 0 0 var(--oi-color-accent);
}
.oi-table-edge-top { --oi-edge-top: 2px; }
.oi-table-edge-bottom { --oi-edge-bottom: 2px; }
.oi-table-edge-left { --oi-edge-left: 2px; }
.oi-table-edge-right { --oi-edge-right: 2px; }
.oi-table-many .oi-table-grid tbody tr td.oi-table-active { background: var(--oi-color-background); }
/* whole rows or columns picked: their handles and headers lit with them */
.oi-table-grid tr.oi-table-line-selected .oi-table-row-handle { opacity: 1; color: var(--oi-color-accent); background: color-mix(in srgb, var(--oi-color-accent) 16%, transparent); }
.oi-table-grid th.oi-table-line-selected { background: color-mix(in srgb, var(--oi-color-accent) 16%, transparent); }
.oi-table-grid th.oi-table-line-selected .oi-table-head { color: var(--oi-color-accent); }
/* the one cell picked: a click in it types there (a first click only picks it, as in a spreadsheet) */
.oi-table-grid td.oi-table-active[data-oi-text] { cursor: text; }
/* a cell typed in: its editor laid over it, so the column keeps its width and the row its height (text that grows covers the rows below) */
.oi-table-grid td:has(> .oi-table-cell-editor) { position: relative; overflow: visible; }
.oi-table-cell-ghost { visibility: hidden; }
.oi-table-cell-editor { position: absolute; z-index: 3; left: 0; top: 0; width: 100%; min-height: 100%; box-sizing: border-box; display: flex; align-items: center; background: var(--oi-color-background); box-shadow: inset 0 0 0 2px var(--oi-color-accent); }
.oi-table-cell-editor > .oi-table-cell-field { flex: 1; min-width: 0; padding: 4px 9px; box-sizing: border-box; font: inherit; color: inherit; white-space: normal; }
.oi-table-cell-editor > input { flex: 1; min-width: 0; width: 100%; height: 100%; min-height: 28px; box-sizing: border-box; border: 0; outline: 0; padding: 4px 9px; font: inherit; text-align: inherit; background: transparent; color: inherit; }
/* a date cell typed in: a calendar button at its right, and the month it opens (date-popup.ts) */
.oi-table-cell-editor:has(> .oi-table-date-pick) > .oi-table-cell-field { padding-right: 30px; }
.oi-table-date-pick { position: absolute; right: 3px; top: 50%; transform: translateY(-50%); }
.oi-table-calendar { position: fixed; z-index: 60; width: 16.5em; box-sizing: border-box; padding: 8px; background: var(--oi-color-background); color: var(--oi-color-text); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); box-shadow: 0 10px 30px color-mix(in srgb, #000 18%, transparent); font-size: 0.9rem; user-select: none; }
.oi-table-calendar-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 4px; }
.oi-table-calendar-head b { font-weight: 600; }
.oi-table-calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.oi-table-calendar-weekday { padding: 2px 0; text-align: center; font-size: 0.78em; color: var(--oi-color-text-muted); }
.oi-table-calendar-day { height: 2em; padding: 0; border: 0; border-radius: var(--oi-radius-highlight, 6px); background: transparent; color: inherit; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; }
.oi-table-calendar-day:hover { background: var(--oi-color-surface2); }
.oi-table-calendar-day.other { color: var(--oi-color-text-muted); }
.oi-table-calendar-day.today { box-shadow: inset 0 0 0 1px var(--oi-color-accent); }
.oi-table-calendar-day[aria-pressed="true"] { background: var(--oi-color-accent); color: var(--oi-color-background); }
.oi-table-calendar-foot { display: flex; justify-content: flex-end; margin-top: 6px; }
/* a Tag cell typed in: its chips and field in the cell */
.oi-table-editing:not(:has(> .oi-table-cell-editor)) { padding: 0 !important; box-shadow: inset 0 0 0 2px var(--oi-color-accent); background: var(--oi-color-background); }
.oi-table-editing:not(:has(> .oi-table-cell-editor)) input { width: 100%; min-width: 7em; height: 30px; box-sizing: border-box; border: 0; outline: 0; padding: 4px 9px; font: inherit; background: transparent; color: inherit; }
.oi-table-check { width: 15px; height: 15px; margin: 0; accent-color: var(--oi-color-accent); cursor: pointer; }
/* a tag's chip: its column's own color, else the vault's color for the tag (--oi-tag-*, set by the app), else a hue by its place */
.oi-table-pill { display: inline-flex; align-items: center; padding: 1px 8px; margin: 1px 4px 1px 0; border-radius: var(--oi-radius-tag, 999px); font-size: 0.9em; line-height: 1.5; white-space: nowrap; background: var(--oi-tag-back, var(--oi-hue-back, var(--oi-color-surface2))); color: var(--oi-tag-text, var(--oi-hue-text, inherit)); }
${hueList.map((hue, index) => `.oi-table-pill[data-hue="${index}"], .oi-table-tag-swatch[data-hue="${index}"] { --oi-hue-back: color-mix(in srgb, ${hue} 20%, transparent); --oi-hue-text: color-mix(in srgb, ${hue} 70%, var(--oi-color-text)); }`).join('\n')}
.oi-table-pill.oi-table-pill-own { background: color-mix(in srgb, var(--oi-pill) 22%, transparent); color: color-mix(in srgb, var(--oi-pill) 72%, var(--oi-color-text)); }
.oi-table-ask-type { display: inline-flex; flex-wrap: wrap; gap: 2px; }
.oi-table-ask-type button { display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border: 1px solid transparent; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); font: inherit; font-size: 0.88em; cursor: pointer; }
.oi-table-ask-type button:hover { background: var(--oi-color-surface2); }
.oi-table-ask-type button[aria-checked="true"] { border-color: var(--oi-color-accent); color: var(--oi-color-text); background: var(--oi-color-accent-soft); }
.oi-table-tag-editor { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 0; min-height: 30px; padding: 2px 4px 2px 8px; box-sizing: border-box; }
.oi-table-editing .oi-table-tag-input { flex: 1; width: auto; min-width: 6ch; height: 24px; padding: 2px 4px; }
/* a column's tags, in one panel */
.oi-table-tag-panel { position: fixed; z-index: 60; width: min(19em, calc(100vw - 16px)); max-height: min(70vh, 30em); display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 10px; background: var(--oi-color-background); color: var(--oi-color-text); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); box-shadow: 0 10px 30px color-mix(in srgb, #000 18%, transparent); font-size: 0.9rem; }
.oi-table-tag-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.oi-table-tag-panel-list { overflow: auto; display: flex; flex-direction: column; gap: 1px; margin: 0 -4px; padding: 0 4px; }
.oi-table-tag-panel-row { display: flex; align-items: center; gap: 6px; padding: 2px 2px; border-radius: var(--oi-radius-highlight, 6px); border-top: 2px solid transparent; border-bottom: 2px solid transparent; }
.oi-table-tag-panel-row:hover { background: var(--oi-color-surface); }
.oi-table-tag-panel-row.oi-table-tag-moving { opacity: 0.45; }
.oi-table-tag-panel-row.oi-table-tag-drop-before { border-top-color: var(--oi-color-accent); }
.oi-table-tag-panel-row.oi-table-tag-drop-after { border-bottom-color: var(--oi-color-accent); }
.oi-table-tag-handle { display: inline-grid; place-items: center; color: var(--oi-color-text-muted); cursor: grab; touch-action: none; }
.oi-table-tag-swatch { flex: none; width: 14px; height: 14px; padding: 0; border: 0; border-radius: 50%; corner-shape: round; cursor: pointer; background: var(--oi-tag-text, var(--oi-hue-text, var(--oi-color-text-muted))); }
.oi-table-tag-swatch[style*="--oi-pill"] { background: var(--oi-pill); }
.oi-table-tag-name, .oi-table-tag-add { flex: 1; min-width: 0; font: inherit; color: inherit; background: transparent; border: 1px solid transparent; border-radius: var(--oi-radius-control, 6px); padding: 2px 5px; }
.oi-table-tag-name:hover { border-color: var(--oi-color-border); }
.oi-table-tag-name:focus, .oi-table-tag-add:focus { outline: none; border-color: var(--oi-color-accent); background: var(--oi-color-background); }
.oi-table-tag-add { flex: none; border-color: var(--oi-color-border); padding: 4px 7px; }
.oi-table-tag-count { min-width: 1.6em; text-align: right; color: var(--oi-color-text-muted); font-size: 0.85em; font-variant-numeric: tabular-nums; }
.oi-table-tag-panel-note { margin: 0; color: var(--oi-color-text-muted); font-size: 0.8em; }
.oi-table-pill-remove { display: inline-grid; place-items: center; width: 15px; height: 15px; margin: 0 -4px 0 3px; padding: 0; border: 0; border-radius: 50%; corner-shape: round; background: none; color: inherit; opacity: 0.6; cursor: pointer; }
.oi-table-pill-remove:hover { opacity: 1; background: color-mix(in srgb, currentColor 15%, transparent); }
.oi-table-tag-more { display: inline-grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); cursor: pointer; }
.oi-table-tag-more:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.oi-table-link { color: var(--oi-color-accent); text-decoration: none; cursor: pointer; }
.oi-table-link:hover { text-decoration: underline; }
.oi-table-file { border: 0; background: none; font: inherit; padding: 0 0 0 4px; }
.oi-table-sheet { font: inherit; font-size: 0.85em; padding: 2px 6px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); }
.oi-table-footer td { border-right-color: transparent !important; }
.oi-table-group td { background: var(--oi-color-surface1); font-weight: 600; cursor: default !important; }
.oi-table-group-count { margin-left: 8px; color: var(--oi-color-text-muted); font-weight: 400; font-size: 0.88em; }
.oi-table-subtotal td, .oi-table-footer td { color: var(--oi-color-text-muted); font-size: 0.9em; cursor: default !important; text-align: right; }
.oi-table-summary-button { width: 100%; border: 0; background: none; color: inherit; font: inherit; text-align: right; padding: 2px 0; cursor: pointer; border-radius: var(--oi-radius-control, 6px); }
.oi-table-summary-button:hover { background: var(--oi-color-surface2); }
.oi-table-summary-hint { opacity: 0; }
.oi-table-summary-button:hover .oi-table-summary-hint, .oi-table-summary-button:focus-visible .oi-table-summary-hint { opacity: 1; }
.oi-table-summary-label { margin-right: 5px; font-size: 0.85em; text-transform: uppercase; letter-spacing: 0.03em; opacity: 0.75; }
.oi-table-new td, .oi-table-more td { padding: 0 !important; cursor: default !important; }
.oi-table-new-button { display: flex; align-items: center; gap: 6px; width: 100%; border: 0; background: none; color: var(--oi-color-text-muted); font: inherit; padding: 5px 9px; cursor: pointer; text-align: left; border-radius: var(--oi-radius-control, 6px); }
.oi-table-new-button:hover { background: var(--oi-color-surface1); color: var(--oi-color-text); }
/* a row and a column more: there when the table is pointed at, picked, or typed in (always in an empty one, and on touch) */
@media (hover: hover) {
	.oi-table-grid:has(tbody tr[data-row]) :is(.oi-table-new-button, .oi-table-add-column > button) { opacity: 0; transition: opacity 0.12s; }
	.oi-frame:is(:hover, :focus-within, [data-oi-selected], [data-oi-entered]) > .oi-content .oi-table-grid :is(.oi-table-new-button, .oi-table-add-column > button) { opacity: 1; }
}
.oi-table-more td { text-align: center !important; padding: 6px !important; }
.oi-table-drop-before td { box-shadow: inset 0 2px 0 var(--oi-color-accent); }
.oi-table-drop-after td { box-shadow: inset 0 -2px 0 var(--oi-color-accent); }
.oi-table-dragging, .oi-table-dragging * { cursor: grabbing !important; user-select: none; }
.oi-table-status { min-height: 1.2em; margin-top: 3px; font-size: 0.85em; color: var(--oi-color-text-muted); text-align: right; font-variant-numeric: tabular-nums; }
.oi-table-status:empty { min-height: 0; margin: 0; }
.oi-table-source { display: block; width: 100%; box-sizing: border-box; min-height: 8em; margin-top: 6px; font-family: var(--oi-font-code); font-size: 0.9em; line-height: 1.5; padding: 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-surface1); color: var(--oi-color-text); resize: vertical; tab-size: 4; }
.oi-table-problem { margin-top: 4px; font-size: 0.85em; color: var(--oi-color-danger); }
.oi-table-empty { padding: 14px; border: 1px dashed var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); color: var(--oi-color-text-muted); }
.oi-table-empty p { margin: 0 0 8px; }
.oi-table-board { display: flex; gap: 10px; overflow-x: auto; padding-bottom: 4px; align-items: flex-start; }
.oi-table-lane { flex: 0 0 15em; background: var(--oi-color-surface1); border-radius: var(--oi-radius-block, 8px); padding: 8px; border: 2px solid transparent; }
.oi-table-lane-target { border-color: var(--oi-color-accent); }
.oi-table-lane-head { display: flex; align-items: center; margin-bottom: 8px; }
.oi-table-lane-body { display: flex; flex-direction: column; gap: 7px; }
.oi-table-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(12em, 1fr)); gap: 10px; }
.oi-table-list { display: flex; flex-direction: column; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-block, 8px); }
.oi-table-list .oi-table-card { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; border: 0; border-radius: 0; box-shadow: none; border-bottom: 1px solid var(--oi-color-border); }
.oi-table-list .oi-table-card:last-of-type { border-bottom: 0; }
.oi-table-list .oi-table-card-title { margin: 0; }
.oi-table-card { background: var(--oi-color-card, var(--oi-color-surface1)); border: 1px solid var(--oi-board-card-border, var(--oi-color-border)); border-radius: var(--oi-radius-card, 10px); padding: 8px 10px; cursor: pointer; box-shadow: 0 1px 2px color-mix(in srgb, var(--oi-color-text) 8%, transparent); }
.oi-table-card:hover { border-color: color-mix(in srgb, var(--oi-color-accent) 50%, var(--oi-color-border)); }
.oi-table-card-lifted, .oi-table-row-lifted td { opacity: 0.4; }
/* what follows the pointer in a drag */
.oi-table-ghost { position: fixed; left: 0; top: 0; z-index: 80; pointer-events: none; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18); border-radius: var(--oi-radius-card, 10px); overflow: hidden; background: var(--oi-color-background); opacity: 0.95; }
.oi-table-ghost .oi-table-grid { min-width: 0; width: 100%; }
.oi-table-ghost .oi-table-card { margin: 0; }
.oi-table-ghost-head { display: flex; align-items: center; gap: 6px; padding: 6px 10px; font-weight: 600; background: var(--oi-table-header-background, var(--oi-color-surface1)); }
.oi-table-ghost-head .oi-table-head { pointer-events: none; }
.oi-table-column-drop-before { box-shadow: inset 2px 0 0 var(--oi-color-accent) !important; }
.oi-table-column-drop-after { box-shadow: inset -2px 0 0 var(--oi-color-accent) !important; }
.oi-table-card-title { font-weight: 600; margin-bottom: 4px; overflow-wrap: anywhere; }
.oi-table-untitled { color: var(--oi-color-text-muted); font-weight: 400; }
.oi-table-field { display: flex; gap: 6px; font-size: 0.9em; line-height: 1.6; }
.oi-table-field-name { display: inline-flex; flex: none; align-items: center; gap: 5px; color: var(--oi-color-text-muted); white-space: nowrap; }
.oi-table-field-value { min-width: 0; }
.oi-table-list .oi-table-field-name { display: none; }
.oi-table-card-panel { position: absolute; z-index: 5; top: 36px; right: 0; width: min(22em, 100%); max-height: 70vh; overflow: auto; background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); padding: 10px 12px; box-shadow: 0 10px 30px color-mix(in srgb, #000 18%, transparent); }
.oi-table-panel-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.oi-table-panel-head b { flex: 1; }
.oi-table-panel-note { color: var(--oi-color-text-muted); font-size: 0.85em; }
.oi-table-stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; }
.oi-table-stat { display: flex; justify-content: space-between; gap: 8px; font-size: 0.9em; }
.oi-table-stat span { color: var(--oi-color-text-muted); }
.oi-table-stat b { font-variant-numeric: tabular-nums; font-weight: 600; }
/* Analyze and a row's form: a window over the page, moved by its head */
.oi-table-float { position: fixed; z-index: 60; width: min(22em, calc(100vw - 16px)); }
.oi-table-float > .oi-table-card-panel { position: static; width: auto; max-height: min(80vh, 40em); }
.oi-table-float .oi-table-panel-head { cursor: grab; user-select: none; }
.oi-table-float-moving .oi-table-panel-head { cursor: grabbing; }
.oi-table-histogram-title { margin: 14px 0 0; font-size: 0.85em; font-weight: 600; }
.oi-table-histogram { display: flex; align-items: flex-end; gap: 3px; height: 72px; margin-top: 18px; border-bottom: 1px solid var(--oi-color-border); }
.oi-table-histogram-bar { position: relative; flex: 1; height: calc(var(--oi-share) * 100%); min-height: 1px; border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--oi-color-accent) 75%, transparent); }
.oi-table-histogram-bar span { position: absolute; bottom: 100%; left: 0; right: 0; padding-bottom: 1px; text-align: center; font-size: 0.75em; color: var(--oi-color-text-muted); font-variant-numeric: tabular-nums; }
.oi-table-panel-note:last-child { margin: 6px 0 0; }
.oi-table-histogram-axis { display: flex; justify-content: space-between; font-size: 0.8em; color: var(--oi-color-text-muted); }
.oi-table-form-row { display: grid; grid-template-columns: 8em 1fr; align-items: center; gap: 8px; margin: 5px 0; }
.oi-table-form-row .oi-table-field-name { font-size: 0.9em; }
.oi-table-form .oi-table-input { font: inherit; padding: 3px 7px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: var(--oi-color-background); color: var(--oi-color-text); min-width: 0; }
@media (max-width: 640px) {
	.oi-table-search { width: 6em; }
	.oi-table-float { left: 12px !important; right: 12px; top: auto !important; bottom: calc(12px + var(--oi-safe-bottom, 0px)); width: auto; }
}
`;
