// Edit session: blocks show their rendered output; clicking a block edits it in place with the
// caret on exactly the character that was clicked (source maps, see caret.ts).
//
// A paragraph is edited as its Markdown. Any other block is edited as its own source, header
// included (`Math: x^2`, ```Python … ```), so its type and properties change right there. Typing
// that still reads as one block is written as you go; text that reads as something else (a
// paragraph, several blocks, nothing) becomes that when the editor closes.

import { type BlockNode, aliasOf, blockSource, createBlockNode, createTextNode, editorOffset, readSource, serializeNode, stripIndent, walkNode } from '@octaether/core-format';
import type { Change, NoteModel } from '@octaether/core-model';
import { type Registry, type RenderHost, kebab } from '@octaether/core-render';
import { type EditorKind, type TextField, type TextFieldEngine, loadAssetImage } from '@octaether/core-sdk';
import { blockAcrossBackward, indentBlock, insertTemplate, mergeBackward, mergeForward, neighbourKey, outdentBlock, splitMarker, splitText } from './action';
import { sourceOffsetAtPoint, sourceRangeOfSelection } from './caret';
import { isApplePlatform } from './hotkey';
import { plainFieldEngine } from './plain-field';

export type ClickToEdit = 'SingleClick' | 'DoubleClick' | 'HotkeyOnly';

export interface TextRange {
	key: string;
	/** In the open editor: offsets in its text. In the rendered view: offsets in the block's body. */
	start: number;
	end: number;
	/** Where the range lives: the open editor or the rendered view. */
	source: 'Editor' | 'View';
}

export interface EditSessionOption {
	clickToEdit(): ClickToEdit;
	/** The Read view: clicks don't edit or select. */
	readOnly?(): boolean;
	/** Spell checking in text blocks (default on). */
	spellcheck?(): boolean;
	onStateChange?(state: { selectedKey: string | undefined; editingKey: string | undefined }): void;
	/** "/" typed at the start of an empty text block (query = text after it); undefined closes the menu. */
	onSlash?(key: string, query: string | undefined, anchor: HTMLElement): void;
	/**
	 * The live editor for paragraphs (CodeMirror, loaded on first use): a promise while it loads (the editor
	 * opens once it has), undefined for the plain one.
	 */
	liveEngine?(): TextFieldEngine | Promise<TextFieldEngine> | undefined;
	/** A click on a link edits it (true) rather than following it. */
	linkEdits?(event: MouseEvent): boolean;
	/**
	 * Ctrl+Z (Ctrl+Shift+Z) while typing, when the app has more than the note's history (a setting changed since
	 * the last edit is taken back first); it comes back through `history`. Not given: the note's.
	 */
	onHistory?(kind: 'Undo' | 'Redo'): void;
}

/** A block edited as its own source (anything but a paragraph). */
interface FullSource {
	/** Where each body line starts in the editor's text (rendered pieces carry body offsets). */
	lineStartList: number[];
	/** The text as last written to the note. */
	written: string;
	/** The text reads as something else than one block of a kind: it is applied when the editor closes. */
	pending: boolean;
	/** A block with the blocks inside it, as text: written when the editor closes. */
	tree?: boolean;
}

interface OpenEditor {
	key: string;
	kind: EditorKind;
	field: TextField;
	hiddenContent: HTMLElement | undefined;
	slash: boolean;
	full: FullSource | undefined;
	/** The block holding the edited one, outlined too so you can see where you are. */
	parentFrame: HTMLElement | undefined;
	/** Opened as text (Ctrl+/): its source, plainly, whatever the block's own way of editing. */
	asText: boolean;
	/** A block colored where it is typed (Code): the box around the text, and the colored copy under it. */
	color?: { box: HTMLElement; under: HTMLElement; drawn: HTMLElement; paint(text: string, drawn: HTMLElement, whole: boolean): string };
}

const escapeText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Elements marked data-oi-keep-editor (menus, the format bar) don't close the editor when focused. */
const keepSelector = '[data-oi-keep-editor]';
/** A line that starts a block with `Type:` (its body goes on the indented lines after it). */
const headerLinePattern = /^[A-Z][A-Za-z0-9]*(?:@\d+)?(?:[ \t]+\^[a-z0-9]+)?(?:[ \t]*\{.*\})?:(?:[ \t]|$)/;

/** Drops a parsed block's exact lines, so it is written in full (an unclosed fence gets its closing line). */
function settle(node: BlockNode): BlockNode {
	walkNode([node], (item) => {
		item.rawLineList = undefined;
		item.headLineList = undefined;
	});
	return node;
}

export class EditSession {
	private open: OpenEditor | undefined;
	private selectedKey: string | undefined;
	/** A line just turned into a block (`Table {…}:`): Backspace right after brings the line back. */
	private converted: { key: string; line: string; source: string } | undefined;
	/** An editor asked for while the live editor loads: opened once it has, unless something else was asked since. */
	private waiting: object | undefined;
	private readonly disposeList: (() => void)[] = [];

	constructor(
		readonly host: RenderHost,
		readonly registry: Registry,
		readonly model: () => NoteModel | undefined,
		readonly option: EditSessionOption,
	) {
		const root = host.root;
		const onClick = (event: MouseEvent): void => this.onPointer(event, 'Click');
		const onDoubleClick = (event: MouseEvent): void => this.onPointer(event, 'DoubleClick');
		const onPointerDown = (event: PointerEvent): void => {
			const target = event.target as Element | null;
			if (!this.open || !target) return;
			const frame = host.frameOf(this.open.key);
			if (frame?.contains(target) || target.closest(keepSelector)) return;
			if (!root.contains(target)) this.close();
		};
		root.addEventListener('click', onClick);
		root.addEventListener('dblclick', onDoubleClick);
		document.addEventListener('pointerdown', onPointerDown, true);
		this.disposeList.push(
			() => root.removeEventListener('click', onClick),
			() => root.removeEventListener('dblclick', onDoubleClick),
			() => document.removeEventListener('pointerdown', onPointerDown, true),
		);
	}

