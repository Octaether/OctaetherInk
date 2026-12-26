// The same part of a note across the Source and the Edit views. Switching keeps what was at the top of the
// view at the top: in Source the line there, in Edit the block that line is in (and as far into it). The
// Source view's length isn't the page's, so the pixel place would land far off (often at the very bottom).

import type { BlockNode, FormatOption } from '@octaether/core-format';
import { serializeNode } from '@octaether/core-format';

/** Where in the Source view: a line (0-based) and how far through it, 0 to 1. */
export interface SourceLine {
	line: number;
	part: number;
}

/** The first line of each of the note's blocks in its text (blocks are found in order; a block not found takes the line after the one before). */
export function startLineList(text: string, itemList: readonly BlockNode[], option: FormatOption): number[] {
	const lineList = text.split('\n');
	const startList: number[] = [];
	let at = 0;
	for (const node of itemList) {
		const first = serializeNode(node, option).find((line) => line.trim() !== '');
		let found = -1;
		if (first !== undefined) for (let index = at; index < lineList.length; index++) if (lineList[index] === first) {
			found = index;
			break;
		}
		const start = found >= 0 ? found : at;
		startList.push(start);
		at = start + 1;
	}
	return startList;
}

/** The block a line of the Source view is in (by index among the note's blocks), and how far into it, 0 to 1. */
export function blockOfLine(startList: readonly number[], lineCount: number, line: number): { index: number; part: number } | undefined {
	if (startList.length === 0) return undefined;
	let index = 0;
	while (index + 1 < startList.length && startList[index + 1]! <= line) index++;
	const start = startList[index]!;
	const end = startList[index + 1] ?? lineCount;
	return { index, part: end > start ? Math.min(1, Math.max(0, (line - start) / (end - start))) : 0 };
}

/** The line of the Source view for a block (by index) and how far into it, 0 to 1. */
export function lineOfBlock(startList: readonly number[], lineCount: number, index: number, part: number): number {
	const start = startList[index] ?? 0;
	const end = startList[index + 1] ?? lineCount;
	return start + Math.floor(Math.max(0, end - start) * Math.min(1, Math.max(0, part)));
}
