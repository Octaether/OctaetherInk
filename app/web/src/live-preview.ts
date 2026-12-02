// Live preview of a paragraph's Markdown in the live editor: words look bold, linked, highlighted as on the
// page, their marks (`**`, `[`, `](url)`) hidden until the caret is in them; inline blocks ({Math: x^2}) and
// pictures drawn, their source opened in the line when the caret enters; headings at their size, bullets and
// to-do boxes drawn. While the caret is in {Math: …} or {Chem: …}, a box above the line draws it.

import type { Extension, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import type { TextFieldOption } from '@octaether/core-sdk';
import { bracketMarkList } from './bracket';
import { inlineStyle } from '@octaether/module-text';
import { type InlineSpan, inlineSpanList, lineShapeList } from '@octaether/module-text/outline';

type Draw = (text: string, into: HTMLElement) => void;

/** An inline block or a picture, drawn in the line while the caret is elsewhere. */
class InlineWidget extends WidgetType {
	constructor(
		readonly source: string,
		readonly draw: Draw,
	) {
		super();
	}

	override eq(other: InlineWidget): boolean {
		return other.source === this.source;
	}

	toDOM(): HTMLElement {
		const span = document.createElement('span');
		span.className = 'oi-live-inline';
		this.draw(this.source, span);
		return span;
	}

	override ignoreEvent(): boolean {
		// a click on it puts the caret there (and opens its source)
		return false;
	}
}

/** A list item's bullet or number, or its to-do box (a click ticks it). */
class MarkerWidget extends WidgetType {
	constructor(
		readonly text: string,
		readonly task: 'Open' | 'Done' | undefined,
		readonly boxAt: number,
	) {
		super();
	}

	override eq(other: MarkerWidget): boolean {
		return other.text === this.text && other.task === this.task && other.boxAt === this.boxAt;
	}

	toDOM(view: EditorView): HTMLElement {
		const span = document.createElement('span');
		span.className = 'oi-live-marker';
		if (!this.task) {
			span.textContent = this.text;
			return span;
		}
		const box = document.createElement('input');
		box.type = 'checkbox';
		box.checked = this.task === 'Done';
		box.tabIndex = -1;
		box.addEventListener('mousedown', (event) => {
			event.preventDefault();
			// a tick is an undo step of its own
			view.dispatch({ changes: { from: this.boxAt, to: this.boxAt + 1, insert: this.task === 'Done' ? ' ' : 'x' }, userEvent: 'input.tick' });
		});
		span.append(box);
		return span;
	}

	override ignoreEvent(): boolean {
		return true;
	}
}

const hidden = Decoration.replace({});
const markLook = Decoration.mark({ class: 'oi-live-mark' });
const itemSourceLook = Decoration.mark({ class: 'oi-live-item-source' });
const spanLook: Partial<Record<InlineSpan['kind'], Decoration>> = {
	Strong: Decoration.mark({ class: 'oi-live-strong' }),
	Emphasis: Decoration.mark({ class: 'oi-live-emphasis' }),
	Strike: Decoration.mark({ class: 'oi-live-strike' }),
	Highlight: Decoration.mark({ class: 'oi-live-highlight' }),
	Code: Decoration.mark({ class: 'oi-live-code' }),
	Link: Decoration.mark({ class: 'oi-live-link' }),
	NoteLink: Decoration.mark({ class: 'oi-live-link' }),
	Url: Decoration.mark({ class: 'oi-live-link' }),
	Tag: Decoration.mark({ class: 'oi-live-tag' }),
};
const lineLook = new Map<string, Decoration>();
const lineDecoration = (className: string): Decoration => {
	let decoration = lineLook.get(className);
	if (!decoration) lineLook.set(className, (decoration = Decoration.line({ class: className })));
	return decoration;
};
const tableSeparatorPattern = /^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|?[ \t]*$/;

/** The inline block or picture the caret is in, for the preview box. */
interface Shown {
	from: number;
	to: number;
	source: string;
}

function build(view: EditorView, option: TextFieldOption): { decorations: DecorationSet; shown: Shown | undefined } {
	const { state } = view;
	const text = state.doc.toString();
	const rangeList = state.selection.ranges;
	const focused = view.hasFocus;
	// the caret touches a piece (either edge counts): its marks show
	const touches = (from: number, to: number): boolean => focused && rangeList.some((range) => range.from <= to && range.to >= from);
	const out: Range<Decoration>[] = [];
	let shown: Shown | undefined;
	const draw = option.drawInline;
	const shapeList = lineShapeList(text);
	const table = state.doc.lines >= 2 && state.doc.line(1).text.includes('|') && tableSeparatorPattern.test(state.doc.line(2).text);
	for (let number = 1; number <= state.doc.lines; number++) {
		const line = state.doc.line(number);
		const shape = shapeList[number - 1]!;
		const onLine = touches(line.from, line.to);
		let textStart = line.from;
		if (table) out.push(lineDecoration('oi-live-table').range(line.from));
		if (shape.heading) out.push(lineDecoration(`oi-live-heading oi-live-h${shape.heading}`).range(line.from));
		if (shape.quote) out.push(lineDecoration('oi-live-quote').range(line.from));
		if (shapeList[0]!.list) out.push(lineDecoration('oi-live-list').range(line.from));
		if (shape.mark) {
			const [from, to] = [line.from + shape.mark[0], line.from + shape.mark[1]];
			// a heading's #: shown while the caret is on its line; a quote's >: while the caret is at it
			const show = shape.heading ? onLine : focused && rangeList.some((range) => range.from < to && range.to >= from);
			if (to > from) out.push((show ? markLook : hidden).range(from, to));
			textStart = to;
		}
		if (shape.list) {
			const to = line.from + shape.list.end;
			// the bullet stays drawn while you write after it; the caret at the marker itself shows its text
			const show = focused && rangeList.some((range) => range.from < to && range.to >= line.from);
			if (!show) {
				const boxAt = shape.list.task ? line.text.indexOf('[') + 1 + line.from : -1;
				const marker = shape.list.ordered ? shape.list.marker : '•';
				out.push(Decoration.replace({ widget: new MarkerWidget(marker, shape.list.task, boxAt) }).range(line.from, to));
			} else out.push(markLook.range(line.from, to));
			textStart = to;
		}
		for (const span of inlineSpanList(line.text.slice(textStart - line.from), textStart)) {
			const near = touches(span.from, span.to);
			if (span.kind === 'Item' || span.kind === 'Picture') {
				if (!near && draw) out.push(Decoration.replace({ widget: new InlineWidget(text.slice(span.from, span.to), draw) }).range(span.from, span.to));
				else {
					out.push(itemSourceLook.range(span.from, span.to));
					// the TeX typed in it: its brackets colored by depth
					if (span.type === 'Math') {
						const source = text.slice(span.from, span.to);
						const start = source.startsWith('$') ? 1 : source.indexOf(':') + 1;
						out.push(...bracketMarkList(source.slice(start, source.length - 1), span.from + start));
					}
					const inside = rangeList.some((range) => range.head >= span.from && range.head <= span.to);
					if (inside && (span.type === 'Math' || span.type === 'Chem')) shown = { from: span.from, to: span.to, source: text.slice(span.from, span.to) };
				}
				continue;
			}
			if (span.kind === 'Styled') {
				const style = span.property && option.resolveColor ? inlineStyle(span.property, option.resolveColor) : '';
				if (style) out.push(Decoration.mark({ attributes: { style } }).range(span.from, span.to));
			} else if (span.target !== undefined && span.to > span.from) {
				// a link keeps where it goes, for Ctrl+click (the app follows [data-oi-link] and a[href] as on the page)
				const attributes: Record<string, string> = span.kind === 'NoteLink' ? { 'data-oi-link': span.target } : { href: span.target };
				out.push(Decoration.mark({ class: 'oi-live-link', ...(span.kind === 'NoteLink' ? {} : { tagName: 'a' }), attributes }).range(span.from, span.to));
			} else {
				const look = spanLook[span.kind];
				if (look && span.to > span.from) out.push(look.range(span.from, span.to));
			}
			for (const [from, to] of span.markList) if (to > from) out.push((near ? markLook : hidden).range(from, to));
		}
	}
	return { decorations: Decoration.set(out, true), shown };
}

/** The box above the line that draws the equation being typed (never over the `\` list). */
class PreviewBox {
	private readonly element: HTMLElement;
	private shown: Shown | undefined;
	private drawn = '';
	private frame = 0;

	constructor(
		private readonly view: EditorView,
		private readonly draw: Draw,
	) {
		this.element = document.createElement('div');
		this.element.className = 'oi-live-preview';
		this.element.dataset.oiKeepEditor = '';
		this.element.hidden = true;
		document.body.append(this.element);
		window.addEventListener('scroll', this.schedule, true);
		window.addEventListener('resize', this.schedule);
	}

	show(shown: Shown | undefined): void {
		this.shown = shown;
		if (shown && shown.source !== this.drawn) {
			this.drawn = shown.source;
			this.draw(shown.source, this.element);
		}
		this.schedule();
	}

	readonly schedule = (): void => {
		if (this.frame === 0) this.frame = requestAnimationFrame(() => this.place());
	};

	private place(): void {
		this.frame = 0;
		const shown = this.shown;
		const start = shown ? this.view.coordsAtPos(shown.from, 1) : null;
		if (!shown || !start || !this.view.hasFocus) {
			this.element.hidden = true;
			return;
		}
		const field = this.view.dom.getBoundingClientRect();
		this.element.hidden = false;
		this.element.style.maxWidth = `${Math.max(field.width, 120)}px`;
		const width = this.element.offsetWidth;
		const height = this.element.offsetHeight;
		const left = Math.max(field.left, Math.min(start.left, field.right - width));
		// the line's own top: the highest of the piece's first and last characters (it may wrap)
		const top = start.top - height - 6;
		const menuOpen = document.querySelector('.oi-math-menu') !== null;
		if (top < 4) {
			// no room above: below the line, unless the \ list is there
			if (menuOpen) {
				this.element.hidden = true;
				return;
			}
			const end = this.view.coordsAtPos(shown.to, -1) ?? start;
			this.element.style.top = `${end.bottom + 6}px`;
		} else this.element.style.top = `${top}px`;
		this.element.style.left = `${left}px`;
	}

	destroy(): void {
		if (this.frame) cancelAnimationFrame(this.frame);
		window.removeEventListener('scroll', this.schedule, true);
		window.removeEventListener('resize', this.schedule);
		this.element.remove();
	}
}

export function livePreview(option: TextFieldOption): { extension: Extension; destroy(): void } {
	let box: PreviewBox | undefined;
	const plugin = ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;

			constructor(readonly view: EditorView) {
				const built = build(view, option);
				this.decorations = built.decorations;
				if (option.drawInline) box = new PreviewBox(view, option.drawInline);
				box?.show(built.shown);
			}

			update(update: ViewUpdate): void {
				if (!update.docChanged && !update.selectionSet && !update.focusChanged) {
					// only moved or resized: the box follows
					if (update.geometryChanged) box?.schedule();
					return;
				}
				const built = build(update.view, option);
				this.decorations = built.decorations;
				box?.show(built.shown);
			}
		},
		{ decorations: (value) => value.decorations },
	);
	return {
		extension: plugin,
		destroy: () => {
			box?.destroy();
			box = undefined;
		},
	};
}
