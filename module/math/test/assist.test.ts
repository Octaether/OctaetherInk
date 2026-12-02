// Typing math: shortcuts as you finish a word, the `\` list, places Tab goes to, matrices, files of shortcuts.
import { describe, expect, it } from 'vitest';
import {
	builtInGroupList,
	builtInShortcutList,
	expandAt,
	mathRegion,
	matrixRow,
	ownGroupList,
	ownShortcutList,
	ownShortcutValue,
	pickRow,
	previewOf,
	readShortcutCsv,
	readTriggerText,
	removedShortcutList,
	rowsForQuery,
	shortcutCsv,
	shortcutGroupList,
	shortcutRowList,
	symbolCategoryList,
	symbolEntryList,
	tabTarget,
	triggerText,
} from '../src/typing';

/** Types `typed` at the end of `text` (its last character finishing the word), as the editor does: the result and the cursor. */
function type(text: string, how: 'Typed' | 'Tab' = 'Typed', rowList = builtInShortcutList): { text: string; caret: number; stopList: number[] } | undefined {
	const finish = how === 'Typed' ? text.slice(-1) : '';
	const at = how === 'Typed' ? text.length - 1 : text.length;
	const expansion = expandAt(text, at, rowList, how, finish) ?? (how === 'Typed' ? expandAt(text, text.length, rowList, 'Typed', '') : undefined);
	if (!expansion) return undefined;
	return { text: text.slice(0, expansion.start) + expansion.text + text.slice(expansion.end), caret: expansion.caret, stopList: expansion.stopList };
}

describe('symbols as you finish them', () => {
	it('turns \\name into its character once a non-letter follows, keeping what followed (a space too)', () => {
		expect(type('2\\pi ')?.text).toBe('2π ');
		expect(type('\\mu ')?.text).toBe('μ ');
		expect(type('\\alpha)')?.text).toBe('α)');
		expect(type('\\sum_')?.text).toBe('∑_');
		expect(type('\\exist ')?.text).toBe('∃ ');
		// a longer name goes on: \in is no symbol while \int is typed
		expect(type('\\int')).toBeUndefined();
		expect(type('\\int ')?.text).toBe('∫ ');
		// \\ is a line break, not a command
		expect(type('a \\\\pi ')).toBeUndefined();
	});
	it('leaves names inside \\text{…} alone', () => {
		expect(type('\\text{\\pi ')).toBeUndefined();
		expect(type('\\text{sq ')).toBeUndefined();
	});
	it('puts a structure in with Tab, with its places', () => {
		expect(type('\\frac ')).toBeUndefined();
		const frac = type('\\frac', 'Tab')!;
		expect(frac.text).toBe('\\frac{}{}');
		expect(frac.caret).toBe(6);
		expect(frac.stopList).toEqual([8, 9]);
	});
});

