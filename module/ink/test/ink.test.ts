// @vitest-environment happy-dom
import { NoteModel } from '@octaether/core-model';
import { describe, expect, it } from 'vitest';
import { eraseCircle, lassoHolds, moveStrokeLine, parseStroke, readInk, restyleStrokeLine, simplify, strokeBox, strokeListOf, touchStroke, writeNumber, writeStroke } from '../src';
import { bendList, centerPath, outlinePath } from '../src/draw';
import { inkRenderer } from '../src/view';
import { mapOffset } from '@octaether/module-board/bound';
import { matrixOf } from '@octaether/module-board/tool';
import { deleteStroke, eraseAt, recolorStroke, sourceOfStroke, transformStroke, writeBound, writeOnBoard, type InkFrame } from '../src/surface';

describe('the stroke format', () => {
	it('reads a stroke: tool, color, width, then a start and steps', () => {
		const stroke = parseStroke('Pen Text 2: 120 40, 3 1, 4 2, 5 0')!;
		expect(stroke.tool).toBe('Pen');
		expect(stroke.color).toBe('Text');
		expect(stroke.width).toBe(2);
		expect(stroke.pointList.map((point) => [point.x, point.y])).toEqual([
			[120, 40],
			[123, 41],
			[127, 43],
			[132, 43],
		]);
	});

	it('reads pressure, tilt, and extras in braces', () => {
		const stroke = parseStroke('Pencil #555 1.5 {Dash: Dashed, Head: End}: 60 20 .4 35, 1 1 .6 30')!;
		expect(stroke.extra.get('Dash')).toBe('Dashed');
		expect(stroke.extra.get('Head')).toBe('End');
		expect(stroke.pointList[0]).toEqual({ x: 60, y: 20, pressure: 0.4, tilt: 35 });
		expect(stroke.pointList[1]).toEqual({ x: 61, y: 21, pressure: 0.6, tilt: 30 });
	});

	it('leaves lines that do not read', () => {
		expect(parseStroke('Brush Text 2: 1 2')).toBeUndefined();
		expect(parseStroke('Pen Text 2: 1')).toBeUndefined();
		expect(parseStroke('Pen Text 0: 1 2')).toBeUndefined();
		expect(parseStroke('Pen Text 2 {Dash: : 1 2')).toBeUndefined();
		expect(strokeListOf('Pen Text 2: 1 2\nhello\nPen Red 1: 3 4').map((item) => item.line)).toEqual([0, 2]);
	});

	it('writes what it reads, byte for byte, and steps that never drift', () => {
		for (const line of ['Pen Text 2: 120 40, 3 1, 4 2, 5 0', 'Pencil #555 1.5 {Dash: Dashed}: 60 20 .4 35, 1 1 .6 30', 'Highlighter Yellow 14: 80 96, 40 0, 38 1', 'Pen Red 2: -3.5 4.2, .1 -.3']) {
			expect(writeStroke(parseStroke(line)!)).toBe(line);
		}
		const stroke = parseStroke('Pen Text 2: 0 0')!;
		stroke.pointList = Array.from({ length: 30 }, (_, index) => ({ x: index * 1.04, y: index * 0.33 }));
		const back = parseStroke(writeStroke(stroke))!;
		expect(back.pointList.at(-1)!.x).toBeCloseTo(30.2, 5);
		expect(back.pointList.at(-1)!.y).toBeCloseTo(9.6, 5);
	});

	it('writes numbers short', () => {
		expect(writeNumber(0.6, 2)).toBe('.6');
		expect(writeNumber(-0.04)).toBe('0');
		expect(writeNumber(-0.25, 2)).toBe('-.25');
		expect(writeNumber(12)).toBe('12');
	});

	it('moves a stroke by changing only its first point', () => {
		expect(moveStrokeLine('Pen Text 2: 120 40, 3 1, 4 2', 10, -5)).toBe('Pen Text 2: 130 35, 3 1, 4 2');
		expect(moveStrokeLine('Pencil Text 1 {Dash: Dotted}: 1 2 .5 30, 1 1', 1, 1)).toBe('Pencil Text 1 {Dash: Dotted}: 2 3 .5 30, 1 1');
	});

	it('recolors and rewidths a stroke, keeping the rest', () => {
		expect(restyleStrokeLine('Pen Text 2: 1 2, 3 4', { color: 'Red' })).toBe('Pen Red 2: 1 2, 3 4');
		expect(restyleStrokeLine('Pen Text 2 {Dash: Dashed}: 1 2', { width: 3.5 })).toBe('Pen Text 3.5 {Dash: Dashed}: 1 2');
	});
});

