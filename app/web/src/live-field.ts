// The live editor: a text field on CodeMirror, loaded the first time a paragraph is edited. A paragraph's
// Markdown looks as it is drawn while you type in it (live-preview.ts). CodeMirror keeps no history of its
// own: Ctrl+Z goes to the note's, as everywhere. Only the app knows this is CodeMirror (core-sdk's TextField).

import { Annotation, EditorSelection, EditorState, Prec, type Transaction, findClusterBreak } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { type TextField, type TextFieldEngine, type TextFieldOption, registerTextField } from '@octaether/core-sdk';
import { bracketMarkList, bracketStyle } from './bracket';
import { livePreview } from './live-preview';

/** A Math block's text: its brackets colored by depth (after its `Math:` header). */
const mathBracket = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = this.build(view);
		}
		update(update: ViewUpdate): void {
			if (update.docChanged) this.decorations = this.build(update.view);
		}
		build(view: EditorView): DecorationSet {
			const text = view.state.doc.toString();
			const start = /^(?:Math(?:@\d+)?(?:[ \t]*\{[^\n]*\})?:|\$\$)/.exec(text)?.[0].length ?? 0;
			return Decoration.set(bracketMarkList(text.slice(start), start), true);
		}
	},
	{ decorations: (value) => value.decorations },
);

