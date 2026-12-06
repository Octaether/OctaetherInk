// Where ink goes on the page, and the note changes the pen makes: a stroke written on a Board joins the Ink block
// it lands near (or starts one at its X and Y); the eraser takes strokes, or the parts it passes over; picked strokes
// are moved, turned, scaled, and recolored by rewriting their lines. Every change is one transaction of the note, so
// each stroke, and each gesture, is one step of Ctrl+Z.

import type { BlockNode } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { type PageView, sourceOffsetAtPoint } from '@octaether/core-sdk';
import { type BoardSpot, type Matrix, type PartMap, type Point, pageOf, spotOf } from '@octaether/module-board';
import { apply, ensureId, isMove, partOf } from '@octaether/module-board/tool';
import { anchorAt, rectAtSource } from '@octaether/module-board/bound';
import { type Box, type InkPoint, type Stroke, eraseCircle, moveStrokeLine, parseStroke, readInk, restyleStrokeLine, strokeBox, strokeDistance, touchStroke, unionBox, writeNumber, writeStroke } from './stroke';

/** The free Board under an element (not a Masonry wall), innermost first; on a note that is a Board, the note. `at` picks the page of one in pages. */
export function boardOf(element: Element | null, page: PageView, at: Point): BoardSpot | undefined {
	const under = element?.closest<HTMLElement>('.oi-board-area');
	const area = under && page.noteElement.contains(under) ? under : page.noteElement.classList.contains('oi-board-area') ? page.noteElement : undefined;
	if (!area) return undefined;
	return spotOf(area, area === page.noteElement ? null : (area.closest<HTMLElement>('.oi-frame')?.dataset.oiKey ?? null), at);
}

const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** What an Ink block's strokes cover, in its Board's px. */
function inkBoxOnBoard(node: BlockNode): Box | undefined {
	const { box } = readInk(node, node.body);
	if (!box) return undefined;
	const x = numberOf(node.property.get('X'));
	const y = numberOf(node.property.get('Y'));
	return { minX: box.minX + x, minY: box.minY + y, maxX: box.maxX + x, maxY: box.maxY + y };
}

const translate = (stroke: Stroke, dx: number, dy: number): Stroke => ({ ...stroke, pointList: stroke.pointList.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })) });

/** Strokes go into an Ink block whose drawing the new one starts within this many px of. */
const joinReach = 28;
/**
 * A block this long takes no more strokes: the next one starts another beside it. A change rewrites its block (and
 * Ctrl+Z keeps what it was), so blocks of a few hundred strokes keep a full page as quick as an empty one.
 */
const fullLength = 40_000;

/**
 * Writes a stroke (in the Board's px) on a Board: into the Ink block it starts near, else a new one at its top
 * left. A writing area (`Paper: Roll`) grows when the stroke comes near its bottom. One step of Ctrl+Z (joined with
 * the step that made the area, with the same `coalesceKey`).
 */
export function writeOnBoard(note: NoteModel, spot: Pick<BoardSpot, 'key' | 'page'>, stroke: Stroke, coalesceKey?: string): string | undefined {
	const childList = spot.key === null ? note.document.itemList : (note.get(spot.key)?.childList ?? []);
	const start = stroke.pointList[0]!;
	const near = [...childList].reverse().find((node) => {
		if (node.type !== 'Ink' || node.property.has('On') || node.body.length > fullLength) return false;
		if (spot.page !== undefined && pageOf(node.property) !== spot.page) return false;
		const box = inkBoxOnBoard(node);
		return box !== undefined && start.x >= box.minX - joinReach && start.x <= box.maxX + joinReach && start.y >= box.minY - joinReach && start.y <= box.maxY + joinReach;
	});
	let inkKey: string | undefined;
	note.transact(
		() => {
			if (near) {
				const x = numberOf(near.property.get('X'));
				const y = numberOf(near.property.get('Y'));
				let own = translate(stroke, -x, -y);
				const box = strokeBox(own);
				// past its top left: the block moves there, its strokes the other way, so nothing moves on screen
				const shiftX = box.minX < 0 ? Math.floor(box.minX) : 0;
				const shiftY = box.minY < 0 ? Math.floor(box.minY) : 0;
				let lineList = near.body === '' ? [] : near.body.split('\n');
				if (shiftX || shiftY) {
					lineList = lineList.map((line) => moveStrokeLine(line, -shiftX, -shiftY) ?? line);
					own = translate(own, -shiftX, -shiftY);
					note.setProperty(near.key, 'X', round(x + shiftX));
					note.setProperty(near.key, 'Y', round(y + shiftY));
				}
				lineList.push(writeStroke(own));
				note.setBody(near.key, lineList.join('\n'));
				inkKey = near.key;
			} else {
				const box = strokeBox(stroke);
				const x = Math.floor(box.minX);
				const y = Math.floor(box.minY);
				const [node] = note.parseFragment(`Ink {${spot.page !== undefined && spot.page > 1 ? `Page: ${spot.page}, ` : ''}X: ${x}, Y: ${y}}:\n\t${writeStroke(translate(stroke, -x, -y))}`);
				if (!node) return;
				inkKey = note.insert(spot.key, childList.at(-1)?.key ?? null, node);
			}
			if (spot.key !== null && note.get(spot.key)?.property.get('Paper') === 'Roll') growRoll(note, spot.key, strokeBox(stroke).maxY);
		},
		coalesceKey ? { coalesceKey } : {},
	);
	return inkKey;
}

