// The top of a note, as in Obsidian: its name, which is the file's name (editing it renames the
// file, and Ctrl+Z renames it back). Under it, while the note has no Property block, a quiet
// "+ Add property". The note's own header (Created, Id, Format) belongs to the app and shows only
// in the Source view; a note that keeps fields of its own there gets an offer to move them into
// a Property block. An empty note offers its page layout: a document (Flow) or a wall of cards
// (Masonry); the note's ⋯ menu changes it later.

import type { BlockNode } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { t } from '@octaether/core-sdk';
import { escapeHtml } from './ui';

export interface NoteHeadOption {
	model(): NoteModel | undefined;
	/** The note's name as shown (the file's name without .oi). */
	name(): string;
	readOnly(): boolean;
	/** Rename; resolves false when the name was refused (it then reverts). */
	rename(name: string): Promise<boolean>;
	/** Enter in the name: go on writing in the note. */
	onTitleDone(): void;
	addProperty(): void;
	moveHeaderProperty(): void;
	/** The note's page layout, and choosing one (an empty note offers the choice). */
	pageLayout(): 'Flow' | 'Masonry' | 'Board' | 'Page' | 'Canvas';
	setPageLayout(layout: 'Flow' | 'Masonry' | 'Page' | 'Canvas'): void;
}

/** Fields of the note's header that the app manages (Layout: the page layout, in the note's menu). */
export const systemKeySet: ReadonlySet<string> = new Set(['Id', 'Format', 'Created', 'Layout', 'Theme']);

/** The first Property block of a note, at any depth. */
export function propertyBlockOf(model: NoteModel): BlockNode | undefined {
	const find = (list: readonly BlockNode[]): BlockNode | undefined => {
		for (const node of list) {
			if (node.type === 'Property') return node;
			const inner = find(node.childList);
			if (inner) return inner;
		}
		return undefined;
	};
	return find(model.document.itemList);
}

/** Fields of your own kept in the note's header (older notes, or notes from elsewhere). */
export function headerKeyList(model: NoteModel): string[] {
	return (model.document.front?.entryList ?? []).flatMap((entry) => (entry.kind === 'Pair' && !systemKeySet.has(entry.key!) ? [entry.key!] : []));
}

/** A note with nothing written in it yet: no blocks, or one empty paragraph. */
export function isEmptyNote(model: NoteModel): boolean {
	const list = model.document.itemList;
	return list.length === 0 || (list.length === 1 && list[0]!.type === 'Text' && list[0]!.body.trim() === '' && list[0]!.childList.length === 0);
}

const layoutPicture = {
	Flow: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14M5 10h14M5 14h14M5 18h9"/></svg>',
	Masonry:
		'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7.5" height="9" rx="1.5"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="5" rx="1.5"/><rect x="13" y="10.5" width="7.5" height="10" rx="1.5"/></svg>',
	Page: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8 8h8M8 11.5h8M8 15h5"/></svg>',
	Canvas: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="M8.5 14.5c1.5-3 3-4.5 4.5-3s2-1 2.5-2"/></svg>',
};

const plusIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

export class NoteHead {
	readonly title: HTMLTextAreaElement;
	readonly action: HTMLElement;
	private titleShown = '';
	/** The rename under way: Enter starts it, and the blur right after must not start another. */
	private committing: Promise<void> | undefined;