describe('stroke geometry', () => {
	const line = parseStroke('Pen Text 2: 0 0, 100 0')!;

	it('knows its box, its width counted', () => {
		expect(strokeBox(line)).toEqual({ minX: -1, minY: -1, maxX: 101, maxY: 1 });
	});

	it('is touched by a circle that reaches it', () => {
		expect(touchStroke(line, 50, 3, 2.5)).toBe(true);
		expect(touchStroke(line, 50, 5, 2.5)).toBe(false);
		expect(touchStroke(line, 103, 0, 2.5)).toBe(true);
	});

	it('is cut in two by the partial eraser, with new ends at the cut', () => {
		const pieceList = eraseCircle(line.pointList, 50, 0, 10)!;
		expect(pieceList).toHaveLength(2);
		expect(pieceList[0]!.at(-1)!.x).toBeCloseTo(40, 5);
		expect(pieceList[1]![0]!.x).toBeCloseTo(60, 5);
		expect(eraseCircle(line.pointList, 50, 30, 10)).toBeUndefined();
		expect(eraseCircle(line.pointList, 50, 0, 80)).toEqual([]);
	});

	it('cuts off an end, keeping pressure between points', () => {
		const pressed = parseStroke('Pen Text 2: 0 0 0, 100 0 1')!;
		const pieceList = eraseCircle(pressed.pointList, 100, 0, 20)!;
		expect(pieceList).toHaveLength(1);
		expect(pieceList[0]!.at(-1)!.x).toBeCloseTo(80, 5);
		expect(pieceList[0]!.at(-1)!.pressure).toBeCloseTo(0.8, 5);
	});

	it('drops points the eye cannot see', () => {
		const pointList = Array.from({ length: 50 }, (_, index) => ({ x: index, y: index % 2 === 0 ? 0 : 0.05 }));
		expect(simplify(pointList, 0.3)).toHaveLength(2);
		const corner = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
		expect(simplify(corner, 0.3)).toHaveLength(3);
	});

	it('is held by a lasso around most of it', () => {
		const square = [{ x: -5, y: -5 }, { x: 60, y: -5 }, { x: 60, y: 5 }, { x: -5, y: 5 }];
		expect(lassoHolds(line, square)).toBe(false);
		const short = parseStroke('Pen Text 2: 0 0, 10 0, 10 0, 10 0')!;
		expect(lassoHolds(short, square)).toBe(true);
	});

	it('draws a line without pressure, an outline with it, highlighters under the rest', () => {
		expect(centerPath(line)).toBe('M0 0L100 0');
		expect(outlinePath(parseStroke('Pen Text 2: 0 0 .2, 10 0 .8, 10 0 .5')!)).toMatch(/^M.*A.*Z$/);
	});

	it('keeps a corner a corner, and a gentle bend a curve', () => {
		// a V of two long lines, as simplified: the pen's tip is cut by half a px, not by a quarter of each line
		const [corner] = bendList([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }]);
		expect(Math.hypot(corner!.start.x - 100, corner!.start.y - 100)).toBeLessThan(1.1);
		const [bend] = bendList([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0.4 }]);
		expect(bend!.start.x).toBeCloseTo(5);
	});

	it('reads again only the lines that changed', () => {
		const owner = {};
		const before = readInk(owner, 'Pen Text 2: 0 0, 9 9\nPen Red 2: 50 50, 1 1');
		const after = readInk(owner, 'Pen Text 2: 0 0, 9 9\nPen Blue 2: 20 20, 1 1\nPen Red 2: 50 50, 1 1');
		expect(after.strokeList[0]).toBe(before.strokeList[0]);
		expect(after.strokeList[2]).toBe(before.strokeList[1]);
		expect(after.strokeList[1]!.color).toBe('Blue');
		expect(after.box).toEqual({ minX: -1, minY: -1, maxX: 52, maxY: 52 });
		expect(readInk(owner, 'Pen Text 2: 0 0, 9 9').strokeList).toHaveLength(1);
	});

	it('draws line by line: a stroke added, taken out, or recolored leaves the others’ drawings as they are', () => {
		const note = noteOf('Ink:\n\tPen Text 2: 0 0, 9 9\n\tHighlighter Yellow 12: 0 0, 10 0\n');
		const node = note.document.itemList[0]!;
		const frame = document.createElement('div');
		const context = { note, readOnly: () => false, resolveColor: (name: string) => name } as never;
		const block = () => ({ key: node.key, type: 'Ink', property: node.property, body: node.body, node }) as never;
		const handle = inkRenderer.mount(frame, block(), context)!;
		const lineOf = (line: number) => frame.querySelector(`[data-oi-line="${line}"]`);
		expect(lineOf(1)!.parentElement!.classList.contains('oi-ink-under')).toBe(true);
		const first = lineOf(0);
		note.setBody(node.key, `${node.body}\nPencil Red 2: 30 30, 5 5`);
		handle.update!(block(), context);
		expect(lineOf(0)).toBe(first);
		// a pencil has its grain, in its own color
		expect(lineOf(2)!.innerHTML).toMatch(/stroke="url\(#oi-grain-\d+\)"/);
		expect(frame.querySelector('svg')!.getAttribute('width')).toBe('36');
		note.setBody(node.key, node.body.split('\n').slice(1).join('\n'));
		handle.update!(block(), context);
		expect(frame.querySelectorAll('[data-oi-line]')).toHaveLength(2);
		expect(lineOf(1)!.classList.contains('oi-ink-pencil')).toBe(true);
	});
});

