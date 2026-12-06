// The Table block on the page: a grid you type into (like a spreadsheet), or the same rows as a
// Board (lanes by a column), a Gallery (cards), or a List. Loaded the first time a table shows.
//
//   cells    a click on text types there (a drag in it selects text, out of the cell cells); Enter/Tab/arrows
//            move, Enter on the last row adds one; drag across cells to select (Count, Sum, Average
//            show below); Delete clears; Ctrl+C copies, Ctrl+V pastes (tab-separated from a
//            spreadsheet, or CSV); a checkbox toggles with a click
//   header   click: rename, type, sort, filter, group, summary, unit, hide, insert, move, delete, Analyze
//   rows     the handle on the left drags a row, or opens its menu; "New" adds one
//   footer   a summary per column (sum, average, …), changed with a click

import { type BlockNode, type PropertyMap, type PropertyValue, createTextNode, formatInline, parseFlowMapText, serializeNode } from '@octaether/core-format';
import { compileText } from '@octaether/core-expression';
import type { NoteModel } from '@octaether/core-model';
import {
	type ColorPicker,
	type DropText,
	dropTextEvent,
	selectBlockEvent,
	type LinkedBlock,
	type MenuEntry,
	type NoteIndex,
	type PopupMenu,
	type RenderContext,
	type Renderer,
	type ResolvedBlock,
	type TableCell,
	type TextField,
	colorPickerExtension,
	escapeHtml,
	linkedBlock,
	linkedProperty,
	menuExtension,
	comboField,
	type TagAccess,
	tagExtension,
	noteIndexExtension, installStyle, sourceChipHtml, sourceChipStyle, sourceChoiceList, sourcePartList, sourceValue, t, tr } from '@octaether/core-sdk';
import { parseCsv, parsePasted, writeCsv, writeTsv } from './csv';
import { type DataKind, kindOf, readDataFile } from './data-file';
import { type SheetGrid, type Workbook, writeSheet } from './xlsx';
import {
	type ColumnInfo,
	type ColumnType,
	type Period,
	type Row,
	type Show,
	type Summary,
	type TableModel,
	cellValue,
	columnTypeList,
	formatValue,
	insertColumn,
	moveColumn,
	orderLinkOf,
	pasteCell,
	periodList,
	propertyValueOf,
	readTable,
	removeColumn,
	rewriteRecord,
	setCell,
	showList,
	statisticsOf,
	summarize,
	summaryChoiceList,
	summaryText,
	summaryTitle,
	tagListOf,
	tagText,
	viewOf,
	writtenOf,
} from './table';
import { type DateFormat, dateOrderOf, isDateFormat } from './date-format';
import { DatePopup } from './date-popup';
import { tableStyle } from './style';

interface Place {
	/** Position in the rows shown. */
	row: number;
	/** Position among the columns shown. */
	column: number;
}

