// The list of a Board's pages at the window's right, beside the page or floating over it as the theme's sidebar does,
// each a small picture of itself: a click goes there; dragged, a page
// goes where the line is, with everything on it; its buttons turn it sideways, copy it, delete it. Each is one step of
// Ctrl+Z. Pages of a file stay in the file's order: for them the list only goes there.

import { type PageBackground, escapeHtml, installStyle, startDragGhost, t, tr } from '@octaether/core-sdk';
import type { PropertyValue } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { freshId, sourceOfBlock } from './change';
import { type Sheet, addPage, boardPropertyOf, isRoll, pageAt, pageOf, pointPx, setBoard, settlePage, sidewaysOf } from './paper';
import { deleteIcon, duplicateIcon, turnIcon } from './tool-icon';

const thumbWidth = 124;
const listWidth = 172;
/** From the window's edge. */
const margin = 14;

const pageListStyle = `
.oi-page-list { position: fixed; z-index: 8; box-sizing: border-box; display: flex; flex-direction: column; width: ${listWidth}px; background: var(--oi-color-sidebar, var(--oi-color-background)); color: var(--oi-color-text); border-inline-start: 1px solid var(--oi-color-border); font: 12px/1.2 var(--oi-font-ui, var(--oi-font-body)); user-select: none; -webkit-user-select: none; }
.oi-page-list[data-oi-float] { background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-menu, 10px); box-shadow: 0 4px 14px rgb(0 0 0 / 0.1); }
.oi-page-list > header { display: flex; align-items: center; justify-content: space-between; padding: 6px 6px 4px 14px; font-weight: 600; }
.oi-page-list button { display: inline-flex; align-items: center; justify-content: center; height: 26px; min-width: 26px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: inherit; font: inherit; cursor: pointer; }
.oi-page-list button:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-page-list button svg { width: 15px; height: 15px; }
.oi-page-list > div { position: relative; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 34px; }
.oi-page-item { display: flex; flex-direction: column; align-items: center; padding: 6px 0 0; outline: none; }
.oi-page-thumb { position: relative; overflow: hidden; border-radius: 3px; box-shadow: 0 0 0 1px var(--oi-color-border); background: var(--oi-color-page, var(--oi-color-background)); cursor: pointer; touch-action: pan-y; }
.oi-page-item:hover > .oi-page-thumb { box-shadow: 0 0 0 1px var(--oi-color-text-muted); }
.oi-page-item[aria-current] > .oi-page-thumb, .oi-page-item:focus-visible > .oi-page-thumb { box-shadow: 0 0 0 2px var(--oi-color-accent); }
.oi-page-item[data-oi-dragged] > .oi-page-thumb { opacity: 0.35; }
.oi-page-item > footer { display: flex; align-items: center; justify-content: space-between; width: ${thumbWidth}px; height: 28px; color: var(--oi-color-text-muted); font-variant-numeric: tabular-nums; }
.oi-page-item[aria-current] > footer > span { color: var(--oi-color-accent); font-weight: 600; }
.oi-page-item > footer > div { display: flex; opacity: 0; }
.oi-page-item:hover > footer > div, .oi-page-item:focus-within > footer > div { opacity: 1; }
@media (hover: none) { .oi-page-item > footer > div { opacity: 1; } }
.oi-page-thumb > .oi-note { position: absolute !important; left: 0 !important; top: 0 !important; margin: 0 !important; padding: 0 !important; transform-origin: 0 0 !important; pointer-events: none; }
.oi-page-line { position: absolute; left: 16px; right: 16px; height: 2px; border-radius: 1px; background: var(--oi-color-accent); pointer-events: none; }
.oi-page-list > div > .oi-page-more { display: flex; width: ${thumbWidth}px; height: 30px; margin: 4px auto 0; border: 1px solid var(--oi-color-border); color: var(--oi-color-text-muted); font-size: 18px !important; }
@media print { .oi-page-list { display: none; } }
`;

/** What a layout knows of its pages. */
export interface PageInfo {
	note: NoteModel;
	/** The Board (null: the note itself). */
	key: string | null;
	sheetList: readonly Sheet[];
	/** Where each is in the area (px). */
	placeList: readonly { left: number; top: number; width: number; height: number }[];
	source: string | undefined;
	/** How many pages its file has (one: a template, the same on every page). */
	fileCount: number;
	background: PageBackground;
	readOnly: boolean;
}

