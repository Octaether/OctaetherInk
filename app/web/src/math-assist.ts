// Typing math anywhere it is typed: a Math block's editor, {Math: …} in a sentence, a plot's lines.
// `\` opens a list of symbols and structures (the app's menu, so it follows the theme); a symbol becomes
// its character as you finish its name (`\pi` → π); a word becomes TeX (`ppt` → ∂▢/∂t) with places that
// Tab goes through; Tab moves through a matrix's cells and out of a group; Enter in a matrix adds a row;
// Ctrl+Z right after a change takes it back to what you typed, and leaves that word alone.

import { isApplePlatform } from '@octaether/core-edit';
import type { PropertyValue } from '@octaether/core-format';
import { type Expansion, type ShortcutRow, expandAt, mathRegion, matrixRow, ownGroupList, ownShortcutList, pickRow, previewOf, rowsForQuery, shortcutGroupList, shortcutPreviewHtml, shortcutRowList, tabTarget } from '@octaether/module-math/typing';
import { t } from '@octaether/core-sdk';
import { Menu, type MenuItem } from './ui';

export interface MathAssistOption {
	setting(id: string): PropertyValue | undefined;
	/** The Math module is on (else nothing here does anything). */
	enabled(): boolean;
}

type Field = HTMLTextAreaElement | HTMLInputElement;
type Kind = 'Math' | 'Plot' | 'Text';

interface FieldState {
	value: string;
	/** Places Tab goes to (a shortcut's), kept in step with what is typed around them. */
	stopList: number[];
	/** The last change made here, for Ctrl+Z right after. */
	last?: { expansion: Expansion; value: string; caret: number };
	/** A word given back by Ctrl+Z: not changed again where it is. */
	quiet?: { start: number; text: string };
}


/** Where the cursor is drawn in a field, in the window: measured on a copy of the field's text. */
function caretPoint(field: Field, at: number): { x: number; top: number; bottom: number } {
	const style = getComputedStyle(field);
	const mirror = document.createElement('div');
	for (const name of ['font', 'letter-spacing', 'word-spacing', 'text-transform', 'text-indent', 'padding', 'border', 'box-sizing', 'line-height', 'tab-size'] as const) mirror.style.setProperty(name, style.getPropertyValue(name));
	const rect = field.getBoundingClientRect();
	Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre', overflowWrap: 'break-word' });
	mirror.textContent = field.value.slice(0, at);
	const mark = document.createElement('span');
	mark.textContent = '​';
	mirror.append(mark);
	document.body.append(mirror);
	const markRect = mark.getBoundingClientRect();
	mirror.remove();
	const x = Math.min(markRect.left - field.scrollLeft, rect.right);
	// a one-line field (a plot's line) centers its text: the field's own edges are the line's
	if (field instanceof HTMLInputElement) return { x, top: rect.top, bottom: rect.bottom };
	return { x, top: markRect.top - field.scrollTop, bottom: markRect.bottom - field.scrollTop };
}

