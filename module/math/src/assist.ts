// Where math is in a text field, and where Tab and Enter take you inside it: the next cell of a
// matrix, out of a `{…}` group, out of `{Math: …}`. The app's editor asks these as you type.

export interface Region {
	start: number;
	end: number;
}

/**
 * The math around `at`: a Math block's whole body (after its `Math:` header, inside `$$`), a plot's line,
 * or in other text the inside of `{Math: …}`. Undefined where there is no math.
 */
export function mathRegion(text: string, at: number, kind: 'Math' | 'Plot' | 'Text'): Region | undefined {
	if (kind === 'Plot') return { start: 0, end: text.length };
	if (kind === 'Math') {
		const head = /^(?:Math(?:@\d+)?(?:[ \t]*\{[^\n]*\})?:[ \t]?|\$\$[ \t]*)/.exec(text);
		const start = head ? head[0].length : 0;
		const tail = /\$\$\s*$/.exec(text);
		const end = tail && tail.index >= start ? tail.index : text.length;
		return at >= start && at <= end ? { start, end } : undefined;
	}
	const pattern = /\{Math:[ \t]?/g;
	for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
		const start = match.index + match[0].length;
		const close = closingBrace(text, start);
		const end = close ?? text.length;
		if (at >= start && at <= end) return { start, end };
		if (close === undefined) break;
	}
	return undefined;
}

/** The `}` that closes a group opened just before `from` (`\{` and `\}` are characters), or undefined. */
export function closingBrace(text: string, from: number): number | undefined {
	let depth = 0;
	for (let index = from; index < text.length; index++) {
		const character = text[index]!;
		if (text[index - 1] === '\\' && (character === '{' || character === '}')) continue;
		if (character === '{') depth++;
		else if (character === '}') {
			if (depth === 0) return index;
			depth--;
		}
	}
	return undefined;
}

/** The `{` that opens the group `at` is in, within the region, or undefined. */
function openingBrace(text: string, at: number, region: Region): number | undefined {
	let depth = 0;
	for (let index = at - 1; index >= region.start; index--) {
		const character = text[index]!;
		if (text[index - 1] === '\\' && (character === '{' || character === '}')) continue;
		if (character === '}') depth++;
		else if (character === '{') {
			if (depth === 0) return index;
			depth--;
		}
	}
	return undefined;
}

const tableEnvironment = 'matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix|cases|rcases|case|rcase|aligned|align\\*?|alignat\\*?|gathered|gather\\*?|split|array';

/** The innermost matrix-like environment around `at`: where its cells begin and end. */
function tableAround(text: string, at: number, region: Region): { start: number; end: number; name: string } | undefined {
	const beginPattern = new RegExp(`\\\\begin\\{(${tableEnvironment})\\}(?:\\{[^}]*\\})?`, 'g');
	let found: { start: number; end: number; name: string } | undefined;
	const slice = text.slice(region.start, region.end);
	for (let match = beginPattern.exec(slice); match; match = beginPattern.exec(slice)) {
		const start = region.start + match.index + match[0].length;
		if (start > at) break;
		// the matching \end, with others of the same name inside counted
		let depth = 0;
		let end: number | undefined;
		const pairPattern = new RegExp(`\\\\(begin|end)\\{${match[1]!.replace('*', '\\*')}\\}`, 'g');
		pairPattern.lastIndex = start - region.start;
		for (let pair = pairPattern.exec(slice); pair; pair = pairPattern.exec(slice)) {
			if (pair[1] === 'begin') depth++;
			else if (depth === 0) {
				end = region.start + pair.index;
				break;
			} else depth--;
		}
		const close = end ?? region.end;
		if (at <= close) found = { start, end: close, name: match[1]! };
	}
	return found;
}

/** Where a cell's text starts: past the spaces after a `&` or `\\` (and a new line). */
function cellStart(text: string, from: number): number {
	let index = from;
	while (index < text.length && /[ \t\n]/.test(text[index]!)) index++;
	return index;
}

/**
 * Where Tab (forward) or Shift+Tab goes from `at` in math, before Tab's own places (a shortcut's): the
 * next cell of a matrix (past its end from the last), else past the `}` of the group it is in, else out of
 * `{Math: …}`. Undefined: Tab does what it always does (a tab at a line's start, nesting a paragraph).
 */
export function tabTarget(text: string, at: number, region: Region, kind: 'Math' | 'Plot' | 'Text', back: boolean): number | undefined {
	// a tab at the start of a line lines up a long equation, as before
	const lineStart = text.lastIndexOf('\n', at - 1) + 1;
	if (!back && text.slice(lineStart, at).trim() === '' && kind === 'Math') return undefined;
	const table = tableAround(text, at, region);
	if (table) {
		const inside = text.slice(table.start, table.end);
		const separator = /&|\\\\/g;
		const boundaryList: number[] = [];
		for (let match = separator.exec(inside); match; match = separator.exec(inside)) boundaryList.push(table.start + match.index + match[0].length);
		if (!back) {
			const next = boundaryList.find((boundary) => boundary > at);
			if (next !== undefined) return cellStart(text, next);
			// from the last cell: out past \end{…}
			const endMatch = new RegExp(`^\\\\end\\{${table.name.replace('*', '\\*')}\\}`).exec(text.slice(table.end));
			return table.end + (endMatch ? endMatch[0].length : 0);
		}
		// back: to the start of the cell before this one
		const startList = [table.start, ...boundaryList].map((boundary) => cellStart(text, boundary)).filter((start) => start <= at);
		return startList.length >= 2 ? startList[startList.length - 2] : cellStart(text, table.start);
	}
	const open = openingBrace(text, at, region);
	if (open !== undefined) {
		if (back) return open;
		const close = closingBrace(text, open + 1);
		if (close !== undefined) return close + 1;
	}
	// out of {Math: …} in a sentence
	if (kind === 'Text' && !back) return region.end < text.length && text[region.end] === '}' ? region.end + 1 : region.end;
	return undefined;
}

/**
 * Enter in a matrix: a new row with as many cells as this one, each a place to type (the first gets the
 * cursor). `newLine`: on a line of its own (a Math block), or on this one (in a sentence).
 */
export function matrixRow(text: string, at: number, region: Region, newLine: boolean): { insert: string; stopList: number[] } | undefined {
	const table = tableAround(text, at, region);
	if (!table || /^(?:aligned|align\*?|alignat\*?|gathered|gather\*?|split)$/.test(table.name)) return undefined;
	const inside = text.slice(table.start, table.end);
	const rowList = inside.split('\\\\');
	// the row the cursor is in
	let index = 0;
	let seen = 0;
	for (; index < rowList.length; index++) {
		seen += rowList[index]!.length + 2;
		if (table.start + seen - 2 >= at) break;
	}
	const row = rowList[Math.min(index, rowList.length - 1)] ?? '';
	const cellCount = row.split('&').length;
	const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
	const indent = /^[ \t]*/.exec(line)![0];
	let insert = newLine ? ` \\\\\n${indent}` : ' \\\\ ';
	const stopList: number[] = [];
	for (let cell = 0; cell < cellCount; cell++) {
		if (cell > 0) insert += ' & ';
		stopList.push(insert.length);
	}
	return { insert, stopList };
}
