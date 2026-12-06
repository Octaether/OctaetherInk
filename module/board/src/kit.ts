// The tools on the Board's bar, and who brings them. There is one bar for every Board: a Board block, a note in pages,
// a canvas. Its first row never changes: Select, Text, Shape, Arrow, and Insert are the Board's
// own; a module adds a kit (Ink its pens, Chem its drawing). Its second row holds the options of the tool picked, and
// only those. Small: the bar itself (tool.ts) and a kit's code load when a tool is first used.

import type { BlockNode } from '@octaether/core-format';
import { type HostContext, type PageView, lazyCode, t } from '@octaether/core-sdk';
import type { Point } from './arrow';
import type { BarColor } from './color';

/** A button on the bar's first row. */
export interface BoardTool {
	name: string;
	/** In English; `t` translates it. */
	title: string;
	icon: string;
	/** The command that picks it (its key is shown with the title). */
	command?: string;
}

/** What a kit's code gets from the bar. */
export interface BoardToolHost {
	host: HostContext;
	/** The note on screen, when tools work on it. */
	page(): PageView | undefined;
	/** The Board's area to draw on: the one picked or opened, or the one in view; on a note that is a Board, the note. */
	board(): HTMLElement | undefined;
	/** The tool picked. */
	tool(): string;
	choose(name: string): void;
	/** Draws the bar again (an option changed). */
	draw(): void;
	/** Nothing is picked any more; the box around it goes. */
	clearSelection(): void;
	/** The box around what is picked is placed again (it moved or changed). */
	placeSelection(): void;
	/** The Board being worked on: it holds still, with room around to draw on, until the tools go. */
	open(area: HTMLElement): void;
	/** Colors for a row of options: the theme's, or a palette of yours (color.ts). */
	color: BarColor;
}

/** A part of a block that is picked by itself: a stroke of an Ink block (its line). */
export type PartMap = Map<string, Set<number>>;

/** A move, a turn, and a scale on screen: x' = a x + c y + e, y' = b x + d y + f. */
export interface Matrix {
	a: number;
	b: number;
	c: number;
	d: number;
	e: number;
	f: number;
}

/** Blocks whose parts are picked one by one. */
export interface BoardPart {
	/** Block types it looks after. */
	type: string;
	/** The part under a point on screen. */
	at(page: PageView, point: Point): { key: string; part: number } | undefined;
	/** The parts inside a shape drawn on screen. */
	inside(page: PageView, polygon: readonly Point[]): PartMap;
	/** How many parts a block has (all of them picked: the block itself moves). */
	count(page: PageView, key: string): number;
	/** What draws a part. */
	elementList(page: PageView, partMap: PartMap): Element[];
	/** Begins a move, turn, or scale: a copy that follows the pointer, and what writes it. */
	transform(page: PageView, partMap: PartMap): { show(matrix: Matrix): void; end(matrix: Matrix | undefined): void };
	remove(page: PageView, partMap: PartMap): void;
	/** A copy of them as blocks' source, each with its place. */
	source(page: PageView, partMap: PartMap): string[];
	/** Their buttons on the second row (HTML), and a press on one. */
	optionHtml(page: PageView, partMap: PartMap): string;
	option(page: PageView, partMap: PartMap, button: HTMLElement): void;
}

export interface BoardKitCode {
	/** The second row for its tool: HTML (buttons with `data-…` of its own). */
	optionHtml(tool: string): string;
	/** Or an element of its own there, with its own listeners (Chem's tools). */
	optionElement?(tool: string): HTMLElement | undefined;
	/** One of its buttons was pressed; `color` '': the color in use was taken away, its first one is back. */
	option(tool: string, button: HTMLElement, color?: string): void;
	/** A press on the page with its tool (or the pen's eraser end, or its side button): true when it takes it; moves and the end come to it then. */
	down(event: PointerEvent, page: PageView, tool: string): boolean;
	move(event: PointerEvent): void;
	/** The end of it; `canceled`: what was begun is dropped. */
	up(event: PointerEvent | undefined, canceled: boolean): void;
	/** What was begun is dropped (a second finger came down). */
	cancel?(): void;
	/** A key while its tool is picked: true when taken. */
	key?(event: KeyboardEvent): boolean;
	/** A block is to be edited (pressed again once picked): true when the kit does it. */
	edit?(page: PageView, key: string, at: Point | undefined): boolean;
	/** The eraser pressed on a block of its kind (`editList`): true when it erased the part there (a structure's atom or bond). */
	erase?(event: PointerEvent, page: PageView): boolean;
	/** A block of its kind (`editList`) was turned or scaled on its Board (the matrix in the Board's px): true when the kit wrote it. */
	transform?(page: PageView, key: string, matrix: Matrix): boolean;
	/** The tool changed, or the page did (undefined: none of its tools is picked, or the bar is away). */
	tool?(tool: string | undefined): void;
	part?: BoardPart;
}

