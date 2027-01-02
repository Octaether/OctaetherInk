// Popup menu and modal. Everything floats above the page (nothing pushes the note down).
// Popups are marked data-oi-keep-editor so using them doesn't close the block editor.

import { escapeHtml, lookup, t } from '@octaether/core-sdk';
import { icon, markIcon } from './icon';

export interface MenuItem {
	title: string;
	/** A short line under the title saying what it does. */
	explain?: string;
	/** A short glyph, or trusted markup from this app: one of our SVG icons, or MathML the Math module drew. */
	icon?: string;
	/** Right-aligned hint, usually the hotkey. */
	hint?: string;
	keywordList?: readonly string[];
	danger?: boolean;
	separatorBefore?: boolean;
	/** The menu stays open after it runs (a switch, a choice), redrawn from the option's `refresh`. */
	stay?: boolean;
	run?(): void;
	itemList?: MenuItem[];
	/** A heading the item sits under (the module that gives a block); with a search, shown at the right instead. */
	group?: string;
	/** The title is a name of yours (a vault, a note, a column), or already in your language: shown as it is. */
	literal?: boolean;
	/** An × at the row's end (on hover) that takes the item off a list; the menu stays open without it. */
	remove?: { title: string; run(): void };
}

export interface MenuOption {
	x: number;
	y: number;
	/** Show a search field at the top (block menu, color list). */
	search?: boolean;
	/** The query is typed somewhere else (the "/" menu types into the block editor). */
	externalQuery?: boolean;
	/** Nothing is picked until an arrow key: Enter and Tab stay with the field (a field that suggests, where what is typed may be new). */
	free?: boolean;
	emptyText?: string;
	onClose?(): void;
	/** The items anew after one that stays runs (a check moved). */
	refresh?(): MenuItem[];
}

function layer(): HTMLElement {
	return document.getElementById('layer')!;
}

let openMenuList: Menu[] = [];
/** The button an open menu came from, while it is pressed again: the press puts the menu away, and its click doesn't bring it back. */
let pressedAgain: Element | undefined;

/** The top-level menu that is open, if any. */
export function currentMenu(): Menu | undefined {
	return openMenuList[0];
}

export function closeAllMenu(): void {
	for (const menu of [...openMenuList].reverse()) menu.close();
}

/** A hint that is a key (`Ctrl+D`, `⌘K`, `F2`), which a touch screen leaves out. */
const keyPattern = /^(?:(?:Ctrl|Alt|Shift|Cmd|Option)\b|[⌘⌥⇧⌃]|F\d{1,2}$|(?:Del|Delete|Tab|Enter|Esc)$)/;

/** How high a menu goes: below a phone's clock. */
function topEdge(): number {
	const app = document.querySelector('.app');
	return 8 + ((app && Number.parseFloat(getComputedStyle(app).paddingTop)) || 0);
}

/** What is seen of the window's height: less while a phone's keyboard is up. */
function seenHeight(): number {
	const root = document.documentElement;
	return Number.parseFloat(root.style.getPropertyValue('--oi-view-height')) || root.clientHeight;
}

export class Menu {
	readonly element: HTMLElement;
	private readonly listElement: HTMLElement;
	private readonly searchElement: HTMLInputElement | undefined;
	private visibleList: MenuItem[] = [];
	private query = '';
	private active = 0;
	private child: Menu | undefined;
	private closed = false;
	/** The button whose click opened it. */
	private readonly from: Element | undefined;
	private readonly onOutside = (event: PointerEvent): void => {
		const target = event.target as Node;
		if (openMenuList.some((menu) => menu.element.contains(target))) return;
		if (this.from?.contains(target)) {
			pressedAgain = this.from;
			window.addEventListener('pointerup', () => setTimeout(() => (pressedAgain = undefined)), { once: true, capture: true });
		}
		closeAllMenu();
	};

