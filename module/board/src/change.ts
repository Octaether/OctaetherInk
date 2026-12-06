// What the bar's tools write in a note: blocks placed on a Board, moved, turned, scaled, joined by arrows, copied. Each
// is one step of Ctrl+Z. Loaded with the bar.

import { type BlockNode, type PropertyValue, collectIdSet, createBlockId, createBlockNode, createTextNode, formatInline, serializeNode, walkNode } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import type { LabelSide, Point } from './arrow';
import type { Matrix } from './kit';
import type { BoardSpot } from './paper';
import type { Spot } from './shape';

export const numberOf = (value: PropertyValue | undefined): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
export const round = (value: number): number => Math.round(value * 10) / 10;

// ---------------------------------------------------------------- a turn, a scale, a move on screen

export const identity: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function apply(matrix: Matrix, point: Point): Point {
	return { x: matrix.a * point.x + matrix.c * point.y + matrix.e, y: matrix.b * point.x + matrix.d * point.y + matrix.f };
}

/** Turning by `angle` (radians) and scaling by `scale` around `pivot`, then moving by `move`. */
export function matrixOf(pivot: Point, angle: number, scale: number, move: Point): Matrix {
	const cos = Math.cos(angle) * scale;
	const sin = Math.sin(angle) * scale;
	return { a: cos, b: sin, c: -sin, d: cos, e: pivot.x - cos * pivot.x + sin * pivot.y + move.x, f: pivot.y - sin * pivot.x - cos * pivot.y + move.y };
}

/** Its angle (radians) and scale. */
export function partOf(matrix: Matrix): { angle: number; scale: number } {
	return { angle: Math.atan2(matrix.b, matrix.a), scale: Math.hypot(matrix.a, matrix.b) };
}

export function isMove(matrix: Matrix): boolean {
	const { angle, scale } = partOf(matrix);
	return Math.abs(angle) < 1e-9 && Math.abs(scale - 1) < 1e-9;
}

// ---------------------------------------------------------------- names

/** A block's ID, given now (in the same step) when it has none: an arrow, or ink on a block, names it by that. */
export function ensureId(note: NoteModel, key: string): string {
	const node = note.get(key)!;
	if (node.id) return node.id;
	const id = createBlockId(collectIdSet(note.document));
	// its source written anew with the ID (the lines as typed don't have it), then set as one change of the step
	const typed = node.headLineList;
	node.id = id;
	delete node.headLineList;
	const source = note.sourceOf(key);
	node.id = undefined;
	if (typed) node.headLineList = typed;
	note.setSource(key, source);
	return id;
}

const nameKeyList = ['From', 'To', 'Near', 'On'];

/**
 * Blocks about to go into a note that may have their IDs already (a copy, a template): the ones taken get new IDs, and
 * arrows among them follow. An end naming a block that isn't among them, nor in the note, can't be drawn: the arrow goes.
 */
export function freshId(note: NoteModel, nodeList: readonly BlockNode[]): BlockNode[] {
	const taken = collectIdSet(note.document);
	const renamed = new Map<string, string>();
	walkNode([...nodeList], (node) => {
		if (node.id) {
			const next = taken.has(node.id) ? createBlockId(taken) : node.id;
			renamed.set(node.id, next);
			taken.add(next);
		}
	});
	walkNode([...nodeList], (node) => {
		let changed = false;
		if (node.id && renamed.get(node.id) !== node.id) {
			node.id = renamed.get(node.id);
			changed = true;
		}
		for (const name of nameKeyList) {
			const value = node.property.get(name);
			const match = typeof value === 'string' ? /^\^([a-z0-9]+)(.*)$/.exec(value) : null;
			const next = match ? renamed.get(match[1]!) : undefined;
			if (match && next !== undefined && next !== match[1]) {
				node.property.set(name, `^${next}${match[2]}`);
				changed = true;
			}
		}
		if (changed) {
			node.rawLineList = undefined;
			node.headLineList = undefined;
		}
	});
	return nodeList.filter((node) => node.type !== 'Arrow' || ['From', 'To'].every((name) => {
		const value = node.property.get(name);
		const match = typeof value === 'string' ? /^\^([a-z0-9]+)/.exec(value) : null;
		return !match || taken.has(match[1]!);
	}));
}

