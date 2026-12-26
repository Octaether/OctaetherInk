import { describe, expect, it } from 'vitest';
import { mergeText } from '../src/merge';

const base = ['# Lab', '', 'First paragraph.', '', 'Table:', '\tA, B', '\t1, 2', '', 'Last paragraph.', ''].join('\n');

describe('mergeText', () => {
	it('takes one side when the other did not change', () => {
		expect(mergeText(base, base, 'x')).toEqual({ text: 'x', conflict: false });
		expect(mergeText(base, 'y', base)).toEqual({ text: 'y', conflict: false });
		expect(mergeText(base, 'z', 'z')).toEqual({ text: 'z', conflict: false });
	});

	it('puts changes on different lines together', () => {
		const yours = base.replace('First paragraph.', 'First paragraph, typed here.');
		const theirs = base.replace('Last paragraph.', 'Last paragraph, from Claude Code.').replace('\t1, 2', '\t1, 2\n\t3, 4');
		const result = mergeText(base, yours, theirs);
		expect(result.conflict).toBe(false);
		expect(result.text).toBe(base.replace('First paragraph.', 'First paragraph, typed here.').replace('Last paragraph.', 'Last paragraph, from Claude Code.').replace('\t1, 2', '\t1, 2\n\t3, 4'));
	});

	it('changes on neighbouring lines both go in', () => {
		const yours = base.replace('\tA, B', '\tA, B, C');
		const theirs = base.replace('\t1, 2', '\t1, 2, 3');
		const result = mergeText(base, yours, theirs);
		expect(result).toEqual({ text: base.replace('\tA, B', '\tA, B, C').replace('\t1, 2', '\t1, 2, 3'), conflict: false });
	});

	it('lines added at the start and the end of the note', () => {
		const yours = `Top line\n${base}`;
		const theirs = `${base}Bottom line\n`;
		expect(mergeText(base, yours, theirs)).toEqual({ text: `Top line\n${base}Bottom line\n`, conflict: false });
	});

	it('the same change on both sides is no conflict', () => {
		const both = base.replace('First paragraph.', 'Same.');
		const yours = both.replace('Last paragraph.', 'Mine at the end.');
		expect(mergeText(base, yours, both)).toEqual({ text: yours, conflict: false });
	});

	it('the same line changed two ways keeps yours there and theirs elsewhere', () => {
		const yours = base.replace('First paragraph.', 'Mine.');
		const theirs = base.replace('First paragraph.', 'Theirs.').replace('Last paragraph.', 'Their last.');
		const result = mergeText(base, yours, theirs);
		expect(result.conflict).toBe(true);
		expect(result.text).toBe(base.replace('First paragraph.', 'Mine.').replace('Last paragraph.', 'Their last.'));
	});

	it('a block removed by them while you wrote elsewhere', () => {
		const yours = base.replace('# Lab', '# Lab notes');
		const theirs = base.replace('Table:\n\tA, B\n\t1, 2\n\n', '');
		expect(mergeText(base, yours, theirs)).toEqual({ text: theirs.replace('# Lab', '# Lab notes'), conflict: false });
	});

	it('a long note with small changes far apart', () => {
		const lineList = Array.from({ length: 4000 }, (_, index) => `Line ${index}`);
		const longBase = lineList.join('\n');
		const yours = longBase.replace('Line 10\n', 'Line ten\n');
		const theirs = longBase.replace('Line 3990\n', 'Line 3990\nNew line\n');
		expect(mergeText(longBase, yours, theirs)).toEqual({ text: longBase.replace('Line 10\n', 'Line ten\n').replace('Line 3990\n', 'Line 3990\nNew line\n'), conflict: false });
	});
});
