// Chemistry on the Board's bar: one button, and while it is picked its tools are the bar's second row and the Board under
// them is drawn on where it is (editor.ts, \`place\`). The structures, the arrows of a mechanism, and the words along them
// are the tool's then, the note's own drawing of them hidden; everything else on the Board stays as it is. Each change
// is written into the note's blocks at once, as one step of Ctrl+Z.

import type { PropertyMap, PropertyValue } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { type ColorPicker, type HostContext, type HotkeyLookup, type PageView, colorPickerExtension, hotkeyExtension, paintName, paintOn } from '@octaether/core-sdk';
import { type BoardKitCode, type BoardSpot, type BoardToolHost, type Point, isDiagramArrow, spotOf } from '@octaether/module-board';
import { canvasMoveEvent, canvasOf, canvasViewEvent, makeArea, wrapInBoard } from '@octaether/module-board/tool';
import { type BoardBlock, type BoardDrawing, type BoardItem, boardItemOf, isDrawnChem, toNode, transformStructure } from './drawing';
import { type Drawing, openDrawing, openStructureEditor } from './editor';
import { placedSceneOption } from './view';

/** A color's name as CSS: the theme's (`Accent`, `Chem.Oxygen`), a plain one (`Red`), or as written. */
function cssColorOf(name: string): string | undefined {
	if (name in paintName) return paintOn(name);
	const token = /^([A-Z][A-Za-z0-9]*)(?:\.([A-Z][A-Za-z0-9]*))?$/.exec(name);
	const kebab = (text: string): string => text.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
	if (token) return token[2] ? `var(--oi-${kebab(token[1]!)}-${kebab(token[2])})` : `var(--oi-color-${kebab(token[1]!)})`;
	return /^#[0-9a-f]{3,8}$/i.test(name) || /^[a-z]+$/i.test(name) || /^(?:rgb|hsl)a?\([^;<>"]*\)$/i.test(name) ? name : undefined;
}

const same = (left: PropertyValue | undefined, right: PropertyValue | undefined): boolean => left === right || JSON.stringify(left) === JSON.stringify(right);

/** Writes a drawing's own blocks into the note: new ones put on the Board, changed ones changed, ones that are gone taken out. One step. */
export function writeDrawing(note: NoteModel, boardKey: string | null, drawing: BoardDrawing, ownKeySet: ReadonlySet<string>, page: number | undefined): void {
	note.transact(() => {
		const seen = new Set<string>();
		const setProperty = (key: string, property: PropertyMap): void => {
			const now = note.get(key)!.property;
			for (const name of [...now.keys()]) if (!property.has(name) && name !== 'Page') note.setProperty(key, name, undefined);
			for (const [name, value] of property) if (!same(note.get(key)!.property.get(name), value)) note.setProperty(key, name, value);
		};
		const put = (block: BoardBlock, parentKey: string | null): void => {
			const last = note.childListOf(parentKey).at(-1)?.key ?? null;
			if (block.key === undefined || !note.get(block.key)) {
				const node = toNode(block);
				if (page !== undefined && page > 1 && parentKey === boardKey) node.property = new Map<string, PropertyValue>([['Page', page], ...node.property]);
				block.key = note.insert(parentKey, last, node);
				note.get(block.key)!.childList.forEach((child, index) => (block.childList[index]!.key = child.key));
			} else {
				if (note.placeOf(block.key).parentKey !== parentKey) note.move(block.key, parentKey, last);
				setProperty(block.key, block.property);
				if (note.get(block.key)!.body !== block.body) note.setBody(block.key, block.body);
				for (const child of block.childList) put(child, block.key);
			}
			seen.add(block.key);
			for (const child of block.childList) if (child.key) seen.add(child.key);
		};
		for (const block of drawing.blockList) if (!block.fixed || (block.key !== undefined && ownKeySet.has(block.key))) put(block, boardKey);
		for (const key of ownKeySet) if (!seen.has(key) && note.get(key)) note.delete(key);
	});
}

/** The keys of a drawing's own blocks, the text along its arrows with them. */
function ownKeyOf(drawing: BoardDrawing): Set<string> {
	return new Set(drawing.blockList.filter((block) => !block.fixed).flatMap((block) => [block.key, ...block.childList.map((child) => child.key)].filter((key): key is string => key !== undefined)));
}

