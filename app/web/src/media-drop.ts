// Pictures and videos pasted or dropped on a note, and files dragged from the sidebar onto it.

import { insertTemplate } from '@octaether/core-edit';
import { insertOnBoard, isBoardNote } from '@octaether/module-board';
import { formatInline } from '@octaether/core-format';
import { type PageBackground, pageBackgroundExtension, t, textFieldOf, tr } from '@octaether/core-sdk';
import { joinPath, mediaKindOf, mediaTypeOf, parentPath, stemOf } from '@octaether/core-vault';
import { vaultPathType } from './sidebar';
import { toast } from './ui';
import type { AppContext } from './app-context';

export function installMediaDrop(app: AppContext) {
	const { setting } = app;
	// ---------------------------------------------------------------- pictures and videos pasted or dropped on a note

	/** A file a Board shows as pages (a PDF, slides: the Ink module reads them). */
	function isPageFile(name: string): boolean {
		return app.registry.extension<PageBackground>(pageBackgroundExtension)?.reads(name) === true;
	}

	/** The block a file of the vault drops as: a picture, a video, or a document's pages to write on. */
	function blockSourceOf(path: string, type: string): string {
		if (isPageFile(path)) return `Board ${formatInline(new Map([['Paper', 'Page'], ['Background', path]]))}:`;
		return `${type.startsWith('video/') ? 'Video' : 'Image'}: ${path}`;
	}

	function isMediaFile(file: File): boolean {
		if (isPageFile(file.name)) return true;
		return /^(?:image|video)\//.test(file.type || mediaTypeOf(file.name));
	}

	/** Where the pointer was last: a picture pasted on a canvas goes there. */
	let pointer: { x: number; y: number } | undefined;
	document.addEventListener('pointermove', (event) => (pointer = { x: event.clientX, y: event.clientY }), { passive: true });

	/** The point, when it is on a free Board (a block's, or a note that is one): what is put there goes at that place. */
	function boardPoint(point: { x: number; y: number } | undefined): { x: number; y: number } | undefined {
		const under = point && document.elementFromPoint(point.x, point.y);
		if (!under || !app.pageElement.contains(under)) return undefined;
		const note = app.model();
		return under.closest('.oi-board-area') || (note && isBoardNote(note)) ? point : undefined;
	}

	/** Saves pictures and videos in the vault, and shows each in a block after `targetKey` (or where you are), or on a Board at `at`. */
	async function addMediaFile(fileList: readonly File[], targetKey?: string, at?: { x: number; y: number }): Promise<void> {
		const note = app.workspace.note;
		const vault = app.workspace.vault;
		if (!note) return;
		if (!vault || note.external) {
			toast(t('Open a vault first: a pasted picture is saved as a file next to your notes.'));
			return;
		}
		const folderSetting = String(setting.get('File.AttachmentFolder') ?? '').trim();
		const folder = folderSetting === '' ? parentPath(note.path) : joinPath(folderSetting);
		const target = targetKey ?? app.session.editingKey() ?? app.session.selected();
		const place = target && note.model.get(target) ? note.model.placeOf(target) : undefined;
		const previous = place && place.index > 0 ? place.list[place.index - 1]!.key : null;
		// closing the editor may drop the empty paragraph you were in
		app.session.close();
		let afterKey: string | null = target && note.model.get(target) ? target : place ? previous : (note.model.document.itemList.at(-1)?.key ?? null);
		for (const file of fileList) {
			const type = file.type || mediaTypeOf(file.name);
			const extension = /\.([A-Za-z0-9]{1,5})$/.exec(file.name)?.[1] ?? (type.split('/')[1] ?? 'png').replace('jpeg', 'jpg').replace(/\+xml$/, '');
			// a pasted screenshot is just "image.png": it is named after the note instead
			const name = file.name && !/^image\.[a-z0-9]+$/i.test(file.name) ? file.name : `${stemOf(note.path)}.${extension}`;
			let path: string;
			try {
				path = await vault.addFile(folder, name, file);
			} catch (error) {
				toast(tr`Couldn’t save “${name}”: ${error instanceof Error ? error.message : String(error)}`);
				return;
			}
			if (at || isBoardNote(note.model)) {
				insertOnBoard(blockSourceOf(path, type), at && { x: at.x + 24 * fileList.indexOf(file), y: at.y + 24 * fileList.indexOf(file) });
				continue;
			}
			const [key] = insertTemplate(note.model, place?.parentKey ?? null, afterKey, blockSourceOf(path, type));
			afterKey = key ?? afterKey;
		}
		if (afterKey && !at && !isBoardNote(note.model)) app.session.select(afterKey);
	}

	document.addEventListener('paste', (event) => {
		if (app.viewMode !== 'Edit' || !app.workspace.note || app.graphShown()) return;
		const fileList = [...(event.clipboardData?.files ?? [])].filter(isMediaFile);
		if (fileList.length === 0) return;
		// into the note or one of its blocks: not into the note's name, a dialog, or the sidebar
		const target = event.target as Element | null;
		if (target && target !== document.body && (!app.pageElement.contains(target) || target.closest('.inline-title'))) return;
		event.preventDefault();
		const note = app.model();
		void addMediaFile(fileList, undefined, note && isBoardNote(note) ? boardPoint(pointer) : undefined);
	});

	/**
	 * A file dragged out of the sidebar onto a note, as in Obsidian: a picture or a video gets its
	 * block, anything else a link, after the block it was dropped on (or at the end).
	 */
	function insertVaultFile(path: string, targetKey: string | undefined, at?: { x: number; y: number }): void {
		const note = app.model();
		if (!note) return;
		const kind = mediaKindOf(path);
		const source = isPageFile(path) ? blockSourceOf(path, '') : kind === 'Image' || kind === 'Video' ? `${kind}: ${path}` : app.linkTextOf(path).replace(/^!/, '');
		app.session.close();
		if (at) {
			insertOnBoard(source, at);
			return;
		}
		const place = targetKey && note.get(targetKey) ? note.placeOf(targetKey) : undefined;
		const afterKey = targetKey && note.get(targetKey) ? targetKey : (note.document.itemList.at(-1)?.key ?? null);
		const [key] = insertTemplate(note, place?.parentKey ?? null, afterKey, source);
		if (key) app.session.select(key);
	}

	/** Drops onto the page itself; a block editor takes text dropped into it as text. */
	function droppedOnPage(event: DragEvent): boolean {
		return app.viewMode === 'Edit' && !(event.target instanceof HTMLTextAreaElement) && !textFieldOf(event.target as Element | null);
	}

	app.pageElement.addEventListener('dragover', (event) => {
		const typeList = event.dataTransfer?.types ?? [];
		if (!droppedOnPage(event) || (!typeList.includes('Files') && !typeList.includes(vaultPathType))) return;
		event.preventDefault();
		event.dataTransfer!.dropEffect = 'copy';
	});

	app.pageElement.addEventListener('drop', (event) => {
		if (!droppedOnPage(event)) return;
		const targetKey = app.host.keyAt(event.target as Element) ?? undefined;
		const vaultPath = event.dataTransfer?.getData(vaultPathType);
		if (vaultPath && app.workspace.vault?.has(vaultPath)) {
			event.preventDefault();
			insertVaultFile(vaultPath, targetKey, boardPoint({ x: event.clientX, y: event.clientY }));
			return;
		}
		const fileList = [...(event.dataTransfer?.files ?? [])].filter(isMediaFile);
		if (fileList.length === 0) return;
		event.preventDefault();
		void addMediaFile(fileList, targetKey, boardPoint({ x: event.clientX, y: event.clientY }));
	});
}