const round = (value: number): number => Number(writeNumber(value));

/** A writing area grows when something on it comes within 3em of its bottom: 8em more. */
export function growRoll(note: NoteModel, key: string, bottom: number): void {
	const node = note.get(key);
	if (!node) return;
	const height = numberOf(node.property.get('Height')) || 240;
	if (bottom > height - 48) note.setProperty(key, 'Height', Math.ceil((bottom + 128) / 40) * 40);
}

/** An Ink block drawn on the page, with what turns screen points into its own units and back. */
export interface InkFrame {
	key: string;
	element: HTMLElement;
	/** Screen px per unit of the block (its Board's zoom, a Scale). */
	factor: number;
	origin: Point;
	toLocal(point: Point): Point;
	toScreen(point: Point): Point;
}

export function inkFrameOf(element: HTMLElement): InkFrame | undefined {
	const key = element.dataset.oiKey;
	if (!key) return undefined;
	const drawn = element.querySelector<SVGSVGElement>(':scope > .oi-content > svg.oi-ink-svg');
	const target = drawn ?? element.querySelector<HTMLElement>(':scope > .oi-content') ?? element;
	const rect = target.getBoundingClientRect();
	const width = drawn ? Number(drawn.getAttribute('width')) || rect.width : 0;
	const factor = drawn && width > 0 ? rect.width / width : 1;
	const origin = { x: rect.left, y: rect.top };
	return {
		key,
		element,
		factor,
		origin,
		toLocal: (point) => ({ x: (point.x - origin.x) / factor, y: (point.y - origin.y) / factor }),
		toScreen: (point) => ({ x: origin.x + point.x * factor, y: origin.y + point.y * factor }),
	};
}

/** Every Ink block drawn on the page. */
export function inkFrameList(page: PageView): InkFrame[] {
	return [...page.noteElement.querySelectorAll<HTMLElement>('.oi-frame[data-oi-type="Ink"]')].map(inkFrameOf).filter((frame): frame is InkFrame => frame !== undefined);
}

export interface EraseOption {
	/** Stroke: a stroke it touches goes whole. Partial: only what it passes over goes. */
	mode: 'Stroke' | 'Partial';
	highlighterOnly: boolean;
	coalesceKey: string;
}

/**
 * The eraser at a point on screen, with a radius in screen px: strokes it touches go (or the parts it covers).
 * An Ink block left with no strokes goes too. True when something was erased.
 */
