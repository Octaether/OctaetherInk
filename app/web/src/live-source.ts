// The Source view on the live editor (CodeMirror): the whole note as text, colored as the textarea one colors
// it (source-editor.ts's tokenizer), with line numbers, the current line, folding a block's lines under its
// header, Find highlights, Tab and auto-indent, typing help (Math's \ list in a Math block), and Ctrl+Z going to
// the note's own history. Only the lines in view are drawn, so a long note stays quick to type in.

import { Annotation, EditorSelection, EditorState, Prec, type Range, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, GutterMarker, ViewPlugin, type ViewUpdate, WidgetType, gutter, highlightActiveLine, highlightActiveLineGutter, lineNumbers } from '@codemirror/view';
import { type TextField, registerTextField } from '@octaether/core-sdk';
import { bracketMarkList } from './bracket';
import { scrollBoxTo } from './scroll-hold';
import { basicKey, changeBetween, installLiveStyle } from './live-field';
import { type SourceEditorOption, type SourceView, type TextMatch, type TokenState, headerPattern, syntaxOf, tokenize } from './source-editor';

/** A change that came from the note (or typing help): not typing to send back or to hear. */
const fromNote = Annotation.define<boolean>();

const markCache = new Map<string, Decoration>();
const markOf = (className: string): Decoration => {
	let decoration = markCache.get(className);
	if (!decoration) markCache.set(className, (decoration = Decoration.mark({ class: className })));
	return decoration;
};
const findMark = Decoration.mark({ tagName: 'mark', class: 's-find' });
const findCurrent = Decoration.mark({ tagName: 'mark', class: 's-find s-find-current' });

// ---------------------------------------------------------------- Find

const setFind = StateEffect.define<{ matchList: TextMatch[]; current: number }>();
const findField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, transaction) {
		value = value.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(setFind)) continue;
			const length = transaction.state.doc.length;
			const list = effect.value.matchList.filter((match) => match.end <= length && match.end > match.start);
			value = Decoration.set(list.map((match) => (effect.value.matchList.indexOf(match) === effect.value.current ? findCurrent : findMark).range(match.start, match.end)));
		}
		return value;
	},
	provide: (field) => EditorView.decorations.from(field),
});

// ---------------------------------------------------------------- folding

/** The last line of the block whose header is on `number` (its deeper lines), or undefined when it has none. */
function foldEnd(state: EditorState, number: number): number | undefined {
	const doc = state.doc;
	const text = doc.line(number).text;
	const indentOf = (line: string): number => /^\t*/.exec(line)![0].length;
	// the note's header (---): to its closing ---
	if (number === 1 && text === '---') {
		for (let next = 2; next <= doc.lines; next++) if (doc.line(next).text === '---') return next > 2 ? next - 1 : undefined;
		return undefined;
	}
	if (text.trim() === '') return undefined;
	const indent = indentOf(text);
	// a heading: its section, to the next heading as high or higher (or a line less indented)
	const heading = /^\t*(#{1,6})(?:[ \t]|$)/.exec(text);
	if (heading) {
		let last: number | undefined;
		for (let next = number + 1; next <= doc.lines; next++) {
			const line = doc.line(next).text;
			if (line.trim() === '') continue;
			const other = /^\t*(#{1,6})(?:[ \t]|$)/.exec(line);
			if (indentOf(line) < indent || (other && indentOf(line) === indent && other[1]!.length <= heading[1]!.length)) break;
			last = next;
		}
		return last;
	}
	// any other line with deeper lines under it: a block's header, a list item with items under it, a callout
	let last: number | undefined;
	for (let next = number + 1; next <= doc.lines; next++) {
		const line = doc.line(next).text;
		if (line.trim() === '') continue;
		if (indentOf(line) <= indent) break;
		last = next;
	}
	return last;
}

class FoldWidget extends WidgetType {
	constructor(readonly count: number) {
		super();
	}

	override eq(other: FoldWidget): boolean {
		return other.count === this.count;
	}

	toDOM(view: EditorView): HTMLElement {
		const span = document.createElement('span');
		span.className = 'source-fold-mark';
		span.textContent = `… ${this.count}`;
		span.title = `${this.count} lines`;
		// a click on it unfolds it
		span.addEventListener('mousedown', (event) => {
			event.preventDefault();
			const from = view.posAtDOM(span);
			view.state.field(foldField).between(from, from, (start, end) => {
				if (start === from) view.dispatch({ effects: toggleFold.of({ from: start, to: end }) });
			});
		});
		return span;
	}

	override ignoreEvent(): boolean {
		return true;
	}
}

const toggleFold = StateEffect.define<{ from: number; to: number }>();
const foldField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, transaction) {
		value = value.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(toggleFold)) continue;
			const { from, to } = effect.value;
			let had = false;
			value = value.update({
				filter: (start) => {
					if (start === from) had = true;
					return start !== from;
				},
			});
			if (!had) {
				const count = transaction.state.doc.lineAt(to).number - transaction.state.doc.lineAt(from).number;
				value = value.update({ add: [Decoration.replace({ widget: new FoldWidget(count), block: false }).range(from, to)] });
			}
		}
		// typing inside a folded part opens it
		const selection = transaction.state.selection.main;
		return value.update({ filter: (from, to) => !(selection.from > from && selection.from <= to) });
	},
	provide: (field) => EditorView.decorations.from(field),
});

