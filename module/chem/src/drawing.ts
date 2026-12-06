// What the drawing tool edits, and how it goes back into the note.
//
//   Structure  one Chem block: our own syntax (path.ts), a new block, or a block that is one \chemfig
//              and nothing else (written in our syntax once it changes)
//   Board      the blocks of a Board, each at its X/Y in px: every Chem block's atoms are in one graph
//              (`part` = the block's number), so bonds can join them; arrows, text, and other blocks
//              are kept as blocks. Nothing is laid out again: things stay where they're drawn.
//
// The graph is in bond lengths with y up. On a Board, 1px is 1 / (bond length in em × emPx) of that, and
// a Chem block's top left is the top left of its drawing, so its X/Y follows from where its atoms are.

import { type BlockNode, type PropertyMap, type PropertyValue, createBlockNode, createTextNode, defaultItemTypeSet, parseNote, relevel, serializeNode } from '@octaether/core-format';
import { isStructureText, writeStructure } from './path';
import { type Scene, type SceneOption, buildScene, defaultBondLength, structureScene } from './scene';
import { type DrawAtom, type DrawGraph, type Point, addAtom, addBond, cloneGraph, emptyGraph, fromMolecule } from './structure';

/** A block on a Board, as the tool reads it. */
export interface BoardItem {
	type: string;
	property: PropertyMap;
	body: string;
	id?: string;
	/** The block's key in the note, when the tool edits it there. */
	key?: string;
	childList: BoardItem[];
}

const unitOf = (option: SceneOption): number => option.bondLength ?? defaultBondLength;

function centroid(pointList: readonly Point[]): Point {
	const x = pointList.reduce((sum, point) => sum + point.x, 0) / pointList.length;
	const y = pointList.reduce((sum, point) => sum + point.y, 0) / pointList.length;
	return { x, y };
}

/** The atoms and bonds of one structure (sharing the graph's objects). */
export function partGraph(graph: DrawGraph, part: number): DrawGraph {
	const atomList = graph.atomList.filter((atom) => atom.part === part);
	const idSet = new Set(atomList.map((atom) => atom.id));
	return { atomList, bondList: graph.bondList.filter((bond) => idSet.has(bond.from) && idSet.has(bond.to)), nextId: graph.nextId };
}

/** Copies a structure's atoms and bonds into the graph as structure `part`, each atom placed by `at`. */
function addPart(graph: DrawGraph, part: DrawGraph, index: number, at: (atom: DrawAtom) => Point): void {
	const idMap = new Map<number, number>();
	for (const atom of part.atomList) {
		const { id, x, y, ...rest } = atom;
		const point = at(atom);
		idMap.set(id, addAtom(graph, point.x, point.y, rest.element, { ...rest, part: index }).id);
	}
	for (const { id, from, to, order, ...rest } of part.bondList) addBond(graph, idMap.get(from)!, idMap.get(to)!, order, rest);
}

/** True when a chemfig body is one \chemfig and nothing else. */
function isSingleChemfig(body: string, scene: Scene): boolean {
	const placed = scene.moleculeList[0];
	if (!placed || scene.moleculeList.length > 1 || scene.textList.length + scene.arrowList.length + scene.curveList.length + scene.labelList.length > 0) return false;
	return body.slice(0, placed.span.start).trim() === '' && body.slice(placed.span.end).trim() === '';
}

/** True when a Chem block is one structure the drawing tool can edit (a new block too). */
export function isOneStructure(body: string, option: SceneOption = {}): boolean {
	if (body.trim() === '' || isStructureText(body)) return true;
	return /\\[A-Za-z]/.test(body) && isSingleChemfig(body, buildScene(body, option));
}

/** A one-structure Chem block's scene and its graph (atom i of the graph is atom i of the scene's molecule). */
function readStructure(body: string, option: SceneOption): { scene: Scene; part: DrawGraph | undefined } {
	if (/\\[A-Za-z]/.test(body)) {
		const scene = buildScene(body, option);
		const placed = scene.moleculeList[0];
		return { scene, part: placed ? fromMolecule(placed.molecule) : undefined };
	}
	const scene = structureScene(body, option);
	return { scene, part: scene.graph };
}

// ---------------------------------------------------------------- one structure

export interface StructureDrawing {
	kind: 'Structure';
	body: string;
	scene: Scene;
	graph: DrawGraph;
	/** The graph's text when it was read or last written: a block whose drawing still gives it keeps its text. */
	baseline: string;
}