export function eraseAt(note: NoteModel, frameList: readonly InkFrame[], point: Point, radius: number, option: EraseOption): boolean {
	let erased = false;
	note.transact(
		() => {
			for (const frame of frameList) {
				const node = note.get(frame.key);
				if (!node) continue;
				const local = frame.toLocal(point);
				const reach = radius / frame.factor;
				const read = readInk(node, node.body);
				let changed = false;
				const next: string[] = [];
				for (const [index, line] of read.lineList.entries()) {
					const stroke = read.strokeList[index];
					const box = read.boxList[index];
					const far = !box || local.x < box.minX - reach || local.x > box.maxX + reach || local.y < box.minY - reach || local.y > box.maxY + reach;
					if (!stroke || far || (option.highlighterOnly && stroke.tool !== 'Highlighter')) {
						next.push(line);
						continue;
					}
					if (option.mode === 'Stroke') {
						if (touchStroke(stroke, local.x, local.y, reach)) changed = true;
						else next.push(line);
						continue;
					}
					const pieceList = eraseCircle(stroke.pointList, local.x, local.y, reach + stroke.width / 2);
					if (!pieceList) {
						next.push(line);
						continue;
					}
					changed = true;
					for (const pointList of pieceList) next.push(writeStroke({ ...stroke, pointList }));
				}
				if (!changed) continue;
				erased = true;
				if (next.every((line) => !parseStroke(line))) note.apply({ kind: 'Block.Delete', key: frame.key });
				else note.setBody(frame.key, next.join('\n'));
			}
		},
		{ coalesceKey: option.coalesceKey },
	);
	return erased;
}

// ---------------------------------------------------------------- picked strokes: Ink blocks, and their lines

/** A stroke's points through a matrix given on screen, for a block whose units are `frame`'s. */
function mapStroke(stroke: Stroke, frame: InkFrame, matrix: Matrix): Stroke {
	const { scale } = partOf(matrix);
	const pointList: InkPoint[] = stroke.pointList.map((point) => ({ ...point, ...frame.toLocal(apply(matrix, frame.toScreen(point))) }));
	return { ...stroke, width: stroke.width * scale, pointList };
}

/**
 * A move, turn, or scale (a matrix on screen) written into the picked strokes, as one step: a move changes only their
 * first points. `frameMap` is where their blocks were when the gesture began.
 */
export function transformStroke(note: NoteModel, partMap: PartMap, matrix: Matrix, frameMap: ReadonlyMap<string, InkFrame>): void {
	const moveOnly = isMove(matrix);
	note.transact(() => {
		for (const [key, lineSet] of partMap) {
			const node = note.get(key);
			const frame = frameMap.get(key);
			if (!node || !frame) continue;
			const lineList = node.body.split('\n');
			for (const line of lineSet) {
				const text = lineList[line];
				if (text === undefined) continue;
				if (moveOnly) lineList[line] = moveStrokeLine(text, matrix.e / frame.factor, matrix.f / frame.factor) ?? text;
				else {
					const stroke = parseStroke(text);
					if (stroke) lineList[line] = writeStroke(mapStroke(stroke, frame, matrix));
				}
			}
			keepInside(note, node, lineList);
		}
	});
}

/** Writes an Ink block's lines, moving the block (on a Board) when a stroke went past its top left. */
function keepInside(note: NoteModel, node: BlockNode, lineList: string[]): void {
	const { box } = readInk(node, lineList.join('\n'));
	const shiftX = box && box.minX < 0 ? Math.floor(box.minX) : 0;
	const shiftY = box && box.minY < 0 ? Math.floor(box.minY) : 0;
	if (shiftX || shiftY) {
		for (let index = 0; index < lineList.length; index++) lineList[index] = moveStrokeLine(lineList[index]!, -shiftX, -shiftY) ?? lineList[index]!;
		if (node.property.has('X') || node.property.has('Y')) {
			note.setProperty(node.key, 'X', round(numberOf(node.property.get('X')) + shiftX));
			note.setProperty(node.key, 'Y', round(numberOf(node.property.get('Y')) + shiftY));
		}
	}
	note.setBody(node.key, lineList.join('\n'));
}

/** Takes picked strokes out, as one step, and Ink blocks left empty. */
export function deleteStroke(note: NoteModel, partMap: PartMap): void {
	note.transact(() => {
		for (const [key, lineSet] of partMap) {
			const node = note.get(key);
			if (!node) continue;
			const next = node.body.split('\n').filter((_, line) => !lineSet.has(line));
			if (next.every((line) => !parseStroke(line))) note.apply({ kind: 'Block.Delete', key });
			else note.setBody(key, next.join('\n'));
		}
	});
}

/** Picked strokes in another color, as one step. */
export function recolorStroke(note: NoteModel, partMap: PartMap, color: string): void {
	note.transact(() => {
		for (const [key, lineSet] of partMap) {
			const node = note.get(key);
			if (!node) continue;
			const lineList = node.body.split('\n');
			for (const line of lineSet) lineList[line] = restyleStrokeLine(lineList[line] ?? '', { color }) ?? lineList[line]!;
			note.setBody(key, lineList.join('\n'));
		}
	});
}