	destroy(): void {
		this.close();
		for (const dispose of this.disposeList) dispose();
	}

	editingKey(): string | undefined {
		return this.open?.key;
	}

	selected(): string | undefined {
		return this.selectedKey;
	}

	/** The open editor shows its block as text (Ctrl+/). */
	editingAsText(): boolean {
		return this.open?.asText === true;
	}

	/** The open editor's text field. */
	activeField(): TextField | undefined {
		return this.open?.field;
	}

	select(key: string | undefined): void {
		if (this.selectedKey) this.host.frameOf(this.selectedKey)?.removeAttribute('data-oi-selected');
		this.selectedKey = key;
		if (key && !this.open) this.host.frameOf(key)?.setAttribute('data-oi-selected', '');
		this.emit();
	}

	/** Text is selected on the page itself (not in an editor), so keys act on it rather than on a block. */
	hasViewSelection(): boolean {
		const selection = document.getSelection();
		if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;
		return this.host.root.contains(selection.getRangeAt(0).commonAncestorContainer);
	}

	/** The selected text: in the open editor, or a selection in the rendered view mapped to source. */
	textRange(): TextRange | undefined {
		if (this.open) {
			const { selectionStart, selectionEnd } = this.open.field;
			return { key: this.open.key, start: selectionStart, end: selectionEnd, source: 'Editor' };
		}
		const selection = document.getSelection();
		if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
		const key = this.host.keyAt(selection.getRangeAt(0).commonAncestorContainer.parentElement);
		const content = key ? this.host.contentOf(key) : undefined;
		const range = content ? sourceRangeOfSelection(content) : undefined;
		return key && range ? { key, ...range, source: 'View' } : undefined;
	}

	/**
	 * Rewrites part of a block (formatting) as one undo step. With the block's editor open the
	 * transform gets the editor's text, as `textRange()` measured it; otherwise the body.
	 */
	replace(key: string, transform: (text: string) => { text: string; start: number; end: number }): void {
		const model = this.model();
		if (!model?.get(key)) return;
		const open = this.open;
		if (open?.key !== key) {
			model.setBody(key, transform(model.bodyOf(key)).text);
			return;
		}
		const result = transform(open.field.value);
		open.field.setValue(result.text);
		open.field.setSelectionRange(result.start, result.end);
		this.repaint();
		this.writeBack(false);
		open.field.focus();
	}

	/** Handles keys in the rendered view (no editor open). Returns true when used. */
	handleKey(event: KeyboardEvent): boolean {
		if (!this.open && this.toNoteEdge(event)) return true;
		if (this.open || event.ctrlKey || event.metaKey || event.altKey || this.option.readOnly?.()) return false;
		const model = this.model();
		// text selected on the page: Delete and Backspace remove it, a typed character replaces it
		if (model && this.hasViewSelection()) {
			const typed = event.key.length === 1 ? event.key : undefined;
			if (event.key !== 'Delete' && event.key !== 'Backspace' && typed === undefined) return false;
			const range = this.textRange();
			if (!range || range.source !== 'View' || !model.get(range.key)) return false;
			event.preventDefault();
			const insert = typed ?? '';
			model.setBody(range.key, `${model.bodyOf(range.key).slice(0, range.start)}${insert}${model.bodyOf(range.key).slice(range.end)}`);
			document.getSelection()?.removeAllRanges();
			const caret = range.start + insert.length;
			this.edit(range.key, { start: caret, end: caret });
			return true;
		}
		if (event.key === 'Escape' && this.selectedKey) {
			// out a level: the block around the selected one (a column, a callout, a Board), then nothing
			const parentKey = model?.parentOf(this.selectedKey)?.key;
			this.select(parentKey);
			if (parentKey) this.host.frameOf(parentKey)?.scrollIntoView({ block: 'nearest' });
			return true;
		}
		if (event.key === 'Enter' && this.selectedKey) {
			event.preventDefault();
			this.edit(this.selectedKey);
			return true;
		}
		if (event.key === 'Tab' && this.selectedKey && model) {
			event.preventDefault();
			if (event.shiftKey) outdentBlock(model, this.selectedKey);
			else indentBlock(model, this.selectedKey);
			this.select(this.selectedKey);
			return true;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const keyList = this.host.orderedKeyList();
			if (keyList.length === 0) return false;
			const index = this.selectedKey ? keyList.indexOf(this.selectedKey) : -1;
			const next = event.key === 'ArrowDown' ? Math.min(index + 1, keyList.length - 1) : Math.max(index - 1, 0);
			event.preventDefault();
			this.select(keyList[next]);
			this.host.frameOf(keyList[next]!)?.scrollIntoView({ block: 'nearest' });
			return true;
		}
		return false;
	}