const infoMap = new WeakMap<HTMLElement, PageInfo>();
let open: { area: HTMLElement; draw(): void; close(): void } | undefined;

export const pageListMost = listWidth + 2 * margin;
/** It floats over the page, as the theme's sidebar does (or there is no room beside it); else the page makes room for it. */
const floats = (): boolean => innerWidth <= 760 || /^(?:Float|Overlay)$/.test(document.documentElement.dataset.oiSidebar ?? '');
export const pageListShown = (area: HTMLElement): boolean => open?.area === area;
/** How much of the window the list covers at its right (px): the paper stands in what is left. */
export const pageListRoom = (area: HTMLElement): number => (pageListShown(area) && innerWidth > 760 && floats() ? pageListMost : 0);

export function keepPageInfo(area: HTMLElement, info: PageInfo): void {
	infoMap.set(area, info);
	if (open?.area === area) open.draw();
}

export function dropPageInfo(area: HTMLElement): void {
	infoMap.delete(area);
	if (open?.area === area) open.close();
}

/**
 * A Board's pages in a new order: `list` names each page by the number it had (from 1), with everything on it. One named
 * twice is copied (its copy's blocks get names of their own), one left out goes. One step.
 */
export function arrangePage(note: NoteModel, key: string | null, list: readonly number[], settled = false): void {
	if (isRoll(boardPropertyOf(note, key)) && note.childListOf(key).length > 0 && !settled) {
		note.transact(() => {
			settlePage(note, key);
			arrangePage(note, key, list, true);
		});
		return;
	}
	const turned = sidewaysOf(boardPropertyOf(note, key));
	const childList = [...note.childListOf(key)];
	const count = Math.max(...list, 1);
	const onPage = (page: number): typeof childList => childList.filter((child) => (pageOf(child.property) > count && page === count ? false : pageOf(child.property) === page));
	// copies are read before anything moves
	const copyList = list.flatMap((page, index) => {
		if (list.indexOf(page) === index) return [];
		const source = sourceOfBlock(note, onPage(page).map((child) => child.key));
		return source.length > 0 ? [{ page: index + 1, nodeList: note.parseFragment(source.join('\n\n')) }] : [];
	});
	note.transact(() => {
		for (const child of childList) {
			const from = pageOf(child.property);
			const to = list.indexOf(from) + 1;
			if (to === 0) note.delete(child.key);
			else if (to !== from) note.setProperty(child.key, 'Page', to > 1 ? to : undefined);
		}
		for (const { page, nodeList } of copyList) {
			let afterKey = note.childListOf(key).at(-1)?.key ?? null;
			for (const node of freshId(note, nodeList)) {
				afterKey = note.insert(key, afterKey, node);
				note.setProperty(afterKey, 'Page', page > 1 ? page : undefined);
			}
		}
		const sideways = list.flatMap((page, index) => (turned.has(page) ? [index + 1] : []));
		const patch: Record<string, PropertyValue | undefined> = { PageCount: list.length > 1 ? list.length : undefined, Sideways: sideways.length > 0 ? sideways : undefined };
		setBoard(note, key, patch);
	});
}

/** Sent on an area when its list came or went. */
export const pageListEvent = 'oi-page-list';

