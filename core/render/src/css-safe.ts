// The CSS a theme brings, or a snippet you write, made safe before the page uses it. CSS can't run
// code, but it can load things from the web, and a rule that loads only when it matches tells a
// server what is on your screen: `.tree-item[data-path^="Diary/"] { background: url(https://…) }`
// reports your folder's name. So anything that loads from outside goes; only pictures and fonts held
// in the CSS itself (`data:`) stay. The text is read as the browser reads CSS (comments, strings,
// escapes such as `\75 rl(`), and written out again from what was read, so nothing slips through
// between two readings. `checkSheet` looks again at what the browser made of it.

import { t, tr } from '@octaether/core-sdk';

/** What the CSS was made into, and each thing taken out (said in a sentence, for you and for the AI). */
export interface SafeCss {
	css: string;
	removedList: string[];
}

/** Longer CSS than this is refused whole. */
export const cssLengthLimit = 256 * 1024;

/** At-rules kept: they hold rules or say how to draw. Anything else (`@import`, `@namespace`, `@layer`) goes. */
const keptAtRuleSet = new Set(['media', 'supports', 'container', 'keyframes', '-webkit-keyframes', 'font-face', 'scope', 'starting-style', 'property', 'page', 'font-feature-values', 'counter-style']);
/** At-rules whose block holds declarations, not rules. */
const declarationAtRuleSet = new Set(['font-face', 'property', 'page', 'counter-style']);
/** Functions whose argument is a place to load from. */
const loadingFunctionSet = new Set(['url', 'src', 'image-set', '-webkit-image-set', 'image', 'cross-fade', '-webkit-cross-fade']);
/** Old ways to run something from CSS: never kept. */
const forbiddenPropertySet = new Set(['behavior', '-moz-binding']);
const safeDataPattern = /^data:(?:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml)|font\/(?:woff2|woff|ttf|otf)|application\/(?:font-woff2?|x-font-(?:ttf|otf)))[;,]/i;

type TokenKind = 'Space' | 'String' | 'Url' | 'Function' | 'Ident' | 'AtKeyword' | 'Hash' | 'Delim' | 'Number' | 'Open' | 'Close' | 'Semicolon' | 'Colon' | 'Comma' | 'Bad';

interface Token {
	kind: TokenKind;
	/** The decoded text (an ident's name with escapes read, a string's content, a url's address). */
	value: string;
	/** For Open/Close: the bracket. For Number: the number with its unit as written. */
	raw: string;
}

const isNameCharacter = (character: string): boolean => /[A-Za-z0-9_\-\u0080-￿]/.test(character);
const isNameStart = (character: string): boolean => /[A-Za-z_\u0080-￿]/.test(character);

