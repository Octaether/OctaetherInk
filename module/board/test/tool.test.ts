// @vitest-environment happy-dom
import type { BlockNode } from '@octaether/core-format';
import { NoteModel } from '@octaether/core-model';
import { describe, expect, it } from 'vitest';
import { isBoardNote, isRoll, pageCountOf, settleAt, sheetListOf } from '../src';
import { fitView, zoomAt } from '../src/canvas';
import { attachText, detachText, matrixOf, moveToBoard, placeArrowBlock, placeOnBoard, placeText, removeBlock, setArrowEnd, setOrder, transformBlock, wrapInBoard } from '../src/change';
import { elbowLabelPlace, elbowMarkup, nearestOnElbow, routeElbow, shapeMarkup } from '../src/diagram';
import { arrangePage } from '../src/page-list';
import { setRoll } from '../src/paper';
import { type Drawn, setPageKind } from '../src/relayout';
import { lengthText, sizeValue } from '../src/setup';
import { type Box, edgeToward, placedOutline, radiusOf, shapeKindList, sidePoint } from '../src/shape';

const option = { option: { isKnownType: () => true, contentKind: (type: string) => (['Board', 'Arrow', 'Column', 'Grid', 'Callout'].includes(type) ? ('Item' as const) : ('Raw' as const)) } };
const noteOf = (text: string): NoteModel => NoteModel.fromText(text, option.option);
const bodyOf = (note: NoteModel): string => note.serialize().replace(/^---\n(?:[\s\S]*?\n)?---\n+/, '').trimEnd();
const canvas = '---\nLayout: Board {Paper: Infinite}\n---\n\n';