// ---------------------------------------------------------------- new blocks

/** Blocks that fill the width they are given: how wide each starts on a Board. */
const widthMap: Readonly<Record<string, number>> = { Plot: 440, Table: 480, Calendar: 640, Image: 360, Video: 440, Audio: 360, PDF: 480, HTML: 440, Markdown: 400, Grid: 560, Column: 320, Callout: 340, Property: 340, TikZ: 360 };

/** How wide blocks put on a Board start: their own width, or what their kind starts with there (never wider than the page). */
export function startWidth(nodeList: readonly BlockNode[], spot: Pick<BoardSpot, 'em' | 'size'>): number | undefined {
	const only = nodeList.length === 1 ? nodeList[0]! : undefined;
	if (!only) return undefined;
	const given = only.property.get('Width');
	if (typeof given === 'number') return given;
	const wide = widthMap[only.type];
	return wide && Math.round(Math.min(wide * (spot.em ?? 1), spot.size ? spot.size.width - 72 : Infinity));
}

/** Gives a block a place on a Board: its X and Y, and the page it is on. */
function setPlace(node: BlockNode, at: Point, page: number | undefined): void {
	const rest = [...node.property].filter(([name]) => !['X', 'Y', 'Page', 'Near', 'Side', 'Gap', 'At'].includes(name));
	// the place first, as the app writes it
	node.property = new Map<string, PropertyValue>([...(page !== undefined && page > 1 ? [['Page', page] as [string, PropertyValue]] : []), ['X', round(at.x)], ['Y', round(at.y)], ...rest]);
	node.rawLineList = undefined;
	node.headLineList = undefined;
}

const moveArrow = (node: BlockNode, dx: number, dy: number, page: number | undefined): void => {
	for (const name of ['From', 'To']) {
		const value = node.property.get(name);
		if (Array.isArray(value) && value.length === 2) node.property.set(name, [round(numberOf(value[0]) + dx), round(numberOf(value[1]) + dy)]);
	}
	if (node.property.has('X') || node.property.has('Y')) {
		node.property.set('X', round(numberOf(node.property.get('X')) + dx));
		node.property.set('Y', round(numberOf(node.property.get('Y')) + dy));
	}
	if (page !== undefined && page > 1) node.property.set('Page', page);
	else node.property.delete('Page');
	node.rawLineList = undefined;
	node.headLineList = undefined;
};

/**
 * Puts blocks on a Board with their top left at a point: ones that have places keep them to each other (a copy, a
 * flowchart), others are one block, or a box of them. Gives the keys of what it put there.
 */