const svg = (body: string, size = 14): string =>
	`<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const typeIcon: Readonly<Record<ColumnType, string>> = {
	Text: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
	Number: svg('<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>'),
	Date: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
	DateTime: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
	Checkbox: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>'),
	Tag: svg('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>'),
	Link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
	Formula: svg('<path d="M9 19c2 0 2-14 4-14h3M7 11h8"/>'),
	Plain: svg('<path d="M6 6h12M12 6v13"/>'),
	Math: svg('<path d="M17 5H6l6 7-6 7h11"/>'),
	Chem: svg('<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/>'),
	Code: svg('<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>'),
};
const plusMark = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const crossMark = '<svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
const moreMark = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/></svg>';
const handleMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></svg>';

/** The types a new column can start as (a formula column is made from the menu). */
const newColumnTypeList: readonly ColumnType[] = ['Text', 'Number', 'Tag', 'Date', 'DateTime', 'Checkbox', 'Link', 'Math', 'Chem', 'Formula'];

/** Kinds of value whose columns share one width (see alignWidth). */
const equalWidthTypeSet: ReadonlySet<string> = new Set(['Number', 'Date', 'DateTime', 'Checkbox', 'Formula']);

const typeTitle: Readonly<Record<ColumnType, string>> = { Text: 'Text', Plain: 'Plain text', Number: 'Number', Date: 'Date', DateTime: 'Date and time', Checkbox: 'Checkbox', Tag: 'Tag', Link: 'Link', Math: 'Math', Chem: 'Chemistry', Code: 'Code', Formula: 'Formula' };

/** A Column map with one setting of one column changed (undefined removes it; an empty column's entry goes). */
export function withColumnSetting(columnMap: PropertyValue | undefined, name: string, key: string, value: PropertyValue | undefined): PropertyMap | undefined {
	const map = new Map(columnMap instanceof Map ? columnMap : []);
	const own = new Map(map.get(name) instanceof Map ? (map.get(name) as PropertyMap) : []);
	if (value === undefined) own.delete(key);
	else own.set(key, value);
	if (own.size) map.set(name, own);
	else map.delete(name);
	return map.size ? map : undefined;
}

/** The text position under a point (caretPositionFromPoint, or WebKit's caretRangeFromPoint). */
function caretAt(x: number, y: number): { node: Node; offset: number } | undefined {
	const withPosition = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null };
	const position = withPosition.caretPositionFromPoint?.(x, y);
	if (position) return { node: position.offsetNode, offset: position.offset };
	const range = (document as Document & { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(x, y);
	return range ? { node: range.startContainer, offset: range.startOffset } : undefined;
}

/** How far into `container`'s text a place is (`offset` into `node`, one of its text nodes). */
function textOffsetIn(container: Node, node: Node, offset: number): number {
	let count = 0;
	const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
	for (let at = walker.nextNode(); at; at = walker.nextNode()) {
		if (at === node) return count + offset;
		count += (at as Text).data.length;
	}
	return count;
}

/**
 * Where in a cell's text a click at (x, y) is: in text drawn as written (`.oi-table-text`), or in a piece
 * that says where its source starts (`data-oi-s`: a link, a bold word, an inline block). Undefined: its end.
 */
export function cellCaretAt(cell: HTMLElement, x: number, y: number): number | undefined {
	const caret = caretAt(x, y);
	const node = caret && cell.contains(caret.node) ? caret.node : undefined;
	const element = node ? (node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)) : document.elementFromPoint(x, y);
	if (!element || !cell.contains(element)) return undefined;
	const piece = element.closest<HTMLElement>('[data-oi-s]');
	if (piece && cell.contains(piece)) {
		const start = Number(piece.dataset.oiS);
		if (!Number.isFinite(start)) return undefined;
		return node?.nodeType === Node.TEXT_NODE && !piece.hasAttribute('data-oi-e') ? start + textOffsetIn(piece, node, caret!.offset) : start;
	}
	const value = element.closest<HTMLElement>('.oi-table-value');
	if (value && node?.nodeType === Node.TEXT_NODE && cell.contains(value)) return writtenOffset(value.textContent ?? '', value.dataset.written ?? '', textOffsetIn(value, node, caret!.offset), value.dataset.order);
	const plain = element.closest<HTMLElement>('.oi-table-text');
	return plain && node?.nodeType === Node.TEXT_NODE && cell.contains(plain) ? textOffsetIn(plain, node, caret!.offset) : undefined;
}

/** The runs of letters and of digits in a text (a date's parts), with where each is. */
function runListOf(text: string): { from: number; to: number }[] {
	return [...text.matchAll(/[A-Za-z]+|\d+/g)].map((match) => ({ from: match.index, to: match.index + match[0].length }));
}

/**
 * Where a place in a value as shown (`Nov 4, 2026`, `$1,200.50`) is in the value as written (`2026-11-04`,
 * `1200.5`). A date by its parts, in the `order` its format shows them (`mdy`; a time's hour and minute
 * after): in a month's name, the nearer end of the month written; in digits, the same place from their right
 * (before the 4 of 4 is before the 4 of 04). A number by its digits.
 */
export function writtenOffset(shown: string, written: string, offset: number, order?: string): number {
	if (order && /^\d{4}-\d{1,2}-\d{1,2}/.test(written)) {
		const shownRun = runListOf(shown);
		const writtenRun = runListOf(written);
		let index = shownRun.findIndex((run) => offset >= run.from && offset <= run.to);
		let place = offset;
		if (index < 0) {
			// between parts: the end of the one before
			index = Math.max(0, shownRun.findLastIndex((run) => run.to < offset));
			place = shownRun[index]!.to;
		}
		const from = shownRun[index]!;
		const part = `${order}HM`[index];
		const to = writtenRun[part === undefined ? index : 'ymdHM'.indexOf(part)];
		if (!to) return written.length;
		if (/[A-Za-z]/.test(shown[from.from]!)) return place - from.from < (from.to - from.from) / 2 ? to.from : to.to;
		return Math.max(to.from, Math.min(to.to, to.to - (from.to - place)));
	}
	const digitOf = (text: string): number[] => [...text].flatMap((character, index) => (/\d/.test(character) ? [index] : []));
	const shownDigit = digitOf(shown);
	const writtenDigit = digitOf(written);
	if (shownDigit.length === 0 || writtenDigit.length === 0) return Math.min(offset, written.length);
	const before = shownDigit.filter((index) => index < offset).length;
	if (before === 0) return writtenDigit[0]!;
	const at = writtenDigit[Math.min(before, writtenDigit.length) - 1]! + 1;
	// past the last digit (a unit): as far past the written one
	return before === shownDigit.length ? Math.min(written.length, at + offset - shownDigit.at(-1)! - 1) : at;
}

/**
 * The box a cell is typed in, laid over it: what the cell shows stays under it, unseen, so the column keeps
 * its width and the row its height (text that grows past the cell covers the rows below, as in a spreadsheet).
 */
function editorBoxIn(cell: HTMLElement): HTMLElement {
	const ghost = document.createElement('div');
	ghost.className = 'oi-table-cell-ghost';
	ghost.append(...cell.childNodes);
	const box = document.createElement('div');
	box.className = 'oi-table-cell-editor';
	cell.append(ghost, box);
	return box;
}

/**
 * What a cell of a Math, Chemistry, or Code column holds of text pasted or written in the note's way: the
 * body of `{Chem: …}` or of a `Chem:` block (its lines joined), else the text as it is.
 */
export function cellTextFor(type: string, text: string): string {
	const trimmed = text.trim();
	const inline = /^\{([A-Z][A-Za-z]*)(?:\s*\{[^{}]*\})?\s*:\s*([\s\S]*)\}$/.exec(trimmed);
	if (inline && inline[1] === type) return inline[2]!.trim();
	const block = /^([A-Z][A-Za-z]*)(?:\s*\{[^{}]*\})?\s*:[ \t]*([\s\S]*)$/.exec(trimmed);
	if (block && block[1] === type)
		return block[2]!
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean)
			.join(' ');
	return text;
}

/** Cells from one corner to the other, as shown (rows and columns in their places on screen). */
type CellRange = { rowLow: number; rowHigh: number; columnLow: number; columnHigh: number };

/** Why a filter doesn't read, as the formula reader says it (undefined: it reads, or is empty). */
export function filterProblemOf(text: string): string | undefined {
	if (text.trim() === '') return undefined;
	try {
		compileText(text, { nameAsText: true });
		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

/** The clipboard's kind for one cell of a typed column ({type, body}): a paragraph takes it as {Chem: …}, an empty line as a block. */
export const inlineClipboardType = 'application/x-oi-inline';

class TableView {
	private readonly root: HTMLElement;
	private model!: TableModel;
	/** The rows shown, in order, with their values. */
	private shownRowList: Row[] = [];
	private valueOf: (row: Row) => TableCell[] = () => [];
	/** Columns shown (not hidden), by their index in the model. */
	private shownColumnList: number[] = [];
	private search = '';
	/** Cells from `anchor` to `focus`; `whole`: whole rows or columns, picked by their handles or headers. */
	private selection: { anchor: Place; focus: Place; whole?: 'Row' | 'Column' } | undefined;
	private editing: Place | undefined;
	/** The filter being typed in its chip (undefined: not); written on Enter or when the chip is left. */
	private filterDraft: string | undefined;
	/** The Analyze panel or a row's form, floating over the page; where it was dragged to. */
	private panel: HTMLElement | undefined;
	private panelAt: { left: number; top: number } | undefined;
	/** The table's listeners, for the floating panel too (it is outside the table). */
	private readonly listenerList: [string, (event: Event) => void][] = [];
	/** The month shown under a date cell being typed in, from its calendar button. */
	private datePopup: DatePopup | undefined;
	/** The row Enter added below the last (its record): taken out again when it is left with nothing in it. */
	private freshRow: number | undefined;
	/** The open cell's text field (a Text or Math cell, from the app: the live editor once loaded). */
	private cellField: TextField | undefined;
	/** The tags of the cell being edited, as chips (what is typed after them joins on a comma or Enter). */
	private tagDraft: string[] = [];
	private stopTagCombo: (() => void) | undefined;
	private drawTagPanel: (() => void) | undefined;
	private closeTagPanel: () => void = () => undefined;
	/** Show every row, past `Table.MaxRow`. */
	private showAll = false;
	private sourceOpen = false;
	private ask: { label: string; value: string; placeholder?: string; type?: ColumnType; onDone(value: string, type?: ColumnType): void } | undefined;
	private analyze: number | undefined;
	private rowForm: Row | undefined;
	/** In the Read view (or before a vault), the view choice stays on screen only. */
	private localShow: Show | undefined;
	/** A cell pressed: `again` when it was already the one cell picked (a click there types in it, where clicked). */
	/** A press on a cell: `again` on the cell already picked, `text` on its text (both: typing there, at that character). */
	/** `opened`: on its text, the cell typed in at once (`anchor`: where the press was, a drag in the cell selects from there). */
	private press: { place: Place; pointerId: number; moved: boolean; again: boolean; opened: boolean; anchor?: number } | undefined;
	private rowDrag: { row: Row; pointerId: number; startY: number; moving: boolean; target: number; ghost?: Ghost } | undefined;
	/** Alt pressed on cells: past a few px, they leave the table as a new block (or into a sentence). */
	private cellPress: { pointerId: number; x: number; y: number; range: CellRange } | undefined;
	/** Cells dragged out, until let go: dropped on this table again, they move here (`grid` tells the drop is theirs). */
	private outgoing: { range: CellRange; grid: string[][]; moved: boolean } | undefined;
	/** A column header being dragged: `from` is its place in the CSV, `target` the place it would go. */
	private columnDrag: { from: number; pointerId: number; startX: number; moving: boolean; target: number; ghost?: Ghost } | undefined;
	/** A card being dragged; `from` is the lane it was picked up in. */
	private cardDrag: { row: Row; pointerId: number; startX: number; startY: number; moving: boolean; from: string; ghost?: Ghost } | undefined;
	private swallowClick = false;
	private unsubscribeIndex: (() => void) | undefined;
	/** With From: the Table in another note that holds the rows (its note's live model). */
	private linked: LinkedBlock | undefined;
	private linkedFrom: string | undefined;
	private linkState: 'Loading' | 'Ready' | 'Missing' = 'Ready';
	private unsubscribeLinked: (() => void) | undefined;
	/** With File: the data file the rows live in (a .csv, a .tsv, or a sheet of an .xlsx). */
	private data: DataFile | undefined;
	private dataWrite: Promise<void> = Promise.resolve();
	private readonly onDocumentKey = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && (this.analyze !== undefined || this.rowForm)) {
			this.analyze = undefined;
			this.rowForm = undefined;
			this.render();
		}
	};

	constructor(
		readonly frame: HTMLElement,
		private block: ResolvedBlock,
		private context: RenderContext,
	) {
		this.root = document.createElement('div');
		this.root.className = 'oi-table';
		this.root.dataset.oiInteractive = '';
		this.root.tabIndex = -1;
		frame.append(this.root);
		this.bind();
		document.addEventListener('keydown', this.onDocumentKey);
		document.addEventListener('pointerdown', this.onDocumentPress);
		this.watchIndex();
		this.render();
	}

	update(block: ResolvedBlock, context: RenderContext): void {
		this.block = block;
		this.context = context;
		this.watchIndex();
		this.render();
	}

	destroy(): void {
		this.dropCellField();
		this.closeTagPanel();
		this.unsubscribeIndex?.();
		this.unsubscribeLinked?.();
		document.removeEventListener('keydown', this.onDocumentKey);
		document.removeEventListener('pointerdown', this.onDocumentPress);
		this.panel?.remove();
		this.menu()?.close();
		this.root.remove();
	}

	/** A press outside the table (not in a menu or a dialog it opened): its cells are no longer picked, as text's selection goes. */
	private readonly onDocumentPress = (event: PointerEvent): void => {
		const target = event.target as Element | null;
		if (!this.selection || this.editing || !target || this.root.contains(target) || target.closest('[role="menu"], [role="dialog"], [role="listbox"], .menu')) return;
		this.select(undefined);
	};

	/** How dates show: Setting → Editor → Dates, or the theme's `Date.Format` when that is Theme. */
	private dateFormat(): DateFormat {
		const own = this.context.setting('Editor.DateFormat');
		if (isDateFormat(own)) return own;
		const themed = this.context.theme.token['Date.Format'];
		return isDateFormat(themed) ? themed : 'Short';
	}

	private index(): NoteIndex | undefined {
		return this.context.extension<NoteIndex>(noteIndexExtension);
	}

	private menu(): PopupMenu | undefined {
		return this.context.extension<PopupMenu>(menuExtension);
	}

	/** A table of notes follows the vault; one from another note follows that note (opened in a tab, its model changes). */
	private watchIndex(): void {
		const wanted = this.block.property.get('Source') !== undefined || this.from() !== undefined || this.file() !== undefined;
		if (wanted && !this.unsubscribeIndex)
			this.unsubscribeIndex = this.index()?.subscribe(() => {
				if (this.file()) this.reloadChangedFile();
				else if (this.from()) this.relink();
				else this.render();
			});
		else if (!wanted && this.unsubscribeIndex) {
			this.unsubscribeIndex();
			this.unsubscribeIndex = undefined;
		}
	}

	private readOnly(): boolean {
		return this.context.readOnly();
	}

	private show(): Show {
		return this.localShow ?? this.model.show;
	}

	// ------------------------------------------------------------ writing

	/** `Table: Data/Gym.csv` (or `File`): the rows live in that file. */
	private file(): string | undefined {
		const value = this.block.property.get('File');
		return typeof value === 'string' && value.trim() ? value.trim() : undefined;
	}

	private sheetName(): string | undefined {
		const value = this.block.property.get('Sheet');
		return typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : undefined;
	}

	/** + on the Source chips: the vault's tags and folders, searchable; a pick adds it to `Source`. */
	private pickSource(anchor: HTMLElement): void {
		const menu = this.menu();
		const index = this.index();
		if (!menu || !index) return;
		const partList = sourcePartList(this.property().get('Source'));
		const rect = anchor.getBoundingClientRect();
		const choiceList = sourceChoiceList(index.noteList(), partList);
		menu.open({
			x: rect.left,
			y: rect.bottom + 4,
			search: true,
			itemList: choiceList.length
				? choiceList.map((choice) => ({ title: choice.title, hint: String(choice.count), run: () => this.setProperty('Source', sourceValue([...partList, choice.part])) }))
				: [{ title: t('No other folder or tag') }],
		});
	}

	/** The file changed outside this table (Ctrl+Z put it back, another app wrote it): its rows again. */
	private reloadChangedFile(): void {
		const data = this.data;
		const index = this.index();
		if (!data || data.status !== 'Ready' || !data.path || !index) return;
		const writing = this.dataWrite;
		void writing.then(async () => {
			if (this.data !== data || this.dataWrite !== writing) return;
			const read = await readDataFile(index, data.path!, data.kind, this.sheetName()).catch(() => undefined);
			if (!read || this.data !== data || this.dataWrite !== writing || read.body === data.body) return;
			Object.assign(data, read);
			this.render();
		});
	}

	/** Reads the file (again): its rows become the table's CSV, as for one in the note. */
	private loadFile(): void {
		const source = this.file();
		const sheet = this.sheetName();
		const index = this.index();
		if (!source) {
			this.data = undefined;
			return;
		}
		const key = `${source}|${sheet ?? ''}`;
		const path = index?.findFile(source, index.pathOf(this.context.note));
		this.data = { key, source, path, kind: kindOf(source), body: '', crlf: false, status: 'Loading', message: undefined, book: undefined, grid: undefined };
		const data = this.data;
		if (!index || !path) {
			data.status = 'Missing';
			return;
		}
		void readDataFile(index, path, data.kind, sheet).then(
			(read) => {
				if (this.data !== data) return;
				Object.assign(data, read, { status: 'Ready' });
				this.render();
			},
			(error: unknown) => {
				if (this.data !== data) return;
				data.status = 'Error';
				data.message = error instanceof Error ? error.message : String(error);
				this.render();
			},
		);
	}

	/** Writes the rows into the file (in order, one write after another). */
	private writeFile(body: string): void {
		const data = this.data;
		const index = this.index();
		if (!data || !data.path || !index || data.status !== 'Ready') return;
		data.body = body;
		this.render();
		const path = data.path;
		this.dataWrite = this.dataWrite
			.then(async () => {
				if (data.kind === 'Csv') await index.writeFile(path, data.crlf ? body.replace(/\n/g, '\r\n') : body);
				else if (data.kind === 'Tsv') await index.writeFile(path, writeTsv(parseCsv(body).map((record) => record.cellList)) + (data.crlf ? '\r\n' : '\n'));
				else if (data.book && data.grid) {
					const after = parseCsv(body).map((record) => record.cellList);
					const bytes = await writeSheet(data.book, data.grid, after);
					await index.writeFile(path, new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
					const read = await readDataFile(index, path, 'Xlsx', this.sheetName());
					if (this.data === data) Object.assign(data, { book: read.book, grid: read.grid });
				}
			})
			.catch((error: unknown) => {
				data.message = `Couldn’t write ${data.source}: ${error instanceof Error ? error.message : String(error)}`;
				this.render();
			});
	}

	/** `From: "[[Gym]]"`: the rows live in that note's Table. */
	private from(): string | undefined {
		const value = this.block.property.get('From');
		return typeof value === 'string' && value.trim() ? value.trim() : undefined;
	}

	private linkedNode(): BlockNode | undefined {
		return this.linked ? this.linked.model.get(this.linked.key) : undefined;
	}

	/** The table's title: what plots and other notes find it by. */
	private title(): string | undefined {
		const value = this.property().get('Title');
		return typeof value === 'string' && value.trim() ? value.trim() : undefined;
	}

	/** A column's own setting for its tags: Tag and TagColor (Choice and ChoiceColor, before). */
	private tagSetting(column: ColumnInfo, key: 'Tag' | 'TagColor'): PropertyValue | undefined {
		const own = this.property().get('Column');
		const setting = own instanceof Map ? own.get(column.name) : undefined;
		return setting instanceof Map ? (setting.get(key) ?? setting.get(key === 'Tag' ? 'Choice' : 'ChoiceColor')) : undefined;
	}

	/** Writes a column's tags (or their colors) under the new name, leaving the old one out. */
	private setTagSetting(column: ColumnInfo, key: 'Tag' | 'TagColor', value: PropertyValue | undefined): void {
		this.setProperty('Column', withColumnSetting(withColumnSetting(this.property().get('Column'), column.name, key === 'Tag' ? 'Choice' : 'ChoiceColor', undefined), column.name, key, value));
	}

	/** A tag's own color in this column (Column → TagColor), as CSS. */
	private choiceColor(column: ColumnInfo, choice: string): string | undefined {
		const map = this.tagSetting(column, 'TagColor');
		if (!(map instanceof Map)) return undefined;
		const entry = [...map].find(([key]) => key.toLowerCase() === choice.toLowerCase())?.[1];
		return typeof entry === 'string' ? (this.context.resolveColor(entry) ?? undefined) : undefined;
	}

	private tagAccess(): TagAccess | undefined {
		return this.context.extension<TagAccess>(tagExtension);
	}

	/** A tag as a chip: the vault's color for that tag, else a color its column had before, else a hue of its place. */
	private pillHtml(column: ColumnInfo, choice: string, remove?: number): string {
		const color = this.tagAccess()?.colorOf(choice) ? undefined : this.choiceColor(column, choice);
		const cross = remove === undefined ? '' : `<button type="button" class="oi-table-pill-remove" data-tag-remove="${remove}" tabindex="-1" aria-label="${escapeHtml(tr`Remove ${choice}`)}">${crossMark}</button>`;
		if (color) return `<span class="oi-table-pill oi-table-pill-own" style="--oi-pill:${escapeHtml(color)}">${escapeHtml(choice)}${cross}</span>`;
		return `<span class="oi-table-pill" data-hue="${hueOf(column.choiceList, choice)}" data-oi-label="${escapeHtml(choice)}">${escapeHtml(choice)}${cross}</span>`;
	}

	/** The tags for one cell: a click adds or takes away one; new ones can be added. */
	private choiceMenu(row: Row, columnIndex: number, rect: DOMRect): void {
		const column = this.model.columnList[columnIndex]!;
		const current = cellValue(column.type, row.cellList[column.index] ?? '');
		const list = Array.isArray(current) ? [...current] : current === undefined ? [] : [String(current)];
		const has = (choice: string): boolean => list.some((item) => item.toLowerCase() === choice.toLowerCase());
		const write = (next: string[]): void => this.writeCell(row, columnIndex, tagText(next));
		const itemList: MenuEntry[] = column.choiceList.map((choice) => ({
			title: choice,
			checked: has(choice),
			run: () => {
				write(has(choice) ? list.filter((item) => item.toLowerCase() !== choice.toLowerCase()) : [...list, choice]);
			},
		}));
		itemList.push({
			title: t('New tag'),
			separatorBefore: true,
			run: () =>
				this.askFor(tr`New tag for ${column.name}`, '', (name) => {
					const clean = name.trim();
					if (!clean) return;
					this.noteModel().transact(() => {
						if (!column.choiceList.some((item) => item.toLowerCase() === clean.toLowerCase())) this.setTagSetting(column, 'Tag', [...column.choiceList, clean]);
						write([...list, clean]);
					});
				}),
		});
		if (list.length) itemList.push({ title: t('Clear'), run: () => write([]) });
		itemList.push({ title: t('Edit tags'), run: () => this.openTagPanel(column, rect) });
		this.openMenu(rect, itemList);
	}

	/**
	 * A column's tags in one panel: drag to set their order (the Board's lanes), a dot for the color
	 * (the vault's, the same wherever the tag is), the name to rename (cells follow), × to take it out
	 * of the list and the cells; a field at the end adds one.
	 */
	private openTagPanel(start: ColumnInfo, rect: DOMRect): void {
		this.closeTagPanel();
		const name = start.name;
		const panel = document.createElement('div');
		panel.className = 'oi-table-tag-panel';
		panel.dataset.oiKeepEditor = '';
		panel.setAttribute('role', 'dialog');
		panel.setAttribute('aria-label', tr`Tags of ${name}`);
		document.body.append(panel);
		const column = (): ColumnInfo | undefined => this.model.columnList.find((item) => item.name === name && item.type === 'Tag');
		const countOf = (tag: string): number => {
			const at = column()?.index ?? -1;
			if (at < 0) return 0;
			return this.model.rowList.filter((row) => tagListOf(row.cellList[at] ?? '').some((item) => item.toLowerCase() === tag.toLowerCase())).length;
		};
		let drawn = '';
		const draw = (force = false): void => {
			const now = column();
			if (!now) {
				this.closeTagPanel();
				return;
			}
			const access = this.tagAccess();
			const key = JSON.stringify([now.choiceList, now.choiceList.map((tag) => access?.colorOf(tag) ?? this.choiceColor(now, tag) ?? ''), this.model.rowList.length]);
			if (key === drawn && !force) return;
			drawn = key;
			const focused = document.activeElement instanceof HTMLInputElement && panel.contains(document.activeElement) ? document.activeElement.dataset.tagPanel : undefined;
			panel.innerHTML =
				`<div class="oi-table-tag-panel-head"><b>${escapeHtml(tr`Tags of ${name}`)}</b><button type="button" class="oi-table-icon" data-tag-panel-close aria-label="${t('Close')}">${crossMark}</button></div>` +
				`<div class="oi-table-tag-panel-list">${now.choiceList
					.map((tag, index) => {
						const own = access?.colorOf(tag) ? undefined : this.choiceColor(now, tag);
						return (
							`<div class="oi-table-tag-panel-row" data-tag-index="${index}">` +
							`<span class="oi-table-tag-handle" data-tag-handle title="${t('Drag to move')}" aria-hidden="true">${handleMark}</span>` +
							`<button type="button" class="oi-table-tag-swatch" data-tag-color="${index}" data-hue="${hueOf(now.choiceList, tag)}" data-oi-label="${escapeHtml(tag)}"${own ? ` style="--oi-pill:${escapeHtml(own)}"` : ''} title="${t('Color')}" aria-label="${escapeHtml(tr`Color of ${tag}`)}"></button>` +
							`<input class="oi-table-tag-name" data-tag-panel="name:${index}" value="${escapeHtml(tag)}" spellcheck="false" autocomplete="off" aria-label="${escapeHtml(tr`Rename ${tag}`)}">` +
							`<span class="oi-table-tag-count" title="${t('Rows with it')}">${countOf(tag)}</span>` +
							`<button type="button" class="oi-table-icon" data-tag-delete="${index}" title="${t('Take it out of the list and every cell')}" aria-label="${escapeHtml(tr`Delete ${tag}`)}">${crossMark}</button>` +
							'</div>'
						);
					})
					.join('')}</div>` +
				`<input class="oi-table-tag-add" data-tag-panel="add" placeholder="${t('Add a tag')}" spellcheck="false" autocomplete="off" aria-label="${t('Add a tag')}">` +
				`<p class="oi-table-tag-panel-note">${t('Colors are the vault’s: the same tag has the same color in every note.')}</p>`;
			const box = panel.getBoundingClientRect();
			panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8))}px`;
			panel.style.top = `${rect.bottom + 4 + box.height > window.innerHeight - 8 ? Math.max(8, rect.top - box.height - 4) : rect.bottom + 4}px`;
			if (focused) panel.querySelector<HTMLInputElement>(`[data-tag-panel="${focused}"]`)?.focus({ preventScroll: true });
		};
		const rename = (index: number, to: string): void => {
			const now = column();
			const from = now?.choiceList[index];
			const clean = tagListOf(`"${to.replace(/"/g, '""')}"`)[0] ?? '';
			if (!now || !from || !clean || clean === from) {
				draw(true);
				return;
			}
			this.renameChoice(now, from, clean);
			const color = this.tagAccess()?.colorOf(from);
			if (color && !this.tagAccess()?.colorOf(clean)) this.tagAccess()?.setColor(clean, color);
		};
		const remove = (index: number): void => {
			const now = column();
			const tag = now?.choiceList[index];
			if (!now || !tag) return;
			const same = (item: string): boolean => item.toLowerCase() === tag.toLowerCase();
			this.noteModel().transact(() => {
				this.setTagSetting(now, 'Tag', now.choiceList.filter((item) => !same(item)));
				for (const row of this.model.rowList) {
					const list = tagListOf(row.cellList[now.index] ?? '');
					if (list.some(same)) this.writeCell(row, this.model.columnList.indexOf(now), tagText(list.filter((item) => !same(item))));
				}
			});
		};
		const add = (input: HTMLInputElement): void => {
			const now = column();
			const list = tagListOf(input.value);
			input.value = '';
			if (!now || list.length === 0) return;
			const next = [...now.choiceList];
			for (const tag of list) if (!next.some((item) => item.toLowerCase() === tag.toLowerCase())) next.push(tag);
			this.setTagSetting(now, 'Tag', next);
		};
		const move = (from: number, to: number): void => {
			const now = column();
			if (!now || from === to) return;
			const list = [...now.choiceList];
			const [item] = list.splice(from, 1);
			list.splice(to > from ? to - 1 : to, 0, item!);
			this.setTagSetting(now, 'Tag', list);
		};
		panel.addEventListener('click', (event) => {
			const target = event.target as Element;
			if (target.closest('[data-tag-panel-close]')) {
				this.closeTagPanel();
				return;
			}
			const colorButton = target.closest<HTMLElement>('[data-tag-color]');
			if (colorButton) {
				const tag = column()?.choiceList[Number(colorButton.dataset.tagColor)];
				const picker = this.context.extension<ColorPicker>(colorPickerExtension);
				if (!tag || !picker) return;
				const box = colorButton.getBoundingClientRect();
				picker.open({
					x: box.left,
					y: box.bottom + 4,
					title: tag,
					...(this.tagAccess()?.colorOf(tag) ? { current: this.tagAccess()!.colorOf(tag)! } : {}),
					onPick: (color) => {
						// one color for the tag, the vault's: a color this column kept for it goes
						const now = column();
						const map = now ? this.tagSetting(now, 'TagColor') : undefined;
						if (now && map instanceof Map && [...map.keys()].some((key) => key.toLowerCase() === tag.toLowerCase())) {
							const next = new Map([...map].filter(([key]) => key.toLowerCase() !== tag.toLowerCase()));
							this.setTagSetting(now, 'TagColor', next.size ? next : undefined);
						}
						this.tagAccess()?.setColor(tag, color);
						draw(true);
					},
				});
				return;
			}
			const deleteButton = target.closest<HTMLElement>('[data-tag-delete]');
			if (deleteButton) remove(Number(deleteButton.dataset.tagDelete));
		});
		panel.addEventListener('keydown', (event) => {
			event.stopPropagation();
			const input = event.target;
			if (event.key === 'Escape') {
				event.preventDefault();
				if (input instanceof HTMLInputElement && input.dataset.tagPanel?.startsWith('name:')) {
					draw(true);
					return;
				}
				this.closeTagPanel();
				this.root.focus({ preventScroll: true });
				return;
			}
			if (event.key !== 'Enter' || !(input instanceof HTMLInputElement) || event.isComposing) return;
			event.preventDefault();
			if (input.dataset.tagPanel === 'add') add(input);
			else input.blur();
		});
		panel.addEventListener('change', (event) => {
			const input = event.target;
			if (input instanceof HTMLInputElement && input.dataset.tagPanel?.startsWith('name:')) rename(Number(input.dataset.tagPanel.slice(5)), input.value);
		});
		// drag a row by its handle to move the tag
		panel.addEventListener('pointerdown', (event) => {
			const handle = (event.target as Element).closest('[data-tag-handle]');
			const row = handle?.closest<HTMLElement>('.oi-table-tag-panel-row');
			if (!row || event.button !== 0) return;
			event.preventDefault();
			const from = Number(row.dataset.tagIndex);
			const rowList = [...panel.querySelectorAll<HTMLElement>('.oi-table-tag-panel-row')];
			row.classList.add('oi-table-tag-moving');
			let to = from;
			const onMove = (moveEvent: PointerEvent): void => {
				to = rowList.length;
				for (const [index, item] of rowList.entries()) {
					const box = item.getBoundingClientRect();
					if (moveEvent.clientY < box.top + box.height / 2) {
						to = index;
						break;
					}
				}
				for (const [index, item] of rowList.entries()) {
					item.classList.toggle('oi-table-tag-drop-before', index === to && to !== from && to !== from + 1);
					item.classList.toggle('oi-table-tag-drop-after', to === rowList.length && index === rowList.length - 1 && from !== rowList.length - 1);
				}
			};
			const onUp = (): void => {
				window.removeEventListener('pointermove', onMove);
				window.removeEventListener('pointerup', onUp);
				row.classList.remove('oi-table-tag-moving');
				if (to !== from && to !== from + 1) move(from, to);
				else draw(true);
			};
			window.addEventListener('pointermove', onMove);
			window.addEventListener('pointerup', onUp);
		});
		const onOutside = (event: PointerEvent): void => {
			const target = event.target as Element;
			if (panel.contains(target) || target.closest?.('.menu, .oi-palette, .modal-backdrop')) return;
			this.closeTagPanel();
		};
		setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
		this.drawTagPanel = () => draw();
		this.closeTagPanel = () => {
			document.removeEventListener('pointerdown', onOutside, true);
			panel.remove();
			this.drawTagPanel = undefined;
			this.closeTagPanel = () => undefined;
		};
		draw(true);
		panel.querySelector<HTMLInputElement>('[data-tag-panel="add"]')?.focus({ preventScroll: true });
	}

	/** A tag renamed: in the column's tags, its color, and every cell that has it. */
	private renameChoice(column: ColumnInfo, from: string, to: string): void {
		if (!to || to === from) return;
		const same = (item: string): boolean => item.toLowerCase() === from.toLowerCase();
		this.noteModel().transact(() => {
			if (this.tagSetting(column, 'Tag') !== undefined) this.setTagSetting(column, 'Tag', column.choiceList.map((item) => (same(item) ? to : item)));
			const map = this.tagSetting(column, 'TagColor');
			if (map instanceof Map && [...map.keys()].some(same)) this.setTagSetting(column, 'TagColor', new Map([...map].map(([key, value]) => [same(key) ? to : key, value])));
			if (this.model.kind === 'Csv' && column.index >= 0) {
				const recordList = this.model.recordList.map((record, index) => {
					if (index === 0) return record;
					const cell = record.cellList[column.index] ?? '';
					const next = tagText(tagListOf(cell).map((part) => (same(part) ? to : part)));
					if (next === cell || cellValue(column.type, cell) === undefined) return record;
					const cellList = [...record.cellList];
					cellList[column.index] = next;
					return { cellList };
				});
				this.setBody(writeCsv(recordList));
			}
		});
	}

	/** A Plot below the table, drawing it by its title (asked for when it has none). */
	private plotTable(): void {
		const insert = (title: string): void => {
			const date = this.model.columnList.find((column) => column.valueType === 'Date' || column.valueType === 'DateTime');
			const number = this.model.columnList.find((column) => column.valueType === 'Number');
			const category = this.model.columnList.find((column) => column.type === 'Tag' || column.type === 'Text');
			const x = date ?? category;
			if (!number || !x) return;
			const name = (column: ColumnInfo): string => column.name.trim().replace(/[^A-Za-z0-9\u0370-\u03ff_]+/g, '_');
			const source = `Plot ${formatInline(new Map([['Data', title]]))}:\n\t(${name(x)}, ${name(number)}) {Kind: ${date ? 'Line' : 'Bar'}}`;
			const note = this.context.note;
			const place = note.placeOf(this.block.key);
			note.transact(() => {
				let after = this.block.key;
				for (const node of note.parseFragment(source)) after = note.insert(place.parentKey, after, node);
			});
		};
		const title = this.title();
		if (title) insert(title);
		else
			this.askFor(t('A title for this table (the plot finds it by it)'), 'Table', (name) => {
				const clean = name.trim();
				if (!clean) return;
				this.context.note.transact(() => {
					this.context.setProperty('Title', clean);
					insert(clean);
				});
			});
	}

	/** The table's properties: its own, or those of the Table it shows with its own on top. */
	private property(): PropertyMap {
		const node = this.linkedNode();
		return node ? linkedProperty(this.block.property, node.property) : this.block.property;
	}

	private body(): string {
		if (this.file()) return this.data?.body ?? '';
		return this.from() ? (this.linkedNode()?.body ?? '') : this.block.body;
	}

	/** The note the rows are in (this one, or the one From names). */
	private noteModel(): NoteModel {
		return this.linked?.model ?? this.context.note;
	}

	private setBody(body: string): void {
		if (body === this.body()) return;
		if (this.file()) {
			this.writeFile(body);
			return;
		}
		if (this.linked && this.linkedNode()) this.linked.model.setBody(this.linked.key, body);
		else if (!this.from()) this.context.setBody(body);
	}

	/** A property goes where it is written: on this block when it says it, otherwise on the Table it shows. */
	private setProperty(name: string, value: PropertyValue | undefined): void {
		if (this.linked && this.linkedNode() && !this.block.property.has(name)) this.linked.model.setProperty(this.linked.key, name, value);
		else this.context.setProperty(name, value);
	}

	private setColumn(name: string, key: string, value: PropertyValue | undefined): void {
		this.setProperty('Column', withColumnSetting(this.property().get('Column'), name, key, value));
	}

	/** Finds the Table that From names again (the note may have opened in a tab, or changed). */
	private relink(): void {
		const from = this.from();
		this.linkedFrom = from;
		if (!from) {
			this.unsubscribeLinked?.();
			this.unsubscribeLinked = undefined;
			this.linked = undefined;
			this.linkState = 'Ready';
			this.render();
			return;
		}
		if (!this.linked) this.linkState = 'Loading';
		void linkedBlock(this.context, from, 'Table').then((linked) => {
			if (this.linkedFrom !== from) return;
			if (linked?.model !== this.linked?.model || linked?.key !== this.linked?.key) {
				this.unsubscribeLinked?.();
				this.unsubscribeLinked = linked?.model.subscribe(() => this.render());
			}
			this.linked = linked;
			this.linkState = linked ? 'Ready' : 'Missing';
			this.render();
		});
	}

	// ------------------------------------------------------------ into and out of a note of its own

	/** The table becomes a note of its own; here, a Table that shows it (From) stays. */
	private moveOut(name: string): void {
		const index = this.index();
		const clean = name.trim();
		if (!index || !clean) return;
		const here = index.pathOf(this.context.note) ?? '';
		const folder = here.includes('/') ? here.slice(0, here.lastIndexOf('/')) : '';
		const id = this.block.id;
		// Full width is how this note shows it: it stays here
		const property: PropertyMap = new Map(this.block.property);
		const wide = property.get('Wide') === true;
		property.delete('Wide');
		const head = `Table${id ? ` ^${id}` : ''}${property.size ? ` ${formatInline(property)}` : ''}:`;
		const source = `${head}${this.block.body ? `\n${this.block.body.split('\n').map((line) => `\t${line}`).join('\n')}` : ''}`;
		void index.createNote({ folder, name: clean, property: new Map(), body: source }).then((path) => {
			if (!path) return;
			const link = path.replace(/\.oi$/, '');
			this.context.replaceWith(`Table${id ? ` ^${id}` : ''} {From: "[[${link}]]"${wide ? ', Wide: True' : ''}}:`);
		});
	}

	/** The rows go to a .csv file next to the note; the table keeps its settings and shows the file. */
	private async moveToFile(name: string): Promise<void> {
		const index = this.index();
		const clean = name.trim().replace(/\.csv$/i, '');
		if (!index || !clean) return;
		const here = index.pathOf(this.context.note) ?? '';
		const folder = here.includes('/') ? here.slice(0, here.lastIndexOf('/')) : '';
		const text = writeCsv(parseCsv(this.block.body).map((record) => ({ cellList: record.cellList })));
		const path = await index.createFile(folder, `${clean}.csv`, `${text}\n`);
		if (!path) return;
		this.context.note.transact(() => {
			this.context.setBody('');
			this.context.setProperty('File', path);
		});
	}

	/** The Table From shows comes into this note; its note goes to the trash (with Undo, and only if you agree). */
	private bringIn(): void {
		const node = this.linkedNode();
		const linked = this.linked;
		if (!node || !linked) return;
		const property = linkedProperty(this.block.property, node.property);
		const id = this.block.id;
		const head = `Table${id ? ` ^${id}` : ''}${property.size ? ` ${formatInline(property)}` : ''}:`;
		const source = `${head}${node.body ? `\n${node.body.split('\n').map((line) => `\t${line}`).join('\n')}` : ''}`;
		this.context.replaceWith(source);
		void this.index()?.trashNote(linked.path);
	}

	private moreMenu(rect: DOMRect): void {
		const itemList: MenuEntry[] = [];
		const index = this.index();
		if (!this.readOnly() && this.model.columnList.some((column) => column.valueType === 'Number')) itemList.push({ title: t('Plot this table'), explain: t('A Plot below, drawing it by its title'), run: () => this.plotTable() });
		const wide = this.block.property.get('Wide') === true;
		if (!this.readOnly()) itemList.push({ title: t('Full width'), checked: wide, explain: t('Wider than the text around it'), run: () => this.context.setProperty('Wide', wide ? undefined : true) });
		if (this.data?.path) {
			const path = this.data.path;
			itemList.push({ title: t('Open the file'), explain: path, separatorBefore: true, run: () => index?.open(path) });
			if (!this.readOnly() && this.data.status === 'Ready')
				itemList.push({
					title: t('Bring into this note'),
					explain: t('The rows are kept here; the file stays as it is'),
					run: () =>
						this.context.note.transact(() => {
							this.context.setBody(this.data!.body);
							this.context.setProperty('File', undefined);
							this.context.setProperty('Sheet', undefined);
						}),
				});
		} else if (this.linked) {
			itemList.push({ title: t('Open its note'), explain: this.linked.path.replace(/\.oi$/, ''), run: () => index?.open(this.linked!.path) });
			if (!this.readOnly()) itemList.push({ title: t('Bring into this note'), explain: t('Its note goes to the trash'), run: () => this.bringIn() });
		} else if (index && !this.readOnly() && this.model.kind === 'Csv') {
			itemList.push({
				title: t('Move to a CSV file'),
				explain: t('Excel and other apps open it too; this table shows it'),
				separatorBefore: true,
				run: () => this.askFor(t('File name'), 'Table', (name) => void this.moveToFile(name)),
			});
			itemList.push({ title: t('Move to its own note'), explain: t('This note then shows it from there'), run: () => this.askFor(t('Note name'), 'Table', (name) => this.moveOut(name)) });
		}
		if (this.model.kind === 'Csv') itemList.push({ title: this.sourceOpen ? t('Hide the CSV') : t('Show the CSV'), run: () => this.toggleSource() });
		this.openMenu(rect, itemList);
	}

	private toggleSource(): void {
		this.sourceOpen = !this.sourceOpen;
		this.render();
		if (this.sourceOpen) this.root.querySelector<HTMLTextAreaElement>('.oi-table-source')?.focus();
	}

	/** Writes a cell: into the CSV, or into the row's note. */
	private writeCell(row: Row, columnIndex: number, text: string): void {
		const column = this.model.columnList[columnIndex];
		if (!column || column.formula !== undefined) return;
		if (this.model.kind === 'Note') {
			if (!row.path || column.name === 'Name') return;
			// a property the note doesn't have yet would join its list at the end, and the columns (in the order the
			// notes give them) could move: the order they show in is kept on the table first
			const order = this.noteColumnOrder();
			const kept = this.property().get('ColumnOrder');
			const same = Array.isArray(kept) && kept.length === order.length && kept.every((name, index) => String(name) === order[index]);
			if ((row.cellList[column.index] ?? '') === '' && !same) this.setProperty('ColumnOrder', order);
			void this.index()?.setProperty(row.path, new Map([[column.name, propertyValueOf(column, text)]]));
			return;
		}
		this.setBody(setCell(this.model, row.index, column.index, writtenOf(column, text)));
	}

	/** A new row (with some cells set), at the end or after a row. */
	private addRow(cellMap: ReadonlyMap<number, string> = new Map(), after?: Row): void {
		if (this.model.kind === 'Note') {
			const folder = this.noteFolder();
			const index = this.index();
			if (!index || folder === undefined) return;
			const property: PropertyMap = new Map();
			for (const [columnIndex, text] of cellMap) {
				const column = this.model.columnList[columnIndex];
				if (column && column.name !== 'Name') {
					const value = propertyValueOf(column, text);
					if (value !== undefined) property.set(column.name, value);
				}
			}
			// a table of a tag: the new note has the tag, so it is a row here
			const tag = this.noteTag();
			if (tag) {
				const given = property.get('Tag');
				const list = (Array.isArray(given) ? given : given === undefined || given === null ? [] : [given]).map(String);
				if (!list.some((item) => item.toLowerCase() === tag.toLowerCase())) property.set('Tag', [...list, tag]);
			}
			void index.createNote({ folder, name: 'Untitled', property }).then((path) => {
				if (path) index.open(path);
			});
			return;
		}
		const width = Math.max(1, this.model.recordList[0]?.cellList.length ?? 1);
		const cellList = Array.from({ length: width }, (_, index) => '');
		for (const [columnIndex, text] of cellMap) {
			const column = this.model.columnList[columnIndex];
			if (column && column.index >= 0) cellList[column.index] = writtenOf(column, text);
		}
		if (this.model.recordList.length === 0) {
			this.setBody(rewriteRecord({ ...this.model, recordList: [] }, [['Name'], cellList]));
			return;
		}
		const order: (number | readonly string[])[] = this.model.recordList.map((_, index) => index);
		order.splice(after ? after.index + 1 : order.length, 0, cellList);
		this.setBody(rewriteRecord(this.model, order));
	}

	/** Where a table of notes makes new notes: its Source folder. */
	/** Where a new row's note goes: its Source folder, or with a tag, beside this note. */
	private noteFolder(): string | undefined {
		const first = sourcePartList(this.property().get('Source'))[0];
		if (first === undefined) return undefined;
		if (/^tag:/i.test(first)) {
			const path = this.index()?.pathOf(this.context.note) ?? '';
			return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
		}
		return first.replace(/^\/+|\/+$/g, '');
	}

	/** The tag a new row's note gets: the Source's first tag. */
	private noteTag(): string | undefined {
		const tag = sourcePartList(this.property().get('Source')).map((part) => /^tag:\s*#?(.+)$/i.exec(part)?.[1]?.trim()).find(Boolean);
		return tag;
	}

	// ------------------------------------------------------------ drawing

	private render(): void {
		// the table is drawn anew: an open cell's field goes with its cell (opened again if the cell still is)
		this.dropCellField();
		this.renderTable();
		// a column's tag panel follows the table as it is now
		this.drawTagPanel?.();
	}

	private renderTable(): void {
		const focus = document.activeElement;
		const refocus = focus && this.root.contains(focus) && focus instanceof HTMLInputElement ? { field: focus.dataset.field, start: focus.selectionStart, end: focus.selectionEnd } : undefined;
		if (this.from() !== this.linkedFrom) this.relink();
		if (this.from() && this.linkState !== 'Ready') {
			this.root.innerHTML =
				this.linkState === 'Loading'
					? `<p class="oi-table-empty">${t('Loading the table…')}</p>`
					: `<p class="oi-table-empty" data-oi-problem>No table in ${escapeHtml(this.from()!)}: the note may have been renamed or moved, or holds no Table.</p>`;
			return;
		}
		const fileKey = this.file() ? `${this.file()}|${this.sheetName() ?? ''}` : undefined;
		if (fileKey !== this.data?.key) this.loadFile();
		if (this.data && this.data.status !== 'Ready') {
			const message =
				this.data.status === 'Loading'
					? `Reading ${escapeHtml(this.data.source)}…`
					: this.data.status === 'Missing'
						? `${escapeHtml(this.data.source)} is not in the vault.`
						: `Couldn’t read ${escapeHtml(this.data.source)}: ${escapeHtml(this.data.message ?? '')}`;
			this.root.innerHTML = `<p class="oi-table-empty"${this.data.status === 'Loading' ? '' : ' data-oi-problem'}>${message}</p>`;
			return;
		}
		const property = this.property();
		const noteList = property.get('Source') !== undefined ? (this.index()?.noteList() ?? []) : [];
		this.model = readTable(property, this.body(), noteList, this.linked?.path ?? this.index()?.pathOf(this.context.note));
		// dates as the column says, else as Setting or the theme does
		const dateFormat = this.dateFormat();
		for (const column of this.model.columnList) column.dateFormat ??= dateFormat;
		const view = viewOf(this.model, this.search);
		this.shownRowList = view.rowList;
		this.valueOf = view.valueOf;
		this.shownColumnList = this.model.columnList.map((column, index) => (column.hidden ? -1 : index)).filter((index) => index >= 0);
		const show = this.show();
		this.root.dataset.show = show;
		let html = this.barHtml(view.problem);
		if (this.model.columnList.length === 0 && this.model.kind === 'Csv') html += this.emptyHtml();
		else if (show === 'Table') html += this.gridHtml(view.groupList);
		else html += this.cardHtml(show);
		html += `<div class="oi-table-status" aria-live="polite"></div>`;
		if (this.sourceOpen) html += `<textarea class="oi-table-source" data-field="source" spellcheck="false" aria-label="CSV"${this.readOnly() ? ' readonly' : ''}>${escapeHtml(this.body())}</textarea>`;
		if (view.problem) html += `<div class="oi-table-problem" data-oi-problem>${escapeHtml(view.problem)}</div>`;
		this.root.innerHTML = html;
		this.drawPanel();
		this.alignWidth();
		this.paintSelection();
		if (this.editing) this.openEditor(this.editing);
		else if (refocus?.field) {
			const input = this.root.querySelector<HTMLInputElement>(`[data-field="${refocus.field}"]`);
			if (input) {
				input.focus({ preventScroll: true });
				try {
					input.setSelectionRange(refocus.start, refocus.end);
				} catch {
					// not a text field
				}
			}
		}
	}

	/**
	 * Columns of the same kind of value (every date, every number) take one width, the widest one's, so
	 * they line up without your dragging anything; again once the fonts have loaded. A column with a
	 * width of its own (Width: Narrow, Normal, Wide) keeps it.
	 */
	private alignWidth(): void {
		const measure = (): void => {
			const byType = new Map<string, HTMLElement[]>();
			for (const head of this.root.querySelectorAll<HTMLElement>('.oi-table-grid thead th[data-column]')) {
				const type = head.dataset.type ?? '';
				if (!equalWidthTypeSet.has(type) || head.style.width) continue;
				head.style.minWidth = '';
				byType.set(type, [...(byType.get(type) ?? []), head]);
			}
			for (const list of byType.values()) {
				if (list.length < 2) continue;
				const widest = Math.ceil(Math.max(...list.map((head) => head.getBoundingClientRect().width)));
				for (const head of list) head.style.minWidth = `${widest}px`;
			}
		};
		measure();
		void document.fonts?.ready.then(() => {
			if (this.root.isConnected) measure();
		});
	}

	private barHtml(problem: string | undefined): string {
		const readOnly = this.readOnly();
		const show = this.show();
		const segment = showList.map((item) => `<button type="button" class="oi-table-segment${item === show ? ' active' : ''}" data-action="Show" data-show="${item}" aria-pressed="${item === show}">${t(item)}</button>`).join('');
		const chipList: string[] = [];
		const chip = (kind: string, text: string): string =>
			`<span class="oi-table-chip" data-chip="${kind}"><button type="button" class="oi-table-chip-text" data-action="Chip" data-chip="${kind}">${escapeHtml(text)}</button>${readOnly ? '' : `<button type="button" class="oi-table-chip-remove" data-action="ChipRemove" data-chip="${kind}" aria-label="${t('Remove')}">${crossMark}</button>`}</span>`;
		// the filter typed in its chip, said at once when it doesn't read
		if (this.filterDraft !== undefined) {
			const problem = filterProblemOf(this.filterDraft);
			chipList.push(
				`<span class="oi-table-chip oi-table-chip-editing" data-chip="Filter"><span class="oi-table-chip-label">${t('Filter')}:</span><input class="oi-table-chip-input" data-field="filter" value="${escapeHtml(this.filterDraft)}" size="${Math.max(16, this.filterDraft.length + 2)}" spellcheck="false" autocomplete="off" placeholder="Calorie > 300 and Workout = Legs" aria-label="${t('Filter')}"${problem ? ' aria-invalid="true"' : ''}></span>` +
					`<span class="oi-table-chip-problem" aria-live="polite">${escapeHtml(problem ?? '')}</span>`,
			);
		} else if (this.model.filter) chipList.push(chip('Filter', `Filter: ${this.model.filter}`));
		for (const sort of this.model.sortList) chipList.push(chip('Sort', `Sort: ${sort.column} ${sort.down ? '↓' : '↑'}`));
		if (this.model.group) chipList.push(chip('Group', `Group: ${this.model.group.column}${this.model.group.period ? ` by ${this.model.group.period.toLowerCase()}` : ''}`));
		const hiddenCount = this.model.columnList.filter((column) => column.hidden).length;
		if (hiddenCount) chipList.push(chip('Hidden', `${hiddenCount} hidden`));
		// where its notes come from: a chip per folder or tag, × and + to change them (the last one stays)
		if (this.model.kind === 'Note') chipList.push(sourceChipHtml(sourcePartList(this.property().get('Source')), { readOnly, label: t('Rows from'), keepOne: true }));
		if (this.data?.path) {
			const sheetList = this.data.book?.sheetList ?? [];
			const picker =
				sheetList.length > 1
					? `<select class="oi-table-sheet" data-field="sheet" aria-label="${t('Sheet')}">${sheetList.map((sheet) => `<option${sheet.name === this.data!.grid?.sheet.name ? ' selected' : ''}>${escapeHtml(sheet.name)}</option>`).join('')}</select>`
					: '';
			chipList.push(`<span class="oi-table-chip oi-table-chip-source" title="${t('The rows live in this file')}">${t('File')} <button type="button" class="oi-table-link oi-table-file" data-action="OpenFile">${escapeHtml(this.data.path.split('/').pop() ?? '')}</button></span>${picker}`);
		}
		if (this.data?.message) chipList.push(`<span class="oi-table-chip oi-table-problem" data-oi-problem>${escapeHtml(this.data.message)}</span>`);
		if (this.linked) chipList.push(`<span class="oi-table-chip oi-table-chip-source" title="${t('The rows live in this note')}">${t('From')} <a class="oi-table-link" data-oi-link="${escapeHtml(this.linked.path.replace(/\.oi$/, ''))}">${escapeHtml(this.linked.path.replace(/\.oi$/, '').split('/').pop() ?? '')}</a></span>`);
		const typeRow = this.ask?.type
			? `<span class="oi-table-ask-type" role="radiogroup" aria-label="${t('Type')}">${newColumnTypeList.map((type) => `<button type="button" role="radio" data-ask-type="${type}" aria-checked="${this.ask!.type === type}" title="${t(typeTitle[type])}">${typeIcon[type]}<span>${t(typeTitle[type])}</span></button>`).join('')}</span>`
			: '';
		const askHtml = this.ask
			? `<div class="oi-table-ask"><label>${escapeHtml(this.ask.label)}</label><input data-field="ask" value="${escapeHtml(this.ask.value)}" placeholder="${escapeHtml(this.ask.placeholder ?? '')}" spellcheck="false">${typeRow}<button type="button" class="oi-table-button primary" data-action="AskDone">OK</button><button type="button" class="oi-table-button" data-action="AskCancel">${t('Cancel')}</button></div>`
			: '';
		const title = this.title();
		const titleHtml = title
			? `<button type="button" class="oi-table-title" data-action="Title" title="${t('The table\'s title: plots and other notes find it by it')}"${readOnly ? ' disabled' : ''}>${escapeHtml(title)}</button>`
			: readOnly
				? ''
				: `<button type="button" class="oi-table-title oi-table-title-empty" data-action="Title">${t('Add a title')}</button>`;
		return (
			`<div class="oi-table-bar">` +
			titleHtml +
			`<div class="oi-table-segment-row" role="group" aria-label="${t('Layout')}">${segment}</div>` +
			chipList.join('') +
			`<span class="oi-table-bar-space"></span>` +
			`<input class="oi-table-search" data-field="search" type="search" placeholder="${t('Search')}" value="${escapeHtml(this.search)}" aria-label="${t('Search the table')}">` +
			(this.model.kind === 'Csv' ? `<button type="button" class="oi-table-button${this.sourceOpen ? ' active' : ''}" data-action="Source" title="${t('The table\'s CSV')}">CSV</button>` : '') +
			`<button type="button" class="oi-table-icon" data-action="More" title="${t('More')}" aria-label="${t('More')}">${moreMark}</button>` +
			`</div>` +
			askHtml +
			(problem ? '' : '')
		);
	}

	private emptyHtml(): string {
		if (this.readOnly()) return `<p class="oi-table-empty">${t('An empty table.')}</p>`;
		return `<div class="oi-table-empty"><p>${t('An empty table. Paste rows from a spreadsheet, or start with columns:')}</p><button type="button" class="oi-table-button primary" data-action="Start">Name, Date, Number</button></div>`;
	}

	private maxRow(): number {
		const value = this.context.setting('Table.MaxRow');
		return typeof value === 'number' && value > 0 ? value : 100;
	}

	private headerHtml(columnIndex: number, place: number): string {
		const column = this.model.columnList[columnIndex]!;
		const sort = this.model.sortList.find((item) => item.column === column.name);
		const width = column.width ? ` style="width:${column.width}px;min-width:${column.width}px"` : '';
		return `<th data-column="${place}" data-type="${column.valueType}"${width} scope="col"><button type="button" class="oi-table-head" data-action="Header" data-column="${place}" title="${typeTitle[column.type]}${column.formula ? `: ${escapeHtml(column.formula)}` : ''}"><span class="oi-table-type">${typeIcon[column.type]}</span><span class="oi-table-name">${escapeHtml(column.name)}</span>${sort ? `<span class="oi-table-sort">${sort.down ? '↓' : '↑'}</span>` : ''}</button></th>`;
	}

	private gridHtml(groupList: { key: string; label: string; rowList: Row[] }[] | undefined): string {
		const readOnly = this.readOnly();
		const head = this.shownColumnList.map((columnIndex, place) => this.headerHtml(columnIndex, place)).join('');
		const addColumn = readOnly ? '' : `<th class="oi-table-add-column"><button type="button" class="oi-table-icon" data-action="AddColumn" title="${t('Add a column')}" aria-label="${t('Add a column')}">${plusMark}</button></th>`;
		const handleHead = readOnly ? '' : '<th class="oi-table-handle" aria-hidden="true"></th>';
		const columnCount = this.shownColumnList.length + (readOnly ? 0 : 1) + (addColumn ? 1 : 0);
		const limit = this.showAll ? Number.POSITIVE_INFINITY : this.maxRow();
		let body = '';
		let position = 0;
		const rowHtml = (row: Row): string => {
			const at = position++;
			if (at >= limit) return '';
			const valueList = this.valueOf(row);
			const cellHtml = this.shownColumnList
				.map((columnIndex, place) => {
					const column = this.model.columnList[columnIndex]!;
					return `<td data-row="${at}" data-column="${place}" data-type="${column.valueType}" data-oi-own-alt${this.readOnly() ? '' : ` data-oi-drop-text data-oi-alt-part="${t('Cell')}"`}>${this.cellHtml(column, valueList[columnIndex], row)}</td>`;
				})
				.join('');
			const handle = readOnly ? '' : `<td class="oi-table-handle"><button type="button" class="oi-table-row-handle" data-action="RowHandle" data-row="${at}" tabindex="-1" title="${t('Click to pick the row, again for more; drag to move')}" aria-label="Row ${at + 1}">${handleMark}</button></td>`;
			return `<tr data-row="${at}">${handle}${cellHtml}${addColumn ? '<td class="oi-table-add-column"></td>' : ''}</tr>`;
		};
		const orderList: Row[] = [];
		if (groupList) {
			for (const group of groupList) {
				body += `<tr class="oi-table-group"><td colspan="${columnCount}"><span class="oi-table-group-label">${escapeHtml(group.label)}</span><span class="oi-table-group-count">${group.rowList.length}</span></td></tr>`;
				for (const row of group.rowList) {
					orderList.push(row);
					body += rowHtml(row);
				}
				body += this.summaryRowHtml(group.rowList, true, readOnly, addColumn !== '');
			}
		} else
			for (const row of this.shownRowList) {
				orderList.push(row);
				body += rowHtml(row);
			}
		// a row in several groups (a List column) shows once per group; selection follows the order drawn
		this.shownRowList = orderList;
		if (position > limit) body += `<tr class="oi-table-more"><td colspan="${columnCount}"><button type="button" class="oi-table-button" data-action="ShowAll">Show all ${position} rows</button></td></tr>`;
		if (!readOnly && (this.model.kind === 'Csv' || this.noteFolder() !== undefined)) body += `<tr class="oi-table-new"><td colspan="${columnCount}"><button type="button" class="oi-table-new-button" data-action="AddRow">${plusMark}<span>${t('New')}</span></button></td></tr>`;
		const foot = this.summaryRowHtml(this.shownRowList, false, readOnly, addColumn !== '');
		return `<div class="oi-table-scroll"><table class="oi-table-grid"><thead><tr>${handleHead}${head}${addColumn}</tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
	}

	private summaryRowHtml(rowList: readonly Row[], group: boolean, readOnly: boolean, addColumn: boolean): string {
		const anySummary = this.shownColumnList.some((columnIndex) => this.model.columnList[columnIndex]!.summary !== 'None');
		// a row of its own only once a column has one (its menu: Summary)
		if (!anySummary) return '';
		const cellHtml = this.shownColumnList
			.map((columnIndex, place) => {
				const column = this.model.columnList[columnIndex]!;
				const value = summarize(
					column.summary,
					rowList.map((row) => this.valueOf(row)[columnIndex]),
				);
				const text = column.summary === 'None' ? '' : summaryText(column, column.summary, value);
				const label = column.summary === 'None' ? '' : `<span class="oi-table-summary-label">${escapeHtml(t(shortSummary(column.summary)))}</span>`;
				if (group) return `<td class="oi-table-summary" data-foot-column="${place}">${label}${escapeHtml(text)}</td>`;
				return `<td class="oi-table-summary" data-foot-column="${place}">${readOnly ? `${label}${escapeHtml(text)}` : `<button type="button" class="oi-table-summary-button" data-action="Summary" data-column="${place}" title="${t('Summary')}">${label}${escapeHtml(text) || `<span class="oi-table-summary-hint">${t('Summary')}</span>`}</button>`}</td>`;
			})
			.join('');
		return `<tr class="${group ? 'oi-table-subtotal' : 'oi-table-footer'}">${readOnly ? '' : '<td class="oi-table-handle"></td>'}${cellHtml}${addColumn ? '<td class="oi-table-add-column"></td>' : ''}</tr>`;
	}

	private cellHtml(column: ColumnInfo, value: TableCell, row: Row): string {
		if (column.valueType === 'Checkbox' && column.formula === undefined) {
			return `<input type="checkbox" class="oi-table-check" data-action="Check"${value === 1 ? ' checked' : ''}${this.readOnly() ? ' disabled' : ''} aria-label="${escapeHtml(column.name)}">`;
		}
		if (value === undefined) return '';
		if (column.type === 'Tag') {
			const list = Array.isArray(value) ? value : [String(value)];
			return list.map((item) => this.pillHtml(column, item)).join('');
		}
		if (column.type === 'Link') {
			const target = row.path && column.name === 'Name' && this.model.kind === 'Note' ? row.path.replace(/\.oi$/, '') : String(value);
			const label = target.split('/').pop() ?? target;
			return `<a class="oi-table-link" data-oi-link="${escapeHtml(target)}">${escapeHtml(label)}</a>`;
		}
		// text a click types in, at the character clicked: lit under the pointer (data-oi-text), as a paragraph's is
		// a value typed into (the picked cell's text lights as you point, and a click there types at that place)
		const typed = !this.readOnly() && column.formula === undefined && column.valueType !== 'Checkbox' && !(this.model.kind === 'Note' && column.name === 'Name');
		// lit as you point in every cell, so what is where can be found (a click picks the cell, a second types there)
		const mark = typed ? ' data-oi-text' : '';
		// Text: drawn as a paragraph's line; Math, Chem, Code: each cell as that block inline (its module off: as it is)
		if (column.formula === undefined && typeof value === 'string' && value !== '') {
			if (column.type === 'Text') {
				// a whole cell that is one block (Chem: -30 (<90 O) -330 -30, Math {Limit: Above}: x^^2): that block, in line
				const whole = /^([A-Z][A-Za-z0-9]*)\s*(\{[^{}]*\})?\s*:\s+(\S[\s\S]*)$/.exec(value);
				if (whole) {
					const drawn = this.context.renderInline(whole[1]!, whole[3]!, propertyMapOf(whole[2]), value.length - whole[3]!.length);
					if (drawn !== undefined) return `<span class="oi-table-rich"${mark}>${drawn}</span>`;
				}
				if (/[*_`~=[{#$<!\\]|https?:/.test(value)) return `<span class="oi-table-rich"${mark}>${this.context.renderInlineText?.(value, 0) ?? escapeHtml(value)}</span>`;
			}
			if (column.type === 'Math' || column.type === 'Chem' || column.type === 'Code') {
				// the column says what it is: a cell needs no Chem: of its own (one written anyway is left out)
				const body = value.replace(new RegExp(`^${column.type}\\s*:\\s*`), '');
				const drawn = this.context.renderInline(column.type, body, new Map(), value.length - body.length);
				if (drawn !== undefined) return `<span class="oi-table-rich"${mark}>${drawn}</span>`;
			}
		}
		// text drawn as it is written: a click in it puts the caret on that character
		const shown = formatValue(column, value);
		const written = row.cellList[column.index] ?? '';
		if (shown === written) return `<span class="oi-table-text"${mark}>${escapeHtml(shown)}</span>`;
		// a number or a date shown its own way (1,200.5 kcal, Nov 4, 2026): a click finds its place in what is written
		const order = (column.valueType === 'Date' || column.valueType === 'DateTime') && column.dateFormat ? ` data-order="${dateOrderOf[column.dateFormat]}"` : '';
		// a month's name lights as a whole (a click on it goes to the nearer end of the month written)
		const drawn = order ? escapeHtml(shown).replace(/[A-Za-z]+/g, (word) => `<span data-oi-whole>${word}</span>`) : escapeHtml(shown);
		return typed ? `<span class="oi-table-value"${mark}${order} data-written="${escapeHtml(written)}">${drawn}</span>` : drawn;
	}

	private cardHtml(show: Show): string {
		const readOnly = this.readOnly();
		const titleIndex = this.shownColumnList[0] ?? 0;
		const card = (row: Row, at: number): string => {
			const valueList = this.valueOf(row);
			const title = this.model.columnList[titleIndex] ? this.cellHtml(this.model.columnList[titleIndex]!, valueList[titleIndex], row) : '';
			const fieldList = this.shownColumnList
				.slice(1)
				.filter((columnIndex) => valueList[columnIndex] !== undefined && valueList[columnIndex] !== '' && !(Array.isArray(valueList[columnIndex]) && (valueList[columnIndex] as string[]).length === 0))
				.filter((columnIndex) => !(show === 'Board' && this.boardColumn() === columnIndex))
				.map((columnIndex) => {
					const column = this.model.columnList[columnIndex]!;
					return `<div class="oi-table-field"><span class="oi-table-field-name">${escapeHtml(column.name)}</span><span class="oi-table-field-value">${this.cellHtml(column, valueList[columnIndex], row)}</span></div>`;
				})
				.join('');
			return `<div class="oi-table-card" data-row="${at}" tabindex="0"><div class="oi-table-card-title">${title || `<span class="oi-table-untitled">${t('Untitled')}</span>`}</div>${fieldList}</div>`;
		};
		const newButton = (value?: string): string =>
			readOnly || (this.model.kind === 'Note' && this.noteFolder() === undefined) ? '' : `<button type="button" class="oi-table-new-button" data-action="AddRow"${value !== undefined ? ` data-lane="${escapeHtml(value)}"` : ''}>${plusMark}<span>${t('New')}</span></button>`;
		if (show === 'Board') {
			const columnIndex = this.boardColumn();
			if (columnIndex === undefined) return `<p class="oi-table-empty">${t('A Board needs a Tag column to make its lanes (or Group: a column).')}</p>`;
			const column = this.model.columnList[columnIndex]!;
			const laneList = [...column.choiceList];
			const laneMap = new Map<string, string[]>(laneList.map((lane) => [lane.toLowerCase(), []]));
			const noneList: string[] = [];
			this.shownRowList.forEach((row, at) => {
				// a card with several tags is in each of their lanes
				const value = this.valueOf(row)[columnIndex];
				const keyList = (Array.isArray(value) ? value : value === undefined || value === '' ? [] : [String(value)]).map((key) => key.toLowerCase()).filter((key) => laneMap.has(key));
				if (keyList.length === 0) noneList.push(card(row, at));
				for (const key of keyList) laneMap.get(key)!.push(card(row, at));
			});
			const lane = (title: string, value: string, cardList: string[], hue: number): string =>
				`<div class="oi-table-lane" data-lane="${escapeHtml(value)}"><div class="oi-table-lane-head">${value ? this.pillHtml(column, title) : `<span class="oi-table-pill" data-hue="${hue}">${escapeHtml(title)}</span>`}<span class="oi-table-group-count">${cardList.length}</span></div><div class="oi-table-lane-body">${cardList.join('')}${newButton(value)}</div></div>`;
			const laneHtml = laneList.map((value) => lane(value, value, laneMap.get(value.toLowerCase()) ?? [], hueOf(column.choiceList, value))).join('');
			return `<div class="oi-table-board" data-column="${columnIndex}">${noneList.length ? lane(`No ${column.name}`, '', noneList, -1) : ''}${laneHtml}</div>`;
		}
		const cardList = this.shownRowList.map(card).join('');
		return `<div class="oi-table-${show === 'Gallery' ? 'gallery' : 'list'}">${cardList}${newButton()}</div>`;
	}

	/** The column a Board's lanes come from: its Group, else the first Tag column. */
	private boardColumn(): number | undefined {
		const group = this.model.group ? this.model.columnList.findIndex((column) => column.name === this.model.group!.column) : -1;
		if (group >= 0) return group;
		const choice = this.model.columnList.findIndex((column) => column.type === 'Tag');
		return choice >= 0 ? choice : undefined;
	}

	/**
	 * The Analyze panel or a row's form, over the page and everything on it (a block's edge doesn't cut it):
	 * where it was dragged to by its head, else beside the table's top. The table's own listeners work in it.
	 */
	private drawPanel(): void {
		const html = this.analyze !== undefined ? this.analyzeHtml(this.analyze) : this.rowForm ? this.rowFormHtml(this.rowForm) : '';
		if (!html || !this.root.isConnected) {
			this.panel?.remove();
			this.panel = undefined;
			this.panelAt = undefined;
			return;
		}
		let panel = this.panel;
		const focus = panel && document.activeElement instanceof HTMLInputElement && panel.contains(document.activeElement) ? document.activeElement.dataset.field : undefined;
		if (!panel) {
			panel = document.createElement('div');
			panel.className = 'oi-table-float';
			panel.dataset.oiKeepEditor = '';
			for (const [type, listener] of this.listenerList) panel.addEventListener(type, listener);
			panel.addEventListener('pointerdown', (event) => this.dragPanel(event));
			document.body.append(panel);
			this.panel = panel;
		}
		panel.innerHTML = html;
		if (!this.panelAt) {
			const rect = this.root.getBoundingClientRect();
			const box = panel.getBoundingClientRect();
			this.panelAt = { left: Math.max(8, Math.min(rect.right - box.width, window.innerWidth - box.width - 8)), top: Math.max(8, Math.min(rect.top + 36, window.innerHeight - box.height - 8)) };
		}
		panel.style.left = `${this.panelAt.left}px`;
		panel.style.top = `${this.panelAt.top}px`;
		if (focus) panel.querySelector<HTMLInputElement>(`[data-field="${focus}"]`)?.focus({ preventScroll: true });
	}

	/** A press on the floating panel's head (not its buttons) moves it with the pointer. */
	private dragPanel(event: PointerEvent): void {
		const panel = this.panel;
		const head = (event.target as Element).closest('.oi-table-panel-head');
		if (!panel || !head || (event.target as Element).closest('button, a, input') || event.button !== 0) return;
		event.preventDefault();
		const start = { x: event.clientX, y: event.clientY, left: panel.offsetLeft, top: panel.offsetTop };
		panel.classList.add('oi-table-float-moving');
		const move = (next: PointerEvent): void => {
			const left = Math.max(0, Math.min(window.innerWidth - 40, start.left + next.clientX - start.x));
			const top = Math.max(0, Math.min(window.innerHeight - 30, start.top + next.clientY - start.y));
			this.panelAt = { left, top };
			panel.style.left = `${left}px`;
			panel.style.top = `${top}px`;
		};
		const up = (): void => {
			panel.classList.remove('oi-table-float-moving');
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
	}

	private analyzeHtml(columnIndex: number): string {
		const column = this.model.columnList[columnIndex];
		if (!column) return '';
		const stat = statisticsOf(this.shownRowList.map((row) => this.valueOf(row)[columnIndex]));
		const format = (value: number): string => formatValue(column, Math.round(value * 1000) / 1000);
		let body = `<p>${t('No numbers in this column.')}</p>`;
		if (stat) {
			const top = Math.max(...stat.bin.map((bin) => bin.count), 1);
			const bar = stat.bin
				.map((bin) => `<div class="oi-table-histogram-bar" style="--oi-share:${(bin.count / top).toFixed(3)}" title="${escapeHtml(`${format(bin.from)} – ${format(bin.to)}: ${bin.count}`)}">${bin.count ? `<span>${bin.count}</span>` : ''}</div>`)
				.join('');
			const line = (label: string, value: string): string => `<div class="oi-table-stat"><span>${label}</span><b>${escapeHtml(value)}</b></div>`;
			body =
				`<div class="oi-table-stat-grid">${line('Count', String(stat.count))}${line('Mean', format(stat.mean))}${line('Median', format(stat.median))}${line('Std. deviation', format(stat.deviation))}${line('Min', format(stat.min))}${line('Max', format(stat.max))}${line('Q1', format(stat.q1))}${line('Q3', format(stat.q3))}</div>` +
				`<h4 class="oi-table-histogram-title">${t('How the values spread')}</h4>` +
				`<div class="oi-table-histogram" role="img" aria-label="${t('Histogram')}">${bar}</div>` +
				`<div class="oi-table-histogram-axis"><span>${escapeHtml(format(stat.min))}</span><span>${escapeHtml(format(stat.max))}</span></div>` +
				`<p class="oi-table-panel-note">${t('Each bar is a range of values, from the smallest to the largest; its height, and the number over it, how many rows fall in it.')}</p>`;
		}
		return `<div class="oi-table-card-panel" role="dialog" aria-label="Analyze ${escapeHtml(column.name)}"><div class="oi-table-panel-head"><b>${escapeHtml(column.name)}</b><span class="oi-table-panel-note">${this.shownRowList.length} rows shown</span><button type="button" class="oi-table-icon" data-action="PanelClose" aria-label="${t('Close')}">${crossMark}</button></div>${body}</div>`;
	}

	private rowFormHtml(row: Row): string {
		const readOnly = this.readOnly();
		const valueList = this.valueOf(row);
		const fieldList = this.model.columnList
			.map((column, columnIndex) => {
				const value = valueList[columnIndex];
				const editable = !readOnly && column.formula === undefined && !(this.model.kind === 'Note' && column.name === 'Name');
				let input: string;
				if (!editable) input = `<span class="oi-table-form-value">${this.cellHtml(column, value, row)}</span>`;
				else if (column.valueType === 'Checkbox') input = `<input type="checkbox" data-field="form:${columnIndex}" data-form="${columnIndex}"${value === 1 ? ' checked' : ''}>`;
				else input = this.inputHtml(column, row.cellList[column.index] ?? '', `form:${columnIndex}`, columnIndex);
				return `<label class="oi-table-form-row"><span class="oi-table-field-name">${typeIcon[column.type]}${escapeHtml(column.name)}</span>${input}</label>`;
			})
			.join('');
		const open = row.path ? `<button type="button" class="oi-table-button" data-action="OpenNote">${t('Open note')}</button>` : '';
		return `<div class="oi-table-card-panel oi-table-form" role="dialog" aria-label="${t('Row')}"><div class="oi-table-panel-head"><b>${t('Row')}</b>${open}<button type="button" class="oi-table-icon" data-action="PanelClose" aria-label="${t('Close')}">${crossMark}</button></div>${fieldList}</div>`;
	}

	/** An input for a cell's text, by its column's type. */
	private inputHtml(column: ColumnInfo, text: string, field: string, columnIndex: number): string {
		const list = column.type === 'Tag' ? ' data-tag-field' : '';
		if (column.type === 'Date' && /^\d{4}-\d{2}-\d{2}$/.test(text.trim()) === (text.trim() !== '')) return `<input type="date" class="oi-table-input" data-field="${field}" data-form="${columnIndex}" value="${escapeHtml(text.trim())}">`;
		if (column.type === 'DateTime') {
			const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/.exec(text.trim());
			if (match || text.trim() === '') return `<input type="datetime-local" class="oi-table-input" data-field="${field}" data-form="${columnIndex}" data-kind="DateTime" value="${match ? `${match[1]}T${match[2]!.padStart(2, '0')}:${match[3]}` : ''}">`;
		}
		// typing help: a Math column's cell is all math (the \ list, shortcuts); a Text one has {Math: …} in it
		const typing = column.type === 'Math' ? ' data-oi-typing="Math"' : column.type === 'Text' ? ' data-oi-typing="Text"' : '';
		return `<input class="oi-table-input" data-field="${field}" data-form="${columnIndex}" value="${escapeHtml(text)}"${list}${typing} spellcheck="false" autocomplete="off">`;
	}

	// ------------------------------------------------------------ selection and typing

	private cellElement(place: Place): HTMLElement | null {
		return this.root.querySelector<HTMLElement>(`td[data-row="${place.row}"][data-column="${place.column}"]`);
	}

	private paintSelection(): void {
		for (const element of this.root.querySelectorAll('.oi-table-selected, .oi-table-active, .oi-table-line-selected')) element.classList.remove('oi-table-selected', 'oi-table-active', 'oi-table-line-selected', 'oi-table-edge-top', 'oi-table-edge-bottom', 'oi-table-edge-left', 'oi-table-edge-right');
		this.root.classList.remove('oi-table-many');
		for (const element of this.root.querySelectorAll('td[data-oi-text]')) element.removeAttribute('data-oi-text');
		for (const element of this.root.querySelectorAll('td[data-oi-alt-group]')) element.removeAttribute('data-oi-alt-group');
		const status = this.root.querySelector<HTMLElement>('.oi-table-status');
		// cells picked: the table, if it was picked as a block, lets go (Delete and the arrows act on the cells)
		if (this.selection && this.root.closest('.oi-frame')?.hasAttribute('data-oi-selected')) this.root.dispatchEvent(new CustomEvent(selectBlockEvent, { detail: false, bubbles: true }));
		if (!this.selection) {
			if (status) status.textContent = '';
			return;
		}
		const { anchor, focus } = this.selection;
		const rowLow = Math.min(anchor.row, focus.row);
		const rowHigh = Math.max(anchor.row, focus.row);
		const columnLow = Math.min(anchor.column, focus.column);
		const columnHigh = Math.max(anchor.column, focus.column);
		const numberList: number[] = [];
		let filled = 0;
		// several cells: one outline around them all (the cell typed into is left untinted inside it)
		const many = rowHigh > rowLow || columnHigh > columnLow;
		this.root.classList.toggle('oi-table-many', many);
		for (let row = rowLow; row <= rowHigh; row++) {
			for (let column = columnLow; column <= columnHigh; column++) {
				const cell = this.cellElement({ row, column });
				cell?.classList.add('oi-table-selected');
				// several picked: Alt over one outlines them all (they move together)
				if (cell && many) cell.dataset.oiAltGroup = t('Cells');
				if (cell && many) {
					cell.classList.toggle('oi-table-edge-top', row === rowLow);
					cell.classList.toggle('oi-table-edge-bottom', row === rowHigh);
					cell.classList.toggle('oi-table-edge-left', column === columnLow);
					cell.classList.toggle('oi-table-edge-right', column === columnHigh);
				}
				const columnIndex = this.shownColumnList[column];
				const shownRow = this.shownRowList[row];
				if (columnIndex === undefined || !shownRow) continue;
				const value = this.valueOf(shownRow)[columnIndex];
				if (value !== undefined && value !== '') filled++;
				const type = this.model.columnList[columnIndex]!.valueType;
				if (typeof value === 'number' && type !== 'Date' && type !== 'DateTime' && type !== 'Checkbox') numberList.push(value);
			}
		}
		const active = this.cellElement(focus);
		active?.classList.add('oi-table-active');
		const whole = this.selection.whole;
		// whole rows or columns: their handles and headers lit too
		if (whole === 'Row') for (let row = rowLow; row <= rowHigh; row++) this.root.querySelector(`tbody tr[data-row="${row}"]`)?.classList.add('oi-table-line-selected');
		if (whole === 'Column') for (let column = columnLow; column <= columnHigh; column++) this.root.querySelector(`thead th[data-column="${column}"]`)?.classList.add('oi-table-line-selected');
		// one cell picked: a click in its text types there, at that character (lit as you point, as in text)
		const single = rowHigh === rowLow && columnHigh === columnLow && !whole;
		if (single && active && !this.editing && this.textCell(focus)) active.setAttribute('data-oi-text', '');
		if (status) {
			if (!many) status.textContent = '';
			else {
				const sum = numberList.reduce((total, value) => total + value, 0);
				const part = whole === 'Row' ? [rowHigh === rowLow ? t('1 row') : tr`${rowHigh - rowLow + 1} rows`] : whole === 'Column' ? [columnHigh === columnLow ? t('1 column') : tr`${columnHigh - columnLow + 1} columns`] : [];
				part.push(`Count ${filled}`);
				if (numberList.length) part.push(`Sum ${round(sum)}`, `Average ${round(sum / numberList.length)}`);
				status.textContent = part.join(' · ');
			}
		}
	}

	private select(place: Place | undefined, extend = false): void {
		if (!place) this.selection = undefined;
		else if (extend && this.selection) this.selection = { anchor: this.selection.whole ? this.clampPlace(this.selection.anchor) : this.selection.anchor, focus: place };
		else this.selection = { anchor: place, focus: place };
		this.paintSelection();
	}

	/** Whole rows (or columns) from the one picked before to `at`, as a spreadsheet's row numbers and column letters pick them. */
	private selectWhole(whole: 'Row' | 'Column', at: number, extend = false): void {
		const lastRow = this.shownRowList.length - 1;
		const lastColumn = this.shownColumnList.length - 1;
		if (lastRow < 0 || lastColumn < 0) return;
		const kept = extend && this.selection?.whole === whole ? this.selection : undefined;
		if (whole === 'Row') {
			const from = kept ? kept.anchor.row : at;
			this.selection = { anchor: { row: from, column: 0 }, focus: { row: at, column: lastColumn }, whole };
		} else {
			const from = kept ? kept.anchor.column : at;
			this.selection = { anchor: { row: 0, column: from }, focus: { row: lastRow, column: at }, whole };
		}
		this.paintSelection();
		this.root.focus({ preventScroll: true });
	}

	/** The rows and columns picked (places as shown), low to high. */
	private selectedRange(): { rowLow: number; rowHigh: number; columnLow: number; columnHigh: number } | undefined {
		if (!this.selection) return undefined;
		const { anchor, focus } = this.selection;
		return { rowLow: Math.min(anchor.row, focus.row), rowHigh: Math.max(anchor.row, focus.row), columnLow: Math.min(anchor.column, focus.column), columnHigh: Math.max(anchor.column, focus.column) };
	}

	/** Whether row (or column) `at` is among whole ones picked. */
	private wholeSelected(whole: 'Row' | 'Column', at: number): boolean {
		const range = this.selectedRange();
		if (!range || this.selection?.whole !== whole) return false;
		return whole === 'Row' ? at >= range.rowLow && at <= range.rowHigh : at >= range.columnLow && at <= range.columnHigh;
	}

	private inSelection(place: Place): boolean {
		const range = this.selectedRange();
		return range !== undefined && place.row >= range.rowLow && place.row <= range.rowHigh && place.column >= range.columnLow && place.column <= range.columnHigh;
	}

	/** A cell typed into as text (not a checkbox, tags, a formula, or a note's name). */
	private textCell(place: Place): boolean {
		const column = this.model.columnList[this.shownColumnList[place.column] ?? -1];
		return column !== undefined && column.formula === undefined && column.valueType !== 'Checkbox' && column.type !== 'Tag' && !(this.model.kind === 'Note' && column.name === 'Name');
	}

	/** The picked rows of a CSV or a data file (their records), which can be taken out or copied. */
	private selectedRowList(): Row[] {
		const range = this.selectedRange();
		if (!range) return [];
		return this.shownRowList.slice(range.rowLow, range.rowHigh + 1);
	}

	/** The picked columns (shown ones). */
	private selectedColumnList(): ColumnInfo[] {
		const range = this.selectedRange();
		if (!range) return [];
		return this.shownColumnList.slice(range.columnLow, range.columnHigh + 1).map((index) => this.model.columnList[index]!).filter(Boolean);
	}

	/** Rows can be taken out: a CSV's or a data file's (a table of notes lists notes, which stay). */
	private rowsRemovable(): boolean {
		return !this.readOnly() && this.model.kind === 'Csv';
	}

	/** A column can be taken out: a CSV's own, or a formula column. */
	private columnRemovable(column: ColumnInfo): boolean {
		return !this.readOnly() && ((this.model.kind === 'Csv' && column.index >= 0) || column.formula !== undefined);
	}

	/** Takes the picked rows out, as one undo step. */
	private deleteSelectedRow(): void {
		const rowList = this.selectedRowList();
		if (!rowList.length || !this.rowsRemovable()) return;
		const gone = new Set(rowList.map((row) => row.index));
		this.selection = undefined;
		this.setBody(rewriteRecord(this.model, this.model.recordList.map((_, index) => index).filter((index) => !gone.has(index))));
	}

	/** Takes the picked columns out (those that can be), as one undo step. */
	private deleteSelectedColumn(): void {
		const columnList = this.selectedColumnList().filter((column) => this.columnRemovable(column));
		if (!columnList.length) return;
		this.selection = undefined;
		this.noteModel().transact(() => {
			let body = this.body();
			// from the right, so each place still points at its column
			for (const column of [...columnList].sort((left, right) => right.index - left.index)) if (column.index >= 0) body = removeColumn(readTable(this.property(), body), column.index);
			this.setBody(body);
			const columnMap = this.property().get('Column');
			if (columnMap instanceof Map) {
				const next = new Map(columnMap as PropertyMap);
				for (const column of columnList) next.delete(column.name);
				this.setProperty('Column', next.size ? next : undefined);
			}
		});
	}

	/** Copies `count` empty records (or the picked rows themselves) in at a record's place, as one undo step. */
	private insertRow(at: number, rowList: readonly Row[] = [], count = 1): void {
		const order: (number | readonly string[])[] = this.model.recordList.map((_, index) => index);
		// an empty row has a cell for each column (written `,`, not `""`)
		const width = Math.max(1, this.model.recordList[0]?.cellList.length ?? 1);
		order.splice(at, 0, ...(rowList.length ? rowList.map((row) => [...row.cellList]) : Array.from({ length: count }, () => Array.from({ length: width }, () => ''))));
		this.setBody(rewriteRecord(this.model, order));
	}

	/**
	 * The menu for what is picked (a right-click, or a second click on a row's handle): open a row, clear
	 * the cells, add or take out rows and columns. Taking out works on whole rows and columns of a CSV.
	 */
	private selectionMenu(at: { clientX: number; clientY: number } | DOMRect): void {
		const rowList = this.selectedRowList();
		const columnList = this.selectedColumnList();
		if (!rowList.length || !columnList.length) return;
		const itemList: MenuEntry[] = [];
		const one = rowList.length === 1 ? rowList[0]! : undefined;
		if (one) {
			itemList.push({ title: t('Open as a form'), run: () => this.openRowForm(one) });
			if (one.path) itemList.push({ title: t('Open note'), run: () => this.index()?.open(one.path!) });
		}
		if (!this.readOnly()) {
			const cellCount = rowList.length * columnList.length;
			itemList.push({ title: cellCount === 1 ? t('Clear the cell') : tr`Clear ${cellCount} cells`, separatorBefore: itemList.length > 0, run: () => this.clearSelected() });
			if (this.rowsRemovable() && !this.model.sortList.length && !this.model.group && !this.search) {
				const top = rowList[0]!.index;
				const bottom = rowList.at(-1)!.index;
				const count = rowList.length;
				itemList.push(
					{ title: count === 1 ? t('Insert a row above') : tr`Insert ${count} rows above`, separatorBefore: true, run: () => this.insertRow(top, [], count) },
					{ title: count === 1 ? t('Insert a row below') : tr`Insert ${count} rows below`, run: () => this.insertRow(bottom + 1, [], count) },
					{ title: count === 1 ? t('Duplicate the row') : tr`Duplicate ${count} rows`, run: () => this.insertRow(bottom + 1, rowList) },
				);
			}
			if (this.rowsRemovable()) itemList.push({ title: rowList.length === 1 ? t('Delete the row') : tr`Delete ${rowList.length} rows`, danger: true, separatorBefore: true, run: () => this.deleteSelectedRow() });
			const removable = columnList.filter((column) => this.columnRemovable(column));
			if (removable.length) itemList.push({ title: removable.length === 1 ? tr`Delete the column ${removable[0]!.name}` : tr`Delete ${removable.length} columns`, danger: true, ...(this.rowsRemovable() ? {} : { separatorBefore: true }), run: () => this.deleteSelectedColumn() });
			if (this.selection?.whole === 'Column') {
				const name = columnList.map((column) => column.name);
				itemList.push({ title: name.length === 1 ? t('Hide the column') : tr`Hide ${name.length} columns`, run: () => this.setProperty('Hidden', [...this.model.columnList.filter((column) => column.hidden).map((column) => column.name), ...name]) });
			}
		}
		if (itemList.length) this.openMenu(at, itemList);
	}

	private clampPlace(place: Place): Place {
		return { row: Math.max(0, Math.min(place.row, this.shownRowList.length - 1)), column: Math.max(0, Math.min(place.column, this.shownColumnList.length - 1)) };
	}

	/** Opens the cell editor in place (an input over the cell): typing replaces (`initial`), else the caret goes to `caret` (or the end). */
	private openEditor(place: Place, initial?: string, caret?: number): void {
		const row = this.shownRowList[place.row];
		const columnIndex = this.shownColumnList[place.column];
		const cell = this.cellElement(place);
		if (!row || columnIndex === undefined || !cell || this.readOnly()) {
			this.editing = undefined;
			return;
		}
		const column = this.model.columnList[columnIndex]!;
		if (column.formula !== undefined || column.valueType === 'Checkbox' || (this.model.kind === 'Note' && column.name === 'Name')) {
			this.editing = undefined;
			this.select(place);
			return;
		}
		if (column.type === 'Tag') {
			// chips and a field: a comma or Enter makes what is typed a tag (spaces stay in it)
			this.editing = place;
			this.select(place);
			const text = row.cellList[column.index] ?? '';
			cell.classList.add('oi-table-editing');
			this.tagDraft = tagListOf(text);
			this.drawTagEditor(cell, column, columnIndex, initial ?? '', text);
			return;
		}
		this.editing = place;
		this.select(place);
		const text = row.cellList[column.index] ?? '';
		cell.classList.add('oi-table-editing');
		// a Text or Math cell: a text field from the app, so a Text cell looks as it is drawn while typed in (bold,
		// links, $x^2$) and a Math cell gets the math typing and colored brackets
		const field = this.cellFieldFor(column, initial ?? text);
		const box = editorBoxIn(cell);
		if (field) {
			box.append(field.element);
			field.element.dataset.field = 'cell';
			field.element.dataset.committed = text;
			this.cellField = field;
			if (column.type === 'Date' || column.type === 'DateTime') box.append(this.datePicker(field));
			field.refresh();
			field.focus({ preventScroll: true });
			const end = field.value.length;
			const at = initial !== undefined || caret === undefined ? end : Math.max(0, Math.min(end, caret));
			field.setSelectionRange(at, at);
			return;
		}
		box.innerHTML = this.inputHtml(column, initial ?? text, 'cell', columnIndex);
		const input = box.querySelector<HTMLInputElement>('input')!;
		input.dataset.committed = text;
		input.focus({ preventScroll: true });
		if (input.type === 'text') {
			const end = input.value.length;
			const at = initial !== undefined || caret === undefined ? end : Math.max(0, Math.min(end, caret));
			input.setSelectionRange(at, at);
		}
	}

	/**
	 * A text field for a cell typed as text (a number and a date too, as in a spreadsheet), from the app;
	 * undefined where the app has none (a test): an input then.
	 */
	private cellFieldFor(column: ColumnInfo, text: string): TextField | undefined {
		if (!this.context.textField) return undefined;
		const math = column.type === 'Math';
		const kind = math ? { typing: 'Math' as const, highlight: 'Math' as const } : column.type === 'Text' ? { typing: 'Text' as const, preview: 'Markdown' as const } : {};
		return this.context.textField({
			text,
			className: 'oi-source oi-table-cell-field',
			label: column.name,
			spellcheck: column.type === 'Text' || column.type === 'Plain',
			...kind,
			// written when the cell closes (Enter, Tab, a click elsewhere), as an input's is
			onChange: () => undefined,
			// the table's keys (Enter, Tab, arrows, Esc), before the field's own
			onKey: (event) => this.onKey(event),
			onBlur: () => undefined,
		});
	}

	/** A calendar button beside a date cell's text: a month to pick a day from, in the theme's look (date-popup.ts). */
	private datePicker(field: TextField): HTMLElement {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'oi-table-icon oi-table-date-pick';
		button.title = t('Pick a date');
		button.setAttribute('aria-label', t('Pick a date'));
		button.innerHTML = typeIcon.Date;
		// the caret stays in the text
		button.addEventListener('pointerdown', (event) => event.preventDefault());
		button.addEventListener('click', () => {
			if (this.datePopup) {
				this.closeDatePopup();
				return;
			}
			this.datePopup = new DatePopup(button.closest('td') ?? button, {
				value: field.value,
				weekStart: this.context.setting('Calendar.WeekStart') === 'Sunday' ? 6 : 0,
				// a day picked is written, and the cell closes (still picked)
				onPick: (text) => {
					field.setValue(text);
					this.closeDatePopup();
					this.commitEditor();
				},
			});
		});
		return button;
	}

	private closeDatePopup(): void {
		this.datePopup?.close();
		this.datePopup = undefined;
	}

	/** The open cell's field, put away (its text was read, or isn't wanted). */
	private dropCellField(): void {
		this.closeDatePopup();
		const field = this.cellField;
		this.cellField = undefined;
		field?.destroy();
	}

	/** The tag editor in a cell: its chips (with ×), a field that suggests the column's tags and then the vault's, and a menu of them all. */
	private drawTagEditor(cell: HTMLElement, column: ColumnInfo, columnIndex: number, typed: string, committed: string): void {
		this.stopTagCombo?.();
		cell.innerHTML =
			`<div class="oi-table-tag-editor">${this.tagDraft.map((tag, index) => this.pillHtml(column, tag, index)).join('')}` +
			`<input class="oi-table-input oi-table-tag-input" data-field="cell" data-tag value="${escapeHtml(typed)}" size="${Math.max(6, typed.length + 2)}" spellcheck="false" autocomplete="off" placeholder="${this.tagDraft.length ? '' : t('Tag, tag')}" aria-label="${escapeHtml(tr`Tags of ${column.name}`)}">` +
			`<button type="button" class="oi-table-tag-more" data-tag-menu tabindex="-1" title="${t('All tags')}" aria-label="${t('All tags')}">${moreMark}</button></div>`;
		const input = cell.querySelector<HTMLInputElement>('input')!;
		input.dataset.committed = committed;
		input.dataset.column = String(columnIndex);
		this.stopTagCombo = comboField(this.menu(), input, {
			sort: false,
			openOnFocus: typed !== '' || this.tagDraft.length > 0,
			itemList: () => this.tagOfferList(column, this.tagDraft),
			onPick: (tag) => {
				this.tagDraft = tagListOf(tagText([...this.tagDraft, tag]));
				this.redrawTagEditor(input, '');
			},
		});
		input.focus({ preventScroll: true });
		input.setSelectionRange(input.value.length, input.value.length);
	}

	/** Tags to suggest for a cell: the column's (in its order), then every other tag of the vault, by name. */
	private tagOfferList(column: ColumnInfo, chosenList: readonly string[]): { title: string; hint?: string }[] {
		const chosen = new Set(chosenList.map((tag) => tag.toLowerCase()));
		const seen = new Set<string>();
		const list: { title: string; hint?: string }[] = [];
		for (const tag of column.choiceList) {
			if (chosen.has(tag.toLowerCase()) || seen.has(tag.toLowerCase())) continue;
			seen.add(tag.toLowerCase());
			list.push({ title: tag });
		}
		const countMap = new Map<string, { tag: string; count: number }>();
		for (const note of this.index()?.noteList() ?? []) {
			for (const tag of note.tagList) {
				const key = tag.toLowerCase();
				if (chosen.has(key) || seen.has(key)) continue;
				const entry = countMap.get(key) ?? { tag, count: 0 };
				entry.count++;
				countMap.set(key, entry);
			}
		}
		const rest = [...countMap.values()].sort((left, right) => left.tag.localeCompare(right.tag, undefined, { sensitivity: 'base', numeric: true }));
		rest.forEach((entry, index) => list.push({ title: entry.tag, hint: index === 0 && list.length > 0 ? t('In the vault') : String(entry.count) }));
		return list;
	}

	/** What is typed in the tag editor becomes chips; true when there was something. */
	private takeTypedTag(input: HTMLInputElement): boolean {
		if (input.value.trim() === '') return false;
		this.tagDraft = tagListOf([tagText(this.tagDraft), input.value].join(', '));
		this.redrawTagEditor(input, '');
		return true;
	}

	private redrawTagEditor(input: HTMLInputElement, typed: string): void {
		const place = this.editing;
		const cell = input.closest<HTMLElement>('td');
		const columnIndex = place ? this.shownColumnList[place.column] : undefined;
		const column = columnIndex === undefined ? undefined : this.model.columnList[columnIndex];
		if (cell && column && columnIndex !== undefined) this.drawTagEditor(cell, column, columnIndex, typed, input.dataset.committed ?? '');
	}

	/** A row can be added below the last one shown: a CSV's, kept in its order (no sort, group, filter, or search). */
	private rowAddable(): boolean {
		return this.rowsRemovable() && !this.model.sortList.length && !this.model.group && !this.model.filter && !this.search;
	}

	/**
	 * Writes the open cell editor (if it changed) and closes it; `addRow`: with a new row at the end, `move` in it;
	 * `leave`: the table was left (a click elsewhere): nothing stays picked, and the focus stays where it went.
	 */
	private commitEditor(move?: Place, addRow = false, leave = false): void {
		const place = this.editing;
		// an input, or a text field's box (it reads as one: its value, its data)
		const input = this.root.querySelector<HTMLInputElement>('[data-field="cell"]');
		this.editing = undefined;
		if (!place || !input) return;
		const row = this.shownRowList[place.row];
		const columnIndex = this.shownColumnList[place.column];
		let text = input.value;
		if (input.dataset.kind === 'DateTime') text = text.replace('T', ' ');
		if (input.dataset.tag !== undefined) text = tagText(tagListOf([tagText(this.tagDraft), input.value].join(', ')));
		const changed = input.dataset.tag !== undefined ? text !== tagText(tagListOf(input.dataset.committed ?? '')) : text !== (input.dataset.committed ?? '');
		// the row Enter added, left (not for another of its cells): taken out again when nothing is in it
		if (row && row.index === this.freshRow && !(move && !addRow && this.clampPlace(move).row === place.row)) {
			this.freshRow = undefined;
			if (text.trim() === '' && this.dropEmptyRow(row, place, leave)) return;
		}
		if (move) {
			this.editing = addRow ? move : this.clampPlace(move);
			this.selection = { anchor: this.editing, focus: this.editing };
		} else this.selection = leave ? undefined : { anchor: place, focus: place };
		const column = columnIndex === undefined ? undefined : this.model.columnList[columnIndex];
		if (addRow && this.model.kind === 'Csv') {
			// the cell and the new row: one undo step
			const model = changed && row && column && column.formula === undefined && column.index >= 0 ? readTable(this.property(), setCell(this.model, row.index, column.index, writtenOf(column, text))) : this.model;
			const width = Math.max(1, model.recordList[0]?.cellList.length ?? 1);
			this.freshRow = model.recordList.length;
			this.setBody(rewriteRecord(model, [...model.recordList.map((_, index) => index), Array.from({ length: width }, () => '')]));
			return;
		}
		if (changed && row && columnIndex !== undefined) this.writeCell(row, columnIndex, text);
		else this.render();
		if (!move && !leave) this.root.focus({ preventScroll: true });
	}

	private cancelEditor(): void {
		const place = this.editing;
		this.editing = undefined;
		const row = place && this.shownRowList[place.row];
		if (row && row.index === this.freshRow) {
			this.freshRow = undefined;
			if (this.dropEmptyRow(row, place)) return;
		}
		this.render();
		if (place) this.select(place);
		this.root.focus({ preventScroll: true });
	}

	/** Takes out the row Enter added when nothing is in it (Enter on it ends the rows, as on an empty list item); true: it was. */
	private dropEmptyRow(row: Row, place: Place, leave = false): boolean {
		if (row.cellList.some((cell) => cell.trim() !== '')) return false;
		const above = { row: Math.max(0, place.row - 1), column: place.column };
		this.selection = leave ? undefined : { anchor: above, focus: above };
		this.setBody(rewriteRecord(this.model, this.model.recordList.map((_, index) => index).filter((index) => index !== row.index)));
		if (!leave) this.root.focus({ preventScroll: true });
		return true;
	}

	/** The selected cells' text, as rows. */
	private selectedText(): string[][] {
		if (!this.selection) return [];
		const { anchor, focus } = this.selection;
		const rowList: string[][] = [];
		for (let row = Math.min(anchor.row, focus.row); row <= Math.max(anchor.row, focus.row); row++) {
			const shownRow = this.shownRowList[row];
			if (!shownRow) continue;
			const cellList: string[] = [];
			for (let column = Math.min(anchor.column, focus.column); column <= Math.max(anchor.column, focus.column); column++) {
				const columnIndex = this.shownColumnList[column];
				const info = columnIndex === undefined ? undefined : this.model.columnList[columnIndex];
				if (!info) continue;
				cellList.push(info.formula !== undefined ? formatValue(info, this.valueOf(shownRow)[columnIndex!]) : (shownRow.cellList[info.index] ?? ''));
			}
			rowList.push(cellList);
		}
		return rowList;
	}

	private clearSelected(): void {
		const range = this.selectedRange();
		if (range) this.clearRange(range);
	}

	/** The cells of a range written empty (formulas, and a table of notes' names, kept): one undo step. */
	private clearRange(range: CellRange): void {
		if (this.readOnly()) return;
		const anchor = { row: range.rowLow, column: range.columnLow };
		const focus = { row: range.rowHigh, column: range.columnHigh };
		if (this.model.kind === 'Note') {
			// the values live in other notes: one Ctrl+Z for all of them, and a message saying what changed
			const index = this.index();
			if (!index) return;
			const writeList: { row: Row; column: number }[] = [];
			for (let row = Math.min(anchor.row, focus.row); row <= Math.max(anchor.row, focus.row); row++) {
				for (let column = Math.min(anchor.column, focus.column); column <= Math.max(anchor.column, focus.column); column++) {
					const shownRow = this.shownRowList[row];
					const info = this.model.columnList[this.shownColumnList[column] ?? -1];
					if (!shownRow?.path || !info || info.formula !== undefined || info.name === 'Name') continue;
					if (shownRow.cellList[info.index] === undefined || shownRow.cellList[info.index] === '') continue;
					writeList.push({ row: shownRow, column: this.shownColumnList[column]! });
				}
			}
			if (writeList.length === 0) return;
			const noteCount = new Set(writeList.map((item) => item.row.path)).size;
			const notice = noteCount > 1 ? tr`Cleared ${writeList.length} values in ${noteCount} notes.` : undefined;
			void index.change(() => {
				for (const item of writeList) this.writeCell(item.row, item.column, '');
			}, notice);
			return;
		}
		let body = this.body();
		this.noteModel().transact(() => {
			for (let row = Math.min(anchor.row, focus.row); row <= Math.max(anchor.row, focus.row); row++) {
				for (let column = Math.min(anchor.column, focus.column); column <= Math.max(anchor.column, focus.column); column++) {
					const shownRow = this.shownRowList[row];
					const info = this.model.columnList[this.shownColumnList[column] ?? -1];
					if (!shownRow || !info || info.formula !== undefined) continue;
					if (this.model.kind === 'Note') this.writeCell(shownRow, this.shownColumnList[column]!, '');
					// every cleared cell in one new body: one undo step
					else body = setCell(readTable(this.property(), body), shownRow.index, info.index, '');
				}
			}
			if (this.model.kind === 'Csv') this.setBody(body);
		});
	}

	/** Pasted rows go in at the selected cell (at the end when nothing is selected); the table grows to fit. */
	private paste(text: string): void {
		this.writeGrid(parsePasted(text), this.pasteAt());
	}

	/**
	 * Rows of cells written in from `place` (at the end when there is none), the table growing to fit; a Math,
	 * Chemistry, or Code cell takes the body of {Chem: …} or of a Chem: block. `clear` (cells moved inside the
	 * table) is written empty first, in the same undo step.
	 */
	private writeGrid(block: string[][], place: Place | undefined, clear?: CellRange): void {
		if (this.readOnly() || block.length === 0) return;
		const fitted = place ? block.map((cellList) => cellList.map((text, offset) => { const target = this.model.columnList[this.shownColumnList[place.column + offset] ?? -1]; return target ? cellTextFor(target.type, text) : text; })) : block;
		if (this.model.kind === 'Note') {
			// into the notes listed, from the selected cell (no new notes): one Ctrl+Z
			const index = this.index();
			if (!index || !place) return;
			const writeList: { row: Row; column: number; text: string }[] = [];
			if (clear)
				for (let row = clear.rowLow; row <= clear.rowHigh; row++)
					for (let column = clear.columnLow; column <= clear.columnHigh; column++) {
						const shownRow = this.shownRowList[row];
						const info = this.model.columnList[this.shownColumnList[column] ?? -1];
						if (shownRow?.path && info && info.formula === undefined && info.name !== 'Name') writeList.push({ row: shownRow, column: this.shownColumnList[column]!, text: '' });
					}
			fitted.forEach((cellList, rowOffset) => {
				const row = this.shownRowList[place.row + rowOffset];
				if (!row?.path) return;
				cellList.forEach((text, columnOffset) => {
					const column = this.shownColumnList[place.column + columnOffset];
					if (column !== undefined) writeList.push({ row, column, text });
				});
			});
			const noteCount = new Set(writeList.map((item) => item.row.path)).size;
			if (writeList.length === 0) return;
			void index.change(
				() => {
					for (const item of writeList) this.writeCell(item.row, item.column, item.text);
				},
				noteCount > 1 ? tr`Pasted ${writeList.length} values into ${noteCount} notes.` : undefined,
			);
			return;
		}
		if (this.model.recordList.length === 0) {
			this.setBody(rewriteRecord({ ...this.model, recordList: [] }, block));
			return;
		}
		const property = this.property();
		let body = this.body();
		if (clear)
			for (let row = clear.rowLow; row <= clear.rowHigh; row++)
				for (let column = clear.columnLow; column <= clear.columnHigh; column++) {
					const shownRow = this.shownRowList[row];
					const info = this.model.columnList[this.shownColumnList[column] ?? -1];
					if (shownRow && info && info.formula === undefined) body = setCell(readTable(property, body), shownRow.index, info.index, '');
				}
		const row = place ? this.shownRowList[place.row] : undefined;
		const columnIndex = place ? this.shownColumnList[place.column] : undefined;
		const column = columnIndex === undefined ? undefined : this.model.columnList[columnIndex];
		const recordIndex = row ? row.index : this.model.recordList.length;
		this.setBody(pasteCell(clear ? readTable(property, body) : this.model, recordIndex, column && column.index >= 0 ? column.index : 0, fitted));
	}

	/**
	 * Something let go on a cell (`dropTextEvent`): it fills the cells from there, and they are picked. The table's
	 * own cells dropped on it move (Ctrl: copied) in one step; let go where they were, nothing changes.
	 */
	private takeDrop(event: CustomEvent<DropText>): void {
		const place = this.placeOf(event.target as Element);
		if (!place || this.readOnly()) return;
		event.preventDefault();
		const { grid, copy } = event.detail;
		const own = this.outgoing && this.outgoing.grid === grid ? this.outgoing : undefined;
		if (own) {
			own.moved = true;
			event.detail.handled = true;
			if (own.range.rowLow === place.row && own.range.columnLow === place.column) return;
		}
		this.writeGrid(grid, place, own && !copy ? own.range : undefined);
		const width = Math.max(...grid.map((cellList) => cellList.length));
		this.selection = { anchor: place, focus: { row: place.row + grid.length - 1, column: Math.min(place.column + width - 1, this.shownColumnList.length - 1) } };
	}

	/** Where a paste goes: the top left of the cells picked, however they were picked. */
	private pasteAt(): Place | undefined {
		const range = this.selectedRange();
		return range ? { row: range.rowLow, column: range.columnLow } : undefined;
	}

	// ------------------------------------------------------------ menus

	private openMenu(event: { clientX: number; clientY: number } | DOMRect, itemList: MenuEntry[]): void {
		const x = 'clientX' in event ? event.clientX : event.left;
		const y = 'clientY' in event ? event.clientY : event.bottom + 2;
		this.menu()?.open({ x, y, itemList });
	}

	/** Asks for a word in the table's bar; with `type`, a type is picked beside it (a new column's). */
	private askFor(label: string, value: string, onDone: (value: string, type?: ColumnType) => void, placeholder?: string, type?: ColumnType): void {
		this.ask = { label, value, placeholder, onDone, type };
		this.render();
		const input = this.root.querySelector<HTMLInputElement>('[data-field="ask"]');
		input?.focus();
		input?.select();
	}

	private headerMenu(place: number, rect: DOMRect): void {
		const columnIndex = this.shownColumnList[place];
		if (columnIndex === undefined) return;
		const column = this.model.columnList[columnIndex]!;
		const readOnly = this.readOnly();
		const csv = this.model.kind === 'Csv';
		const sort = this.model.sortList.find((item) => item.column === column.name);
		const itemList: MenuEntry[] = [];
		const date = column.valueType === 'Date' || column.valueType === 'DateTime';
		if (!readOnly) {
			if (csv || column.formula !== undefined)
				itemList.push({
					title: t('Rename'),
					run: () => this.askFor(t('Name'), column.name, (name) => this.renameColumn(column, name)),
				});
			else if (column.name !== 'Name')
				itemList.push({
					title: t('Rename'),
					explain: t('Renames the property in every note listed'),
					run: () => this.askFor(t('Name'), column.name, (name) => this.renameNoteColumn(column, name)),
				});
			if (column.formula !== undefined) itemList.push({ title: t('Edit formula'), hint: column.formula, run: () => this.askFor(`${column.name} =`, column.formula ?? '', (formula) => this.setColumn(column.name, 'Formula', formula || undefined), 'Calorie - Burned') });
			else
				itemList.push({
					title: t('Type'),
					hint: t(typeTitle[column.type]),
					childList: [
						...columnTypeList.filter((type) => type !== 'Formula').map((type) => ({ title: t(typeTitle[type]), icon: typeIcon[type], checked: type === column.type, run: () => this.setColumn(column.name, 'Type', type) })),
						// a formula's values are worked out from other columns: a new column beside this one
						{ title: t('New formula column'), icon: typeIcon.Formula, separatorBefore: true, run: () => this.addFormulaColumn() },
					],
				});
			itemList.push(
				{ title: t('Sort ascending'), checked: sort && !sort.down, separatorBefore: true, run: () => this.setProperty('Sort', new Map([[column.name, 'Up']])) },
				{ title: t('Sort descending'), checked: sort?.down === true, run: () => this.setProperty('Sort', new Map([[column.name, 'Down']])) },
			);
			if (sort) itemList.push({ title: t('Clear sort'), run: () => this.setProperty('Sort', undefined) });
			itemList.push({ title: t('Filter'), run: () => this.editFilter(this.model.filter ?? `${filterName(column.name)} ${date ? '>= 2026-01-01' : column.valueType === 'Number' ? '> 0' : '= '}`) });
			if (date)
				itemList.push({
					title: t('Group by'),
					childList: periodList.map((period: Period) => ({ title: t(period), checked: this.model.group?.column === column.name && this.model.group.period === period, run: () => this.setProperty('Group', new Map([[column.name, period]])) })),
				});
			else itemList.push({ title: t('Group by this column'), checked: this.model.group?.column === column.name, run: () => this.setProperty('Group', column.name) });
			if (this.model.group) itemList.push({ title: t('Ungroup'), run: () => this.setProperty('Group', undefined) });
			itemList.push({
				title: t('Summary'),
				separatorBefore: true,
				hint: column.summary === 'None' ? '' : t(summaryTitle[column.summary]),
				childList: summaryChoiceList(column).map((summary: Summary) => ({ title: t(summaryTitle[summary]), checked: summary === column.summary, run: () => this.setColumn(column.name, 'Summary', summary === 'None' ? undefined : summary) })),
			});
			if (column.type === 'Tag' && column.formula === undefined) itemList.push({ title: t('Edit tags'), separatorBefore: true, run: () => this.openTagPanel(column, rect) });
			if (column.valueType === 'Number') {
				itemList.push(
					{ title: t('Unit'), hint: column.unit ?? '', run: () => this.askFor(t('Unit'), column.unit ?? '', (unit) => this.setColumn(column.name, 'Unit', unit.trim() || undefined), 'kcal, kg, $, €') },
					{
						title: t('Decimal places'),
						hint: column.decimal === undefined ? t('Auto') : String(column.decimal),
						childList: [undefined, 0, 1, 2, 3].map((digit) => ({ title: digit === undefined ? t('As written') : String(digit), checked: column.decimal === digit, run: () => this.setColumn(column.name, 'Decimal', digit) })),
					},
				);
			}
			if (column.valueType === 'Number' || date) itemList.push({ title: t('Analyze'), run: () => this.openAnalyze(columnIndex) });
			// a width in steps, not by dragging: columns set to the same step stay equal
			const widthNow = this.property().get('Column') instanceof Map ? ((this.property().get('Column') as PropertyMap).get(column.name) as PropertyMap | undefined)?.get?.('Width') : undefined;
			itemList.push({
				title: t('Width'),
				hint: typeof widthNow === 'string' ? t(widthNow) : t('Auto'),
				childList: (['Auto', 'Narrow', 'Normal', 'Wide'] as const).map((step) => ({ title: t(step), checked: step === 'Auto' ? widthNow === undefined : widthNow === step, run: () => this.setColumn(column.name, 'Width', step === 'Auto' ? undefined : step) })),
			});
			itemList.push({ title: t('Hide'), separatorBefore: true, run: () => this.setHidden(column.name, true) });
			if (csv) {
				itemList.push(
					{ title: t('Insert left'), run: () => this.askFor(t('New column'), '', (name, type) => this.addColumn(name, column.index, type), t('Name'), 'Text') },
					{ title: t('Insert right'), run: () => this.askFor(t('New column'), '', (name, type) => this.addColumn(name, column.index + 1, type), t('Name'), 'Text') },
				);
				if (column.index > 0) itemList.push({ title: t('Move left'), run: () => this.setBody(moveColumn(this.model, column.index, column.index - 1)) });
				if (column.index >= 0 && column.index < (this.model.recordList[0]?.cellList.length ?? 0) - 1) itemList.push({ title: t('Move right'), run: () => this.setBody(moveColumn(this.model, column.index, column.index + 1)) });
			} else if (column.index > 0) {
				const last = this.noteColumnOrder().length;
				itemList.push(
					{ title: t('Insert left'), run: () => this.askFor(t('New column'), '', (name, type) => this.addColumn(name, column.index, type), t('Name'), 'Text') },
					{ title: t('Insert right'), run: () => this.askFor(t('New column'), '', (name, type) => this.addColumn(name, column.index + 1, type), t('Name'), 'Text') },
				);
				if (column.index > 1) itemList.push({ title: t('Move left'), run: () => this.moveNoteColumn(column.index, column.index - 1) });
				if (column.index < last) itemList.push({ title: t('Move right'), run: () => this.moveNoteColumn(column.index, column.index + 1) });
			}
			if (csv || column.formula !== undefined) itemList.push({ title: t('Delete column'), danger: true, separatorBefore: true, run: () => this.deleteColumn(column) });
		} else {
			if (column.valueType === 'Number' || date) itemList.push({ title: t('Analyze'), run: () => this.openAnalyze(columnIndex) });
		}
		if (itemList.length) this.openMenu(rect, itemList);
	}

	/** The filter typed in its chip, the caret at its end. */
	private editFilter(text: string): void {
		this.filterDraft = text;
		this.render();
		const input = this.root.querySelector<HTMLInputElement>('[data-field="filter"]');
		input?.focus();
		input?.setSelectionRange(text.length, text.length);
	}

	/** The filter typed in its chip written (`keep`), or left as it was. */
	private finishFilter(keep: boolean): void {
		const draft = this.filterDraft;
		if (draft === undefined) return;
		this.filterDraft = undefined;
		const text = draft.trim();
		if (keep && text !== (this.model.filter ?? '')) this.setProperty('Filter', text || undefined);
		else this.render();
	}

	private openAnalyze(columnIndex: number): void {
		this.analyze = columnIndex;
		this.rowForm = undefined;
		this.render();
	}

	private setHidden(name: string, hidden: boolean): void {
		const list = this.model.columnList.filter((column) => column.hidden && column.name !== name).map((column) => column.name);
		if (hidden) list.push(name);
		this.setProperty('Hidden', list.length ? list : undefined);
	}

	/** A new column (with the type picked for it: one undo step). */
	/** A table of notes: its columns' names in order (Name, always first, aside). */
	private noteColumnOrder(): string[] {
		return this.model.columnList.filter((column) => column.index > 0).sort((left, right) => left.index - right.index).map((column) => column.name);
	}

	/** Moves a column of a table of notes (`from` and `to` count Name as 0, which stays first). */
	private moveNoteColumn(from: number, to: number): void {
		if (from < 1 || to < 1) return;
		const order = this.noteColumnOrder();
		const [name] = order.splice(from - 1, 1);
		if (name === undefined) return;
		order.splice(to - 1, 0, name);
		this.setProperty('ColumnOrder', order);
	}

	private addColumn(name: string, at: number, type?: ColumnType): void {
		const clean = name.trim();
		if (!clean) return;
		// a formula column: its formula next (it keeps no cells of its own)
		if (type === 'Formula') {
			this.askFormula(clean);
			return;
		}
		if (this.model.kind === 'Note') {
			// a property column: notes get the value once a cell of theirs is filled
			if (this.model.columnList.some((column) => column.name === clean)) return;
			const order = this.noteColumnOrder();
			order.splice(Math.max(0, Math.min(order.length, at - 1)), 0, clean);
			this.noteModel().transact(() => {
				this.setProperty('ColumnOrder', order);
				if (type && type !== 'Text') this.setColumn(clean, 'Type', type);
			});
			return;
		}
		this.noteModel().transact(() => {
			this.setBody(insertColumn(this.model, at, clean));
			if (type && type !== 'Text') this.setColumn(clean, 'Type', type);
		});
	}

	private addFormulaColumn(): void {
		this.askFor(t('Formula column name'), '', (name) => {
			const clean = name.trim();
			if (clean) this.askFormula(clean);
		});
	}

	/** The formula of a new formula column called `name`. */
	private askFormula(name: string): void {
		const numberColumn = this.model.columnList.find((column) => column.valueType === 'Number');
		this.askFor(`${name} =`, numberColumn ? `${filterName(numberColumn.name)} * 2` : '', (formula) => {
			if (formula.trim()) this.setColumn(name, 'Formula', formula.trim());
		});
	}

	/** Renames a column of a table of notes: the property in every note listed, as one Ctrl+Z, after saying how many. */
	private renameNoteColumn(column: ColumnInfo, name: string): void {
		const clean = name.trim();
		const index = this.index();
		if (!clean || clean === column.name || !index || column.name === 'Name') return;
		if (this.model.columnList.some((item) => item.name === clean)) return;
		const pathSet = new Set(this.model.rowList.map((row) => row.path).filter((path): path is string => path !== undefined));
		const noteList = index.noteList().filter((note) => pathSet.has(note.path) && note.property.has(column.name));
		const go = (): void => {
			void index.change(
				() => {
					for (const note of noteList)
						void index.setProperty(
							note.path,
							new Map([
								[column.name, undefined],
								[clean, note.property.get(column.name)],
							]),
						);
					this.renameColumn(column, clean);
					const order = this.noteColumnOrder().map((item) => (item === column.name ? clean : item));
					this.setProperty('ColumnOrder', order);
				},
				noteList.length > 1 ? tr`Renamed “${column.name}” to “${clean}” in ${noteList.length} notes.` : undefined,
			);
		};
		const menu = this.menu();
		if (noteList.length > 1 && menu?.confirm) void menu.confirm(tr`Rename the property “${column.name}” to “${clean}” in ${noteList.length} notes?`, t('Rename')).then((ok) => ok && go());
		else go();
	}

	private renameColumn(column: ColumnInfo, name: string): void {
		const clean = name.trim();
		if (!clean || clean === column.name) return;
		this.noteModel().transact(() => {
			if (column.index >= 0 && this.model.kind === 'Csv') this.setBody(setCell(this.model, 0, column.index, clean));
			const columnMap = this.property().get('Column');
			if (columnMap instanceof Map && columnMap.has(column.name)) {
				const next = new Map<string, PropertyValue>();
				for (const [key, value] of columnMap) next.set(key === column.name ? clean : key, value);
				this.setProperty('Column', next);
			}
			const sort = this.property().get('Sort');
			if (sort instanceof Map && sort.has(column.name)) this.setProperty('Sort', new Map([...sort].map(([key, value]) => [key === column.name ? clean : key, value])));
			const group = this.property().get('Group');
			if (group === column.name) this.setProperty('Group', clean);
			else if (group instanceof Map && group.has(column.name)) this.setProperty('Group', new Map([...group].map(([key, value]) => [key === column.name ? clean : key, value])));
			if (this.model.filter) this.setProperty('Filter', this.model.filter.replace(new RegExp(`\\b${filterName(column.name)}\\b`, 'g'), filterName(clean)));
		});
	}

	private deleteColumn(column: ColumnInfo): void {
		this.noteModel().transact(() => {
			if (column.index >= 0) this.setBody(removeColumn(this.model, column.index));
			if (this.property().get('Column') instanceof Map) {
				const next = new Map(this.property().get('Column') as PropertyMap);
				next.delete(column.name);
				this.setProperty('Column', next.size ? next : undefined);
			}
		});
	}

	private openRowForm(row: Row): void {
		this.rowForm = row;
		this.analyze = undefined;
		this.render();
	}

	private summaryMenu(place: number, rect: DOMRect): void {
		const columnIndex = this.shownColumnList[place];
		const column = columnIndex === undefined ? undefined : this.model.columnList[columnIndex];
		if (!column) return;
		this.openMenu(
			rect,
			summaryChoiceList(column).map((summary) => ({ title: t(summaryTitle[summary]), checked: summary === column.summary, run: () => this.setColumn(column.name, 'Summary', summary === 'None' ? undefined : summary) })),
		);
	}

	private chipMenu(kind: string, rect: DOMRect): void {
		if (kind === 'Filter') this.editFilter(this.model.filter ?? '');
		else if (kind === 'Group') {
			const group = this.model.group;
			const itemList: MenuEntry[] = this.model.columnList
				.filter((column) => !column.hidden && column.valueType !== 'Checkbox')
				.map((column) =>
					column.valueType === 'Date' || column.valueType === 'DateTime'
						? { title: column.name, icon: typeIcon[column.type], hint: group?.column === column.name && group.period ? t(group.period) : '', childList: periodList.map((period: Period) => ({ title: t(period), checked: group?.column === column.name && group.period === period, run: () => this.setProperty('Group', new Map([[column.name, period]])) })) }
						: { title: column.name, icon: typeIcon[column.type], hint: group?.column === column.name ? '✓' : '', run: () => this.setProperty('Group', column.name) },
				);
			itemList.push({ title: t('Ungroup'), separatorBefore: true, run: () => this.setProperty('Group', undefined) });
			this.openMenu(rect, itemList);
		} else if (kind === 'Hidden')
			this.openMenu(
				rect,
				this.model.columnList.filter((column) => column.hidden).map((column) => ({ title: tr`Show ${column.name}`, run: () => this.setHidden(column.name, false) })),
			);
		else if (kind === 'Sort') {
			const sort = this.model.sortList[0];
			if (sort) this.setProperty('Sort', new Map([[sort.column, sort.down ? 'Up' : 'Down']]));
		}
	}

	// ------------------------------------------------------------ events

	private placeOf(target: Element): Place | undefined {
		const cell = target.closest<HTMLElement>('td[data-row][data-column]');
		if (!cell || !this.root.contains(cell)) return undefined;
		return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
	}

	private bind(): void {
		// the root's listeners, kept to be added to the floating panel as well
		const listen = <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void): void => {
			this.root.addEventListener(type, listener);
			this.listenerList.push([type, listener as (event: Event) => void]);
		};
		const root = { addEventListener: listen };
		root.addEventListener('click', (event) => {
			if (this.swallowClick) {
				this.swallowClick = false;
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			const target = event.target as HTMLElement;
			// the Source chips: take a folder or tag away, or add one
			const sourceRemove = target.closest<HTMLElement>('[data-oi-source-remove]');
			if (sourceRemove && !this.readOnly()) {
				const partList = sourcePartList(this.property().get('Source'));
				partList.splice(Number(sourceRemove.dataset.oiSourceRemove), 1);
				if (partList.length > 0) this.setProperty('Source', sourceValue(partList));
				return;
			}
			const sourceAdd = target.closest<HTMLElement>('[data-oi-source-add]');
			if (sourceAdd && !this.readOnly()) {
				this.pickSource(sourceAdd);
				return;
			}
			// the tag editor's × on a chip, and its menu of every tag
			const tagInput = target.closest('.oi-table-tag-editor')?.querySelector<HTMLInputElement>('input[data-tag]');
			if (tagInput && this.editing) {
				const remove = target.closest<HTMLElement>('[data-tag-remove]');
				if (remove) {
					this.tagDraft = this.tagDraft.filter((_, index) => index !== Number(remove.dataset.tagRemove));
					this.redrawTagEditor(tagInput, tagInput.value);
					return;
				}
				if (target.closest('[data-tag-menu]')) {
					const place = this.editing;
					const rect = target.closest('td')!.getBoundingClientRect();
					this.commitEditor();
					const row = this.shownRowList[place.row];
					const columnIndex = this.shownColumnList[place.column];
					if (row && columnIndex !== undefined) this.choiceMenu(row, columnIndex, rect);
					return;
				}
				tagInput.focus({ preventScroll: true });
				return;
			}
			const actionElement = target.closest<HTMLElement>('[data-action]');
			const action = actionElement?.dataset.action;
			const rect = actionElement?.getBoundingClientRect();
			switch (action) {
				case 'Show': {
					const show = actionElement!.dataset.show as Show;
					if (this.readOnly()) {
						this.localShow = show;
						this.render();
					} else {
						this.localShow = undefined;
						this.setProperty('Show', show === 'Table' ? undefined : show);
					}
					return;
				}
				case 'Source':
					this.toggleSource();
					return;
				case 'More':
					this.moreMenu(rect!);
					return;
				case 'Title':
					this.askFor(t('Title'), this.title() ?? '', (title) => this.setProperty('Title', title.trim() || undefined), 'Gym log');
					return;
				case 'OpenFile':
					if (this.data?.path) this.index()?.open(this.data.path);
					return;
				case 'Header': {
					// a header picks its column (Shift: up to it); a click on the one picked opens its menu
					const at = Number(actionElement!.dataset.column);
					if (event.shiftKey && this.selection?.whole === 'Column') this.selectWhole('Column', at, true);
					else if (this.wholeSelected('Column', at)) {
						const range = this.selectedRange()!;
						if (range.columnLow === range.columnHigh) this.headerMenu(at, rect!);
						else this.selectionMenu(rect!);
					} else this.selectWhole('Column', at);
					return;
				}
				case 'Summary':
					this.summaryMenu(Number(actionElement!.dataset.column), rect!);
					return;
				case 'Chip':
					this.chipMenu(actionElement!.dataset.chip!, rect!);
					return;
				case 'ChipRemove': {
					const chip = actionElement!.dataset.chip;
					if (chip === 'Filter') this.setProperty('Filter', undefined);
					else if (chip === 'Sort') this.setProperty('Sort', undefined);
					else if (chip === 'Group') this.setProperty('Group', undefined);
					else if (chip === 'Hidden') this.setProperty('Hidden', undefined);
					return;
				}
				case 'AddColumn':
					this.askFor(t('New column'), '', (name, type) => this.addColumn(name, this.model.kind === 'Note' ? this.noteColumnOrder().length + 1 : (this.model.recordList[0]?.cellList.length ?? 0), type), t('Name'), 'Text');
					return;
				case 'AddRow': {
					const lane = actionElement!.dataset.lane;
					const boardColumn = this.boardColumn();
					if (this.show() === 'Table' && this.model.kind === 'Csv') {
						// type into the new row's first cell right away: set before the row is written, since writing draws again
						const at = this.model.sortList.length || this.model.group || this.search ? undefined : this.shownRowList.length;
						if (at !== undefined) this.editing = { row: at, column: 0 };
					}
					this.addRow(lane !== undefined && boardColumn !== undefined ? new Map([[boardColumn, lane]]) : new Map());
					return;
				}
				case 'ShowAll':
					this.showAll = true;
					this.render();
					return;
				case 'Start':
					this.setBody('Name,Date,Number\n,,');
					return;
				case 'AskDone':
					this.finishAsk(true);
					return;
				case undefined:
					// a type picked for the new column: the name typed so far stays
					if (target.closest('[data-ask-type]') && this.ask) {
						const type = target.closest<HTMLElement>('[data-ask-type]')!.dataset.askType as ColumnType;
						this.ask.type = type;
						for (const button of this.root.querySelectorAll<HTMLElement>('[data-ask-type]')) button.setAttribute('aria-checked', String(button.dataset.askType === type));
						this.root.querySelector<HTMLInputElement>('[data-field="ask"]')?.focus();
					}
					break;
				case 'AskCancel':
					this.finishAsk(false);
					return;
				case 'PanelClose':
					this.analyze = undefined;
					this.rowForm = undefined;
					this.render();
					return;
				case 'OpenNote':
					if (this.rowForm?.path) this.index()?.open(this.rowForm.path);
					return;
				case 'RowHandle': {
					// a row's handle picks it (Shift: up to it); a click on one picked opens the menu for them
					const at = Number(actionElement!.dataset.row);
					if (event.shiftKey && this.selection?.whole === 'Row') this.selectWhole('Row', at, true);
					else if (this.wholeSelected('Row', at)) this.selectionMenu(rect!);
					else this.selectWhole('Row', at);
					return;
				}
				case 'Check': {
					const place = this.placeOf(target);
					const row = place ? this.shownRowList[place.row] : undefined;
					const columnIndex = place ? this.shownColumnList[place.column] : undefined;
					if (row && columnIndex !== undefined && !this.readOnly()) this.writeCell(row, columnIndex, (target as HTMLInputElement).checked ? 'True' : 'False');
					return;
				}
			}
			const card = target.closest<HTMLElement>('.oi-table-card');
			if (card && !target.closest('[data-oi-link]')) {
				const row = this.shownRowList[Number(card.dataset.row)];
				if (row) this.openRowForm(row);
			}
		});
		// (a press on an empty part doesn't focus the table: the note keeps the keys, for the table picked as a block)
		root.addEventListener('mousedown', (event) => {
			if (event.button === 0 && !event.altKey && this.emptyPart(event.target as HTMLElement)) event.preventDefault();
		});
		root.addEventListener('pointerdown', (event) => {
			const target = event.target as HTMLElement;
			if (event.button !== 0) return;
			// an empty part (the bar's background, around the grid, the status line): the table itself is picked, as a
			// block (Ctrl+/ shows its text, Delete removes it, a drag from there moves it); its cells let go
			if (!event.altKey && this.emptyPart(target)) {
				this.select(undefined);
				// the keys go to the note now (Delete, Ctrl+/ on the block picked), not to the table's cells
				if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
				this.root.dispatchEvent(new CustomEvent(selectBlockEvent, { detail: true, bubbles: true }));
				return;
			}
			// Alt on a cell: it (or the cells picked, with it among them) can be dragged out of the table
			const altPlace = event.altKey && !this.editing ? this.placeOf(target) : undefined;
			if (altPlace) {
				event.preventDefault();
				if (!this.inSelection(altPlace)) this.select(altPlace);
				this.cellPress = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, range: this.selectedRange()! };
				this.capture(event.pointerId);
				return;
			}
			const handle = target.closest<HTMLElement>('[data-action="RowHandle"]');
			if (handle && !this.readOnly() && this.model.sortList.length === 0 && !this.model.group && !this.search) {
				const row = this.shownRowList[Number(handle.dataset.row)];
				if (row) this.rowDrag = { row, pointerId: event.pointerId, startY: event.clientY, moving: false, target: Number(handle.dataset.row) };
				return;
			}
			const head = target.closest<HTMLElement>('.oi-table-head');
			if (head && !this.readOnly()) {
				const column = this.model.columnList[this.shownColumnList[Number(head.dataset.column)] ?? -1];
				if (column && column.index >= 0) this.columnDrag = { from: column.index, pointerId: event.pointerId, startX: event.clientX, moving: false, target: column.index };
				return;
			}
			const card = target.closest<HTMLElement>('.oi-table-card');
			if (card && this.show() === 'Board' && !this.readOnly()) {
				const row = this.shownRowList[Number(card.dataset.row)];
				if (row) this.cardDrag = { row, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moving: false, from: card.closest<HTMLElement>('.oi-table-lane')?.dataset.lane ?? '' };
				return;
			}
			// in the open cell's text field: the field's own (the caret, a selection), not a pick
			if (target.closest('input, button, a, textarea, select') || this.cellField?.element.contains(target)) return;
			const place = this.placeOf(target);
			if (!place) return;
			if (!event.shiftKey && target.closest('td[data-oi-text]') && this.textCell(place)) {
				// on the cell picked (a first click only picks, as in a spreadsheet): typing there, the caret where pressed;
				// a drag in the cell selects its text, out of it cells (see pointermove)
				event.preventDefault();
				window.getSelection()?.removeAllRanges();
				const cell = this.cellElement(place);
				const caret = cell ? cellCaretAt(cell, event.clientX, event.clientY) : undefined;
				if (this.editing) this.commitEditor();
				this.openEditor(place, undefined, caret);
				this.press = { place, pointerId: event.pointerId, moved: false, again: false, opened: true, anchor: this.cellField?.selectionStart };
				return;
			}
			if (this.editing) this.commitEditor();
			if (event.shiftKey && this.selection) {
				event.preventDefault();
				this.select(place, true);
				return;
			}
			// a cell is picked, not its text: the browser's own selection doesn't start (it would light text across cells)
			event.preventDefault();
			window.getSelection()?.removeAllRanges();
			this.root.focus({ preventScroll: true });
			const range = this.selectedRange();
			const again = range !== undefined && !this.selection!.whole && range.rowLow === range.rowHigh && range.columnLow === range.columnHigh && range.rowLow === place.row && range.columnLow === place.column;
			this.press = { place, pointerId: event.pointerId, moved: false, again, opened: false };
			this.select(place);
		});
		// a right-click: the menu for what is picked (the cell under it picked first when it is outside)
		root.addEventListener('contextmenu', (event) => {
			const target = event.target as HTMLElement;
			if (target.closest('input, textarea, .oi-table-panel, .oi-table-card') || this.cellField?.element.contains(target)) return;
			const head = target.closest<HTMLElement>('.oi-table-head');
			const handle = target.closest<HTMLElement>('[data-action="RowHandle"]');
			const place = this.placeOf(target);
			if (!head && !handle && !place) return;
			event.preventDefault();
			event.stopPropagation();
			if (head) {
				const at = Number(head.dataset.column);
				if (!this.wholeSelected('Column', at)) this.selectWhole('Column', at);
				const range = this.selectedRange()!;
				if (range.columnLow === range.columnHigh) this.headerMenu(at, new DOMRect(event.clientX, event.clientY, 0, 0));
				else this.selectionMenu(event);
				return;
			}
			if (handle) {
				const at = Number(handle.dataset.row);
				if (!this.wholeSelected('Row', at)) this.selectWhole('Row', at);
			} else if (place && !this.inSelection(place)) this.select(place);
			this.selectionMenu(event);
		});
		root.addEventListener('pointermove', (event) => {
			const cellPress = this.cellPress;
			if (cellPress && event.pointerId === cellPress.pointerId) {
				if (Math.hypot(event.clientX - cellPress.x, event.clientY - cellPress.y) < 5) return;
				this.cellPress = undefined;
				try {
					this.root.releasePointerCapture(event.pointerId);
				} catch {
					// not held
				}
				this.dragCellsOut(cellPress.range, event);
				return;
			}
			if (this.press && event.pointerId === this.press.pointerId && event.buttons & 1) {
				const element = document.elementFromPoint(event.clientX, event.clientY);
				const place = element ? this.placeOf(element) : undefined;
				const press = this.press;
				if (press.opened && !press.moved) {
					const field = this.cellField;
					if (!place || (place.row === press.place.row && place.column === press.place.column)) {
						// in the cell: its text selected from the press
						const at = field?.offsetAt?.(event.clientX, event.clientY);
						if (field && press.anchor !== undefined && at !== undefined) field.setSelectionRange(press.anchor, at);
						return;
					}
					// out of it: cells, from the one pressed (what was typed in it is kept)
					this.commitEditor();
					press.moved = true;
					this.select(press.place);
					this.select(place, true);
					return;
				}
				if (place && (place.row !== this.press.place.row || place.column !== this.press.place.column)) {
					this.press.moved = true;
					this.select(place, true);
				}
				return;
			}
			if (this.rowDrag && event.pointerId === this.rowDrag.pointerId) this.moveRowDrag(event);
			if (this.cardDrag && event.pointerId === this.cardDrag.pointerId) this.moveCardDrag(event);
			if (this.columnDrag && event.pointerId === this.columnDrag.pointerId) this.moveColumnDrag(event);
		});
		const end = (event: PointerEvent): void => {
			if (this.cellPress && event.pointerId === this.cellPress.pointerId) this.cellPress = undefined;
			if (this.press && event.pointerId === this.press.pointerId) {
				const { place, moved, again, opened } = this.press;
				this.press = undefined;
				// a click beside the text of the cell already picked: typing in it (on its text, the press opened it)
				if (!moved && again && !opened && event.type === 'pointerup') {
					const cell = this.cellElement(place);
					this.openEditor(place, undefined, cell ? cellCaretAt(cell, event.clientX, event.clientY) : undefined);
				}
			}
			if (this.rowDrag && event.pointerId === this.rowDrag.pointerId) this.endRowDrag(event.type === 'pointerup');
			if (this.cardDrag && event.pointerId === this.cardDrag.pointerId) this.endCardDrag(event);
			if (this.columnDrag && event.pointerId === this.columnDrag.pointerId) this.endColumnDrag(event.type === 'pointerup');
		};
		root.addEventListener('pointerup', end);
		// a double click in the open cell's text: the word there (its first click opened the cell, so the field didn't count it)
		root.addEventListener('dblclick', (event) => {
			const field = this.cellField;
			if (!field || !field.element.contains(event.target as Node)) return;
			const text = field.value;
			const word = /[\p{L}\p{N}_]/u;
			let from = field.selectionStart;
			let to = field.selectionEnd;
			while (from > 0 && word.test(text[from - 1]!)) from--;
			while (to < text.length && word.test(text[to]!)) to++;
			if (to > from) field.setSelectionRange(from, to);
		});
		root.addEventListener('pointercancel', end);
		root.addEventListener('keydown', (event) => this.onKey(event));
		// a Tag field of the row form suggests tags in the app's own list: a pick takes the place of the tag being typed
		const tagFieldSet = new WeakSet<HTMLInputElement>();
		root.addEventListener('focusin', (event) => {
			const input = event.target;
			if (!(input instanceof HTMLInputElement) || input.dataset.tagField === undefined || tagFieldSet.has(input)) return;
			const column = this.model.columnList[Number(input.dataset.form)];
			if (!column) return;
			tagFieldSet.add(input);
			comboField(this.menu(), input, {
				sort: false,
				itemList: () => this.tagOfferList(column, tagListOf(input.value)),
				onPick: (tag) => {
					const at = input.value.lastIndexOf(',');
					const kept = tagListOf(at < 0 ? '' : input.value.slice(0, at));
					input.value = `${tagText([...kept, tag])}, `;
					input.dispatchEvent(new Event('change', { bubbles: true }));
				},
			});
		});
		root.addEventListener('input', (event) => {
			const target = event.target as HTMLInputElement | HTMLTextAreaElement;
			if (target.dataset.field === 'filter' && target instanceof HTMLInputElement) {
				// said at once when it doesn't read; the chip grows with it
				this.filterDraft = target.value;
				target.size = Math.max(16, target.value.length + 2);
				const problem = filterProblemOf(target.value);
				target.toggleAttribute('aria-invalid', problem !== undefined);
				const say = target.closest('.oi-table-chip')?.nextElementSibling;
				if (say?.classList.contains('oi-table-chip-problem')) say.textContent = problem ?? '';
			} else if (target.dataset.field === 'search') {
				this.search = target.value;
				this.selection = undefined;
				this.render();
			} else if (target.dataset.field === 'source') this.setBody(target.value);
			// a pasted "a, b" becomes chips at once
			else if (target instanceof HTMLInputElement && target.dataset.tag !== undefined && target.value.includes(',') && (target.value.match(/"/g)?.length ?? 0) % 2 === 0) this.takeTypedTag(target);
		});
		root.addEventListener('change', (event) => {
			const target = event.target as HTMLInputElement;
			const field = target.dataset.field ?? '';
			if (field === 'sheet') {
				this.context.setProperty('Sheet', target.value);
				return;
			}
			if (field.startsWith('form:') && this.rowForm) {
				const columnIndex = Number(target.dataset.form);
				const column = this.model.columnList[columnIndex];
				if (!column) return;
				const text = target.type === 'checkbox' ? (target.checked ? 'True' : 'False') : target.dataset.kind === 'DateTime' ? target.value.replace('T', ' ') : target.value;
				this.writeCell(this.rowForm, columnIndex, text);
			} else if (field === 'cell' && (target.type === 'date' || target.type === 'datetime-local')) this.commitEditor();
		});
		root.addEventListener('focusout', (event) => {
			const target = event.target as HTMLElement;
			// the Filter chip left: what was typed is written
			if (target.dataset.field === 'filter') {
				setTimeout(() => {
					if (this.filterDraft !== undefined && document.activeElement?.getAttribute('data-field') !== 'filter') this.finishFilter(true);
				}, 0);
				return;
			}
			if (target.dataset.field !== 'cell' && !this.cellField?.element.contains(target)) return;
			const next = event.relatedTarget as Element | null;
			if (next && this.root.contains(next)) return;
			// leaving the table writes what was typed
			setTimeout(() => {
				if (this.editing && !this.root.contains(document.activeElement)) this.commitEditor(undefined, false, true);
			}, 0);
		});
		const onDrop = (event: Event): void => this.takeDrop(event as CustomEvent<DropText>);
		this.root.addEventListener(dropTextEvent, onDrop);
		root.addEventListener('copy', (event) => {
			if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || !this.selection) return;
			event.preventDefault();
			const rowList = this.selectedText();
			event.clipboardData?.setData('text/plain', writeTsv(rowList));
			// one cell of a Math, Chemistry, or Code column: pasted in a sentence it is {Chem: …}, on an empty line a block
			const range = this.selectedRange()!;
			const column = this.model.columnList[this.shownColumnList[range.columnLow] ?? -1];
			if (column && rowList.length === 1 && rowList[0]!.length === 1 && rowList[0]![0] && ['Math', 'Chem', 'Code'].includes(column.type)) event.clipboardData?.setData(inlineClipboardType, JSON.stringify({ type: column.type, body: cellTextFor(column.type, rowList[0]![0]) }));
		});
		root.addEventListener('paste', (event) => {
			// into a Math, Chemistry, or Code cell being typed in: the body of {Chem: …} or of a Chem: block
			const field = this.cellField;
			const place = this.editing;
			if (field && place && field.element.contains(event.target as Node)) {
				const column = this.model.columnList[this.shownColumnList[place.column] ?? -1];
				const given = event.clipboardData?.getData(inlineClipboardType);
				const typed = given ? (JSON.parse(given) as { type: string; body: string }) : undefined;
				const text = typed ? (typed.type === column?.type ? typed.body : column?.type === 'Text' ? `{${typed.type}: ${typed.body}}` : typed.body) : (event.clipboardData?.getData('text/plain') ?? '');
				const fitted = column ? cellTextFor(column.type, text) : text;
				if (typed || fitted !== text) {
					event.preventDefault();
					field.setRangeText(fitted, field.selectionStart, field.selectionEnd, 'end');
					field.changed();
				}
				return;
			}
			if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
			const text = event.clipboardData?.getData('text/plain') ?? '';
			if (!text) return;
			event.preventDefault();
			this.paste(text);
		});
	}

	private finishAsk(done: boolean): void {
		const ask = this.ask;
		const value = this.root.querySelector<HTMLInputElement>('[data-field="ask"]')?.value ?? '';
		this.ask = undefined;
		if (done && ask) ask.onDone(value, ask.type);
		this.render();
	}

	private onKey(event: KeyboardEvent): void {
		const target = event.target as HTMLElement;
		// a cell's text field gets its keys in its content: the box says what it is
		const field = target.dataset.field ?? (this.cellField?.element.contains(target) ? 'cell' : undefined);
		const mod = event.ctrlKey || event.metaKey;
		if (field === 'filter') {
			if (event.key === 'Enter' || event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				this.finishFilter(event.key === 'Enter');
			}
			return;
		}
		if (field === 'ask') {
			if (event.key === 'Enter') {
				event.preventDefault();
				this.finishAsk(true);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				this.finishAsk(false);
			}
			return;
		}
		if (field === 'cell' && this.editing && target instanceof HTMLInputElement && target.dataset.tag !== undefined && !event.isComposing) {
			// a comma or Enter makes a chip (a comma inside "quotes" is part of the tag); Backspace in an empty field takes the last one back
			const quoting = /^\s*"/.test(target.value) && (target.value.match(/"/g)?.length ?? 0) % 2 === 1;
			if (event.key === ',' && quoting) return;
			if ((event.key === ',' || (event.key === 'Enter' && !event.shiftKey)) && this.takeTypedTag(target)) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (event.key === ',') {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (event.key === 'Backspace' && target.value === '' && this.tagDraft.length) {
				event.preventDefault();
				event.stopPropagation();
				this.tagDraft = this.tagDraft.slice(0, -1);
				this.redrawTagEditor(target, '');
				return;
			}
		}
		if (field === 'cell' && this.editing && mod && event.key === '/') {
			// Ctrl+/ (the table as text): what was typed is written first, and the key goes on to the app
			this.commitEditor();
			return;
		}
		if (field === 'cell' && this.editing) {
			const place = this.editing;
			if (event.key === 'Enter') {
				event.preventDefault();
				const last = !event.shiftKey && place.row + 1 >= this.shownRowList.length;
				// on the last row: a new row below, typed in (a table that can't grow: the cell closes)
				if (last && this.rowAddable()) this.commitEditor({ row: place.row + 1, column: place.column }, true);
				else {
					this.commitEditor({ row: place.row + (event.shiftKey ? -1 : 1), column: place.column });
					if (last) this.editing = undefined;
				}
			} else if (event.key === 'Tab') {
				event.preventDefault();
				const next = place.column + (event.shiftKey ? -1 : 1);
				if (next >= this.shownColumnList.length) this.commitEditor({ row: place.row + 1, column: 0 });
				else if (next < 0) this.commitEditor({ row: place.row - 1, column: this.shownColumnList.length - 1 });
				else this.commitEditor({ row: place.row, column: next });
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				this.cancelEditor();
			} else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !(target instanceof HTMLInputElement && (target.type === 'date' || target.type === 'datetime-local'))) {
				event.preventDefault();
				this.commitEditor({ row: place.row + (event.key === 'ArrowDown' ? 1 : -1), column: place.column });
			}
			event.stopPropagation();
			return;
		}
		if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
		if (!this.selection) return;
		const focus = this.selection.focus;
		const move = (row: number, column: number): void => {
			event.preventDefault();
			event.stopPropagation();
			this.select(this.clampPlace({ row: focus.row + row, column: focus.column + column }), event.shiftKey);
			this.cellElement(this.selection!.focus)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		};
		switch (event.key) {
			case 'ArrowUp':
				return move(-1, 0);
			case 'ArrowDown':
				return move(1, 0);
			case 'ArrowLeft':
				return move(0, -1);
			case 'ArrowRight':
				return move(0, 1);
			case 'Tab': {
				// the next cell (Shift: the one before), on to the next row: a move, never a pick of several
				event.preventDefault();
				event.stopPropagation();
				const last = this.shownColumnList.length - 1;
				let next = { row: focus.row, column: focus.column + (event.shiftKey ? -1 : 1) };
				if (next.column > last && focus.row + 1 < this.shownRowList.length) next = { row: focus.row + 1, column: 0 };
				else if (next.column < 0 && focus.row > 0) next = { row: focus.row - 1, column: last };
				this.select(this.clampPlace(next));
				this.cellElement(this.selection!.focus)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				return;
			}
			case 'Enter':
			case 'F2':
				event.preventDefault();
				event.stopPropagation();
				this.openEditor(focus);
				return;
			case 'Delete':
			case 'Backspace': {
				event.preventDefault();
				event.stopPropagation();
				// whole rows or columns go (a CSV's; one undo step); cells are emptied
				const whole = this.selection.whole;
				if (whole === 'Row' && this.rowsRemovable()) this.deleteSelectedRow();
				else if (whole === 'Column' && this.selectedColumnList().every((column) => this.columnRemovable(column))) this.deleteSelectedColumn();
				else this.clearSelected();
				return;
			}
			case ' ':
				// Shift+Space: the whole row; Ctrl+Space: the whole column (as in a spreadsheet)
				if (event.shiftKey && !mod) {
					event.preventDefault();
					event.stopPropagation();
					this.selectWhole('Row', focus.row);
					return;
				}
				if (mod && !event.shiftKey) {
					event.preventDefault();
					event.stopPropagation();
					this.selectWhole('Column', focus.column);
					return;
				}
				break;
			case 'Escape':
				event.preventDefault();
				event.stopPropagation();
				this.select(undefined);
				return;
		}
		if (mod && event.key.toLowerCase() === 'a') {
			event.preventDefault();
			event.stopPropagation();
			this.selection = { anchor: { row: 0, column: 0 }, focus: { row: this.shownRowList.length - 1, column: this.shownColumnList.length - 1 } };
			this.paintSelection();
			return;
		}
		if (!mod && !event.altKey && event.key.length === 1) {
			// typing on a selected cell replaces it, as in a spreadsheet
			event.preventDefault();
			event.stopPropagation();
			this.openEditor(focus, event.key);
		}
	}

	// ------------------------------------------------------------ dragging rows and cards

	private moveRowDrag(event: PointerEvent): void {
		const drag = this.rowDrag!;
		if (!drag.moving && Math.abs(event.clientY - drag.startY) < 5) return;
		if (!drag.moving) {
			drag.moving = true;
			this.root.classList.add('oi-table-dragging');
			this.capture(event.pointerId);
			const source = this.root.querySelector<HTMLElement>(`tbody tr[data-row="${this.shownRowList.indexOf(drag.row)}"]`);
			if (source) {
				source.classList.add('oi-table-row-lifted');
				drag.ghost = new Ghost(this.root, rowGhostOf(source), event, source.getBoundingClientRect());
			}
		}
		drag.ghost?.move(event);
		const rowElementList = [...this.root.querySelectorAll<HTMLElement>('tbody tr[data-row]')];
		let target = rowElementList.length;
		for (const element of rowElementList) {
			const rect = element.getBoundingClientRect();
			if (event.clientY < rect.top + rect.height / 2) {
				target = Number(element.dataset.row);
				break;
			}
		}
		drag.target = target;
		for (const element of rowElementList) {
			element.classList.toggle('oi-table-drop-before', Number(element.dataset.row) === target);
			element.classList.toggle('oi-table-drop-after', target === rowElementList.length && element === rowElementList.at(-1));
		}
	}

	private endRowDrag(drop: boolean): void {
		const drag = this.rowDrag!;
		this.rowDrag = undefined;
		this.root.classList.remove('oi-table-dragging');
		drag.ghost?.remove();
		if (!drag.moving) return;
		this.swallowClick = true;
		setTimeout(() => (this.swallowClick = false), 0);
		if (!drop) {
			this.render();
			return;
		}
		if (this.model.kind === 'Note') {
			// the notes stay as they are: the table keeps the order (links, so a rename follows)
			const pathList = this.shownRowList.map((row) => row.path!).filter((path) => path && path !== drag.row.path);
			const targetPath = this.shownRowList[drag.target]?.path;
			const at = targetPath ? pathList.indexOf(targetPath) : pathList.length;
			pathList.splice(at < 0 ? pathList.length : at, 0, drag.row.path!);
			if (pathList.every((path, place) => path === this.shownRowList[place]?.path)) this.render();
			else this.setProperty('Order', pathList.map(orderLinkOf));
			return;
		}
		// shown rows are the records in order (no sort, group, or search): move the record
		const order = this.model.recordList.map((_, index) => index).filter((index) => index !== drag.row.index);
		const targetRow = this.shownRowList[drag.target];
		const at = targetRow ? order.indexOf(targetRow.index) : order.length;
		order.splice(at < 0 ? order.length : at, 0, drag.row.index);
		// dropped where it was: nothing written, the row drawn as it was (not lifted)
		if (order.every((index, place) => index === place)) this.render();
		else this.setBody(rewriteRecord(this.model, order));
	}

	/**
	 * Cells dragged out of the table (Alt + drag), copied: one cell of a Math, Chemistry, or Code column as that
	 * block (in a sentence `{Chem: …}`), another cell as a paragraph (in a sentence, its text); several as a new
	 * table of them, with their columns' names, types, and units. The table keeps them.
	 */
	private dragCellsOut(range: CellRange, event: PointerEvent): void {
		if (!this.context.dragOut) return;
		const columnList = this.shownColumnList.slice(range.columnLow, range.columnHigh + 1).map((index) => ({ column: this.model.columnList[index]!, index }));
		const rowList = this.shownRowList.slice(range.rowLow, range.rowHigh + 1);
		const textOf = (row: Row, { column, index }: { column: ColumnInfo; index: number }): string => (column.formula !== undefined ? formatValue(column, this.valueOf(row)[index]) : (row.cellList[column.index] ?? ''));
		let source: string;
		let inline: string | undefined;
		if (rowList.length === 1 && columnList.length === 1) {
			const one = columnList[0]!;
			const text = cellTextFor(one.column.type, textOf(rowList[0]!, one)).trim();
			if (text === '') return;
			const typed = ['Math', 'Chem', 'Code'].includes(one.column.type);
			// a Text cell that is one block (Chem: -30 (<90 O) -330 -30): that block, and {Chem: …} in a sentence
			const whole = one.column.type === 'Text' ? /^([A-Z][A-Za-z0-9]*)\s*(\{[^{}]*\})?\s*:\s+(\S[\s\S]*)$/.exec(text) : null;
			if (typed) {
				source = `${one.column.type}: ${text}`;
				inline = `{${one.column.type}: ${text}}`;
			} else if (whole && !whole[3]!.includes('\n')) {
				source = text;
				inline = `{${whole[1]}${whole[2] ? ` ${whole[2]}` : ''}: ${whole[3]}}`;
			} else {
				// a paragraph written as the note writes it (Benzene {Chem: …} ends in braces, not properties)
				source = serializeNode(createTextNode(text)).join('\n');
				inline = text;
			}
		} else {
			const nameOf = (name: string): string => (/^[A-Za-z][A-Za-z0-9_]*$/.test(name) ? name : JSON.stringify(name));
			const setting = columnList
				.map(({ column }) => {
					const part = [column.type !== 'Text' && column.formula === undefined ? `Type: ${column.type}` : '', column.unit ? `Unit: ${nameOf(column.unit)}` : ''].filter(Boolean);
					return part.length ? `${nameOf(column.name)}: {${part.join(', ')}}` : '';
				})
				.filter(Boolean);
			const csv = writeCsv([{ cellList: columnList.map(({ column }) => column.name) }, ...rowList.map((row) => ({ cellList: columnList.map((one) => textOf(row, one)) }))]);
			source = `Table${setting.length ? ` {Column: {${setting.join(', ')}}}` : ''}:\n${csv
				.split('\n')
				.map((line) => `\t${line}`)
				.join('\n')}`;
		}
		// what follows the pointer: the cells as they are drawn
		const ghost = document.createElement('table');
		ghost.className = 'oi-table-grid oi-table-cell-ghost-grid';
		for (let row = range.rowLow; row <= range.rowHigh; row++) {
			const line = ghost.insertRow();
			for (let column = range.columnLow; column <= range.columnHigh; column++) {
				const cell = this.cellElement({ row, column });
				const copy = line.insertCell();
				copy.innerHTML = cell?.innerHTML ?? '';
				if (cell) copy.style.width = `${cell.getBoundingClientRect().width}px`;
			}
		}
		// on a cell (this table's or another's): each cell as it is, a Math, Chemistry, or Code one as Chem: H_2O
		const grid = rowList.map((row) =>
			columnList.map((one) => {
				const text = cellTextFor(one.column.type, textOf(row, one));
				return text !== '' && ['Math', 'Chem', 'Code'].includes(one.column.type) ? `${one.column.type}: ${text}` : text;
			}),
		);
		const outgoing = { range, grid, moved: false };
		this.outgoing = outgoing;
		// let go elsewhere: the cells it took are cleared, in the drop's undo step (moved inside the table: done there)
		const take = (): void => {
			if (!outgoing.moved) this.clearRange(range);
		};
		this.context.dragOut({ source, ...(inline !== undefined ? { inline } : {}), event, ghost, grid, take });
	}

	/** An empty part of the table, where a press picks the table itself: its bar's background, around the grid, the status line. */
	private emptyPart(target: HTMLElement): boolean {
		return !this.readOnly() && (target === this.root || target.matches('.oi-table-bar, .oi-table-bar-space, .oi-table-scroll, .oi-table-status'));
	}

	/** Keeps a drag's pointer events on the table while the pointer is outside it. */
	private capture(pointerId: number): void {
		try {
			this.root.setPointerCapture(pointerId);
		} catch {
			// a pointer that is gone: the drag ends on its own
		}
	}

	private moveColumnDrag(event: PointerEvent): void {
		const drag = this.columnDrag!;
		if (!drag.moving && Math.abs(event.clientX - drag.startX) < 5) return;
		const headList = [...this.root.querySelectorAll<HTMLElement>('thead th[data-column]')].filter((element) => (this.model.columnList[this.shownColumnList[Number(element.dataset.column)] ?? -1]?.index ?? -1) >= 0);
		if (!drag.moving) {
			drag.moving = true;
			this.root.classList.add('oi-table-dragging');
			this.capture(event.pointerId);
			const source = headList.find((element) => this.model.columnList[this.shownColumnList[Number(element.dataset.column)]!]!.index === drag.from);
			if (source) drag.ghost = new Ghost(this.root, columnGhostOf(source), event, source.getBoundingClientRect());
			// the column lifted, and nothing else picked while it moves
			this.select(undefined);
			if (source) for (const element of this.root.querySelectorAll(`.oi-table-grid :is(th[data-column="${source.dataset.column}"], td[data-column="${source.dataset.column}"], td[data-foot-column="${source.dataset.column}"])`)) element.classList.add('oi-table-column-lifted');
		}
		drag.ghost?.move(event);
		// the place it goes: before the first column whose middle is right of the pointer
		let target = this.model.recordList[0]?.cellList.length ?? 0;
		let before: HTMLElement | undefined;
		for (const element of headList) {
			const rect = element.getBoundingClientRect();
			if (event.clientX < rect.left + rect.width / 2) {
				target = this.model.columnList[this.shownColumnList[Number(element.dataset.column)]!]!.index;
				before = element;
				break;
			}
		}
		drag.target = target;
		// one line between the columns, the table's height, where the column goes
		const scroll = this.root.querySelector<HTMLElement>('.oi-table-scroll');
		const edge = before ? before.getBoundingClientRect().left : headList.at(-1)?.getBoundingClientRect().right;
		if (!scroll || edge === undefined) return;
		let line = scroll.querySelector<HTMLElement>('.oi-table-column-drop');
		if (!line) {
			line = document.createElement('div');
			line.className = 'oi-table-column-drop';
			scroll.append(line);
		}
		line.style.left = `${edge - scroll.getBoundingClientRect().left + scroll.scrollLeft - scroll.clientLeft}px`;
	}

	private endColumnDrag(drop: boolean): void {
		const drag = this.columnDrag!;
		this.columnDrag = undefined;
		this.root.classList.remove('oi-table-dragging');
		drag.ghost?.remove();
		if (!drag.moving) return;
		this.swallowClick = true;
		setTimeout(() => (this.swallowClick = false), 0);
		// moving before itself or just after it changes nothing
		const to = drag.target > drag.from ? drag.target - 1 : drag.target;
		if (!drop || to === drag.from) {
			this.render();
			return;
		}
		if (this.model.kind === 'Note') {
			this.moveNoteColumn(drag.from, to);
			return;
		}
		this.setBody(moveColumn(this.model, drag.from, to));
	}

	private moveCardDrag(event: PointerEvent): void {
		const drag = this.cardDrag!;
		if (!drag.moving && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
		if (!drag.moving) {
			drag.moving = true;
			const card = this.root.querySelector<HTMLElement>(`.oi-table-card[data-row="${this.shownRowList.indexOf(drag.row)}"]`);
			card?.classList.add('oi-table-card-lifted');
			this.root.classList.add('oi-table-dragging');
			this.capture(event.pointerId);
			if (card) drag.ghost = new Ghost(this.root, card.cloneNode(true) as HTMLElement, event, card.getBoundingClientRect());
		}
		drag.ghost?.move(event);
		for (const lane of this.root.querySelectorAll<HTMLElement>('.oi-table-lane')) {
			const rect = lane.getBoundingClientRect();
			lane.classList.toggle('oi-table-lane-target', event.clientX >= rect.left && event.clientX <= rect.right);
		}
	}

	private endCardDrag(event: PointerEvent): void {
		const drag = this.cardDrag!;
		this.cardDrag = undefined;
		this.root.classList.remove('oi-table-dragging');
		drag.ghost?.remove();
		if (!drag.moving) return;
		this.swallowClick = true;
		setTimeout(() => (this.swallowClick = false), 0);
		const lane = [...this.root.querySelectorAll<HTMLElement>('.oi-table-lane')].find((element) => {
			const rect = element.getBoundingClientRect();
			return event.clientX >= rect.left && event.clientX <= rect.right;
		});
		const columnIndex = this.boardColumn();
		if (!lane || columnIndex === undefined || event.type !== 'pointerup') {
			this.render();
			return;
		}
		const value = lane.dataset.lane ?? '';
		const column = this.model.columnList[columnIndex]!;
		if (value === drag.from) {
			this.render();
			return;
		}
		if (column.type !== 'Tag') {
			this.writeCell(drag.row, columnIndex, value);
			return;
		}
		// tags: the lane it left loses its tag and the lane it went to gains one; the others stay
		const same = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();
		const list = tagListOf(drag.row.cellList[column.index] ?? '').filter((tag) => !same(tag, drag.from));
		if (value && !list.some((tag) => same(tag, value))) list.push(value);
		this.writeCell(drag.row, columnIndex, tagText(list));
	}
}

/**
 * What follows the pointer while a row, a card, or a column is dragged: a copy of it, drawn over the
 * page (inside the table, so its look and the theme come along). Fixed to the window, wherever the
 * page puts the containing block of fixed boxes.
 */
class Ghost {
	private readonly element: HTMLElement;
	private readonly origin: { x: number; y: number };
	private readonly offset: { x: number; y: number };

	constructor(host: HTMLElement, content: HTMLElement, event: PointerEvent, rect: DOMRect) {
		this.element = document.createElement('div');
		this.element.className = 'oi-table-ghost';
		this.element.setAttribute('aria-hidden', 'true');
		this.element.style.width = `${Math.min(rect.width, 640)}px`;
		this.element.append(content);
		host.append(this.element);
		const at = this.element.getBoundingClientRect();
		this.origin = { x: at.left, y: at.top };
		this.offset = { x: event.clientX - rect.left, y: event.clientY - rect.top };
		this.move(event);
	}

	move(event: PointerEvent): void {
		this.element.style.transform = `translate(${event.clientX - this.offset.x - this.origin.x}px, ${event.clientY - this.offset.y - this.origin.y}px)`;
	}

	remove(): void {
		this.element.remove();
	}
}

/** A row as a one-row table, its cells as wide as in the grid. */
function rowGhostOf(row: HTMLElement): HTMLElement {
	const table = document.createElement('table');
	table.className = 'oi-table-grid';
	const body = document.createElement('tbody');
	const copy = row.cloneNode(true) as HTMLElement;
	copy.classList.remove('oi-table-row-lifted');
	const widthList = [...row.children].map((cell) => (cell as HTMLElement).getBoundingClientRect().width);
	[...copy.children].forEach((cell, index) => ((cell as HTMLElement).style.width = `${widthList[index]}px`));
	body.append(copy);
	table.append(body);
	return table;
}

/** A column's header, as a chip. */
function columnGhostOf(head: HTMLElement): HTMLElement {
	const copy = document.createElement('div');
	copy.className = 'oi-table-ghost-head';
	copy.innerHTML = head.innerHTML;
	return copy;
}

const round = (value: number): string => (Math.round(value * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

const shortSummary = (summary: Summary): string =>
	({ None: '', Count: 'Count', Filled: 'Filled', Empty: 'Empty', Unique: 'Unique', Sum: 'Sum', Average: 'Avg', Median: 'Median', Min: 'Min', Max: 'Max', Range: 'Range', Deviation: 'SD', Checked: 'Checked' })[summary];

const filterName = (name: string): string => name.trim().replace(/[^A-Za-z0-9Ͱ-Ͽ_]+/g, '_');

/** A color for a choice: its place in the column's choices (the same choice keeps its color). */
function hueOf(choiceList: readonly string[], value: string): number {
	const index = choiceList.findIndex((item) => item.toLowerCase() === value.toLowerCase());
	return index < 0 ? -1 : index % 8;
}

interface DataFile {
	key: string;
	source: string;
	path: string | undefined;
	kind: DataKind;
	/** The rows as CSV, as a table in the note keeps them. */
	body: string;
	crlf: boolean;
	status: 'Loading' | 'Ready' | 'Missing' | 'Error';
	message: string | undefined;
	book: Workbook | undefined;
	grid: SheetGrid | undefined;
}

export const tableRenderer: Renderer = {
	mount(frame, block, context) {
		installStyle('table', tableStyle);
		installStyle('source-chip', sourceChipStyle);
		const view = new TableView(frame, block, context);
		return {
			update(next, nextContext) {
				view.update(next, nextContext);
				return 'Done';
			},
			destroy: () => view.destroy(),
		};
	},
};

/** A cell's `{Limit: Above}` after its block's name, as a property map (empty when it has none or it doesn't read). */
function propertyMapOf(text: string | undefined): PropertyMap {
	return text ? parseFlowMapText(text).value : new Map();
}