describe('blocks put on a Board', () => {
	it('puts one block at a point, as wide as its kind starts, several in a box', () => {
		const note = noteOf(canvas);
		placeOnBoard(note, { key: null }, { x: 10, y: 20 }, note.parseFragment('Plot: y = x'));
		placeOnBoard(note, { key: null, page: 2 }, { x: 0, y: 0 }, note.parseFragment('one\n\ntwo'));
		const [plot, box] = note.document.itemList as [BlockNode, BlockNode];
		expect([plot.property.get('X'), plot.property.get('Y'), plot.property.get('Width')]).toEqual([10, 20, 440]);
		expect([box.type, box.property.get('Page'), box.childList.length]).toEqual(['Column', 2, 2]);
		// on a page, never wider than the paper nor off it
		const size = { width: 794, height: 1123 };
		const [key] = placeOnBoard(note, { key: null, page: 1, size }, { x: 700, y: 40 }, note.parseFragment('Calendar:'));
		const calendar = note.get(key!)!.property;
		expect([calendar.get('Width'), calendar.get('X')]).toEqual([640, 130]);
	});

	it('makes a text and what is typed in it one step, and an unused one none', () => {
		const note = noteOf(canvas);
		const key = placeText(note, { key: null }, { x: 10, y: 10 });
		note.setBody(key, 'typed', { coalesceKey: `Type:${key}` });
		note.undo();
		expect(note.document.itemList).toHaveLength(0);
		expect(note.canUndo()).toBe(false);
		placeOnBoard(note, { key: null }, { x: 0, y: 0 }, note.parseFragment('here'));
		note.discard(placeText(note, { key: null }, { x: 50, y: 10 }));
		expect(note.document.itemList).toHaveLength(1);
		note.undo();
		expect(note.document.itemList).toHaveLength(0);
	});

	it('spreads a Board’s blocks, gives taken IDs new ones, and its arrows follow', () => {
		const note = noteOf(`${canvas}Shape ^a {X: 0, Y: 0}: here`);
		const keyList = placeOnBoard(note, { key: null }, { x: 100, y: 50 }, note.parseFragment('Board:\n\tShape ^a {X: 10, Y: 10}: one\n\tShape ^b {X: 10, Y: 90}: two\n\tArrow {From: ^a, To: ^b}:'));
		expect(keyList).toHaveLength(3);
		const [one, two, arrow] = keyList.map((key) => note.get(key)!) as [BlockNode, BlockNode, BlockNode];
		expect([one.property.get('X'), one.property.get('Y'), two.property.get('Y')]).toEqual([100, 50, 130]);
		expect(one.id).not.toBe('a');
		expect(arrow.property.get('From')).toBe(`^${one.id}`);
		expect(arrow.property.get('To')).toBe('^b');
	});

	it('joins blocks by an arrow, giving them IDs in the same step, and takes the arrow with a block', () => {
		const note = noteOf(`${canvas}Shape {X: 0, Y: 0}: one\n\nShape {X: 0, Y: 90}: two`);
		const before = note.serialize();
		const [one, two] = note.document.itemList.map((node) => node.key) as [string, string];
		const key = placeArrowBlock(note, { key: null }, { key: one, side: 'south', point: { x: 0, y: 0 } }, { key: two, point: { x: 0, y: 0 } }, { Route: 'Elbow', Kind: undefined });
		const { property } = note.get(key)!;
		expect(property.get('From')).toBe(`^${note.get(one)!.id}.south`);
		expect(property.get('To')).toBe(`^${note.get(two)!.id}`);
		expect([...property.keys()]).toEqual(['From', 'To', 'Route']);
		note.undo();
		expect(note.serialize()).toBe(before);
		note.redo();
		removeBlock(note, [note.document.itemList[0]!.key]);
		expect(note.document.itemList.map((node) => node.type)).toEqual(['Shape']);
	});

	it('moves a block of the note onto a Board, or puts it on one of its own, each undone as one step', () => {
		const text = 'A paragraph\n\nBoard:\n\tText {X: 0, Y: 0}: on it\n\nMath: x^2\n';
		const note = noteOf(text);
		const [, board, math] = note.document.itemList as [BlockNode, BlockNode, BlockNode];
		moveToBoard(note, math.key, { key: board.key }, { x: 40, y: 60 });
		expect(note.parentOf(math.key)?.key).toBe(board.key);
		expect(note.serialize()).toContain('Math {X: 40, Y: 60}: x^2');
		note.undo();
		expect(note.serialize()).toBe(text);
		wrapInBoard(note, note.document.itemList[2]!.key, 300);
		expect(note.serialize()).toContain('Board:\n\tMath {X: 0, Y: 0}: x^2');
		note.undo();
		expect(note.serialize()).toBe(text);
	});

	it('turns and scales around the middle of what is held, a point of an arrow with it', () => {
		const note = noteOf(`${canvas}Shape {X: 0, Y: 0}: one\n\nArrow {From: [0, 0], To: [10, 0]}:`);
		const spot = { key: null, area: document.createElement('div'), zoom: 1, toBoard: (point: { x: number; y: number }) => point, toScreen: (point: { x: number; y: number }) => point };
		const heldList = note.document.itemList.map((node) => ({ key: node.key, rect: new DOMRect(0, 0, 20, 20), spot, at: { x: 0, y: 0 } }));
		transformBlock(note, heldList, matrixOf({ x: 10, y: 10 }, Math.PI / 2, 2, { x: 0, y: 0 }), () => spot);
		const [shape, arrow] = note.document.itemList as [BlockNode, BlockNode];
		expect([shape.property.get('X'), shape.property.get('Rotate'), shape.property.get('Scale')]).toEqual([0, 90, 2]);
		expect(arrow.property.get('From')).toEqual([30, -10]);
		expect(arrow.property.get('To')).toEqual([30, 10]);
		expect(note.canUndo()).toBe(true);
	});

	it('puts text along an arrow and off it, and orders blocks', () => {
		const note = noteOf(`${canvas}Arrow {From: [0, 0], To: [100, 0]}:\n\nwords {X: 10, Y: 40}\n\nmore {X: 0, Y: 80}`);
		const [arrow, words, more] = note.document.itemList.map((node) => node.key) as [string, string, string];
		attachText(note, words, arrow, 'Below', 0.5);
		expect(bodyOf(note)).toContain('\twords {Side: Below}');
		attachText(note, words, arrow, 'Above', 0.2);
		expect(bodyOf(note)).toContain('\twords {Side: Above, At: 0.2}');
		detachText(note, words, { key: null }, { x: 5, y: 6 });
		expect(bodyOf(note)).toContain('\nwords {X: 5, Y: 6}');
		setOrder(note, [more], false);
		expect(note.document.itemList[0]!.key).toBe(more);
		setOrder(note, [more], true);
		expect(note.document.itemList.at(-1)!.key).toBe(more);
	});

	it('turns an arrow written by length and angle into one between points when an end is moved', () => {
		const note = noteOf(`${canvas}Arrow {X: 0, Y: 0, Length: 50}:`);
		const { key } = note.document.itemList[0]!;
		setArrowEnd(note, key, 'To', { point: { x: 80, y: 20 } }, { x: 0, y: 0 });
		expect(bodyOf(note)).toBe('Arrow {From: [0, 0], To: [80, 20]}:');
	});

	it('pulls text to an arrow’s middle from close by, unless it is let go freely', () => {
		expect([settleAt(0.58), settleAt(0.4), settleAt(0.3), settleAt(0.58, true)]).toEqual([0.5, 0.5, 0.3, 0.58]);
	});
});