class FoldMarker extends GutterMarker {
	constructor(readonly open: boolean) {
		super();
	}

	override eq(other: FoldMarker): boolean {
		return other.open === this.open;
	}

	override toDOM(): Node {
		// a chevron, down while open, right while folded, centered on the line's first row
		const span = document.createElement('span');
		span.className = `source-fold${this.open ? '' : ' source-fold-closed'}`;
		span.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
		span.title = this.open ? 'Fold' : 'Unfold';
		return span;
	}
}
const openMarker = new FoldMarker(true);
const closedMarker = new FoldMarker(false);

const foldGutter = gutter({
	class: 'source-fold-gutter',
	lineMarker(view, line) {
		// a folded block's lines are one line to the gutter: its header is the document's line where it starts
		const header = view.state.doc.lineAt(line.from);
		if (foldEnd(view.state, header.number) === undefined) return null;
		let folded = false;
		view.state.field(foldField).between(header.to, header.to, (from) => {
			if (from === header.to) folded = true;
		});
		return folded ? closedMarker : openMarker;
	},
	lineMarkerChange: (update) => update.docChanged || update.transactions.some((transaction) => transaction.effects.some((effect) => effect.is(toggleFold))),
	domEventHandlers: {
		mousedown(view, line) {
			const header = view.state.doc.lineAt(line.from);
			const end = foldEnd(view.state, header.number);
			if (end === undefined) return false;
			view.dispatch({ effects: toggleFold.of({ from: header.to, to: view.state.doc.line(end).to }) });
			return true;
		},
	},
});

// ---------------------------------------------------------------- colors

const mathHeaderPattern = /^(\t*)Math(?:@\d+)?(?:[ \t]*\{[^\n]*\})?:/;
const inlineMathPattern = /(?<![$\\])\$(?=[^\s$])[^$\n]*?[^\s\\]\$(?![\d$])|\{Math(?:[ \t]*\{[^}\n]*\})?:/g;

/** Where TeX is in a whole note: each Math block's text after its header (its deeper lines too), math in sentences. */
function mathRangeList(text: string): [number, number][] {
	const out: [number, number][] = [];
	const lineList = text.split('\n');
	let offset = 0;
	let block: { indent: number; from: number; to: number } | undefined;
	const close = (): void => {
		if (block) out.push([block.from, block.to]);
		block = undefined;
	};
	for (const line of lineList) {
		const indent = /^\t*/.exec(line)![0].length;
		if (block && line.trim() !== '' && indent <= block.indent) close();
		if (block) {
			if (line.trim() !== '') block.to = offset + line.length;
		} else {
			const header = mathHeaderPattern.exec(line);
			if (header) block = { indent: header[1]!.length, from: offset + header[0].length, to: offset + line.length };
			else {
				for (const match of line.matchAll(inlineMathPattern)) {
					const start = offset + match.index;
					if (match[0].startsWith('$')) out.push([start + 1, start + match[0].length - 1]);
					else {
						// {Math: …} to its closing brace
						let depth = 0;
						let end = line.length;
						for (let index = match.index + match[0].length; index < line.length; index++) {
							const character = line[index]!;
							if (character === '\\') index++;
							else if (character === '{') depth++;
							else if (character === '}' && depth-- === 0) {
								end = index;
								break;
							}
						}
						out.push([start + match[0].length, offset + end]);
					}
				}
			}
		}
		offset += line.length + 1;
	}
	close();
	return out;
}

function colorPlugin(option: SourceEditorOption): ViewPlugin<{ decorations: DecorationSet }> {
	const build = (view: EditorView): DecorationSet => {
		const doc = view.state.doc;
		const syntax = syntaxOf(option);
		const state: TokenState = { front: 'Before', alias: undefined, rawLevel: undefined };
		const out: Range<Decoration>[] = [];
		// the tokenizer carries what it is inside from line to line: read from the top, draw what is in view
		const lastLine = doc.lineAt(Math.min(doc.length, view.viewport.to)).number;
		for (let number = 1; number <= lastLine; number++) {
			const line = doc.line(number);
			const tokenList = tokenize(line.text, state, syntax);
			if (line.to < view.viewport.from) continue;
			for (const token of tokenList) if (token.to > token.from) out.push(markOf(token.className).range(line.from + token.from, line.from + token.to));
		}
		// the TeX of Math blocks and of math in sentences: brackets colored by depth
		for (const [from, to] of mathRangeList(doc.sliceString(0, doc.line(lastLine).to))) if (to >= view.viewport.from) out.push(...bracketMarkList(doc.sliceString(from, to), from));
		return Decoration.set(out, true);
	};
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(update: ViewUpdate): void {
				if (update.docChanged || update.viewportChanged) this.decorations = build(update.view);
			}
		},
		{ decorations: (value) => value.decorations },
	);
}

