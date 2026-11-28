// The menus of a tab, of the note (⋯), and of the tab list in themes without tabs.

import { pluginButtonList } from './theme-button';
import { t } from '@octaether/core-sdk';
import { linkTargetOf, stemOf } from '@octaether/core-vault';
import { tabTitle } from './tab-bar';
import { Menu, toast } from './ui';
import { type Tab } from './workspace';
import { type AppContext, element } from './app-context';

/** What this file gives the rest of the app (app-context.ts). */
export interface NoteMenuApi {
	tabMenu(tab: Tab, x: number, y: number): void;
}

export function installNoteMenu(app: AppContext): NoteMenuApi {
	const { commandRegistry, setting } = app;
	// themes without a tab row (Dock) list the tabs from a button in the header
	element('viewTabs').addEventListener('click', (event) => {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const activeId = app.workspace.tab?.id;
		new Menu(
			[
				...app.workspace.paneTabList().map((tab) => ({ title: tabTitle(tab), icon: tab.id === activeId ? '✓' : '', run: () => app.workspace.activateTab(tab.id) })),
				{ title: 'New note', separatorBefore: true, hint: app.hotkeyText('Note.Create'), run: () => void app.createNote() },
				...(app.workspace.tab ? [{ title: 'Close the tab', hint: app.hotkeyText('Tab.Close'), run: () => void app.workspace.closeTab() }] : []),
			],
			{ x: rect.left, y: rect.bottom + 4 },
		);
	});
	function tabMenu(tab: Tab, x: number, y: number): void {
		const index = app.workspace.paneTabList(tab.pane).indexOf(tab);
		const note = tab.note;
		const inVault = note && !note.external && app.workspace.kind === 'Vault';
		new Menu(
			[
				{ title: 'Close', hint: app.hotkeyText('Tab.Close'), run: () => void app.workspace.closeTab(tab.id) },
				{ title: 'Close every other tab', run: () => void closeTabList(app.workspace.paneTabList(tab.pane).filter((item) => item !== tab)) },
				{ title: 'Close every tab to the right', run: () => void closeTabList(app.workspace.paneTabList(tab.pane).slice(index + 1)) },
				{
					title: 'Split right',
					hint: app.hotkeyText('Pane.SplitRight'),
					separatorBefore: true,
					run: () => {
						app.workspace.activateTab(tab.id);
						app.splitPane('Right');
					},
				},
				{
					title: 'Split down',
					run: () => {
						app.workspace.activateTab(tab.id);
						app.splitPane('Bottom');
					},
				},
				...(inVault
					? [
							{ title: 'Note color', explain: 'Its tab, its row, and its dot in the graph; over its folder’s', separatorBefore: true, run: () => app.colorNote(note.path, x, y) },
							{ title: 'Copy link', run: () => void navigator.clipboard?.writeText(`[[${linkTargetOf(stemOf(note.path))}]]`).then(() => toast(t('Link copied.'))) },
							{
								title: 'Show in the sidebar',
								run: () => {
									app.setSidebar(true);
									app.sidebar.showTab('File');
									app.sidebar.reveal(note.path);
								},
							},
						]
					: []),
			],
			{ x, y },
		);
	}

	async function closeTabList(list: readonly Tab[]): Promise<void> {
		for (const tab of [...list]) if (!(await app.workspace.closeTab(tab.id))) return;
	}
	element('moreButton').addEventListener('click', (event) => {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const file = app.workspace.file;
		if (file) {
			new Menu(
				[
					{ title: 'Copy link', run: () => void navigator.clipboard?.writeText(app.linkTextOf(file)).then(() => toast(t('Link copied.'))) },
					{
						title: 'Show in the sidebar',
						run: () => {
							app.setSidebar(true);
							app.sidebar.showTab('File');
							app.sidebar.reveal(file);
						},
					},
					{
						title: 'Rename',
						run: () => {
							app.setSidebar(true);
							app.sidebar.showTab('File');
							app.sidebar.startRename(file);
						},
					},
					{ title: app.workspace.deletesForGood() ? 'Delete the file' : 'Move to trash', danger: true, separatorBefore: true, run: () => void app.workspace.delete(file) },
					{ title: 'Close the tab', hint: app.hotkeyText('Tab.Close'), separatorBefore: true, run: () => void app.workspace.closeTab() },
				],
				{ x: rect.right - 220, y: rect.bottom + 4 },
			);
			return;
		}
		const note = app.workspace.note;
		const inVault = note && !note.external && app.workspace.kind === 'Vault';
		new Menu(
			[
				{ title: 'Save', hint: app.hotkeyText('Note.Save'), run: () => void app.workspace.save(true) },
				...(inVault ? [{ title: 'Rename', hint: app.hotkeyText('Note.Rename'), run: () => app.noteHead.focusTitle() }] : []),
				{ title: 'Add a property', hint: app.hotkeyText('Property.Add'), run: () => app.addProperty() },
				...(app.viewMode === 'Read' ? [] : [{ title: 'Page layout', itemList: app.pageLayoutItemList() }]),
				...(app.viewMode === 'Read' ? [] : [{ title: 'Page theme', explain: 'This note’s own look; the window keeps the app’s', itemList: app.pageThemeItemList() }]),
				...(inVault ? [{ title: 'Note color', explain: 'Its tab, its row, and its dot in the graph; over its folder’s', run: () => app.colorNote(note.path, rect.right - 220, rect.bottom + 4) }] : []),
				{ title: 'Find in the note', hint: app.hotkeyText('Find.Open'), run: () => commandRegistry.run('Find.Open') },
				{
					title: 'Export',
					itemList: [
						{ title: 'OI note (.oi)', explain: 'The note as it is', run: () => commandRegistry.run('Note.Export') },
						{ title: 'Markdown (.md)', explain: 'For other apps; plots and drawings as pictures', run: () => void app.exportMarkdown() },
						{ title: 'Picture (.png)', explain: 'What the screen shows, in this theme', run: () => void app.exportPicture() },
						{ title: 'Print or save as PDF', run: () => window.print() },
					],
				},
				{ title: 'Split right', hint: app.hotkeyText('Pane.SplitRight'), separatorBefore: true, run: () => app.splitPane('Right') },
				{ title: 'Split down', run: () => app.splitPane('Bottom') },
				...(app.workspace.paneList.length > 1 ? [{ title: 'Scroll panes together', icon: setting.get('Editor.SyncScroll') !== false ? '✓' : undefined, run: () => setting.set('Editor.SyncScroll', setting.get('Editor.SyncScroll') === false) }] : []),
				// the buttons modules and plugins add to this menu, each running its command
				...pluginButtonList(app.registry, 'NoteMenu').map((button, index) => ({ title: button.title, literal: true, separatorBefore: index === 0, run: () => commandRegistry.run(button.command) })),
				...(inVault
					? [
							{ title: 'Copy link', separatorBefore: true, run: () => void navigator.clipboard?.writeText(`[[${linkTargetOf(stemOf(note.path))}]]`).then(() => toast(t('Link copied.'))) },
							{ title: app.workspace.deletesForGood() ? 'Delete the note' : 'Move to trash', danger: true, separatorBefore: true, run: () => void app.workspace.delete(note.path) },
						]
					: []),
				{ title: 'Close the tab', hint: app.hotkeyText('Tab.Close'), separatorBefore: true, run: () => void app.workspace.closeTab() },
			],
			{ x: rect.right - 220, y: rect.bottom + 4 },
		);
	});
	return { tabMenu };
}
