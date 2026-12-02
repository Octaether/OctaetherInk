// Opening notes: here, in a new tab, or behind; the quick switcher; [[links]] followed (or made).

import { mouseChord, parseHotkey } from '@octaether/core-edit';
import { t, tr } from '@octaether/core-sdk';
import { apple } from './command';
import { baseName, isDataFile, isNote, mediaKindOf, parentPath, stemOf } from '@octaether/core-vault';
import { bestFuzzyScore, openPicker } from './palette';
import { type OpenHow } from './sidebar';
import { announceTab } from './tab-bar';
import { confirmDialog, toast } from './ui';
import { newNoteText } from './workspace';
import type { AppContext } from './app-context';

/** Where a link opens: here, a tab of its own, or one behind. */
export type LinkOpen = 'ThisTab' | 'NewTab' | 'TabBehind';

/**
 * The commands that open a link, each its way. Their keys are keys (`Alt+Enter`: the link the cursor is in) or
 * clicks on a link (`Mod+LeftClick`, `MiddleClick`, `RightClick`, a plain `LeftClick`), recorded in Setting → Hotkey.
 */
export const linkCommandOpen: Readonly<Record<string, LinkOpen>> = { 'Link.OpenHere': 'ThisTab', 'Link.OpenNewTab': 'NewTab', 'Link.OpenBehind': 'TabBehind' };

/** Where a link is going, for the card that offers to open it. */
export type LinkDestination = { kind: 'Note'; name: string } | { kind: 'File'; name: string } | { kind: 'Missing'; name: string } | { kind: 'NoVault'; name: string };

/** What this file gives the rest of the app (app-context.ts). */
export interface NoteOpenApi {
	/**
	 * Follows a `[[link]]`'s target (`Note`, `Note#Heading`, `Cell.png`) there; a note that doesn't exist yet is
	 * made after asking, or at once with `create` (the card's Create).
	 */
	followLink(target: string, how: LinkOpen, create?: boolean): Promise<void>;
	/** Where a `[[link]]`'s target goes: a note, a file, nothing yet. */
	linkDestination(target: string): LinkDestination;
	/** Where a click on a link opens it (`Mod+LeftClick`, `MiddleClick`): the link command it is a key of; undefined: none. */
	linkOpenFor(chord: string | undefined): LinkOpen | undefined;
	/**
	 * Where the card's Open (and a click in the Read view) opens a link: as Ctrl+click does; `other`: as
	 * Ctrl+Shift+click does (the card's second button).
	 */
	linkOpenOf(other: boolean): LinkOpen;
	linkTextOf(path: string): string;
	openHow(path: string, how: OpenHow): Promise<void>;
	openSwitcher(): void;
	/** The sidebar lies over the note (on a phone, or a theme's Overlay sidebar): opening a note closes it. */
	sidebarCovers(): boolean;
}