describe('words that become math', () => {
	it('derivatives: ppt, ddx, pp2x, ppxy, the cursor where the function goes', () => {
		const ppt = type('ppt ')!;
		expect(ppt.text).toBe('\\frac{∂ }{∂ t}');
		expect(ppt.caret).toBe('\\frac{∂ '.length);
		expect(ppt.stopList).toEqual([ppt.text.length]);
		expect(type('ddx ')?.text).toBe('\\frac{d}{dx}');
		expect(type('pp2x ')?.text).toBe('\\frac{∂^2 }{∂ x^2}');
		expect(type('ppxy ')?.text).toBe('\\frac{∂^2 }{∂ x ∂ y}');
	});
	it('accents after a letter, a root, a sum with its limits to fill in', () => {
		// nothing to type in: the space stays, as after a symbol
		expect(type('xdot ')?.text).toBe('\\dot{x} ');
		expect(type('xbar ')?.text).toBe('\\bar{x} ');
		expect(type('sq ')?.text).toBe('\\sqrt{}');
		const sum = type('sum ')!;
		expect(sum.text).toBe('∑_{}^{}');
		expect(sum.caret).toBe(3);
		expect(sum.stopList).toEqual([6, 7]);
	});
	it('never fires inside a longer word or a command (\\ddot is no dd, \\sqrt no sq)', () => {
		expect(type('\\ddot ')).toBeUndefined();
		expect(type('\\sqrt ')).toBeUndefined();
		expect(type('xydot ')).toBeUndefined();
		expect(type('isq ')).toBeUndefined();
	});
	it('// becomes a fraction at once; 3/4 only when that row is turned on', () => {
		expect(type('a//')?.text).toBe('a\\frac{}{}');
		expect(type('3/4 ')).toBeUndefined();
		const on = builtInShortcutList.map((row) => (row.trigger === '{number}/{number2}' ? { ...row, when: 'Typed' as const } : row));
		expect(type('x + 3/4 ', 'Typed', on)?.text).toBe('x + \\frac{3}{4} ');
	});
	it('matrices by size: pmat is 2×2, pmat3 3×3, bmat23 2 rows of 3', () => {
		expect(type('pmat ')?.text).toBe('\\begin{pmatrix}  &  \\\\  &  \\end{pmatrix}');
		expect(type('bmat23 ')?.text).toBe('\\begin{bmatrix}  &  &  \\\\  &  &  \\end{bmatrix}');
		expect(type('pmat3 ')!.stopList).toHaveLength(9);
	});
	it('your own words: pi → π as a whole word, yours over the built-in one, a row turned off stays quiet', () => {
		const rowList = shortcutRowList([{ trigger: 'pi', becomes: 'π', category: 'Your own', when: 'Typed' }, { trigger: 'sq', becomes: '\\sqrt[]{}', category: 'Fraction and root', when: 'Typed' }, { trigger: '{letter}bar', becomes: '\\bar{{letter}}', category: 'Accent', when: 'Off' }]);
		expect(type('2pi ', 'Typed', rowList)?.text).toBe('2π ');
		expect(type('(pi)', 'Typed', rowList)?.text).toBe('(π)');
		expect(type('spin ', 'Typed', rowList)).toBeUndefined();
		expect(type('sq ', 'Typed', rowList)?.text).toBe('\\sqrt[]{}');
		expect(type('xbar ', 'Typed', rowList)?.text).toBeUndefined();
	});
});

describe('the \\ list', () => {
	it('finds commands by what follows the backslash, closest first, in the singular', () => {
		const list = rowsForQuery(builtInShortcutList, 'par').map((row) => row.trigger);
		expect(list.slice(0, 2)).toEqual(['\\partial', '\\parallel']);
		expect(rowsForQuery(builtInShortcutList, 'exist').map((row) => row.trigger)).toEqual(['\\exist', '\\nexist']);
		expect(rowsForQuery(builtInShortcutList, 'pi')[0]!.trigger).toBe('\\pi');
	});
	it('a pick puts the symbol, or the structure with its places, where \\query was', () => {
		const text = 'a + \\fr';
		const row = builtInShortcutList.find((item) => item.trigger === '\\frac')!;
		const picked = pickRow(text, 4, text.length, row);
		expect(picked.text).toBe('\\frac{}{}');
		expect(picked.caret).toBe(4 + 6);
	});
	it('groups every symbol, each group named in the singular', () => {
		for (const entry of symbolEntryList) expect(symbolCategoryList).toContain(entry.category);
		expect(symbolCategoryList.filter((name) => /s$/.test(name))).toEqual([]);
		expect(symbolEntryList.find((entry) => entry.name === 'partial')?.category).toBe('Operator');
		expect(symbolEntryList.find((entry) => entry.name === 'to')?.category).toBe('Arrow');
		expect(symbolEntryList.some((entry) => entry.name === 'exists')).toBe(false);
	});
});

