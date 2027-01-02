// The bar of tools for every Board: a Board block, a note in pages, a canvas. Its first row never changes (kit.ts says
// who brings what); its second row holds what the tool picked, or what is picked with Select, can be. On a note that is
// a Board the bar is always there; elsewhere the pen button or a Board's own *Edit board* brings it.
//
//   Select       a click picks a block, or a stroke; a drag moves it; a second click types in it, or goes into it (a
//                table, a plot); a drag on empty space picks what it covers (a lasso, when that is chosen); a
//                double-click on empty space is text. Shift adds. The box turns and scales; a shape and text change
//                their size; a dot on a side pulls out an arrow to another block, or to a new one.
//   Text, Shape, Arrow   a click or a drag puts one there; Shape and Arrow stay, for the next one
//   with any of them, Alt + drag moves what is under the pointer, and the tool stays; two fingers tapped take a step
//   back (twice, or three fingers: forward again)
//   Insert       any other block, from the list that \`/\` opens
//
// What moves goes along: a copy of strokes, the blocks themselves with the arrows that end at them, and lines where
// edges and middles meet. Text let go near an arrow goes along it. Ctrl held: exactly where you let go.

import { type ColorPicker, type CommandAccess, colorPickerExtension, type HotkeyLookup, type PageAccess, type PageView, type HostContext, commandExtension, escapeHtml, hotkeyExtension, installStyle, pageExtension, readStoredJson, storageOf, t, tr } from '@octaether/core-sdk';
import { type LabelSide, type Point, arrowCurve, arrowHandle, arrowLabelPlace, arrowMarkup, bezierPoint, readTip } from './arrow';
import { arrowAt, boardLayoutEvent, drawnArrowList, isDiagramArrow, paperLineList, settleLabel } from './board';
import { anchorAt, floatNear } from './bound';
import { canvasMoveEvent, canvasOf, canvasViewEvent } from './canvas';
import {
	type ArrowGoal,
	type HeldBlock,
	apply,
	attachText,
	detachText,
	header,
	identity,
	isMove,
	makeFloat,
	matrixOf,
	numberOf,
	partOf,
	placeArrowBlock,
	placeOnBoard,
	placeText,
	removeBlock,
	round,
	setArrowEnd,
	setOrder,
	sourceOfBlock,
	startWidth,
	transformBlock,
} from './change';
import { barColor, cssColorOf, markStrip, swatchStyle } from './color';
import { elbowLabelPlace, elbowMarkup, routeElbow, shapeMarkup, spotPoint } from './diagram';
import { type DockSide, dockStyle, dockOf, dragDock, gripHtml, placeDock } from './dock';
import { hintStyle, toolHint } from './hint';
import { boardHost, type BoardKit, type BoardKitCode, type BoardTool, type BoardToolHost, type Matrix, type PartMap, boardKitList, onBoardKit } from './kit';
import { setOpen } from './open';
import { openCode } from './board';
import { type BoardSpot, isBoardNote, newLines, pageOf, spotOf } from './paper';
import { type Box, type ShapeKind, type Side, edgeToward, placedOutline, radiusOf, readShapeKind, readSpot, shapeKindList, sideNormal, sidePoint } from './shape';
import { arrowIcon, backIcon, deleteIcon, duplicateIcon, frontIcon, insertIcon, lassoIcon, marqueeIcon, menuIcon, redoIcon, selectIcon, shapeIcon, svg, textIcon, turnIcon, undoIcon, closeIcon } from './tool-icon';
import { pressSelector, toolStyle } from './tool-style';

export * from './change';
export { cssColorOf } from './color';
export * from './relayout';
export { canvasMoveEvent, canvasOf, canvasViewEvent } from './canvas';
export type { BoardSpot } from './paper';
export { spotOf } from './paper';
export { svg } from './tool-icon';
export { pressSelector } from './tool-style';

const alignList = ['Left', 'Center', 'Right'] as const;
const placeList = ['Top', 'Middle', 'Bottom'] as const;
type TextAlign = (typeof alignList)[number];
type TextPlace = (typeof placeList)[number];
type Route = 'Straight' | 'Curved' | 'Elbow' | 'Sharp';

interface ToolState {
	tool: string;
	lasso: boolean;
	shape: { kind: ShapeKind; radius: number | 'Full' | undefined; fill: string; outline: boolean; align: TextAlign; place: TextPlace };
	arrow: { route: Route; head: 'End' | 'Both' | 'None'; tip: 'Filled' | 'Open'; dash: 'Solid' | 'Dashed' | 'Dotted'; color: string };
}

const stateKey = 'OctaetherInk.Board.Tool';
const defaultState = (): ToolState => ({ tool: 'Select', lasso: false, shape: { kind: 'Box', radius: undefined, fill: '', outline: false, align: 'Center', place: 'Middle' }, arrow: { route: 'Straight', head: 'End', tip: 'Filled', dash: 'Solid', color: '' } });

export interface ToolBar {
	shown(): boolean;
	/** On a note that is a Board: the bar is always there. */
	fixed(): boolean;
	tool(): string;
	/** Shows the bar (with a tool) or puts it away. */
	show(on: boolean, tool?: string, key?: string): void;
	/** The pen button again: the bar goes; on a note that is a Board it stays, back at Select. */
	leave(): void;
	/** Puts blocks (OI text; none: text to type) on the Board at a point on screen, or in the middle of what is seen of it. */
	insert(source: string, at?: Point): void;
	pageChanged(): void;
}

let current: ToolBar | undefined;

/** The one bar of the app (made with a context the first time). */
export function toolBar(host?: HostContext): ToolBar | undefined {
	return (current ??= host ? createToolBar(host) : undefined);
}

type Hit = { key: string; part?: number };

/** A place over a document's page: a Board bound to the block there (`begin` makes it when there is none yet). */
interface Over {
	spot: BoardSpot;
	begin(): string;
}

type Gesture =
	| { kind: 'Kit'; pointerId: number; code: BoardKitCode }
	/** `quick`: Alt held with another tool; nothing stays picked after it. */
	| { kind: 'Press'; pointerId: number; start: Point; hit: Hit; was: boolean; add: boolean; touch: boolean; quick: boolean }
	| { kind: 'Tap'; pointerId: number; start: Point; hit: Hit | undefined; area: HTMLElement | undefined }
	| { kind: 'Marquee'; pointerId: number; area: HTMLElement | undefined; pointList: Point[]; lasso: boolean; add: boolean; kept: { blockSet: Set<string>; partMap: PartMap } }
	| { kind: 'Transform'; pointerId: number; handle: string; quick: boolean; start: Point; rect: DOMRect; pick: PickBox; matrix: Matrix; heldList: HeldBlock[]; partList: ReturnType<NonNullable<BoardKitCode['part']>['transform']>[]; areaSet: Set<HTMLElement>; other: DOMRect[]; text?: { key: string; arrow?: { key: string; at: number; side: LabelSide } } }
	| { kind: 'Resize'; pointerId: number; handle: string; start: Point; held: HeldBlock; width: number; height: number; next: { x: number; y: number; width: number; height: number } }
	| { kind: 'Radius'; pointerId: number; start: Point; held: HeldBlock; width: number; height: number; from: number; radius: number | 'Full' }
	| { kind: 'Draw'; pointerId: number; tool: 'Shape' | 'Arrow'; start: Point; now: Point; from: ArrowGoal | undefined; spot: BoardSpot | undefined; page: PageView; hit: Hit | undefined; over?: Over; anywhere?: boolean }
	| { kind: 'Connect'; pointerId: number; from: { key: string; side: Side }; spot: BoardSpot; start: Point; now: Point; anywhere?: boolean }
	| { kind: 'End'; pointerId: number; key: string; name: 'From' | 'To'; spot: BoardSpot; fixed: Point; now: Point; moved: boolean; anywhere?: boolean }
	/** `off`: from its dot to the arrow's middle (on a short arrow the dot is beside it). */
	| { kind: 'Bend'; pointerId: number; key: string; spot: BoardSpot; curve: number | undefined; off: Point };

/** The box around what is picked, on screen: turned with a block that is. */
interface PickBox {
	center: Point;
	width: number;
	height: number;
	degree: number;
}

