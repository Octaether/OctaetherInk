// Where a line's Markdown pieces are, for the live editor: each piece's range, the marks it hides while the
// caret is elsewhere (`**`, `](url)`), and what it is. Reads text as renderInline does (markdown.ts), so
// what the editor draws is what the page draws. Loaded with the editor, not at start.

import { type PropertyMap, findClosingBracket, parseFlowMapText } from '@octaether/core-format';
import { findClose, inlineMathClose, readInlineBlock, safeUrl } from './markdown';

export type InlineSpanKind = 'Strong' | 'Emphasis' | 'Strike' | 'Highlight' | 'Code' | 'Link' | 'Styled' | 'Escape' | 'Item' | 'NoteLink' | 'Picture' | 'Tag' | 'Url';

export interface InlineSpan {
	kind: InlineSpanKind;
	from: number;
	to: number;
	/** The marks shown only while the caret is in the piece (`**` and `**`, `[` and `](url)`). */
	markList: [number, number][];
	/** An inline block's type (`Math`). */
	type?: string;
	/** Where a link goes: a note's name (`[[Note]]`) or a web address. */
	target?: string;
	/** `[words]{Color: Red}`, `{Text {Color: Red}: words}`: its look. */
	property?: PropertyMap;
}

const punctuationPattern = /[!-/:-@[-`{-~]/;
const imagePathPattern = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i;
const isWordCharacter = (character: string | undefined): boolean => character !== undefined && /[\p{L}\p{N}]/u.test(character);

const emphasisList = [
	['**', 'Strong'],
	['__', 'Strong'],
	['~~', 'Strike'],
	['==', 'Highlight'],
	['*', 'Emphasis'],
	['_', 'Emphasis'],
] as const;

/** The Markdown pieces of `text` (one line, or a part of one), with ranges from `offset`; nested ones follow their parent. */
export function inlineSpanList(text: string, offset = 0): InlineSpan[] {
	const out: InlineSpan[] = [];
	scan(text, 0, text.length, offset, out);
	return out;
}

function scan(text: string, from: number, to: number, offset: number, out: InlineSpan[]): void {
	// read as renderInline reads its own copy of the text: indexes are within [from, to)
	const piece = text.slice(from, to);
	const at = (index: number): number => offset + from + index;
	let index = 0;
	while (index < piece.length) {
		const character = piece[index]!;
		const rest = piece.slice(index);
		if (character === '\\' && index + 1 < piece.length && punctuationPattern.test(piece[index + 1]!)) {
			out.push({ kind: 'Escape', from: at(index), to: at(index + 2), markList: [[at(index), at(index + 1)]] });
			index += 2;
			continue;
		}
		if (character === '`') {
			const run = /^`+/.exec(rest)![0];
			const close = piece.indexOf(run, index + run.length);
			if (close > 0) {
				out.push({ kind: 'Code', from: at(index), to: at(close + run.length), markList: [[at(index), at(index + run.length)], [at(close), at(close + run.length)]] });
				index = close + run.length;
				continue;
			}
		}
		if (character === '$') {
			const close = inlineMathClose(piece, index);
			if (close > 0) {
				out.push({ kind: 'Item', from: at(index), to: at(close + 1), markList: [], type: 'Math', property: new Map() });
				index = close + 1;
				continue;
			}
		}
		if (character === '{' && /[A-Z]/.test(piece[index + 1] ?? '')) {
			const inline = readInlineBlock(piece, index);
			if (inline) {
				if (inline.type === 'Text') {
					out.push({ kind: 'Styled', from: at(index), to: at(inline.end), markList: [[at(index), at(inline.contentStart)], [at(inline.contentEnd), at(inline.end)]], property: inline.property });
					scan(piece, inline.contentStart, inline.contentEnd, offset + from, out);
				} else out.push({ kind: 'Item', from: at(index), to: at(inline.end), markList: [], type: inline.type, property: inline.property });
				index = inline.end;
				continue;
			}
		}
		if (rest.startsWith('![[') || rest.startsWith('[[')) {
			const start = index + (rest.startsWith('!') ? 3 : 2);
			const close = piece.indexOf(']]', start);
			if (close > start) {
				const inner = piece.slice(start, close);
				const bar = inner.indexOf('|');
				const target = bar >= 0 ? inner.slice(0, bar) : inner;
				const labelStart = bar >= 0 ? start + bar + 1 : start;
				if (rest.startsWith('!') && imagePathPattern.test(target.trim())) out.push({ kind: 'Picture', from: at(index), to: at(close + 2), markList: [] });
				else out.push({ kind: 'NoteLink', from: at(index), to: at(close + 2), markList: [[at(index), at(labelStart)], [at(close), at(close + 2)]], target: target.trim() });
				index = close + 2;
				continue;
			}
		}
		if (rest.startsWith('![')) {
			const close = findClosingBracket(piece, index + 1);
			if (close > 0 && piece[close + 1] === '(') {
				const urlClose = piece.indexOf(')', close + 2);
				const source = urlClose > 0 ? piece.slice(close + 2, urlClose).trim().replace(/^<(.*)>$/, '$1') : '';
				if (source !== '' && !/^(?:javascript|vbscript|file):/i.test(source)) {
					out.push({ kind: 'Picture', from: at(index), to: at(urlClose + 1), markList: [] });
					index = urlClose + 1;
					continue;
				}
			}
		}
		if (character === '[') {
			const close = findClosingBracket(piece, index);
			const next = close > 0 ? piece[close + 1] : undefined;
			if (close > 0 && next === '{') {
				const propertyClose = findClosingBracket(piece, close + 1);
				const parsed = propertyClose > 0 ? parseFlowMapText(piece.slice(close + 1, propertyClose + 1)) : undefined;
				if (parsed && !parsed.problem) {
					out.push({ kind: 'Styled', from: at(index), to: at(propertyClose + 1), markList: [[at(index), at(index + 1)], [at(close), at(propertyClose + 1)]], property: parsed.value });
					scan(piece, index + 1, close, offset + from, out);
					index = propertyClose + 1;
					continue;
				}
			}
			if (close > 0 && next === '(') {
				const urlClose = piece.indexOf(')', close + 2);
				const url = urlClose > 0 ? safeUrl(piece.slice(close + 2, urlClose)) : undefined;
				if (url) {
					out.push({ kind: 'Link', from: at(index), to: at(urlClose + 1), markList: [[at(index), at(index + 1)], [at(close), at(urlClose + 1)]], target: url });
					scan(piece, index + 1, close, offset + from, out);
					index = urlClose + 1;
					continue;
				}
			}
		}
		let matched = false;
		for (const [delimiter, kind] of emphasisList) {
			if (!rest.startsWith(delimiter) || /\s/.test(piece[index + delimiter.length] ?? ' ')) continue;
			if (delimiter[0] === '_' && isWordCharacter(piece[index - 1])) continue;
			const close = findClose(piece, index + delimiter.length, delimiter);
			if (close < 0) continue;
			if (delimiter[0] === '_' && isWordCharacter(piece[close + delimiter.length])) continue;
			const end = close + delimiter.length;
			out.push({ kind, from: at(index), to: at(end), markList: [[at(index), at(index + delimiter.length)], [at(close), at(end)]] });
			scan(piece, index + delimiter.length, close, offset + from, out);
			index = end;
			matched = true;
			break;
		}
		if (matched) continue;
		if (character === '#' && !isWordCharacter(piece[index - 1]) && piece[index - 1] !== '&') {
			if (piece[index + 1] === '[') {
				const close = piece.indexOf(']', index + 2);
				if (close > index + 2) {
					out.push({ kind: 'Tag', from: at(index), to: at(close + 1), markList: [] });
					index = close + 1;
					continue;
				}
			}
			const tagMatch = /^#([\p{L}\p{N}_\-/]+)/u.exec(rest);
			if (tagMatch && /[^\p{N}]/u.test(tagMatch[1]!)) {
				out.push({ kind: 'Tag', from: at(index), to: at(index + tagMatch[0].length), markList: [] });
				index += tagMatch[0].length;
				continue;
			}
		}
		const urlMatch = /^https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/.exec(rest);
		if (urlMatch && !isWordCharacter(piece[index - 1])) {
			out.push({ kind: 'Url', from: at(index), to: at(index + urlMatch[0].length), markList: [], target: urlMatch[0] });
			index += urlMatch[0].length;
			continue;
		}
		index++;
	}
}

export interface LineShape {
	/** Heading level, 0 for none (the block's first line only). */
	heading: number;
	/** The marker hidden while the caret is off the line (`## `, `> `), as a range in the line. */
	mark?: [number, number];
	/** A list item's marker (`- `, `1. `, `- [ ] `) on the first line. */
	list?: { marker: string; ordered: boolean; task?: 'Open' | 'Done'; end: number };
	quote: boolean;
}

const headingPattern = /^(#{1,6})(?:[ \t]+|$)/;
const listPattern = /^([-*+]|(\d{1,9})[.)])(?:[ \t]+|$)/;
const taskPattern = /^\[([ xX])\](?:[ \t]+|$)/;
const quotePattern = /^[ \t]*>[ \t]?/;

/** What each line of a Text block is (as renderMarkdown decides by its first line). */
export function lineShapeList(body: string): LineShape[] {
	const lineList = body.split('\n');
	const first = lineList[0] ?? '';
	const heading = headingPattern.exec(first);
	if (heading) return lineList.map((_, index) => (index === 0 ? { heading: heading[1]!.length, mark: [0, heading[0].length], quote: false } : { heading: 0, quote: false }));
	const list = listPattern.exec(first);
	if (list) {
		let end = list[0].length;
		const task = taskPattern.exec(first.slice(end));
		if (task) end += task[0].length;
		const shape: LineShape = { heading: 0, quote: false, list: { marker: list[1]!, ordered: list[2] !== undefined, end, ...(task ? { task: task[1] === ' ' ? ('Open' as const) : ('Done' as const) } : {}) } };
		return lineList.map((_, index) => (index === 0 ? shape : { heading: 0, quote: false }));
	}
	if (quotePattern.test(first)) {
		return lineList.map((line) => {
			const match = quotePattern.exec(line);
			return { heading: 0, quote: true, ...(match ? { mark: [0, match[0].length] as [number, number] } : {}) };
		});
	}
	return lineList.map(() => ({ heading: 0, quote: false }));
}