/** A copy of picked strokes, as Ink blocks with their places on the Board. */
export function sourceOfStroke(note: NoteModel, partMap: PartMap): string[] {
	return [...partMap].flatMap(([key, lineSet]) => {
		const node = note.get(key);
		if (!node) return [];
		const lineList = node.body.split('\n').filter((line, index) => lineSet.has(index) && parseStroke(line));
		const box = unionBox(lineList.map((line) => strokeBox(parseStroke(line)!)));
		if (!box) return [];
		const x = Math.floor(box.minX);
		const y = Math.floor(box.minY);
		const moved = lineList.map((line) => `\t${moveStrokeLine(line, -x, -y) ?? line}`);
		return [`Ink {X: ${round(numberOf(node.property.get('X')) + x)}, Y: ${round(numberOf(node.property.get('Y')) + y)}}:\n${moved.join('\n')}`];
	});
}

// ---------------------------------------------------------------- ink bound to a block

/** Blocks whose text grows and rewraps: ink on them follows a character, not a place. */
const textKindSet: ReadonlySet<string> = new Set(['Text', 'Code', 'Markdown', 'Table']);

/** Where the pen lands on a block (or in the margin beside one): what its ink is drawn from. */
export interface BoundSpot {
	key: string;
	/** Text: from the character under the stroke's start. Drawn: from the block's top left, scaled with it. Margin: from the block's top left. */
	kind: 'Text' | 'Drawn' | 'Margin';
	at?: number;
	/** The anchor's top left on screen, and the block's width (Drawn). */
	anchor: Point;
	width?: number;
}

/** The block under a point (not a Board's, not ink), or the block beside it when the point is in the margin. */
export function boundSpotAt(page: PageView, target: Element | null, x: number, y: number): BoundSpot | undefined {
	const anchor = anchorAt(page, target, x, y);
	if (!anchor) return undefined;
	const { frame } = anchor;
	if (anchor.kind === 'Block') {
		const content = frame.querySelector<HTMLElement>(':scope > .oi-content') ?? frame;
		if (textKindSet.has(frame.dataset.oiType ?? '')) {
			const at = sourceOffsetAtPoint(content, x, y, target);
			const rect = at === undefined ? undefined : rectAtSource(content, at);
			if (at !== undefined && rect) return { key: anchor.key, kind: 'Text', at, anchor: { x: rect.left, y: rect.top } };
		}
		const rect = content.getBoundingClientRect();
		return { key: anchor.key, kind: 'Drawn', anchor: { x: rect.left, y: rect.top }, width: Math.round(rect.width) };
	}
	const contentRect = (frame.querySelector<HTMLElement>(':scope > .oi-content') ?? frame).getBoundingClientRect();
	return { key: anchor.key, kind: 'Margin', anchor: { x: contentRect.left, y: contentRect.top } };
}

/**
 * The ink bound to a block that a stroke just written (on screen) belongs with: what it touches, or comes within `reach`
 * px of, the nearest first. A drawing's lines stay together then, whichever block each one started on.
 */
export function boundInkNear(page: PageView, screen: Stroke, reach: number): InkFrame[] {
	const box = strokeBox(screen);
	const found: { frame: InkFrame; distance: number }[] = [];
	for (const element of page.noteElement.querySelectorAll<HTMLElement>(':scope > .oi-frame[data-oi-type="Ink"][data-oi-property-on]')) {
		const rect = element.getBoundingClientRect();
		if (element.style.visibility === 'hidden' || rect.right < box.minX - reach || rect.left > box.maxX + reach || rect.bottom < box.minY - reach || rect.top > box.maxY + reach) continue;
		const frame = inkFrameOf(element);
		const node = frame && page.note.get(frame.key);
		if (!frame || !node || node.body.length > fullLength) continue;
		const read = readInk(node, node.body);
		// (a stroke of two points is a long line: the points between count too)
		const pointList = evenPoints(screen.pointList, 6).map(frame.toLocal);
		let distance = Infinity;
		for (const stroke of read.strokeList) if (stroke) for (const point of pointList) distance = Math.min(distance, strokeDistance(stroke, point.x, point.y) * frame.factor);
		if (distance <= reach) found.push({ frame, distance });
	}
	return found.sort((a, b) => a.distance - b.distance).map((item) => item.frame);
}