	constructor(
		readonly itemList: MenuItem[],
		readonly option: MenuOption,
		readonly parent?: Menu,
	) {
		if (!parent) closeAllMenu();
		const click = window.event?.type === 'click' ? (window.event.target as Element | null) : undefined;
		this.from = (!parent && click?.closest?.('button')) || undefined;
		this.element = document.createElement('div');
		this.element.className = 'menu';
		this.element.dataset.oiPart = 'Menu';
		this.element.setAttribute('role', 'menu');
		this.element.dataset.oiKeepEditor = '';
		if (option.search) {
			this.searchElement = document.createElement('input');
			this.searchElement.className = 'menu-search';
			this.searchElement.placeholder = t('Search');
			this.searchElement.setAttribute('aria-label', t('Search'));
			this.searchElement.addEventListener('input', () => this.setQuery(this.searchElement!.value));
			this.searchElement.addEventListener('keydown', (event) => {
				if (this.handleKey(event)) event.preventDefault();
			});
			this.element.append(this.searchElement);
		}
		this.listElement = document.createElement('div');
		this.listElement.className = 'menu-list';
		this.element.append(this.listElement);
		this.element.addEventListener('keydown', (event) => {
			if (event.target !== this.searchElement && this.handleKey(event)) event.preventDefault();
		});
		layer().append(this.element);
		openMenuList.push(this);
		this.setQuery('');
		this.place(option.x, option.y);
		// (on the window: a tool on a canvas takes a press before the page hears of it)
		if (!parent) window.addEventListener('pointerdown', this.onOutside, true);
		if (this.from && this.from === pressedAgain) {
			this.close();
			return;
		}
		if (this.searchElement) this.searchElement.focus();
		else if (!option.externalQuery) {
			this.element.tabIndex = -1;
			this.element.focus({ preventScroll: true });
		}
	}

	/** Opens at (x, y); with no room below, it ends at `above` instead (default: y). */
	place(x: number, y: number, above = y): void {
		this.element.style.left = `${x}px`;
		this.element.style.top = `${y}px`;
		this.element.style.maxHeight = '';
		const rect = this.element.getBoundingClientRect();
		const width = document.documentElement.clientWidth;
		const height = seenHeight();
		const top = topEdge();
		if (rect.right > width - 8) this.element.style.left = `${Math.max(8, width - rect.width - 8)}px`;
		if (rect.bottom <= height - 8) return;
		// no room below: above, if it fits there; else on the roomier side, shorter (it scrolls), never over
		// what is between (the line being typed)
		const roomBelow = height - 8 - y;
		const roomAbove = above - 4 - top;
		if (rect.height <= roomAbove || roomAbove > roomBelow) {
			const shown = Math.min(rect.height, roomAbove);
			if (shown < rect.height) this.element.style.maxHeight = `${Math.max(80, shown)}px`;
			this.element.style.top = `${Math.max(top, above - 4 - shown)}px`;
		} else this.element.style.maxHeight = `${Math.max(80, roomBelow)}px`;
	}

	setQuery(query: string): void {
		const text = query.trim().toLowerCase();
		this.query = text;
		// best first: title starts with the query, a title word does, the title contains it, then keywords
		const rank = (item: MenuItem): number => {
			const title = item.title.toLowerCase();
			if (title.startsWith(text)) return 0;
			if (title.split(/[\s-]+/).some((word) => word.startsWith(text))) return 1;
			if (title.includes(text)) return 2;
			const keywordList = (item.keywordList ?? []).map((word) => word.toLowerCase());
			if (keywordList.some((word) => word.startsWith(text))) return 3;
			return keywordList.some((word) => word.includes(text)) ? 4 : -1;
		};
		this.visibleList = text === ''
			? this.itemList
			: this.itemList
					.map((item, index) => ({ item, index, score: rank(item) }))
					.filter((entry) => entry.score >= 0)
					.sort((a, b) => a.score - b.score || a.index - b.index)
					.map((entry) => entry.item);
		this.active = this.option.free ? -1 : 0;
		this.render();
	}