export function loadStructure(body: string, option: SceneOption = {}): StructureDrawing {
	const unit = unitOf(option);
	const graph = emptyGraph();
	const { scene, part } = readStructure(body, option);
	const placed = scene.moleculeList[0];
	if (placed && part) addPart(graph, part, 0, (atom) => ({ x: atom.x + placed.dx / unit, y: atom.y + placed.dy / unit }));
	return { kind: 'Structure', body, scene, graph, baseline: writeStructure(graph) };
}

/** Writes the structure: everything drawn belongs to it (fragments are joined by invisible bonds). */
export function syncStructure(drawing: StructureDrawing, option: SceneOption = {}): StructureDrawing {
	const { graph } = drawing;
	for (const atom of graph.atomList) atom.part = 0;
	const text = writeStructure(graph);
	// a block still in chemfig stays as it is until its drawing changes
	const body = text === drawing.baseline ? drawing.body : text;
	const scene = body === drawing.body ? drawing.scene : structureScene(body, option);
	return { kind: 'Structure', body, scene, graph, baseline: text };
}

// ---------------------------------------------------------------- Board

/** A block on the Board as the tool keeps it. */
export interface BoardBlock {
	/** The tool's own number for it (a Chem block's atoms have it as `part`). */
	id: number;
	type: string;
	property: PropertyMap;
	body: string;
	blockId?: string;
	/** Its key in the note (the tool draws on the Board where it is). */
	key?: string;
	/** On the Board, but not the tool's: text, shapes, tables, arrows in right angles. Arrows bow away from it and may name it. */
	fixed?: boolean;
	childList: BoardBlock[];
	/** A Chem block drawn in the graph: its structure's text when read or last written. */
	baseline?: string;
}

export interface BoardDrawing {
	kind: 'Board';
	/** The Board's own properties. */
	property: PropertyMap;
	blockList: BoardBlock[];
	graph: DrawGraph;
	nextId: number;
}

/** How big things are where the Board is drawn: 1em in px, and the Chem bond length. */
export interface BoardMetric {
	emPx: number;
	option: SceneOption;
}

/** px on the Board per bond length of the graph. */
export function boardScale(metric: BoardMetric): number {
	return unitOf(metric.option) * metric.emPx;
}

export function numberOf(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** A Chem block the graph holds (one structure); other Chem blocks (a whole chemfig scheme) stay blocks. */
export function isDrawnChem(block: { type: string; body: string }, option: SceneOption): boolean {
	return block.type === 'Chem' && isOneStructure(block.body, option);
}

/** How big a structure is drawn on its Board (`Scale`, around its middle): its bonds, letters, and lines alike. */
export function partScale(block: { property: PropertyMap } | undefined): number {
	const scale = numberOf(block?.property.get('Scale'));
	return scale > 0 ? scale : 1;
}

/** A structure as its own text has it: as big as if its `Scale` were 1. */
function ownSize(graph: DrawGraph, scale: number): DrawGraph {
	return scale === 1 ? graph : { ...graph, atomList: graph.atomList.map((atom) => ({ ...atom, x: atom.x / scale, y: atom.y / scale })) };
}

/** What a point of a structure's drawing (em, y up) is from the block's top left in px, its `Scale` and `Rotate` around the middle included. */
function placeIn(scene: Scene, metric: BoardMetric, scale: number, degree = 0): (x: number, y: number) => Point {
	const halfX = ((scene.box.maxX - scene.box.minX) * metric.emPx) / 2;
	const halfY = ((scene.box.maxY - scene.box.minY) * metric.emPx) / 2;
	const cos = Math.cos((degree * Math.PI) / 180) * scale;
	const sin = Math.sin((degree * Math.PI) / 180) * scale;
	return (x, y) => {
		const dx = (x - scene.box.minX) * metric.emPx - halfX;
		const dy = (scene.box.maxY - y) * metric.emPx - halfY;
		return { x: halfX + cos * dx - sin * dy, y: halfY + sin * dx + cos * dy };
	};
}

export function loadBoard(property: PropertyMap, itemList: readonly BoardItem[], metric: BoardMetric): BoardDrawing {
	const graph = emptyGraph();
	const scale = boardScale(metric);
	const unit = unitOf(metric.option);
	let nextId = 1;
	const read = (item: BoardItem): BoardBlock => {
		const block: BoardBlock = { id: nextId++, type: item.type, property: new Map(item.property), body: item.body, ...(item.id ? { blockId: item.id } : {}), ...(item.key ? { key: item.key } : {}), childList: item.childList.map(read) };
		if (isDrawnChem(item, metric.option)) {
			block.baseline = '';
			const { scene, part } = readStructure(item.body, metric.option);
			const placed = scene.moleculeList[0];
			if (item.body.trim() !== '' && placed && part) {
				const left = numberOf(block.property.get('X'));
				const top = numberOf(block.property.get('Y'));
				// atom i of the graph is atom i of the molecule the block draws
				const atomIndex = new Map(part.atomList.map((atom, index) => [atom.id, index]));
				const own = partScale(block);
				const degree = numberOf(block.property.get('Rotate'));
				const placeOf = placeIn(scene, metric, own, degree);
				addPart(graph, part, block.id, (atom) => {
					const drawn = placed.molecule.atomList[atomIndex.get(atom.id)!]!;
					const px = placeOf(drawn.x * unit + placed.dx, drawn.y * unit + placed.dy);
					return { x: (left + px.x) / scale, y: -(top + px.y) / scale };
				});
				block.baseline = writeStructure(ownSize(partGraph(graph, block.id), own));
				// turned by its header: the atoms are where that puts them, and its text says so once something changes
				if (degree !== 0) {
					block.property.delete('Rotate');
					block.baseline = '\u0001';
				}
			}
		}
		return block;
	};
	const blockList = itemList.map(read);
	return { kind: 'Board', property: new Map(property), blockList, graph, nextId };
}

export function cloneBoard(drawing: BoardDrawing): BoardDrawing {
	const copy = (block: BoardBlock): BoardBlock => ({ ...block, property: new Map(block.property), childList: block.childList.map(copy) });
	return { ...drawing, property: new Map(drawing.property), blockList: drawing.blockList.map(copy), graph: cloneGraph(drawing.graph) };
}

/** Atoms that bonds (drawn or invisible) hold together. */
function componentList(graph: DrawGraph): DrawAtom[][] {
	const parent = new Map(graph.atomList.map((atom) => [atom.id, atom.id]));
	const find = (id: number): number => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root)!;
		parent.set(id, root);
		return root;
	};
	for (const bond of graph.bondList) {
		if (!parent.has(bond.from) || !parent.has(bond.to)) continue;
		const a = find(bond.from);
		const b = find(bond.to);
		if (a !== b) parent.set(b, a);
	}
	const groupMap = new Map<number, DrawAtom[]>();
	for (const atom of graph.atomList) {
		const root = find(atom.id);
		groupMap.set(root, [...(groupMap.get(root) ?? []), atom]);
	}
	return [...groupMap.values()];
}