describe('shapes and arrows in right angles', () => {
	it('draws every kind, and knows where a line leaves it', () => {
		for (const { kind } of shapeKindList) expect(shapeMarkup(kind, 100, 60)).toMatch(/^<(path|rect|ellipse)/);
		const box = { minX: 0, minY: 0, maxX: 100, maxY: 60 };
		expect(edgeToward(box, { x: 200, y: 30 })).toEqual({ x: 100, y: 30 });
		const shape = (look: Record<string, string | number>, degree = 0): Box => ({ ...box, outline: placedOutline(new Map(Object.entries(look)), 100, 60, { x: 50, y: 30 }, 1, degree) });
		expect(edgeToward(shape({ Kind: 'Diamond' }), { x: 150, y: 90 }).x).toBeLessThan(edgeToward(box, { x: 150, y: 90 }).x);
		// the middle of a side is on the shape's own edge, not on the box around it: a leaning side, a triangle's, a turned box's
		expect(sidePoint(shape({ Kind: 'Parallelogram' }), 'east').x).toBeCloseTo(87.5);
		expect(sidePoint(shape({ Kind: 'Triangle' }), 'east')).toEqual({ x: 75, y: 30 });
		expect(sidePoint(shape({}, 90), 'north').y).toBeCloseTo(-20);
		expect(sidePoint(shape({ Kind: 'Ellipse' }), 'north').y).toBeCloseTo(0, 1);
	});

	it('has one box, its corners as round as it says', () => {
		expect([radiusOf(undefined, 100, 60), radiusOf(12, 100, 60), radiusOf('Full', 100, 60), radiusOf(200, 100, 60), radiusOf(0, 100, 60)]).toEqual([0, 12, 30, 30, 0]);
		expect(shapeMarkup('Box', 100, 60, 30)).toContain('rx="29.25"');
		const style = { kind: 'Single', head: 'End', size: 16 } as const;
		const way = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 60 }];
		expect(elbowMarkup(way, style)).toContain('Q');
		expect(elbowMarkup(way, style, 0)).not.toContain('Q');
		expect(elbowMarkup(way, style)).toContain('<polygon');
		expect(elbowMarkup(way, { ...style, tip: 'Open' })).not.toContain('<polygon');
	});

	it('runs straight between facing sides, around its own boxes otherwise, and keeps a side it is given', () => {
		const top = { minX: 0, minY: 0, maxX: 100, maxY: 40 };
		const below = { minX: 0, minY: 120, maxX: 100, maxY: 160 };
		expect(routeElbow({ box: top }, { box: below }, 16)).toEqual([{ x: 50, y: 40 }, { x: 50, y: 120 }]);
		const around = routeElbow({ box: top, side: 'north' }, { box: below }, 16);
		expect(around[0]).toEqual({ x: 50, y: 0 });
		expect(around.length).toBeGreaterThan(3);
		for (let index = 1; index < around.length; index++) expect(around[index]!.x === around[index - 1]!.x || around[index]!.y === around[index - 1]!.y).toBe(true);
	});

	it('puts text beside the middle of the way, clear of it by the text’s own size', () => {
		const way = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
		const near = nearestOnElbow(way, { x: 110, y: 60 }, 16);
		expect(near.at).toBeCloseTo(0.8, 1);
		const place = elbowLabelPlace(way, 'Above', 16, 0.75, 0, { width: 40, height: 20 });
		expect(Math.abs(place.point.x - 100)).toBeCloseTo(0.14 * 16 + 20, 1);
		expect(place.point.y).toBeCloseTo(50, 0);
	});
});