	/**
	 * Opens the editor for a block with the caret (or a selection) at a body position. A block typed where it is
	 * drawn (Code) opens on its body; `whole` opens its whole source, header line first.
	 */
	edit(key: string, range?: { start: number; end: number }, option: { whole?: boolean; asText?: boolean } = {}): void {
		const model = this.model();
		const node = model?.get(key);
		if (!model || !node || this.option.readOnly?.()) return;
		this.waiting = undefined;
		if (this.open?.key === key && (option.asText === undefined || option.asText === this.open.asText)) {
			// already editing this block: just move the caret
			const { field } = this.open;
			if (range) field.setSelectionRange(this.toText(this.open, node.body, range.start), this.toText(this.open, node.body, range.end));
			field.focus({ preventScroll: true });
			return;
		}
		// editing anything ends "just turned into a block": Backspace no longer brings that line back
		this.converted = undefined;
		const definition = this.registry.blockType(node.type);
		const asText = option.asText === true;
		// containers are selected, unless they have text of their own to edit (a callout's title) or are asked for as text
		if (definition?.layout && !definition.edit && !asText) {
			this.select(key);
			return;
		}
		// as text: a block with controls of its own (a table) is its source too, its drawing kept beside it
		const ownKind: EditorKind = definition?.edit?.kind ?? 'SourcePreview';
		const kind: EditorKind = asText && ownKind === 'Structured' ? 'SourcePreview' : ownKind;
		// a block holding blocks (a column, a Board), as text: all of it, the blocks inside included
		const tree = asText && (definition?.layout !== undefined || node.childList.length > 0) && !(kind === 'InlineText' && node.implicit);
		// a block's text is typed in the live editor once that has loaded: a paragraph with its Markdown drawn as you
		// type (as text: plainly), a Math block with its brackets colored; a block typed where it is drawn (Code) keeps
		// its own colored copy under a textarea
		const paint = kind === 'SourcePreview' ? definition?.edit?.colorSource : undefined;
		const inPlace = paint !== undefined && option.whole !== true && !asText;
		const preview = kind === 'InlineText' && node.implicit && !asText;
		const live = kind !== 'Structured' && !paint ? this.option.liveEngine?.() : undefined;
		if (live instanceof Promise) {
			const token = {};
			this.waiting = token;
			void live.then(
				() => this.waiting === token && this.edit(key, range, option),
				() => {
					// it couldn't load: the plain editor
					if (this.waiting !== token) return;
					this.option.liveEngine = undefined;
					this.edit(key, range, option);
				},
			);
			return;
		}
		this.close();
		this.select(key);
		const frame = this.host.frameOf(key);
		const content = this.host.contentOf(key);
		if (!frame || !content) return;
		// a block with controls of its own (a Property block) takes the focus there, not in a text editor
		if (kind === 'Structured') {
			content.querySelector<HTMLElement>('[data-oi-focus], input, select, button')?.focus({ preventScroll: true });
			return;
		}
		// a paragraph is edited as its Markdown; a block typed where it is drawn (Code) as its body; any other
		// block as its own source, `Math:` included
		let full: FullSource | undefined;
		let text = node.body;
		if (tree) {
			text = treeText(node, model);
			full = { lineStartList: [], written: text, pending: false, tree: true };
		} else if (!node.implicit && !inPlace) {
			const source = blockSource(node, model.option);
			text = source.text;
			full = { lineStartList: source.lineStartList, written: source.text, pending: false };
		}
		frame.removeAttribute('data-oi-selected');
		frame.setAttribute('data-oi-editing', '');
		const inline = this.host.inlineContext();
		const field: TextField = (live ?? plainFieldEngine).create({
			text,
			className: `oi-source oi-source-${kebab(kind)}${full ? ' oi-source-full' : ''}${live ? ' oi-source-live' : ''}`,
			label: `${node.type} source`,
			// typing help (Math’s \ list): all of it is math in a Math block; elsewhere in {Math: …}
			typing: node.type === 'Math' ? 'Math' : 'Text',
			spellcheck: kind === 'InlineText' && !full && (this.option.spellcheck?.() ?? true),
			...(node.type === 'Math' ? { highlight: 'Math' as const } : {}),
			...(live && preview
				? {
						preview: 'Markdown' as const,
						resolveColor: inline.resolveColor,
						drawInline: (piece: string, into: HTMLElement) => {
							into.innerHTML = inline.renderInlineText?.(piece) ?? '';
							loadAssetImage(into, this.host.context(key));
						},
					}
				: {}),
			onChange: (change) => {
				this.repaint();
				this.writeBack(!change?.apart);
				if (this.typedHeader()) return;
				this.checkSlash();
			},
			onKey: (event) => this.onEditorKey(event),
			onBlur: (next) => {
				if (next?.closest(keepSelector)) return;
				setTimeout(() => {
					const active = document.activeElement;
					if (this.open?.field === field && !field.hasFocus() && !active?.closest(keepSelector)) this.close();
				}, 0);
			},
		});
		const textarea = field.element;
		// (before the editor's own paste, which takes everything as text)
		field.element.addEventListener('paste', (event) => this.onPaste(event, field), true);
		if (kind === 'InlineText' && !full && !live) {
			// match the rendered typography so editing feels like typing on the page
			const sample = content.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6, p, li, blockquote, td') ?? content;
			const style = getComputedStyle(sample);
			for (const name of ['font-size', 'font-weight', 'font-family', 'line-height', 'letter-spacing'] as const) textarea.style.setProperty(name, style.getPropertyValue(name));
		}
		// a block colored where it is typed (Code): the text over a colored copy of itself, the drawn block hidden,
		// so it is one copy that keeps its colors, as in a code editor
		let color: OpenEditor['color'];
		if (paint) {
			const box = document.createElement('div');
			box.className = 'oi-source-colored';
			box.dataset.oiType = node.type;
			const look = content.firstElementChild?.getAttribute('style');
			if (look) box.setAttribute('style', look);
			const under = document.createElement('pre');
			under.className = 'oi-source-color';
			under.setAttribute('aria-hidden', 'true');
			box.append(under, textarea);
			frame.insertBefore(box, content);
			color = { box, under, drawn: content, paint };
			// its header on demand: a click on a part that names it (the language in the corner)
			box.addEventListener('pointerdown', (event) => {
				if (!(event.target as Element | null)?.closest('[data-oi-edit-header]') || !this.open?.color || this.open.full) return;
				event.preventDefault();
				this.editHeader(key);
			});
		} else frame.insertBefore(textarea, content);
		const hiddenContent = (kind === 'InlineText' && !tree) || color ? content : undefined;
		if (hiddenContent) hiddenContent.hidden = true;
		// the block around this one (a callout, a column, a list item) is outlined too; one just as big
		// as this block (a column holding only it) would draw a second line right beside the first, so
		// the outline goes to the next block out instead
		const blockRect = frame.getBoundingClientRect();
		let parentFrame = frame.parentElement?.closest<HTMLElement>('.oi-frame') ?? undefined;
		while (parentFrame && this.host.root.contains(parentFrame)) {
			const rect = parentFrame.getBoundingClientRect();
			const close = Math.abs(rect.left - blockRect.left) < 6 && Math.abs(rect.right - blockRect.right) < 6 && Math.abs(rect.top - blockRect.top) < 6 && Math.abs(rect.bottom - blockRect.bottom) < 6;
			if (!close) break;
			parentFrame = parentFrame.parentElement?.closest<HTMLElement>('.oi-frame') ?? undefined;
		}
		if (parentFrame && this.host.root.contains(parentFrame)) parentFrame.setAttribute('data-oi-editing-parent', '');
		const open: OpenEditor = { key, kind, field, hiddenContent, slash: false, full, parentFrame, asText, ...(color ? { color } : {}) };
		this.open = open;
		field.refresh();
		this.repaint();
		field.focus({ preventScroll: true });
		// a click lands on its character; otherwise the caret goes to the end of the body
		const start = this.toText(open, node.body, range ? range.start : node.body.length);
		const end = range ? this.toText(open, node.body, range.end) : start;
		field.setSelectionRange(start, end);
		this.emit();
	}