	constructor(
		container: HTMLElement,
		readonly option: NoteHeadOption,
	) {
		this.title = document.createElement('textarea');
		this.title.className = 'inline-title';
		this.title.rows = 1;
		this.title.spellcheck = false;
		this.title.setAttribute('aria-label', 'Note name');
		this.action = document.createElement('div');
		this.action.className = 'note-head-action';
		container.prepend(this.title, this.action);
		this.title.addEventListener('input', () => {
			// a name is one line
			if (this.title.value.includes('\n')) this.title.value = this.title.value.replace(/\n/g, ' ');
			this.fitTitle();
		});
		this.title.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				// on into the note at once: what you type next must not wait for the file to be renamed
				void this.commitTitle();
				this.option.onTitleDone();
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				this.title.value = this.titleShown;
				this.title.blur();
			}
		});
		this.title.addEventListener('blur', () => void this.commitTitle());
		this.action.addEventListener('click', (event) => {
			const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
			if (action === 'AddProperty') this.option.addProperty();
			else if (action === 'MoveHeader') this.option.moveHeaderProperty();
			else if (action === 'Flow' || action === 'Masonry' || action === 'Page' || action === 'Canvas') this.option.setPageLayout(action);
		});
		// a long name wraps differently when the window (or the sidebar) changes width
		if (typeof ResizeObserver === 'function') {
			let width = 0;
			new ResizeObserver((entryList) => {
				const next = Math.round(entryList[0]?.contentRect.width ?? 0);
				if (next === width) return;
				width = next;
				// on the next frame: resizing inside the observer's callback would loop
				requestAnimationFrame(() => this.fitTitle());
			}).observe(this.title);
		}
	}

	/** Shows the current note's name and what can be added under it. */
	refresh(): void {
		const name = this.option.name();
		// keep a name being typed or being kept; otherwise show the current one (after a rename, or an undo)
		if (!this.committing && (document.activeElement !== this.title || this.title.value === this.titleShown)) this.title.value = name;
		this.titleShown = name;
		// global undo first puts back a name typed but not kept (see Edit.Undo)
		this.title.dataset.oiCommitted = name;
		this.title.readOnly = this.option.readOnly();
		this.fitTitle();
		this.renderAction();
	}

	focusTitle(): void {
		this.title.focus();
		this.title.select();
	}

	private fitTitle(): void {
		// a hidden title measures 0: leave it one line tall until it shows (the observer fits it then)
		if (this.title.offsetParent === null) {
			this.title.style.height = '';
			return;
		}
		this.title.style.height = 'auto';
		this.title.style.height = `${this.title.scrollHeight}px`;
	}

	private commitTitle(): Promise<void> {
		this.committing ??= this.renameTo(this.title.value.trim()).finally(() => {
			this.committing = undefined;
		});
		return this.committing;
	}

	private async renameTo(next: string): Promise<void> {
		if (next === '' || next === this.titleShown || this.option.readOnly()) {
			this.title.value = this.titleShown;
			return;
		}
		const done = await this.option.rename(next);
		if (!done) this.title.value = this.titleShown;
		this.fitTitle();
	}

	/**
	 * Shows or hides the page layout choice once the note gets (or loses) its first words; `structure`: blocks came or went
	 * (a Property block changes what the top offers).
	 */
	noteChanged(structure = false): void {
		const model = this.option.model();
		if (!model || (!structure && isEmptyNote(model) === this.emptyShown)) return;
		// on pages the first stroke would pull the paper up from under the pen: the choice stays until the note is opened again
		const layout = this.option.pageLayout();
		if (this.emptyShown && (layout === 'Page' || layout === 'Canvas' || document.documentElement.dataset.oiTool !== undefined) && !propertyBlockOf(model)) return;
		this.renderAction();
	}

	private emptyShown = false;
	private actionHtml = '';

	private renderAction(): void {
		const model = this.option.model();
		this.emptyShown = model !== undefined && isEmptyNote(model);
		if (!model || this.option.readOnly()) {
			this.action.hidden = true;
			this.action.replaceChildren();
			this.actionHtml = '';
			return;
		}
		const keyList = headerKeyList(model);
		let html = '';
		if (keyList.length > 0) {
			const list = keyList.map((key) => `<b>${escapeHtml(key)}</b>`).join(', ');
			html += `<div class="note-head-notice">${t('This note keeps {list} in its header, which only the Source view shows.', { list })} <button type="button" class="note-head-link" data-action="MoveHeader">${t('Show as properties')}</button></div>`;
		}
		if (!propertyBlockOf(model)) html += `<button type="button" class="note-head-add" data-action="AddProperty" title="${escapeHtml(t('Add property'))} (Ctrl+;)">${plusIcon}<span>${escapeHtml(t('Add property'))}</span></button>`;
		if (isEmptyNote(model)) {
			const layout = this.option.pageLayout();
			const choice = (value: 'Flow' | 'Masonry' | 'Page' | 'Canvas', title: string, explain: string, picture: string): string =>
				`<button type="button" class="layout-choice${layout === value ? ' active' : ''}" data-action="${value}" aria-pressed="${layout === value}" title="${escapeHtml(t(explain))}">${picture}<span>${escapeHtml(t(title))}</span></button>`;
			html +=
				`<div class="note-head-layout" role="group" aria-label="${escapeHtml(t('Page layout'))}"><span class="note-head-layout-label">${escapeHtml(t('Layout'))}</span>` +
				choice('Flow', 'Document', 'Blocks one under another', layoutPicture.Flow) +
				choice('Masonry', 'Masonry', 'Cards in columns, Pinterest style', layoutPicture.Masonry) +
				choice('Page', 'Page', 'Paper, page after page or one long roll, to write and draw on', layoutPicture.Page) +
				choice('Canvas', 'Canvas', 'A board that goes on in every direction: text, shapes, the pen, any block', layoutPicture.Canvas) +
				'</div>';
		}
		// (drawn again only when it changed: a press on one of its buttons may be under way)
		if (html !== this.actionHtml) this.action.innerHTML = html;
		this.actionHtml = html;
		this.action.hidden = html === '';
	}
}