const typingIn = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function createToolBar(host: HostContext): ToolBar {
	installStyle('board-tool', toolStyle + swatchStyle + dockStyle + hintStyle);
	// (here already: a Board in use is laid out with it)
	void openCode.load();
	const storage = storageOf(host);
	const stored = readStoredJson<Partial<ToolState>>(storage, stateKey, {});
	const state: ToolState = { ...defaultState(), ...stored, tool: 'Select' };
	state.shape = { ...defaultState().shape, ...state.shape, kind: readShapeKind(state.shape.kind) };
	state.arrow = { ...defaultState().arrow, ...state.arrow };
	if (state.arrow.dash !== 'Dashed' && state.arrow.dash !== 'Dotted') state.arrow.dash = 'Solid';
	/** The side of the page the bar is at. */
	const dockNow = (): DockSide => dockOf(host.setting('Board.Bar'));
	const save = (): void => void storage.write(stateKey, JSON.stringify(state));
	const access = (): PageAccess | undefined => host.extension<PageAccess>(pageExtension);
	const root = document.documentElement;

	/** Asked for with the pen button or *Edit board* (a note that is a Board always has it). */
	let wanted = false;
	let on = false;
	let gesture: Gesture | undefined;
	let swallowClick = false;
	let blockSet = new Set<string>();
	let partMap: PartMap = new Map();
	let entered: HTMLElement | undefined;
	/** Where the pointer was last on the page: what \`/\` and a paste go to. */
	let last: Point | undefined;
	let noteStop: (() => void) | undefined;
	let noteNow: object | undefined;

	const page = (): PageView | undefined => access()?.current();
	/** The window the page scrolls in: the space beside its column is to draw on too. */
	const windowOf = (view: PageView): HTMLElement => view.pageElement.closest<HTMLElement>('.view-content') ?? view.pageElement;

	/** The Board block in use: it holds still, with some room around, until the tools go or another is used (open.ts). */
	let openedArea: HTMLElement | undefined;
	const openArea = (area: HTMLElement | undefined): void => {
		const view = page();
		const next = area && view && area !== view.noteElement && area.classList.contains('oi-board-area') ? area : undefined;
		if (next === openedArea) return;
		if (openedArea) setOpen(openedArea, false);
		openedArea = next;
		if (next) setOpen(next, true);
		requestAnimationFrame(() => placeSelection());
	};

	// ------------------------------------------------------------ the page and its Boards

	const isBoardPage = (view: PageView): boolean => isBoardNote(view.note);
	const frameOf = (view: PageView, key: string): HTMLElement | undefined => view.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"]`) ?? undefined;
	const keyOfArea = (view: PageView, area: HTMLElement): string | null => (area === view.noteElement ? null : (area.closest<HTMLElement>('.oi-frame')?.dataset.oiKey ?? null));
	const spotAt = (view: PageView, area: HTMLElement, point: Point): BoardSpot => spotOf(area, keyOfArea(view, area), point);

	/** The Board a press is on: the outermost one, or one gone into. On a note that is a Board, the whole page is it. */
	const areaAt = (view: PageView, target: Element | null): HTMLElement | undefined => {
		const list: HTMLElement[] = [];
		for (let area = target?.closest<HTMLElement>('.oi-board-area'); area && view.noteElement.contains(area); area = area.parentElement?.closest<HTMLElement>('.oi-board-area')) list.unshift(area);
		let found = list[0];
		for (const area of list.slice(1)) {
			if (!entered || !(entered === area.closest('.oi-frame') || entered.contains(area))) break;
			found = area;
		}
		return found ?? (isBoardPage(view) && view.noteElement.classList.contains('oi-board-area') ? view.noteElement : undefined);
	};

	/** The block of an area an element is in; text along an arrow is picked by itself. */
	const childAt = (area: HTMLElement, target: Element | null): HTMLElement | undefined => {
		let frame = target?.closest<HTMLElement>('.oi-frame') ?? null;
		let label: HTMLElement | undefined;
		while (frame && frame.parentElement !== area) {
			label = frame;
			frame = frame.parentElement?.closest<HTMLElement>('.oi-frame') ?? null;
		}
		if (!frame || !area.contains(frame)) return undefined;
		return frame.dataset.oiType === 'Arrow' && label ? label : frame;
	};

	/** The Board area a picked block is on (text along an arrow: its arrow's). */
	const areaOf = (frame: HTMLElement): HTMLElement | undefined => frame.parentElement?.closest<HTMLElement>('.oi-board-area') ?? undefined;

	// ------------------------------------------------------------ kits

	const codeMap = new Map<BoardKit, BoardKitCode>();
	const loadingMap = new Map<BoardKit, Promise<BoardKitCode>>();
	const toolHost: BoardToolHost = {
		host,
		page,
		board: () => {
			const view = page();
			return view && areaInView(view);
		},
		tool: () => state.tool,
		choose: (name) => choose(name),
		draw: () => drawBar(),
		clearSelection: () => clearSelection(),
		placeSelection: () => placeSelection(),
		open: (area) => openArea(area),
		color: {
			list: (...given) => color.list(...given),
			html: (...given) => color.html(...given),
			ask: (...given) => color.ask(...given),
		},
	};
	const loadKit = (kit: BoardKit): Promise<BoardKitCode> => {
		let loading = loadingMap.get(kit);
		if (!loading) {
			loading = kit.load().then((make) => {
				const code = make(toolHost);
				codeMap.set(kit, code);
				if (on) drawBar();
				return code;
			});
			loadingMap.set(kit, loading);
		}
		return loading;
	};
	const kitOfTool = (name: string): BoardKit | undefined => boardKitList().find((kit) => kit.toolList.some((tool) => tool.name === name));
	const partCodeList = (): NonNullable<BoardKitCode['part']>[] => boardKitList().map((kit) => codeMap.get(kit)?.part).filter((part) => part !== undefined);
	const partOfType = (type: string | undefined): NonNullable<BoardKitCode['part']> | undefined => partCodeList().find((part) => part.type === type);

	// ------------------------------------------------------------ the bar

	const bar = document.createElement('div');
	bar.className = 'oi-tool-bar';
	bar.dataset.oiToolUi = '';
	bar.dataset.oiKeepEditor = '';
	bar.hidden = true;
	const optionRow = document.createElement('div');
	optionRow.className = 'oi-tool-option';
	optionRow.setAttribute('role', 'toolbar');
	const toolRow = document.createElement('div');
	toolRow.className = 'oi-tool-row';
	toolRow.setAttribute('role', 'toolbar');
	toolRow.setAttribute('aria-label', t('Board tools'));
	bar.append(optionRow, toolRow);

	const ownBefore: readonly BoardTool[] = [{ name: 'Select', title: t('Select'), icon: selectIcon, command: 'Board.Tool.Select' }];
	const ownAfter: readonly BoardTool[] = [
		{ name: 'Text', title: t('Text'), icon: textIcon, command: 'Board.Tool.Text' },
		{ name: 'Shape', title: t('Shape'), icon: shapeIcon, command: 'Board.Tool.Shape' },
		{ name: 'Arrow', title: t('Arrow'), icon: arrowIcon, command: 'Board.Tool.Arrow' },
	];

	const keyText = (command: string | undefined): string => {
		const text = command ? (host.extension<HotkeyLookup>(hotkeyExtension)?.keyText(command) ?? '') : '';
		return text ? ` (${text})` : '';
	};
	/** One button of the bar: `data` is its attribute. */
	const button = (data: string, title: string, inner: string, pressed?: boolean, extra = ''): string => {
		const label = escapeHtml(title);
		return `<button type="button" ${data}${pressed === undefined ? '' : ` aria-pressed="${pressed}"`} title="${label}" aria-label="${label}"${extra}>${inner}</button>`;
	};
	const gap = '<span class="oi-tool-gap"></span>';
	/** Where a menu from a button of the bar opens: away from the side the bar is at. */
	const menuPoint = (near: DOMRect): Point => (dockNow() === 'Top' ? { x: near.left, y: near.bottom + 6 } : dockNow() === 'Left' ? { x: near.right + 10, y: near.top } : dockNow() === 'Right' ? { x: near.left - 260, y: near.top } : { x: near.left, y: near.top - 6 });
	const color = barColor(host, () => page()?.noteElement, () => drawBar(), (pressed) => menuPoint(pressed.getBoundingClientRect()));
	/** For shapes, arrows, and text: '' is the theme's own for them, then the pens' colors. */
	const swatchList = (data: string, picked: string | undefined): string => color.html(data, ['', ...color.list('Pen').filter((item) => item !== 'Text')], picked, 'Pen');
	const shapeGlyph = (kind: ShapeKind): string => {
		const low = kind === 'Box' || kind === 'Parallelogram';
		return svg(shapeMarkup(kind, kind === 'Diamond' || kind === 'Triangle' ? 16 : 17, low ? 11 : 14, 2, 1.5), 18, low ? 'translate(0.5 3.5)' : 'translate(0.5 2)');
	};
	const routeGlyph: Readonly<Record<Route, string>> = { Straight: svg('<path d="M3 15L15 3"/>'), Curved: svg('<path d="M3 15C3 8 7 4.5 15 4.5"/>'), Elbow: svg('<path d="M3 14h3.5a2.5 2.5 0 002.5-2.5v-5A2.5 2.5 0 0111.5 4H15"/>'), Sharp: svg('<path d="M3 14h6V4h6" stroke-linejoin="miter"/>') };
	const vee = (x: number, way: 1 | -1): string => `<path d="M${x - 4.5 * way} 5.2L${x} 9l${-4.5 * way} 3.8"/>`;
	/** Heads as they are drawn: filled, or two lines. */
	const headGlyph = (head: ToolState['arrow']['head'], tip: ToolState['arrow']['tip']): string => {
		const one = tip === 'Open' ? vee : (x: number, way: 1 | -1): string => `<polygon points="${x},9 ${x - 6.5 * way},5.6 ${x - 5.2 * way},9 ${x - 6.5 * way},12.4" fill="currentColor" stroke="none"/>`;
		const inset = tip === 'Open' ? 0 : 4;
		return svg(head === 'None' ? '<path d="M2 9h14"/>' : head === 'End' ? `<path d="M2 9h${14 - inset}"/>${one(16, 1)}` : `<path d="M${2 + inset} 9h${14 - 2 * inset}"/>${one(16, 1)}${one(2, -1)}`);
	};
	const dashGlyph = { Solid: svg('<path d="M2 9h14"/>'), Dashed: svg('<path d="M2 9h3M7.5 9h3M13 9h3"/>'), Dotted: svg('<path d="M3 9v.01M7 9v.01M11 9v.01M15 9v.01" stroke-width="2.2"/>') } as const;
	const dashTitle = { Solid: 'A full line', Dashed: 'Dashed', Dotted: 'Dotted line' } as const;
	const headTitle = { End: 'An arrowhead at the end', Both: 'An arrowhead at both ends', None: 'No arrowhead' } as const;
	const tipTitle = { Filled: 'Filled arrowheads', Open: 'Open arrowheads' } as const;
	const routeTitle = { Straight: 'Straight', Curved: 'Curved', Elbow: 'In right angles, its corners rounded', Sharp: 'In right angles' } as const;

	const arrowOption = (look: ToolState['arrow']): string =>
		(['Straight', 'Curved', 'Elbow', 'Sharp'] as const).map((route) => button(`data-route="${route}"`, t(routeTitle[route]) + keyText(`Board.Arrow.${route}`), routeGlyph[route], look.route === route)).join('') +
		gap +
		(['End', 'Both', 'None'] as const).map((head) => button(`data-head="${head}"`, t(headTitle[head]) + keyText(`Board.Arrow.Head.${head}`), headGlyph(head, look.tip), look.head === head)).join('') +
		gap +
		(['Filled', 'Open'] as const).map((tip) => button(`data-tip="${tip}"`, t(tipTitle[tip]), svg(tip === 'Open' ? '<path d="M6 4l6.5 5L6 14"/>' : '<polygon points="13.5,9 4.5,4 6.6,9 4.5,14" fill="currentColor" stroke="none"/>'), look.tip === tip)).join('') +
		gap +
		(['Solid', 'Dashed', 'Dotted'] as const).map((dash) => button(`data-dash="${dash}"`, t(dashTitle[dash]), dashGlyph[dash], look.dash === dash)).join('') +
		gap +
		swatchList('color', look.color);
	const shapeOption = (look: ToolState['shape']): string =>
		shapeKindList.map((item) => button(`data-kind="${item.kind}"`, t(item.title) + keyText(`Board.Shape.${item.kind}`), shapeGlyph(item.kind), look.kind === item.kind)).join('') +
		gap +
		swatchList('color', look.fill) +
		button('data-outline', t('Only its edge'), svg('<rect x="3" y="4" width="12" height="10" rx="1.5" stroke-dasharray="2 2"/>'), look.outline) +
		gap +
		button(`data-align="${nextOf(alignList, look.align)}"`, t(alignTitle[look.align]), svg(`<path d="M3 4.5h12M${look.align === 'Left' ? 3 : look.align === 'Right' ? 8 : 5.5} 9h7M3 13.5h12"/>`)) +
		button(`data-place="${nextOf(placeList, look.place)}"`, t(placeTitle[look.place]), svg(`<rect x="3" y="2.5" width="12" height="13" rx="1.5"/><path d="M6 ${look.place === 'Top' ? 6 : look.place === 'Bottom' ? 12 : 9}h6"/>`));
	const nextOf = <T>(list: readonly T[], now: T): T => list[(list.indexOf(now) + 1) % list.length]!;
	const alignTitle: Readonly<Record<TextAlign, string>> = { Left: 'Words at the left', Center: 'Words in the middle', Right: 'Words at the right' };
	const placeTitle: Readonly<Record<TextPlace, string>> = { Top: 'Words at the top', Middle: 'Words half way down', Bottom: 'Words at the bottom' };

	/** How a shape or an arrow in the note looks, as the options show it. */
	const lookOfArrow = (view: PageView, key: string): ToolState['arrow'] => {
		const property = view.note.get(key)!.property;
		const curve = property.get('Curve');
		const named = typeof property.get('From') === 'string' && typeof property.get('To') === 'string';
		return {
			route: property.get('Route') === 'Elbow' ? (property.get('Radius') === 0 ? 'Sharp' : 'Elbow') : curve === 0 || (curve === undefined && !named) ? 'Straight' : 'Curved',
			head: property.get('Kind') === 'Line' ? 'None' : property.get('Head') === 'Both' ? 'Both' : 'End',
			tip: readTip(property.get('Tip')),
			dash: property.get('Dash') === 'Dashed' ? 'Dashed' : property.get('Dash') === 'Dotted' ? 'Dotted' : 'Solid',
			color: String(property.get('Color') ?? ''),
		};
	};
	const lookOfShape = (view: PageView, key: string): ToolState['shape'] => {
		const property = view.note.get(key)!.property;
		const outline = property.get('Fill') === 'None';
		const radius = property.get('Radius');
		return { kind: readShapeKind(property.get('Kind')), radius: radius === 'Full' || typeof radius === 'number' ? radius : undefined, fill: String((outline ? property.get('Line') : property.get('Fill')) ?? ''), outline, align: alignList.find((item) => item === property.get('TextAlign')) ?? 'Center', place: placeList.find((item) => item === property.get('TextPlace')) ?? 'Middle' };
	};

	/** What is picked: its own options, then what anything can do. */
	const selectionOption = (view: PageView): string => {
		const keyList = [...blockSet].filter((key) => view.note.get(key));
		const typeSet = new Set(keyList.map((key) => view.note.get(key)!.type));
		let html = '';
		const only = typeSet.size === 1 && partMap.size === 0 ? [...typeSet][0] : undefined;
		if (only === 'Shape') html += shapeOption(lookOfShape(view, keyList[0]!)) + gap;
		else if (only === 'Arrow') html += arrowOption(lookOfArrow(view, keyList[0]!)) + gap;
		else if (only === 'Text') html += swatchList('color', String(view.note.get(keyList[0]!)!.property.get('Color') ?? '')) + gap;
		else if (partMap.size > 0 && keyList.length === 0) {
			const part = partOfType(view.note.get([...partMap.keys()][0]!)?.type);
			if (part) html += part.optionHtml(view, partMap) + gap;
		}
		html += button('data-do="Duplicate"', t('Duplicate') + keyText('Block.Duplicate'), duplicateIcon);
		if (keyList.length > 0 && partMap.size === 0) html += button('data-do="Front"', t('In front of the others'), frontIcon) + button('data-do="Back"', t('Behind the others'), backIcon);
		if (keyList.length === 1 && partMap.size === 0) html += button('data-do="Menu"', t('More'), menuIcon);
		return `${html}${button('data-do="Delete"', t('Delete'), deleteIcon)}`;
	};

	/** The Board in the note picked or opened last: new things go on it. */
	let lastBoard: string | null | undefined;
	const hintOf = (view: PageView): string => {
		if (placing) return matchMedia('(pointer: coarse)').matches ? tr`Tap where the ${placing.title} goes` : tr`Click where the ${placing.title} goes (Esc: not now)`;
		if (state.tool === 'Text') return t('Click where the text goes');
		if (state.tool === 'Select' && !isBoardPage(view)) return t('Click a Board, or draw in the space around your blocks');
		return '';
	};

	const drawBar = (): void => {
		const view = page();
		if (!on || !view) return;
		const tool = state.tool;
		const toolButton = (item: BoardTool): string => button(`data-tool="${item.name}"`, item.title + keyText(item.command), item.icon, tool === item.name);
		const kitHtml = (low: number, high: number): string => boardKitList().filter((kit) => kit.order >= low && kit.order < high).map((kit) => gap + kit.toolList.map((item) => toolButton({ ...item, title: t(item.title) })).join('')).join('');
		let html = gripHtml() + '<div class="oi-tool-scroll">' + ownBefore.map(toolButton).join('');
		html += kitHtml(0, 20) + gap + ownAfter.map(toolButton).join('') + button('data-do="Insert"', `${t('Any other block')} (/)`, insertIcon) + kitHtml(20, 100);
		html += '</div>' + gap + '<div class="oi-tool-end">' + button('data-do="Undo"', t('Undo'), undoIcon) + button('data-do="Redo"', t('Redo'), redoIcon);
		if (!isBoardPage(view)) html += button('data-do="Close"', t('Put the tools away') + keyText('Ink.Pen'), closeIcon);
		// (on a phone the tools scroll: they stay where they were, the one in use in sight)
		const along = toolRow.querySelector('.oi-tool-scroll')?.scrollLeft ?? 0;
		toolRow.innerHTML = html + '</div>';

		const kit = kitOfTool(tool);
		let option = '';
		if (blockSet.size > 0 || partMap.size > 0) option = selectionOption(view);
		else if (kit) option = codeMap.get(kit)?.optionHtml(tool) ?? '';
		else if (tool === 'Select') option = button('data-lasso="false"', t('Pick what a box covers'), marqueeIcon, !state.lasso) + button('data-lasso="true"', t('Pick what a lasso goes around') + keyText('Ink.Tool.Lasso'), lassoIcon, state.lasso);
		else if (tool === 'Shape') option = shapeOption(state.shape);
		else if (tool === 'Arrow') option = arrowOption(state.arrow);
		// (a block waiting to be put somewhere: what to do is all the row says)
		if (placing) option = '';
		const hint = option === '' ? hintOf(view) : '';
		const own = kit && !placing ? codeMap.get(kit)?.optionElement?.(tool) : undefined;
		const strip = (): HTMLElement | null => optionRow.querySelector('.oi-tool-color');
		const at = { left: strip()?.scrollLeft ?? 0, top: strip()?.scrollTop ?? 0 };
		if (own) {
			if (optionRow.firstElementChild !== own || optionRow.childElementCount > 1) optionRow.replaceChildren(own);
		} else optionRow.innerHTML = option || (hint ? `<span class="oi-tool-hint">${escapeHtml(hint)}</span>` : '');
		optionRow.hidden = !own && option === '' && hint === '';
		root.dataset.oiTool = tool;
		placeBar(view);
		const row = toolRow.querySelector<HTMLElement>('.oi-tool-scroll')!;
		if (row.scrollWidth > row.clientWidth && row.clientWidth > 0) {
			row.scrollLeft = along;
			const pressed = row.querySelector<HTMLElement>('[aria-pressed="true"]')?.getBoundingClientRect();
			const port = row.getBoundingClientRect();
			if (pressed) row.scrollLeft += Math.min(0, pressed.left - port.left - 20) || Math.max(0, pressed.right - port.right + 20);
		}
		drawHint(view);
		// its colors stay where they were scrolled to, the one in use in sight
		const now = own ? null : strip();
		if (!now) return;
		now.scrollTo(at);
		const used = now.querySelector<HTMLElement>('[aria-pressed="true"]')?.getBoundingClientRect();
		const port = now.getBoundingClientRect();
		if (used) now.scrollBy(Math.min(0, used.left - port.left - 28) || Math.max(0, used.right - port.right + 28), Math.min(0, used.top - port.top - 28) || Math.max(0, used.bottom - port.bottom + 28));
		markStrip(now);
	};
	optionRow.addEventListener('scroll', (event) => (event.target as Element).matches('.oi-tool-color') && markStrip(event.target as HTMLElement), true);
	// a wheel over them goes along the row
	optionRow.addEventListener(
		'wheel',
		(event) => {
			const strip = (event.target as Element).closest<HTMLElement>('.oi-tool-color');
			if (!strip || strip.scrollWidth <= strip.clientWidth || event.deltaX !== 0) return;
			event.preventDefault();
			strip.scrollLeft += event.deltaY;
		},
		{ passive: false },
	);
	const placeBar = (view: PageView): void => {
		if (bar.dataset.oiHeld !== undefined) return;
		placeDock(bar, view.pageElement, dockNow());
		root.dataset.oiToolDock = dockNow();
	};

	// an empty canvas or page says how to begin
	const hintElement = document.createElement('div');
	hintElement.className = 'oi-tool-empty';
	hintElement.dataset.oiToolUi = '';
	hintElement.setAttribute('aria-hidden', 'true');
	const drawHint = (view: PageView): void => {
		const empty = isBoardPage(view) && view.note.document.itemList.length === 0 && state.tool === 'Select';
		if (!empty) {
			hintElement.remove();
			return;
		}
		hintElement.textContent = matchMedia('(pointer: coarse)').matches ? t('Double-tap to type, or pick a tool below.') : t('Double-click to type. Press / for any block, P for the pen.');
		if (!hintElement.isConnected) document.body.append(hintElement);
		// in the middle of what is seen of the first page, or of the canvas
		const rect = (view.noteElement.querySelector(':scope > .oi-board-pages > .oi-board-page') ?? view.pageElement).getBoundingClientRect();
		const around = windowOf(view).getBoundingClientRect();
		// (that page scrolled out of sight: no hint)
		if (rect.bottom < around.top + 60 || rect.top > around.bottom - 60) {
			hintElement.remove();
			return;
		}
		if (!hintElement.isConnected) document.body.append(hintElement);
		const top = Math.max(rect.top, around.top);
		hintElement.style.left = `${rect.left + rect.width / 2}px`;
		hintElement.style.top = `${top + (Math.min(rect.bottom, around.bottom) - top) * 0.42}px`;
	};

	// ------------------------------------------------------------ what the buttons do

	const lookOf = (look: ToolState['arrow'], named: boolean): Record<string, string | number | undefined> => ({
		Route: look.route === 'Elbow' || look.route === 'Sharp' ? 'Elbow' : undefined,
		Radius: look.route === 'Sharp' ? 0 : undefined,
		// between two blocks an arrow bows by itself: straight is said; between points it is straight unless said
		Curve: look.route === 'Straight' ? (named ? 0 : undefined) : look.route === 'Curved' ? (named ? undefined : 40) : undefined,
		Kind: look.head === 'None' ? 'Line' : undefined,
		Head: look.head === 'Both' ? 'Both' : undefined,
		Tip: look.tip === 'Open' ? 'Open' : undefined,
		Dash: look.dash === 'Solid' ? undefined : look.dash,
		Color: look.color || undefined,
	});
	const shapeLook = (look: ToolState['shape']): Record<string, string | number | undefined> => ({ Kind: look.kind === 'Box' ? undefined : look.kind, Radius: look.kind === 'Box' ? look.radius : undefined, Fill: look.outline ? 'None' : look.fill || undefined, Line: look.outline ? look.fill || undefined : undefined, TextAlign: look.align === 'Center' ? undefined : look.align, TextPlace: look.place === 'Middle' ? undefined : look.place });

	/** An option of a shape, an arrow, or text: for what is picked, and for the next one drawn. */
	const setLook = (data: DOMStringMap): boolean => {
		const view = page();
		const picked = view && blockSet.size > 0 ? [...blockSet].filter((key) => view.note.get(key)) : [];
		const typeOfPicked = view && picked.length > 0 ? view.note.get(picked[0]!)!.type : undefined;
		const change = (key: string, patch: Readonly<Record<string, string | number | undefined>>): void => {
			for (const [name, value] of Object.entries(patch)) if (view!.note.get(key)!.property.get(name) !== value) view!.note.setProperty(key, name, value);
		};
		if (typeOfPicked === 'Text' && data.color !== undefined) {
			view!.note.transact(() => picked.forEach((key) => change(key, { Color: data.color || undefined })));
			return true;
		}
		const isShape = typeOfPicked ? typeOfPicked === 'Shape' : state.tool === 'Shape';
		if (isShape && (data.kind !== undefined || data.color !== undefined || data.outline !== undefined || data.align || data.place)) {
			const next = (look: ToolState['shape']): ToolState['shape'] => ({ kind: data.kind ? readShapeKind(data.kind) : look.kind, radius: look.radius, fill: data.color ?? look.fill, outline: data.outline !== undefined ? !look.outline : look.outline, align: (data.align as TextAlign) ?? look.align, place: (data.place as TextPlace) ?? look.place });
			if (typeOfPicked) view!.note.transact(() => picked.forEach((key) => change(key, shapeLook(next(lookOfShape(view!, key))))));
			state.shape = next(typeOfPicked ? lookOfShape(view!, picked[0]!) : state.shape);
			if (typeOfPicked) state.shape = lookOfShape(view!, picked[0]!);
			save();
			return true;
		}
		const isArrow = typeOfPicked ? typeOfPicked === 'Arrow' : state.tool === 'Arrow';
		if (isArrow && (data.route || data.head || data.tip || data.dash || data.color !== undefined)) {
			const next = (look: ToolState['arrow']): ToolState['arrow'] => ({ route: (data.route as Route) ?? look.route, head: (data.head as ToolState['arrow']['head']) ?? look.head, tip: (data.tip as ToolState['arrow']['tip']) ?? look.tip, dash: (data.dash as ToolState['arrow']['dash']) ?? look.dash, color: data.color ?? look.color });
			if (typeOfPicked) {
				view!.note.transact(() =>
					picked.forEach((key) => {
						const property = view!.note.get(key)!.property;
						const patch = lookOf(next(lookOfArrow(view!, key)), typeof property.get('From') === 'string' && typeof property.get('To') === 'string');
						// chemistry's own arrows (a fishhook, an equilibrium) keep their kind until a head is chosen
						if (!data.head && property.get('Kind') !== undefined) delete patch.Kind;
						if (!data.route) delete patch.Curve;
						change(key, patch);
					}),
				);
				state.arrow = lookOfArrow(view!, picked[0]!);
			} else state.arrow = next(state.arrow);
			save();
			return true;
		}
		return false;
	};

	/** An option of the second row by a key: for what is picked of its kind, else for the next one of its tool. */
	const optionBy = (tool: 'Shape' | 'Arrow', data: Record<string, string>): void => {
		const view = page();
		const typeOfPicked = view && blockSet.size > 0 ? view.note.get([...blockSet][0]!)?.type : undefined;
		if (typeOfPicked !== tool) choose(tool);
		if (setLook(data as DOMStringMap)) drawBar();
		requestAnimationFrame(placeSelection);
	};
	// the second row's keys (1, 2, 3…), working while its tool is in use or one of its kind is picked; they come before the bar's
	shapeKindList.forEach((item, index) => host.registerCommand({ id: `Board.Shape.${item.kind}`, title: `Shape: ${item.kind}`, key: [String(index + 1)], when: 'Board.Shape', run: () => optionBy('Shape', { kind: item.kind }) }));
	(['Straight', 'Curved', 'Elbow', 'Sharp'] as const).forEach((route, index) => host.registerCommand({ id: `Board.Arrow.${route}`, title: `Arrow: ${route === 'Elbow' ? 'right angles' : route === 'Sharp' ? 'right angles, sharp' : route.toLowerCase()}`, key: [String(index + 1)], when: 'Board.Arrow', run: () => optionBy('Arrow', { route }) }));
	(['End', 'Both', 'None'] as const).forEach((head, index) => host.registerCommand({ id: `Board.Arrow.Head.${head}`, title: `Arrow: ${head === 'End' ? 'one head' : head === 'Both' ? 'two heads' : 'no head'}`, key: [String(index + 5)], when: 'Board.Arrow', run: () => optionBy('Arrow', { head }) }));

	bar.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		const view = page();
		if (!view || event.button !== 0 || !(event.target as Element).closest('.oi-tool-grip')) return;
		dragDock(event, bar, view.pageElement, dockNow(), (side) => {
			if (side !== dockNow()) host.setSetting?.('Board.Bar', side);
			drawBar();
			placeSelection();
		});
	});
	bar.addEventListener('contextmenu', (event) => {
		const target = (event.target as Element).closest<HTMLElement>('button');
		if (target?.closest('.oi-draw-bar')) return;
		event.preventDefault();
		if (!target) return;
		// the one in use changed, or gone: its tool is at that, or back at its first color
		color.menu(target, (next) => {
			const kit = kitOfTool(state.tool);
			if (blockSet.size > 0 || partMap.size > 0) return;
			if (kit) codeMap.get(kit)?.option(state.tool, target, next);
			else if (setLook({ color: next })) drawBar();
		});
	});
	bar.addEventListener('click', (event) => {
		const target = (event.target as Element).closest<HTMLButtonElement>('button');
		const view = page();
		if (!target || !view) return;
		// a kit's own buttons do their own work
		const kitNow = kitOfTool(state.tool);
		if (kitNow && codeMap.get(kitNow)?.optionElement?.(state.tool)?.contains(target)) return;
		const data = target.dataset;
		if (!partOwner(view) && !(kitNow && blockSet.size === 0) && color.ask(target, (picked) => void (setLook({ color: picked }) && drawBar()))) return;
		if (data.tool) {
			choose(data.tool);
			return;
		}
		if (data.lasso) {
			state.lasso = data.lasso === 'true';
			save();
		} else if (data.do === 'Undo' || data.do === 'Redo') {
			stepHistory(data.do);
			return;
		} else if (data.do === 'Close') {
			show(false);
			return;
		} else if (data.do === 'Insert') {
			insertFrom(view, target.getBoundingClientRect());
			return;
		} else if (data.do) {
			act(view, data.do, target);
			return;
		} else if (target.closest('.oi-tool-option')) {
			if (setLook(data)) requestAnimationFrame(placeSelection);
			else if (partMap.size > 0) partOfType(view.note.get([...partMap.keys()][0]!)?.type)?.option(view, partMap, target);
			else {
				const kit = kitOfTool(state.tool);
				if (kit) codeMap.get(kit)?.option(state.tool, target);
			}
		}
		drawBar();
	});
	/** Ctrl+Z, as the app does it: the latest step, of this note or of Setting. */
	const stepHistory = (kind: 'Undo' | 'Redo'): void => {
		clearSelection();
		host.extension<CommandAccess>(commandExtension)?.run(`Edit.${kind}`);
	};
	/** What looks after the strokes picked: its options are the row's then. */
	const partOwner = (view: PageView): NonNullable<BoardKitCode['part']> | undefined => (partMap.size > 0 && blockSet.size === 0 ? partOfType(view.note.get([...partMap.keys()][0]!)?.type) : undefined);

	const act = (view: PageView, name: string, near?: HTMLElement): void => {
		const keyList = [...blockSet];
		if (name === 'Delete') {
			view.note.transact(() => {
				for (const part of partCodeList()) {
					const own = pickedPart(view, part.type);
					if (own.size > 0) part.remove(view, own);
				}
				removeBlock(view.note, keyList);
			});
			clearSelection();
		} else if (name === 'Duplicate') duplicate(view);
		else if (name === 'Front' || name === 'Back') setOrder(view.note, keyList, name === 'Front');
		else if (name === 'Menu' && keyList[0]) {
			const rect = near?.getBoundingClientRect();
			view.menu(keyList[0], rect ? menuPoint(rect) : { x: 0, y: 0 });
		}
	};

	/** Whose second row the keys go to first: a picked shape's or arrow's, the tool's (`Board.Shape`; `Board.Ink` for a kit's). */
	const optionContext = (view: PageView): string | undefined => {
		const type = blockSet.size > 0 ? view.note.get([...blockSet][0]!)?.type : undefined;
		if (type === 'Shape' || type === 'Arrow') return `Board.${type}`;
		if (picked()) return undefined;
		const kit = kitOfTool(state.tool);
		if (kit) return `Board.${kit.name}`;
		return state.tool === 'Shape' || state.tool === 'Arrow' ? `Board.${state.tool}` : undefined;
	};

	/** The picked parts that belong to one kind of block. */
	const pickedPart = (view: PageView, type: string): PartMap => new Map([...partMap].filter(([key]) => view.note.get(key)?.type === type));

	const sourceOfSelection = (view: PageView): string[] => [...sourceOfBlock(view.note, [...blockSet].filter((key) => view.note.parentOf(key)?.type !== 'Arrow')), ...partCodeList().flatMap((part) => part.source(view, pickedPart(view, part.type)))];

	const duplicate = (view: PageView): void => {
		const list = sourceOfSelection(view);
		const rect = selectionRect(view);
		const area = selectionArea(view);
		if (list.length === 0 || !rect || !area) return;
		const spot = spotAt(view, area, { x: rect.left, y: rect.top });
		const at = spot.toBoard({ x: rect.left, y: rect.top });
		pickKey(view, placeOnBoard(view.note, spot, { x: at.x + 16, y: at.y + 16 }, view.note.parseFragment(list.join('\n\n'))));
	};

	// ------------------------------------------------------------ new things

	/** The Board new things go on when no place was pointed at: the one picked, or the one on screen. */
	const areaInView = (view: PageView): HTMLElement | undefined => {
		const picked = selectionArea(view);
		if (picked) return picked;
		if (isBoardPage(view)) return view.noteElement;
		const key = lastBoard ?? undefined;
		const area = key ? frameOf(view, key)?.querySelector<HTMLElement>(':scope > .oi-board-area') : undefined;
		return area ?? [...view.noteElement.querySelectorAll<HTMLElement>('.oi-board-area')].find((element) => {
			const rect = element.getBoundingClientRect();
			return rect.bottom > 80 && rect.top < innerHeight - 80;
		});
	};
	/** A point in the middle of what is seen of a Board. */
	const middleOf = (view: PageView, area: HTMLElement): Point => {
		const port = (area === view.noteElement ? view.pageElement : area).getBoundingClientRect();
		const scroll = view.pageElement.closest('.view-content')?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
		const left = Math.max(port.left, scroll.left);
		const right = Math.min(port.right, scroll.right);
		const top = Math.max(port.top, scroll.top);
		const bottom = Math.min(port.bottom, scroll.bottom);
		return { x: (left + right) / 2, y: (top + bottom) / 2 };
	};

	const insertAt = (view: PageView, source: string, at?: Point, onWall?: { lane: number; before?: string }): void => {
		const wall = at && wallAt(view, at);
		const pointed = at && (wall ?? areaAt(view, document.elementFromPoint(at.x, at.y)));
		// over a document, a free block where it points, as the tools put everything: over the block there, or in a space
		// made for it between the blocks (a block in the flow is the editor's)
		if (at && !pointed && !isBoardPage(view)) {
			const over = overAt(view, document.elementFromPoint(at.x, at.y), at);
			const coalesceKey = `Board.Insert.${Date.now()}`;
			void (async () => {
				const spot = over?.spot ?? (await makeArea(view, at, at.y - 40, at.y + 40, coalesceKey));
				if (!spot) return;
				if (source === '') {
					if (over) typeOver(view, over, at);
					else typeAt(view, spot.area, at);
					return;
				}
				let keyList: string[] = [];
				view.note.transact(() => (keyList = placeOnBoard(view.note, { ...spot, key: over ? over.begin() : spot.key }, spot.toBoard(at), view.note.parseFragment(source))), { coalesceKey });
				choose('Select');
				pickKey(view, keyList);
				const only = keyList.length === 1 ? view.note.get(keyList[0]!) : undefined;
				if (only && only.childList.length === 0) requestAnimationFrame(() => enterOrEdit(view, only.key, undefined));
			})();
			return;
		}
		const area = pointed ?? areaInView(view);
		if (!area) {
			choose('Select');
			view.insert(source);
			return;
		}
		const middle = at ?? middleOf(view, area);
		// a wall of cards: in the column pointed at, before the card there
		if (area.classList.contains('oi-masonry') && source !== '') {
			const parentKey = spotAt(view, area, middle).key;
			const place = onWall ?? wallPlace(area, middle);
			const nodeList = view.note.parseFragment(source).filter((node) => !(node.type === 'Text' && node.implicit && node.body.trim() === ''));
			const childList = view.note.childListOf(parentKey);
			const index = place.before === undefined ? -1 : childList.findIndex((node) => node.key === place.before);
			let afterKey = index < 0 ? (childList.at(-1)?.key ?? null) : (childList[index - 1]?.key ?? null);
			const keyList: string[] = [];
			view.note.transact(() => {
				for (const node of nodeList) {
					// (written anew with its column: the lines it was read from don't have it)
					node.property.set('Lane', place.lane);
					node.headLineList = undefined;
					node.rawLineList = undefined;
					afterKey = view.note.insert(parentKey, afterKey, node);
					keyList.push(afterKey);
				}
			});
			choose('Select');
			pickKey(view, keyList);
			if (keyList.length === 1) requestAnimationFrame(() => enterOrEdit(view, keyList[0]!, undefined));
			return;
		}
		const spot = spotAt(view, area, middle);
		const point = spot.toBoard(middle);
		if (source === '') {
			typeAt(view, area, middle);
			return;
		}
		const coalesceKey = `Board.Insert.${Date.now()}`;
		const nodeList = view.note.parseFragment(source);
		const width = startWidth(nodeList, spot) ?? 160;
		let keyList: string[] = [];
		view.note.transact(() => (keyList = placeOnBoard(view.note, spot, at ? point : { x: point.x - width / 2, y: point.y - 80 }, nodeList)), { coalesceKey });
		choose('Select');
		pickKey(view, keyList);
		keepOnPage(view, spot, keyList, coalesceKey);
		const only = keyList.length === 1 ? view.note.get(keyList[0]!) : undefined;
		// something to write (math, code): its editor opens, as it does in a document
		if (only && only.childList.length === 0) requestAnimationFrame(() => enterOrEdit(view, only.key, undefined));
	};
	/**
	 * Where a card goes on a wall at a point: its column (`Lane`, from 1), before the card whose middle is below the point. Read
	 * as the cards stand without the empty place shown for it, so the answer doesn't change as they make room.
	 */
	const wallPlace = (area: HTMLElement, at: Point): { lane: number; before?: string } => {
		const [count, width, gap] = (area.dataset.oiWall ?? '1 240 12').split(' ').map(Number) as [number, number, number];
		const rect = area.getBoundingClientRect();
		const column = Math.max(0, Math.min(count - 1, Math.floor((at.x - rect.left + gap / 2) / (width + gap))));
		const slot = area.querySelector<HTMLElement>(':scope > .oi-masonry-slot');
		const slotRect = slot && Math.round((Number.parseFloat(slot.style.left) || 0) / (width + gap)) === column ? slot.getBoundingClientRect() : undefined;
		const next = [...area.querySelectorAll<HTMLElement>(':scope > .oi-frame')]
			.filter((frame) => (Number(frame.dataset.oiColumn) || 0) === column)
			.map((frame) => {
				const box = frame.getBoundingClientRect();
				const top = slotRect && box.top >= slotRect.top ? box.top - slotRect.height - gap : box.top;
				return { frame, top, height: box.height };
			})
			.sort((a, b) => a.top - b.top)
			.find((card) => card.top + card.height / 2 > at.y);
		return { lane: column + 1, ...(next?.frame.dataset.oiKey ? { before: next.frame.dataset.oiKey } : {}) };
	};
	/** A block put near the foot of a page goes up as far as it must to be on it (the same step as putting it there). */
	const keepOnPage = (view: PageView, spot: BoardSpot, keyList: readonly string[], coalesceKey: string): void => {
		const only = keyList.length === 1 ? keyList[0]! : undefined;
		if (!spot.size || !only) return;
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				const frame = frameOf(view, only);
				const y = numberOf(view.note.get(only)?.property.get('Y'));
				if (!frame || !spot.size) return;
				const most = Math.max(24, spot.size.height - 24 - frame.offsetHeight);
				if (y > most) view.note.setProperty(only, 'Y', round(most), { coalesceKey });
				placeSelection();
			}),
		);
	};
	/** The list of every block, as `/` opens it, at a place on screen; the one picked goes where the next click or tap is. */
	const insertFrom = (view: PageView, rect: DOMRect | undefined, at?: Point): void => view.pickTemplate(at ?? menuPoint(rect!), (source) => startPlacing(source));

	// ------------------------------------------------------------ a block picked from the list, put where you click or tap

	/** What is put where the next press is, and its name, which follows the pointer (`Esc`, another tool: not now). */
	let placing: { source: string; title: string } | undefined;
	const placeLabel = document.createElement('div');
	placeLabel.className = 'oi-tool-place';
	placeLabel.setAttribute('aria-hidden', 'true');
	/** The wall whose cards make room for it, where it would go. */
	let placeWall: HTMLElement | undefined;
	const startPlacing = (source: string): void => {
		placing = { source, title: /^([A-Z][A-Za-z0-9]*)/.exec(source.trim())?.[1] ?? t('Text') };
		placeLabel.textContent = placing.title;
		where.hide();
		placeLabel.hidden = !last || matchMedia('(pointer: coarse)').matches;
		if (last) placeAt(last);
		document.body.append(placeLabel);
		drawBar();
	};
	const endPlacing = (): void => {
		if (!placing) return;
		placing = undefined;
		placeLabel.remove();
		wallSlot(undefined);
		drawBar();
	};
	/** The wall of cards at a point: a Masonry Board there, or the note when it is one. */
	const wallAt = (view: PageView, point: Point): HTMLElement | undefined => {
		const found = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('.oi-masonry');
		if (found && view.noteElement.contains(found)) return found;
		return view.noteElement.classList.contains('oi-masonry') && windowOf(view).contains(document.elementFromPoint(point.x, point.y)) ? view.noteElement : undefined;
	};
	/** On a wall of cards, an empty place where it would go (board.ts lays the wall out around it). */
	const wallSlot = (area: HTMLElement | undefined, at?: Point): void => {
		if (placeWall && placeWall !== area) {
			delete placeWall.dataset.oiSlot;
			placeWall.dispatchEvent(new CustomEvent(boardLayoutEvent));
		}
		placeWall = area;
		if (!area || !at) return;
		const place = wallPlace(area, at);
		const text = `${place.lane - 1}|${place.before ?? ''}|72|`;
		if (area.dataset.oiSlot === text) return;
		area.dataset.oiSlot = text;
		area.dispatchEvent(new CustomEvent(boardLayoutEvent));
	};
	const placeAt = (point: Point): void => {
		placeLabel.style.left = `${point.x}px`;
		placeLabel.style.top = `${point.y}px`;
		const view = page();
		wallSlot(view ? wallAt(view, point) : undefined, point);
	};

	/** Text typed at a point of a Board (the line's middle where you clicked). */
	const typeOver = (view: PageView, over: Over, point: Point): void => {
		const at = over.spot.toBoard(point);
		choose('Select');
		const key = placeText(view.note, over.spot, { x: at.x, y: at.y - 13 }, '', over.begin);
		clearSelection();
		requestAnimationFrame(() => view.edit(key));
	};
	const typeAt = (view: PageView, area: HTMLElement, point: Point): void => {
		const spot = spotAt(view, area, point);
		const at = spot.toBoard(point);
		choose('Select');
		const key = placeText(view.note, spot, { x: at.x, y: at.y - 13 * (spot.em ?? 1) });
		clearSelection();
		view.edit(key);
	};

	/** Goes into a block (its own controls work then), or types in it. */
	const enterOrEdit = (view: PageView, key: string, at: Point | undefined): void => {
		const node = view.note.get(key);
		const frame = frameOf(view, key);
		if (!node || !frame) return;
		if (node.type === 'Arrow') {
			// words along it
			const label = node.childList.find((child) => child.type === 'Text');
			const textKey = label?.key ?? view.note.insert(key, null, view.note.parseFragment(`x {Side: ${isDiagramArrow(node.property) ? 'Center' : 'Above'}}`)[0]!);
			if (!label) view.note.setBody(textKey, '');
			clearSelection();
			view.edit(textKey);
			return;
		}
		for (const kit of boardKitList()) {
			if (!kit.editList?.includes(node.type)) continue;
			void loadKit(kit).then((code) => {
				if (!code.edit?.(view, key, at)) typeIn(view, key, frame, at);
			});
			return;
		}
		typeIn(view, key, frame, at);
	};
	const typeIn = (view: PageView, key: string, frame: HTMLElement, at: Point | undefined): void => {
		clearSelection();
		// a shape with blocks in it: gone into, the one that was pressed typed in (else its words)
		if (frame.dataset.oiType === 'Shape' && view.note.get(key)!.childList.length > 0) {
			const pressed = at ? document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('.oi-frame') : undefined;
			const inner = pressed && pressed !== frame && frame.contains(pressed) ? pressed.dataset.oiKey! : view.note.get(key)!.body === '' ? view.note.get(key)!.childList[0]!.key : key;
			leaveEntered();
			entered = frame;
			frame.dataset.oiEntered = '';
			view.edit(inner, at);
			return;
		}
		if (view.edit(key, at)) return;
		leaveEntered();
		entered = frame;
		frame.dataset.oiEntered = '';
		if (frame.dataset.oiType === 'Board') lastBoard = key;
		// blocks in it (a column's, a callout's): the one that was pressed is typed in right away
		const inner = at ? document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('.oi-frame') : undefined;
		if (inner && inner !== frame && frame.contains(inner) && frame.dataset.oiType !== 'Board') view.edit(inner.dataset.oiKey!, at);
	};
	const leaveEntered = (): void => {
		entered?.removeAttribute('data-oi-entered');
		entered = undefined;
	};

	// ------------------------------------------------------------ what is picked

	const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	layer.classList.add('oi-tool-layer');
	layer.dataset.oiToolUi = '';
	layer.setAttribute('aria-hidden', 'true');
	const box = document.createElement('div');
	box.className = 'oi-tool-box';
	box.dataset.oiToolUi = '';
	box.hidden = true;

	// the wheel over the box's handles is the page's: they stand over it, not in it
	box.addEventListener(
		'wheel',
		(event) => {
			const view = page();
			if (!view) return;
			event.preventDefault();
			const canvas = canvasOf(view.noteElement);
			if (canvas) canvas.port.dispatchEvent(new WheelEvent('wheel', event));
			else windowOf(view).scrollBy(event.deltaX, event.deltaY);
		},
		{ passive: false },
	);

	const picked = (): boolean => blockSet.size > 0 || partMap.size > 0;

	function clearSelection(): void {
		const had = picked();
		blockSet = new Set();
		partMap = new Map();
		box.hidden = true;
		markPicked();
		if (had) drawBar();
	}
	/** Picked blocks keep a finger's drag to themselves (the page would scroll). */
	const markPicked = (): void => {
		const view = page();
		for (const element of document.querySelectorAll('[data-oi-picked]')) if (!blockSet.has((element as HTMLElement).dataset.oiKey ?? '')) element.removeAttribute('data-oi-picked');
		if (view) for (const key of blockSet) frameOf(view, key)?.setAttribute('data-oi-picked', '');
		// several: each shows by itself inside the box around them all (hundreds of strokes only get the box)
		const partCount = [...partMap.values()].reduce((sum, set) => sum + set.size, 0);
		root.toggleAttribute('data-oi-picked-many', blockSet.size + partCount > 1);
		const partList = view && blockSet.size + partCount > 1 && partCount <= 150 ? partCodeList().flatMap((part) => part.elementList(view, pickedPart(view, part.type))) : [];
		for (const element of document.querySelectorAll('[data-oi-picked-part]')) if (!partList.includes(element)) element.removeAttribute('data-oi-picked-part');
		for (const element of partList) if (!element.hasAttribute('data-oi-picked-part')) element.setAttribute('data-oi-picked-part', '');
	};
	const pickKey = (view: PageView, keyList: readonly string[]): void => {
		blockSet = new Set(keyList.filter((key) => view.note.get(key)));
		partMap = new Map();
		drawBar();
		requestAnimationFrame(placeSelection);
	};
	const isPicked = (hit: Hit): boolean => (hit.part === undefined ? blockSet.has(hit.key) : partMap.get(hit.key)?.has(hit.part) === true);
	const pick = (hit: Hit, add: boolean): void => {
		if (!add) {
			blockSet = new Set();
			partMap = new Map();
		}
		if (hit.part === undefined) {
			blockSet.add(hit.key);
			// what draws its kind of block turns and scales it too
			const type = page()?.note.get(hit.key)?.type;
			for (const kit of boardKitList()) if (type && kit.editList?.includes(type)) void loadKit(kit);
		} else partMap.set(hit.key, new Set([...(partMap.get(hit.key) ?? []), hit.part]));
		drawBar();
		placeSelection();
	};
	const unpick = (hit: Hit): void => {
		if (hit.part === undefined) blockSet.delete(hit.key);
		else {
			partMap.get(hit.key)?.delete(hit.part);
			if (partMap.get(hit.key)?.size === 0) partMap.delete(hit.key);
		}
		drawBar();
		placeSelection();
	};

	const elementListOf = (view: PageView): Element[] => [...[...blockSet].map((key) => frameOf(view, key)).filter((frame) => frame !== undefined), ...partCodeList().flatMap((part) => part.elementList(view, pickedPart(view, part.type)))];
	/** What a block covers on screen: an arrow's line (its frame has room around it), anything else its frame. */
	const rectOf = (element: Element): DOMRect => element.getBoundingClientRect();
	const selectionRect = (view: PageView): DOMRect | undefined => {
		const rectList = elementListOf(view).map(rectOf);
		if (rectList.length === 0) return undefined;
		const left = Math.min(...rectList.map((rect) => rect.left));
		const top = Math.min(...rectList.map((rect) => rect.top));
		return new DOMRect(left, top, Math.max(...rectList.map((rect) => rect.right)) - left, Math.max(...rectList.map((rect) => rect.bottom)) - top);
	};
	/** The box around it: turned with a block that is turned. */
	const pickBox = (view: PageView, rect: DOMRect): PickBox => {
		const around: PickBox = { center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, width: rect.width, height: rect.height, degree: 0 };
		const only = blockSet.size === 1 && partMap.size === 0 ? view.note.get([...blockSet][0]!) : undefined;
		const frame = only ? frameOf(view, only.key) : undefined;
		const degree = only && only.type !== 'Arrow' ? numberOf(only.property.get('Rotate')) : 0;
		if (!degree || !frame || !areaOf(frame)) return around;
		const size = spotOfBlock(view, frame).zoom * (numberOf(only!.property.get('Scale')) || 1);
		return { ...around, width: frame.offsetWidth * size, height: frame.offsetHeight * size, degree };
	};
	const showBox = (at: PickBox, pad: number): void => {
		Object.assign(box.style, { left: `${at.center.x - at.width / 2 - pad}px`, top: `${at.center.y - at.height / 2 - pad}px`, width: `${at.width + 2 * pad}px`, height: `${at.height + 2 * pad}px`, rotate: at.degree ? `${at.degree}deg` : '' });
	};
	const selectionArea = (view: PageView): HTMLElement | undefined => {
		const key = [...blockSet, ...partMap.keys()][0];
		const frame = key ? frameOf(view, key) : undefined;
		return frame ? areaOf(frame) : undefined;
	};

	/** Blocks whose width is a choice (text wraps, a plot redraws): handles on their sides. */
	const widthTypeSet = new Set(['Text', 'Plot', 'Table', 'Calendar', 'Image', 'Video', 'Audio', 'PDF', 'HTML', 'Markdown', 'Grid', 'Column', 'Callout', 'Property', 'TikZ', 'Code']);

	function placeSelection(): void {
		const view = page();
		if (view) {
			blockSet = new Set([...blockSet].filter((key) => view.note.get(key)));
			partMap = new Map([...partMap].filter(([key]) => view.note.get(key)));
		}
		markPicked();
		const rect = view && on && picked() ? selectionRect(view) : undefined;
		if (!view || !rect) {
			box.hidden = true;
			return;
		}
		if (!box.isConnected) document.body.append(box);
		const only = blockSet.size === 1 && partMap.size === 0 ? view.note.get([...blockSet][0]!) : undefined;
		const frame = only ? frameOf(view, only.key) : undefined;
		box.hidden = false;
		if (only?.type === 'Arrow' && frame) {
			// an arrow: a dot at each end, and one that bends it
			const area = areaOf(frame);
			const drawn = area ? drawnArrowList(area).find((arrow) => arrow.key === only.key) : undefined;
			if (!area || !drawn) {
				box.hidden = true;
				return;
			}
			const spot = spotOfBlock(view, frame);
			const dot = (name: string, point: Point): string => {
				const on = spot.toScreen(point);
				return `<span class="oi-tool-handle oi-tool-dot" data-handle="${name}" style="left:${on.x}px;top:${on.y}px"></span>`;
			};
			const pointList = drawn.pointList;
			Object.assign(box.style, { left: '0px', top: '0px', width: '0px', height: '0px', rotate: '' });
			box.dataset.kind = 'Arrow';
			box.innerHTML = dot('From', pointList?.[0] ?? drawn.curve.from) + dot('To', pointList?.at(-1) ?? drawn.curve.to) + (pointList ? '' : dot('Bend', arrowHandle(drawn.curve, 14 / spot.zoom)));
			return;
		}
		const label = only && view.note.parentOf(only.key)?.type === 'Arrow';
		const handleList: string[] = [];
		if (!label) {
			handleList.push('Rotate', 'NW', 'NE', 'SW', 'SE');
			const turned = only !== undefined && (numberOf(only.property.get('Rotate')) !== 0 || (numberOf(only.property.get('Scale')) || 1) !== 1);
			if (only && !turned && (only.type === 'Shape' || widthTypeSet.has(only.type))) handleList.push('W', 'E');
			if (only && !turned && only.type === 'Shape') handleList.push('N', 'S');
			if (only?.type === 'Shape' && !turned && readShapeKind(only.property.get('Kind')) === 'Box') handleList.push('Radius');
		}
		const dotList: Side[] = only && !label ? ['north', 'east', 'south', 'west'] : [];
		const key = `${handleList.join()}|${dotList.join()}`;
		const pad = only?.type === 'Shape' ? 2 : 5;
		if (box.dataset.kind !== key) {
			box.dataset.kind = key;
			box.innerHTML =
				handleList
					.map((name) =>
						name === 'Rotate'
							? `<span class="oi-tool-handle oi-tool-turn" data-handle="Rotate" title="${escapeHtml(t('Drag to turn, in steps of 15°; hold Ctrl for any angle'))}">${turnIcon}</span>`
							: `<span class="oi-tool-handle" data-handle="${name}"${name === 'Radius' ? ` title="${escapeHtml(t('Drag to round the corners'))}"` : ''}></span>`,
					)
					.join('') +
				dotList.map((side) => `<span class="oi-tool-connect" data-side="${side}" title="${escapeHtml(t('Drag for an arrow to another block; click for a new block here'))}"></span>`).join('');
		}
		const at = pickBox(view, rect);
		showBox(at, pad);
		// its round handle stands over it, or under it near the top of the page
		box.toggleAttribute('data-below', at.center.y - at.height / 2 - 64 < windowOf(view).getBoundingClientRect().top);
		const round = box.querySelector<HTMLElement>('[data-handle="Radius"]');
		if (round && only && frame) {
			const zoom = rect.width / (frame.offsetWidth || 1);
			round.style.left = `${pad + Math.max(16, Math.min(at.width / 2, radiusOf(only.property.get('Radius'), frame.offsetWidth, frame.offsetHeight) * zoom))}px`;
		}
	}

	// ------------------------------------------------------------ what a press is on

	/** The block, the part of one, or the arrow under a point of a Board. */
	const hitAt = (view: PageView, area: HTMLElement | undefined, point: Point): Hit | undefined => {
		for (const part of partCodeList()) {
			const found = part.at(view, point);
			const frame = found ? frameOf(view, found.key) : undefined;
			if (found && frame && (area ? areaOf(frame) === area : !areaOf(frame))) return { key: found.key, part: found.part };
		}
		if (!area) return undefined;
		for (const element of document.elementsFromPoint(point.x, point.y)) {
			if (!area.contains(element) || element === area) continue;
			const frame = childAt(area, element);
			if (!frame?.dataset.oiKey || partOfType(frame.dataset.oiType)) continue;
			return { key: frame.dataset.oiKey };
		}
		const arrow = arrowAt(area, point, 0.45);
		return arrow ? { key: arrow.key } : undefined;
	};

	const spotOfBlock = (view: PageView, frame: HTMLElement): BoardSpot => {
		const area = areaOf(frame)!;
		const key = frame.dataset.oiKey!;
		const node = view.note.get(key);
		const onArrow = node && view.note.parentOf(key)?.type === 'Arrow' ? view.note.parentOf(key)! : node;
		const sheet = area.dataset.oiPaper === 'Page' ? area.querySelector<HTMLElement>(`:scope > .oi-board-pages > .oi-board-page[data-page="${onArrow ? pageOf(onArrow.property) : 1}"]`) : undefined;
		const rect = (sheet ?? frame).getBoundingClientRect();
		return spotOf(area, keyOfArea(view, area), { x: rect.left + 1, y: rect.top + rect.height / 2 });
	};

	const holdBlock = (view: PageView, key: string): HeldBlock | undefined => {
		const frame = frameOf(view, key);
		const node = view.note.get(key);
		if (!frame || !node || !areaOf(frame)) return undefined;
		const spot = spotOfBlock(view, frame);
		const rect = frame.getBoundingClientRect();
		const placed = node.property.has('X') || node.property.has('Y');
		return { key, rect, spot, at: placed ? { x: numberOf(node.property.get('X')), y: numberOf(node.property.get('Y')) } : spot.toBoard({ x: rect.left, y: rect.top }) };
	};

	// ------------------------------------------------------------ drawing over the page

	const showLayer = (html: string): void => {
		if (html && !layer.isConnected) document.body.append(layer);
		layer.innerHTML = html;
	};
	const pathOf = (pointList: readonly Point[], close = false): string => `M ${pointList.map((point) => `${round(point.x)} ${round(point.y)}`).join(' L ')}${close ? ' Z' : ''}`;

	/** Where the edges and middles of what moves meet those of other blocks: how far to go there, and the lines. */
	const align = (rect: { left: number; top: number; right: number; bottom: number }, otherList: readonly DOMRect[]): { dx: number; dy: number; html: string } => {
		const reach = 6;
		const find = (own: readonly number[], other: readonly { value: number; rect: DOMRect }[]): { by: number; at: number; rect: DOMRect } | undefined => {
			let best: { by: number; at: number; rect: DOMRect } | undefined;
			for (const value of own) for (const item of other) if (Math.abs(item.value - value) <= reach && (!best || Math.abs(item.value - value) < Math.abs(best.by))) best = { by: item.value - value, at: item.value, rect: item.rect };
			return best;
		};
		const across = find([rect.left, (rect.left + rect.right) / 2, rect.right], otherList.flatMap((item) => [item.left, (item.left + item.right) / 2, item.right].map((value) => ({ value, rect: item }))));
		const down = find([rect.top, (rect.top + rect.bottom) / 2, rect.bottom], otherList.flatMap((item) => [item.top, (item.top + item.bottom) / 2, item.bottom].map((value) => ({ value, rect: item }))));
		// the line, and the block it lines up with outlined: what it is snapping to is seen
		const outline = (other: DOMRect): string => `<rect class="oi-tool-align" x="${other.left - 2}" y="${other.top - 2}" width="${other.width + 4}" height="${other.height + 4}" rx="4"/>`;
		let html = '';
		if (across) html += outline(across.rect) + `<line class="oi-tool-guide" x1="${across.at}" x2="${across.at}" y1="${Math.min(rect.top, across.rect.top) - 8}" y2="${Math.max(rect.bottom, across.rect.bottom) + 8}"/>`;
		if (down && down.rect !== across?.rect) html += outline(down.rect);
		if (down) html += `<line class="oi-tool-guide" y1="${down.at}" y2="${down.at}" x1="${Math.min(rect.left, down.rect.left) - 8}" x2="${Math.max(rect.right, down.rect.right) + 8}"/>`;
		return { dx: across?.by ?? 0, dy: down?.by ?? 0, html };
	};

	/** The other blocks on the same Boards, to line up with. */
	const otherRectList = (view: PageView, areaSet: ReadonlySet<HTMLElement>, skip: ReadonlySet<string>): DOMRect[] =>
		[...areaSet].flatMap((area) =>
			[...area.querySelectorAll<HTMLElement>(':scope > .oi-frame')]
				.filter((frame) => frame.dataset.oiType !== 'Arrow' && frame.dataset.oiType !== 'Ink' && !skip.has(frame.dataset.oiKey ?? ''))
				.map((frame) => frame.getBoundingClientRect())
				.filter((rect) => rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth),
		);

	/** Blocks turned and scaled as they are dragged: as the Board draws them when let go. */
	const turnFrame = (frame: HTMLElement, rotate: number, scale: number): void => {
		// (what keeps its letters upright when turned, a structure, turns them back: `--oi-upright`)
		frame.style.setProperty('--oi-upright', `${-rotate}deg`);
		const pageScale = Number(frame.dataset.oiPageScale);
		if (!pageScale) {
			frame.style.rotate = `${rotate}deg`;
			frame.style.scale = String(scale);
			return;
		}
		const halfX = frame.offsetWidth / 2;
		const halfY = frame.offsetHeight / 2;
		frame.style.transform = `scale(${pageScale}) translate(${halfX}px, ${halfY}px) rotate(${rotate}deg) scale(${scale}) translate(${-halfX}px, ${-halfY}px)`;
	};

	const layoutSoon = (() => {
		let request = 0;
		return (areaSet: ReadonlySet<HTMLElement>): void => {
			cancelAnimationFrame(request);
			request = requestAnimationFrame(() => {
				for (const area of areaSet) area.dispatchEvent(new CustomEvent(boardLayoutEvent));
			});
		};
	})();

	// ------------------------------------------------------------ move, turn, scale

	const angleElement = document.createElement('div');
	angleElement.className = 'oi-tool-angle';
	angleElement.dataset.oiToolUi = '';
	const startTransform = (view: PageView, pointerId: number, start: Point, handle: string, quick = false): void => {
		const rect = selectionRect(view);
		if (!rect) return;
		// an Ink block picked whole moves as a block: only its X and Y change
		const wholeList: string[] = [];
		const rest: PartMap = new Map(partMap);
		if (handle === 'Move') {
			for (const [key, set] of partMap) {
				const part = partOfType(view.note.get(key)?.type);
				const frame = frameOf(view, key);
				if (part && frame && areaOf(frame) && part.count(view, key) === set.size) {
					wholeList.push(key);
					rest.delete(key);
				}
			}
		}
		const heldList = [...blockSet, ...wholeList].map((key) => holdBlock(view, key)).filter((held) => held !== undefined);
		const areaSet = new Set(heldList.map((held) => held.spot.area));
		const partList = partCodeList().flatMap((part) => {
			const own = new Map([...rest].filter(([key]) => view.note.get(key)?.type === part.type));
			return own.size > 0 ? [part.transform(view, own)] : [];
		});
		const only = heldList.length === 1 && partList.length === 0 ? view.note.get(heldList[0]!.key) : undefined;
		gesture = {
			kind: 'Transform',
			pointerId,
			handle,
			quick,
			start,
			rect,
			pick: pickBox(view, rect),
			matrix: identity,
			heldList,
			partList,
			areaSet,
			other: handle === 'Move' ? otherRectList(view, areaSet, new Set(heldList.map((held) => held.key))) : [],
			...(only?.type === 'Text' && handle === 'Move' ? { text: { key: only.key } } : {}),
		};
		for (const area of areaSet) area.dataset.oiHold = '';
		root.dataset.oiToolDrag = '';
	};

	const moveTransform = (event: PointerEvent): void => {
		if (gesture?.kind !== 'Transform') return;
		const view = page();
		if (!view) return;
		const { rect, start, handle, heldList } = gesture;
		const { center } = gesture.pick;
		const point = { x: event.clientX, y: event.clientY };
		const free = event.ctrlKey || event.metaKey;
		let guide = '';
		if (handle === 'Move') {
			const move = { x: point.x - start.x, y: point.y - start.y };
			// Shift: straight across, or straight down
			if (event.shiftKey) move[Math.abs(move.x) > Math.abs(move.y) ? 'y' : 'x'] = 0;
			if (gesture.text) {
				// text near an arrow goes along it, centered unless it is let go well off the middle
				const held = heldList[0]!;
				const middle = { x: held.rect.left + held.rect.width / 2 + move.x, y: held.rect.top + held.rect.height / 2 + move.y };
				const reach = 0.75 + held.rect.height / 2 / (16 * held.spot.zoom);
				const near = arrowAt(held.spot.area, middle, reach) ?? arrowAt(held.spot.area, point, 0.5);
				delete gesture.text.arrow;
				if (near && (near.key !== held.key)) {
					const label = settleLabel(view.note.get(near.key)!.property, near, view.note.parentOf(held.key)?.key === near.key, free);
					gesture.text.arrow = { key: near.key, ...label };
					// it is shown where it would be: let go, nothing moves any more
					const to = labelPlace(view, held, near.key, label);
					if (to) {
						move.x = to.x - held.rect.left - held.rect.width / 2;
						move.y = to.y - held.rect.top - held.rect.height / 2;
						guide = `<circle class="oi-tool-on-arrow" cx="${to.on.x}" cy="${to.on.y}" r="${label.at === 0.5 ? 5 : 3.5}"/>`;
					}
				}
			}
			if (!free && !gesture.text?.arrow && heldList.length > 0) {
				const aligned = align({ left: rect.left + move.x, top: rect.top + move.y, right: rect.right + move.x, bottom: rect.bottom + move.y }, gesture.other);
				move.x += aligned.dx;
				move.y += aligned.dy;
				guide = aligned.html;
			}
			gesture.matrix = matrixOf(center, 0, 1, move);
		} else if (handle === 'Rotate') {
			let angle = Math.atan2(point.y - center.y, point.x - center.x) - Math.atan2(start.y - center.y, start.x - center.x);
			const before = heldList.length === 1 ? (numberOf(view.note.get(heldList[0]!.key)?.property.get('Rotate')) * Math.PI) / 180 : 0;
			const step = Math.PI / 12;
			// in steps of 15°; with Ctrl (or Alt), any angle, a whole degree at a time
			if (free || event.altKey) angle = (Math.round(((angle + before) * 180) / Math.PI) * Math.PI) / 180 - before;
			else angle = Math.round((angle + before) / step) * step - before;
			gesture.matrix = matrixOf(center, angle, 1, { x: 0, y: 0 });
			const shown = ((((Math.round(((angle + before) * 180) / Math.PI) + 180) % 360) + 360) % 360) - 180;
			angleElement.textContent = `${shown === -180 ? 180 : shown}°`;
			if (!angleElement.isConnected) document.body.append(angleElement);
			Object.assign(angleElement.style, { left: `${point.x + 18}px`, top: `${point.y + 14}px` });
			guide = `<line class="oi-tool-guide" x1="${center.x}" y1="${center.y}" x2="${point.x}" y2="${point.y}"/><circle class="oi-tool-goal" cx="${center.x}" cy="${center.y}" r="3"/>`;
		} else {
			// a corner: scaled from the opposite corner (of the box as it is turned), the same both ways
			const { pick: own } = gesture;
			const turn = (own.degree * Math.PI) / 180;
			const halfX = (handle.includes('W') ? 1 : -1) * (own.width / 2);
			const halfY = (handle.includes('N') ? 1 : -1) * (own.height / 2);
			const pivot = { x: center.x + halfX * Math.cos(turn) - halfY * Math.sin(turn), y: center.y + halfX * Math.sin(turn) + halfY * Math.cos(turn) };
			const before = Math.hypot(start.x - pivot.x, start.y - pivot.y) || 1;
			gesture.matrix = matrixOf(pivot, 0, Math.max(0.1, Math.hypot(point.x - pivot.x, point.y - pivot.y) / before), { x: 0, y: 0 });
		}
		const { matrix } = gesture;
		showLayer(guide);
		for (const part of gesture.partList) part.show(matrix);
		const { angle, scale } = partOf(matrix);
		for (const held of heldList) {
			const frame = frameOf(view, held.key);
			const node = view.note.get(held.key);
			if (!frame || !node) continue;
			// an arrow between blocks goes where they go
			if (node.type === 'Arrow' && ['From', 'To'].some((name) => typeof node.property.get(name) === 'string')) continue;
			const middle = { x: held.rect.left + held.rect.width / 2, y: held.rect.top + held.rect.height / 2 };
			const moved = apply(matrix, middle);
			const step = frame.dataset.oiPageScale ? 1 : held.spot.zoom;
			frame.style.translate = `${(moved.x - middle.x) / step}px ${(moved.y - middle.y) / step}px`;
			// (turned back to where it began, too: what was shown goes)
			if (handle !== 'Move' && node.type !== 'Arrow') {
				const now = { rotate: numberOf(node.property.get('Rotate')) + (angle * 180) / Math.PI, scale: (numberOf(node.property.get('Scale')) || 1) * scale };
				turnFrame(frame, now.rotate, now.scale);
				frame.dataset.oiTurn = `${now.rotate} ${now.scale}`;
			}
		}
		// the arrows that end at what moves or turns go along
		layoutSoon(gesture.areaSet);
		const own = gesture.pick;
		if (box.dataset.kind !== 'Arrow') showBox({ center: apply(matrix, own.center), width: own.width * scale, height: own.height * scale, degree: own.degree + (angle * 180) / Math.PI }, 5);
	};

	/** Where text goes on an arrow: its middle on screen, and the point of the arrow it is at. */
	const labelPlace = (view: PageView, held: HeldBlock, key: string, label: { at: number; side: LabelSide }): (Point & { on: Point }) | undefined => {
		const arrow = drawnArrowList(held.spot.area).find((item) => item.key === key);
		const frame = frameOf(view, held.key);
		if (!arrow || !frame) return undefined;
		const size = 16 * (held.spot.em ?? 1);
		// (words along an arrow are a little smaller than free ones)
		const shrink = view.note.parentOf(held.key)?.type === 'Arrow' ? 1 : 0.85;
		const own = { width: frame.offsetWidth * shrink, height: frame.offsetHeight * shrink };
		const place = (side: LabelSide): Point => (arrow.pointList ? elbowLabelPlace(arrow.pointList, side, size, label.at, 0, own) : arrowLabelPlace(arrow.curve, side, size, label.at, 0, own)).point;
		return { ...held.spot.toScreen(place(label.side)), on: held.spot.toScreen(place('Center')) };
	};

	/** A block whose kit turns and scales it: the matrix on screen, as one in its Board's px. */
	const transformOwn = (view: PageView, held: HeldBlock, matrix: Matrix): boolean => {
		const type = view.note.get(held.key)?.type ?? '';
		const kit = boardKitList().find((item) => item.editList?.includes(type));
		const code = kit ? codeMap.get(kit) : undefined;
		if (!code?.transform) return false;
		const through = (x: number, y: number): Point => held.spot.toBoard(apply(matrix, held.spot.toScreen({ x, y })));
		const zero = through(0, 0);
		return code.transform(view, held.key, { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d, e: zero.x, f: zero.y });
	};

	const endTransform = (canceled: boolean): void => {
		if (gesture?.kind !== 'Transform') return;
		const done = gesture;
		gesture = undefined;
		delete root.dataset.oiToolDrag;
		angleElement.remove();
		showLayer('');
		const view = page();
		for (const held of done.heldList) {
			const frame = view ? frameOf(view, held.key) : undefined;
			if (!frame) continue;
			frame.style.translate = '';
			frame.style.removeProperty('--oi-upright');
			delete frame.dataset.oiTurn;
		}
		for (const area of done.areaSet) delete area.dataset.oiHold;
		const { matrix } = done;
		const changed = !canceled && (Math.abs(matrix.e) > 0.5 || Math.abs(matrix.f) > 0.5 || !isMove(matrix));
		if (view) {
			view.note.transact(() => {
				for (const part of done.partList) part.end(changed ? matrix : undefined);
				if (!changed) return;
				const text = done.text;
				const held = done.heldList[0];
				if (text && held && text.arrow) attachText(view.note, text.key, text.arrow.key, text.arrow.side, text.arrow.at);
				else if (text && held && view.note.parentOf(text.key)?.type === 'Arrow') {
					const at = { x: held.rect.left + matrix.e, y: held.rect.top + matrix.f };
					const spot = spotAt(view, held.spot.area, at);
					detachText(view.note, text.key, spot, spot.toBoard(at));
				} else {
					// a structure turns and scales itself: its letters stay upright
					const rest = isMove(matrix) ? done.heldList : done.heldList.filter((item) => !transformOwn(view, item, matrix));
					transformBlock(view.note, rest, matrix, (block, point) => spotAt(view, block.spot.area, point));
				}
			});
		}
		// the Board settles (its size, its zoom), then the box goes where things are
		layoutSoon(done.areaSet);
		if (done.quick) clearSelection();
		else requestAnimationFrame(() => requestAnimationFrame(placeSelection));
	};

	// ------------------------------------------------------------ a box's corners

	const moveRadius = (event: PointerEvent): void => {
		if (gesture?.kind !== 'Radius') return;
		const { held, width, height, from, start } = gesture;
		const most = Math.min(width, height) / 2;
		const radius = Math.max(0, Math.min(most, from + (event.clientX - start.x) / held.spot.zoom));
		gesture.radius = radius >= most - 1 ? 'Full' : radius < 1.5 ? 0 : Math.round(radius);
		const { zoom } = held.spot;
		showLayer(`<g class="oi-tool-new" transform="translate(${held.rect.left} ${held.rect.top})">${shapeMarkup('Box', width * zoom, height * zoom, (gesture.radius === 'Full' ? most : gesture.radius) * zoom)}</g>`);
		const dot = box.querySelector<HTMLElement>('[data-handle="Radius"]');
		if (dot) dot.style.left = `${2 + radius * zoom}px`;
	};

	// ------------------------------------------------------------ a shape's size, a block's width

	const startResize = (view: PageView, pointerId: number, start: Point, handle: string): void => {
		const key = [...blockSet][0];
		const held = key ? holdBlock(view, key) : undefined;
		const frame = key ? frameOf(view, key) : undefined;
		if (!held || !frame) return;
		const width = frame.offsetWidth;
		const height = frame.offsetHeight;
		gesture = { kind: 'Resize', pointerId, handle, start, held, width, height, next: { ...held.at, width, height } };
		held.spot.area.dataset.oiHold = '';
	};
	const moveResize = (event: PointerEvent): void => {
		if (gesture?.kind !== 'Resize') return;
		const view = page();
		const { held, handle, start, width, height } = gesture;
		const frame = view ? frameOf(view, held.key) : undefined;
		if (!view || !frame) return;
		const shape = view.note.get(held.key)?.type === 'Shape';
		const dx = (event.clientX - start.x) / held.spot.zoom;
		const dy = (event.clientY - start.y) / held.spot.zoom;
		const least = shape ? 24 : 60;
		let nextWidth = Math.max(least, width + (handle.includes('E') ? dx : handle.includes('W') ? -dx : 0));
		let nextHeight = Math.max(24, height + (handle.includes('S') ? dy : handle.includes('N') ? -dy : 0));
		// Shift: as wide as it is high, in the proportions it had
		if (event.shiftKey && handle.length === 2) {
			const share = Math.max(nextWidth / width, nextHeight / height);
			nextWidth = width * share;
			nextHeight = height * share;
		}
		nextWidth = Math.round(nextWidth);
		nextHeight = Math.round(nextHeight);
		gesture.next = { x: held.at.x + (handle.includes('W') ? width - nextWidth : 0), y: held.at.y + (handle.includes('N') ? height - nextHeight : 0), width: nextWidth, height: nextHeight };
		frame.style.width = `${nextWidth}px`;
		if (shape) frame.style.minHeight = `${nextHeight}px`;
		const step = frame.dataset.oiPageScale ? held.spot.zoom : 1;
		frame.style.translate = `${(gesture.next.x - held.at.x) * step}px ${(gesture.next.y - held.at.y) * step}px`;
		layoutSoon(new Set([held.spot.area]));
		requestAnimationFrame(placeSelection);
	};
	const endResize = (canceled: boolean): void => {
		if (gesture?.kind !== 'Resize') return;
		const { held, next, width, height } = gesture;
		gesture = undefined;
		delete held.spot.area.dataset.oiHold;
		const view = page();
		const frame = view ? frameOf(view, held.key) : undefined;
		if (!view || !frame) return;
		frame.style.translate = '';
		if (canceled || (next.width === width && next.height === height)) {
			frame.style.width = canceled ? '' : `${width}px`;
			if (view.note.get(held.key)?.type === 'Shape') Object.assign(frame.style, { width: `${width}px`, minHeight: `${height}px` });
		} else {
			view.note.transact(() => {
				if (next.x !== held.at.x) view.note.setProperty(held.key, 'X', round(next.x));
				if (next.y !== held.at.y) view.note.setProperty(held.key, 'Y', round(next.y));
				if (next.width !== width) view.note.setProperty(held.key, 'Width', next.width);
				if (next.height !== height && view.note.get(held.key)?.type === 'Shape') view.note.setProperty(held.key, 'Height', next.height);
			});
		}
		layoutSoon(new Set([held.spot.area]));
		requestAnimationFrame(() => requestAnimationFrame(placeSelection));
	};

	// ------------------------------------------------------------ arrows

	/**
	 * The block an arrow's end at a point would join (not one of `skip`), and where: the middle of the side that is near, or,
	 * over its middle, whichever side is nearest to the other end, always. `anywhere` (Shift held): that very place of its edge.
	 */
	const goalAt = (view: PageView, area: HTMLElement | undefined, point: Point, skip?: string, anywhere = false): ArrowGoal => {
		const spot = area ? spotAt(view, area, point) : undefined;
		const goal: ArrowGoal = { point: spot ? spot.toBoard(point) : point };
		if (!area || !spot) return goal;
		const joins = (frame: HTMLElement | undefined): frame is HTMLElement => frame?.dataset.oiKey !== undefined && frame.parentElement === area && frame.dataset.oiType !== 'Arrow' && frame.dataset.oiType !== 'Ink' && frame.dataset.oiKey !== skip;
		const under = document.elementsFromPoint(point.x, point.y).filter((element) => element !== area && area.contains(element)).map((element) => childAt(area, element)).find(joins);
		// (a little outside its edge counts)
		const near = (frame: HTMLElement): boolean => {
			const rect = frame.getBoundingClientRect();
			return point.x >= rect.left - 14 && point.x <= rect.right + 14 && point.y >= rect.top - 14 && point.y <= rect.bottom + 14;
		};
		const frame = under ?? [...area.querySelectorAll<HTMLElement>(':scope > .oi-frame')].reverse().find((item) => joins(item) && near(item));
		const key = frame?.dataset.oiKey;
		if (!key) return goal;
		const box = screenBoxOf(view, spot, key);
		const across = point.x - (box.minX + box.maxX) / 2;
		const down = point.y - (box.minY + box.maxY) / 2;
		if (anywhere) return { ...goal, key, side: ((Math.round((Math.atan2(-down, across) * 180) / Math.PI) % 360) + 360) % 360 };
		const shareX = across / Math.max(1, (box.maxX - box.minX) / 2);
		const shareY = down / Math.max(1, (box.maxY - box.minY) / 2);
		if (Math.max(Math.abs(shareX), Math.abs(shareY)) < 0.4) return { ...goal, key };
		return { ...goal, key, side: Math.abs(shareX) >= Math.abs(shareY) ? (shareX > 0 ? 'east' : 'west') : shareY > 0 ? 'south' : 'north' };
	};
	/** A block an arrow would join: its outline, the places it can join at, the one it would take filled. */
	const goalMark = (view: PageView, spot: BoardSpot, goal: ArrowGoal): string => {
		if (goal.key === undefined) return '';
		const box = screenBoxOf(view, spot, goal.key);
		const outline = box.outline ? `<path class="oi-tool-goal" d="${pathOf(box.outline, true)}"/>` : `<rect class="oi-tool-goal" x="${box.minX - 3}" y="${box.minY - 3}" width="${box.maxX - box.minX + 6}" height="${box.maxY - box.minY + 6}" rx="6"/>`;
		const dot = (at: Point, taken: boolean): string => `<circle class="oi-tool-spot"${taken ? ' data-taken' : ''} cx="${round(at.x)}" cy="${round(at.y)}" r="${taken ? 6 : 4}"/>`;
		const side = typeof goal.side === 'number' ? dot(spotPoint(box, goal.side), true) : '';
		return outline + (['north', 'east', 'south', 'west'] as const).map((item) => dot(sidePoint(box, item), item === goal.side)).join('') + side;
	};
	const boxOf = (view: PageView, spot: BoardSpot, key: string): Box => {
		const rect = frameOf(view, key)!.getBoundingClientRect();
		const from = spot.toBoard({ x: rect.left, y: rect.top });
		const to = spot.toBoard({ x: rect.right, y: rect.bottom });
		return { minX: from.x, minY: from.y, maxX: to.x, maxY: to.y };
	};
	/** A block's box on screen, a shape's own edge with it. */
	const screenBoxOf = (view: PageView, spot: BoardSpot, key: string): Box => {
		const frame = frameOf(view, key)!;
		const rect = frame.getBoundingClientRect();
		const shape = frame.dataset.oiType === 'Shape' ? view.note.get(key)?.property : undefined;
		return {
			minX: rect.left,
			minY: rect.top,
			maxX: rect.right,
			maxY: rect.bottom,
			...(shape ? { outline: placedOutline(shape, frame.offsetWidth, frame.offsetHeight, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, spot.zoom * (numberOf(shape.get('Scale')) || 1), numberOf(shape.get('Rotate'))) } : {}),
		};
	};
	/** An arrow as it would be, drawn over the page, with the blocks it joins outlined. */
	const showArrow = (view: PageView, spot: BoardSpot, from: ArrowGoal, to: ArrowGoal, look: ToolState['arrow']): void => {
		const style = { kind: look.head === 'None' ? ('Line' as const) : ('Single' as const), head: look.head === 'Both' ? ('Both' as const) : ('End' as const), tip: look.tip, bold: true, size: 16 * (spot.em ?? 1) * spot.zoom, ...(look.dash !== 'Solid' ? { dash: look.dash } : {}), color: cssColorOf(look.color) };
		const screenBox = (key: string): Box => screenBoxOf(view, spot, key);
		const end = (goal: ArrowGoal, toward: Point): Point => {
			if (goal.key === undefined) return spot.toScreen(goal.point);
			const area = screenBox(goal.key);
			if (goal.side !== undefined) return spotPoint(area, goal.side);
			return edgeToward(area, toward);
		};
		const middleOfBox = (goal: ArrowGoal): Point => {
			if (goal.key === undefined) return spot.toScreen(goal.point);
			const area = screenBox(goal.key);
			return { x: (area.minX + area.maxX) / 2, y: (area.minY + area.maxY) / 2 };
		};
		const outline = goalMark(view, spot, to) + (from.key !== undefined ? goalMark(view, spot, from) : '');
		let markup: string;
		if (look.route === 'Elbow' || look.route === 'Sharp') {
			const routeEnd = (goal: ArrowGoal): Parameters<typeof routeElbow>[0] => (goal.key !== undefined ? { box: screenBox(goal.key), ...(goal.side !== undefined ? { side: goal.side } : {}) } : { point: spot.toScreen(goal.point) });
			markup = elbowMarkup(routeElbow(routeEnd(from), routeEnd(to), style.size), style, look.route === 'Sharp' ? 0 : undefined);
		} else {
			const start = end(from, middleOfBox(to));
			markup = arrowMarkup(arrowCurve(start, end(to, start), look.route === 'Curved' ? 40 : 0, style.size), style);
		}
		showLayer(outline + markup);
	};
	/** An arrow pulled out of a shape: in right angles, rounded unless you chose sharp ones. */
	const elbowLook = (): ToolState['arrow'] => ({ ...state.arrow, route: state.arrow.route === 'Sharp' ? 'Sharp' : 'Elbow' });

	/** A dot on a side let go: an arrow to the block there, or to a new one; only pressed, the next one over. */
	const endConnect = (view: PageView, done: Extract<Gesture, { kind: 'Connect' }>): void => {
		const { spot, from } = done;
		const look = elbowLook();
		const dragged = Math.hypot(done.now.x - done.start.x, done.now.y - done.start.y) > 8;
		const goal = dragged ? goalAt(view, spot.area, done.now, from.key, done.anywhere) : undefined;
		const source: ArrowGoal = { ...from, point: { x: 0, y: 0 } };
		if (goal?.key !== undefined) {
			pickKey(view, [placeArrowBlock(view.note, spot, source, goal, lookOf(look, true))]);
			return;
		}
		const node = view.note.get(from.key)!;
		const was = boxOf(view, spot, from.key);
		const isShape = node.type === 'Shape';
		const kind = isShape ? readShapeKind(node.property.get('Kind')) : 'Box';
		// after a decision, or where it starts, comes a step: an ordinary box
		const end = kind === 'Diamond' || (kind === 'Box' && node.property.get('Radius') === 'Full');
		const nextKind: ShapeKind = end ? 'Box' : kind;
		const em = spot.em ?? 1;
		const width = isShape && !end ? was.maxX - was.minX : 140 * em;
		const height = isShape && !end ? was.maxY - was.minY : 64 * em;
		const normal = sideNormal[from.side];
		let at: Point;
		if (goal) {
			// where it was let go: the near side of the new block
			at = { x: goal.point.x - width / 2 + (normal.x * width) / 2, y: goal.point.y - height / 2 + (normal.y * height) / 2 };
		} else {
			const space = 56;
			at = { x: normal.x > 0 ? was.maxX + space : normal.x < 0 ? was.minX - space - width : (was.minX + was.maxX - width) / 2, y: normal.y > 0 ? was.maxY + space : normal.y < 0 ? was.minY - space - height : (was.minY + was.maxY - height) / 2 };
			// beside the ones that are there already
			const taken = view.note.childListOf(spot.key).filter((child) => child.type !== 'Arrow' && child.type !== 'Ink' && frameOf(view, child.key)).map((child) => boxOf(view, spot, child.key));
			const clash = (): Box | undefined => taken.find((item) => at.x < item.maxX + 8 && at.x + width > item.minX - 8 && at.y < item.maxY + 8 && at.y + height > item.minY - 8);
			for (let count = 0; count < 20; count++) {
				const other = clash();
				if (!other) break;
				if (normal.x !== 0) at.y = other.maxY + 32;
				else at.x = other.maxX + 32;
			}
		}
		let key = '';
		view.note.transact(() => {
			const own = isShape ? lookOfShape(view, from.key) : state.shape;
			const look2 = { ...own, kind: nextKind, radius: end && own.radius === 'Full' ? undefined : own.radius };
			key = placeOnBoard(view.note, spot, at, view.note.parseFragment(`Shape ${header({ ...shapeLook(look2), X: 0, Y: 0, Width: Math.round(width), Height: Math.round(height) })}:`))[0]!;
			placeArrowBlock(view.note, spot, source, { key, point: at }, lookOf(look, true));
		});
		clearSelection();
		view.edit(key);
	};

	// ------------------------------------------------------------ over a document

	const overAt = (view: PageView, target: Element | null, point: Point): Over | undefined => {
		if (isBoardPage(view)) return undefined;
		const anchor = anchorAt(view, target, point.x, point.y);
		if (!anchor) return undefined;
		const float = floatNear(view, anchor, point.x, point.y);
		const area = float?.querySelector<HTMLElement>(':scope > .oi-board-area');
		if (float?.dataset.oiKey && area) return { spot: spotOf(area, float.dataset.oiKey, point), begin: () => float.dataset.oiKey! };
		const rect = (anchor.frame.querySelector(':scope > .oi-content') ?? anchor.frame).getBoundingClientRect();
		return {
			spot: { key: null, area: view.noteElement, zoom: 1, em: 1, toBoard: (item) => ({ x: item.x - rect.left, y: item.y - rect.top }), toScreen: (item) => ({ x: item.x + rect.left, y: item.y + rect.top }) },
			begin: () => makeFloat(view.note, anchor.key),
		};
	};

	// ------------------------------------------------------------ new shapes and arrows

	/** A press with Shape or Arrow off every Board: it goes over the page, or a space to draw in is made between the blocks when the drag ends. */
	const endDraw = async (done: Extract<Gesture, { kind: 'Draw' }>): Promise<void> => {
		const { page: view, tool } = done;
		showLayer('');
		// only pressed, on something that is there: it is picked (its handles, its options), the tool stays
		if (done.hit && Math.hypot(done.now.x - done.start.x, done.now.y - done.start.y) <= 6) {
			pick(done.hit, false);
			return;
		}
		let { spot } = done;
		const dragged = Math.hypot(done.now.x - done.start.x, done.now.y - done.start.y) > 6;
		const coalesceKey = `Board.Area.${Date.now()}`;
		const { over } = done;
		if (!spot && over) spot = over.spot;
		if (!spot) {
			if (tool === 'Arrow' && !dragged) return;
			spot = await makeArea(view, done.start, Math.min(done.start.y, done.now.y), Math.max(done.start.y, done.now.y), coalesceKey);
			if (!spot) return;
		}
		const from = spot.toBoard(done.start);
		const to = spot.toBoard(done.now);
		if (tool === 'Arrow') {
			if (!dragged) return;
			const start: ArrowGoal = done.from?.key !== undefined ? done.from : { point: from };
			const end = goalAt(view, done.spot || !over ? spot.area : undefined, done.now, start.key, done.anywhere);
			const look = lookOf(state.arrow, start.key !== undefined && end.key !== undefined);
			view.note.transact(() => placeArrowBlock(view.note, over ? { key: over.begin() } : spot!, start, end.key !== undefined ? end : { point: to }, look), { coalesceKey });
			return;
		}
		const kind = state.shape.kind;
		const em = spot.em ?? 1;
		const look = shapeLook(state.shape);
		const size = dragged ? { width: Math.max(24, Math.abs(to.x - from.x)), height: Math.max(24, Math.abs(to.y - from.y)) } : { width: 140 * em, height: (kind === 'Diamond' ? 90 : 64) * em };
		const at = dragged ? { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) } : { x: from.x - size.width / 2, y: from.y - size.height / 2 };
		let keyList: string[] = [];
		view.note.transact(() => (keyList = placeOnBoard(view.note, over ? { key: over.begin() } : spot!, at, view.note.parseFragment(`Shape ${header({ ...look, X: 0, Y: 0, Width: Math.round(size.width), Height: Math.round(size.height) })}:`))), { coalesceKey });
		// its words, right away; the tool stays: the next press elsewhere draws another
		const key = keyList[0];
		if (key && over) requestAnimationFrame(() => view.edit(key));
		else if (key) view.edit(key);
	};

	// ------------------------------------------------------------ the page's events, before anything else hears them

	/** The page under a press, when a tool may take it (not the bar, a menu, a control, or text being typed). */
	const takenPage = (event: Event): PageView | undefined => {
		const view = page();
		const target = event.target as Element | null;
		if (!view || !target || !windowOf(view).contains(target)) return undefined;
		// (a button, a link, a box to tick is pressed, whatever the tool: no dot of ink on it)
		if (target.closest(`[data-oi-tool-ui], .note-head, .find-bar, ${pressSelector}`)) return undefined;
		// a tool works over a block's own fields too; Select leaves them to it
		const typed = target.closest<HTMLElement>('input, textarea, select, [contenteditable="true"]');
		return typed && (state.tool === 'Select' || typed.closest('.oi-board-area [data-oi-editing]')) ? undefined : view;
	};

	/** A point on a scroll bar of the element pressed or one around it (a Board wider than its column). */
	const onScrollBar = (target: Element, x: number, y: number): boolean => {
		for (let element: Element | null = target; element && element !== document.body; element = element.parentElement) {
			if (!(element instanceof HTMLElement)) continue;
			const across = element.scrollWidth > element.clientWidth && element.offsetHeight - element.clientHeight > 2;
			const down = element.scrollHeight > element.clientHeight && element.offsetWidth - element.clientWidth > 2;
			if (!across && !down) continue;
			// (only what scrolls has a bar: an edge of a box that hides what overflows is no bar)
			const style = getComputedStyle(element);
			const scrolls = (value: string): boolean => value === 'auto' || value === 'scroll';
			const rect = element.getBoundingClientRect();
			if (across && scrolls(style.overflowX) && y > rect.top + element.clientTop + element.clientHeight) return true;
			if (down && scrolls(style.overflowY) && x > rect.left + element.clientLeft + element.clientWidth) return true;
		}
		return false;
	};

	const drop = (canceled: boolean): void => {
		if (gesture?.kind === 'Transform') endTransform(canceled);
		else if (gesture?.kind === 'Resize') endResize(canceled);
		else if (gesture?.kind === 'Kit') {
			const { code } = gesture;
			gesture = undefined;
			code.up(undefined, canceled);
		}
		const kit = kitOfTool(state.tool);
		if (kit) codeMap.get(kit)?.cancel?.();
		gesture = undefined;
		showLayer('');
		document.querySelector('[data-oi-arrow-held]')?.removeAttribute('data-oi-arrow-held');
	};

	const onHandle = (event: PointerEvent, view: PageView, handle: HTMLElement): void => {
		const start = { x: event.clientX, y: event.clientY };
		const only = [...blockSet][0];
		const frame = only ? frameOf(view, only) : undefined;
		const side = handle.dataset.side as Side | undefined;
		const name = handle.dataset.handle ?? '';
		if (side && only && frame) gesture = { kind: 'Connect', pointerId: event.pointerId, from: { key: only, side }, spot: spotOfBlock(view, frame), start, now: start };
		else if ((name === 'From' || name === 'To') && only && frame) {
			const spot = spotOfBlock(view, frame);
			const drawn = drawnArrowList(spot.area).find((arrow) => arrow.key === only);
			if (!drawn) return;
			const fixed = name === 'From' ? (drawn.pointList?.at(-1) ?? drawn.curve.to) : (drawn.pointList?.[0] ?? drawn.curve.from);
			gesture = { kind: 'End', pointerId: event.pointerId, key: only, name, spot, fixed, now: start, moved: false };
			frame.dataset.oiArrowHeld = '';
		} else if (name === 'Radius' && only && frame) {
			const held = holdBlock(view, only);
			const radius = view.note.get(only)!.property.get('Radius');
			if (held) gesture = { kind: 'Radius', pointerId: event.pointerId, start, held, width: frame.offsetWidth, height: frame.offsetHeight, from: radiusOf(radius, frame.offsetWidth, frame.offsetHeight), radius: radius === 'Full' || typeof radius === 'number' ? radius : 0 };
		} else if (name === 'Bend' && only && frame) {
			const spot = spotOfBlock(view, frame);
			const drawn = drawnArrowList(areaOf(frame)!).find((arrow) => arrow.key === only);
			if (!drawn) return;
			const middle = bezierPoint(drawn.curve, 0.5);
			const dot = arrowHandle(drawn.curve, 14 / spot.zoom);
			gesture = { kind: 'Bend', pointerId: event.pointerId, key: only, spot, curve: undefined, off: { x: middle.x - dot.x, y: middle.y - dot.y } };
		}
		else if (only && blockSet.size === 1 && partMap.size === 0 && view.note.get(only)?.type === 'Shape' && name !== 'Rotate' && !numberOf(view.note.get(only)!.property.get('Rotate')) && (numberOf(view.note.get(only)!.property.get('Scale')) || 1) === 1) startResize(view, event.pointerId, start, name);
		else if (name.length === 1) startResize(view, event.pointerId, start, name);
		else startTransform(view, event.pointerId, start, name);
	};

	/** The eraser pressed on a block whose kit erases its parts itself (Chem's atoms and bonds): true when it did. */
	const eraseOwn = (event: PointerEvent, view: PageView): boolean => {
		const type = (event.target as Element).closest<HTMLElement>('.oi-frame')?.dataset.oiType;
		const kit = type ? boardKitList().find((item) => item.editList?.includes(type)) : undefined;
		return kit !== undefined && codeMap.get(kit)?.erase?.(event, view) === true;
	};

	/** An arrow's own end as it is in the note: a name (and its side), or a point. */
	const goalOf = (view: PageView, key: string, name: 'From' | 'To', point: Point): ArrowGoal => {
		const value = view.note.get(key)?.property.get(name);
		const match = typeof value === 'string' ? /^\^([a-z0-9]+)(?:\.(.+))?$/.exec(value) : null;
		const side = readSpot(match?.[2]);
		const target = match ? view.note.childListOf(view.note.placeOf(key).parentKey).find((child) => child.id === match[1]) : undefined;
		return target ? { key: target.key, point, ...(side !== undefined ? { side } : {}) } : { point };
	};

	const onDown = (event: PointerEvent): void => {
		// (a drag that ended elsewhere had no click: the next one is its own)
		swallowClick = false;
		// a press on the page closes a color picker opened from the bar (the press is the tool's, the picker wouldn't hear it)
		if (on && !(event.target as Element | null)?.closest('.oi-palette, [data-oi-tool-ui]') && document.querySelector('.oi-palette')) host.extension<ColorPicker>(colorPickerExtension)?.close();
		if (!on || gesture) return;
		where.hide();
		const view = page();
		const target = event.target as Element | null;
		// a block picked from the list goes where this press is; a press on the bar or a menu lets it go
		if (placing && view && target) {
			if (target.closest('[data-oi-tool-ui], .oi-tool-bar, .menu, .oi-palette') || !windowOf(view).contains(target) || event.button !== 0) {
				if (target.closest('[data-oi-tool-ui], .oi-tool-bar')) endPlacing();
				return;
			}
			event.preventDefault();
			event.stopImmediatePropagation();
			swallowClick = true;
			const { source } = placing;
			const at = { x: event.clientX, y: event.clientY };
			// (where it goes is read with the wall as it is, before its empty place goes)
			const wall = placeWall;
			const place = wall ? wallPlace(wall, at) : undefined;
			endPlacing();
			insertAt(view, source, at, place);
			return;
		}
		if (!view || !target) return;
		// a menu is open: a press beside it puts it away, and that is all it does
		if (document.querySelector('.menu') && !target.closest('.menu') && takenPage(event)) {
			swallowClick = true;
			return;
		}
		const handle = target.closest<HTMLElement>('.oi-tool-handle, .oi-tool-connect');
		if (handle && box.contains(handle) && event.button === 0) {
			event.preventDefault();
			event.stopPropagation();
			onHandle(event, view, handle);
			return;
		}
		if (!takenPage(event) || onScrollBar(target, event.clientX, event.clientY)) return;
		// what was gone into, and what is being typed, keep their own presses
		const inside = target.closest('[data-oi-entered], [data-oi-editing]');
		const area = areaAt(view, target);
		if (inside && !(entered?.dataset.oiType === 'Board' && entered.contains(target) && area && entered.contains(area)) && !kitOfTool(state.tool)) return;
		const point = { x: event.clientX, y: event.clientY };
		const kit = kitOfTool(state.tool);
		const take = (): void => {
			event.preventDefault();
			event.stopPropagation();
			swallowClick = true;
			// (the press is taken, so nothing else lets go of the text being typed)
			if (view.editing() !== undefined) view.release();
			// the keys are the page's from now on (the press doesn't move the focus by itself)
			if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
			try {
				target.setPointerCapture?.(event.pointerId);
			} catch {
				// a target that can't hold the pointer: moves still come to the window
			}
		};
		// a real pen's other end, or its side button held as it touches (an S Pen's, a Surface pen's), erases whatever the
		// tool; a pen on Select draws nothing
		const penEraser = event.pointerType === 'pen' && (event.button === 5 || (event.buttons & (32 | 2)) !== 0);
		const eraser = penEraser ? boardKitList().find((item) => item.toolList.some((tool) => tool.name === 'Eraser')) : undefined;
		const code = eraser ? codeMap.get(eraser) : kit ? codeMap.get(kit) : undefined;
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		// Alt held with any tool but Select: what is under the pointer is moved, and the tool stays (a block of a document
		// is the document's own to move)
		if (event.altKey && state.tool !== 'Select' && !eraser) {
			const hit = hitAt(view, area, point);
			if (!hit) return;
			take();
			leaveEntered();
			blockSet = new Set(hit.part === undefined ? [hit.key] : []);
			partMap = hit.part === undefined ? new Map() : new Map([[hit.key, new Set([hit.part])]]);
			placeSelection();
			gesture = { kind: 'Press', pointerId: event.pointerId, start: point, hit, was: false, add: false, touch: false, quick: true };
			return;
		}
		if (kit || eraser) {
			// the eraser on a block a kit draws (a structure): that kit erases the part there
			if ((eraser || state.tool === 'Eraser') && eraseOwn(event, view)) {
				take();
				return;
			}
			if (!code) {
				// its code still on the way (the tool was just picked): the press is held for it, and begins once it is here
				if (!kit) return;
				take();
				const name = state.tool;
				// (let go meanwhile: it begins and ends at once)
				let ended: PointerEvent | undefined;
				const onEnd = (up: PointerEvent): void => void (up.pointerId === event.pointerId && (ended ??= up));
				window.addEventListener('pointerup', onEnd, true);
				window.addEventListener('pointercancel', onEnd, true);
				void loadKit(kit).then((loaded) => {
					window.removeEventListener('pointerup', onEnd, true);
					window.removeEventListener('pointercancel', onEnd, true);
					if (gesture || !on || state.tool !== name || !loaded.down(event, view, name)) return;
					if (ended) loaded.up(ended, ended.type === 'pointercancel');
					else gesture = { kind: 'Kit', pointerId: event.pointerId, code: loaded };
				});
				return;
			}
			leaveEntered();
			if (!code.down(event, view, eraser ? 'Eraser' : state.tool)) return;
			take();
			clearSelection();
			gesture = { kind: 'Kit', pointerId: event.pointerId, code };
			return;
		}
		const touch = event.pointerType === 'touch';
		if (state.tool === 'Text') {
			take();
			leaveEntered();
			if (!area) {
				// in a document: over the page, staying with the block there; between blocks a space to draw in is made, the text in it
				const over = overAt(view, target, point);
				if (over) typeOver(view, over, point);
				else {
					void makeArea(view, point, point.y - 20, point.y + 20, `Board.Area.${Date.now()}`).then((spot) => {
						if (spot) typeAt(view, spot.area, point);
					});
				}
				return;
			}
			const hit = hitAt(view, area, point);
			if (hit && hit.part === undefined && view.note.get(hit.key)?.type !== 'Arrow') {
				choose('Select');
				enterOrEdit(view, hit.key, point);
			} else typeAt(view, area, point);
			gesture = undefined;
			return;
		}
		if (state.tool === 'Shape' || state.tool === 'Arrow') {
			const hit = hitAt(view, area, point);
			take();
			leaveEntered();
			// the one picked is moved, or (pressed again) typed in, as with Select
			if (state.tool === 'Shape' && hit && isPicked(hit)) {
				gesture = { kind: 'Press', pointerId: event.pointerId, start: point, hit, was: true, add: false, touch: event.pointerType === 'touch', quick: false };
				return;
			}
			clearSelection();
			const over = area ? undefined : overAt(view, target, point);
			const own = area ?? (over && over.spot.area !== view.noteElement ? over.spot.area : undefined);
			const from = state.tool === 'Arrow' ? goalAt(view, own, point, undefined, event.shiftKey) : undefined;
			gesture = { kind: 'Draw', pointerId: event.pointerId, tool: state.tool, start: point, now: point, from, spot: own ? spotAt(view, own, point) : undefined, page: view, hit: hit?.part === undefined ? hit : undefined, ...(over ? { over } : {}) };
			return;
		}
		// ---- Select
		if (event.altKey) return;
		const hit = hitAt(view, area, point);
		const add = event.shiftKey;
		if (!area && !hit) {
			// in a document, outside Boards: the document's own (a lasso takes ink anywhere)
			clearSelection();
			leaveEntered();
			if (!state.lasso || (touch && !root.dataset.oiPenFinger)) return;
		}
		if (entered && !entered.contains(target)) leaveEntered();
		if (hit) {
			const was = isPicked(hit);
			if (touch && !was) {
				// a finger: a tap picks, a drag moves the page (or the canvas) as ever
				gesture = { kind: 'Tap', pointerId: event.pointerId, start: point, hit, area };
				swallowClick = true;
				if (view.editing() !== undefined) view.release();
				return;
			}
			take();
			if (!was) pick(hit, add);
			if (area && area !== view.noteElement) lastBoard = keyOfArea(view, area);
			gesture = { kind: 'Press', pointerId: event.pointerId, start: point, hit, was, add, touch, quick: false };
			return;
		}
		// inside the box of what is picked, between its strokes: it moves
		const rect = picked() ? selectionRect(view) : undefined;
		if (rect && partMap.size > 0 && !add && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) {
			take();
			startTransform(view, event.pointerId, point, 'Move');
			return;
		}
		if (touch && !state.lasso) {
			gesture = { kind: 'Tap', pointerId: event.pointerId, start: point, hit: undefined, area };
			swallowClick = true;
			if (view.editing() !== undefined) view.release();
			return;
		}
		take();
		const kept = add ? { blockSet: new Set(blockSet), partMap: new Map(partMap) } : { blockSet: new Set<string>(), partMap: new Map() as PartMap };
		if (!add) clearSelection();
		if (area && area !== view.noteElement) {
			lastBoard = keyOfArea(view, area);
			drawBar();
		}
		gesture = { kind: 'Marquee', pointerId: event.pointerId, area, pointList: [point], lasso: state.lasso, add, kept };
	};

	const where = toolHint();
	let hintFrame = 0;
	/** Before a press: where it would go; with Arrow over a block, where on it. */
	const hover = (event: PointerEvent): void => {
		cancelAnimationFrame(hintFrame);
		hintFrame = requestAnimationFrame(() => {
			const view = page();
			if (gesture) return;
			const target = event.target as Element | null;
			if (!on || !view || !target || state.tool === 'Select' || event.pointerType === 'touch' || event.buttons !== 0 || !takenPage(event) || target.closest('[data-oi-editing], .oi-draw-here')) {
				where.hide();
				if (layer.childElementCount > 0) showLayer('');
				return;
			}
			const area = areaAt(view, target);
			const point = { x: event.clientX, y: event.clientY };
			where.show(view, area, target, point.x, point.y, () => emptySpot(view, point.y).roll, state.tool === 'Text' ? t('Type between blocks') : kitOfTool(state.tool) ? t('Draw between blocks') : t('Insert between blocks'));
			const over = area || state.tool !== 'Arrow' ? undefined : overAt(view, target, point);
			const own = area ?? (over && over.spot.area !== view.noteElement ? over.spot.area : undefined);
			const goal = state.tool === 'Arrow' && own ? goalAt(view, own, point, undefined, event.shiftKey) : undefined;
			showLayer(goal?.key !== undefined ? goalMark(view, spotAt(view, own!, point), goal) : '');
		});
	};
	document.addEventListener('pointerleave', () => where.hide());

	const onMove = (event: PointerEvent): void => {
		if (!on) return;
		const view = page();
		const target = event.target as Element | null;
		if (!gesture && !placing) hover(event);
		if (view && target && windowOf(view).contains(target)) last = { x: event.clientX, y: event.clientY };
		if (placing && event.pointerType !== 'touch') {
			placeLabel.hidden = false;
			placeAt({ x: event.clientX, y: event.clientY });
		}
		if (!gesture || event.pointerId !== gesture.pointerId || !view) return;
		const point = { x: event.clientX, y: event.clientY };
		if (placing) return;
		if (gesture.kind === 'Tap') {
			if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) > 8) gesture = undefined;
			return;
		}
		event.preventDefault();
		if (gesture.kind === 'Kit') gesture.code.move(event);
		else if (gesture.kind === 'Press') {
			if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) <= 4) return;
			const { start, quick } = gesture;
			startTransform(view, event.pointerId, start, 'Move', quick);
			moveTransform(event);
		} else if (gesture.kind === 'Transform') moveTransform(event);
		else if (gesture.kind === 'Resize') moveResize(event);
		else if (gesture.kind === 'Radius') moveRadius(event);
		else if (gesture.kind === 'Marquee') {
			gesture.pointList.push(point);
			const start = gesture.pointList[0]!;
			showLayer(
				gesture.lasso
					? `<path class="oi-tool-marquee" d="${pathOf(gesture.pointList, true)}"/>`
					: `<rect class="oi-tool-marquee" x="${Math.min(start.x, point.x)}" y="${Math.min(start.y, point.y)}" width="${Math.abs(point.x - start.x)}" height="${Math.abs(point.y - start.y)}"/>`,
			);
		} else if (gesture.kind === 'Draw') {
			gesture.now = point;
			if (gesture.tool === 'Arrow') {
				const spot: BoardSpot = gesture.spot ?? gesture.over?.spot ?? { key: null, area: view.noteElement, zoom: 1, toBoard: (item: Point) => item, toScreen: (item: Point) => item };
				const to = goalAt(view, gesture.spot?.area, point, gesture.from?.key, event.shiftKey);
				gesture.anywhere = event.shiftKey;
				if (event.shiftKey && to.key === undefined) straighten(gesture.start, gesture.now);
				showArrow(view, spot, gesture.from?.key !== undefined ? gesture.from : { point: spot.toBoard(gesture.start) }, to.key !== undefined ? to : { point: spot.toBoard(gesture.now) }, state.arrow);
			} else {
				if (event.shiftKey) {
					const side = Math.max(Math.abs(point.x - gesture.start.x), Math.abs(point.y - gesture.start.y));
					gesture.now = { x: gesture.start.x + Math.sign(point.x - gesture.start.x || 1) * side, y: gesture.start.y + Math.sign(point.y - gesture.start.y || 1) * side };
				}
				const { start, now } = gesture;
				const width = Math.abs(now.x - start.x);
				const height = Math.abs(now.y - start.y);
				if (width > 4 && height > 4) showLayer(`<g class="oi-tool-new" transform="translate(${Math.min(start.x, now.x)} ${Math.min(start.y, now.y)})">${shapeMarkup(state.shape.kind, width, height, radiusOf(state.shape.radius, width, height))}</g>`);
			}
		} else if (gesture.kind === 'Connect') {
			gesture.now = point;
			const to = goalAt(view, gesture.spot.area, point, gesture.from.key, event.shiftKey);
			gesture.anywhere = event.shiftKey;
			showArrow(view, gesture.spot, { ...gesture.from, point }, to.key !== undefined ? to : { point: gesture.spot.toBoard(point) }, elbowLook());
		} else if (gesture.kind === 'End') {
			gesture.now = point;
			gesture.moved = true;
			const { key, name, spot, fixed } = gesture;
			const other = goalOf(view, key, name === 'From' ? 'To' : 'From', fixed);
			const goal = goalAt(view, spot.area, point, other.key, event.shiftKey);
			gesture.anywhere = event.shiftKey;
			const own = goal.key !== undefined ? goal : { point: spot.toBoard(point) };
			const look = lookOfArrow(view, key);
			if (name === 'From') showArrow(view, spot, own, other, look);
			else showArrow(view, spot, other, own, look);
		} else if (gesture.kind === 'Bend') {
			const at = gesture.spot.toBoard(point);
			bendTo(view, gesture, { x: at.x + gesture.off.x, y: at.y + gesture.off.y }, event.ctrlKey || event.metaKey);
		}
	};
	const straighten = (start: Point, now: Point): void => {
		const step = Math.PI / 12;
		const angle = Math.round(Math.atan2(now.y - start.y, now.x - start.x) / step) * step;
		const length = Math.hypot(now.x - start.x, now.y - start.y);
		now.x = start.x + Math.cos(angle) * length;
		now.y = start.y + Math.sin(angle) * length;
	};
	/** The arrow bows through the point: how far its middle is from the line between its ends says how much. */
	const bendTo = (view: PageView, held: Extract<Gesture, { kind: 'Bend' }>, point: Point, free: boolean): void => {
		const drawn = drawnArrowList(held.spot.area).find((arrow) => arrow.key === held.key);
		if (!drawn) return;
		const { from, to } = drawn.curve;
		const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
		const left = { x: (to.y - from.y) / length, y: -(to.x - from.x) / length };
		const out = (point.x - (from.x + to.x) / 2) * left.x + (point.y - (from.y + to.y) / 2) * left.y;
		// the curve whose middle is nearest that far out
		let best = { curve: 0, distance: Math.abs(out) };
		for (let curve = -170; curve <= 170; curve += 2) {
			const middle = bezierPoint(arrowCurve(from, to, curve, 16), 0.5);
			const own = (middle.x - (from.x + to.x) / 2) * left.x + (middle.y - (from.y + to.y) / 2) * left.y;
			if (Math.abs(own - out) < best.distance) best = { curve, distance: Math.abs(own - out) };
		}
		held.curve = !free && Math.abs(out) < 6 / held.spot.zoom ? 0 : best.curve;
		const look = lookOfArrow(view, held.key);
		const screen = { from: held.spot.toScreen(from), to: held.spot.toScreen(to) };
		showLayer(`<g opacity="0.6">${arrowMarkup(arrowCurve(screen.from, screen.to, held.curve, 16 * held.spot.zoom), { kind: look.head === 'None' ? 'Line' : 'Single', head: look.head === 'Both' ? 'Both' : 'End', tip: look.tip, size: 16 * (held.spot.em ?? 1) * held.spot.zoom, color: 'var(--oi-color-accent)' })}</g>`);
	};

	const onUp = (event: PointerEvent): void => {
		if (!gesture || event.pointerId !== gesture.pointerId) return;
		const view = page();
		const canceled = event.type === 'pointercancel';
		if (gesture.kind === 'Tap') {
			const { hit } = gesture;
			gesture = undefined;
			if (!view || canceled) return;
			if (hit) pick(hit, false);
			else {
				clearSelection();
				leaveEntered();
			}
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		if (!view) {
			drop(true);
			return;
		}
		const done = gesture;
		// the Board worked on is the one in use from now on
		const used = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.oi-board-area');
		if (used && view.noteElement.contains(used) && !isBoardPage(view)) requestAnimationFrame(() => requestAnimationFrame(() => on && !gesture && used.isConnected && openArea(used)));
		if (done.kind === 'Kit') {
			gesture = undefined;
			done.code.up(event, canceled);
		} else if (done.kind === 'Transform') endTransform(canceled);
		else if (done.kind === 'Resize') endResize(canceled);
		else if (done.kind === 'Press') {
			gesture = undefined;
			if (done.quick) {
				clearSelection();
				return;
			}
			if (canceled) return;
			if (done.was && done.add) unpick(done.hit);
			else if (done.was && done.hit.part === undefined) {
				if (blockSet.size + partMap.size > 1) pick(done.hit, false);
				else enterOrEdit(view, done.hit.key, { x: event.clientX, y: event.clientY });
			} else if (done.was) pick(done.hit, false);
		} else if (done.kind === 'Marquee') {
			gesture = undefined;
			showLayer('');
			if (!canceled) endMarquee(view, done);
		} else {
			gesture = undefined;
			showLayer('');
			document.querySelector('[data-oi-arrow-held]')?.removeAttribute('data-oi-arrow-held');
			if (canceled) return;
			if (done.kind === 'Draw') void endDraw(done);
			else if (done.kind === 'Radius') {
				const radius = done.radius === 0 ? undefined : done.radius;
				if (view.note.get(done.held.key)?.property.get('Radius') !== radius) view.note.setProperty(done.held.key, 'Radius', radius);
				state.shape.radius = radius;
				save();
				requestAnimationFrame(placeSelection);
			} else if (done.kind === 'Connect') endConnect(view, done);
			else if (done.kind === 'End' && done.moved) {
				const other = goalOf(view, done.key, done.name === 'From' ? 'To' : 'From', done.fixed);
				const goal = goalAt(view, done.spot.area, done.now, other.key, done.anywhere);
				setArrowEnd(view.note, done.key, done.name, goal.key !== undefined ? goal : { point: done.spot.toBoard(done.now) }, done.fixed);
				requestAnimationFrame(() => requestAnimationFrame(placeSelection));
			} else if (done.kind === 'Bend' && done.curve !== undefined) {
				view.note.setProperty(done.key, 'Curve', done.curve);
				requestAnimationFrame(() => requestAnimationFrame(placeSelection));
				drawBar();
			}
		}
	};

	const endMarquee = (view: PageView, done: Extract<Gesture, { kind: 'Marquee' }>): void => {
		const start = done.pointList[0]!;
		const end = done.pointList.at(-1)!;
		blockSet = new Set(done.kept.blockSet);
		partMap = new Map(done.kept.partMap);
		if (Math.hypot(end.x - start.x, end.y - start.y) < 4 && done.pointList.length < 4) {
			drawBar();
			placeSelection();
			return;
		}
		const polygon = done.lasso ? done.pointList : [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }];
		const inside = (point: Point): boolean => {
			let within = false;
			for (let index = 0, before = polygon.length - 1; index < polygon.length; before = index++) {
				const a = polygon[index]!;
				const b = polygon[before]!;
				if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) within = !within;
			}
			return within;
		};
		for (const part of partCodeList()) {
			for (const [key, set] of part.inside(view, polygon)) {
				const frame = frameOf(view, key);
				if (done.area && frame && areaOf(frame) !== done.area) continue;
				partMap.set(key, new Set([...(partMap.get(key) ?? []), ...set]));
			}
		}
		// blocks whose middle it covers; with a box, ones it touches by more than half count too
		const areaList = done.area ? [done.area] : [...view.noteElement.querySelectorAll<HTMLElement>('.oi-board-area')];
		for (const area of areaList) {
			for (const frame of area.querySelectorAll<HTMLElement>(':scope > .oi-frame')) {
				if (!frame.dataset.oiKey || partOfType(frame.dataset.oiType)) continue;
				const rect = frame.getBoundingClientRect();
				if (frame.dataset.oiType === 'Arrow') {
					const drawn = drawnArrowList(area).find((arrow) => arrow.key === frame.dataset.oiKey);
					const spot = drawn ? spotOfBlock(view, frame) : undefined;
					if (drawn && spot && [drawn.pointList?.[0] ?? drawn.curve.from, drawn.pointList?.at(-1) ?? drawn.curve.to].every((item) => inside(spot.toScreen(item)))) blockSet.add(frame.dataset.oiKey);
				} else if (inside({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })) blockSet.add(frame.dataset.oiKey);
			}
		}
		drawBar();
		placeSelection();
	};

	window.addEventListener('pointerdown', onDown, true);
	window.addEventListener('pointermove', onMove, true);
	// (a press a tool took selects no text, and moves no focus)
	window.addEventListener('mousedown', (event) => swallowClick && on && !(event.target as Element | null)?.closest('[data-oi-tool-ui], input, textarea, [contenteditable="true"]') && event.preventDefault(), true);
	window.addEventListener('pointerup', onUp, true);
	window.addEventListener('pointercancel', onUp, true);
	// the click after a press a tool took would open a block's editor
	window.addEventListener(
		'click',
		(event) => {
			if (!swallowClick) return;
			swallowClick = false;
			if ((event.target as Element | null)?.closest('[data-oi-tool-ui]')) return;
			event.preventDefault();
			event.stopPropagation();
		},
		true,
	);
	window.addEventListener(
		'dblclick',
		(event) => {
			if (!on || !['Select', 'Shape', 'Arrow'].includes(state.tool)) return;
			const view = takenPage(event);
			if (!view) return;
			const target = event.target as Element;
			if (target.closest('[data-oi-entered], [data-oi-editing]')) return;
			const area = areaAt(view, target);
			if (!area) return;
			event.preventDefault();
			event.stopPropagation();
			const point = { x: event.clientX, y: event.clientY };
			if (state.tool === 'Select' && !hitAt(view, area, point)) typeAt(view, area, point);
		},
		true,
	);
	// a press a tool took never scrolls the page
	window.addEventListener(
		'touchstart',
		(event) => {
			if (on && gesture && gesture.kind !== 'Tap' && event.cancelable) event.preventDefault();
		},
		{ capture: true, passive: false },
	);
	// two fingers tapped: a step back; twice, or three fingers: forward again
	let tap: { time: number; count: number; moved: boolean; list: Map<number, Point> } | undefined;
	let waitingUndo: number | undefined;
	const onTouch = (event: TouchEvent): void => {
		const view = page();
		if (!on || !view) return;
		if (event.type === 'touchstart') {
			if (!takenPage(event) && !(event.target as Element | null)?.closest('.oi-draw-here')) return;
			if (event.touches.length === 1 || !tap) tap = { time: event.timeStamp, count: 1, moved: false, list: new Map() };
			tap.count = Math.max(tap.count, event.touches.length);
			for (const touch of event.changedTouches) tap.list.set(touch.identifier, { x: touch.clientX, y: touch.clientY });
			// what the first finger began is dropped: the second says it was no drawing
			if (event.touches.length > 1) drop(true);
			return;
		}
		if (!tap) return;
		if (event.type === 'touchmove') {
			for (const touch of event.changedTouches) {
				const from = tap.list.get(touch.identifier);
				if (!from || Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > 12) tap.moved = true;
			}
			return;
		}
		if (event.touches.length > 0) return;
		const { count, moved, time } = tap;
		tap = undefined;
		// (Safari may cancel touches it took for its own gesture: still a tap, when no finger moved)
		if (count < 2 || moved || event.timeStamp - time > 400) return;
		const step = (kind: 'Undo' | 'Redo'): void => {
			window.clearTimeout(waitingUndo);
			waitingUndo = undefined;
			stepHistory(kind);
		};
		if (count > 2 || waitingUndo !== undefined) step('Redo');
		else waitingUndo = window.setTimeout(() => step('Undo'), 300);
	};
	for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) window.addEventListener(type, onTouch, { capture: true, passive: true });
	// Safari's own pinch, while the tools are out over the page: none (it would scale the window under the pen, and cancel the
	// fingers' tap); the page's own zoom and a Board's go on, from the fingers themselves
	document.addEventListener('gesturestart', (event) => void (on && takenPage(event) && event.preventDefault()), { passive: false });
	// a pen's side button is a right click to the browser: over the page with the tools out it erases, no menu
	document.addEventListener('contextmenu', (event) => void (on && (event as PointerEvent).pointerType === 'pen' && takenPage(event) && event.preventDefault()));
	const onResize = (): void => void requestAnimationFrame(() => {
		placeSelection();
		const view = page();
		if (!on || !view) return;
		placeBar(view);
		drawHint(view);
	});
	window.addEventListener('resize', onResize);
	// the theme's place for it, the dock it keeps clear of, or the theme's colors changed
	new MutationObserver((recordList) => {
		if (!on) return;
		if (recordList.some((record) => record.attributeName === 'data-oi-theme')) drawBar();
		onResize();
	}).observe(root, { attributes: true, attributeFilter: ['data-oi-bar', 'data-oi-dockside', 'data-oi-ribbon', 'data-oi-theme'] });
	// the page's window alone changes its size too: a sidebar, a split
	const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : undefined;
	document.addEventListener('scroll', () => {
		placeSelection();
		where.hide();
		const view = page();
		if (on && view) drawHint(view);
	}, true);

	// ------------------------------------------------------------ keys, copy, and paste

	const nudge = (view: PageView, dx: number, dy: number): void => {
		const heldList = [...blockSet].map((key) => holdBlock(view, key)).filter((held) => held !== undefined);
		const zoom = heldList[0]?.spot.zoom ?? 1;
		const matrix = matrixOf({ x: 0, y: 0 }, 0, 1, { x: dx * zoom, y: dy * zoom });
		const partList = partCodeList().flatMap((part) => (pickedPart(view, part.type).size > 0 ? [part.transform(view, pickedPart(view, part.type))] : []));
		view.note.transact(
			() => {
				transformBlock(view.note, heldList, matrix, (held) => held.spot);
				for (const part of partList) part.end(matrix);
			},
			{ coalesceKey: `Board.Nudge.${[...blockSet, ...partMap.keys()].join()}` },
		);
		requestAnimationFrame(() => requestAnimationFrame(placeSelection));
	};

	window.addEventListener(
		'keydown',
		(event) => {
			if (!on || event.isComposing) return;
			const view = page();
			// Esc while typing on a Board: the block typed in is picked, as by a click
			const typed = view && event.key === 'Escape' ? view.editing() : undefined;
			if (view && typed) {
				setTimeout(() => {
					const frame = view.editing() === undefined && view.note.get(typed) ? frameOf(view, typed) : undefined;
					if (!on || !frame || !areaOf(frame) || frame.closest('[data-oi-entered]')) return;
					view.release();
					pickKey(view, [typed]);
				});
			}
			// (a window or the color panel is open over the page: the keys are its own, wherever the focus fell)
			if (!view || typingIn(event.target) || document.querySelector('[aria-modal="true"], .oi-palette:not(.oi-palette-inline)')) return;
			const focus = event.target as Element | null;
			// keys belong to the page: not to a menu, a dialog, or the sidebar
			if (focus && focus !== document.body && !view.pageElement.contains(focus) && !focus.closest('.oi-tool-bar, .view-header')) return;
			if (focus instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
			const take = (): void => {
				event.preventDefault();
				event.stopPropagation();
			};
			// the tool in use first (a structure's atoms: C, N, O…; Esc lets go of what it picked)
			const kit = kitOfTool(state.tool);
			if (!gesture && kit && codeMap.get(kit)?.key?.(event)) {
				take();
				return;
			}
			// then the second row's keys (Shape's kinds, the pen's colors), then the bar's
			const lookup = host.extension<HotkeyLookup>(hotkeyExtension);
			const row = optionContext(view);
			const own = row && !event.altKey && !event.ctrlKey && !event.metaKey ? lookup?.commandFor(event, row) : undefined;
			if (own) {
				host.extension<CommandAccess>(commandExtension)?.run(own);
				take();
				return;
			}
			if (event.key === 'Escape' && placing) {
				endPlacing();
				take();
				return;
			}
			if (event.key === 'Escape') {
				if (gesture) drop(true);
				else if (entered) {
					const key = entered.dataset.oiKey!;
					leaveEntered();
					pickKey(view, [key]);
				} else if (picked()) clearSelection();
				// (over a document the tools go; on a Board they are always there, and Select is the one to rest on)
				else if (!isBoardPage(view)) show(false);
				else if (state.tool !== 'Select') choose('Select');
				else return;
				take();
				return;
			}
			if (entered) return;
			const primary = event.ctrlKey || event.metaKey;
			if (picked()) {
				if (event.key === 'Delete' || event.key === 'Backspace') {
					act(view, 'Delete');
					take();
					return;
				}
				const step = event.shiftKey ? 10 : 1;
				const arrow = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
				if (arrow && !primary && !event.altKey) {
					nudge(view, arrow[0]!, arrow[1]!);
					take();
					return;
				}
				if (event.key === 'Enter' && !primary && blockSet.size === 1 && partMap.size === 0) {
					enterOrEdit(view, [...blockSet][0]!, undefined);
					take();
					return;
				}
				if (primary && !event.shiftKey && !event.altKey && event.code === 'KeyD') {
					duplicate(view);
					take();
					return;
				}
			}
			if (primary && event.code === 'KeyA' && !event.shiftKey && !event.altKey) {
				const area = areaInView(view);
				if (!area || (!picked() && !isBoardPage(view))) return;
				blockSet = new Set();
				partMap = new Map();
				for (const frame of area.querySelectorAll<HTMLElement>(':scope > .oi-frame')) {
					const key = frame.dataset.oiKey!;
					if (!partOfType(frame.dataset.oiType)) blockSet.add(key);
				}
				for (const part of partCodeList()) for (const [key, set] of part.inside(view, [{ x: -1e6, y: -1e6 }, { x: 1e6, y: -1e6 }, { x: 1e6, y: 1e6 }, { x: -1e6, y: 1e6 }])) if (areaOf(frameOf(view, key)!) === area) partMap.set(key, set);
				choose('Select');
				drawBar();
				placeSelection();
				take();
				return;
			}
			if (event.key === '/' && !primary && !event.altKey) {
				insertFrom(view, undefined, last ?? { x: innerWidth / 2, y: innerHeight / 3 });
				take();
				return;
			}
			const command = lookup?.commandFor(event, 'Board');
			if (command) {
				if (command === 'Ink.Tool.Lasso') choose('Lasso');
				else if (/\.Tool\./.test(command)) choose(command.slice(command.lastIndexOf('.') + 1));
				else host.extension<CommandAccess>(commandExtension)?.run(command);
				take();
			}
		},
		true,
	);

	const onCopy = (event: ClipboardEvent): void => {
		const view = page();
		if (!on || !view || !picked() || typingIn(event.target) || !event.clipboardData) return;
		const list = sourceOfSelection(view);
		if (list.length === 0) return;
		event.clipboardData.setData('text/plain', list.join('\n\n'));
		event.preventDefault();
		event.stopPropagation();
		if (event.type === 'cut') act(view, 'Delete');
	};
	document.addEventListener('copy', onCopy, true);
	document.addEventListener('cut', onCopy, true);
	document.addEventListener(
		'paste',
		(event) => {
			const view = page();
			if (!on || !view || typingIn(event.target) || (event.clipboardData?.files.length ?? 0) > 0) return;
			const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
			const area = areaInView(view);
			if (text.trim() === '' || !area || !(isBoardPage(view) || picked())) return;
			event.preventDefault();
			event.stopPropagation();
			const at = last && areaAt(view, document.elementFromPoint(last.x, last.y)) === area ? last : middleOf(view, area);
			const spot = spotAt(view, area, at);
			pickKey(view, placeOnBoard(view.note, spot, spot.toBoard(at), view.note.parseFragment(text)));
		},
		true,
	);

	// ------------------------------------------------------------ choosing a tool, the bar coming and going

	function choose(name: string): void {
		if (!on) show(true);
		endPlacing();
		const kit = kitOfTool(name);
		const before = kitOfTool(state.tool);
		if (name === 'Lasso') state.lasso = true;
		else if (name === 'Select') state.lasso = false;
		if (gesture) drop(true);
		where.hide();
		showLayer('');
		state.tool = name === 'Lasso' ? 'Select' : name;
		if (state.tool !== 'Select') {
			clearSelection();
			leaveEntered();
			page()?.release();
		}
		if (before && before !== kit) codeMap.get(before)?.tool?.(undefined);
		// the eraser: what erases a structure's atoms is here before the first press
		if (state.tool === 'Eraser') for (const item of boardKitList()) if (item.editList) void loadKit(item);
		if (kit) void loadKit(kit).then((code) => state.tool === name && on && code.tool?.(name));
		save();
		drawBar();
	}

	function show(next: boolean, tool?: string, key?: string): void {
		wanted = next;
		refresh();
		if (key) {
			lastBoard = key;
			const view = page();
			openArea((view && frameOf(view, key)?.querySelector<HTMLElement>(':scope > .oi-board-area')) ?? undefined);
		}
		if (next && tool) choose(tool);
	}

	/** The bar as it should be now: there on a note that is a Board, or asked for; waiting where no tool can work. */
	function refresh(): void {
		const view = page();
		const board = view !== undefined && isBoardPage(view);
		const next = view !== undefined && (wanted || board);
		if (view?.note !== noteNow) {
			noteStop?.();
			noteNow = view?.note;
			noteStop = view?.note.subscribe((change) => {
				if (change.notePropertyChanged) requestAnimationFrame(refresh);
				else if (on) {
					requestAnimationFrame(() => {
						placeSelection();
						const now = page();
						if (now && on) drawHint(now);
					});
				}
			});
			lastBoard = undefined;
			if (state.tool !== 'Select' && !kitOfTool(state.tool)) state.tool = 'Select';
		}
		if (next && !on) {
			on = true;
			document.body.append(bar);
			bar.hidden = false;
			// what picks strokes: needed as soon as anything can be picked
			for (const kit of boardKitList()) if (kit.early) void loadKit(kit);
			const kit = kitOfTool(state.tool);
			if (kit) void loadKit(kit).then((code) => on && code.tool?.(state.tool));
		} else if (!next && on) {
			drop(true);
			openArea(undefined);
			clearSelection();
			leaveEntered();
			const kit = kitOfTool(state.tool);
			if (kit) codeMap.get(kit)?.tool?.(undefined);
			on = false;
			bar.hidden = true;
			bar.remove();
			box.remove();
			where.hide();
			layer.remove();
			hintElement.remove();
			delete root.dataset.oiTool;
			delete root.dataset.oiToolDock;
			if (!wanted) state.tool = 'Select';
		}
		sizeObserver?.disconnect();
		if (on && view) sizeObserver?.observe(view.pageElement.closest('.view-content') ?? view.pageElement);
		for (const element of document.querySelectorAll('[data-oi-board-page]')) element.removeAttribute('data-oi-board-page');
		if (on && board) windowOf(view).setAttribute('data-oi-board-page', '');
		if (on) {
			bar.dataset.kind = board ? 'Page' : 'Note';
			drawBar();
			placeSelection();
		}
	}

	function pageChanged(): void {
		drop(true);
		openArea(undefined);
		clearSelection();
		leaveEntered();
		refresh();
	}

	onBoardKit(() => {
		if (kitOfTool(state.tool) === undefined && !['Select', 'Text', 'Shape', 'Arrow'].includes(state.tool)) state.tool = 'Select';
		if (on) drawBar();
	});
	// a canvas that pans or zooms: what was begun with one finger is dropped, the box goes along
	document.addEventListener(canvasMoveEvent, () => gesture && drop(true), true);
	document.addEventListener(canvasViewEvent, () => placeSelection(), true);

	return {
		shown: () => on,
		fixed: () => {
			const view = page();
			return view !== undefined && isBoardPage(view);
		},
		tool: () => state.tool,
		show,
		leave: () => {
			const view = page();
			wanted = false;
			if (view && isBoardPage(view)) choose('Select');
			refresh();
		},
		insert: (source, at) => {
			const view = page();
			if (view) insertAt(view, source, at);
		},
		pageChanged,
	};
}

