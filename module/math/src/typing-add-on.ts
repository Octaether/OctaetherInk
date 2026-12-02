// Typing math, as the Math module's add-on to every field math is typed in (a Math block, {Math: …} in a
// sentence, a plot's line, a Math column's cell): `\` opens a list of symbols and structures (the app's menu,
// so it follows the theme); a symbol becomes its character as you finish its name (`\pi` → π); a word becomes
// TeX (`ppt` → ∂▢/∂t) with places Tab goes through; Tab moves through a matrix's cells and out of a group;
// Enter in a matrix adds a row; Ctrl+Z right after a change takes it back to what you typed, and leaves that
// word alone. The app hands it the fields (core-sdk TypingField); it never knows what they are.

import type { PropertyValue } from '@octaether/core-format';
import { type MenuEntry, type QueryMenu, type TypingAddOn, type TypingContext, type TypingField, t } from '@octaether/core-sdk';
import { type Expansion, type Region, type ShortcutRow, expandAt, mathRegion, matrixRow, ownGroupList, ownShortcutList, pickRow, previewOf, rowsForQuery, shortcutGroupList, shortcutPreviewHtml, shortcutRowList, tabTarget } from './typing';

interface FieldState {
	value: string;
	/** Places Tab goes to (a shortcut's), kept in step with what is typed around them. */
	stopList: number[];
	/** The last change made here, for Ctrl+Z right after. */
	last?: { expansion: Expansion; value: string; caret: number };
	/** A word given back by Ctrl+Z: not changed again where it is. */
	quiet?: { start: number; text: string };
}

/** How the math at the caret is typed: a field's own kind; in a whole note, as a Math block's or as {Math: …}. */
const kindIn = (field: TypingField, region: Region): 'Math' | 'Plot' | 'Text' => region.as ?? (field.kind === 'Note' ? 'Math' : field.kind);

const isApple = (): boolean => typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