describe('where Tab and Enter go', () => {
	it('finds the math: a block after its header, a plot line, {Math: …} in a sentence', () => {
		expect(mathRegion('Math: x^2', 7, 'Math')).toEqual({ start: 6, end: 9 });
		expect(mathRegion('The rate {Math: k[A]^2} is', 18, 'Text')).toEqual({ start: 16, end: 22 });
		expect(mathRegion('The rate {Math: k} is', 3, 'Text')).toBeUndefined();
		// $…$, and one still being typed (no closing $ yet); not $$, not after "$ "
		expect(mathRegion('Rate $k[A]$ now', 8, 'Text')).toEqual({ start: 6, end: 10 });
		expect(mathRegion('Rate $\\al', 9, 'Text')).toEqual({ start: 6, end: 9 });
		expect(mathRegion('Rate $ 5 and', 9, 'Text')).toBeUndefined();
		expect(tabTarget('a $x$ b', 4, mathRegion('a $x$ b', 4, 'Text')!, 'Text', false)).toBe(5);
		// a whole note: a Math block's body, or math in a sentence
		const note = 'Text $y$ here\n\nMath:\n\tx^2\n\t+ 1\n\nAfter';
		expect(mathRegion(note, note.indexOf('x^2') + 1, 'Note')).toEqual({ start: note.indexOf('\tx^2'), end: note.indexOf('+ 1') + 3, as: 'Math' });
		expect(mathRegion(note, 6, 'Note')).toEqual({ start: 6, end: 7, as: 'Text' });
		expect(mathRegion(note, note.indexOf('After') + 2, 'Note')).toBeUndefined();
	});
	it('Tab: the next cell of a matrix, past \\end from the last; out of a group; out of {Math: …}', () => {
		const text = '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}';
		const region = { start: 0, end: text.length };
		const cell = (name: string): number => text.indexOf(` ${name} `) + 1;
		expect(tabTarget(text, cell('a') + 1, region, 'Math', false)).toBe(cell('b'));
		expect(tabTarget(text, cell('b') + 1, region, 'Math', false)).toBe(cell('c'));
		expect(tabTarget(text, cell('d') + 1, region, 'Math', false)).toBe(text.length);
		expect(tabTarget(text, cell('c'), region, 'Math', true)).toBe(cell('b'));
		expect(tabTarget('x^{2+y} + 1', 5, { start: 0, end: 11 }, 'Math', false)).toBe(7);
		const sentence = 'so {Math: x^2} here';
		expect(tabTarget(sentence, 12, mathRegion(sentence, 12, 'Text')!, 'Text', false)).toBe(14);
	});
	it('Tab at the start of a line still lines things up', () => {
		expect(tabTarget('a \\\\\n', 5, { start: 0, end: 5 }, 'Math', false)).toBeUndefined();
	});
	it('Enter in a matrix: a new row with as many cells, each a place to type', () => {
		const text = '\\begin{bmatrix} a & b & c \\end{bmatrix}';
		const row = matrixRow(text, text.indexOf('c') + 1, { start: 0, end: text.length }, true)!;
		expect(row.insert).toBe(' \\\\\n &  & ');
		expect(row.stopList).toEqual([4, 7, 10]);
		expect(matrixRow('\\begin{aligned} a &= b \\end{aligned}', 20, { start: 0, end: 36 }, true)).toBeUndefined();
	});
});

describe('shortcut files', () => {
	it('writes and reads back a CSV, with commas and quotes in cells', () => {
		const rowList = [{ trigger: 'pi', becomes: 'π', category: 'Your own' as const, when: 'Typed' as const }, { trigger: 'bin', becomes: '\\binom{#}{#}, "n"', category: 'Fraction and root' as const, when: 'Tab' as const }];
		expect(readShortcutCsv(shortcutCsv(rowList))).toEqual({ rowList, problemList: [] });
		expect(readShortcutCsv('Trigger,Becomes\n,x\n').problemList).toEqual(['line 2: no trigger']);
	});
});