/** The drawing tool's window on a whole Board: only chemistry, its text beside it. */
export function openBoardWindow(host: HostContext, page: PageView, boardKey: string): void {
	const { note } = page;
	const node = note.get(boardKey);
	const area = page.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${boardKey}"] > .oi-board-area`);
	if (!node || !area) return;
	const picker = host.extension<ColorPicker>(colorPickerExtension);
	const hotkey = host.extension<HotkeyLookup>(hotkeyExtension);
	openStructureEditor({
		board: { property: node.property, itemList: node.childList.map(boardItemOf) },
		emPx: Number.parseFloat(getComputedStyle(area).fontSize) || 16,
		scene: placedSceneOption(host),
		resolveColor: cssColorOf,
		renderBlock: (type, body) => [...page.noteElement.querySelectorAll<HTMLElement>(`.oi-frame[data-oi-type="${type}"]`)].find((frame) => note.get(frame.dataset.oiKey ?? '')?.body === body)?.querySelector(':scope > .oi-content')?.innerHTML,
		...(picker ? { colorPicker: picker } : {}),
		...(hotkey ? { hotkey } : {}),
		onDone: (source) => note.setSource(boardKey, source),
	});
}

interface Session {
	page: PageView;
	area: HTMLElement;
	boardKey: string | null;
	/** On a Board in pages: the page drawn on. */
	sheet: number | undefined;
	drawing: Drawing;
	stop(): void;
}