export function placeOnBoard(note: NoteModel, spot: Pick<BoardSpot, 'key' | 'page' | 'em' | 'size'>, at: Point, given: readonly BlockNode[]): string[] {
	let nodeList = given.filter((node) => !(node.type === 'Text' && node.implicit && node.body.trim() === '' && node.childList.length === 0));
	if (nodeList.length === 0) return [];
	// a Board dropped on a Board is what is on it (a wall of cards, or pages, stay a Board)
	const only = nodeList.length === 1 ? nodeList[0]! : undefined;
	if (only?.type === 'Board' && only.childList.length > 0 && only.property.get('Arrange') !== 'Masonry' && only.property.get('Paper') === undefined) nodeList = only.childList;
	nodeList = freshId(note, nodeList);
	const placed = nodeList.every((node) => node.type === 'Arrow' || (typeof node.property.get('X') === 'number' && typeof node.property.get('Y') === 'number'));
	if (!placed) {
		const block =
			nodeList.length === 1
				? nodeList[0]!
				: createBlockNode('Column', { childList: nodeList });
		const width = startWidth([block], spot);
		if (block.property.get('Width') === undefined && width) block.property.set('Width', width);
		// on a page it stays on the paper
		setPlace(block, spot.size && width ? { x: Math.max(24, Math.min(at.x, spot.size.width - 24 - width)), y: at.y } : at, spot.page);
		nodeList = [block];
	} else {
		const blockList = nodeList.filter((node) => node.type !== 'Arrow');
		const pointOf = (node: BlockNode): Point[] => ['From', 'To'].map((name) => node.property.get(name)).filter(Array.isArray).map((value) => ({ x: numberOf(value[0]), y: numberOf(value[1]) })).concat(node.property.has('X') ? [{ x: numberOf(node.property.get('X')), y: numberOf(node.property.get('Y')) }] : []);
		const pointList = blockList.length > 0 ? blockList.map((node) => ({ x: numberOf(node.property.get('X')), y: numberOf(node.property.get('Y')) })) : nodeList.flatMap(pointOf);
		const dx = at.x - Math.min(...pointList.map((point) => point.x));
		const dy = at.y - Math.min(...pointList.map((point) => point.y));
		if (!Number.isFinite(dx) || !Number.isFinite(dy)) return [];
		for (const node of nodeList) {
			if (node.type === 'Arrow') moveArrow(node, dx, dy, spot.page);
			else setPlace(node, { x: numberOf(node.property.get('X')) + dx, y: numberOf(node.property.get('Y')) + dy }, spot.page);
		}
	}
	const keyList: string[] = [];
	note.transact(() => {
		let afterKey = note.childListOf(spot.key).at(-1)?.key ?? null;
		for (const node of nodeList) {
			afterKey = note.insert(spot.key, afterKey, node);
			keyList.push(afterKey);
		}
	});
	return keyList;
}

/** A Board over the page, bound to a block of the document (bound.ts): what is put on it stays with that block. */
export function makeFloat(note: NoteModel, anchorKey: string): string {
	return note.insert(null, null, createBlockNode('Board', { property: new Map([['On', `^${ensureId(note, anchorKey)}`]]) }));
}

/** An empty text at a point, to type in (`begin` makes the Board it goes on, in the same step): what is typed first is one step with it, so Ctrl+Z never leaves an empty one. */
export function placeText(note: NoteModel, spot: Pick<BoardSpot, 'key' | 'page'>, at: Point, body = '', begin?: () => string): string {
	const node = createTextNode(body);
	setPlace(node, at, spot.page);
	let key = '';
	const option: { coalesceKey?: string; join?: boolean } = { join: true };
	note.transact(() => {
		const boardKey = begin ? begin() : spot.key;
		key = note.insert(boardKey, note.childListOf(boardKey).at(-1)?.key ?? null, node);
		option.coalesceKey = `Type:${key}`;
	}, option);
	return key;
}

/** One end of an arrow being drawn: a block's (and the side of it), or a point. */
export interface ArrowGoal {
	key?: string;
	side?: Spot;
	point: Point;
}

const goalValue = (note: NoteModel, goal: ArrowGoal): PropertyValue => (goal.key !== undefined ? `^${ensureId(note, goal.key)}${goal.side !== undefined ? `.${goal.side}` : ''}` : [round(goal.point.x), round(goal.point.y)]);

/** An arrow between blocks or points; `look` is the rest of its properties. */
export function placeArrowBlock(note: NoteModel, spot: Pick<BoardSpot, 'key' | 'page'>, from: ArrowGoal, to: ArrowGoal, look: Readonly<Record<string, PropertyValue | undefined>>): string {
	let key = '';
	note.transact(() => {
		const property = new Map<string, PropertyValue>([...(spot.page !== undefined && spot.page > 1 ? [['Page', spot.page] as [string, PropertyValue]] : []), ['From', goalValue(note, from)], ['To', goalValue(note, to)]]);
		for (const [name, value] of Object.entries(look)) if (value !== undefined) property.set(name, value);
		key = note.insert(spot.key, note.childListOf(spot.key).at(-1)?.key ?? null, createBlockNode('Arrow', { property }));
	});
	return key;
}