// ---------------------------------------------------------------- keys

/** Tab and Shift+Tab indent (every selected line), Enter keeps the indentation (one deeper after `Math:`). */
function sourceKey(view: EditorView, event: KeyboardEvent, option: SourceEditorOption): boolean {
	const state = view.state;
	const { from, to, head } = state.selection.main;
	// Ctrl+Home and Ctrl+End: the note's start and end (only the lines in view are drawn: the browser can't get there)
	if ((event.key === 'Home' || event.key === 'End') && (event.ctrlKey || event.metaKey) && !event.altKey) {
		const at = event.key === 'Home' ? 0 : state.doc.length;
		view.dispatch({ selection: event.shiftKey ? EditorSelection.range(state.selection.main.anchor, at) : EditorSelection.cursor(at), scrollIntoView: true });
		return true;
	}
	if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
		const first = state.doc.lineAt(from);
		const last = state.doc.lineAt(to > from && state.doc.lineAt(to).from === to ? to - 1 : to);
		if (!event.shiftKey && first.number === last.number) {
			view.dispatch(state.replaceSelection('\t'), { userEvent: 'input' });
			return true;
		}
		const changes = [];
		for (let number = first.number; number <= last.number; number++) {
			const line = state.doc.line(number);
			if (!event.shiftKey) changes.push({ from: line.from, insert: '\t' });
			else {
				const cut = /^(\t| {1,4})/.exec(line.text);
				if (cut) changes.push({ from: line.from, to: line.from + cut[0].length });
			}
		}
		const change = state.changes(changes);
		view.dispatch({ changes: change, selection: EditorSelection.range(change.mapPos(first.from, -1), change.mapPos(last.to, 1)), userEvent: 'input' });
		return true;
	}
	if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
		const line = state.doc.lineAt(head);
		const before = line.text.slice(0, head - line.from);
		const indent = /^\t*/.exec(before)![0];
		const header = headerPattern.exec(before);
		const deeper = header && (/:\s*$/.test(before) || option.takesArgument?.(header[2]!)) ? '\t' : '';
		view.dispatch(state.replaceSelection(`\n${indent}${deeper}`), { scrollIntoView: true, userEvent: 'input' });
		return true;
	}
	return false;
}

export class LiveSourceEditor implements SourceView {
	readonly element: HTMLElement;
	readonly view: EditorView;
	private changeTimer: ReturnType<typeof setTimeout> | undefined;
	private lastSent = '';