	/**
	 * Ctrl+/ (and Edit as text in the block menu): the block as text, its own source plainly (a table's lines, a
	 * column with its blocks), the drawing kept beside it. Again: back as it was, a paragraph still being typed in.
	 */
	editAsText(key: string): void {
		const model = this.model();
		const node = model?.get(key);
		if (!model || !node) return;
		const open = this.open?.key === key ? this.open : undefined;
		const paragraph = node.type === 'Text' && node.implicit;
		// in a paragraph the caret stays where it is
		const range = open && paragraph ? { start: open.field.selectionStart, end: open.field.selectionEnd } : undefined;
		if (open?.asText) {
			this.close();
			if (paragraph && model.get(key)) this.edit(key, range);
			else this.select(model.get(key) ? key : undefined);
			return;
		}
		if (open) this.close();
		if (model.get(key)) this.edit(key, range, { asText: true });
	}

	/** Undo or redo from inside the block editor, keeping the editor on the block that changed. */
	history(kind: 'Undo' | 'Redo'): boolean {
		const model = this.model();
		const open = this.open;
		if (!model) return false;
		if (!open) return kind === 'Undo' ? model.undo() : model.redo();
		const before = new Map(model.keyList().map((key) => [key, model.bodyOf(key)] as const));
		let changed: Change | undefined;
		const stop = model.subscribe((change) => {
			changed = change;
		});
		const done = kind === 'Undo' ? model.undo() : model.redo();
		stop();
		if (!done || !changed) return done;
		const change = changed as Change;
		const target = model.get(open.key) && (change.changedKeySet.has(open.key) || !change.structure) ? open.key : [...change.changedKeySet].find((key) => model.get(key));
		if (!target) {
			// only structure changed (an insert or a move was undone): leave the editor
			if (!model.get(open.key)) this.close();
			return true;
		}
		const node = model.get(target)!;
		if (target !== open.key) {
			// the caret goes to the end of what changed
			this.edit(target, { start: changeEnd(before.get(target) ?? '', node.body), end: changeEnd(before.get(target) ?? '', node.body) });
			return true;
		}
		const previous = open.field.value;
		let text = node.body;
		if (open.full?.tree) {
			text = treeText(node, model);
			open.full = { lineStartList: [], written: text, pending: false, tree: true };
		} else if (open.full) {
			const source = blockSource(node, model.option);
			text = source.text;
			open.full = { lineStartList: source.lineStartList, written: source.text, pending: false };
		}
		if (previous !== text) {
			open.field.setValue(text);
			this.repaint();
		}
		const caret = changeEnd(previous, text);
		open.field.setSelectionRange(caret, caret);
		return true;
	}

	close(): void {
		const open = this.open;
		if (!open) return;
		this.open = undefined;
		if (open.slash) this.option.onSlash?.(open.key, undefined, open.field.element);
		const text = open.field.value;
		open.field.destroy();
		open.color?.box.remove();
		if (open.hiddenContent) open.hiddenContent.hidden = false;
		open.parentFrame?.removeAttribute('data-oi-editing-parent');
		const frame = this.host.frameOf(open.key);
		frame?.removeAttribute('data-oi-editing');
		const model = this.model();
		if (model && open.full?.pending) this.commitSource(model, open.key, text, open.full.tree);
		// a paragraph that is just a block's header line (`Table {Source: tag:Book}:`) becomes that block
		// when you leave it, as Enter makes it, and as the Source view reads it (only a line ending in its
		// colon: prose such as "Image: see below" stays text)
		const paragraph = model?.get(open.key);
		if (model && !open.full && paragraph?.type === 'Text' && paragraph.implicit && !text.includes('\n') && /:\s*$/.test(text)) {
			const opener = this.openerSource(model, text, true);
			if (opener !== undefined) {
				try {
					model.setSource(open.key, opener);
					this.converted = { key: open.key, line: text, source: model.sourceOf(open.key) };
				} catch {
					// it holds blocks that one can't: it stays a paragraph
				}
			}
		}
		const node = model?.get(open.key);
		if (model && node?.type === 'Text' && node.implicit && !open.full) {
			if (node.body.trim() === '' && node.childList.length === 0) {
				// an empty paragraph is not worth keeping
				model.delete(open.key);
			} else if (/\n[ \t]*\n/.test(node.body)) {
				this.splitParagraph(model, open.key);
			}
		}
		if (this.selectedKey && !model?.get(this.selectedKey)) this.selectedKey = undefined;
		if (this.selectedKey) this.host.frameOf(this.selectedKey)?.setAttribute('data-oi-selected', '');
		this.emit();
	}

