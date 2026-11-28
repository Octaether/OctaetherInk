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
.oi-note ::selection { background: var(--oi-color-selection); }
.oi-frame { position: relative; box-sizing: border-box; min-width: 0; max-width: 100%; }
/* a block's own Font reaches its own lines only (a code block's), not the blocks inside it */
.oi-frame { --oi-block-font: initial; }
.oi-content { min-width: 0; }
.oi-flow, .oi-child { display: flex; flex-direction: column; gap: var(--oi-text-paragraph-space, 0.75em); min-width: 0; }
.oi-child { margin-top: var(--oi-text-paragraph-space, 0.75em); }
.oi-frame[data-oi-type="Text"] > .oi-child { margin-top: 0.3em; padding-inline-start: 1.5em; }
.oi-frame.oi-list-item + .oi-frame.oi-list-item { margin-top: -0.5em; }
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