	/** Keys for the menu; returns true when handled. Works for keys routed from the editor too. */
	handleKey(event: KeyboardEvent): boolean {
		if (this.child) return this.child.handleKey(event);
		switch (event.key) {
			case 'ArrowDown':
				this.move(1);
				return true;
			case 'ArrowUp':
				this.move(-1);
				return true;
			// a long list (the math symbols): a page at a time, or to either end
			case 'PageDown':
			case 'PageUp':
			case 'Home':
			case 'End': {
				if (this.visibleList.length === 0) return false;
				const last = this.visibleList.length - 1;
				const at = Math.max(0, this.active);
				this.active = event.key === 'Home' ? 0 : event.key === 'End' ? last : Math.min(last, Math.max(0, at + (event.key === 'PageDown' ? 8 : -8)));
				this.render();
				this.rowOf(this.active)?.scrollIntoView({ block: 'nearest' });
				return true;
			}
			case 'Enter':
			case 'Tab':
				if (this.active < 0) return false;
				this.runActive();
				return true;
			case 'ArrowRight':
				if (this.visibleList[this.active]?.itemList) {
					this.openChild(this.active);
					return true;
				}
				return false;
			case 'ArrowLeft':
				if (this.parent) {
					this.close();
					return true;
				}
				return false;
			case 'Escape':
				this.close();
				return true;
			default:
				return false;
		}
	}

	close(): void {
		if (this.closed) return;
		this.closed = true;
		this.child?.close();
		this.element.remove();
		openMenuList = openMenuList.filter((menu) => menu !== this);
		if (this.parent) this.parent.child = undefined;
		else window.removeEventListener('pointerdown', this.onOutside, true);
		this.option.onClose?.();
	}

	private move(step: number): void {
		if (this.visibleList.length === 0) return;
		if (this.active < 0 && step < 0) this.active = 0;
		this.active = (this.active + step + this.visibleList.length) % this.visibleList.length;
		this.render();
		this.rowOf(this.active)?.scrollIntoView({ block: 'nearest' });
	}

	private runActive(): void {
		const item = this.visibleList[this.active];
		if (!item) return;
		if (item.itemList) {
			this.openChild(this.active);
			return;
		}
		let root: Menu = this;
		while (root.parent) root = root.parent;
		if (item.stay && root.option.refresh) {
			// a switch: the menu stays for the next one, its checks redrawn once the change has landed
			item.run?.();
			requestAnimationFrame(() => {
				if (!root.closed) root.replace(root.option.refresh!());
			});
			return;
		}
		closeAllMenu();
		item.run?.();
	}

	/** New items in place, where the pointer was; an open submenu takes its own new items. */
	replace(itemList: MenuItem[]): void {
		const active = this.active;
		this.itemList.splice(0, this.itemList.length, ...itemList);
		this.setQuery(this.query);
		this.active = Math.min(active, this.visibleList.length - 1);
		this.render();
		if (!this.child) return;
		const next = this.visibleList[this.childIndex]?.itemList;
		if (next) this.child.replace(next);
		else this.child.close();
	}

	private childIndex = -1;

	private openChild(index: number): void {
		const item = this.visibleList[index];
		const row = this.rowOf(index);
		if (!item?.itemList || !row) return;
		if (this.child && this.childIndex === index) return;
		this.childIndex = index;
		this.child?.close();
		const rect = row.getBoundingClientRect();
		this.child = new Menu(item.itemList, { x: rect.right - 4, y: rect.top - 4 }, this);
		// no room on the right (a menu at the window's edge): it opens on the left, never over its own row
		const width = this.child.element.getBoundingClientRect().width;
		if (rect.right - 4 + width > document.documentElement.clientWidth - 8) {
			const parent = this.element.getBoundingClientRect();
			this.child.element.style.left = `${Math.max(8, parent.left - width + 4)}px`;
		}
	}

	/** An item's row (headings and separators sit between rows). */
	private rowOf(index: number): HTMLElement | undefined {
		return this.listElement.querySelector<HTMLElement>(`.menu-item[data-index="${index}"]`) ?? undefined;
	}