/** Moves one end of an arrow: to a block, or a point. */
export function setArrowEnd(note: NoteModel, key: string, name: 'From' | 'To', goal: ArrowGoal, other: Point): void {
	note.transact(() => {
		const node = note.get(key)!;
		// written from a point with a length and an angle: both its ends as points, from now on
		if (!node.property.has('From') && !node.property.has('To')) {
			note.setProperty(key, name === 'From' ? 'To' : 'From', [round(other.x), round(other.y)]);
			for (const old of ['X', 'Y', 'Length', 'Angle']) note.setProperty(key, old, undefined);
		} else if (!node.property.has(name === 'From' ? 'To' : 'From')) {
			note.setProperty(key, name === 'From' ? 'To' : 'From', [round(other.x), round(other.y)]);
			for (const old of ['X', 'Y', 'Length', 'Angle']) note.setProperty(key, old, undefined);
		}
		note.setProperty(key, name, goalValue(note, goal));
	});
}

// ---------------------------------------------------------------- blocks moved, turned, scaled

/** Where a block was on screen when a gesture began. */
export interface HeldBlock {
	key: string;
	rect: DOMRect;
	/** Its Board, and the page it is on. */
	spot: BoardSpot;
	/** Its top left in its Board's px (a block placed next to a name has no X of its own). */
	at: Point;
}

/**
 * A move, a turn, or a scale given on screen, written on blocks of a Board. `spotAt` finds the page a block ends on
 * (a Board in pages): its place is in that page's px then.
 */
export function transformBlock(note: NoteModel, heldList: readonly HeldBlock[], matrix: Matrix, spotAt: (held: HeldBlock, point: Point) => BoardSpot): void {
	const { angle, scale } = partOf(matrix);
	const moveOnly = isMove(matrix);
	const degree = (angle * 180) / Math.PI;
	note.transact(() => {
		for (const held of heldList) {
			const node = note.get(held.key);
			if (!node) continue;
			const center = { x: held.rect.left + held.rect.width / 2, y: held.rect.top + held.rect.height / 2 };
			const moved = apply(matrix, center);
			const spot = spotAt(held, moved);
			const through = (x: number, y: number): Point => spot.toBoard(apply(matrix, held.spot.toScreen({ x, y })));
			const setPage = (): void => {
				if (spot.page !== undefined && spot.page !== held.spot.page) note.setProperty(held.key, 'Page', spot.page > 1 ? spot.page : undefined);
			};
			if (node.type === 'Arrow') {
				for (const name of ['From', 'To']) {
					const value = node.property.get(name);
					if (!Array.isArray(value) || value.length !== 2) continue;
					const point = through(numberOf(value[0]), numberOf(value[1]));
					note.setProperty(held.key, name, [round(point.x), round(point.y)]);
				}
				if (node.property.has('X') || node.property.has('Y')) {
					const point = through(numberOf(node.property.get('X')), numberOf(node.property.get('Y')));
					note.setProperty(held.key, 'X', round(point.x));
					note.setProperty(held.key, 'Y', round(point.y));
					if (!moveOnly) {
						note.setProperty(held.key, 'Angle', round(numberOf(node.property.get('Angle')) - degree));
						note.setProperty(held.key, 'Length', round((numberOf(node.property.get('Length')) || 51.2) * scale));
					}
				}
				if (![node.property.get('From'), node.property.get('To')].some((value) => typeof value === 'string')) setPage();
				continue;
			}
			const start = held.spot.toScreen(held.at);
			const at = spot.toBoard({ x: start.x + moved.x - center.x, y: start.y + moved.y - center.y });
			for (const name of ['Near', 'Side', 'Gap']) if (node.property.has(name)) note.setProperty(held.key, name, undefined);
			note.setProperty(held.key, 'X', round(at.x));
			note.setProperty(held.key, 'Y', round(at.y));
			setPage();
			if (moveOnly) continue;
			const rotate = (((numberOf(node.property.get('Rotate')) + degree) % 360) + 360) % 360;
			const nextScale = (numberOf(node.property.get('Scale')) || 1) * scale;
			note.setProperty(held.key, 'Rotate', rotate < 0.05 || rotate > 359.95 ? undefined : round(rotate));
			note.setProperty(held.key, 'Scale', Math.abs(nextScale - 1) < 0.005 ? undefined : Math.round(nextScale * 1000) / 1000);
		}
	});
}

