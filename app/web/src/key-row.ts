// On a phone, a row above the on-screen keyboard for what a real one does with Ctrl and Tab: Undo and Redo, the formats,
// a list's levels, "/" for a block. It scrolls sideways; the button that puts the keyboard away stays at its end, and is
// there for every field. Bigger touch screens keep the format bar over a selection and the list's own bar (list-bar.ts).

import { t } from '@octaether/core-sdk';
import { type EditSession, type FormatKind, toggleFormat } from '@octaether/core-edit';
import type { NoteModel } from '@octaether/core-model';
import { formatButtonList } from './format-bar';
import { icon } from './icon';

export interface KeyRowOption {
	session: EditSession;
	model(): NoteModel | undefined;
	run(command: string): void;
	format(kind: FormatKind): void;
	color(x: number, y: number): void;
	hasColor(): boolean;
}

const wordPattern = /[\p{L}\p{N}_'’]/u;
/** Written without spaces: where a word ends can't be told from the letters. */
const spacelessPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** The word at a caret (in it, or at either end of it), or nothing. */
export function wordAt(text: string, at: number): { start: number; end: number } | undefined {
	const isWord = (index: number): boolean => index >= 0 && index < text.length && wordPattern.test(text[index]!) && !spacelessPattern.test(text[index]!);
	let start = at;
	let end = at;
	while (isWord(start - 1)) start--;
	while (isWord(end)) end++;
	return start === end ? undefined : { start, end };
}

/**
 * A format with no text selected: at the end of what has it, the caret goes past its mark (that format is over); in a
 * word, the word gets it or loses it; elsewhere its marks are put in, the caret between them.
 */
export function formatAtCaret(text: string, at: number, kind: FormatKind): { text: string; start: number; end: number } {
	const empty = toggleFormat('', 0, 0, kind);
	const open = empty.text.slice(0, empty.start);
	const close = empty.text.slice(empty.start);
	const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
	// (`*` and `**` share their letter: as many of them as there are say which it is)
	const star = /^\*+/.exec(text.slice(at))?.[0].length ?? 0;
	const closes = kind === 'Italic' ? star % 2 === 1 : kind === 'Bold' ? star >= 2 : text.startsWith(close, at);
	if (kind !== 'Link' && closes && line.includes(open) && !line.endsWith(open)) return { text, start: at + close.length, end: at + close.length };
	const word = wordAt(text, at);
	if (!word) return toggleFormat(text, at, at, kind);
	const done = toggleFormat(text, word.start, word.end, kind);
	// the caret where it was in the word (a link: on its address, to type it)
	if (kind === 'Link') return { text: done.text, start: done.end + 2, end: done.end + close.length - 1 };
	const caret = done.start + at - word.start;
	return { text: done.text, start: caret, end: caret };
}

export function setupKeyRow(option: KeyRowOption): void {
	const { session } = option;
	const row = document.createElement('div');
	row.className = 'key-row';
	row.dataset.oiKeepEditor = '';
	row.setAttribute('role', 'toolbar');
	row.setAttribute('aria-label', t('Above the keyboard'));
	const button = (key: string, title: string, inner: string): string => `<button type="button" data-key="${key}" title="${t(title)}" aria-label="${t(title)}">${inner}</button>`;
	row.innerHTML =
		'<div class="key-row-scroll">' +
		`<span class="key-row-part" data-part="History">${button('Undo', 'Undo', icon.Undo)}${button('Redo', 'Redo', icon.Redo)}</span>` +
		`<span class="key-row-part" data-part="Format">${formatButtonList.map((item) => button(item.kind, item.title, item.label)).join('')}</span>` +
		`<span class="key-row-part" data-part="List">${button('Outdent', 'Outdent', icon.Outdent)}${button('Indent', 'Indent', icon.Indent)}</span>` +
		`<span class="key-row-part" data-part="Insert">${button('Insert', 'Insert a block', '<b>/</b>')}</span>` +
		`</div>${button('Hide', 'Hide the keyboard', icon.KeyboardHide)}`;
	document.body.append(row);
	const keyOf = (name: string): HTMLButtonElement => row.querySelector<HTMLButtonElement>(`[data-key="${name}"]`)!;
	const partOf = (name: string): HTMLElement => row.querySelector<HTMLElement>(`[data-part="${name}"]`)!;

	/** The block being typed in, when the keyboard is for it. */
	const editor = (): { key: string; type: string } | undefined => {
		const key = session.editingKey();
		const type = key ? option.model()?.get(key)?.type : undefined;
		return key && type && session.activeField()?.hasFocus() ? { key, type } : undefined;
	};

	let frame = 0;
	const update = (): void => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
			const note = option.model();
			const open = editor();
			const text = open?.type === 'Text';
			partOf('History').hidden = !note || document.activeElement?.closest('.page') === null;
			for (const part of ['Format', 'List', 'Insert']) partOf(part).hidden = !open;
			keyOf('Undo').disabled = !note?.canUndo();
			keyOf('Redo').disabled = !note?.canRedo();
			for (const item of formatButtonList) keyOf(item.kind).disabled = !text;
			keyOf('Color').hidden = !option.hasColor();
			const inList = session.editingListItem();
			keyOf('Outdent').disabled = !inList;
			keyOf('Indent').disabled = !inList;
		});
	};

	const insert = (): void => {
		const note = option.model();
		const open = editor();
		if (!note || !open) return;
		// in an empty paragraph, there; else in a new one below
		if (session.activeField()!.value !== '') session.insertParagraph(note.placeOf(open.key).parentKey, open.key);
		const field = session.activeField();
		if (!field || field.value !== '') return;
		field.setRangeText('/', 0, 0, 'end');
		field.changed();
	};

	const act = (name: string, pressed: HTMLElement): void => {
		const field = session.activeField();
		const range = session.textRange();
		const caret = range !== undefined && range.start === range.end;
		if (name === 'Hide') (document.activeElement as HTMLElement | null)?.blur();
		else if (name === 'Undo' || name === 'Redo') option.run(`Edit.${name}`);
		else if (name === 'Outdent' || name === 'Indent') session.nest(name === 'Indent' ? 1 : -1);
		else if (name === 'Insert') insert();
		else if (name === 'Color') {
			const word = field && caret ? wordAt(field.value, range.start) : undefined;
			if (word) field!.setSelectionRange(word.start, word.end);
			const rect = pressed.getBoundingClientRect();
			option.color(rect.left, rect.top - 8);
		} else if (caret) session.replace(range.key, (text) => formatAtCaret(text, range.start, name as FormatKind));
		else option.format(name as FormatKind);
		update();
	};
	// (the field keeps the focus: the keyboard stays up)
	row.addEventListener('pointerdown', (event) => event.preventDefault());
	row.addEventListener('mousedown', (event) => event.preventDefault());
	row.addEventListener('click', (event) => {
		const pressed = (event.target as Element).closest<HTMLButtonElement>('button');
		if (pressed && !pressed.disabled) act(pressed.dataset.key!, pressed);
	});
	for (const type of ['selectionchange', 'focusin', 'focusout']) document.addEventListener(type, update);
	document.addEventListener('input', update, true);
	update();
}
