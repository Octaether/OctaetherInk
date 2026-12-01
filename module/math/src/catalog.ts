// Every command the math editor offers, in groups you can find: the `\` list shows them, and the
// shortcut table (shortcut.ts) is built from them. A symbol becomes its character as you type it
// (`\pi` → π; the file keeps π, which reads exactly as \pi); a structure is put in with places to
// type in (`\frac{}{}`: Tab goes from one to the next).

import { greekMap, largeOperatorMap, operatorMap, ordinaryMap, overAccentMap, underAccentMap } from './symbol';

/** The groups of the `\` list and of Setting → Math → Shortcut, in this order. */
export const symbolCategoryList = ['Greek', 'Relation', 'Arrow', 'Set and logic', 'Operator', 'Big operator', 'Accent', 'Derivative', 'Fraction and root', 'Matrix', 'Font and text', 'Other'] as const;

export type SymbolCategory = (typeof symbolCategoryList)[number];

export interface SymbolEntry {
	/** The command's name, without the backslash (`alpha`, `frac`). */
	name: string;
	/** What it becomes: the character (`α`), or TeX with places to type: `{}` an empty place, `#` one inside text. */
	insert: string;
	category: SymbolCategory;
	/** One character it turns into as you type (a symbol); a structure is put in as `insert`. */
	character?: string;
}

const arrowNameSet = new Set(['to', 'gets', 'get', 'mapsto', 'longmapsto', 'implies', 'imply', 'impliedby', 'iff']);
const relationNameSet = new Set([
	'leq', 'le', 'geq', 'ge', 'neq', 'ne', 'equiv', 'approx', 'cong', 'sim', 'simeq', 'propto', 'll', 'gg', 'prec', 'succ', 'preceq', 'succeq',
	'mid', 'nmid', 'parallel', 'perp', 'asymp', 'doteq', 'coloneqq', 'leqslant', 'geqslant', 'lesssim', 'gtrsim',
]);
const setNameSet = new Set([
	'in', 'ni', 'notin', 'subset', 'supset', 'subseteq', 'supseteq', 'subsetneq', 'supsetneq', 'cup', 'cap', 'sqcup', 'sqcap', 'setminus',
	'forall', 'exists', 'exist', 'nexists', 'nexist', 'neg', 'lnot', 'land', 'lor', 'wedge', 'vee', 'therefore', 'because', 'vdash', 'dashv',
	'models', 'model', 'emptyset', 'varnothing', 'top', 'bot', 'complement', 'aleph',
]);
const operatorNameSet = new Set([
	'pm', 'mp', 'times', 'div', 'cdot', 'ast', 'star', 'circ', 'bullet', 'oplus', 'ominus', 'otimes', 'oslash', 'odot', 'wr', 'amalg', 'dagger',
	'ddagger', 'partial', 'nabla', 'infty', 'prime', 'degree', 'hbar', 'ell', 'Re', 'Im', 'wp', 'angle',
]);
/** TeX's plural names, kept readable, never offered: the list shows the singular. */
const pluralSet = new Set(['exists', 'nexists', 'implies', 'models', 'gets', 'rightleftharpoons', 'leftrightharpoons', 'ldots', 'vdots']);

function symbolCategory(name: string): SymbolCategory {
	if (greekMap[name]) return 'Greek';
	if (largeOperatorMap[name]) return 'Big operator';
	if (arrowNameSet.has(name) || /arrow|harpoon/.test(name)) return 'Arrow';
	if (relationNameSet.has(name)) return 'Relation';
	if (setNameSet.has(name)) return 'Set and logic';
	if (operatorNameSet.has(name)) return 'Operator';
	return 'Other';
}

/** Structures: TeX with places to type in. */
const structureList: readonly Omit<SymbolEntry, 'character'>[] = [
	{ name: 'frac', insert: '\\frac{}{}', category: 'Fraction and root' },
	{ name: 'dfrac', insert: '\\dfrac{}{}', category: 'Fraction and root' },
	{ name: 'tfrac', insert: '\\tfrac{}{}', category: 'Fraction and root' },
	{ name: 'sqrt', insert: '\\sqrt{}', category: 'Fraction and root' },
	{ name: 'nroot', insert: '\\sqrt[]{}', category: 'Fraction and root' },
	{ name: 'binom', insert: '\\binom{}{}', category: 'Fraction and root' },
	{ name: 'pmatrix', insert: '\\begin{pmatrix} # & # \\\\ # & # \\end{pmatrix}', category: 'Matrix' },
	{ name: 'bmatrix', insert: '\\begin{bmatrix} # & # \\\\ # & # \\end{bmatrix}', category: 'Matrix' },
	{ name: 'vmatrix', insert: '\\begin{vmatrix} # & # \\\\ # & # \\end{vmatrix}', category: 'Matrix' },
	{ name: 'matrix', insert: '\\begin{matrix} # & # \\\\ # & # \\end{matrix}', category: 'Matrix' },
	{ name: 'case', insert: '\\begin{cases} # & # \\\\ # & # \\end{cases}', category: 'Matrix' },
	{ name: 'aligned', insert: '\\begin{aligned} # &= # \\\\ &= # \\end{aligned}', category: 'Matrix' },
	{ name: 'text', insert: '\\text{}', category: 'Font and text' },
	{ name: 'mathrm', insert: '\\mathrm{}', category: 'Font and text' },
	{ name: 'mathbf', insert: '\\mathbf{}', category: 'Font and text' },
	{ name: 'mathbb', insert: '\\mathbb{}', category: 'Font and text' },
	{ name: 'mathcal', insert: '\\mathcal{}', category: 'Font and text' },
	{ name: 'mathfrak', insert: '\\mathfrak{}', category: 'Font and text' },
	{ name: 'operatorname', insert: '\\operatorname{}', category: 'Font and text' },
	{ name: 'left', insert: '\\left( # \\right)', category: 'Other' },
	{ name: 'overset', insert: '\\overset{}{}', category: 'Accent' },
	{ name: 'underbrace', insert: '\\underbrace{}_{}', category: 'Accent' },
	{ name: 'overbrace', insert: '\\overbrace{}^{}', category: 'Accent' },
];


/** The whole list, symbols first by group, then structures. */
export const symbolEntryList: readonly SymbolEntry[] = (() => {
	const list: SymbolEntry[] = [];
	const seen = new Set<string>();
	for (const table of [greekMap, ordinaryMap, operatorMap, largeOperatorMap]) {
		for (const [name, character] of Object.entries(table)) {
			if (!/^[A-Za-z]+$/.test(name) || /^[\x00-\x7f]*$/.test(character) || seen.has(name)) continue;
			seen.add(name);
			if (pluralSet.has(name)) continue;
			list.push({ name, insert: character, character, category: symbolCategory(name) });
		}
	}
	for (const [name] of [...Object.entries(overAccentMap), ...Object.entries(underAccentMap)]) {
		if (name === 'overbrace' || name === 'underbrace') continue;
		list.push({ name, insert: `\\${name}{}`, category: 'Accent' });
	}
	list.push(...structureList);
	return list;
})();

/** A command by its name, TeX's plural names included (`\exists` as well as `\exist`). */
export function symbolEntry(name: string): SymbolEntry | undefined {
	return symbolEntryList.find((entry) => entry.name === name) ?? (() => {
		for (const table of [greekMap, ordinaryMap, operatorMap, largeOperatorMap]) {
			const character = table[name];
			if (character && !/^[\x00-\x7f]*$/.test(character)) return { name, insert: character, character, category: symbolCategory(name) };
		}
		return undefined;
	})();
}