const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * After an edit: structures a bond joined become one, a fragment drawn on its own becomes a new
 * Chem block, an erased one goes, and each Chem block's text and X/Y follow its atoms.
 */
export function syncBoard(drawing: BoardDrawing, metric: BoardMetric): BoardDrawing {
	const { graph } = drawing;
	const scale = boardScale(metric);
	const unit = unitOf(metric.option);
	const chemIdSet = new Set(drawing.blockList.filter((block) => block.baseline !== undefined).map((block) => block.id));
	let nextId = drawing.nextId;
	const newIdList: number[] = [];
	for (const atomList of componentList(graph)) {
		const partList = atomList.flatMap((atom) => (atom.part !== undefined && chemIdSet.has(atom.part) ? [atom.part] : []));
		let part: number;
		if (partList.length > 0) part = Math.min(...partList);
		else {
			part = nextId++;
			newIdList.push(part);
		}
		for (const atom of atomList) atom.part = part;
	}
	const place = (block: BoardBlock): BoardBlock | undefined => {
		const atomList = graph.atomList.filter((atom) => atom.part === block.id);
		// a Chem block that never had atoms (empty, or text that doesn't read) stays; one whose atoms were all erased goes
		if (atomList.length === 0) return block.baseline === '' ? block : undefined;
		const own = partScale(block);
		const text = writeStructure(ownSize(partGraph(graph, block.id), own));
		const body = text === block.baseline ? block.body : text;
		const { scene } = readStructure(body, metric.option);
		const placed = scene.moleculeList[0];
		const property = new Map(block.property);
		if (placed && placed.molecule.atomList.length === atomList.length) {
			// the block's top left, so that its drawing's atoms land where the graph has them
			const placeOf = placeIn(scene, metric, own);
			const drawn = centroid(placed.molecule.atomList.map((atom) => placeOf(atom.x * unit + placed.dx, atom.y * unit + placed.dy)));
			const here = centroid(atomList.map((atom) => ({ x: atom.x * scale, y: -atom.y * scale })));
			const x = round(here.x - drawn.x);
			const y = round(here.y - drawn.y);
			if (!property.has('X') || Math.abs(x - numberOf(property.get('X'))) > 0.05) property.set('X', x);
			if (!property.has('Y') || Math.abs(y - numberOf(property.get('Y'))) > 0.05) property.set('Y', y);
		}
		return { ...block, property, body, baseline: text };
	};
	const blockList = drawing.blockList.flatMap((block) => (block.baseline === undefined ? [block] : (place(block) ?? [])));
	for (const id of newIdList) {
		const block = place({ id, type: 'Chem', property: new Map(), body: '', childList: [], baseline: '\u0000' });
		if (block) blockList.push(block);
	}
	return { ...drawing, blockList, nextId };
}