export function installMathAssist(option: MathAssistOption): void {
	const stateMap = new WeakMap<Field, FieldState>();
	let menu: { menu: Menu; field: Field; start: number; query: string } | undefined;
	let applying = false;
	// a row's look in the list (its character, or MathML drawn once)
	const previewCache = new Map<string, string>();
	const previewHtml = (row: ShortcutRow): string => {
		const key = `${row.trigger}\u0000${row.becomes}`;
		let html = previewCache.get(key);
		if (html === undefined) {
			const preview = previewOf(row);
			html = 'character' in preview ? preview.character : shortcutPreviewHtml(row);
			previewCache.set(key, html);
		}
		return html;
	};

	// the shortcuts as you have them, read again only when the setting changes (each key typed in math asks)
	type Known = { value: PropertyValue | undefined; rowList: ShortcutRow[]; groupList: string[] };
	let known: Known | undefined;
	const current = (): Known => {
		const value = option.setting('Math.Shortcut');
		if (known && known.value === value) return known;
		const list = shortcutRowList(ownShortcutList(value));
		// the list goes group by group in your order (Setting → Math → Shortcut)
		known = { value, rowList: list, groupList: shortcutGroupList(list, ownGroupList(value)) };
		return known;
	};
	const rowList = (): ShortcutRow[] => current().rowList;
	const groupList = (): string[] => current().groupList;

	/** A field math is typed in, and which kind; undefined for any other field. */
	const fieldOf = (target: EventTarget | null): { field: Field; kind: Kind } | undefined => {
		if (!option.enabled()) return undefined;
		if (target instanceof HTMLInputElement && target.classList.contains('oi-plot-line')) return { field: target, kind: 'Plot' };
		if (target instanceof HTMLTextAreaElement && target.classList.contains('oi-source')) {
			return { field: target, kind: target.closest<HTMLElement>('.oi-frame')?.dataset.oiType === 'Math' ? 'Math' : 'Text' };
		}
		return undefined;
	};

	const stateOf = (field: Field): FieldState => {
		let state = stateMap.get(field);
		if (!state) {
			state = { value: field.value, stopList: [] };
			stateMap.set(field, state);
		}
		return state;
	};

	/** Keeps the places in step with an edit made by typing (found by comparing the text before and after). */
	const follow = (state: FieldState, value: string): void => {
		const before = state.value;
		if (before === value) return;
		let start = 0;
		while (start < before.length && start < value.length && before[start] === value[start]) start++;
		let endBefore = before.length;
		let endAfter = value.length;
		while (endBefore > start && endAfter > start && before[endBefore - 1] === value[endAfter - 1]) {
			endBefore--;
			endAfter--;
		}
		const delta = endAfter - endBefore;
		state.stopList = state.stopList.flatMap((stop) => (stop <= start ? [stop] : stop >= endBefore ? [stop + delta] : []));
		if (state.quiet && state.quiet.start >= endBefore) state.quiet = { ...state.quiet, start: state.quiet.start + delta };
		state.value = value;
	};

	/** Puts a change in the field as typing would (the note, or the plot, hears it). */
	const apply = (field: Field, expansion: Expansion): void => {
		const state = stateOf(field);
		applying = true;
		field.setRangeText(expansion.text, expansion.start, expansion.end, 'end');
		field.setSelectionRange(expansion.caret, expansion.caret);
		field.dispatchEvent(new Event('input', { bubbles: true }));
		applying = false;
		state.value = field.value;
		state.stopList = [...expansion.stopList];
		state.last = { expansion, value: field.value, caret: expansion.caret };
		state.quiet = undefined;
	};

	const moveTo = (field: Field, at: number): void => {
		field.setSelectionRange(at, at);
	};

	const closeMenu = (): void => {
		menu?.menu.close();
		menu = undefined;
	};

	/** The `\` list, for the command being typed before the cursor (`\par`). */
	const showMenu = (field: Field, start: number, query: string): void => {
		if (option.setting('Math.SymbolMenu') === false) return;
		// the whole list group by group while nothing follows the \; then the best matches first, the shortest name first
		const itemsFor = (query: string): MenuItem[] =>
			rowsForQuery(rowList(), query, groupList()).map((row): MenuItem => {
				const command = row.trigger.startsWith('\\');
				return {
					title: command ? row.trigger.slice(1) : row.trigger,
					literal: true,
					icon: previewHtml(row),
					group: t(row.category),
					run: () => {
						const at = field.selectionStart ?? field.value.length;
						apply(field, pickRow(field.value, start, at, row));
						closeMenu();
						field.focus();
					},
				};
			});
		if (!menu || menu.field !== field || menu.start !== start) {
			closeMenu();
			const shown = new Menu(itemsFor(query), { x: 0, y: 0, externalQuery: true, emptyText: 'No symbol matches', onClose: () => (menu = menu?.menu === shown ? undefined : menu) });
			shown.element.classList.add('oi-math-menu');
			menu = { menu: shown, field, start, query };
		} else if (menu.query !== query) {
			menu.menu.replace(itemsFor(query));
			menu.query = query;
		}
		menu.menu.setQuery(query);
		const point = caretPoint(field, start);
		menu.menu.place(point.x, point.bottom + 4, point.top);
	};

	document.addEventListener(
		'input',
		(event) => {
			if (applying) return;
			const found = fieldOf(event.target);
			if (!found) return;
			const { field, kind } = found;
			const state = stateOf(field);
			follow(state, field.value);
			state.last = undefined;
			const at = field.selectionStart ?? 0;
			const region = mathRegion(field.value, at, kind);
			if (!region || field.selectionEnd !== at) {
				closeMenu();
				return;
			}
			const input = event as InputEvent;
			const typed = input.inputType === 'insertText' && input.data?.length === 1 ? input.data : '';
			if (typed) {
				const rows = rowList();
				const text = field.value.slice(0, region.end);
				// a word finished by what was just typed, or a trigger that ends in a sign (`//`) just completed
				const expansion = expandAt(text, at - 1, rows, 'Typed', typed) ?? expandAt(text, at, rows, 'Typed', '');
				if (expansion && expansion.start >= region.start && !(state.quiet && state.quiet.start === expansion.start && field.value.startsWith(state.quiet.text, expansion.start))) {
					closeMenu();
					apply(field, expansion);
					return;
				}
			}
			// `\` and a name being typed: the list, narrowed to it
			const command = /\\([A-Za-z]*)$/.exec(field.value.slice(region.start, at));
			if (command && field.value[at - command[0].length - 1] !== '\\') showMenu(field, at - command[0].length, command[1]!);
			else closeMenu();
		},
		true,
	);

	document.addEventListener(
		'keydown',
		(event) => {
			if (event.defaultPrevented || event.isComposing) return;
			const found = fieldOf(event.target);
			if (!found) return;
			const { field, kind } = found;
			const state = stateOf(field);
			follow(state, field.value);
			const at = field.selectionStart ?? 0;
			const handled = (): void => {
				event.preventDefault();
				event.stopPropagation();
			};
			// Ctrl+Z right after a change: what you typed comes back, and that word stays as typed
			const primary = isApplePlatform() ? event.metaKey : event.ctrlKey;
			if (primary && !event.shiftKey && !event.altKey && event.code === 'KeyZ' && state.last && state.last.value === field.value && state.last.caret === at) {
				const { expansion } = state.last;
				applying = true;
				field.setRangeText(expansion.before, expansion.start, expansion.start + expansion.text.length, 'end');
				const caret = expansion.start + expansion.before.length;
				field.setSelectionRange(caret, caret);
				field.dispatchEvent(new Event('input', { bubbles: true }));
				applying = false;
				state.value = field.value;
				state.stopList = [];
				state.last = undefined;
				state.quiet = { start: expansion.start, text: expansion.before };
				handled();
				return;
			}
			if (menu?.field === field && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) return;
			const region = mathRegion(field.value, at, kind);
			if (!region || field.selectionEnd !== at || event.altKey || event.ctrlKey || event.metaKey) return;
			if (event.key === 'Tab') {
				const rows = rowList();
				// a word finished with Tab (`\frac`, `dd`)
				if (!event.shiftKey) {
					const expansion = expandAt(field.value.slice(0, region.end), at, rows, 'Tab');
					if (expansion && expansion.start >= region.start) {
						handled();
						apply(field, expansion);
						return;
					}
				}
				// the next of a shortcut's places
				const stop = event.shiftKey ? [...state.stopList].reverse().find((item) => item < at) : state.stopList.find((item) => item > at);
				if (stop !== undefined) {
					handled();
					moveTo(field, stop);
					if (!event.shiftKey && stop === state.stopList.at(-1)) state.stopList = [];
					return;
				}
				const target = tabTarget(field.value, at, region, kind, event.shiftKey);
				if (target !== undefined) {
					handled();
					moveTo(field, target);
				}
				return;
			}
			if (event.key === 'Enter' && !event.shiftKey && kind !== 'Plot') {
				// a row on a line of its own where the math has lines of its own (`Math:` alone on its line, or the body
				// alone); in `Math: …` on one line and in a sentence, on the same line
				const headLine = field.value.slice(region.start, (field.value.indexOf('\n', region.start) + 1 || field.value.length + 1) - 1);
				const newLine = kind === 'Math' && (region.start === 0 || headLine.trim() === '');
				const row = matrixRow(field.value, at, region, newLine);
				if (!row) return;
				handled();
				apply(field, { start: at, end: at, text: row.insert, caret: at + row.stopList[0]!, stopList: row.stopList.slice(1).map((stop) => at + stop), before: '' });
			}
		},
		true,
	);

	// the list goes with the field
	document.addEventListener('focusout', (event) => {
		if (menu && event.target === menu.field) setTimeout(() => menu && document.activeElement !== menu.field && closeMenu(), 0);
	});
}