export function installNoteOpen(app: AppContext): NoteOpenApi {
	/**
	 * Opens a note or a file of the vault. Here: in the tab in front. Background: a tab of its own,
	 * behind the one in front (Ctrl+click, a middle-click). NewTab (a double-click): a tab of its own;
	 * when the first click of it showed the file here, this tab goes back to what it showed before.
	 */
	async function openHow(path: string, how: OpenHow): Promise<void> {
		const open = (option: { newTab?: boolean; background?: boolean }): Promise<unknown> => (isNote(path) ? app.workspace.openNote(path, option) : Promise.resolve(app.workspace.openFile(path, option)));
		if (how === 'Here') {
			await open({});
			return;
		}
		// a new tab grows into the bar (tab-bar.ts); the screen is held, so it goes straight to the end
		const announce = (before: Set<string>): void => {
			const born = app.workspace.tabList.find((item) => !before.has(item.id));
			if (born) announceTab(born.id);
		};
		const before = new Set(app.workspace.tabList.map((item) => item.id));
		if (how === 'Background') {
			await app.workspace.hold(async () => {
				await open({ newTab: true, background: true });
				announce(before);
			});
			return;
		}
		const tab = app.workspace.tab;
		const here = tab && ((tab.view === 'Note' && tab.note?.path === path) || (tab.view === 'File' && tab.file === path));
		// alone in a tab already (nothing to go back to): it is its own tab
		if (here && !app.workspace.canGoBack()) return;
		// the first click showed it here: this tab goes back, and the note moves to a tab of its own, with
		// nothing drawn between (no flash of the note before)
		await app.workspace.hold(async () => {
			if (here) await app.workspace.goBack();
			await open({ newTab: true });
			announce(before);
		});
	}

	/** The sidebar lies over the note (on a phone, or a theme's Overlay sidebar): opening a note closes it. */
	function sidebarCovers(): boolean {
		return window.matchMedia?.('(max-width: 640px)').matches === true || document.documentElement.dataset.oiSidebar === 'Overlay';
	}
	/**
	 * How a note links to a vault file: `[[Note]]`, or `![[Cell.png]]` for a picture, which then shows.
	 * A file goes by its name alone when no other file has it, as in Obsidian.
	 */
	function linkTextOf(path: string): string {
		if (isNote(path)) return `[[${stemOf(path)}]]`;
		const name = baseName(path);
		const unique = app.workspace.vault?.findFile(name) === path;
		return `${mediaKindOf(path) === 'Image' ? '!' : ''}[[${unique ? name : path}]]`;
	}
	function openSwitcher(): void {
		const vault = app.workspace.vault;
		if (!vault) {
			void app.openFile();
			return;
		}
		openPicker({
			placeholder: 'Find a note or a file, or type a new name',
			emptyText: 'No note or file matches',
			// notes, and the pictures, videos, and sounds the app shows on their own (a note wins a tie)
			itemList: (query) =>
				[
					...vault.noteList(),
					...vault
						.visibleEntryList()
						.filter((entry) => entry.kind === 'File' && mediaKindOf(entry.path))
						.map((entry) => entry.path),
				]
					.map((path) => {
						const title = isNote(path) ? stemOf(path) : baseName(path);
						return { path, title, score: bestFuzzyScore(query, [[title, 0], [path, 0.5]]) + (isNote(path) ? 0 : 0.01) };
					})
					.filter((item) => item.score >= 0)
					.sort((left, right) => left.score - right.score || left.path.localeCompare(right.path))
					.slice(0, 60)
					.map(({ path, title }) => ({
						title,
						hint: parentPath(path),
						run: () => (isNote(path) ? void app.workspace.openNote(path) : void app.workspace.openFile(path)),
					})),
			fallback: (query) =>
				query.trim() === ''
					? undefined
					: {
							title: `Create “${query.trim()}”`,
							hint: 'Enter',
							run: () => void createNamedNote(query.trim()),
						},
		});
	}

	/** A note with a name (from the switcher or a link), written right away, in a new tab when asked. */
	async function createNamedNote(name: string, folder = app.workspace.newNoteFolder(), newTab = false): Promise<void> {
		const vault = app.workspace.vault;
		if (!vault) return;
		const path = vault.uniquePath(folder, name.replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Untitled');
		await vault.write(path, newNoteText());
		await app.workspace.openNote(path, { newTab });
		app.focusFirstBlock();
	}

	/** The link command a single chord (`Mod+LeftClick`, `MiddleClick`) is a key of, and so where it opens a link. */
	function linkOpenFor(chord: string | undefined): LinkOpen | undefined {
		if (!chord) return undefined;
		const binding = app.setting.bindingList().find((item) => {
			const chordList = parseHotkey(item.key);
			return item.command in linkCommandOpen && chordList?.length === 1 && chordList[0] === chord;
		});
		return binding ? linkCommandOpen[binding.command] : undefined;
	}

	function linkOpenOf(other: boolean): LinkOpen {
		return other ? (linkOpenFor('Mod+Shift+LeftClick') ?? 'TabBehind') : (linkOpenFor('Mod+LeftClick') ?? 'ThisTab');
	}

	/** A `[[link]]`'s target looked up from the note in front: the note it names, or else a file of that name. */
	function findTarget(target: string): { name: string; path?: string; file?: string } {
		const vault = app.workspace.vault;
		const name = target.split('#')[0]!.trim();
		if (!vault) return { name };
		const from = app.workspace.note && !app.workspace.note.external ? app.workspace.note.path : undefined;
		const path = vault.resolve(name, from);
		return path ? { name, path } : { name, file: vault.findFile(name, from ?? '') };
	}

	function linkDestination(target: string): LinkDestination {
		const { name, path, file } = findTarget(target);
		if (!app.workspace.vault) return { kind: 'NoVault', name };
		if (path) return { kind: 'Note', name: stemOf(path) };
		return file ? { kind: 'File', name: baseName(file) } : { kind: 'Missing', name };
	}

	async function followLink(target: string, how: LinkOpen, create = false): Promise<void> {
		const newTab = how !== 'ThisTab';
		const background = how === 'TabBehind';
		if (!app.workspace.vault) {
			toast(t('Links between notes work inside a vault. Open a folder as a vault, your quick notes, or the welcome guide.'));
			return;
		}
		const { name, path, file } = findTarget(target);
		if (path) {
			await app.workspace.openNote(path, { newTab, background });
			return;
		}
		// [[Cell.png]]: a picture, a video, or a sound opens on its own, as in Obsidian
		if (file && (mediaKindOf(file) || isDataFile(file))) {
			app.workspace.openFile(file, { newTab, background });
			return;
		}
		if (file) {
			toast(tr`No module opens .${file.split('.').pop() ?? ''} files yet.`);
			return;
		}
		if (create || (await confirmDialog(tr`“${name}” doesn’t exist yet. Create it?`, t('Create')))) await createNamedNote(name.split('/').pop()!, name.includes('/') ? parentPath(`${name}.oi`) : app.workspace.newNoteFolder(), newTab);
	}

	/**
	 * A click on a link opens it when that click is a key of a link command (Setting → Hotkey: Ctrl+click here,
	 * Ctrl+Shift+click and the wheel in a tab behind, by default); otherwise, in the Edit view, it edits the link (the
	 * edit session puts the cursor there and the card offers to open it). In the Read view a plain click opens it as
	 * Ctrl+click does. Undefined: the click does what it would anyway.
	 */
	const clickOpen = (event: MouseEvent): LinkOpen | undefined => {
		const chord = mouseChord(event, apple);
		return linkOpenFor(chord) ?? (chord === 'LeftClick' && app.viewMode !== 'Edit' ? linkOpenOf(false) : undefined);
	};
	const linkAt = (event: Event): { link: HTMLElement | null; anchor: HTMLAnchorElement | null } => {
		const target = event.target as Element;
		const link = target.closest<HTMLElement>('[data-oi-link]');
		return { link, anchor: link ? null : target.closest<HTMLAnchorElement>('a[href]') };
	};
	const open = (link: HTMLElement | null, anchor: HTMLAnchorElement | null, how: LinkOpen): void => {
		if (link) void followLink(link.dataset.oiLink!, how);
		else if (anchor) window.open(anchor.href, '_blank', 'noopener,noreferrer');
	};

	app.host.root.addEventListener('click', (event) => {
		const { link, anchor } = linkAt(event);
		const how = link || anchor ? clickOpen(event) : undefined;
		if (link) {
			event.preventDefault();
			if (how) open(link, null, how);
			return;
		}
		if (anchor) {
			// a web link: in the Read view (or as a key of a link command) it opens in the browser; while editing a
			// plain click edits it
			if (how) {
				event.preventDefault();
				open(null, anchor, how);
			} else if (app.viewMode === 'Edit') event.preventDefault();
			return;
		}
		const tag = (event.target as Element).closest<HTMLElement>('[data-oi-tag]:not([data-oi-part])');
		if (tag && app.viewMode !== 'Edit') app.openVaultSearch(`tag:${tag.dataset.oiTag}`);
	});
	// a click with keys held that opens a link selects nothing (Shift would stretch the page's selection to the link,
	// and the next click would read as selecting text, not as a click into the note); the wheel's press on a link
	// that it opens doesn't start the page's autoscroll
	let pressedLink: HTMLElement | undefined;
	app.host.root.addEventListener('mousedown', (event) => {
		const { link, anchor } = linkAt(event);
		pressedLink = event.button === 1 ? (link ?? undefined) : undefined;
		if (!link && !anchor) return;
		const chord = mouseChord(event, apple);
		if (chord !== 'LeftClick' && linkOpenFor(chord)) event.preventDefault();
	});
	// the wheel: pressed and let go on the same link (auxclick doesn't always come)
	app.host.root.addEventListener('mouseup', (event) => {
		if (event.button !== 1) return;
		const { link } = linkAt(event);
		const pressed = pressedLink;
		pressedLink = undefined;
		const how = link && link === pressed ? linkOpenFor(mouseChord(event, apple)) : undefined;
		if (!how) return;
		event.preventDefault();
		open(link, null, how);
	});
	// a right-click that is a key of a link command opens the link; otherwise the block's menu, as anywhere
	app.host.root.addEventListener(
		'contextmenu',
		(event) => {
			const { link, anchor } = linkAt(event);
			const how = link || anchor ? linkOpenFor(mouseChord(event, apple)) : undefined;
			if (!how) return;
			event.preventDefault();
			event.stopPropagation();
			open(link, anchor, how);
		},
		true,
	);
	return { followLink, linkDestination, linkOpenFor, linkOpenOf, linkTextOf, openHow, openSwitcher, sidebarCovers };
}
