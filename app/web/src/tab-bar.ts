// Tabs, as in Obsidian and VS Code: every open note (or the graph) is a tab. Click to switch,
// × or a middle-click to close, drag to reorder (or to another pane's bar), + for a new note,
// right-click for more. Each pane has a bar of its own.

import { t } from '@octaether/core-sdk';
import { baseName, mediaKindOf, stemOf } from '@octaether/core-vault';
import { icon } from './icon';
import { escapeHtml } from './ui';
import type { Tab, Workspace } from './workspace';

export interface TabBarOption {
	workspace: Workspace;
	/** The pane whose tabs it shows (the one with the focus, when not given). */
	pane?(): string;
	/** A tab begins to be dragged (the app gets ready for it to land on a pane's side). */
	onDragStart?(): void;
	newNote(): void;
	closeTab(id: string): void;
	menu(tab: Tab, x: number, y: number): void;
	/** The color of a tab's note or file (its folder's), as CSS: some themes tint tabs with it. */
	color?(tab: Tab): string | undefined;
}

export function tabTitle(tab: Tab): string {
	if (tab.view === 'Graph') return t('Graph view');
	if (tab.view === 'Panel') return tab.panel?.title || t('New tab');
	// a file keeps its extension, as in Obsidian: "Cell.png" is a picture, "Cell" a note
	if (tab.view === 'File' && tab.file) return baseName(tab.file);
	return tab.note ? stemOf(tab.note.path) : t('New tab');
}

/** The icon before a tab's name: the graph, or the kind of file it shows. */
function tabIcon(tab: Tab): string {
	if (tab.view === 'Graph') return icon.Graph;
	if (tab.view === 'Panel') return icon.Chat;
	if (tab.view === 'File' && tab.file) return icon[mediaKindOf(tab.file) ?? 'File'];
	return '';
}

/** Where a tab dragged off the bars can land: a pane's side or middle (pane.ts gives it once loaded). */
export interface PaneDropTarget {
	/** Shows where the tab would go at this point; false when no pane is there. */
	over(x: number, y: number): boolean;
	/** Puts the tab there; false when no pane is there. */
	drop(x: number, y: number, tabId: string): boolean;
	clear(): void;
}

let paneDrop: PaneDropTarget | undefined;

export function setPaneDrop(target: PaneDropTarget): void {
	paneDrop = target;
}

/** Every bar on screen (one per pane), so a tab can move from one to another. */
const barSet = new Set<TabBar>();

/** How long a tab takes to glide into place. */
const motionMs = 180;
const reduceMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface TabDrag {
	id: string;
	home: TabBar;
	tab: HTMLElement;
	ghost: HTMLElement;
	/** Where in the tab the pointer took it. */
	grabX: number;
	grabY: number;
	width: number;
	x: number;
	y: number;
	frame: number;
	/** The bar under the pointer and where in it the tab would go (among its other tabs). */
	target: { bar: TabBar; index: number } | undefined;
	/** The other tabs of the bar it is over, where they stood before moving aside. */
	rectList: { tab: HTMLElement; left: number; right: number }[];
	rectBar: TabBar | undefined;
}

let drag: TabDrag | undefined;
/** A click right after a drag ends is not a click on a tab. */
let swallowClick = false;

export class TabBar {
	private get paneId(): string {
		return this.option.pane?.() ?? this.option.workspace.paneId;
	}

	constructor(
		readonly element: HTMLElement,
		readonly option: TabBarOption,
	) {
		element.addEventListener('click', (event) => {
			const target = event.target as Element;
			const close = target.closest<HTMLElement>('[data-close]');
			if (close) {
				option.closeTab(close.dataset.close!);
				return;
			}
			if (target.closest('.tab-new')) {
				option.workspace.focusPane(this.paneId);
				option.newNote();
				return;
			}
			const tab = target.closest<HTMLElement>('.tab');
			if (tab) option.workspace.activateTab(tab.dataset.id!);
		});
		// a middle-click closes a tab, as in a browser
		element.addEventListener('mousedown', (event) => {
			if (event.button === 1 && (event.target as Element).closest('.tab')) event.preventDefault();
		});
		element.addEventListener('auxclick', (event) => {
			const tab = (event.target as Element).closest<HTMLElement>('.tab');
			if (event.button === 1 && tab) {
				event.preventDefault();
				option.closeTab(tab.dataset.id!);
			}
		});
		element.addEventListener('contextmenu', (event) => {
			const tab = (event.target as Element).closest<HTMLElement>('.tab');
			const item = tab && option.workspace.tabList.find((entry) => entry.id === tab.dataset.id);
			if (!item) return;
			event.preventDefault();
			option.menu(item, event.clientX, event.clientY);
		});
		element.addEventListener('dblclick', (event) => {
			if ((event.target as Element).closest('.tab, button')) return;
			option.workspace.focusPane(this.paneId);
			option.newNote();
		});
		this.bindDrag();
		barSet.add(this);
	}