/** Reads CSS into tokens (CSS Syntax 3, the parts that matter here). Comments are dropped. */
function tokenize(text: string): Token[] {
	const list: Token[] = [];
	let at = 0;
	const peek = (offset = 0): string => text[at + offset] ?? '';
	/** `\` and what it stands for: up to six hex digits (and one space after), or the next character. */
	const escape = (): string => {
		at++; // the backslash
		const hex = /^[0-9a-fA-F]{1,6}/.exec(text.slice(at, at + 6));
		if (hex) {
			at += hex[0].length;
			if (/\s/.test(peek())) at++;
			const code = Number.parseInt(hex[0], 16);
			return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '�' : String.fromCodePoint(code);
		}
		const character = peek();
		at++;
		return character;
	};
	const validEscape = (offset = 0): boolean => peek(offset) === '\\' && peek(offset + 1) !== '\n' && peek(offset + 1) !== '';
	const startsName = (offset = 0): boolean => {
		const first = peek(offset);
		if (first === '-') return isNameStart(peek(offset + 1)) || peek(offset + 1) === '-' || validEscape(offset + 1);
		return isNameStart(first) || validEscape(offset);
	};
	const name = (): string => {
		let result = '';
		while (at < text.length) {
			if (validEscape()) result += escape();
			else if (isNameCharacter(peek())) result += text[at++]!;
			else break;
		}
		return result;
	};
	const string = (quote: string): Token => {
		at++;
		let value = '';
		while (at < text.length) {
			const character = peek();
			if (character === quote) {
				at++;
				return { kind: 'String', value, raw: quote };
			}
			if (character === '\n') return { kind: 'Bad', value, raw: '' };
			if (character === '\\') {
				if (peek(1) === '\n') at += 2;
				else if (peek(1) === '') at++;
				else value += escape();
				continue;
			}
			value += character;
			at++;
		}
		return { kind: 'String', value, raw: quote };
	};
	while (at < text.length) {
		const character = peek();
		if (character === '/' && peek(1) === '*') {
			const end = text.indexOf('*/', at + 2);
			at = end < 0 ? text.length : end + 2;
			continue;
		}
		if (/\s/.test(character)) {
			while (/\s/.test(peek())) at++;
			list.push({ kind: 'Space', value: ' ', raw: ' ' });
			continue;
		}
		if (character === '"' || character === "'") {
			list.push(string(character));
			continue;
		}
		if (/[0-9]/.test(character) || ((character === '.' || character === '+' || character === '-') && /[0-9]/.test(peek(character === '.' ? 1 : peek(1) === '.' ? 2 : 1)))) {
			const match = /^[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/.exec(text.slice(at))!;
			at += match[0].length;
			let unit = '';
			if (peek() === '%') {
				unit = '%';
				at++;
			} else if (startsName()) unit = name();
			list.push({ kind: 'Number', value: match[0] + unit, raw: match[0] + unit });
			continue;
		}
		if (character === '#' && (isNameCharacter(peek(1)) || validEscape(1))) {
			at++;
			list.push({ kind: 'Hash', value: name(), raw: '#' });
			continue;
		}
		if (character === '@' && startsName(1)) {
			at++;
			list.push({ kind: 'AtKeyword', value: name(), raw: '@' });
			continue;
		}
		if (startsName()) {
			const word = name();
			if (peek() === '(') {
				at++;
				if (word.toLowerCase() === 'url') {
					// url(…) without quotes is one token; with quotes it is a function holding a string
					while (/\s/.test(peek())) at++;
					if (peek() !== '"' && peek() !== "'") {
						let value = '';
						while (at < text.length && peek() !== ')') {
							if (validEscape()) value += escape();
							else value += text[at++]!;
						}
						at++;
						list.push({ kind: 'Url', value: value.trim(), raw: '' });
						continue;
					}
				}
				list.push({ kind: 'Function', value: word, raw: '' });
				continue;
			}
			list.push({ kind: 'Ident', value: word, raw: '' });
			continue;
		}
		at++;
		if (character === '{' || character === '(' || character === '[') list.push({ kind: 'Open', value: character, raw: character });
		else if (character === '}' || character === ')' || character === ']') list.push({ kind: 'Close', value: character, raw: character });
		else if (character === ';') list.push({ kind: 'Semicolon', value: ';', raw: ';' });
		else if (character === ':') list.push({ kind: 'Colon', value: ':', raw: ':' });
		else if (character === ',') list.push({ kind: 'Comma', value: ',', raw: ',' });
		else if (character === '\\') list.push({ kind: 'Delim', value: '\\', raw: '\\' });
		else list.push({ kind: 'Delim', value: character, raw: character });
	}
	return list;
}

/** An identifier written back so it reads as the same name (escaping what isn't a name character). */
function writeName(value: string): string {
	let result = '';
	for (const [index, character] of [...value].entries()) {
		const ok = isNameCharacter(character) && !(index === 0 && /[0-9]/.test(character)) && !(index === 1 && value[0] === '-' && /[0-9]/.test(character));
		result += ok ? character : `\\${character.codePointAt(0)!.toString(16)} `;
	}
	return result;
}

/** A string written back in double quotes; `<` too is escaped, so the text never closes a <style>. */
function writeString(value: string): string {
	return `"${value.replace(/[\\"\n<]/g, (character) => `\\${character.codePointAt(0)!.toString(16)} `)}"`;
}

function writeToken(token: Token): string {
	switch (token.kind) {
		case 'Space':
			return ' ';
		case 'String':
			return writeString(token.value);
		case 'Url':
			return `url(${writeString(token.value)})`;
		case 'Function':
			return `${writeName(token.value)}(`;
		case 'Ident':
			return writeName(token.value);
		case 'AtKeyword':
			return `@${writeName(token.value)}`;
		case 'Hash':
			return `#${writeName(token.value)}`;
		case 'Number':
			return token.value;
		default:
			return token.raw;
	}
}

/** The tokens of one block (`{` … `}`) or up to a stop token at depth 0. */
class Reader {
	at = 0;
	constructor(readonly list: readonly Token[]) {}
	atEnd(): boolean {
		return this.at >= this.list.length;
	}
	peek(): Token | undefined {
		return this.list[this.at];
	}
	/** Tokens until (not including) a `;` or `{` at depth 0, or a `}` that closes the block we are in. */
	prelude(stopAtSemicolon: boolean): Token[] {
		const out: Token[] = [];
		let depth = 0;
		while (!this.atEnd()) {
			const token = this.peek()!;
			if (depth === 0 && (token.kind === 'Open' && token.value === '{')) break;
			if (depth === 0 && token.kind === 'Close' && token.value === '}') break;
			if (depth === 0 && stopAtSemicolon && token.kind === 'Semicolon') break;
			if (token.kind === 'Open' || token.kind === 'Function') depth++;
			if (token.kind === 'Close') depth = Math.max(0, depth - 1);
			out.push(token);
			this.at++;
		}
		return out;
	}
	/** The tokens inside a `{` … `}` (the reader is on the `{`); the reader ends after the `}`. */
	block(): Token[] {
		this.at++; // {
		const out: Token[] = [];
		let depth = 0;
		while (!this.atEnd()) {
			const token = this.peek()!;
			this.at++;
			if (token.kind === 'Open' && token.value === '{') depth++;
			if (token.kind === 'Close' && token.value === '}') {
				if (depth === 0) break;
				depth--;
			}
			out.push(token);
		}
		return out;
	}
}

const trimSpace = (list: Token[]): Token[] => {
	let start = 0;
	let end = list.length;
	while (start < end && list[start]!.kind === 'Space') start++;
	while (end > start && list[end - 1]!.kind === 'Space') end--;
	return list.slice(start, end);
};
/** Tokens written back; two that would run together into one (`u` `rl(` → `url(`) get an empty comment between them. */
const writeList = (list: readonly Token[]): string => {
	let out = '';
	let previous: Token | undefined;
	for (const token of list) {
		const glued = previous !== undefined && ['Ident', 'AtKeyword', 'Hash', 'Number', 'Function'].includes(previous.kind) && previous.kind !== 'Function' && (['Ident', 'Function', 'Url', 'Number', 'Hash'].includes(token.kind) || (token.kind === 'Delim' && (token.value === '-' || token.value === '%')));
		const minus = previous?.kind === 'Delim' && previous.value === '-' && ['Ident', 'Function', 'Url', 'Number'].includes(token.kind);
		out += (glued || minus ? '/**/' : '') + writeToken(token);
		previous = token;
	}
	return out;
};
/** A block written back: `{ inner }`, or `{ }` when nothing is left in it. */
const wrap = (inner: string): string => (inner.trim() ? `{ ${inner} }` : '{ }');

/** What in a value loads from outside, said for the report; undefined when nothing does. */
function loadingProblem(list: readonly Token[]): string | undefined {
	for (let index = 0; index < list.length; index++) {
		const token = list[index]!;
		if (token.kind === 'Url' && !safeDataPattern.test(token.value)) return `url(${token.value.slice(0, 60)})`;
		if (token.kind === 'Function') {
			const name = token.value.toLowerCase();
			if (name === 'expression') return 'expression()';
			if (loadingFunctionSet.has(name)) {
				// every string or url inside it is a place to load from
				let depth = 1;
				for (let inner = index + 1; inner < list.length && depth > 0; inner++) {
					const item = list[inner]!;
					if (item.kind === 'Function' || item.kind === 'Open') depth++;
					else if (item.kind === 'Close') depth--;
					else if ((item.kind === 'String' || item.kind === 'Url') && !safeDataPattern.test(item.value)) return `${token.value}(${item.value.slice(0, 60)})`;
				}
			}
		}
		if (token.kind === 'Bad') return t('a string left open');
	}
	return undefined;
}

/** A declaration block, nested rules allowed (CSS nesting): each declaration checked, the safe ones written back. */
function declarationBlock(list: Token[], removedList: string[]): string {
	const reader = new Reader(list);
	const out: string[] = [];
	while (!reader.atEnd()) {
		const token = reader.peek()!;
		if (token.kind === 'Space' || token.kind === 'Semicolon') {
			reader.at++;
			continue;
		}
		// `name: value` up to `;`, or a nested rule (`&:hover { … }`, `.child { … }`, `@media … { … }`)
		const save = reader.at;
		const head = reader.prelude(true);
		const next = reader.peek();
		if (next?.kind === 'Open' && next.value === '{') {
			reader.at = save;
			out.push(...ruleList(reader, removedList, true));
			continue;
		}
		if (next?.kind === 'Semicolon') reader.at++;
		const clean = trimSpace(head);
		const colon = clean.findIndex((item) => item.kind === 'Colon');
		const name = clean[0];
		if (colon < 1 || !name || (name.kind !== 'Ident' && !(name.kind === 'Delim' && name.value === '-'))) {
			if (clean.length) removedList.push(tr`“${writeList(clean).slice(0, 60)}”, which isn’t a declaration`);
			continue;
		}
		const property = writeList(trimSpace(clean.slice(0, colon)));
		const value = trimSpace(clean.slice(colon + 1));
		if (forbiddenPropertySet.has(property.toLowerCase())) {
			removedList.push(tr`${property}, which can run code`);
			continue;
		}
		const problem = loadingProblem(value);
		if (problem) {
			removedList.push(tr`${property}: ${problem}, which loads from outside`);
			continue;
		}
		if (value.some((item) => item.kind === 'Delim' && item.value === '<')) {
			removedList.push(tr`${property}: a “<” outside a string`);
			continue;
		}
		out.push(`${property}: ${writeList(value)};`);
	}
	return out.join(' ');
}

/** Rules at one level (the sheet, or inside @media): each kept, cleaned, or taken out with a reason. */
function ruleList(reader: Reader, removedList: string[], nested = false): string[] {
	const out: string[] = [];
	while (!reader.atEnd()) {
		const token = reader.peek()!;
		if (token.kind === 'Space' || token.kind === 'Semicolon') {
			reader.at++;
			continue;
		}
		if (token.kind === 'Close' && token.value === '}') {
			reader.at++;
			continue;
		}
		if (token.kind === 'AtKeyword') {
			reader.at++;
			const name = token.value.toLowerCase();
			const prelude = trimSpace(reader.prelude(true));
			const next = reader.peek();
			const body = next?.kind === 'Open' && next.value === '{' ? reader.block() : undefined;
			if (body === undefined && next?.kind === 'Semicolon') reader.at++;
			if (!keptAtRuleSet.has(name)) {
				removedList.push(name === 'import' ? t('@import, which loads from outside') : name === 'layer' ? t('@layer (the app places it in its own layer)') : `@${token.value}`);
				if (nested) return out;
				continue;
			}
			const problem = loadingProblem(prelude);
			if (problem || body === undefined) {
				if (problem) removedList.push(`@${token.value} ${problem}`);
				if (nested) return out;
				continue;
			}
			const head = `@${writeName(token.value)}${prelude.length ? ` ${writeList(prelude)}` : ''}`;
			if (declarationAtRuleSet.has(name)) out.push(`${head} ${wrap(declarationBlock(body, removedList))}`);
			else if (name === 'keyframes' || name === '-webkit-keyframes') {
				const inner = new Reader(body);
				const frameList: string[] = [];
				while (!inner.atEnd()) {
					const selector = trimSpace(inner.prelude(false));
					const open = inner.peek();
					if (!open) break;
					if (open.kind !== 'Open' || open.value !== '{') {
						inner.at++;
						continue;
					}
					frameList.push(`${writeList(selector)} ${wrap(declarationBlock(inner.block(), removedList))}`);
				}
				out.push(`${head} ${wrap(frameList.join(' '))}`);
			} else out.push(`${head} ${wrap(ruleList(new Reader(body), removedList).join(' '))}`);
			if (nested) return out;
			continue;
		}
		// a style rule: its selector, then its declarations
		const selector = trimSpace(reader.prelude(false));
		const open = reader.peek();
		if (!open || open.kind !== 'Open' || open.value !== '{') {
			reader.at++;
			continue;
		}
		const body = reader.block();
		const problem = loadingProblem(selector) ?? (selector.some((item) => item.kind === 'Delim' && item.value === '<') ? 'a “<”' : undefined);
		if (problem) removedList.push(tr`a rule whose selector holds ${problem}`);
		else if (selector.length) out.push(`${writeList(selector)} ${wrap(declarationBlock(body, removedList))}`);
		if (nested) return out;
	}
	return out;
}

/** CSS made safe: nothing loads from outside, nothing runs, written back from what was read. */
export function safeCss(text: string): SafeCss {
	if (text.length > cssLengthLimit) return { css: '', removedList: [tr`all of it: it is longer than ${cssLengthLimit / 1024} KB`] };
	const removedList: string[] = [];
	const css = ruleList(new Reader(tokenize(text)), removedList).join('\n');
	return { css, removedList };
}

/**
 * A second look, at what the browser itself made of the CSS: any rule that still names a place
 * outside (a reading the filter didn't expect) is taken out. Returns how many went.
 */
export function checkSheet(sheet: CSSStyleSheet | null | undefined): number {
	if (!sheet) return 0;
	let removed = 0;
	const outside = (text: string): boolean => /@import/i.test(text) || [...text.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi)].some((match) => !safeDataPattern.test(match[2]!.trim()));
	type Holder = { cssRules: CSSRuleList; deleteRule(index: number): void };
	const walk = (holder: Holder): void => {
		for (let index = holder.cssRules.length - 1; index >= 0; index--) {
			const rule = holder.cssRules[index]!;
			// keyframes are looked at whole; rules that hold rules (media, nesting) are walked into
			const keyframes = 'appendRule' in rule;
			const holding = !keyframes && 'cssRules' in rule && 'deleteRule' in rule;
			const own = keyframes || !holding ? rule.cssText : 'style' in rule ? (rule as CSSStyleRule).style.cssText : '';
			if (outside(own)) {
				holder.deleteRule(index);
				removed++;
			} else if (holding) walk(rule as unknown as Holder);
		}
	};
	try {
		walk(sheet);
	} catch {
		// a sheet that can't be read can't be checked: it was made here, so this doesn't happen
	}
	return removed;
}