describe('pages and a canvas', () => {
	it('counts pages: asked for, or as many as blocks are on; a one-page file is on each', () => {
		const child = { property: new Map([['Page', 3]]) };
		expect(pageCountOf(new Map([['PageCount', 2]]), [child])).toBe(3);
		expect(sheetListOf(new Map([['PageCount', 2]]), [], [{ width: 10, height: 20 }])).toEqual([{ size: { width: 10, height: 20 }, index: 0 }, { size: { width: 10, height: 20 }, index: 0 }]);
		expect(sheetListOf(new Map([['PageCount', 3]]), [], [{ width: 10, height: 20 }, { width: 10, height: 30 }]).map((sheet) => sheet.index)).toEqual([0, 1, undefined]);
		// a roll: as many as what is on it takes, with some room left
		const roll = new Map<string, import('@octaether/core-format').PropertyValue>([['Roll', true]]);
		expect([100, 1000, 1200].map((bottom) => sheetListOf(roll, [], [], bottom).length)).toEqual([1, 2, 2]);
		expect(isRoll(new Map([...roll, ['Background', 'a.pdf']]))).toBe(false);
	});

	it('joins pages into a roll and cuts it again, each block at its place on the paper', () => {
		const text = '---\nLayout: Board {Paper: Page, PageCount: 2}\n---\n\none {X: 10, Y: 20}\n\ntwo {Page: 2, X: 10, Y: 30}\n';
		const note = noteOf(text);
		setRoll(note, null, true);
		expect(note.noteProperty('Layout')).toBe('Board {Paper: Page, PageCount: 2, Roll: True}');
		expect(bodyOf(note)).toContain('two {Page: 2, X: 10, Y: 30}');
		// further down than its page is long: cut, it is on the page it is on
		note.setProperty(note.document.itemList[0]!.key, 'Y', 1143);
		setRoll(note, null, false);
		expect(bodyOf(note)).toContain('one {X: 10, Y: 20, Page: 2}');
		expect(note.noteProperty('Layout')).toBe('Board {Paper: Page, PageCount: 2}');
	});

	it('fits what is on it, and zooms around the pointer', () => {
		expect(fitView(undefined, 800, 600).zoom).toBe(1);
		const view = fitView({ minX: 0, minY: 0, maxX: 2000, maxY: 100 }, 800, 600);
		expect(view.zoom).toBeCloseTo(0.32);
		const zoomed = zoomAt({ x: 100, y: 100, zoom: 1 }, { x: 300, y: 200 }, 2);
		expect([(300 - zoomed.x) / zoomed.zoom, (200 - zoomed.y) / zoomed.zoom]).toEqual([200, 100]);
	});
});

