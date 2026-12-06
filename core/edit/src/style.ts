// Edit-layer CSS. Editing a paragraph looks like typing on the page: no box to resize, no jump.
// Any other block shows its source (header included) in a code font on a soft panel. The block
// being edited gets a soft outline (and its type) so you always see where you are. Theme tokens only.

export const editStyle = `
.oi-frame[data-oi-selected] { background: color-mix(in srgb, var(--oi-color-accent) 10%, transparent); border-radius: var(--oi-radius-highlight, 6px); outline: 1px solid color-mix(in srgb, var(--oi-color-accent) 35%, transparent); outline-offset: 3px; }
.oi-frame[data-oi-editing] { outline: 1.5px solid color-mix(in srgb, var(--oi-color-accent) 55%, transparent); outline-offset: 5px; border-radius: var(--oi-radius-highlight, 6px); }
.oi-frame[data-oi-editing-parent] { outline: 1px dashed color-mix(in srgb, var(--oi-color-accent) 40%, transparent); outline-offset: 9px; border-radius: var(--oi-radius-highlight, 6px); }
.oi-frame[data-oi-editing]:not([data-oi-type="Text"])::after {
	content: attr(data-oi-type);
	position: absolute;
	top: -15px;
	inset-inline-end: 2px;
	padding: 0 6px;
	border-radius: var(--oi-radius-highlight, 6px);
	background: var(--oi-color-background);
	color: var(--oi-color-accent);
	font: 600 10.5px/15px var(--oi-font-body);
	pointer-events: none;
}
.oi-source {
	display: block;
	box-sizing: border-box;
	width: 100%;
	margin: 0;
	padding: 0;
	border: none;
	outline: none;
	resize: none;
	overflow: hidden;
	background: transparent;
	color: inherit;
	font: inherit;
	line-height: inherit;
	tab-size: 4;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}
.oi-source-full {
	font-family: var(--oi-font-code);
	font-size: 0.88em;
	line-height: 1.55;
	padding: 6px 10px;
	margin-bottom: 6px;
	border-radius: var(--oi-radius-block, 8px);
	background: var(--oi-color-surface1);
}
/* empty lines between blocks, one box while the caret is in them: as far apart as they are as space (base-style.ts) */
.oi-frame[data-oi-space-open] > .oi-source { line-height: calc(1.6em + var(--oi-text-paragraph-space, 0.75em)) !important; margin-block: calc(var(--oi-text-paragraph-space, 0.75em) / -2); }
.oi-source::placeholder { color: var(--oi-color-text-muted); }
.oi-source { caret-color: var(--oi-color-caret, auto); }
/* a block colored where it is typed (Code): the text, see-through, over a colored copy of itself, in one place */
.oi-source-colored { display: grid; margin-bottom: 6px; border-radius: var(--oi-radius-block, 8px); background: var(--oi-color-surface1); }
.oi-source-colored > .oi-source, .oi-source-color { grid-area: 1 / 1; min-width: 0; box-sizing: border-box; margin: 0; padding: 6px 10px; border: 0; font-family: var(--oi-font-code); font-size: 0.88em; line-height: 1.55; tab-size: 4; white-space: pre-wrap; overflow-wrap: anywhere; word-break: normal; letter-spacing: normal; }
.oi-source-colored > .oi-source { position: relative; background: transparent; color: transparent; -webkit-text-fill-color: transparent; caret-color: var(--oi-color-caret, var(--oi-color-text)); }
.oi-source-colored > .oi-source::selection { background: var(--oi-color-selection); }
/* the colored copy lies over the text, so a selection (drawn by the text) shows under its letters, not over them */
.oi-source-color { position: relative; z-index: 1; pointer-events: none; user-select: none; color: var(--oi-color-text); }
.oi-source-color [data-oi-edit-header] { pointer-events: auto; cursor: text; }
`;

export function installEditStyle(target: Document = document): void {
	if (target.querySelector('style[data-oi-edit]')) return;
	const element = target.createElement('style');
	element.dataset.oiEdit = '';
	element.textContent = `@layer oi.module {
${editStyle}
}`;
	target.head.append(element);
}