// as the app reads notes: Ink's strokes always on their own lines, Boards holding blocks
const option = { inlineBody: (type: string) => type !== 'Ink', contentKind: (type: string) => (type === 'Board' ? ('Item' as const) : ('Raw' as const)) };
const noteOf = (text: string): NoteModel => NoteModel.fromText(text, option);

describe('the pen writing in a note', () => {
	const stroke = (text: string) => parseStroke(text)!;

	it('starts an Ink block at a stroke’s top left on a Board', () => {
		const note = noteOf('Board:\n\tText {X: 0, Y: 0}: hello\n');
		const board = note.document.itemList[0]!;
		writeOnBoard(note, board, stroke('Pen Text 2: 50 60, 10 0'));
		expect(note.serialize()).toContain('\tInk {X: 49, Y: 59}:\n\t\tPen Text 2: 1 1, 10 0');
		expect(note.canUndo()).toBe(true);
	});

	it('adds a stroke near an Ink block to it, moving the block when the stroke goes past its top left', () => {
		const note = noteOf('Board:\n\tInk {X: 100, Y: 100}:\n\t\tPen Text 2: 1 1, 10 0\n');
		const board = note.document.itemList[0]!;
		writeOnBoard(note, board, stroke('Pen Text 2: 95 90, 10 0'));
		const ink = note.document.itemList[0]!.childList[0]!;
		expect(ink.property.get('X')).toBe(94);
		expect(ink.property.get('Y')).toBe(89);
		expect(ink.body).toBe('Pen Text 2: 7 12, 10 0\nPen Text 2: 1 1, 10 0');
		note.undo();
		expect(note.serialize()).toContain('Ink {X: 100, Y: 100}:\n\t\tPen Text 2: 1 1, 10 0');
	});

	it('starts another block beside one that is full, so a page of handwriting stays quick', () => {
		const line = 'Pen Text 2: 1 1, 10 0';
		const note = noteOf(`Board:\n\tInk {X: 0, Y: 0}:\n${`\t\t${line}\n`.repeat(2000)}`);
		writeOnBoard(note, note.document.itemList[0]!, stroke('Pen Text 2: 5 5, 10 0'));
		expect(note.document.itemList[0]!.childList.map((node) => node.body.split('\n').length)).toEqual([2000, 1]);
	});

	it('grows a writing area when a stroke comes near its bottom', () => {
		const note = noteOf('Board {Paper: Roll, Height: 240}:\n');
		const board = note.document.itemList[0]!;
		writeOnBoard(note, board, stroke('Pen Text 2: 10 220, 10 0'));
		expect(note.document.itemList[0]!.property.get('Height')).toBe(360);
	});

	const frameOf = (key: string): InkFrame => ({ key, element: document.createElement('div'), factor: 1, origin: { x: 0, y: 0 }, toLocal: (point) => point, toScreen: (point) => point });

	it('erases whole strokes, or the parts it passes over, and an Ink block left empty', () => {
		const note = noteOf('Ink:\n\tPen Text 2: 0 0, 100 0\n\tPen Red 2: 0 50, 100 0\n');
		const key = note.document.itemList[0]!.key;
		eraseAt(note, [frameOf(key)], { x: 50, y: 0 }, 4, { mode: 'Partial', highlighterOnly: false, coalesceKey: 'a' });
		expect(note.get(key)!.body.split('\n')).toHaveLength(3);
		eraseAt(note, [frameOf(key)], { x: 50, y: 50 }, 4, { mode: 'Stroke', highlighterOnly: false, coalesceKey: 'b' });
		expect(note.get(key)!.body).not.toContain('Red');
		eraseAt(note, [frameOf(key)], { x: 0, y: 0 }, 400, { mode: 'Stroke', highlighterOnly: false, coalesceKey: 'c' });
		expect(note.get(key)).toBeUndefined();
	});

	it('erases only highlighter when asked', () => {
		const note = noteOf('Ink:\n\tPen Text 2: 0 0, 100 0\n\tHighlighter Yellow 12: 0 0, 100 0\n');
		const key = note.document.itemList[0]!.key;
		eraseAt(note, [frameOf(key)], { x: 50, y: 0 }, 4, { mode: 'Stroke', highlighterOnly: true, coalesceKey: 'a' });
		expect(note.get(key)!.body).toBe('Pen Text 2: 0 0, 100 0');
	});

	it('moves, turns, recolors, copies, and deletes picked strokes, each as one step', () => {
		const note = noteOf('Board:\n\tInk {X: 10, Y: 10}:\n\t\tPen Text 2: 5 5, 10 0\n\t\tPen Text 2: 5 20, 10 0\n');
		const inkKey = note.document.itemList[0]!.childList[0]!.key;
		const picked = new Map([[inkKey, new Set([0])]]);
		const frameMap = new Map([[inkKey, frameOf(inkKey)]]);
		transformStroke(note, picked, matrixOf({ x: 0, y: 0 }, 0, 1, { x: 7, y: 3 }), frameMap);
		expect(note.get(inkKey)!.body).toBe('Pen Text 2: 12 8, 10 0\nPen Text 2: 5 20, 10 0');
		expect(sourceOfStroke(note, picked)).toEqual(['Ink {X: 21, Y: 17}:\n\tPen Text 2: 1 1, 10 0']);
		transformStroke(note, picked, matrixOf({ x: 110, y: 105 }, Math.PI / 2, 2, { x: 0, y: 0 }), frameMap);
		expect(note.get(inkKey)!.body.split('\n')[0]).toMatch(/^Pen Text 4: /);
		recolorStroke(note, picked, 'Red');
		expect(note.get(inkKey)!.body.split('\n')[0]).toMatch(/^Pen Red 4: /);
		deleteStroke(note, picked);
		// the other stroke stays (moved with its block when the turned one went past the block's top left)
		expect(note.get(inkKey)!.body).toMatch(/^Pen Text 2: [-\d.]+ [-\d.]+, 10 0$/);
	});
});