/** A block of the tool as a block of the note. */
export function toNode(block: BoardBlock): BlockNode {
	const property = new Map(block.property);
	for (const key of ['X', 'Y', 'Length']) if (typeof property.get(key) === 'number') property.set(key, round(numberOf(property.get(key))));
	const childList = block.childList.map(toNode);
	const id = block.blockId;
	if (block.type === 'Text') return createTextNode(block.body, { property, childList, ...(id ? { id } : {}) });
	return createBlockNode(block.type, { property, body: block.body, childList, content: defaultItemTypeSet.has(block.type) ? 'Item' : 'Raw', ...(id ? { id } : {}) });
}

/**
 * A structure turned, scaled, or moved as a whole on its Board (the matrix in the Board's px): its text and place then.
 * Turning rewrites its angles, so letters stay upright; scaling is its `Scale`.
 */
export function transformStructure(item: BoardItem, matrix: { a: number; b: number; c: number; d: number; e: number; f: number }, metric: BoardMetric): { property: PropertyMap; body: string } | undefined {
	const drawing = loadBoard(new Map(), [item], metric);
	const [block] = drawing.blockList;
	if (!block || block.baseline === undefined || drawing.graph.atomList.length === 0) return undefined;
	const scale = boardScale(metric);
	for (const atom of drawing.graph.atomList) {
		const x = atom.x * scale;
		const y = -atom.y * scale;
		atom.x = (matrix.a * x + matrix.c * y + matrix.e) / scale;
		atom.y = -(matrix.b * x + matrix.d * y + matrix.f) / scale;
	}
	const next = Math.round(partScale(block) * Math.hypot(matrix.a, matrix.b) * 1000) / 1000;
	if (Math.abs(next - 1) < 0.005) block.property.delete('Scale');
	else block.property.set('Scale', next);
	const [done] = syncBoard(drawing, metric).blockList;
	return done && { property: done.property, body: done.body };
}

/** The Board as OI text. */
export function writeBoard(drawing: BoardDrawing): string {
	const node = createBlockNode('Board', { property: drawing.property, content: 'Item', childList: drawing.blockList.map(toNode) });
	// new nodes start at level 0; the Board's blocks are one level in
	relevel(node, 0);
	return serializeNode(node).join('\n');
}

/** A note's block as the tool reads it. */
export function boardItemOf(node: BlockNode): BoardItem {
	return { type: node.type, property: node.property, body: node.body, ...(node.id ? { id: node.id } : {}), ...(node.key ? { key: node.key } : {}), childList: node.childList.map(boardItemOf) };
}

/** A lone structure as a drawing of a Board: another structure, an arrow, or words beside it make it one. */
export function oneStructureItem(body: string, property: PropertyMap): BoardItem[] {
	return body.trim() === '' ? [] : [{ type: 'Chem', property: new Map<string, PropertyValue>([...property, ['X', 0], ['Y', 0]]), body, childList: [] }];
}
export const oneStructureBoard = (body: string, property: PropertyMap, metric: BoardMetric): BoardDrawing => loadBoard(new Map(), oneStructureItem(body, property), metric);

/** The text of a drawing that is one structure, as it was put there (no turn, no size of its own), or nothing yet. */
export function oneStructureOf(drawing: BoardDrawing): string | undefined {
	if (drawing.blockList.length === 0) return '';
	const only = drawing.blockList.length === 1 ? drawing.blockList[0]! : undefined;
	if (only?.type !== 'Chem' || only.baseline === undefined || only.property.has('Rotate') || only.property.has('Scale')) return undefined;
	return only.body;
}

/** Reads a Board back from its OI text (typed in the tool); undefined when it isn't one Board. */
export function readBoardText(text: string, metric: BoardMetric): BoardDrawing | undefined {
	const note = parseNote(text);
	const board = note.itemList.find((node) => node.type === 'Board');
	if (!board) return undefined;
	return loadBoard(board.property, board.childList.map(boardItemOf), metric);
}