/** The live editor's look: the page's own type, so typing in a paragraph looks like the paragraph. */
const liveStyle = `
.oi-source.oi-source-live { overflow: visible; white-space: normal; }
.oi-source.oi-source-live .cm-editor { font: inherit; color: inherit; background: transparent; }
.oi-source.oi-source-live .cm-editor.cm-focused { outline: none; }
.oi-source.oi-source-live .cm-scroller { font: inherit; line-height: inherit; overflow: visible; }
.oi-source.oi-source-live .cm-content { padding: 0; caret-color: var(--oi-color-caret, auto); }
.oi-source.oi-source-live .cm-line { padding: 0; }
.oi-source-live .cm-line.oi-live-h1, .oi-source-live .cm-line.oi-live-h2 { padding-bottom: calc(var(--oi-heading-rule, 0px) * 5); border-bottom: var(--oi-heading-rule, 0px) solid color-mix(in srgb, currentColor 75%, transparent); }
.oi-live-heading { color: var(--oi-text-heading, inherit); line-height: 1.3; font-family: var(--oi-font-heading, inherit); font-weight: var(--oi-heading-weight, 650); letter-spacing: var(--oi-heading-spacing, normal); text-transform: var(--oi-heading-case, none); }
.oi-live-h1 { font-size: var(--oi-heading-h1-size, 1.8em); color: var(--oi-heading-h1-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h1-weight, var(--oi-heading-weight, 650)); }
.oi-live-h2 { font-size: var(--oi-heading-h2-size, 1.45em); color: var(--oi-heading-h2-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h2-weight, var(--oi-heading-weight, 650)); }
.oi-live-h3 { font-size: var(--oi-heading-h3-size, 1.2em); color: var(--oi-heading-h3-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h3-weight, var(--oi-heading-weight, 650)); }
.oi-live-h4 { font-size: var(--oi-heading-h4-size, 1em); color: var(--oi-heading-h4-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h4-weight, var(--oi-heading-weight, 650)); }
.oi-live-h5 { font-size: var(--oi-heading-h5-size, 1em); color: var(--oi-heading-h5-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h5-weight, var(--oi-heading-weight, 650)); }
.oi-live-h6 { font-size: var(--oi-heading-h6-size, 1em); color: var(--oi-heading-h6-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h6-weight, var(--oi-heading-weight, 650)); }
.oi-source-live .cm-line.oi-live-quote { padding-inline-start: 0.9em; border-inline-start: 3px solid var(--oi-text-quote, var(--oi-color-border)); color: var(--oi-color-text-muted); }
.oi-source-live .cm-line.oi-live-list { padding-inline-start: 1.5em; }
.oi-live-marker { display: inline-flex; justify-content: flex-end; box-sizing: border-box; width: 1.5em; margin-inline-start: -1.5em; padding-inline-end: 0.4em; white-space: nowrap; overflow-wrap: normal; word-break: normal; color: var(--oi-text-bullet, inherit); }
/* a longer number (10., 100.) reaches left into the margin, as the drawn list does: the words never move */
.oi-live-marker input { margin: 0; vertical-align: -0.1em; cursor: pointer; }
.oi-live-table { font-family: var(--oi-font-code); font-size: 0.88em; }
.oi-live-mark { color: var(--oi-color-text-muted); font-weight: normal; font-style: normal; text-decoration: none; }
.oi-live-strong { font-weight: 700; }
.oi-live-emphasis { font-style: italic; }
.oi-live-strike { text-decoration: line-through; }
.oi-live-highlight { background: var(--oi-color-highlight); border-radius: var(--oi-radius-inline, 4px); }
.oi-live-code { font-family: var(--oi-font-code); font-size: 0.88em; color: var(--oi-text-code, inherit); background: var(--oi-text-code-background, var(--oi-color-surface2)); border-radius: var(--oi-radius-inline, 4px); }
.oi-live-link { color: var(--oi-text-link, var(--oi-color-link, var(--oi-color-accent))); text-decoration: underline; text-underline-offset: 2px; }
.oi-live-tag { color: var(--oi-tag-text, var(--oi-color-accent)); background: var(--oi-tag-back, var(--oi-color-accent-soft)); border-radius: var(--oi-radius-tag, 999px); }
.oi-live-item-source { font-family: var(--oi-font-code); font-size: 0.88em; color: var(--oi-color-text-muted); }
.oi-live-inline { cursor: text; }
.source-editor.source-live .cm-editor { font: inherit; color: var(--oi-color-text); background: transparent; }
.source-editor.source-live .cm-editor.cm-focused { outline: none; }
.source-editor.source-live .cm-scroller { font: inherit; line-height: inherit; overflow: visible; }
.source-editor.source-live .cm-content { padding: 0; caret-color: var(--oi-color-text); }
.source-editor.source-live .cm-line { padding: 0 0 0 4px; }
.source-editor.source-live .cm-gutters { width: var(--source-gutter); box-sizing: border-box; justify-content: flex-end; background: transparent; border: none; color: var(--oi-color-text-muted); }
.source-editor.source-live .cm-lineNumbers .cm-gutterElement { padding: 0 2px 0 0; font-size: 0.85em; line-height: calc(1.65em / 0.85); opacity: 0.55; }
.source-editor.source-live .cm-activeLineGutter { background: transparent; }
.source-editor.source-live .cm-lineNumbers .cm-activeLineGutter { opacity: 1; color: var(--oi-color-text); }
.source-editor.source-live .cm-activeLine { background: transparent; }
.source-editor.source-live .cm-focused .cm-activeLine { background: color-mix(in srgb, var(--oi-color-text) 4.5%, transparent); }
.source-editor.source-live .source-fold-gutter .cm-gutterElement { display: flex; justify-content: center; align-items: flex-start; width: 20px; cursor: pointer; user-select: none; }
/* the chevron on the line's first row, its height the line's: a 20 px wide target, lit on hover */
.source-fold { display: flex; align-items: center; justify-content: center; width: 20px; height: 1.65em; border-radius: var(--oi-radius-control, 6px); color: var(--oi-color-text-muted); opacity: 0; transition: opacity 0.15s, transform 0.15s; }
.source-fold svg { width: 15px; height: 15px; }
.source-fold:hover { background: var(--oi-color-surface2); color: var(--oi-color-text); }
.source-fold-closed { transform: rotate(-90deg); }
.source-editor.source-live .cm-gutters:hover .source-fold, .source-fold-closed { opacity: 1; }
.source-fold-mark { margin: 0 4px; padding: 0 6px; border-radius: var(--oi-radius-inline, 4px); background: var(--oi-color-surface2); color: var(--oi-color-text-muted); font-size: 0.85em; cursor: pointer; }
.oi-live-preview { position: fixed; z-index: 60; box-sizing: border-box; padding: 6px 10px; overflow-x: auto; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 8px); background: var(--oi-color-background); color: var(--oi-color-text); box-shadow: 0 4px 16px rgb(0 0 0 / 0.12); pointer-events: none; white-space: nowrap; }
`;

export function installLiveStyle(): void {
	if (document.querySelector('style[data-oi-live]')) return;
	const element = document.createElement('style');
	element.dataset.oiLive = '';
	// outside the layers: CodeMirror's own rules are too, and these are to win over them
	element.textContent = liveStyle + bracketStyle;
	document.head.append(element);
}