export function chemKit(tool: BoardToolHost): BoardKitCode {
	const { host } = tool;
	let session: Session | undefined;
	/** The tool last drawn with: the next Board opens with it. */
	let lastTool = 'Single';
	const metricOf = (area: HTMLElement): { emPx: number; option: ReturnType<typeof placedSceneOption> } => ({ emPx: Number.parseFloat(getComputedStyle(area).fontSize) || 16, option: placedSceneOption(host) });

	const close = (): void => {
		const open = session;
		session = undefined;
		const used = open?.drawing.tool();
		if (used && used !== 'Select' && used !== 'Color' && used !== 'Erase') lastTool = used;
		open?.stop();
	};

	/** The middle of what is seen of a Board: picks the page of one in pages. */
	const middleOf = (area: HTMLElement): Point => {
		const rect = area.getBoundingClientRect();
		return { x: rect.left + rect.width / 2, y: (Math.max(rect.top, 0) + Math.min(rect.bottom, innerHeight)) / 2 };
	};

	/** No Board to draw on yet: the tools are there all the same, and the first click makes one. */
	const openLoose = (page: PageView): void => {
		close();
		const holder = document.createElement('div');
		const drawing = openDrawing({
			board: { property: new Map(), itemList: [] },
			resolveColor: cssColorOf,
			...(host.extension<ColorPicker>(colorPickerExtension) ? { colorPicker: host.extension<ColorPicker>(colorPickerExtension)! } : {}),
			...(host.extension<HotkeyLookup>(hotkeyExtension) ? { hotkey: host.extension<HotkeyLookup>(hotkeyExtension)! } : {}),
			onDone: () => undefined,
			place: { holder, view: () => ({ left: 0, top: 0, width: 0, height: 0, origin: { x: 0, y: 0 }, zoom: 1 }), rectOf: () => undefined, change: () => undefined },
		});
		drawing.choose(lastTool);
		session = { page, area: holder, boardKey: null, sheet: undefined, drawing, stop: () => drawing.close(false) };
		tool.draw();
	};

	const open = (page: PageView, area: HTMLElement, at = middleOf(area)): Session => {
		close();
		tool.open(area);
		const boardKey = area === page.noteElement ? null : (area.closest<HTMLElement>('.oi-frame')?.dataset.oiKey ?? null);
		const { note } = page;
		const first = spotOf(area, boardKey, at);
		const sheet = first.page;
		const frameOf = (key: string): HTMLElement | null => page.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"]`);
		/** Where the Board is now (its page, found by its number). */
		const spot = (): BoardSpot => {
			const rect = sheet === undefined ? undefined : area.querySelector(`:scope > .oi-board-pages > .oi-board-page[data-page="${sheet}"]`)?.getBoundingClientRect();
			return spotOf(area, boardKey, rect ? { x: rect.left, y: rect.top + rect.height / 2 } : middleOf(area));
		};
		const itemList = (): BoardItem[] => note.childListOf(boardKey).filter((node) => sheet === undefined || Number(node.property.get('Page') ?? 1) === sheet).map(boardItemOf);
		const metric = metricOf(area);
		const canvas = canvasOf(area);
		const holder = canvas?.port ?? (area === page.noteElement ? page.pageElement : (area.closest<HTMLElement>('.oi-frame') ?? area));
		const wasStatic = getComputedStyle(holder).position === 'static';
		if (wasStatic) holder.style.position = 'relative';
		let ownKeySet = new Set<string>();
		let writing = false;
		const hide = (): void => {
			for (const element of page.noteElement.querySelectorAll('[data-oi-drawing]')) if (!ownKeySet.has((element as HTMLElement).dataset.oiKey ?? '')) element.removeAttribute('data-oi-drawing');
			for (const key of ownKeySet) frameOf(key)?.setAttribute('data-oi-drawing', '');
		};
		/** After the Board laid itself out anew: the canvas over it follows. */
		const followSoon = (): void => void requestAnimationFrame(() => requestAnimationFrame(() => session?.drawing.follow()));
		const picker = host.extension<ColorPicker>(colorPickerExtension);
		const hotkey = host.extension<HotkeyLookup>(hotkeyExtension);
		const ownOf = (list: readonly BoardItem[]): Set<string> => new Set(list.filter((item) => isDrawnChem(item, metric.option) || (item.type === 'Arrow' && !isDiagramArrow(item.property))).flatMap((item) => [item.key, ...item.childList.map((child) => child.key)].filter((key): key is string => key !== undefined)));
		const startList = itemList();
		ownKeySet = ownOf(startList);
		hide();
		const drawing = openDrawing({
			board: { property: new Map(), itemList: startList },
			emPx: metric.emPx,
			scene: metric.option,
			resolveColor: cssColorOf,
			renderBlock: (_type, body, _property, key) => {
				// as the note draws it, while its text is what the note has
				const content = key && note.get(key)?.body === body ? frameOf(key)?.querySelector(':scope > .oi-content') : undefined;
				return content?.innerHTML || undefined;
			},
			...(picker ? { colorPicker: picker } : {}),
			...(hotkey ? { hotkey } : {}),
			onDone: () => undefined,
			place: {
				holder,
				view() {
					const now = spot();
					const origin = now.toScreen({ x: 0, y: 0 });
					const page = sheet === undefined ? undefined : area.querySelector(`:scope > .oi-board-pages > .oi-board-page[data-page="${sheet}"]`)?.getBoundingClientRect();
					const rect = canvas?.port.getBoundingClientRect() ?? page ?? area.getBoundingClientRect();
					return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, origin, zoom: now.zoom };
				},
				rectOf: (key) => frameOf(key)?.getBoundingClientRect(),
				change(board) {
					writing = true;
					try {
						writeDrawing(note, boardKey, board, ownKeySet, sheet);
					} finally {
						writing = false;
					}
					ownKeySet = ownKeyOf(board);
					hide();
					followSoon();
				},
			},
		});
		const stopNote = note.subscribe(() => {
			if (writing) return;
			if (boardKey !== null && !note.get(boardKey)) {
				close();
				tool.choose('Select');
				return;
			}
			// Ctrl+Z, or the note changed some other way
			const list = itemList();
			ownKeySet = ownOf(list);
			drawing.reload(list);
			requestAnimationFrame(() => {
				hide();
				followSoon();
			});
		});
		const follow = (): void => drawing.follow();
		const cancel = (): void => drawing.cancel();
		area.addEventListener(canvasViewEvent, follow);
		area.addEventListener(canvasMoveEvent, cancel);
		window.addEventListener('resize', follow);
		const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(followSoon) : undefined;
		observer?.observe(area);
		session = {
			page,
			area,
			boardKey,
			sheet,
			drawing,
			stop() {
				stopNote();
				area.removeEventListener(canvasViewEvent, follow);
				area.removeEventListener(canvasMoveEvent, cancel);
				window.removeEventListener('resize', follow);
				observer?.disconnect();
				drawing.close(true);
				ownKeySet = new Set();
				hide();
				if (wasStatic) holder.style.position = '';
			},
		};
		drawing.choose(lastTool);
		tool.draw();
		return session;
	};

	return {
		optionHtml: () => '',
		optionElement: () => session?.drawing.bar,
		option: () => undefined,
		tool(name) {
			if (!name) {
				close();
				return;
			}
			const page = tool.page();
			const area = tool.board();
			if (page && area && session?.area !== area) open(page, area);
			else if (page && !area && !session) openLoose(page);
		},
		// a press off the canvas: another Board, another page, or (in a document) under the block there, or between blocks, where a Board is made
		down(event, page) {
			const target = event.target as Element;
			const at = { x: event.clientX, y: event.clientY };
			const under = target.closest<HTMLElement>('.oi-board-area');
			const area = under && page.noteElement.contains(under) ? under : page.noteElement.classList.contains('oi-board-area') ? page.noteElement : undefined;
			event.preventDefault();
			event.stopPropagation();
			const alone = area ? undefined : target.closest<HTMLElement>('.oi-frame[data-oi-type="Chem"]');
			if (alone?.dataset.oiKey && isDrawnChem(boardItemOf(page.note.get(alone.dataset.oiKey)!), metricOf(alone).option)) {
				// a structure of the document: on a Board of its own from now on, in its place, the tools on it
				const boardKey = wrapInBoard(page.note, alone.dataset.oiKey);
				requestAnimationFrame(() => {
					const made = page.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${boardKey}"] > .oi-board-area`);
					if (made) open(page, made);
				});
			} else if (area) open(page, area, at).drawing.press(event);
			else void makeArea(page, at, at.y, at.y + 40, `Chem.Area.${Date.now()}`).then((spot) => spot && open(page, spot.area, at).drawing.click(at));
			return false;
		},
		move: () => undefined,
		up: () => undefined,
		cancel: () => session?.drawing.cancel(),
		key: (event) => session?.drawing.key(event) === true,
		edit(page, key) {
			const node = page.note.get(key);
			const area = page.noteElement.querySelector(`.oi-frame[data-oi-key="${key}"]`)?.parentElement?.closest<HTMLElement>('.oi-board-area');
			if (!node || !area || !isDrawnChem(node, metricOf(area).option)) return false;
			const rect = page.noteElement.querySelector(`.oi-frame[data-oi-key="${key}"]`)!.getBoundingClientRect();
			open(page, area, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }).drawing.choose('Select');
			tool.choose('Chem');
			return true;
		},
		// the Board's eraser on a structure: the atom, the bond, or the arrow under it goes, as its own eraser would do it
		erase(event, page) {
			const frame = (event.target as Element).closest<HTMLElement>('.oi-frame[data-oi-type="Chem"]');
			const area = frame?.parentElement?.closest<HTMLElement>('.oi-board-area');
			const node = frame?.dataset.oiKey ? page.note.get(frame.dataset.oiKey) : undefined;
			if (!area || !node || !isDrawnChem(boardItemOf(node), metricOf(area).option)) return false;
			const at = { x: event.clientX, y: event.clientY };
			const { drawing } = open(page, area, at);
			drawing.choose('Erase');
			const erased = drawing.click(at);
			close();
			return erased;
		},
		transform(page, key, matrix) {
			const node = page.note.get(key);
			const area = page.noteElement.querySelector(`.oi-frame[data-oi-key="${key}"]`)?.parentElement?.closest<HTMLElement>('.oi-board-area');
			if (!node || !area || !isDrawnChem(node, metricOf(area).option)) return false;
			const done = transformStructure(boardItemOf(node), matrix, metricOf(area));
			if (!done) return false;
			for (const name of ['X', 'Y', 'Rotate', 'Scale']) if (!same(node.property.get(name), done.property.get(name))) page.note.setProperty(key, name, done.property.get(name));
			if (node.body !== done.body) page.note.setBody(key, done.body);
			return true;
		},
	};
}