export function mathTyping(context: TypingContext): TypingAddOn {
	// state per field, by what has its focus (the field objects the app hands over may be new each time)
	const stateMap = new WeakMap<HTMLElement, FieldState>();
	let menu: { menu: QueryMenu; field: TypingField; start: number; query: string } | undefined;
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
		const value = context.setting('Math.Shortcut');
		if (known && known.value === value) return known;
		const list = shortcutRowList(ownShortcutList(value));
		// the list goes group by group in your order (Setting → Math → Shortcut)
		known = { value, rowList: list, groupList: shortcutGroupList(list, ownGroupList(value)) };
		return known;
	};

	const stateOf = (field: TypingField): FieldState => {
		let state = stateMap.get(field.focusElement);
		if (!state) {
			state = { value: field.value, stopList: [] };
			stateMap.set(field.focusElement, state);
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
	const apply = (field: TypingField, expansion: Expansion): void => {
		const state = stateOf(field);
		field.setRangeText(expansion.text, expansion.start, expansion.end, 'end');
		field.setSelectionRange(expansion.caret, expansion.caret);
		field.changed();
		state.value = field.value;
		state.stopList = [...expansion.stopList];
		state.last = { expansion, value: field.value, caret: expansion.caret };
		state.quiet = undefined;
	};

	const closeMenu = (): void => {
		const shown = menu;
		menu = undefined;
		shown?.menu.close();
	};

	/** The `\` list, for the command being typed before the cursor (`\par`). */
	const showMenu = (field: TypingField, start: number, query: string): void => {
		if (context.setting('Math.SymbolMenu') === false || !context.menu?.openQuery) return;
		// the whole list group by group while nothing follows the \; then the best matches first, the shortest name first
		const entriesFor = (query: string): MenuEntry[] =>
			rowsForQuery(current().rowList, query, current().groupList).map((row): MenuEntry => {
				const command = row.trigger.startsWith('\\');
				return {
					title: command ? row.trigger.slice(1) : row.trigger,
					icon: previewHtml(row),
					group: t(row.category),
					run: () => {
						const at = field.selectionStart;
						apply(field, pickRow(field.value, start, at, row));
						closeMenu();
						field.focus();
					},
				};
			});
		if (!menu || menu.field.focusElement !== field.focusElement || menu.start !== start) {
			closeMenu();
			const shown: QueryMenu = context.menu.openQuery({
				x: 0,
				y: 0,
				itemList: entriesFor(query),
				emptyText: t('No symbol matches'),
				className: 'oi-math-menu',
				onClose: () => {
					if (menu?.menu === shown) menu = undefined;
				},
			});
			menu = { menu: shown, field, start, query };
		} else if (menu.query !== query) {
			menu.menu.replace?.(entriesFor(query));
			menu.query = query;
		}
		menu.field = field;
		menu.menu.setQuery(query);
		const point = field.caretRect(start);
		menu.menu.place(point.left, point.bottom + 4, point.top);
	};

	return {
		input(field, input) {
			const state = stateOf(field);
			follow(state, field.value);
			state.last = undefined;
			const at = field.selectionStart;
			const region = mathRegion(field.value, at, field.kind);
			if (!region || field.selectionEnd !== at) {
				closeMenu();
				return;
			}
			const typed = input.inputType === 'insertText' && input.data?.length === 1 ? input.data : '';
			if (typed) {
				const rows = current().rowList;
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

		key(field, event) {
			const state = stateOf(field);
			follow(state, field.value);
			const at = field.selectionStart;
			// Ctrl+Z right after a change: what you typed comes back, and that word stays as typed
			const primary = isApple() ? event.metaKey : event.ctrlKey;
			if (primary && !event.shiftKey && !event.altKey && event.code === 'KeyZ' && state.last && state.last.value === field.value && state.last.caret === at) {
				const { expansion } = state.last;
				field.setRangeText(expansion.before, expansion.start, expansion.start + expansion.text.length, 'end');
				const caret = expansion.start + expansion.before.length;
				field.setSelectionRange(caret, caret);
				field.changed();
				state.value = field.value;
				state.stopList = [];
				state.last = undefined;
				state.quiet = { start: expansion.start, text: expansion.before };
				return true;
			}
			// the list takes its own keys
			if (menu?.field.focusElement === field.focusElement && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) return false;
			const region = mathRegion(field.value, at, field.kind);
			if (!region || field.selectionEnd !== at || event.altKey || event.ctrlKey || event.metaKey) return false;
			if (event.key === 'Tab') {
				const rows = current().rowList;
				// a word finished with Tab (`\frac`, `dd`)
				if (!event.shiftKey) {
					const expansion = expandAt(field.value.slice(0, region.end), at, rows, 'Tab');
					if (expansion && expansion.start >= region.start) {
						apply(field, expansion);
						return true;
					}
				}
				// the next of a shortcut's places
				const stop = event.shiftKey ? [...state.stopList].reverse().find((item) => item < at) : state.stopList.find((item) => item > at);
				if (stop !== undefined) {
					field.setSelectionRange(stop, stop);
					if (!event.shiftKey && stop === state.stopList.at(-1)) state.stopList = [];
					return true;
				}
				const target = tabTarget(field.value, at, region, kindIn(field, region), event.shiftKey);
				if (target === undefined) return false;
				field.setSelectionRange(target, target);
				return true;
			}
			if (event.key === 'Enter' && !event.shiftKey && field.kind !== 'Plot') {
				const kind = kindIn(field, region);
				// a row on a line of its own where the math has lines of its own (`Math:` alone on its line, or the body
				// alone); in `Math: …` on one line and in a sentence, on the same line
				const headLine = field.value.slice(region.start, (field.value.indexOf('\n', region.start) + 1 || field.value.length + 1) - 1);
				const newLine = kind === 'Math' && (region.start === 0 || field.value[region.start - 1] === '\n' || headLine.trim() === '');
				const row = matrixRow(field.value, at, region, newLine);
				if (!row) return false;
				apply(field, { start: at, end: at, text: row.insert, caret: at + row.stopList[0]!, stopList: row.stopList.slice(1).map((stop) => at + stop), before: '' });
				return true;
			}
			return false;
		},

		leave(field) {
			// the list goes with the field (unless the focus went to it)
			if (menu?.field.focusElement === field.focusElement) closeMenu();
		},
	};
}
