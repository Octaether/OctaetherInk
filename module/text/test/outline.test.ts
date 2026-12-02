import { describe, expect, it } from 'vitest';
import { inlineSpanList, lineShapeList } from '../src/outline';

/** Each piece as `Kind text` with its marks' text, for reading. */
function read(text: string, offset = 0): string[] {
	return inlineSpanList(text, offset).map((span) => `${span.kind} ${text.slice(span.from - offset, span.to - offset)}${span.markList.length ? ` [${span.markList.map(([from, to]) => text.slice(from - offset, to - offset)).join(' ')}]` : ''}`);
}

describe('inline pieces for the live editor', () => {
	it('finds emphasis, code, links, and their marks, nested ones after their parent', () => {
		expect(read('a **bold _both_** and `code` here')).toEqual(['Strong **bold _both_** [** **]', 'Emphasis _both_ [_ _]', 'Code `code` [` `]']);
		expect(read('[a **link**](https://x.org) ~~gone~~ ==lit==')).toEqual(['Link [a **link**](https://x.org) [[ ](https://x.org)]', 'Strong **link** [** **]', 'Strike ~~gone~~ [~~ ~~]', 'Highlight ==lit== [== ==]']);
	});

	it('reads as the page does: no emphasis inside words with _, an escaped mark is text', () => {
		expect(read('snake_case_name')).toEqual([]);
		expect(read('\\*not\\*')).toEqual(['Escape \\* [\\]', 'Escape \\* [\\]']);
		expect(read('a * b * c')).toEqual([]);
	});

	it('inline blocks are whole pieces; {Text …} is styled words; pictures and note links', () => {
		expect(read('Area {Math: x^{2}} end')).toEqual(['Item {Math: x^{2}}']);
		expect(read('Area $x^{2}$ end, $5 and $10')).toEqual(['Item $x^{2}$']);
		expect(inlineSpanList('$x$')[0]!.type).toBe('Math');
		expect(inlineSpanList('{Math: x}')[0]!.type).toBe('Math');
		expect(read('{Text {Color: Red}: hot}')).toEqual(['Styled {Text {Color: Red}: hot} [{Text {Color: Red}:  }]']);
		expect(read('[warm]{Color: Red}')).toEqual(['Styled [warm]{Color: Red} [[ ]{Color: Red}]']);
		expect(read('see [[Note|the note]] and ![[photo.png]]')).toEqual(['NoteLink [[Note|the note]] [[[Note| ]]]', 'Picture ![[photo.png]]']);
		expect(read('#tag and https://example.org.')).toEqual(['Tag #tag', 'Url https://example.org']);
	});

	it('ranges count from the offset given', () => {
		expect(inlineSpanList('**b**', 10)[0]).toMatchObject({ from: 10, to: 15, markList: [[10, 12], [13, 15]] });
	});
});

describe('line shapes', () => {
	it('a heading, a list item, a to-do, a quote, a paragraph', () => {
		expect(lineShapeList('## Title')).toEqual([{ heading: 2, mark: [0, 3], quote: false }]);
		expect(lineShapeList('- item\nmore')[0]!.list).toEqual({ marker: '-', ordered: false, end: 2 });
		expect(lineShapeList('3. third')[0]!.list).toMatchObject({ marker: '3.', ordered: true });
		expect(lineShapeList('- [x] done')[0]!.list).toEqual({ marker: '-', ordered: false, end: 6, task: 'Done' });
		expect(lineShapeList('> said\n> more').map((shape) => shape.mark)).toEqual([[0, 2], [0, 2]]);
		expect(lineShapeList('plain\ntext')).toEqual([{ heading: 0, quote: false }, { heading: 0, quote: false }]);
	});
});
