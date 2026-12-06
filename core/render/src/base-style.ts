// Host CSS. Everything uses theme tokens, so it follows Light, Dark, and custom themes.

export const baseStyle = `
.oi-note {
	color: var(--oi-color-text);
	background: var(--oi-color-page, var(--oi-color-background));
	font-family: var(--oi-font-body);
	font-size: var(--oi-size-body, 16px);
	line-height: var(--oi-text-line-height, 1.6);
	overflow-wrap: anywhere;
}
[data-oi-mode="Light"] { --oi-paint-light: 0; --oi-paint-chroma: 1; }
[data-oi-mode="Dark"] { --oi-paint-light: 0.74; --oi-paint-chroma: 0.82; }
.oi-note ::selection { background: var(--oi-color-selection); }
.oi-frame { position: relative; box-sizing: border-box; min-width: 0; max-width: 100%; }
/* a block's own Font reaches its own lines only (a code block's), not the blocks inside it */
.oi-frame { --oi-block-font: initial; }
.oi-content { min-width: 0; }
/* blank lines before a block in the file: an empty paragraph's room for each pair */
.oi-frame[data-oi-space]:not([data-oi-space-open]) { margin-top: calc(var(--oi-space-count) * (1.6em + var(--oi-text-paragraph-space, 0.75em))) !important; }
.oi-flow, .oi-child { display: flex; flex-direction: column; gap: var(--oi-text-paragraph-space, 0.75em); min-width: 0; }
.oi-child { margin-top: var(--oi-text-paragraph-space, 0.75em); }
.oi-frame[data-oi-type="Text"] > .oi-child { margin-top: 0.3em; padding-inline-start: 1.5em; }
.oi-frame.oi-list-item + .oi-frame.oi-list-item { margin-top: -0.5em; }
/* a block with nothing in it yet: its name, in a box to see, pick, and drag */
.oi-note:not(.oi-read-only) .oi-frame[data-oi-empty]:not([data-oi-editing]) { display: flex; align-items: center; gap: 10px; min-height: 2.3em; padding: 4px 12px; outline: 1px dashed color-mix(in srgb, var(--oi-color-text-muted) 55%, transparent); outline-offset: -1px; border-radius: var(--oi-radius-block, 8px); }
.oi-note:not(.oi-read-only) .oi-frame[data-oi-empty]:not([data-oi-editing])::before { content: attr(data-oi-empty); flex: none; color: var(--oi-color-text-muted); font: 0.88em var(--oi-font-code); }
.oi-frame[data-oi-empty] > .oi-content { flex: 1; }
/* a block that can't render as intended: a dashed outline in a warning color, its text still shown */
.oi-frame.oi-broken { outline: 1.5px dashed var(--oi-color-warning); outline-offset: 3px; border-radius: var(--oi-radius-block, 8px); }
.oi-frame.oi-broken[data-oi-broken="Error"] { outline-color: var(--oi-color-danger); }
.oi-frame.oi-has-problem { outline: 1.5px dashed color-mix(in srgb, var(--oi-color-danger) 65%, transparent); outline-offset: 3px; border-radius: var(--oi-radius-block, 8px); }
.oi-placeholder, .oi-error { border-radius: var(--oi-radius-block, 8px); padding: 8px 12px; background: color-mix(in srgb, var(--oi-color-warning) 7%, transparent); }
.oi-error { background: color-mix(in srgb, var(--oi-color-danger) 6%, transparent); }
.oi-placeholder-label, .oi-error-label { font-size: 0.8em; font-weight: 600; margin-bottom: 4px; color: var(--oi-color-warning); }
.oi-error-label { color: var(--oi-color-danger); }
.oi-property-problem { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-bottom: 4px; padding: 4px 10px; border-radius: var(--oi-radius-control, 6px); font-size: 0.8em; color: var(--oi-color-warning); background: color-mix(in srgb, var(--oi-color-warning) 8%, transparent); font-family: var(--oi-font-ui, inherit); line-height: 1.4; }
.oi-property-problem code { font-family: var(--oi-font-code); color: var(--oi-color-text); overflow-wrap: anywhere; }
.oi-property-mend { font: inherit; font-weight: 600; padding: 1px 8px; border-radius: var(--oi-radius-control, 6px); border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
.oi-property-mend:hover { background: color-mix(in srgb, var(--oi-color-warning) 14%, transparent); }
.oi-placeholder pre, .oi-error pre { margin: 0; font-family: var(--oi-font-code); font-size: 0.85em; white-space: pre-wrap; tab-size: 4; }
/* its module is off: its box is as big as its text, not as the drawing was; what was drawn over a block stands under it */
.oi-frame[data-oi-module-off] { width: auto !important; height: auto !important; min-height: 0 !important; max-width: 100%; }
.oi-note > .oi-frame[data-oi-module-off][data-oi-property-on] { position: relative !important; inset: auto !important; transform: none !important; visibility: visible !important; pointer-events: auto !important; }
.oi-note > .oi-frame[data-oi-module-off][data-oi-property-on] > .oi-content { display: block !important; }
.oi-placeholder pre { max-height: 14em; overflow: auto; }
.oi-inline-unknown { font-family: var(--oi-font-code); font-size: 0.88em; color: var(--oi-color-text-muted); outline: 1px dashed var(--oi-color-warning); outline-offset: 1px; border-radius: var(--oi-radius-inline, 4px); }
`;

export function installBaseStyle(target: Document = document): void {
	if (target.querySelector('style[data-oi-base]')) return;
	const element = target.createElement('style');
	element.dataset.oiBase = '';
	element.textContent = `@layer oi.base {
${baseStyle}
}`;
	target.head.prepend(element);
}
