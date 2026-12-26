// The Source view's lines and the note's blocks, for keeping the same part at the top when the view changes.
import { NoteModel } from '@octaether/core-model';
import { describe, expect, it } from 'vitest';
import { blockOfLine, lineOfBlock, startLineList } from '../src/source-place';

describe('source place', () => {
	const text = 'First paragraph.\n\nTable:\n\t| a | b |\n\t| 1 | 2 |\n\n\nLast paragraph,\nits second line.\n';
	const model = NoteModel.fromText(text);
	const startList = startLineList(model.serialize(), model.document.itemList, {});
	const lineCount = model.serialize().split('\n').length;

	it('finds the first line of each block', () => {
		expect(startList).toEqual([0, 2, 7]);
	});

	it('goes from a line to its block and how far into it, and back', () => {
		expect(blockOfLine(startList, lineCount, 0)).toEqual({ index: 0, part: 0 });
		expect(blockOfLine(startList, lineCount, 3)).toEqual({ index: 1, part: 0.2 });
		expect(blockOfLine(startList, lineCount, 8)!.index).toBe(2);
		expect(lineOfBlock(startList, lineCount, 1, 0)).toBe(2);
		expect(lineOfBlock(startList, lineCount, 1, 0.2)).toBe(3);
	});
});