/** A change made through the field's own methods: not reported as typing. */
const fromCode = Annotation.define<boolean>();

/** The change from one text to another, as only the part that differs (so what is drawn around it stays). */
export function changeBetween(before: string, after: string): { from: number; to: number; insert: string } {
	let start = 0;
	while (start < before.length && start < after.length && before[start] === after[start]) start++;
	let endBefore = before.length;
	let endAfter = after.length;
	while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
		endBefore--;
		endAfter--;
	}
	return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

/** What a change typed in the field was, as an `input` event would say it (math typing listens for these). */
function inputOf(transaction: Transaction): { inputType: string; data: string | null } {
	let inserted = '';
	let removed = 0;
	transaction.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
		removed += toA - fromA;
		inserted += text.toString();
	});
	if (transaction.isUserEvent('input.paste')) return { inputType: 'insertFromPaste', data: inserted };
	if (inserted === '' && removed > 0) return { inputType: transaction.isUserEvent('delete.forward') ? 'deleteContentForward' : 'deleteContentBackward', data: null };
	return { inputType: 'insertText', data: inserted };
}

class LiveField implements TextField {
	readonly element: HTMLElement;
	readonly view: EditorView;
	private readonly cleanup: () => void;

	constructor(private readonly option: TextFieldOption) {
		const element = document.createElement('div');
		this.element = element;
		element.className = option.className;
		element.classList.add('oi-source-live');
		// a paragraph's pieces drawn in it (inline code, tags, math) look as they do in the paragraph
		if (option.preview === 'Markdown') element.classList.add('oi-text');
		if (option.typing) element.dataset.oiTyping = option.typing;
		installLiveStyle();
		const preview = option.preview === 'Markdown' ? livePreview(option) : undefined;
		this.cleanup = () => preview?.destroy();
		this.view = new EditorView({
			parent: element,
			state: EditorState.create({
				doc: option.text,
				extensions: [
					EditorView.lineWrapping,
					EditorView.contentAttributes.of({ spellcheck: String(option.spellcheck), 'aria-label': option.label, autocapitalize: option.preview ? 'sentences' : 'off', autocorrect: option.preview ? 'on' : 'off' }),
					Prec.highest(
						EditorView.domEventHandlers({
							keydown: (event, view) => {
								option.onKey(event);
								if (event.defaultPrevented) return true;
								return basicKey(view, event);
							},
							blur: (event) => {
								option.onBlur(event.relatedTarget as Element | null);
								return false;
							},
						}),
					),
					EditorView.updateListener.of((update) => {
						if (!update.docChanged) return;
						const typed = update.transactions.filter((transaction) => transaction.docChanged && !transaction.annotation(fromCode));
						if (typed.length === 0) return;
						option.onChange(typed.some((transaction) => transaction.isUserEvent('input.tick')) ? { apart: true } : undefined);
						// heard as typing would be, once this update is over (a listener may change the text again)
						const input = inputOf(typed.at(-1)!);
						queueMicrotask(() => element.dispatchEvent(new InputEvent('input', { bubbles: true, ...input })));
					}),
					preview?.extension ?? [],
					option.highlight === 'Math' ? mathBracket : [],
				],
			}),
		});
		registerTextField(this);
		// the box reads as a textarea does (its text and selection), for the browser tests and the console
		for (const name of ['value', 'selectionStart', 'selectionEnd'] as const) Object.defineProperty(element, name, { get: () => this[name] });
	}

	get focusElement(): HTMLElement {
		return this.view.contentDOM;
	}

	get value(): string {
		return this.view.state.doc.toString();
	}

	get selectionStart(): number {
		return this.view.state.selection.main.from;
	}

	get selectionEnd(): number {
		return this.view.state.selection.main.to;
	}

	setSelectionRange(start: number, end: number): void {
		const length = this.view.state.doc.length;
		this.view.dispatch({ selection: EditorSelection.range(Math.min(start, length), Math.min(end, length)), annotations: fromCode.of(true) });
	}