	/** This bar's pane. */
	get pane(): string {
		return this.paneId;
	}

	/** Gone from the screen (a pane closed). */
	destroy(): void {
		barSet.delete(this);
	}

	/**
	 * Drag a tab: it lifts off after a few pixels (on touch, after a short hold) and follows the pointer;
	 * the tabs of the bar under it slide aside to show where it goes; over a pane, the pane shows the
	 * side it would take. Let go and it glides into place; Esc puts it back.
	 */
	private bindDrag(): void {
		const element = this.element;
		element.addEventListener(
			'click',
			(event) => {
				if (!swallowClick) return;
				swallowClick = false;
				event.stopPropagation();
				event.preventDefault();
			},
			true,
		);
		element.addEventListener('pointerdown', (event) => {
			const tab = (event.target as Element).closest<HTMLElement>('.tab');
			if (!tab || drag || (event.target as Element).closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
			// the panes' code loads now, so a drag over a pane is ready when it gets there
			this.option.onDragStart?.();
			const start = { x: event.clientX, y: event.clientY };
			const touch = event.pointerType !== 'mouse';
			let ready = !touch;
			const holdTimer = touch ? window.setTimeout(() => (ready = true), 300) : undefined;
			const move = (moveEvent: PointerEvent): void => {
				if (moveEvent.pointerId !== event.pointerId) return;
				const far = Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y);
				if (!drag) {
					// a finger moving before the hold scrolls the tabs instead
					if (!ready && far > 8) return stop();
					if (!ready || far < 5) return;
					this.lift(tab, event.clientX, event.clientY);
				}
				moveEvent.preventDefault();
				follow(moveEvent.clientX, moveEvent.clientY);
			};
			const up = (upEvent: PointerEvent): void => {
				if (upEvent.pointerId !== event.pointerId) return;
				stop();
				if (drag) land(upEvent.type === 'pointercancel' ? undefined : { x: upEvent.clientX, y: upEvent.clientY });
			};
			const key = (keyEvent: KeyboardEvent): void => {
				if (keyEvent.key !== 'Escape' || !drag) return;
				keyEvent.preventDefault();
				keyEvent.stopPropagation();
				stop();
				land(undefined);
			};
			// while a tab is held on touch, the page doesn't scroll
			const holdStill = (touchEvent: TouchEvent): void => {
				if (drag) touchEvent.preventDefault();
			};
			const stop = (): void => {
				window.clearTimeout(holdTimer);
				document.removeEventListener('pointermove', move);
				document.removeEventListener('pointerup', up);
				document.removeEventListener('pointercancel', up);
				document.removeEventListener('keydown', key, true);
				document.removeEventListener('touchmove', holdStill);
			};
			document.addEventListener('pointermove', move);
			document.addEventListener('pointerup', up);
			document.addEventListener('pointercancel', up);
			document.addEventListener('keydown', key, true);
			document.addEventListener('touchmove', holdStill, { passive: false });
		});
	}

	/** The tab lifts: a copy of it follows the pointer, the tab itself leaves an empty place. */
	private lift(tab: HTMLElement, x: number, y: number): void {
		const rect = tab.getBoundingClientRect();
		const ghost = tab.cloneNode(true) as HTMLElement;
		ghost.classList.add('tab-ghost');
		ghost.classList.remove('born');
		ghost.style.width = `${rect.width}px`;
		ghost.style.height = `${rect.height}px`;
		document.body.append(ghost);
		tab.classList.add('dragging');
		document.body.classList.add('tab-dragging');
		drag = { id: tab.dataset.id!, home: this, tab, ghost, grabX: x - rect.left, grabY: y - rect.top, width: rect.width, x, y, frame: 0, target: undefined, rectList: [], rectBar: undefined };
		placeGhost();
		// the lift itself: a small rise, eased
		requestAnimationFrame(() => ghost.classList.add('lifted'));
	}

	/** This bar's tabs, other than the one dragged. */
	tabElementList(): HTMLElement[] {
		return [...this.element.querySelectorAll<HTMLElement>('.tab-list > .tab')].filter((tab) => tab !== drag?.tab);
	}