describe('a note’s page layout changed', () => {
	const drawnOf = (note: NoteModel) => {
		const list = note.document.itemList.map((node) => node.key);
		return (key: string): Drawn | undefined => {
			const index = list.indexOf(key);
			return index < 0 ? undefined : { x: 0, y: index * 50, width: 700, height: 40, heightAt: () => 400 };
		};
	};

	it('puts a document’s blocks where they were on a canvas, a list in one box, a Board’s blocks on it, and back', () => {
		const note = noteOf('# Title\n\n- one\n- two\n\nWords\n');
		setPageKind(note, 'Canvas', drawnOf(note));
		expect(isBoardNote(note)).toBe(true);
		expect(note.noteProperty('Layout')).toBe('Board {Paper: Infinite, Lines: Dotted}');
		expect(note.document.itemList.map((node) => [node.type, node.property.get('Y')])).toEqual([['Text', 0], ['Column', 50], ['Text', 150]]);
		setPageKind(note, 'Flow', drawnOf(note));
		expect(note.noteProperty('Layout')).toBeUndefined();
		expect(bodyOf(note)).toBe('# Title\n\n- one\n- two\n\nWords');
		const held = noteOf('Board:\n\tShape ^a {X: -10, Y: 0}: one\n\tShape ^b {X: 0, Y: 90}: two\n\tArrow {From: ^a, To: ^b}:\n');
		setPageKind(held, 'Canvas', drawnOf(held));
		expect(held.document.itemList.map((node) => node.type)).toEqual(['Shape', 'Shape', 'Arrow']);
		expect(held.document.itemList[0]!.property.get('X')).toBe(0);
		// arrows and shapes can't flow: they go back on a Board together
		setPageKind(held, 'Flow', drawnOf(held));
		expect(held.document.itemList.map((node) => [node.type, node.childList.length])).toEqual([['Board', 3]]);
	});

	it('fills pages one after another, and takes a PDF’s Board as the note’s pages', () => {
		const note = noteOf('one\n\ntwo\n\nthree\n');
		setPageKind(note, 'Page', drawnOf(note));
		expect(note.document.itemList.map((node) => node.property.get('Page') ?? 1)).toEqual([1, 1, 2]);
		note.undo();
		expect(bodyOf(note)).toBe('one\n\ntwo\n\nthree');
		const pdf = noteOf('Board {Paper: Page, Background: Lecture.pdf}:\n\tInk {X: 1, Y: 1}:\n\t\tPen Text 2: 0 0, 1 1\n');
		setPageKind(pdf, 'Page', drawnOf(pdf));
		expect(pdf.noteProperty('Layout')).toBe('Board {Paper: Page, Background: Lecture.pdf}');
		expect(pdf.document.itemList.map((node) => node.type)).toEqual(['Ink']);
		setPageKind(pdf, 'Flow', drawnOf(pdf));
		expect(pdf.document.itemList[0]!.property.get('Background')).toBe('Lecture.pdf');
	});

	it('starts empty pages and a canvas with nothing on them', () => {
		const note = noteOf('');
		setPageKind(note, 'Page', () => undefined);
		expect(note.noteProperty('Layout')).toBe('Board {Paper: Page}');
		expect(note.document.itemList).toHaveLength(0);
		setPageKind(note, 'Flow', () => undefined);
		expect(note.noteProperty('Layout')).toBeUndefined();
		expect(note.document.itemList).toHaveLength(0);
	});
});

describe('a document as a canvas, and back', () => {
	const drawnOf = (list: readonly BlockNode[], height = 24): ((key: string) => Drawn) => {
		const index = new Map(list.map((node, at) => [node.key, at]));
		return (key) => ({ x: 0, y: (index.get(key) ?? 0) * 40, width: 700, height, heightAt: () => height });
	};
	it('puts each section in a column of its own, the introduction with the first', () => {
		const note = noteOf('Intro.\n\n# One\n\nFirst.\n\n# Two\n\nSecond.\n\n# Three\n\nThird.\n');
		setPageKind(note, 'Canvas', drawnOf(note.document.itemList));
		const place = (text: string): [number, number] => {
			const node = note.document.itemList.find((item) => item.body.startsWith(text))!;
			return [Number(node.property.get('X')), Number(node.property.get('Y'))];
		};
		expect(place('Intro')).toEqual([0, 0]);
		expect(place('# One')).toEqual([0, 40]);
		// two to a row: Two beside One, Three under them
		expect(place('# Two')[0]).toBeGreaterThan(700);
		expect(place('# Two')[1]).toBe(0);
		expect(place('# Three')[0]).toBe(0);
		expect(place('# Three')[1]).toBeGreaterThan(100);
	});
	it('reads it back in order: rows, then the columns of a row, each top to bottom', async () => {
		const { readingOrder } = await import('../src/relayout');
		const item = (n: string, x: number, y: number, height = 24): { n: string; x: number; y: number; width: number; height: number } => ({ n, x, y, width: 700, height });
		const list = [item('a', 0, 0), item('c', 800, 0, 50), item('b', 0, 47), item('d', 800, 60), item('e', 0, 300)];
		expect(readingOrder(list).map((each) => each.n).join('')).toBe('abcde');
	});
	it('keeps ink on the block under it when the page is a document again', () => {
		const note = noteOf(`${canvas}Text {X: 0, Y: 0, Width: 300}: Words\n\nInk {X: 20, Y: 18}:\n\tPen Red 2: 0 0, 30 0\n`);
		setPageKind(note, 'Flow', (key) => ({ x: 0, y: 0, width: 300, height: note.get(key)?.type === 'Ink' ? 4 : 24, heightAt: () => 24 }));
		expect(bodyOf(note)).toMatch(/^Text \^(\w{4}): Words\n\nInk \{X: 20, Y: 18, On: \^\1\}:/);
	});
});

