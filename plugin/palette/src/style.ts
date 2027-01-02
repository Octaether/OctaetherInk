// How the Palette's panel and the gradient picker look: in the theme's colors, corners, and interface font. A color is round
// where the theme's small round things are round (square in Folio), as on the Board's bar.

export const plusMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M8 3.500v9M3.500 8h9"/></svg>';
export const downMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
/** Whether the square, ring, or wheel was opened by hand, in the color panel and the gradient picker alike. */
export const openKey = 'OctaetherInk.ColorFieldOpen';

export const paletteStyle = `
.oi-palette { position: fixed; z-index: 95; width: 272px; max-height: calc(100vh - 16px); overflow: auto; overscroll-behavior: contain; box-sizing: border-box; padding: 10px 12px 12px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 9px; container-type: inline-size; background: var(--oi-color-background, #fff); color: var(--oi-color-text, #222); border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-menu, 8px); box-shadow: 0 10px 32px rgba(0, 0, 0, 0.22); font: 13px/1.3 var(--oi-font-ui, var(--oi-font-body, system-ui, sans-serif)); outline: none; user-select: none; -webkit-user-select: none; }
.oi-palette.oi-palette-inline { position: relative; width: auto; max-height: none; overflow: visible; padding: 0; background: none; border: 0; box-shadow: none; }
.oi-palette button { font: inherit; color: inherit; cursor: pointer; }
.oi-palette :is(button, input, [tabindex]):focus-visible { outline: 2px solid var(--oi-color-accent, #b5452c); outline-offset: 1px; }
.oi-palette-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.oi-palette-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.oi-palette-label { display: flex; align-items: center; gap: 6px; color: var(--oi-color-text-muted, #777); font-size: 11.5px; margin-bottom: 5px; }
.oi-palette-label > span { flex: 1; }
.oi-palette-row { position: relative; display: flex; flex-wrap: wrap; gap: 6px; }
.oi-palette-swatch { position: relative; flex: none; width: 24px; height: 24px; padding: 0; border: 0; border-radius: min(50%, var(--oi-radius-tag, 999px)); corner-shape: round; background: var(--swatch); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-text, #222) 18%, transparent); touch-action: none; }
.oi-palette-swatch:hover { transform: scale(1.1); }
.oi-palette-swatch[aria-pressed="true"] { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-text, #222) 18%, transparent), 0 0 0 2px var(--oi-color-background, #fff), 0 0 0 3.5px var(--oi-color-accent, #b5452c); }
.oi-palette-swatch[data-dragging] { opacity: 0.3; }
.oi-palette-swatch[data-drop]::before { content: ""; position: absolute; inset-block: -2px; inset-inline-start: -5px; width: 2.5px; border-radius: 2px; background: var(--oi-color-accent, #b5452c); }
.oi-palette-add { flex: none; width: 24px; height: 24px; display: grid; place-items: center; padding: 0; border: 1px dashed var(--oi-color-border, #ccc); border-radius: min(50%, var(--oi-radius-tag, 999px)); corner-shape: round; background: none; color: var(--oi-color-text-muted, #777); }
.oi-palette-add:hover, .oi-palette-add[aria-pressed="true"] { color: var(--oi-color-accent, #b5452c); border-color: var(--oi-color-accent, #b5452c); }
.oi-palette-add[aria-pressed="true"] { border-style: solid; background: var(--oi-color-accent-soft, #fbe3de); }
/* the square, ring, or wheel folded: only the row of its code (the button at its end opens it) */
.oi-palette[data-folded] .oi-color-field > :not(.oi-color-code) { display: none; }
.oi-palette-more { flex: none; display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted, #777); }
.oi-palette-more:hover { border-color: var(--oi-color-accent, #b5452c); color: var(--oi-color-accent, #b5452c); }
.oi-palette-more[aria-expanded="true"] > svg { transform: rotate(180deg); }
.oi-palette-link { flex: none; padding: 1px 7px; font-size: 12px !important; white-space: nowrap; background: none; border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); }
.oi-palette-link:hover, .oi-palette-link[aria-pressed="true"] { color: var(--oi-color-accent, #b5452c) !important; border-color: var(--oi-color-accent, #b5452c); }
.oi-palette-link.danger:hover { color: var(--oi-color-danger, #c00) !important; border-color: var(--oi-color-danger, #c00); }
.oi-palette-hex { flex: 1; min-width: 0; height: 28px; padding: 0 8px; box-sizing: border-box; font: 13px/1 var(--oi-font-code, ui-monospace, monospace); color: inherit; background: var(--oi-color-surface1, #f4f4f4); border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); user-select: text; -webkit-user-select: text; }
.oi-palette-hex[aria-invalid="true"] { border-color: var(--oi-color-danger, #c00); }
.oi-palette-use, .oi-palette-none { height: 28px; padding: 0 10px; white-space: nowrap; background: var(--oi-color-surface2, #eee); border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); }
.oi-palette-use:hover, .oi-palette-none:hover { border-color: var(--oi-color-accent, #b5452c); }
.oi-palette-none { justify-self: start; background: none; }
.oi-palette-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
/* Edit: × on each color, at its corner (the row a little apart, so each × has room) */
.oi-palette-grid[data-editing] { gap: 9px; padding: 4px 4px 0 0; }
.oi-palette-grid[data-editing] > .oi-palette-swatch:hover { transform: none; }
.oi-palette-x { position: absolute; top: -6px; inset-inline-end: -6px; display: grid; place-items: center; width: 16px; height: 16px; border-radius: min(50%, var(--oi-radius-tag, 999px)); background: var(--oi-color-text, #222); color: var(--oi-color-background, #fff); box-shadow: 0 0 0 1.5px var(--oi-color-background, #fff); }
.oi-palette-x:hover { background: var(--oi-color-danger, #c00); }
@media (pointer: coarse) { .oi-palette-x { width: 20px; height: 20px; top: -8px; inset-inline-end: -8px; } }
.oi-palette-empty, .oi-palette-said { margin: 0; color: var(--oi-color-text-muted, #777); font-size: 12px; }

/* the palettes: one at a time, its name a button that lists the others; side by side with its colors where there is room */
.oi-palette-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 9px; min-width: 0; }
.oi-palette-side, .oi-palette-main { display: grid; align-content: start; gap: 9px; min-width: 0; }
.oi-palette-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 8px; width: 100%; padding: 6px 8px; box-sizing: border-box; border: 0; border-radius: var(--oi-radius-highlight, 6px); background: none; text-align: start; }
/* the palette's name: a label like Theme's and Recent's, a little arrow for the others */
.oi-palette-now { justify-self: start; display: inline-flex; align-items: center; gap: 3px; max-width: 100%; margin: 0 0 -4px -4px; padding: 2px 4px; border: 0; border-radius: var(--oi-radius-highlight, 6px); background: none; color: var(--oi-color-text-muted, #777); font-size: 11.5px !important; }
.oi-palette-now:hover, .oi-palette-now[aria-expanded="true"] { color: var(--oi-color-text, #222); background: var(--oi-color-surface1, #f4f4f4); }
.oi-palette-now[aria-expanded="true"] > svg { transform: rotate(180deg); }
.oi-palette-item:hover { background: var(--oi-color-surface1, #f4f4f4); }
/* the list in two parts, the themes' and yours; this theme's tagged */
.oi-palette-group { padding: 6px 8px 2px; color: var(--oi-color-text-muted, #777); font-size: 11px; }
.oi-palette-group:first-child { padding-top: 0; }
.oi-palette-item small { margin-inline-start: 6px; font-size: 10.5px; color: var(--oi-color-text-muted, #777); }
.oi-palette-item[aria-pressed="true"] { background: var(--oi-color-accent-soft, #f6e3dd); color: var(--oi-color-accent, #b5452c); }
:is(.oi-palette-now, .oi-palette-item) > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:is(.oi-palette-now, .oi-palette-item) > i { grid-column: 1 / -1; display: flex; height: 7px; overflow: hidden; border-radius: min(3px, var(--oi-radius-tag, 999px)); box-shadow: 0 0 0 1px color-mix(in srgb, currentColor 14%, transparent); }
:is(.oi-palette-now, .oi-palette-item) > i > b { flex: 1; }
.oi-palette-now > svg { color: var(--oi-color-text-muted, #777); }
.oi-palette-list { display: grid; gap: 2px; max-height: 210px; overflow: auto; padding: 2px; margin: -2px; }
.oi-palette-list:not([data-open]) { display: none; }
.oi-palette-list > hr { width: auto; height: 1px; margin: 3px 8px; border: 0; background: var(--oi-color-border, #ccc); }
.oi-palette-tool { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.oi-palette-tool > span { flex: 1; min-width: 8em; color: var(--oi-color-text-muted, #777); font-size: 12px; }
.oi-palette-name { width: 100%; box-sizing: border-box; padding: 4px 8px; border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); background: none; color: inherit; font: 600 13px/1.3 inherit; font-family: inherit; user-select: text; -webkit-user-select: text; }
@container (min-width: 440px) {
	.oi-palette-body { grid-template-columns: 180px minmax(0, 1fr); gap: 16px; }
	.oi-palette-now { display: none; }
	.oi-palette-list:not([data-open]) { display: grid; }
	.oi-palette-main > .oi-color-field { max-width: 360px; }
	.oi-palette-list { max-height: none; }
}
/* in Setting on a phone: what is pressed is a finger's size */
@media (max-width: 640px) {
	.oi-palette-inline .oi-palette-grid { gap: 8px; }
	.oi-palette-inline :is(.oi-palette-swatch, .oi-palette-add) { width: 32px; height: 32px; }
	.oi-palette-inline :is(.oi-palette-link, .oi-palette-now) { min-height: 32px; padding-inline: 10px; }
	.oi-palette-inline .oi-palette-hex { height: 36px; }
	.oi-palette-inline .oi-color-drop { width: 36px; height: 36px; }
	.oi-palette-inline .oi-color-room > :not(.oi-color-stage) button { width: 34px; height: 34px; }
}
@media print { .oi-palette { display: none; } }
`;