	render(): void {
		const workspace = this.option.workspace;
		const activeId = workspace.activeTabOf(this.paneId)?.id;
		const html = workspace
			.paneTabList(this.paneId)
			.map((tab) => {
				const title = tabTitle(tab);
				const note = tab.view === 'Note' ? tab.note : undefined;
				const dirty = note !== undefined && (note.saveState === 'Unsaved' || note.saveState === 'Download' || note.saveState === 'Failed');
				const active = tab.id === activeId;
				const tip = tab.view === 'Graph' ? t('Graph view') : tab.view === 'Panel' ? title : tab.view === 'File' ? (tab.file ?? title) : (tab.note?.path ?? title);
				const glyph = tabIcon(tab);
				const color = this.option.color?.(tab);
				return (
					`<div class="tab${active ? ' active' : ''}${dirty ? ' dirty' : ''}${note?.savedText === undefined && note?.autoNamed ? ' pending' : ''}${bornAgo(tab.id) !== undefined ? ' born' : ''}" role="tab" data-oi-part="Tab" aria-selected="${active}"${active ? ' data-active' : ''} data-id="${tab.id}" title="${escapeHtml(tip)}"${color || bornAgo(tab.id) !== undefined ? ` style="${color ? `--oi-folder-color: ${escapeHtml(color)};` : ''}${bornAgo(tab.id) !== undefined ? `animation-delay: -${bornAgo(tab.id)}ms` : ''}"` : ''}>` +
					(glyph ? `<span class="tab-icon">${glyph}</span>` : '') +
					`<span class="tab-title">${escapeHtml(title)}</span>` +
					`<span class="tab-dirty" aria-hidden="true"></span>` +
					`<button type="button" class="tab-close" data-close="${tab.id}" title="${escapeHtml(t('Close'))}" aria-label="${escapeHtml(t('Close'))} ${escapeHtml(title)}">${icon.Close}</button>` +
					'</div>'
				);
			})
			.join('');
		this.element.innerHTML = `<div class="tab-list" role="tablist">${html}</div><button type="button" class="tab-new" title="${escapeHtml(t('New note'))}" aria-label="${escapeHtml(t('New note'))}">${icon.Plus}</button>`;
		// the open tab's color under the whole row, as OneNote's sections (the Section tabs draw it)
		const activeTab = workspace.activeTabOf(this.paneId);
		const activeColor = activeTab ? this.option.color?.(activeTab) : undefined;
		if (activeColor) this.element.style.setProperty('--oi-tab-section', activeColor);
		else this.element.style.removeProperty('--oi-tab-section');

		this.element.querySelector('.tab.active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	}
}

/** Tabs that appeared just now, and when: they grow in (see `announceTab`). */
const bornMap = new Map<string, number>();
const bornMs = 220;

/** The next time this tab is drawn, it grows in (a tab opened by a double-click, say). */
export function announceTab(id: string): void {
	if (!reduceMotion()) bornMap.set(id, 0);
}

/**
 * How long ago a tab began to grow in (undefined: it isn't). A bar drawn again while it grows
 * draws it where its growing has got to, so the animation carries on instead of starting over.
 */
function bornAgo(id: string): number | undefined {
	const start = bornMap.get(id);
	if (start === undefined) return undefined;
	const now = performance.now();
	if (start === 0) {
		bornMap.set(id, now);
		return 0;
	}
	if (now - start >= bornMs) {
		bornMap.delete(id);
		return undefined;
	}
	return Math.round(now - start);
}

/** Puts the copy of the dragged tab under the pointer. */
function placeGhost(): void {
	if (!drag) return;
	drag.ghost.style.transform = `translate3d(${drag.x - drag.grabX}px, ${drag.y - drag.grabY}px, 0)`;
}

/** Puts the tabs of every bar back where they stand. */
function unshift(): void {
	for (const bar of barSet) for (const tab of bar.element.querySelectorAll<HTMLElement>('.tab-list > .tab')) tab.style.transform = '';
	if (drag) {
		drag.rectList = [];
		drag.rectBar = undefined;
	}
}

/** The pointer moved with a tab: the copy follows, and the bar or pane under it shows where it would go (once a frame). */
function follow(x: number, y: number): void {
	if (!drag) return;
	drag.x = x;
	drag.y = y;
	if (drag.frame) return;
	drag.frame = requestAnimationFrame(() => {
		if (!drag) return;
		drag.frame = 0;
		placeGhost();
		const under = document.elementFromPoint(drag.x, drag.y);
		const barElement = under?.closest<HTMLElement>('.tab-bar');
		const bar = barElement ? [...barSet].find((item) => item.element === barElement) : undefined;
		if (bar) {
			paneDrop?.clear();
			aim(bar, drag.x);
			return;
		}
		if (drag.target || drag.rectBar) {
			drag.target = undefined;
			unshift();
		}
		paneDrop?.over(drag.x, drag.y);
	});
}

/** Over a bar: where the tab would go, and the tabs between slide aside to make room. */
function aim(bar: TabBar, x: number): void {
	const d = drag;
	if (!d) return;
	if (d.rectBar !== bar) {
		unshift();
		d.rectBar = bar;
		d.rectList = bar.tabElementList().map((tab) => {
			const rect = tab.getBoundingClientRect();
			return { tab, left: rect.left, right: rect.right };
		});
	}
	const list = d.rectList;
	let index = list.findIndex((entry) => x < (entry.left + entry.right) / 2);
	if (index < 0) index = list.length;
	d.target = { bar, index };
	const room = d.width + 2;
	// in its own bar the tab still holds its place: the tabs between there and here slide across it
	const own = bar === d.home ? ownIndex(d) : undefined;
	list.forEach((entry, at) => {
		let shift = 0;
		if (own === undefined) shift = at >= index ? room : 0;
		else if (at >= index && at < own) shift = room;
		else if (at < index && at >= own) shift = -room;
		entry.tab.style.transform = shift ? `translateX(${shift}px)` : '';
	});
}

/** Where the dragged tab stands among the other tabs of its own bar. */
function ownIndex(d: TabDrag): number {
	const left = d.tab.getBoundingClientRect().left;
	const at = d.rectList.findIndex((entry) => entry.left > left);
	return at < 0 ? d.rectList.length : at;
}

/** Where the dragged tab will sit in the bar it is over (its left edge and top). */
function slotOf(d: TabDrag, target: { bar: TabBar; index: number }): { left: number; top: number } {
	const list = d.rectList;
	if (target.bar === d.home) {
		const own = d.tab.getBoundingClientRect();
		const from = ownIndex(d);
		if (target.index === from) return { left: own.left, top: own.top };
		if (target.index < from) return { left: list[target.index]!.left, top: own.top };
		return { left: list[target.index - 1]!.right - d.width, top: own.top };
	}
	const top = (list[0]?.tab.getBoundingClientRect() ?? target.bar.element.getBoundingClientRect()).top;
	if (target.index < list.length) return { left: list[target.index]!.left, top };
	const last = list.at(-1);
	return { left: last ? last.right + 2 : target.bar.element.getBoundingClientRect().left + 8, top };
}

/** Let go (or put back, without a point): the tab glides into its place, or onto a pane. */
function land(point: { x: number; y: number } | undefined): void {
	const d = drag;
	if (!d) return;
	cancelAnimationFrame(d.frame);
	d.frame = 0;
	swallowClick = point !== undefined;
	window.setTimeout(() => (swallowClick = false), 0);
	const finish = (then?: () => void): void => {
		d.ghost.remove();
		d.tab.classList.remove('dragging');
		document.body.classList.remove('tab-dragging');
		unshift();
		drag = undefined;
		then?.();
	};
	const glide = (to: { left: number; top: number }, then?: () => void, fade = false): void => {
		if (reduceMotion()) return finish(then);
		d.ghost.classList.add('settling');
		d.ghost.style.transform = `translate3d(${to.left}px, ${to.top}px, 0)${fade ? ' scale(0.9)' : ''}`;
		if (fade) d.ghost.style.opacity = '0';
		window.setTimeout(() => finish(then), motionMs);
	};
	// where it is let go may differ from the last frame seen
	if (point) {
		const under = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('.tab-bar');
		const bar = under ? [...barSet].find((item) => item.element === under) : undefined;
		if (bar) aim(bar, point.x);
		else d.target = undefined;
	}
	const target = point ? d.target : undefined;
	if (target) {
		const workspace = target.bar.option.workspace;
		const same = target.bar === d.home && ownIndex(d) === target.index;
		glide(slotOf(d, target), () => {
			if (!same) workspace.moveTab(d.id, target.index, target.bar.pane);
		});
		return;
	}
	if (point && paneDrop?.over(point.x, point.y)) {
		const id = d.id;
		glide({ left: point.x - d.grabX, top: point.y - d.grabY }, () => {
			paneDrop?.drop(point.x, point.y, id);
			paneDrop?.clear();
		}, true);
		return;
	}
	paneDrop?.clear();
	// back where it was
	const home = d.tab.getBoundingClientRect();
	glide({ left: home.left, top: home.top });
}