/** Text let go near an arrow: it goes along it, \`At\` its place, above, below, or on the line. */
export function attachText(note: NoteModel, key: string, arrowKey: string, side: LabelSide, at: number): void {
	note.transact(() => {
		if (note.parentOf(key)?.key !== arrowKey) note.move(key, arrowKey, note.get(arrowKey)?.childList.at(-1)?.key ?? null);
		for (const name of ['Page', 'X', 'Y', 'Near', 'Gap', 'Rotate', 'Scale', 'Width']) if (note.get(key)!.property.has(name)) note.setProperty(key, name, undefined);
		note.setProperty(key, 'Side', side);
		note.setProperty(key, 'At', at === 0.5 ? undefined : at);
	});
}

/** Text taken off its arrow: free on the Board, at a point. */
export function detachText(note: NoteModel, key: string, spot: Pick<BoardSpot, 'key' | 'page'>, at: Point): void {
	note.transact(() => {
		if (note.parentOf(key)?.type === 'Arrow') note.move(key, spot.key, note.childListOf(spot.key).at(-1)?.key ?? null);
		for (const name of ['Side', 'At']) if (note.get(key)!.property.has(name)) note.setProperty(key, name, undefined);
		if (spot.page !== undefined) note.setProperty(key, 'Page', spot.page > 1 ? spot.page : undefined);
		note.setProperty(key, 'X', round(at.x));
		note.setProperty(key, 'Y', round(at.y));
	});
}

/**
 * A card let go on a Masonry wall: `columnList` is how the wall is to be, column by column, the card in it. It goes between
 * its neighbours in the file, where the fewest cards need a `Lane` of their own to be where they are to be; those get one.
 */
export function placeCard(note: NoteModel, parentKey: string | null, key: string, columnList: readonly (readonly string[])[], heightOf: (key: string) => number, gap: number): void {
	const goal = new Map(columnList.flatMap((list, column) => list.map((item) => [item, column] as const)));
	const own = goal.get(key) ?? 0;
	const at = columnList[own]!.indexOf(key);
	const previous = columnList[own]![at - 1];
	const next = columnList[own]![at + 1];
	const rest = note.childListOf(parentKey).map((node) => node.key).filter((item) => item !== key);
	/** The cards that would not be where they are to be by the order alone. */
	const strayOf = (order: readonly string[]): string[] => {
		const heightList = columnList.map(() => 0);
		const stray: string[] = [];
		for (const item of order) {
			const column = goal.get(item);
			if (column === undefined) continue;
			const given = item === key ? undefined : note.get(item)?.property.get('Lane');
			const free = typeof given === 'number' && given >= 1 && given <= columnList.length ? Math.floor(given) - 1 : heightList.indexOf(Math.min(...heightList));
			if (free !== column) stray.push(item);
			heightList[column] = heightList[column]! + heightOf(item) + gap;
		}
		return stray;
	};
	const low = previous === undefined ? 0 : rest.indexOf(previous) + 1;
	const high = next === undefined ? rest.length : rest.indexOf(next);
	let best: { index: number; stray: string[] } | undefined;
	for (let index = low; index <= Math.max(low, high); index++) {
		const stray = strayOf([...rest.slice(0, index), key, ...rest.slice(index)]);
		if (!best || stray.length < best.stray.length) best = { index, stray };
	}
	note.transact(() => {
		note.move(key, parentKey, rest[best!.index - 1] ?? null);
		if (note.get(key)!.property.has('Lane') && !best!.stray.includes(key)) note.setProperty(key, 'Lane', undefined);
		for (const item of best!.stray) note.setProperty(item, 'Lane', goal.get(item)! + 1);
	});
}