	private render(): void {
		if (this.visibleList.length === 0) {
			this.listElement.innerHTML = `<div class="menu-empty">${escapeHtml(this.option.emptyText ?? t('Nothing matches'))}</div>`;
			return;
		}
		let lastGroup: string | undefined;
		// the app's own words in your language; names of yours (literal) as they are
		const word = (text: string, item: MenuItem): string => (item.literal ? text : (lookup(text) ?? text));
		this.listElement.innerHTML = this.visibleList
			.map((source, index) => {
				const item: MenuItem = { ...source, title: word(source.title, source), ...(source.explain ? { explain: word(source.explain, source) } : {}), ...(source.hint ? { hint: word(source.hint, source) } : {}), ...(source.group !== undefined ? { group: word(source.group, source) } : {}) };
				// grouped under a heading while nothing is typed; the group at the right while searching
				const grouped = item.group !== undefined && this.query === '';
				const heading = grouped && item.group !== lastGroup ? `<div class="menu-group" role="presentation">${escapeHtml(item.group!)}</div>` : '';
				lastGroup = item.group;
				const hint = item.hint ?? (!grouped && item.group ? item.group : undefined);
				// an icon of ours (SVG), a symbol drawn as math (MathML from the Math module), or a glyph
				const glyph = item.icon ? (item.icon.startsWith('<svg') ? item.icon : item.icon.startsWith('<math') ? `<span class="menu-glyph menu-glyph-math">${item.icon}</span>` : `<span class="menu-glyph">${escapeHtml(item.icon)}</span>`) : '<span class="menu-glyph"></span>';
				const title = item.explain ? `<span class="menu-title">${escapeHtml(item.title)}<span class="menu-explain">${escapeHtml(item.explain)}</span></span>` : `<span class="menu-title">${escapeHtml(item.title)}</span>`;
				return `${heading}${item.separatorBefore && index > 0 && !heading ? '<div class="menu-separator"></div>' : ''}<div class="menu-item${grouped ? ' menu-item-grouped' : ''}${index === this.active ? ' active' : ''}${item.danger ? ' danger' : ''}" role="menuitem" data-index="${index}">${glyph}${title}${hint ? `<span class="menu-hint${keyPattern.test(hint) ? ' menu-key' : ''}">${escapeHtml(hint)}</span>` : ''}${item.itemList ? `<span class="menu-chevron">${icon.Chevron}</span>` : ''}${item.remove ? `<button type="button" class="menu-remove" data-remove="${index}" title="${escapeHtml(t(item.remove.title))}" aria-label="${escapeHtml(t(item.remove.title))}">${markIcon.Cross}</button>` : ''}</div>`;
			})
			.join('');
		for (const row of this.listElement.querySelectorAll<HTMLElement>('.menu-item')) {
			const index = Number(row.dataset.index);
			row.addEventListener('pointerenter', () => {
				this.active = index;
				for (const other of this.listElement.querySelectorAll('.menu-item.active')) other.classList.remove('active');
				row.classList.add('active');
				if (this.visibleList[index]?.itemList) this.openChild(index);
				else this.child?.close();
			});
			// pointerdown keeps the text selection and the editor focus
			row.addEventListener('pointerdown', (event) => event.preventDefault());
			row.addEventListener('click', (event) => {
				const remove = (event.target as Element).closest<HTMLElement>('[data-remove]');
				if (remove) {
					// off the list: the row goes, the menu stays open
					const item = this.visibleList[index]!;
					item.remove?.run();
					const at = this.itemList.indexOf(item);
					if (at >= 0) this.itemList.splice(at, 1);
					this.setQuery(this.query);
					return;
				}
				this.active = index;
				this.runActive();
			});
		}
	}
}

/** A centred dialog over a dimmed page; returns a function that closes it. */
export function openModal(className: string, build: (body: HTMLElement, close: () => void) => void, onClose?: () => void): () => void {
	closeAllMenu();
	const backdrop = document.createElement('div');
	backdrop.className = 'modal-backdrop';
	const modal = document.createElement('div');
	modal.className = `modal ${className}`;
	modal.dataset.oiPart = 'Modal';
	modal.setAttribute('role', 'dialog');
	modal.setAttribute('aria-modal', 'true');
	modal.dataset.oiKeepEditor = '';
	backdrop.append(modal);
	let closed = false;
	const close = (): void => {
		if (closed) return;
		closed = true;
		backdrop.remove();
		document.removeEventListener('keydown', onKey, true);
		onClose?.();
	};
	const onKey = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && !currentMenu()) {
			event.preventDefault();
			event.stopPropagation();
			close();
		}
	};
	backdrop.addEventListener('pointerdown', (event) => {
		if (event.target === backdrop) close();
	});
	document.addEventListener('keydown', onKey, true);
	layer().append(backdrop);
	build(modal, close);
	return close;
}