	constructor(
		container: HTMLElement,
		readonly option: SourceEditorOption,
	) {
		this.element = document.createElement('div');
		// a text field to the app's typing help: Math's \ list where the caret is in math (a Math block, {Math: …})
		this.element.className = 'source-editor source-live';
		this.element.dataset.oiTyping = 'Note';
		container.append(this.element);
		installLiveStyle();
		this.view = new EditorView({
			parent: this.element,
			state: EditorState.create({
				doc: '',
				extensions: [
					lineNumbers(),
					foldGutter,
					highlightActiveLine(),
					highlightActiveLineGutter(),
					EditorView.lineWrapping,
					EditorState.tabSize.of(4),
					EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'Note source' }),
					colorPlugin(option),
					findField,
					foldField,
					Prec.highest(
						EditorView.domEventHandlers({
							keydown: (event, view) => {
								if (event.isComposing) return false;
								// Ctrl+Z and Ctrl+Shift+Z (Ctrl+Y): the note's own history, what was typed sent first
								const apple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
								const primary = apple ? event.metaKey : event.ctrlKey;
								if (primary && !event.altKey && (event.code === 'KeyZ' || event.code === 'KeyY')) {
									event.preventDefault();
									this.flush();
									option.onHistory?.(event.code === 'KeyY' || event.shiftKey ? 'Redo' : 'Undo');
									return true;
								}
								if (event.defaultPrevented) return true;
								return sourceKey(view, event, option) || basicKey(view, event);
							},
							blur: () => {
								this.flush();
								return false;
							},
						}),
					),
					EditorView.updateListener.of((update) => {
						if (update.selectionSet || update.docChanged || update.focusChanged) this.reportCursor();
						if (!update.docChanged || update.transactions.every((transaction) => transaction.annotation(fromNote))) return;
						clearTimeout(this.changeTimer);
						this.changeTimer = setTimeout(() => this.flush(), 350);
						// heard as typing would be (typing help), once this update is over
						const typed = update.transactions.filter((transaction) => transaction.docChanged && !transaction.annotation(fromNote)).at(-1);
						let inserted = '';
						typed?.changes.iterChanges((_fromA, _toA, _fromB, _toB, text) => (inserted += text.toString()));
						const input = typed?.isUserEvent('delete') ? { inputType: 'deleteContentBackward', data: null } : { inputType: 'insertText', data: inserted };
						queueMicrotask(() => this.element.dispatchEvent(new InputEvent('input', { bubbles: true, ...input })));
					}),
				],
			}),
		});
		registerTextField(this.asField());
		// the box reads as a textarea does (only the lines in view are drawn), for the browser tests and the console
		Object.defineProperty(this.element, 'value', { get: () => this.text() });
	}

	text(): string {
		return this.view.state.doc.toString();
	}

	selection(): { start: number; end: number } {
		const { from, to } = this.view.state.selection.main;
		return { start: from, end: to };
	}

	/** Shows new text (when the note changed elsewhere); keeps the caret where it was. */
	setText(text: string): void {
		const before = this.text();
		this.lastSent = text;
		if (before === text) return;
		this.view.dispatch({ changes: changeBetween(before, text), annotations: fromNote.of(true) });
	}

	/** Sends pending typing to the note now. */
	flush(): void {
		clearTimeout(this.changeTimer);
		const text = this.text();
		if (text === this.lastSent) return;
		this.lastSent = text;
		this.option.onChange(text);
	}

	focus(): void {
		this.view.contentDOM.focus({ preventScroll: true });
	}

	topLine(box: HTMLElement): number {
		const y = box.getBoundingClientRect().top - this.view.documentTop;
		if (y <= 0) return 0;
		const block = this.view.lineBlockAtHeight(y);
		return this.view.state.doc.lineAt(block.from).number - 1;
	}

	showLine(box: HTMLElement, line: number): void {
		const doc = this.view.state.doc;
		if (line <= 0 || line >= doc.lines) {
			if (line <= 0) scrollBoxTo(box, 0);
			else this.view.dispatch({ effects: EditorView.scrollIntoView(doc.length, { y: 'end' }) });
			return;
		}
		this.view.dispatch({ effects: EditorView.scrollIntoView(doc.line(line + 1).from, { y: 'start' }) });
	}

	setMatchList(matchList: TextMatch[], current: number, reveal: boolean): void {
		const match = matchList[current];
		const found = setFind.of({ matchList, current });
		// the current match selected and brought into view
		if (match && reveal) this.view.dispatch({ selection: EditorSelection.range(match.start, match.end), effects: [found, EditorView.scrollIntoView(match.start, { y: 'center' })] });
		else this.view.dispatch({ effects: found });
	}

	destroy(): void {
		this.flush();
		this.view.destroy();
		this.element.remove();
	}

	private reportCursor(): void {
		const head = this.view.state.selection.main.head;
		const line = this.view.state.doc.lineAt(head);
		this.option.onCursor?.(line.number, head - line.from + 1);
	}

	/** The view as a text field, for the app's typing help. */
	private asField(): TextField {
		const view = this.view;
		const editor = this;
		return {
			element: this.element,
			get focusElement() {
				return view.contentDOM;
			},
			get value() {
				return editor.text();
			},
			get selectionStart() {
				return view.state.selection.main.from;
			},
			get selectionEnd() {
				return view.state.selection.main.to;
			},
			setSelectionRange: (start, end) => view.dispatch({ selection: EditorSelection.range(start, end) }),
			setRangeText: (text, start, end, select = 'preserve') =>
				view.dispatch({
					changes: { from: start, to: end, insert: text },
					...(select === 'end' ? { selection: EditorSelection.cursor(start + text.length) } : select === 'select' ? { selection: EditorSelection.range(start, start + text.length) } : {}),
					annotations: fromNote.of(true),
				}),
			setValue: (text) => editor.setText(text),
			changed: () => {
				clearTimeout(editor.changeTimer);
				editor.changeTimer = setTimeout(() => editor.flush(), 350);
			},
			focus: () => editor.focus(),
			hasFocus: () => view.hasFocus,
			caretRect: (at) => view.coordsAtPos(at) ?? undefined,
			selectionRect: () => view.contentDOM.getBoundingClientRect(),
			atEdge: () => false,
			refresh: () => view.requestMeasure(),
			destroy: () => editor.destroy(),
		};
	}
}