/** Takes blocks out, and the arrows that ended at them (they would have nowhere to go). */
export function removeBlock(note: NoteModel, keyList: readonly string[]): void {
	note.transact(() => {
		const idSet = new Set(keyList.map((key) => note.get(key)?.id).filter((id): id is string => id !== undefined));
		const parentSet = new Set(keyList.map((key) => (note.get(key) ? (note.parentOf(key)?.key ?? null) : undefined)));
		for (const parentKey of parentSet) {
			if (parentKey === undefined) continue;
			for (const child of [...note.childListOf(parentKey)]) {
				if (child.type !== 'Arrow') continue;
				const lost = ['From', 'To'].some((name) => {
					const value = child.property.get(name);
					const match = typeof value === 'string' ? /^\^([a-z0-9]+)/.exec(value) : null;
					return match !== null && idSet.has(match[1]!);
				});
				if (lost) note.delete(child.key);
			}
		}
		for (const key of keyList) if (note.get(key)) note.delete(key);
	});
}

/** The blocks' source as it is in the note, places included: what a copy puts on the clipboard. */
export function sourceOfBlock(note: NoteModel, keyList: readonly string[]): string[] {
	return keyList.flatMap((key) => {
		const node = note.get(key);
		if (!node) return [];
		return [serializeNode(node, note.option).map((line) => line.replace(new RegExp(`^\\t{0,${node.level}}`), '')).join('\n')];
	});
}

/** `{X: 1, Y: 2}`, for a source made by hand. */
export const header = (property: Readonly<Record<string, PropertyValue | undefined>>): string => formatInline(new Map(Object.entries(property).filter((pair): pair is [string, PropertyValue] => pair[1] !== undefined)), true);

/** A block of the note moved onto a Board, at a point, as wide as it was (its names, and ink bound to it, stay its). */
export function moveToBoard(note: NoteModel, key: string, spot: Pick<BoardSpot, 'key' | 'page'>, at: Point, width?: number): void {
	const node = note.get(key)!;
	note.transact(() => {
		note.move(key, spot.key, note.childListOf(spot.key).at(-1)?.key ?? null);
		for (const name of ['Side', 'At', 'Near', 'Gap', 'Wide']) if (node.property.has(name)) note.setProperty(key, name, undefined);
		if (spot.page !== undefined && spot.page > 1) note.setProperty(key, 'Page', spot.page);
		note.setProperty(key, 'X', round(at.x));
		note.setProperty(key, 'Y', round(at.y));
		if (widthMap[node.type] && node.property.get('Width') === undefined) note.setProperty(key, 'Width', Math.min(width ? Math.round(width) : Infinity, widthMap[node.type]!));
	});
}

/** A block of a document put on a Board of its own, in its place. Gives the Board's key. */
export function wrapInBoard(note: NoteModel, key: string, width?: number): string {
	const node = note.get(key)!;
	let boardKey = '';
	note.transact(() => {
		boardKey = note.insert(note.placeOf(key).parentKey, key, createBlockNode('Board', {}));
		note.move(key, boardKey, null);
		note.setProperty(key, 'X', 0);
		note.setProperty(key, 'Y', 0);
		// as wide as it was, where its width was the page's
		if ((widthMap[node.type] || node.type === 'Text') && node.property.get('Width') === undefined && width) note.setProperty(key, 'Width', Math.round(width));
	});
	return boardKey;
}

/** Blocks in front of the others, or behind them: later in the file is in front. */
export function setOrder(note: NoteModel, keyList: readonly string[], front: boolean): void {
	note.transact(() => {
		const parentKey = keyList[0] !== undefined ? note.placeOf(keyList[0]).parentKey : null;
		const inOrder = note.childListOf(parentKey).map((node) => node.key).filter((key) => keyList.includes(key));
		if (front) for (const key of inOrder) note.move(key, parentKey, note.childListOf(parentKey).at(-1)!.key === key ? (note.childListOf(parentKey).at(-2)?.key ?? null) : note.childListOf(parentKey).at(-1)!.key);
		else for (const key of inOrder.reverse()) note.move(key, parentKey, null);
	});
}