/** A yes/no question in a small dialog; resolves true for the action, false for Cancel or Esc. */
export function confirmDialog(message: string, action = t('OK'), danger = false): Promise<boolean> {
	return new Promise((resolve) => {
		let answer = false;
		openModal(
			'dialog-modal',
			(modal, close) => {
				modal.innerHTML = `<p class="dialog-text">${escapeHtml(message)}</p><div class="dialog-row"><button type="button" class="dialog-button" data-answer="No">${escapeHtml(t('Cancel'))}</button><button type="button" class="dialog-button primary${danger ? ' danger' : ''}" data-answer="Yes">${escapeHtml(action)}</button></div>`;
				for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-answer]')) {
					button.addEventListener('click', () => {
						answer = button.dataset.answer === 'Yes';
						close();
					});
				}
				modal.querySelector<HTMLButtonElement>('[data-answer="Yes"]')!.focus();
			},
			() => resolve(answer),
		);
	});
}

/** Asks for a line of text; resolves undefined on Cancel. */
export function promptDialog(message: string, value = '', action = t('OK')): Promise<string | undefined> {
	return new Promise((resolve) => {
		let answer: string | undefined;
		openModal(
			'dialog-modal',
			(modal, close) => {
				modal.innerHTML = `<p class="dialog-text">${escapeHtml(message)}</p><input class="dialog-input" aria-label="${escapeHtml(message)}"><div class="dialog-row"><button type="button" class="dialog-button" data-answer="No">${escapeHtml(t('Cancel'))}</button><button type="button" class="dialog-button primary" data-answer="Yes">${escapeHtml(action)}</button></div>`;
				const input = modal.querySelector<HTMLInputElement>('.dialog-input')!;
				input.value = value;
				const finish = (keep: boolean): void => {
					answer = keep ? input.value : undefined;
					close();
				};
				input.addEventListener('keydown', (event) => {
					if (event.key === 'Enter') finish(true);
				});
				for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-answer]')) button.addEventListener('click', () => finish(button.dataset.answer === 'Yes'));
				input.focus();
				input.select();
			},
			() => resolve(answer),
		);
	});
}

/** A button in a toast: Undo after a delete, Reload after an update. */
export interface ToastAction {
	title: string;
	run(): void;
	/** A toast with the same key takes the place of the one still shown (the same message never stacks). */
	key?: string;
}

/**
 * A short message at the bottom of the window that fades away (after 3.2 s, or 8 s with an
 * action). An action is a button in it; the toast stays while the pointer is over it. Only its
 * buttons take clicks: a click anywhere else on it goes to what is under it, and × closes it.
 */
export function toast(message: string, time?: number, action?: ToastAction): void {
	// messages stack at the bottom instead of covering each other
	let stack = document.getElementById('toastStack');
	if (!stack) {
		stack = document.createElement('div');
		stack.id = 'toastStack';
		stack.className = 'toast-stack';
		layer().append(stack);
	}
	if (action?.key) for (const old of stack.querySelectorAll<HTMLElement>('.toast[data-key]')) if (old.dataset.key === action.key) old.remove();
	const element = document.createElement('div');
	element.className = 'toast';
	if (action?.key) element.dataset.key = action.key;
	element.setAttribute('role', 'status');
	element.textContent = message;
	let timerList: ReturnType<typeof setTimeout>[] = [];
	const fade = (after: number): void => {
		timerList = [setTimeout(() => element.classList.add('toast-out'), after), setTimeout(() => element.remove(), after + 400)];
	};
	if (action) {
		element.classList.add('has-action');
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'toast-action';
		button.textContent = action.title;
		button.addEventListener('click', () => {
			for (const timer of timerList) clearTimeout(timer);
			element.remove();
			action.run();
		});
		element.append(button);
		const close = document.createElement('button');
		close.type = 'button';
		close.className = 'toast-close';
		close.setAttribute('aria-label', t('Close'));
		close.title = t('Close');
		close.textContent = '×';
		close.addEventListener('click', () => {
			for (const timer of timerList) clearTimeout(timer);
			element.remove();
		});
		element.append(close);
		for (const target of [button, close]) {
			target.addEventListener('pointerenter', () => {
				for (const timer of timerList) clearTimeout(timer);
				element.classList.remove('toast-out');
			});
			target.addEventListener('pointerleave', () => fade(2500));
		}
	}
	stack.append(element);
	fade(time ?? (action ? 8000 : 3200));
}

export { escapeHtml };