// ---------------------------------------------------------------- a place to draw in a document

/** In the space between blocks (or below them): the block above, where a writing area goes, or a writing area just above to grow. */
export function emptySpot(view: PageView, y: number): { afterKey: string | null; roll?: HTMLElement } {
	let above: HTMLElement | undefined;
	for (const child of view.noteElement.children) {
		if (!(child instanceof HTMLElement) || !child.classList.contains('oi-frame') || child.dataset.oiPropertyOn !== undefined) continue;
		if (child.getBoundingClientRect().top < y) above = child;
	}
	if (above?.dataset.oiType === 'Board') {
		const area = above.querySelector<HTMLElement>(':scope > .oi-child.oi-board-area');
		const emPx = Number.parseFloat(getComputedStyle(above).fontSize) || 16;
		// just under a writing area: it grows to take what is drawn
		if (area?.dataset.oiPaper === 'Roll' && y < above.getBoundingClientRect().bottom + 4 * emPx) return { afterKey: above.dataset.oiKey ?? null, roll: area };
	}
	return { afterKey: above?.dataset.oiKey ?? null };
}

/** A writing area in the space around a point, tall enough for what was drawn from `top` to `bottom` (screen px); drawn when it comes back. */
export async function makeArea(view: PageView, at: Point, top: number, bottom: number, coalesceKey: string): Promise<BoardSpot | undefined> {
	const empty = emptySpot(view, at.y);
	if (empty.roll) return spotOf(empty.roll, empty.afterKey, at);
	const height = Math.max(240, Math.ceil((bottom - top + 160) / 40) * 40);
	const lines = newLines(boardHost()?.setting('Board.Lines'));
	const [node] = view.note.parseFragment(`Board {Paper: Roll, Height: ${height}${lines && paperLineList.includes(lines) ? `, Lines: ${lines}` : ''}}:`);
	if (!node) return undefined;
	let key = '';
	view.note.transact(() => (key = view.note.insert(null, empty.afterKey, node)), { coalesceKey });
	await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
	const area = view.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"] > .oi-child.oi-board-area`);
	return area ? spotOf(area, key, at) : undefined;
}