describe('cards on a wall', () => {
	it('go where they are let go, a lane given only where the order alone would not put them', async () => {
		const { placeCard } = await import('../src/change');
		const note = noteOf('Board {Arrange: Masonry}:\n\tText: A\n\tText: B\n\tText: C\n');
		const [a, b, c] = note.document.itemList[0]!.childList.map((node) => node.key);
		// C to the top of the second column, over B
		placeCard(note, note.document.itemList[0]!.key, c!, [[a!], [c!, b!]], () => 40, 12);
		expect(bodyOf(note)).toBe('Board {Arrange: Masonry}:\n\tText: A\n\tText: C\n\tText {Lane: 2}: B');
	});
});

describe('pages', () => {
	it('turns a page sideways, and a page added after it too', async () => {
		const { addPage, sidewaysOf } = await import('../src/paper');
		const property = new Map<string, import('@octaether/core-format').PropertyValue>([['Paper', 'Page'], ['PageCount', 2], ['Sideways', [2]]]);
		const list = sheetListOf(property, []);
		expect(list.map((sheet) => sheet.size.width > sheet.size.height)).toEqual([false, true]);
		expect(addPage(property, 2)).toEqual({ PageCount: 3, Sideways: [2, 3] });
		expect([...sidewaysOf(new Map([['Sideways', 1]]))]).toEqual([1]);
	});
});

describe('the order of pages', () => {
	const page = (more = ''): string => `---\nLayout: Board {Paper: Page, PageCount: 3${more}}\n---\n\nShape ^a {X: 0, Y: 0}: one\n\nShape ^b {Page: 2, X: 0, Y: 0}: two\n\nShape ^c {Page: 2, X: 0, Y: 90}: more\n\nArrow {Page: 2, From: ^b, To: ^c}:`;
	const placed = (note: NoteModel): [string, number][] => note.document.itemList.map((node) => [node.type === 'Arrow' ? String(node.property.get('From')) : node.body, Number(node.property.get('Page') ?? 1)]);

	it('moves a page with everything on it, in one step', () => {
		const note = noteOf(page(', Sideways: 2'));
		const before = placed(note);
		arrangePage(note, null, [2, 1, 3]);
		expect(placed(note)).toEqual([['one', 2], ['two', 1], ['more', 1], ['^b', 1]]);
		expect(note.noteProperty('Layout')).toBe('Board {Paper: Page, PageCount: 3, Sideways: [1]}');
		note.undo();
		expect(placed(note)).toEqual(before);
		expect(note.canUndo()).toBe(false);
	});

	it('copies a page (names of its own, its arrow follows), and deletes one with what is on it', () => {
		const note = noteOf(page());
		arrangePage(note, null, [1, 2, 2, 3]);
		const copy = note.document.itemList.filter((node) => node.property.get('Page') === 3);
		expect(copy.map((node) => node.type)).toEqual(['Shape', 'Shape', 'Arrow']);
		expect(copy[0]!.id).not.toBe('b');
		expect(copy[2]!.property.get('From')).toBe(`^${copy[0]!.id}`);
		arrangePage(note, null, [1, 3, 4]);
		expect(placed(note).map((item) => item[1])).toEqual([1, 2, 2, 2]);
		expect(String(note.noteProperty('Layout'))).toContain('PageCount: 3');
	});

	it('names a usual size, and reads lengths as they are said', () => {
		expect(sizeValue({ width: 794, height: 1123 })).toBeUndefined();
		expect(sizeValue({ width: 816, height: 1056 })).toBe('Letter');
		expect(sizeValue({ width: 500, height: 700 })).toEqual([500, 700]);
		expect([lengthText(794, 'mm'), lengthText(1123, 'mm'), lengthText(816, 'in'), lengthText(1280, 'px')]).toEqual(['210', '297', '8.5', '1280']);
	});
});
