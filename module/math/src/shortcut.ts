// Shortcuts for typing math: a word becomes TeX when you finish it (`ppt` → ∂▢/∂t, `\pi` → π). Each
// row: what you type (`Trigger`), what it becomes (`Becomes`), its group, and when it fires: as you
// finish the word (Typed: a space, Tab, or any other character after it), only with Tab, or never.
//
// A trigger may hold places: `{letter}` (any one letter, `{letter2}` a second), `{number}` (digits), and
// `{size}` (a matrix's size: 3 is 3×3, 23 is 2 rows of 3); `Becomes` names them back (`\dot{{letter}}`),
// and `{cells}` fills a matrix of that size. In `Becomes`, an empty `{}` and a `#` are places to type: the
// cursor goes to the first, and Tab to the next.

import { symbolCategoryList, symbolEntry, symbolEntryList } from './catalog';
import { unicodeCommandMap } from './symbol';

/** When a row fires; `Removed`: a built-in row you took away (it shows only under Removed, to put back). */
export type ShortcutWhen = 'Typed' | 'Tab' | 'Off' | 'Removed';

export interface ShortcutRow {
	trigger: string;
	becomes: string;
	/** Its group: one the app comes with (`Greek`, a SymbolCategory) or one of yours. */
	category: string;
	when: ShortcutWhen;
	/** Other things to type for it (`:e` for `\varepsilon`, as LaTeX Suite has): each works as the trigger does. */
	also?: readonly string[];
}

/** Every trigger of a row as one field shows them: the trigger, then the others, with spaces between. */
export function triggerText(row: ShortcutRow): string {
	return [row.trigger, ...(row.also ?? [])].join(' ');
}

/** What is typed in that field, back: its first trigger and the others (spaces between; a comma can be a trigger). */
export function readTriggerText(text: string): { trigger: string; also: string[] } {
	const [trigger = '', ...also] = [...new Set(text.split(/\s+/).filter(Boolean))];
	return { trigger, also };
}

/** A row's other triggers as Setting and a file keep them (spaces between), back to a list. */
function alsoOf(text: string): { also?: string[] } {
	const also = readTriggerText(`- ${text}`).also;
	return also.length ? { also } : {};
}

/** The groups the app comes with, in its order. */
export const builtInGroupList: readonly string[] = symbolCategoryList;

/** Your order of the groups as Setting keeps it: the one-item entries of `Math.Shortcut` (`[Physics]`), in order. */
export function ownGroupList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item) => (Array.isArray(item) && item.length === 1 && typeof item[0] === 'string' && item[0] ? [item[0]] : []));
}

/** The groups in order: yours (or the app's), then any a row names that isn't there yet. */
export function shortcutGroupList(rowList: readonly ShortcutRow[], ownGroup: readonly string[]): string[] {
	const list = ownGroup.length ? [...ownGroup] : [...builtInGroupList];
	for (const row of rowList) if (row.when !== 'Removed' && !list.includes(row.category)) list.push(row.category);
	return list;
}