export interface BoardKit {
	name: string;
	/** Where its buttons go among the others (Ink 10, the Board's own 20, Chem 30). */
	order: number;
	toolList: readonly BoardTool[];
	/** Its code loads as soon as the bar shows (it picks strokes), not with its first tool. */
	early?: boolean;
	/** Block types whose editing it takes over (a structure is drawn where it is). */
	editList?: readonly string[];
	/** A window to work in on a Board that holds only its kind of things: a button of its own beside *Edit board*. */
	window?: {
		/** In English, as `explain`; `t` translates them. */
		title: string;
		explain: string;
		when(childList: readonly BlockNode[]): boolean;
		open(host: HostContext, key: string): void;
	};
	/** Whether it is offered now (a feature of its module is on). */
	when?(): boolean;
	load(): Promise<(tool: BoardToolHost) => BoardKitCode>;
}

const kitMap = new Map<string, BoardKit>();
const listenerSet = new Set<() => void>();

/** Adds a module's tools to the bar; what it returns takes them away (the module was turned off). */
export function registerBoardKit(kit: BoardKit): () => void {
	kitMap.set(kit.name, kit);
	for (const listener of listenerSet) listener();
	return () => {
		if (kitMap.get(kit.name) === kit) kitMap.delete(kit.name);
		for (const listener of listenerSet) listener();
	};
}

export const boardKitList = (): BoardKit[] => [...kitMap.values()].filter((kit) => kit.when?.() !== false).sort((a, b) => a.order - b.order);

export function onBoardKit(listener: () => void): () => void {
	listenerSet.add(listener);
	return () => listenerSet.delete(listener);
}

const toolCode = lazyCode(() => import('./tool'));
let toolHost: HostContext | undefined;

export const boardHost = (): HostContext | undefined => toolHost;

/** The app's context, once the module is on (undefined: off again). */
export function useBoardTool(host: HostContext | undefined): void {
	if (!host) toolCode.now()?.toolBar()?.show(false);
	toolHost = host;
}

/**
 * Shows the bar (with a tool picked, when named), or with `toggle` puts it away, whatever tool is in use (on a note that
 * is a Board, where the bar stays, it goes back to Select once that tool is the one in use). `key`: the Board it was
 * opened from.
 */
export function openBoardTool(tool?: string, toggle = false, key?: string): void {
	const host = toolHost;
	if (!host) return;
	void toolCode.load().then((module) => {
		const bar = module.toolBar(host)!;
		if (toggle && bar.shown() && (!bar.fixed() || tool === undefined || bar.tool() === tool)) bar.leave();
		else bar.show(true, tool, key);
	});
}

const setupCode = lazyCode(() => import('./setup'));

/** The button on a Board (null: the note itself) that opens its Page setup. */
export function setupButton(key: string | null): HTMLButtonElement {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'oi-board-setup';
	button.dataset.oiInteractive = '';
	button.dataset.oiToolUi = '';
	button.title = t('Its paper, colors, size, template');
	button.setAttribute('aria-label', button.title);
	button.innerHTML = `<svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2.5h7l3.5 3.5v9.5H4z"/><path d="M11 2.5V6h3.5M6.5 9.5h5M6.5 12.5h5"/></svg><span>${t('Page setup')}</span>`;
	button.addEventListener('click', () => {
		const host = toolHost;
		if (host) void setupCode.load().then((module) => module.openSetup(host, key));
	});
	return button;
}

/** Puts blocks (OI text; none: text to type) on the Board under a point on screen, or in the middle of the one in view. */
export function insertOnBoard(source: string, at?: Point): void {
	const host = toolHost;
	if (host) void toolCode.load().then((module) => module.toolBar(host)!.insert(source, at));
}

/** The page on screen changed: the bar comes with a note that is a Board (its code loads then), and goes without one. */
export function boardPageChanged(isBoard: boolean): void {
	const host = toolHost;
	if (!host) return;
	if (isBoard) void toolCode.load().then((module) => module.toolBar(host)!.pageChanged());
	else toolCode.now()?.toolBar()?.pageChanged();
}
