// Opening notes: here, in a new tab, or behind; the quick switcher; [[links]] followed (or made).

import { t, tr } from '@octaether/core-sdk';
import { baseName, isDataFile, isNote, mediaKindOf, parentPath, stemOf } from '@octaether/core-vault';
import { bestFuzzyScore, openPicker } from './palette';
import { type OpenHow } from './sidebar';
import { announceTab } from './tab-bar';
import { confirmDialog, toast } from './ui';
import { newNoteText } from './workspace';
import type { AppContext } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface NoteOpenApi {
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

	/** A click on [[Note]]: open it (or make it, as in Obsidian); Ctrl/Cmd+click opens a new tab. */
	async function followLink(target: string, newTab: boolean, background = false): Promise<void> {
		const vault = app.workspace.vault;
		if (!vault) {
			toast(t('Links between notes work inside a vault. Open a folder as a vault, your quick notes, or the welcome guide.'));
			return;
		}
		const name = target.split('#')[0]!.trim();
		const from = app.workspace.note && !app.workspace.note.external ? app.workspace.note.path : undefined;
		const path = vault.resolve(name, from);
		if (path) {
			await app.workspace.openNote(path, { newTab, background });
			return;
		}
		// [[Cell.png]]: a picture, a video, or a sound opens on its own, as in Obsidian
		const file = vault.findFile(name, from ?? '');
		if (file && (mediaKindOf(file) || isDataFile(file))) {
			app.workspace.openFile(file, { newTab, background });
			return;
		}
		if (file) {
			toast(tr`No module opens .${file.split('.').pop() ?? ''} files yet.`);
			return;
		}
		if (await confirmDialog(tr`“${name}” doesn’t exist yet. Create it?`, t('Create'))) await createNamedNote(name.split('/').pop()!, name.includes('/') ? parentPath(`${name}.oi`) : app.workspace.newNoteFolder(), newTab);
	}

	app.host.root.addEventListener('click', (event) => {
		const target = event.target as Element;
		const link = target.closest<HTMLElement>('[data-oi-link]');
		if (link) {
			event.preventDefault();
			const behind = event.ctrlKey || event.metaKey;
			void followLink(link.dataset.oiLink!, behind, behind);
			return;
		}
		const tag = target.closest<HTMLElement>('[data-oi-tag]:not([data-oi-part])');
		if (tag && app.viewMode !== 'Edit') app.openVaultSearch(`tag:${tag.dataset.oiTag}`);
	});
	// a middle-click on a link opens it in a new tab
	app.host.root.addEventListener('auxclick', (event) => {
		const link = (event.target as Element).closest<HTMLElement>('[data-oi-link]');
		if (event.button !== 1 || !link) return;
		event.preventDefault();
		void followLink(link.dataset.oiLink!, true, true);
	});
	return { linkTextOf, openHow, openSwitcher, sidebarCovers };
}