	setRangeText(text: string, start: number, end: number, select: 'end' | 'select' | 'preserve' = 'preserve'): void {
		const change = { from: start, to: end, insert: text };
		const selection = select === 'end' ? EditorSelection.cursor(start + text.length) : select === 'select' ? EditorSelection.range(start, start + text.length) : undefined;
		this.view.dispatch({ changes: change, ...(selection ? { selection } : {}), annotations: fromCode.of(true) });
	}

	setValue(text: string): void {
		const before = this.value;
		if (before === text) return;
		this.view.dispatch({ changes: changeBetween(before, text), annotations: fromCode.of(true) });
	}

	changed(): void {
		this.option.onChange();
	}

	focus(option?: FocusOptions): void {
		this.view.contentDOM.focus(option);
	}

	hasFocus(): boolean {
		return this.view.hasFocus;
	}

	caretRect(at: number): { left: number; top: number; bottom: number } | undefined {
		const rect = this.view.coordsAtPos(Math.min(at, this.view.state.doc.length));
		return rect ? { left: rect.left, top: rect.top, bottom: rect.bottom } : undefined;
	}

	offsetAt(x: number, y: number): number | undefined {
		return this.view.posAtCoords({ x, y }, false);
	}

	selectionRect(): DOMRect {
		const { from, to } = this.view.state.selection.main;
		const start = this.view.coordsAtPos(from, 1);
		const end = this.view.coordsAtPos(to, -1);
		if (!start || !end) return this.element.getBoundingClientRect();
		// across lines: the field's width, from the first line's top to the last one's bottom
		if (Math.abs(start.top - end.top) > 2) {
			const box = this.view.contentDOM.getBoundingClientRect();
			return new DOMRect(box.left, start.top, box.width, end.bottom - start.top);
		}
		return new DOMRect(start.left, start.top, Math.max(end.right - start.left, 1), end.bottom - start.top);
	}

	atEdge(direction: -1 | 1): boolean {
		const view = this.view;
		const head = view.state.selection.main.head;
		const here = view.coordsAtPos(head);
		const moved = view.moveVertically(EditorSelection.cursor(head), direction > 0);
		const there = moved.head === head ? undefined : view.coordsAtPos(moved.head);
		if (!here || !there) {
			// nothing measured (not laid out): lines of text decide
			const text = this.value;
			return direction < 0 ? !text.slice(0, this.selectionStart).includes('\n') : !text.slice(this.selectionEnd).includes('\n');
		}
		// a line above (below) to go to: not at the edge
		return direction < 0 ? there.bottom > here.top + 1 : there.top < here.bottom - 1;
	}

	refresh(): void {
		this.view.requestMeasure();
	}

	destroy(): void {
		this.cleanup();
		this.view.destroy();
		this.element.remove();
	}
}

/**
 * The keys a field needs that CodeMirror leaves to its own commands (not loaded: they bring a language
 * package). Enter writes a new line (a paragraph's Enter is the session's, before this); Backspace and Delete
 * remove one character, or the selection. Everything else (arrows, words, IME) is the browser's.
 */
export function basicKey(view: EditorView, event: KeyboardEvent): boolean {
	if (event.altKey || event.ctrlKey || event.metaKey) return false;
	const state = view.state;
	if (event.key === 'Enter') {
		view.dispatch(state.replaceSelection('\n'), { scrollIntoView: true, userEvent: 'input' });
		return true;
	}
	if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
	const forward = event.key === 'Delete';
	const change = state.changeByRange((range) => {
		if (!range.empty) return { changes: { from: range.from, to: range.to }, range: EditorSelection.cursor(range.from) };
		const line = state.doc.lineAt(range.head);
		let target: number;
		if (forward) target = range.head === line.to ? Math.min(range.head + 1, state.doc.length) : line.from + findClusterBreak(line.text, range.head - line.from, true);
		else target = range.head === line.from ? Math.max(range.head - 1, 0) : line.from + findClusterBreak(line.text, range.head - line.from, false);
		const from = Math.min(range.head, target);
		const to = Math.max(range.head, target);
		return { changes: { from, to }, range: EditorSelection.cursor(from) };
	});
	view.dispatch(change, { scrollIntoView: true, userEvent: forward ? 'delete.forward' : 'delete.backward' });
	return true;
}

export const liveFieldEngine: TextFieldEngine = {
	create: (option) => new LiveField(option),
};
export { LiveSourceEditor } from './live-source';