describe('more than one trigger, at once with a sign, previews, the list in its groups', () => {
	it('a row takes other triggers (Also); one that starts with a sign fires as soon as it is typed', () => {
		const rowList = shortcutRowList(ownShortcutList([['\\varepsilon', 'ε', 'Greek', 'Typed', ':e'], ['\\epsilon', 'ϵ', 'Greek', 'Typed', '@e eps']]));
		// :e and @e at once, as in LaTeX Suite (no space needed after)
		expect(type('x = :e', 'Typed', rowList)?.text).toBe('x = ε');
		expect(type('x = @e', 'Typed', rowList)?.text).toBe('x = ϵ');
		// a word among them still waits for the word to end
		expect(type('x = eps', 'Typed', rowList)).toBeUndefined();
		expect(type('x = eps ', 'Typed', rowList)?.text).toBe('x = ϵ ');
		// and the command's own name still works
		expect(type('\\varepsilon ', 'Typed', rowList)?.text).toBe('ε ');
		expect(ownShortcutValue(ownShortcutList([['\\varepsilon', 'ε', 'Greek', 'Typed', ' :e   :ve ']]))).toEqual([['\\varepsilon', 'ε', 'Greek', 'Typed', ':e :ve']]);
	});
	it('a file keeps them in an Also column, and a file without one still reads', () => {
		const rowList = [{ trigger: '\\varepsilon', becomes: 'ε', category: 'Greek' as const, when: 'Typed' as const, also: [':e'] }];
		expect(readShortcutCsv(shortcutCsv(rowList)).rowList).toEqual(rowList);
		expect(readShortcutCsv('Trigger,Becomes,Category,When\npi,π,Greek,Typed\n').rowList).toEqual([{ trigger: 'pi', becomes: 'π', category: 'Greek', when: 'Typed' }]);
	});
	it('a preview: a symbol its character; a structure its TeX with letters in its places; a word its TeX with x and □', () => {
		const row = (trigger: string) => builtInShortcutList.find((item) => item.trigger === trigger)!;
		expect(previewOf(row('\\alpha'))).toEqual({ character: 'α' });
		expect(previewOf(row('\\frac'))).toEqual({ tex: '\\frac{a}{b}' });
		expect(previewOf(row('\\vec'))).toEqual({ tex: '\\vec{a}' });
		expect(previewOf(row('pp{letter}'))).toEqual({ tex: '\\frac{∂ □}{∂ x}' });
		expect('tex' in previewOf(row('pmat')) && previewOf(row('pmat'))).toEqual({ tex: '\\begin{pmatrix} □ & □ \\\\ □ & □ \\end{pmatrix}' });
	});
	it('with nothing typed after \\, the list goes group by group', () => {
		const order = rowsForQuery(builtInShortcutList, '').map((row) => (symbolCategoryList as readonly string[]).indexOf(row.category));
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});
});

describe('groups of your own, removed rows, every trigger in one field', () => {
	it('one field holds a row’s triggers, spaces between; a comma can be one', () => {
		expect(triggerText({ trigger: '\\varepsilon', becomes: 'ε', category: 'Greek', when: 'Typed', also: [':e', '@ve'] })).toBe('\\varepsilon :e @ve');
		expect(readTriggerText('  \\varepsilon   :e :e ,, ')).toEqual({ trigger: '\\varepsilon', also: [':e', ',,'] });
	});
	it('your order of the groups is kept with the rows, made and renamed groups too', () => {
		const value = ownShortcutValue([{ trigger: 'F', becomes: '\\vec{F}', category: 'Physics', when: 'Typed' }], ['Physics', 'Greek', 'Empty one']);
		expect(value[0]).toEqual(['Physics']);
		expect(ownGroupList(value)).toEqual(['Physics', 'Greek', 'Empty one']);
		expect(ownShortcutList(value)).toEqual([{ trigger: 'F', becomes: '\\vec{F}', category: 'Physics', when: 'Typed' }]);
		// the groups a row names come after yours; the app's order isn't written
		const rowList = shortcutRowList(ownShortcutList(value));
		expect(shortcutGroupList(rowList, ownGroupList(value)).slice(0, 3)).toEqual(['Physics', 'Greek', 'Empty one']);
		expect(ownShortcutValue([], [...builtInGroupList])).toEqual([]);
		// the \ list goes in that order
		expect(rowsForQuery(rowList, '', shortcutGroupList(rowList, ownGroupList(value)))[0]!.category).toBe('Physics');
	});
	it('a built-in row removed is gone from typing and the list, and can be put back', () => {
		const own = ownShortcutList([['\\alpha', 'α', 'Greek', 'Removed']]);
		const rowList = shortcutRowList(own);
		expect(rowList.some((row) => row.trigger === '\\alpha')).toBe(false);
		expect(removedShortcutList(own).map((row) => row.trigger)).toEqual(['\\alpha']);
		expect(type('\\alpha ', 'Typed', rowList)).toBeUndefined();
		expect(rowsForQuery(rowList, 'alpha').some((row) => row.trigger === '\\alpha')).toBe(false);
	});
});