	// ------------------------------------------------------------ internals

	/** Body offset → offset in the open editor's text. */
	private toText(open: OpenEditor, body: string, offset: number): number {
		const length = open.field.value.length;
		return open.full ? editorOffset(body, open.full.lineStartList, length, offset) : Math.min(offset, length);
	}

	/** Writes the editor's text into the note; `coalesce` joins a burst of typing into one undo step. */
	private writeBack(coalesce = true): void {
		const open = this.open;
		const model = this.model();
		if (!open || !model?.get(open.key)) return;
		const option = coalesce ? { coalesceKey: `Type:${open.key}` } : {};
		const full = open.full;
		if (!full) {
			model.setBody(open.key, open.field.value, option);
			return;
		}
		const text = open.field.value;
		if (text === full.written) return;
		if (full.tree) {
			full.pending = true;
			return;
		}
		const read = readSource(text, model.option);
		const only = read.itemList.length === 1 ? read.itemList[0]! : undefined;
		// only text that reads as one block (not a paragraph, nothing left open) is written as you type
		if (!only || only.implicit || read.problemList.length > 0) {
			full.pending = true;
			return;
		}
		try {
			model.setSource(open.key, text, option);
			full.written = text;
			full.pending = false;
			full.lineStartList = read.lineStartMap.get(only.key) ?? [];
		} catch {
			// it can't become that here (a type that can't hold the blocks inside this one): decided on close
			full.pending = true;
		}
	}

	/** An editor's text that reads as something else: it becomes what it reads as. */
	private commitSource(model: NoteModel, key: string, text: string, tree = false): void {
		const node = model.get(key);
		if (!node) return;
		const read = readSource(text, model.option);
		// with a problem (a fence left open), blocks are written in full so they can't swallow what follows
		const fix = (item: BlockNode): BlockNode => (read.problemList.length > 0 ? settle(item) : item);
		try {
			if (tree) {
				// a block with the blocks inside it, as text: what it reads as takes its place, the blocks inside included
				model.transact(() => {
					const place = model.placeOf(key);
					let afterKey = key;
					for (const item of read.itemList) afterKey = model.insert(place.parentKey, afterKey, fix(item));
					model.delete(key);
				});
				return;
			}
			const only = read.itemList.length === 1 ? read.itemList[0]! : undefined;
			if (only && only.childList.length === 0 && (only.content === 'Item' || node.childList.length === 0)) {
				model.setSource(key, read.problemList.length > 0 ? serializeNode(fix(only), model.option).join('\n') : text);
				return;
			}
			// several blocks, or none: they take its place, and the blocks it held follow them
			model.transact(() => {
				const place = model.placeOf(key);
				let afterKey = key;
				for (const item of read.itemList) afterKey = model.insert(place.parentKey, afterKey, fix(item));
				for (const child of [...node.childList]) {
					model.move(child.key, place.parentKey, afterKey);
					afterKey = child.key;
				}
				model.delete(key);
			});
		} catch {
			// the note keeps the block as it was
		}
	}

	/**
	 * `Math:`, `Code: Python`, ```Python, or $$ alone in a paragraph: the paragraph becomes that block, typed in
	 * (one with controls of its own, a table, is selected: your next keys stay yours). False: it stays text.
	 */
	private openAsBlock(key: string, line: string): boolean {
		const model = this.model();
		const opener = model ? this.openerSource(model, line) : undefined;
		if (!model || opener === undefined) return false;
		try {
			model.setSource(key, opener);
		} catch {
			// the paragraph holds blocks that one can't: it stays text
			return false;
		}
		this.converted = { key, line, source: model.sourceOf(key) };
		this.close();
		if (this.takesFocus(key)) this.select(key);
		else this.edit(key);
		return true;
	}

	/**
	 * `Math: ` typed alone in a paragraph (a space after the colon) is that block at once, as `# ` is a heading,
	 * for a type whose header line holds what it is (Math, Chem, a callout's title): `Code: Python` names a
	 * language there, so Code waits for Enter. Ctrl+Z gives the text back.
	 */
	private typedHeader(): boolean {
		const open = this.open;
		const model = this.model();
		if (!open || !model || open.full) return false;
		const node = model.get(open.key);
		const value = open.field.value;
		const match = /^([A-Z][A-Za-z0-9]*): $/.exec(value);
		if (!match || !node || node.type !== 'Text' || !node.implicit || node.childList.length > 0 || open.field.selectionStart !== value.length) return false;
		const definition = this.registry.blockType(match[1]!);
		if (!definition || definition.argument !== undefined || match[1] === 'Text') return false;
		return this.openAsBlock(open.key, `${match[1]}:`);
	}