/** Shows the list for an area's pages in a window (`port` scrolls them), or puts it away. */
export function togglePageList(area: HTMLElement, port: HTMLElement): void {
	const was = open?.area === area;
	open?.close();
	if (was || !infoMap.has(area)) return;
	installStyle('board-page-list', pageListStyle);
	const element = document.createElement('div');
	element.className = 'oi-page-list';
	element.dataset.oiToolUi = '';
	element.dataset.oiKeepEditor = '';
	element.setAttribute('role', 'navigation');
	element.setAttribute('aria-label', t('Page list'));
	element.innerHTML = `<header><span>${escapeHtml(t('Page'))}</span><button type="button" data-do="Close" title="${escapeHtml(t('Close'))}" aria-label="${escapeHtml(t('Close'))}">×</button></header><div></div>`;
	const body = element.querySelector<HTMLElement>(':scope > div')!;
	document.body.append(element);

	const info = (): PageInfo => infoMap.get(area)!;
	const itemList = (): HTMLElement[] => [...body.querySelectorAll<HTMLElement>(':scope > .oi-page-item')];
	/** Blank pages (a template on each or not) are yours to order; a file's are the file's. */
	const free = (): boolean => !info().readOnly && info().fileCount <= 1;

	// ---- what each page looks like: its own drawing, copied small; drawn when it is seen
	const paint = (item: HTMLElement): void => {
		const { placeList, sheetList, source, background } = info();
		const index = Number(item.dataset.page) - 1;
		const place = placeList[index];
		const thumb = item.querySelector<HTMLElement>('.oi-page-thumb');
		const page = area.querySelector<HTMLElement>(`:scope > .oi-board-pages > .oi-board-page[data-page="${index + 1}"]`);
		if (!place || !thumb || !page) return;
		const scale = thumbWidth / place.width;
		const copy = area.cloneNode(false) as HTMLElement;
		copy.removeAttribute('id');
		copy.classList.add('oi-note');
		copy.inert = true;
		copy.style.transform = `scale(${scale}) translate(${-place.left}px, ${-place.top}px)`;
		// (a roll's paper is in its first page, behind them all)
		const roll = area.querySelector(':scope > .oi-board-pages[data-oi-roll] > .oi-board-page');
		const sheet = (roll ?? page).cloneNode(roll !== null) as HTMLElement;
		// its lines are thinner than a dot here: darker, so they are seen
		sheet.style.setProperty('--oi-board-rule', 'color-mix(in srgb, var(--oi-color-text) 60%, transparent)');
		if (roll) Object.assign(sheet.style, { overflow: 'visible', boxShadow: 'none' });
		copy.append(sheet);
		const drawn = sheetList[index]?.index;
		const own = page.getBoundingClientRect();
		for (const child of area.children) {
			if (!(child instanceof HTMLElement) || !child.dataset.oiKey) continue;
			const node = info().note.get(child.dataset.oiKey);
			if (!node) continue;
			if (roll) {
				const rect = child.getBoundingClientRect();
				if (rect.bottom < own.top || rect.top > own.bottom) continue;
			} else if (Math.min(sheetList.length, pageOf(node.property)) !== index + 1) continue;
			const block = child.cloneNode(true) as HTMLElement;
			for (const part of [block, ...block.querySelectorAll<HTMLElement>('[data-oi-key]')]) for (const name of ['data-oi-key', 'data-oi-selected', 'data-oi-picked', 'data-oi-editing']) part.removeAttribute(name);
			copy.append(block);
		}
		// a pen's line is thinner than a dot here: a little wider, so it is seen
		for (const line of copy.querySelectorAll<SVGPathElement>('[data-oi-line] > path:not([stroke])')) {
			line.setAttribute('stroke', line.getAttribute('fill') ?? 'currentColor');
			line.setAttribute('stroke-width', '3');
		}
		thumb.replaceChildren(copy);
		// a file's page is drawn again, as small as it is here
		if (source && drawn !== undefined) {
			const under = document.createElement('div');
			Object.assign(under.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', transform: `scale(${1 / scale})` });
			sheet.append(under);
			void background.draw(source, drawn, under, (thumbWidth / sheetList[index]!.size.width) * pointPx).catch(() => undefined);
		}
	};
	const stale = new Set<HTMLElement>();
	const seen = new Set<HTMLElement>();
	const observer =
		typeof IntersectionObserver === 'function'
			? new IntersectionObserver(
					(entryList) => {
						for (const entry of entryList) {
							const item = entry.target as HTMLElement;
							if (!entry.isIntersecting) seen.delete(item);
							else {
								seen.add(item);
								if (stale.delete(item)) paint(item);
							}
						}
					},
					{ root: body, rootMargin: '200px 0px' },
				)
			: undefined;
	let waiting = 0;
	const paintSoon = (): void => {
		clearTimeout(waiting);
		waiting = window.setTimeout(() => {
			for (const item of itemList()) {
				if (observer && !seen.has(item)) stale.add(item);
				else paint(item);
			}
		}, 300);
	};

	/** The page in the middle of the window. */
	const mark = (show = false): void => {
		const rect = port.getBoundingClientRect();
		const now = pageAt(area, rect.top + port.clientHeight / 2)?.page;
		for (const item of itemList()) {
			const here = Number(item.dataset.page) === now;
			if (here === item.hasAttribute('aria-current')) continue;
			item.toggleAttribute('aria-current', here);
			if (here) item.setAttribute('aria-current', 'page');
			if (here && show) item.scrollIntoView({ block: 'nearest' });
		}
	};

	const draw = (): void => {
		const { sheetList, fileCount, readOnly } = info();
		const before = itemList();
		sheetList.forEach((sheet, index) => {
			let item = before[index];
			const number = index + 1;
			if (!item) {
				item = document.createElement('div');
				item.className = 'oi-page-item';
				item.tabIndex = 0;
				item.dataset.page = String(number);
				item.innerHTML = `<div class="oi-page-thumb"></div><footer><span>${number}</span><div></div></footer>`;
				const last = itemList().at(-1);
				if (last) last.after(item);
				else body.prepend(item);
				observer?.observe(item);
			}
			item.setAttribute('role', 'link');
			item.setAttribute('aria-label', tr`Page ${number}`);
			Object.assign(item.querySelector<HTMLElement>('.oi-page-thumb')!.style, { width: `${thumbWidth}px`, height: `${Math.round((thumbWidth * sheet.size.height) / sheet.size.width)}px` });
			const act = (name: string, title: string, icon: string): string => `<button type="button" data-do="${name}" title="${escapeHtml(t(title))}" aria-label="${escapeHtml(t(title))}">${icon}</button>`;
			const html = free() ? (fileCount === 0 && !isRoll(boardPropertyOf(info().note, info().key)) ? act('Turn', 'Turn it sideways', turnIcon) : '') + act('Duplicate', 'Duplicate', duplicateIcon) + (sheetList.length > 1 ? act('Delete', 'Delete page', deleteIcon) : '') : '';
			const own = item.querySelector<HTMLElement>('footer > div')!;
			if (own.dataset.html !== html) {
				own.innerHTML = html;
				own.dataset.html = html;
			}
		});
		for (const item of before.slice(sheetList.length)) {
			observer?.unobserve(item);
			seen.delete(item);
			item.remove();
		}
		let more = body.querySelector<HTMLElement>(':scope > .oi-page-more');
		if (readOnly) more?.remove();
		else if (!more) {
			more = document.createElement('button');
			more.className = 'oi-page-more';
			more.dataset.do = 'Add';
			more.textContent = '+';
			more.title = t('Add page');
			more.setAttribute('aria-label', more.title);
			body.append(more);
		}
		mark();
		paintSoon();
	};

	// ---- going to a page, changing it
	const goTo = (page: number): void => {
		const rect = area.querySelector(`:scope > .oi-board-pages > .oi-board-page[data-page="${page}"]`)?.getBoundingClientRect();
		if (rect) port.scrollBy({ top: rect.top - port.getBoundingClientRect().top - 16, behavior: 'smooth' });
	};
	const act = (name: string, page: number): void => {
		const { note, key, sheetList } = info();
		const order = sheetList.map((_, index) => index + 1);
		if (name === 'Add') {
			setBoard(note, key, addPage(boardPropertyOf(note, key), order.length));
			requestAnimationFrame(() => goTo(order.length + 1));
		} else if (name === 'Duplicate') arrangePage(note, key, order.toSpliced(page, 0, page));
		else if (name === 'Delete' && order.length > 1) arrangePage(note, key, order.filter((item) => item !== page));
		else if (name === 'Turn') {
			const next = sidewaysOf(boardPropertyOf(note, key));
			if (!next.delete(page)) next.add(page);
			setBoard(note, key, { Sideways: next.size > 0 ? [...next].sort((a, b) => a - b) : undefined });
		}
	};
	let dragged = false;
	element.addEventListener('click', (event) => {
		const target = event.target as Element;
		const name = target.closest<HTMLElement>('[data-do]')?.dataset.do;
		const page = Number(target.closest<HTMLElement>('.oi-page-item')?.dataset.page);
		if (name === 'Close') close();
		else if (name) act(name, page);
		else if (page && !dragged) goTo(page);
	});
	element.addEventListener('keydown', (event) => {
		const item = (event.target as Element).closest<HTMLElement>('.oi-page-item');
		if (event.key === 'Escape') close();
		else if (item && event.target === item) {
			const page = Number(item.dataset.page);
			if (event.key === 'Enter' || event.key === ' ') goTo(page);
			else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') itemList()[page - (event.key === 'ArrowDown' ? 0 : 2)]?.focus();
			else if (event.key === 'Delete' && free()) act('Delete', page);
			else return;
			event.preventDefault();
		} else return;
		event.stopPropagation();
	});

	// ---- a page dragged: a copy under the pointer, a line where it goes
	body.addEventListener('pointerdown', (event) => {
		dragged = false;
		const item = (event.target as Element).closest<HTMLElement>('.oi-page-thumb')?.parentElement;
		if (!item || event.button !== 0 || event.pointerType === 'touch' || !free() || itemList().length < 2) return;
		event.preventDefault();
		item.focus({ preventScroll: true });
		const thumb = item.firstElementChild as HTMLElement;
		const page = Number(item.dataset.page);
		const line = document.createElement('div');
		line.className = 'oi-page-line';
		let ghost: ReturnType<typeof startDragGhost> | undefined;
		let before = page;
		const move = (next: PointerEvent): void => {
			if (!ghost) {
				if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < 5) return;
				ghost = startDragGhost(thumb, event.clientX, event.clientY);
				item.dataset.oiDragged = '';
				dragged = true;
				body.append(line);
			}
			ghost.move(next.clientX, next.clientY);
			const box = body.getBoundingClientRect();
			if (next.clientY < box.top + 30) body.scrollTop -= 12;
			else if (next.clientY > box.bottom - 30) body.scrollTop += 12;
			const list = itemList();
			const under = list.findIndex((other) => {
				const rect = other.getBoundingClientRect();
				return next.clientY < rect.top + rect.height / 2;
			});
			before = under < 0 ? list.length + 1 : under + 1;
			const at = list[before - 1]?.offsetTop ?? list.at(-1)!.offsetTop + list.at(-1)!.offsetHeight;
			line.style.top = `${at}px`;
			line.hidden = before === page || before === page + 1;
		};
		const end = (next: PointerEvent): void => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
			window.removeEventListener('keydown', stop, true);
			delete item.dataset.oiDragged;
			const goes = ghost && next.type === 'pointerup' && before !== page && before !== page + 1;
			ghost?.end(goes ? line : undefined);
			line.remove();
			if (!goes) return;
			const order = itemList().map((_, index) => index + 1).filter((other) => other !== page);
			order.splice(before > page ? before - 2 : before - 1, 0, page);
			arrangePage(info().note, info().key, order);
		};
		const stop = (key: KeyboardEvent): void => {
			if (key.key !== 'Escape') return;
			key.preventDefault();
			key.stopImmediatePropagation();
			end(new PointerEvent('pointercancel'));
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
		window.addEventListener('keydown', stop, true);
	});

	// ---- at the window's right: beside the page, or over it, above its bar
	const place = (): void => {
		const shown = area.offsetWidth > 0;
		element.style.display = shown ? '' : 'none';
		const beside = shown && !floats();
		element.toggleAttribute('data-oi-float', !beside);
		port.style.marginInlineEnd = beside ? `${listWidth}px` : '';
		if (!shown) return;
		const rect = port.getBoundingClientRect();
		if (beside) {
			Object.assign(element.style, { right: `${innerWidth - rect.right - listWidth}px`, top: `${rect.top}px`, bottom: `${innerHeight - rect.bottom}px` });
			return;
		}
		const bar = [...document.querySelectorAll<HTMLElement>('.oi-view-bar')].map((item) => item.getBoundingClientRect()).find((item) => item.width > 0 && item.left >= rect.left && item.right <= rect.right);
		const low = bar && bar.top > rect.top + rect.height / 2;
		element.style.right = `${innerWidth - rect.left - port.clientWidth + margin}px`;
		element.style.top = `${bar && !low ? bar.bottom + 8 : rect.top + 12}px`;
		element.style.bottom = `${innerHeight - (bar && low ? bar.top - 8 : rect.bottom - 12)}px`;
	};
	const size = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
	size?.observe(port);
	size?.observe(area);
	const onScroll = (): void => mark(true);
	port.addEventListener('scroll', onScroll, { passive: true });
	window.addEventListener('resize', place);
	function close(): void {
		open = undefined;
		clearTimeout(waiting);
		observer?.disconnect();
		size?.disconnect();
		port.removeEventListener('scroll', onScroll);
		window.removeEventListener('resize', place);
		port.style.marginInlineEnd = '';
		element.remove();
		area.dispatchEvent(new CustomEvent(pageListEvent));
	}
	open = { area, draw, close };
	place();
	draw();
	mark(true);
	area.dispatchEvent(new CustomEvent(pageListEvent));
}