describe('ink bound to a block', () => {
	it('keeps a place in a text as the text changes before it, after it, or around it', () => {
		expect(mapOffset('the cat sat', 'the black cat sat', 4)).toBe(10);
		expect(mapOffset('the cat sat', 'the cat sat down', 4)).toBe(4);
		expect(mapOffset('the cat sat', 'the dog sat', 5)).toBe(4);
		expect(mapOffset('abc', 'abc', 2)).toBe(2);
	});

	it('gives the block an ID in the same step and writes the ink right under that block, from the character under it', () => {
		const note = noteOf('First\n\nSome words here\n\nMore text\n');
		const key = note.document.itemList[1]!.key;
		const stroke = parseStroke('Pen Red 2: 110 50, 40 0')!;
		writeBound(note, { key, kind: 'Text', at: 5, anchor: { x: 100, y: 40 } }, stroke, () => false);
		const text = note.serialize();
		const id = /\^([a-z0-9]+)/.exec(text)![1];
		expect(text.startsWith(`First\n\nSome words here ^${id}\n`)).toBe(true);
		const ink = `Ink {On: ^${id}, At: 5, X: 9, Y: 9}:\n\tPen Red 2: 1 1, 40 0\n`;
		expect(text).toBe(`First\n\nSome words here ^${id}\n\n${ink}\nMore text\n`);
		// its block moved: it goes along
		note.move(key, null, note.document.itemList[2]!.key);
		expect(note.serialize()).toBe(`First\n\nMore text\n\nSome words here ^${id}\n\n${ink}`);
		note.undo();
		// a second stroke near it joins it
		writeBound(note, { key, kind: 'Text', at: 5, anchor: { x: 100, y: 40 } }, parseStroke('Pen Red 2: 115 60, 10 0')!, () => true);
		expect(note.document.itemList.filter((node) => node.type === 'Ink')).toHaveLength(1);
		note.undo();
		note.undo();
		expect(note.serialize()).toBe('First\n\nSome words here\n\nMore text\n');
	});

	it('scales with a drawn block: written at its width then', () => {
		const note = noteOf('Image: a.png\n');
		const key = note.document.itemList[0]!.key;
		writeBound(note, { key, kind: 'Drawn', anchor: { x: 0, y: 0 }, width: 640 }, parseStroke('Pen Text 2: 10 10, 5 5')!, () => false);
		expect(note.serialize()).toContain('Width: 640, X: 9, Y: 9}:');
		// half as wide now: a stroke written there is twice as big in the block's units
		writeBound(note, { key, kind: 'Drawn', anchor: { x: 0, y: 0 }, width: 320 }, parseStroke('Pen Text 2: 20 20, 5 5')!, () => true);
		const ink = note.document.itemList.find((node) => node.type === 'Ink')!;
		expect(ink.body.split('\n')[1]).toBe('Pen Text 4: 31 31, 10 10');
	});
});

describe('ink on a word, as the text is split and joined', () => {
	it('goes with its word into the next paragraph, in the same step', async () => {
		const { watchBound } = await import('@octaether/module-board/bound');
		const { splitText } = await import('@octaether/core-edit');
		const { NoteModel } = await import('@octaether/core-model');
		const note = NoteModel.fromText('One two three four. ^a1b2\n\nInk {On: ^a1b2, At: 8, X: 0, Y: 18}:\n\tPen Red 2: 0 0, 30 0\n');
		const stop = watchBound(note, () => undefined);
		const key = note.document.itemList[0]!.key;
		splitText(note, key, 4);
		const ink = note.document.itemList.find((node) => node.type === 'Ink')!;
		const second = note.document.itemList[1]!;
		expect(ink.property.get('On')).toBe(`^${second.id}`);
		expect(ink.property.get('At')).toBe(4);
		note.undo();
		expect(note.document.itemList.find((node) => node.type === 'Ink')!.property.get('On')).toBe('^a1b2');
		stop();
	});
});