	/**
	 * A paste into a paragraph: on an empty line, text that reads as blocks (`Chem: H_2O`, a block's whole
	 * source, several blocks) becomes those blocks; a table's cell (`application/x-oi-inline`) goes into a
	 * sentence as `{Chem: …}`, on an empty line as its block. Anything else is pasted as text.
	 */
	private onPaste(event: ClipboardEvent, field: TextField): void {
		const open = this.open;
		const model = this.model();
		const data = event.clipboardData;
		if (!open || open.field !== field || !model || open.full || !data || typeof data.getData !== 'function') return;
		const node = model.get(open.key);
		let typed: { type: string; body: string } | undefined;
		try {
			const given = JSON.parse(data.getData('application/x-oi-inline') || 'null') as { type?: unknown; body?: unknown } | null;
			if (given && typeof given.type === 'string' && /^[A-Z][A-Za-z]*$/.test(given.type) && typeof given.body === 'string') typed = { type: given.type, body: given.body };
		} catch {
			// not one of ours
		}
		const empty = field.value.trim() === '' && node?.type === 'Text' && node.implicit && node.childList.length === 0;
		if (typed && !empty) {
			event.preventDefault();
			event.stopPropagation();
			field.setRangeText(`{${typed.type}: ${typed.body}}`, field.selectionStart, field.selectionEnd, 'end');
			field.changed();
			return;
		}
		const text = typed ? `${typed.type}: ${typed.body}` : data.getData('text/plain');
		if (!empty || text.trim() === '') return;
		const read = readSource(text.replace(/\r\n?/g, '\n'), model.option);
		if (read.problemList.length > 0 || !read.itemList.some((item) => !item.implicit)) return;
		event.preventDefault();
		event.stopPropagation();
		const key = open.key;
		let lastKey: string | undefined;
		try {
			model.transact(() => {
				const place = model.placeOf(key);
				let afterKey = key;
				for (const item of read.itemList) afterKey = lastKey = model.insert(place.parentKey, afterKey, item);
				model.delete(key);
			});
		} catch {
			return;
		}
		this.close();
		if (lastKey && model.get(lastKey)) this.select(lastKey);
	}

	/** `Math:`, `Code: Python`, ```Python, or $$ typed alone in a paragraph: the source of the block it opens. */
	private openerSource(model: NoteModel, line: string, headerOnly = false): string | undefined {
		const read = readSource(line, model.option);
		const node = read.itemList.length === 1 ? read.itemList[0]! : undefined;
		if (node && !node.implicit && node.childList.length === 0 && !(headerOnly && node.alias !== undefined)) return serializeNode(settle(node), model.option).join('\n');
		if (headerOnly) return undefined;
		const alias = aliasOf(line.trim(), model.option);
		if (alias && alias.after.trim() === '') return serializeNode(createBlockNode(alias.alias.type, { alias: alias.marker }), model.option).join('\n');
		return undefined;
	}

	/** A block typed where it is drawn, opened on its whole source with the caret at the end of its header line. */
	private editHeader(key: string): void {
		this.close();
		this.edit(key, undefined, { whole: true });
		const open = this.open;
		if (open?.key !== key) return;
		const end = open.field.value.indexOf('\n');
		const at = end < 0 ? open.field.value.length : end;
		open.field.setSelectionRange(at, at);
	}

	/** Every change to the text comes through here: a colored copy under it (Code) follows. */
	private repaint(): void {
		const open = this.open;
		const color = open?.color;
		if (open && color) {
			const textarea = open.field.element as HTMLTextAreaElement;
			let html: string;
			try {
				html = color.paint(textarea.value, color.drawn, open.full !== undefined);
			} catch {
				html = escapeText(textarea.value);
			}
			// a last empty line still takes its height (lines drawn as their own boxes have it already)
			color.under.innerHTML = html.endsWith('</div>') ? html : `${html}\n`;
			// the drawn block's look as it is now (its line numbers' width, a language just named)
			const look = color.drawn.firstElementChild?.getAttribute('style');
			if (look) color.box.setAttribute('style', look);
			color.box.toggleAttribute('data-oi-whole', open.full !== undefined);
			// it is as wide as its longest line (the box scrolls): never scrolled inside
			textarea.scrollLeft = 0;
		}
		open?.field.refresh();
	}

	private checkSlash(): void {
		const open = this.open;
		if (!open || open.kind !== 'InlineText' || open.full) return;
		const match = /^\/([^\s/]*)$/.exec(open.field.value);
		if (match) {
			open.slash = true;
			this.option.onSlash?.(open.key, match[1]!, this.host.frameOf(open.key) ?? open.field.element);
		} else if (open.slash) {
			open.slash = false;
			this.option.onSlash?.(open.key, undefined, open.field.element);
		}
	}