/** The shortcuts the app comes with; yours (Setting → Math → Shortcut) add to them, change them, or turn them off. */
export const builtInShortcutList: readonly ShortcutRow[] = [
	// every command: a symbol becomes its character as you finish it; a structure goes in with Tab (or from the list)
	...symbolEntryList.map((entry): ShortcutRow => ({ trigger: `\\${entry.name}`, becomes: entry.insert, category: entry.category, when: entry.character ? 'Typed' : 'Tab' })),
	// derivatives
	{ trigger: 'dd{letter}', becomes: '\\frac{d#}{d{letter}}', category: 'Derivative', when: 'Typed' },
	{ trigger: 'dd2{letter}', becomes: '\\frac{d^2 #}{d{letter}^2}', category: 'Derivative', when: 'Typed' },
	{ trigger: 'pp{letter}', becomes: '\\frac{∂ #}{∂ {letter}}', category: 'Derivative', when: 'Typed' },
	{ trigger: 'pp2{letter}', becomes: '\\frac{∂^2 #}{∂ {letter}^2}', category: 'Derivative', when: 'Typed' },
	{ trigger: 'pp{letter}{letter2}', becomes: '\\frac{∂^2 #}{∂ {letter} ∂ {letter2}}', category: 'Derivative', when: 'Typed' },
	{ trigger: 'dd', becomes: '\\frac{d#}{d#}', category: 'Derivative', when: 'Tab' },
	{ trigger: 'pp', becomes: '\\frac{∂ #}{∂ #}', category: 'Derivative', when: 'Tab' },
	// accents after a letter
	{ trigger: '{letter}dot', becomes: '\\dot{{letter}}', category: 'Accent', when: 'Typed' },
	{ trigger: '{letter}ddot', becomes: '\\ddot{{letter}}', category: 'Accent', when: 'Typed' },
	{ trigger: '{letter}bar', becomes: '\\bar{{letter}}', category: 'Accent', when: 'Typed' },
	{ trigger: '{letter}hat', becomes: '\\hat{{letter}}', category: 'Accent', when: 'Typed' },
	{ trigger: '{letter}vec', becomes: '\\vec{{letter}}', category: 'Accent', when: 'Typed' },
	{ trigger: '{letter}tilde', becomes: '\\tilde{{letter}}', category: 'Accent', when: 'Typed' },
	// fractions and roots
	{ trigger: 'sq', becomes: '\\sqrt{}', category: 'Fraction and root', when: 'Typed' },
	{ trigger: '//', becomes: '\\frac{}{}', category: 'Fraction and root', when: 'Typed' },
	{ trigger: '{number}/{number2}', becomes: '\\frac{{number}}{{number2}}', category: 'Fraction and root', when: 'Off' },
	// big operators with their limits to fill in (they follow where limits go; write __ and ^^ to stack them always)
	{ trigger: 'sum', becomes: '∑_{}^{}', category: 'Big operator', when: 'Typed' },
	{ trigger: 'prod', becomes: '∏_{}^{}', category: 'Big operator', when: 'Typed' },
	{ trigger: 'int', becomes: '∫_{}^{}', category: 'Big operator', when: 'Typed' },
	{ trigger: 'lim', becomes: '\\lim_{# → #}', category: 'Big operator', when: 'Typed' },
	// matrices: 2×2, or a size (pmat3, bmat23)
	{ trigger: 'pmat', becomes: '\\begin{pmatrix} {cells} \\end{pmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'pmat{size}', becomes: '\\begin{pmatrix} {cells} \\end{pmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'bmat', becomes: '\\begin{bmatrix} {cells} \\end{bmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'bmat{size}', becomes: '\\begin{bmatrix} {cells} \\end{bmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'vmat', becomes: '\\begin{vmatrix} {cells} \\end{vmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'vmat{size}', becomes: '\\begin{vmatrix} {cells} \\end{vmatrix}', category: 'Matrix', when: 'Typed' },
	{ trigger: 'cases', becomes: '\\begin{cases} # & # \\\\ # & # \\end{cases}', category: 'Matrix', when: 'Typed' },
];

function whenOf(text: string | undefined): ShortcutWhen {
	return text === 'Tab' || text === 'Off' || text === 'Removed' ? text : 'Typed';
}

/**
 * Your shortcuts as Setting keeps them (`Math.Shortcut`): each a list [Trigger, Becomes, Group, When, Also]. A
 * built-in one you changed, turned off, or removed is there too, under its trigger (When: Off, or Removed).
 * A one-item entry (`[Physics]`) is a group, in your order (see ownGroupList).
 */
export function ownShortcutList(value: unknown): ShortcutRow[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((item): ShortcutRow[] => {
		if (!Array.isArray(item)) return [];
		const [trigger, becomes, category, when, also] = item.map((part) => (typeof part === 'string' ? part : String(part ?? '')));
		if (!trigger || becomes === undefined) return [];
		return [{ trigger, becomes, category: category || 'Your own', when: whenOf(when), ...alsoOf(also ?? '') }];
	});
}

/** Your shortcuts as Setting keeps them (see ownShortcutList): your order of the groups first, when it isn't the app's. */
export function ownShortcutValue(rowList: readonly ShortcutRow[], groupList: readonly string[] = []): string[][] {
	const ownOrder = groupList.length > 0 && groupList.join('\n') !== builtInGroupList.join('\n');
	return [...(ownOrder ? groupList.map((group) => [group]) : []), ...rowList.map((row) => [row.trigger, row.becomes, row.category, row.when, ...(row.also?.length ? [row.also.join(' ')] : [])])];
}

/** Yours over the built-in ones (same trigger: yours wins), then yours that are new; the removed ones are not there. */
export function shortcutRowList(own: readonly ShortcutRow[]): ShortcutRow[] {
	const ownMap = new Map(own.map((row) => [row.trigger, row]));
	const list = builtInShortcutList.map((row) => ownMap.get(row.trigger) ?? row);
	for (const row of own) if (!builtInShortcutList.some((item) => item.trigger === row.trigger)) list.push(row);
	return list.filter((row) => row.when !== 'Removed');
}

/** The built-in rows you removed, to put back. */
export function removedShortcutList(own: readonly ShortcutRow[]): ShortcutRow[] {
	return own.filter((row) => row.when === 'Removed' && builtInShortcutList.some((item) => item.trigger === row.trigger));
}

// ---------------------------------------------------------------- matching

const holePattern: Readonly<Record<string, string>> = {
	letter: '([A-Za-zͰ-Ͽ])',
	letter2: '([A-Za-zͰ-Ͽ])',
	number: '(\\d+(?:\\.\\d+)?)',
	number2: '(\\d+(?:\\.\\d+)?)',
	size: '([1-9][1-9]?)',
};

interface Compiled {
	pattern: RegExp;
	holeList: string[];
}

const compiledMap = new Map<string, Compiled | null>();

function compile(trigger: string): Compiled | undefined {
	let compiled = compiledMap.get(trigger);
	if (compiled === undefined) {
		const holeList: string[] = [];
		let source = '';
		for (const part of trigger.split(/(\{[a-z0-9]+\})/)) {
			const name = /^\{([a-z0-9]+)\}$/.exec(part)?.[1];
			if (name && holePattern[name]) {
				holeList.push(name);
				source += holePattern[name];
			} else source += part.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
		}
		compiled = source ? { pattern: new RegExp(`${source}$`), holeList } : null;
		compiledMap.set(trigger, compiled);
	}
	return compiled ?? undefined;
}

/** The text a shortcut puts in, with its places (`{}`, `#`) found: offsets into `text`. */
export interface Filled {
	text: string;
	stopList: number[];
}

/** `Becomes` with the trigger's places filled in, and the places left to type in. */
export function fill(becomes: string, hole: Readonly<Record<string, string>>): Filled {
	let text = becomes.replace(/\{(letter2?|number2?|size)\}/g, (whole, name: string) => hole[name] ?? whole);
	text = text.replace(/\{cells\}/g, () => {
		const size = hole.size ?? '2';
		const rowCount = Number(size[0]);
		const columnCount = Number(size[1] ?? size[0]);
		return Array.from({ length: rowCount }, () => Array.from({ length: columnCount }, () => '#').join(' & ')).join(' \\\\ ');
	});
	const stopList: number[] = [];
	let out = '';
	for (let index = 0; index < text.length; index++) {
		const character = text[index]!;
		if (character === '\\' && text[index + 1] === '#') {
			out += '\\#';
			index++;
			continue;
		}
		if (character === '#') {
			stopList.push(out.length);
			continue;
		}
		out += character;
		if (character === '{' && text[index + 1] === '}' && text[index - 1] !== '\\') stopList.push(out.length);
	}
	return { text: out, stopList };
}

/** How far back from the cursor a trigger can start: longer than any trigger with its places filled in. */
const triggerReach = 64;

const triggerListMap = new WeakMap<readonly ShortcutRow[], ShortcutRow[]>();

/** Every trigger as a row of its own (a row's other triggers too), made once for each list of rows. */
function triggerListOf(rowList: readonly ShortcutRow[]): ShortcutRow[] {
	let list = triggerListMap.get(rowList);
	if (!list) {
		list = rowList.flatMap((row) => [row, ...(row.also ?? []).map((trigger): ShortcutRow => ({ ...row, trigger, also: undefined }))]);
		triggerListMap.set(rowList, list);
	}
	return list;
}

export interface Expansion {
	/** What to replace in the field: from `start` to `end` (the trigger, and the character that finished it when kept apart). */
	start: number;
	end: number;
	text: string;
	/** Where the cursor goes, and the places Tab goes to after it (offsets in the field once replaced), the last being the end. */
	caret: number;
	stopList: number[];
	/** The text that was there, for taking it back (Ctrl+Z right after). */
	before: string;
}

/** `text` put in at `start` in place of up to `end`, its places (`stopList`, offsets in `text`) made offsets in the field. */
function expansionOf(field: string, start: number, end: number, text: string, stopList: readonly number[]): Expansion {
	const absolute = stopList.map((stop) => start + stop);
	const last = start + text.length;
	return { start, end, text, caret: absolute[0] ?? last, stopList: [...absolute.slice(1), last].filter((stop, index, list) => list.indexOf(stop) === index), before: field.slice(start, end) };
}

/**
 * The shortcut that ends at `at` in `text`, as you finish a word (`how: 'Typed'`, with `finish` the
 * character just typed after it, at `at`) or press Tab. A word right after a letter or a backslash is
 * part of a longer one, and never fires; neither does a word inside `\text{…}`.
 */
export function expandAt(text: string, at: number, rowList: readonly ShortcutRow[], how: 'Typed' | 'Tab', finish = ''): Expansion | undefined {
	const before = text.slice(0, at);
	// a trigger ends where the cursor is: only the last characters can hold one (each key typed asks, in a long equation too)
	const offset = Math.max(0, before.length - triggerReach);
	const tail = before.slice(offset);
	let best: { row: ShortcutRow; match: RegExpExecArray; start: number } | undefined;
	for (const row of triggerListOf(rowList)) {
		if (row.when === 'Off' || row.when === 'Removed' || (how === 'Typed' && row.when !== 'Typed')) continue;
		const compiled = compile(row.trigger);
		const match = compiled?.pattern.exec(tail);
		if (!match) continue;
		const start = offset + match.index;
		const previous = before[start - 1] ?? '';
		const command = row.trigger.startsWith('\\');
		// a trigger that ends in a word waits for the word to end; one that ends in a sign (`//`), or starts with
		// one (`:e`, `@a`, as in LaTeX Suite), fires at once
		const endsInWord = /(?:[A-Za-z0-9]|\{[a-z0-9]+\})$/.test(row.trigger) && !/^[^A-Za-z0-9\\{]/.test(row.trigger);
		if (how === 'Typed' && (finish === '') === endsInWord) continue;
		// a word after a letter or a backslash is part of something longer (`\ddot` is no `dd`); a command after a backslash is `\\`
		if (command ? previous === '\\' : /^(?:[A-Za-z]|\{letter)/.test(row.trigger) ? /[A-Za-zͰ-Ͽ\\]/.test(previous) : previous === '\\') continue;
		if (how === 'Typed' && finish !== '' && (command ? /[A-Za-z]/.test(finish) : /[A-Za-z0-9]/.test(finish))) continue;
		// the longest match wins (`pp2x` over `x`-ending ones)
		if (!best || match[0].length > best.match[0].length) best = { row, match, start };
	}
	if (!best || insideText(text, best.start)) return undefined;
	const { row, match, start } = best;
	const compiled = compile(row.trigger)!;
	const hole: Record<string, string> = {};
	compiled.holeList.forEach((name, index) => (hole[name] = match[index + 1]!));
	const filled = fill(row.becomes, hole);
	// what finished it stays after it (or in its first place); a space or Tab after a word that opens places goes,
	// so you type straight into them (after a symbol, the space stays: `\mu = 2` reads μ = 2)
	const opensPlace = filled.stopList.length > 0;
	const keep = finish !== '\t' && !(opensPlace && (finish === ' ' || finish === '\n')) ? finish : '';
	let inserted = filled.text;
	let stopList = filled.stopList;
	if (keep) {
		const first = stopList[0];
		if (first === undefined) inserted += keep;
		else {
			inserted = inserted.slice(0, first) + keep + inserted.slice(first);
			stopList = stopList.map((stop, index) => (index === 0 ? stop + keep.length : stop > first ? stop + keep.length : stop));
		}
	}
	return expansionOf(text, start, at + finish.length, inserted, stopList);
}

/** True inside the words of `\text{…}` (and `\operatorname`, `\begin`, `\end`, `\color`): names, not math. */
function insideText(text: string, at: number): boolean {
	let depth = 0;
	for (let index = at - 1; index >= 0; index--) {
		const character = text[index]!;
		if (character === '}' && text[index - 1] !== '\\') depth++;
		else if (character === '{' && text[index - 1] !== '\\') {
			if (depth > 0) {
				depth--;
				continue;
			}
			const command = /\\([A-Za-z]+)\s*$/.exec(text.slice(0, index))?.[1];
			if (command && /^(?:text[a-z]*|mbox|operatorname|begin|end|color|textcolor|label|newcommand|renewcommand)$/.test(command)) return true;
		}
	}
	return false;
}

// ---------------------------------------------------------------- TeX for other apps

/**
 * Math as other apps' TeX reads it: each symbol kept as its character (∑, π, →) written as its command
 * again (`\sum`, `\pi`, `\rightarrow`), TeX's own names; words inside `\text{…}` stay as they are.
 */
export function standardTex(source: string): string {
	let out = '';
	for (let index = 0; index < source.length; ) {
		const character = String.fromCodePoint(source.codePointAt(index)!);
		const name = unicodeCommandMap[character];
		index += character.length;
		if (name === undefined || insideText(source, index - character.length)) {
			out += character;
			continue;
		}
		// a letter right after would join the command's name
		out += `\\${name}${/[A-Za-z]/.test(source[index] ?? '') ? ' ' : ''}`;
	}
	return out;
}

// ---------------------------------------------------------------- the list behind `\`

/** Rows for the `\` list: the commands and your words, best match first, for what follows the backslash; groups in `groupList`'s order. */
export function rowsForQuery(rowList: readonly ShortcutRow[], query: string, groupList: readonly string[] = builtInGroupList): ShortcutRow[] {
	const text = query.toLowerCase();
	const nameOf = (row: ShortcutRow): string => (row.trigger.startsWith('\\') ? row.trigger.slice(1) : row.trigger).toLowerCase();
	const place = (category: string): number => {
		const index = groupList.indexOf(category);
		return index < 0 ? groupList.length : index;
	};
	const scored = rowList
		.filter((row) => row.when !== 'Off' && row.when !== 'Removed')
		.map((row) => {
			const name = nameOf(row);
			const score = name === text ? 0 : name.startsWith(text) ? 1 : name.includes(text) ? 2 : -1;
			return { row, score, name };
		})
		.filter((item) => item.score >= 0);
	// nothing typed yet: the whole list, group by group, each in its own order
	if (text === '') return scored.map((item) => item.row).sort((left, right) => place(left.category) - place(right.category));
	scored.sort((left, right) => left.score - right.score || left.name.length - right.name.length || place(left.row.category) - place(right.row.category));
	return scored.map((item) => item.row);
}

/** A row picked from the list, put in place of `\query` (its places become places to type). */
export function pickRow(text: string, start: number, at: number, row: ShortcutRow): Expansion {
	const filled = fill(row.becomes.replace(/\{(letter2?|number2?)\}/g, '#'), { size: '2' });
	return expansionOf(text, start, at, filled.text, filled.stopList);
}

/**
 * What a row looks like, for the `\` list and the shortcut table: a symbol's character (`α`), or else TeX to
 * draw (`\vec{a}`, `\frac{∂ □}{∂ t}`): letters stand in for its places and for the letters it reads.
 */
export function previewOf(row: ShortcutRow): { character: string } | { tex: string } {
	const entry = row.trigger.startsWith('\\') ? symbolEntry(row.trigger.slice(1)) : undefined;
	if (entry?.character) return { character: entry.character };
	if (entry) {
		// a structure: its places hold a, b, c (`\frac{a}{b}`, `\vec{a}`, `\sqrt[a]{b}`)
		let letter = 0;
		const sample = (): string => 'abcdefgh'[letter++ % 8]!;
		return { tex: entry.insert.replace(/\{\}/g, () => `{${sample()}}`).replace(/\[\]/g, () => `[${sample()}]`).replace(/(?<!\\)#/g, sample) };
	}
	// its places (`{}`, `#`, a matrix's cells) as boxes, where fill finds them
	const filled = fill(row.becomes, { letter: 'x', letter2: 'y', number: '1', number2: '2', size: '2' });
	let tex = filled.text;
	for (const stop of [...filled.stopList].sort((left, right) => right - left)) tex = `${tex.slice(0, stop)}□${tex.slice(stop)}`;
	return { tex };
}

// ---------------------------------------------------------------- files: export and import

const csvHead = 'Trigger,Becomes,Category,When,Also';

function csvField(value: string): string {
	return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Rows as a CSV file (opens in any spreadsheet). */
export function shortcutCsv(rowList: readonly ShortcutRow[]): string {
	return [csvHead, ...rowList.map((row) => [row.trigger, row.becomes, row.category, row.when, (row.also ?? []).join(' ')].map(csvField).join(','))].join('\n') + '\n';
}

/** Reads a CSV of shortcuts: its rows, and what in it doesn't read (by line). */
export function readShortcutCsv(text: string): { rowList: ShortcutRow[]; problemList: string[] } {
	const recordList: string[][] = [];
	let field = '';
	let record: string[] = [];
	let quoted = false;
	for (let index = 0; index < text.length; index++) {
		const character = text[index]!;
		if (quoted) {
			if (character === '"' && text[index + 1] === '"') {
				field += '"';
				index++;
			} else if (character === '"') quoted = false;
			else field += character;
		} else if (character === '"') quoted = true;
		else if (character === ',') {
			record.push(field);
			field = '';
		} else if (character === '\n' || character === '\r') {
			if (character === '\r' && text[index + 1] === '\n') index++;
			record.push(field);
			recordList.push(record);
			record = [];
			field = '';
		} else field += character;
	}
	if (field !== '' || record.length) {
		record.push(field);
		recordList.push(record);
	}
	const rowList: ShortcutRow[] = [];
	const problemList: string[] = [];
	recordList.forEach((cellList, index) => {
		if (index === 0 && cellList[0]?.trim() === 'Trigger') return;
		if (cellList.every((cell) => cell.trim() === '')) return;
		const [trigger = '', becomes = '', category = 'Your own', when = 'Typed', also = ''] = cellList.map((cell) => cell.trim());
		if (!trigger) {
			problemList.push(`line ${index + 1}: no trigger`);
			return;
		}
		rowList.push({
			trigger,
			becomes,
			category: category || 'Your own',
			when: whenOf(when),
			...alsoOf(also),
		});
	});
	return { rowList, problemList };
}