/** Points along a stroke, one every `step` px. */
function evenPoints(list: readonly Point[], step: number): Point[] {
	const result: Point[] = [list[0]!];
	for (let index = 1; index < list.length; index++) {
		const from = list[index - 1]!;
		const to = list[index]!;
		const count = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step);
		for (let part = 1; part <= count; part++) result.push({ x: from.x + ((to.x - from.x) * part) / count, y: from.y + ((to.y - from.y) * part) / count });
	}
	return result;
}

/**
 * Adds a stroke (on screen) to ink bound to a block, where it is drawn now. It may join several drawings into one: the
 * others' strokes go to the first, where they are (ink that follows a word stays with its word). One step of Ctrl+Z.
 */
export function joinBound(note: NoteModel, frameList: readonly InkFrame[], screen: Stroke, coalesceKey?: string): void {
	const [frame, ...more] = frameList;
	note.transact(
		() => {
			const node = frame && note.get(frame.key);
			if (!node) return;
			const toOwn = (stroke: Stroke, factor: number, toScreen: (point: Point) => Point): string => writeStroke({ ...stroke, width: (stroke.width * factor) / frame.factor, pointList: stroke.pointList.map((point) => ({ ...point, ...frame.toLocal(toScreen(point)) })) });
			const lineList = node.body === '' ? [] : node.body.split('\n');
			for (const other of more) {
				const from = note.get(other.key);
				if (!from || node.property.has('At') || from.property.has('At')) continue;
				for (const stroke of readInk(from, from.body).strokeList) if (stroke) lineList.push(toOwn(stroke, other.factor, other.toScreen));
				note.apply({ kind: 'Block.Delete', key: other.key });
			}
			lineList.push(toOwn(screen, 1, (point) => point));
			keepInside(note, node, lineList);
		},
		coalesceKey ? { coalesceKey } : {},
	);
}

/**
 * Writes a stroke (on screen) bound to a block: into the Ink bound to it that the stroke starts near (`near` says
 * which, from what is drawn), else a new one (in the file right under that block). One step of Ctrl+Z.
 */
export function writeBound(note: NoteModel, spot: BoundSpot, screen: Stroke, near: (key: string) => boolean, coalesceKey?: string): string | undefined {
	let inkKey: string | undefined;
	note.transact(
		() => {
			if (!note.get(spot.key)) return;
			const id = ensureId(note, spot.key);
			const local: Stroke = { ...screen, pointList: screen.pointList.map((point) => ({ ...point, x: point.x - spot.anchor.x, y: point.y - spot.anchor.y })) };
			const same = [...note.document.itemList].reverse().find((node) => node.type === 'Ink' && node.property.get('On') === `^${id}` && (spot.kind !== 'Text' || node.property.get('At') === spot.at) && near(node.key));
			if (same) {
				const x = numberOf(same.property.get('X'));
				const y = numberOf(same.property.get('Y'));
				// a drawn block resized since: its ink's units are its width then
				const written = numberOf(same.property.get('Width'));
				const scale = spot.kind === 'Drawn' && written > 0 && spot.width ? spot.width / written : 1;
				const own: Stroke = { ...local, width: local.width / scale, pointList: local.pointList.map((point) => ({ ...point, x: point.x / scale, y: point.y / scale })) };
				const lineList = same.body === '' ? [] : same.body.split('\n');
				lineList.push(writeStroke(translate(own, -x, -y)));
				keepInside(note, same, lineList);
				inkKey = same.key;
				return;
			}
			const box = strokeBox(local);
			const x = Math.floor(box.minX);
			const y = Math.floor(box.minY);
			const where = spot.kind === 'Text' ? `At: ${spot.at}, ` : spot.kind === 'Drawn' ? `Width: ${spot.width}, ` : '';
			const [node] = note.parseFragment(`Ink {On: ^${id}, ${where}X: ${x}, Y: ${y}}:\n\t${writeStroke(translate(local, -x, -y))}`);
			if (!node) return;
			inkKey = note.insert(null, null, node);
		},
		coalesceKey ? { coalesceKey } : {},
	);
	return inkKey;
}