	private onEditorKey(event: KeyboardEvent): void {
		const open = this.open;
		const model = this.model();
		if (!open || !model || event.isComposing) return;
		// undo and redo work while typing: they step through the note's history, splits and merges included
		const primary = isApplePlatform() ? event.metaKey : event.ctrlKey;
		if (primary && !event.altKey && (event.code === 'KeyZ' || event.code === 'KeyY')) {
			event.preventDefault();
			event.stopPropagation();
			const kind = event.code === 'KeyY' || event.shiftKey ? 'Redo' : 'Undo';
			if (this.option.onHistory) this.option.onHistory(kind);
			else this.history(kind);
			return;
		}
		if (this.toNoteEdge(event)) return;
		const field = open.field;
		const { selectionStart, selectionEnd, value } = field;
		const collapsed = selectionStart === selectionEnd;
		if (open.slash && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(event.key)) return; // the slash menu handles these
		if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
			event.preventDefault();
			event.stopPropagation();
			const key = open.key;
			this.close();
			this.select(model.get(key) ? key : undefined);
			return;
		}
		const text = open.kind === 'InlineText';
		const plainText = !open.full && model.get(open.key)?.type === 'Text';
		if (event.key === 'Enter' && !event.shiftKey && !event.altKey && plainText) {
			event.preventDefault();
			// `Math:` or ``` typed alone in a paragraph turns it into that block
			if (selectionEnd === value.length && !value.includes('\n') && this.openAsBlock(open.key, value)) return;
			const next = splitText(model, open.key, selectionEnd);
			this.edit(next.key, { start: next.caret, end: next.caret });
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey && !event.altKey && text) {
			// the title of a container (a callout): Enter continues inside it
			event.preventDefault();
			const key = open.key;
			this.close();
			const node = model.get(key);
			if (!node || node.content !== 'Item') return;
			this.edit(node.childList[0]?.key ?? insertTemplate(model, key, null, '')[0]!, { start: 0, end: 0 });
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey && !event.altKey && open.full) {
			// a new line keeps the indentation of the one before it; after `Math:` it starts the indented body
			event.preventDefault();
			const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
			const line = value.slice(lineStart, selectionStart);
			let indent = /^[ \t]*/.exec(line)![0];
			if (lineStart === 0 && headerLinePattern.test(line)) indent = '\t';
			field.setRangeText(`\n${indent}`, selectionStart, selectionEnd, 'end');
			this.repaint();
			this.writeBack();
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey && !event.altKey && open.color && !open.full) {
			// code typed in place: a new line keeps the indentation of the one before it
			event.preventDefault();
			const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
			field.setRangeText(`\n${/^[ \t]*/.exec(value.slice(lineStart, selectionStart))![0]}`, selectionStart, selectionEnd, 'end');
			this.repaint();
			this.writeBack();
			return;
		}
		if (event.key === 'ArrowUp' && collapsed && open.color && !open.full && !value.slice(0, selectionStart).includes('\n') && !event.shiftKey) {
			// the line above the code is its header (`Code: Python`): it opens there
			event.preventDefault();
			this.editHeader(open.key);
			return;
		}
		if (event.key === 'Backspace' && collapsed && selectionStart === 0) {
			if (plainText) {
				// a block above that isn't text (a table) is selected first, never skipped
				const across = splitMarker(value).marker === '' ? blockAcrossBackward(model, open.key) : undefined;
				if (across) {
					event.preventDefault();
					const key = open.key;
					this.close();
					const node = model.get(key);
					if (node && node.body.trim() === '' && node.childList.length === 0) model.delete(key);
					this.select(across);
					this.host.frameOf(across)?.scrollIntoView({ block: 'nearest' });
					return;
				}
				const target = mergeBackward(model, open.key);
				if (target) {
					event.preventDefault();
					this.edit(target.key, { start: target.caret, end: target.caret });
				}
			} else if (value === '') {
				event.preventDefault();
				const previous = neighbourKey(model, open.key, -1);
				const key = open.key;
				if (open.full) open.full.pending = false;
				this.close();
				const node = model.get(key);
				if (!node) return;
				model.transact(() => {
					// the blocks it held stay, where it was
					const place = model.placeOf(key);
					let afterKey = key;
					for (const child of [...node.childList]) {
						model.move(child.key, place.parentKey, afterKey);
						afterKey = child.key;
					}
					model.delete(key);
				});
				if (previous && model.get(previous)) this.edit(previous);
			}
			return;
		}
		if (event.key === 'Delete' && collapsed && selectionEnd === value.length && plainText) {
			// the next paragraph joins this one; a block that isn't text is selected
			const result = mergeForward(model, open.key);
			if (result) {
				event.preventDefault();
				if ('select' in result) {
					this.close();
					this.select(result.select);
					this.host.frameOf(result.select)?.scrollIntoView({ block: 'nearest' });
				} else this.edit(result.key, { start: result.caret, end: result.caret });
			}
			return;
		}
		if (event.key === 'Tab') {
			event.preventDefault();
			if (text) {
				// in a paragraph or a title, Tab nests the block under the one above
				const moved = event.shiftKey ? outdentBlock(model, open.key) : indentBlock(model, open.key);
				if (moved) {
					field.focus({ preventScroll: true });
					field.setSelectionRange(selectionStart, selectionEnd);
				}
			} else if (!event.shiftKey) {
				field.setRangeText('\t', selectionStart, selectionEnd, 'end');
				this.repaint();
				this.writeBack();
			}
			return;
		}
		// a block with the blocks inside it, as text: the arrows stay in it (the blocks around are read again when it closes)
		if (open.full?.tree) return;
		const atFirstLine = field.atEdge(-1);
		const atLastLine = field.atEdge(1);
		if (event.key === 'ArrowUp' && collapsed && (text ? atFirstLine : selectionStart === 0)) {
			const previous = neighbourKey(model, open.key, -1, (node) => !this.registry.blockType(node.type)?.layout);
			if (previous) {
				event.preventDefault();
				this.arriveAt(previous);
			}
			return;
		}
		if (event.key === 'ArrowDown' && collapsed && (text ? atLastLine : selectionEnd === value.length)) {
			const next = neighbourKey(model, open.key, 1, (node) => !this.registry.blockType(node.type)?.layout);
			if (next) {
				event.preventDefault();
				if (this.takesFocus(next)) this.arriveAt(next);
				else this.edit(next, { start: 0, end: 0 });
			}
		}
	}

	private onPointer(event: MouseEvent, kind: 'Click' | 'DoubleClick'): void {
		const target = event.target as Element | null;
		if (!target || event.button !== 0 || this.option.readOnly?.()) return;
		if (this.open?.field.element.contains(target)) return;
		if (target.closest('[data-oi-interactive], input, select, button')) return;
		// a link: followed (the app does it), or, in the Edit view without Ctrl, edited where it was clicked
		if (target.closest('a[href], [data-oi-link]') && !this.option.linkEdits?.(event)) return;
		if (kind === 'Click' && this.hasViewSelection()) {
			// the user is selecting text (to format it, delete it, or type over it), not a block
			if (!this.open) this.select(undefined);
			return;
		}
		const key = this.host.keyAt(target);
		const model = this.model();
		if (!key || !model?.get(key)) {
			this.close();
			this.select(undefined);
			return;
		}
		const mode = this.option.clickToEdit();
		const wantEdit = (mode === 'SingleClick' && kind === 'Click') || (mode === 'DoubleClick' && kind === 'DoubleClick');
		if (!wantEdit) {
			if (kind === 'Click' && this.open?.key !== key) {
				this.close();
				this.select(key);
			}
			return;
		}
		const content = this.host.contentOf(key);
		const offset = content ? sourceOffsetAtPoint(content, event.clientX, event.clientY, target) : undefined;
		if (this.open?.key === key) return;
		this.edit(key, offset === undefined ? undefined : { start: offset, end: offset });
	}

	/** A blank line typed inside a paragraph starts a new block. */
	/** A block whose editing is its own controls (a Table, a Calendar, a Property block), not a text editor. */
	private takesFocus(key: string): boolean {
		const node = this.model()?.get(key);
		return node !== undefined && this.registry.blockType(node.type)?.edit?.kind === 'Structured';
	}

	/** Arrows reach a block: its source opens, or one with controls of its own is selected (Enter goes in). */
	/**
	 * Ctrl+Home and Ctrl+End (⌘ on a Mac): in a block's text, to its start or end; from there (or with no text open),
	 * as in a word processor, the note's first block, the caret at its start, or its last, the caret at its end (one
	 * with controls of its own, a table, is selected). True when taken.
	 */
	private toNoteEdge(event: KeyboardEvent): boolean {
		const primary = isApplePlatform() ? event.metaKey : event.ctrlKey;
		if (!primary || event.altKey || event.shiftKey || (event.key !== 'Home' && event.key !== 'End') || this.option.readOnly?.()) return false;
		// in a block's text, first to its own start or end (a long block, a table as text); from there, the note's
		const open = this.open;
		if (open) {
			const at = event.key === 'Home' ? 0 : open.field.value.length;
			if (open.field.selectionStart !== at || open.field.selectionEnd !== at) {
				event.preventDefault();
				event.stopPropagation();
				open.field.setSelectionRange(at, at);
				return true;
			}
		}
		const model = this.model();
		const keyList = this.host.orderedKeyList().filter((key) => {
			const node = model?.get(key);
			return node !== undefined && !this.registry.blockType(node.type)?.layout;
		});
		const key = event.key === 'Home' ? keyList[0] : keyList.at(-1);
		if (!key) return false;
		event.preventDefault();
		event.stopPropagation();
		// already in it (and at its edge): nothing further to go
		if (this.open?.key === key) return true;
		if (this.takesFocus(key)) this.arriveAt(key);
		else if (event.key === 'Home') this.edit(key, { start: 0, end: 0 });
		else this.edit(key);
		this.host.frameOf(key)?.scrollIntoView({ block: 'nearest' });
		return true;
	}

	private arriveAt(key: string): void {
		if (!this.takesFocus(key)) {
			this.edit(key);
			return;
		}
		this.close();
		this.select(key);
		this.host.frameOf(key)?.scrollIntoView({ block: 'nearest' });
	}

	/**
	 * Backspace right after a line became a block (and nothing else changed it): the line comes back as
	 * you typed it, the caret at its end, so deleting goes on as it would in the Source view.
	 */
	revertConversion(): boolean {
		const converted = this.converted;
		const model = this.model();
		this.converted = undefined;
		if (!converted || !model?.get(converted.key) || this.open || this.selectedKey !== converted.key) return false;
		if (model.sourceOf(converted.key) !== converted.source) return false;
		if (model.get(converted.key)!.childList.length > 0) return false;
		let lineKey = converted.key;
		model.transact(() => {
			const place = model.placeOf(converted.key);
			lineKey = model.insert(place.parentKey, converted.key, createTextNode(converted.line));
			model.delete(converted.key);
		});
		this.select(undefined);
		this.edit(lineKey, { start: converted.line.length, end: converted.line.length });
		return true;
	}

	private splitParagraph(model: NoteModel, key: string): void {
		const partList = model.bodyOf(key).split(/\n[ \t]*\n+/).filter((part) => part.trim() !== '');
		if (partList.length < 2) return;
		const place = model.placeOf(key);
		model.transact(() => {
			model.setBody(key, partList[0]!);
			let afterKey = key;
			for (const part of partList.slice(1)) {
				for (const node of model.parseFragment(part)) afterKey = model.insert(place.parentKey, afterKey, node);
			}
		});
	}

	private emit(): void {
		this.option.onStateChange?.({ selectedKey: this.selectedKey, editingKey: this.open?.key });
	}
}

/** A block with the blocks inside it, as its lines in the note (its own indentation taken off). */
function treeText(node: BlockNode, model: NoteModel): string {
	return serializeNode(node, model.option)
		.map((line) => stripIndent(line, node.level))
		.join('\n');
}

/** Where a change ends in the new text (for the caret after an undo). */
function changeEnd(previous: string, next: string): number {
	let prefix = 0;
	while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix++;
	let suffix = 0;
	while (suffix < previous.length - prefix && suffix < next.length - prefix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
	return next.length - suffix;
}
