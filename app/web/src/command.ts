// The app's commands, their default keys, and your macros.

import { platform } from './platform';
import { version as appVersion } from '../../../package.json';
import { type PropertyValue } from '@octaether/core-format';
import { type HotkeyBinding, duplicateBlock, isApplePlatform, moveBlock } from '@octaether/core-edit';
import { type CommandDefinition, t, tr } from '@octaether/core-sdk';
import { stemOf } from '@octaether/core-vault';
import { downloadText } from './file-system';
import { openCommandPalette } from './palette';
import { Menu, toast } from './ui';
import { paneIdListOf } from './workspace';
import { type AppContext, type ViewMode } from './app-context';

// A browser tab never receives Ctrl+N or Ctrl+W (the browser keeps them), so the web uses Alt+N
// and Alt+W, and only outside the editor, where Option+N on a Mac still types ñ. The native
// shell keeps Mod+N and Mod+W.
const inBrowserTab = !platform.keyShortcut;
export const apple = isApplePlatform();

/** `Mod+Shift+M` → `Ctrl+Shift+M` (or `⌘⇧M` style on Apple devices). */
export function keyText(key: string): string {
	// (a click is written as one: Left-click, Middle-click, Right-click)
	const word = key.replace(/(Left|Middle|Right)Click/g, '$1-click');
	return apple ? word.replace(/Mod/g, '⌘').replace(/Alt/g, '⌥').replace(/Shift/g, '⇧').replace(/\+/g, '') : word.replace(/Mod/g, 'Ctrl');
}

/** The app's own default keys (modules and plugins add their commands' own). */
export function appBindingList(): HotkeyBinding[] {
return [
	inBrowserTab ? { key: 'Alt+N', command: 'Note.Create', when: 'NotTyping' } : { key: 'Mod+N', command: 'Note.Create' },
	inBrowserTab ? { key: 'Alt+W', command: 'Tab.Close', when: 'NotTyping' } : { key: 'Mod+W', command: 'Tab.Close' },
	{ key: 'Mod+\\', command: 'Pane.SplitRight' },
	{ key: 'Alt+PageDown', command: 'Tab.Next' },
	{ key: 'Alt+PageUp', command: 'Tab.Previous' },
	{ key: 'Mod+O', command: 'Note.Switch' },
	{ key: 'Mod+S', command: 'Note.Save' },
	{ key: 'Mod+P', command: 'Command.Palette' },
	{ key: 'Mod+,', command: 'Setting.Open' },
	{ key: 'Mod+E', command: 'View.Toggle' },
	{ key: 'Mod+Shift+E', command: 'View.Source' },
	{ key: 'Mod+F', command: 'Find.Open' },
	{ key: apple ? 'Mod+Alt+F' : 'Mod+H', command: 'Find.Replace' },
	{ key: 'Mod+Shift+F', command: 'Search.Vault' },
	{ key: 'Mod+G', command: 'Graph.Open' },
	{ key: 'Mod+;', command: 'Property.Add' },
	{ key: 'Mod+Alt+ArrowLeft', command: 'Navigate.Back' },
	{ key: 'Mod+Alt+ArrowRight', command: 'Navigate.Forward' },
	{ key: 'F2', command: 'Note.Rename', when: 'NotTyping' },
	// undo works from anywhere: the note's text, its name, its properties (see Edit.Undo)
	{ key: 'Mod+Z', command: 'Edit.Undo', when: 'GlobalUndo' },
	{ key: 'Mod+Shift+Z', command: 'Edit.Redo', when: 'GlobalUndo' },
	{ key: 'Mod+B', command: 'Format.Bold' },
	{ key: 'Mod+I', command: 'Format.Italic' },
	{ key: 'Mod+Shift+X', command: 'Format.Strike' },
	{ key: 'Mod+Shift+H', command: 'Format.Highlight' },
	{ key: 'Mod+Shift+C', command: 'Format.Code' },
	{ key: 'Mod+Shift+M', command: 'Format.Math' },
	{ key: 'Mod+K', command: 'Format.Link' },
	{ key: 'Mod+D', command: 'Block.Duplicate' },
	{ key: 'Mod+/', command: 'Block.EditAsText' },
	// the link the cursor is in, or the one clicked (a click is a key too)
	{ key: 'Alt+Enter', command: 'Link.OpenHere' },
	{ key: 'Mod+LeftClick', command: 'Link.OpenHere' },
	{ key: 'Alt+Shift+Enter', command: 'Link.OpenBehind' },
	{ key: 'Mod+Shift+LeftClick', command: 'Link.OpenBehind' },
	{ key: 'MiddleClick', command: 'Link.OpenBehind' },
	{ key: 'Alt+ArrowUp', command: 'Block.MoveUp' },
	{ key: 'Alt+ArrowDown', command: 'Block.MoveDown' },
	{ key: 'Mod+Shift+L', command: 'Theme.Cycle' },
	{ key: 'Delete', command: 'Block.Delete', when: 'BlockSelected' },
	{ key: 'Backspace', command: 'Block.Delete', when: 'BlockSelected' },
] satisfies HotkeyBinding[];
}

/** What this file gives the rest of the app (app-context.ts). */
export interface CommandApi {
	/** Your macros become commands (with hotkeys and a place in the palette). */
	registerMacro(): void;
}

export function installCommand(app: AppContext): CommandApi {
	const { commandRegistry, setting, themeRegistry } = app;
	const activeKey = (): string | undefined => app.session.editingKey() ?? app.session.selected();

	function toggleSetting(argument: unknown): void {
		const id = String(argument ?? '');
		const definition = setting.definition(id);
		if (!definition) {
			toast(tr`No setting “${id}”.`);
			return;
		}
		let value: PropertyValue;
		if (definition.type === 'Toggle') value = setting.get(id) !== true;
		else if (definition.type === 'Choice' && definition.choiceList?.length) {
			const list = definition.choiceList;
			value = list[(list.indexOf(String(setting.get(id))) + 1) % list.length]!;
		} else return;
		if (id === 'Theme.Active') app.chooseTheme(String(value));
		else setting.set(id, value);
		toast(`${t(definition.title)}: ${value === true ? t('On') : value === false ? t('Off') : String(value)}`);
	}
	const commandList: CommandDefinition[] = [
		{ id: 'Note.Create', title: 'Create a new note', run: () => void app.createNote() },
		{ id: 'Note.Switch', title: 'Open the quick switcher', run: () => app.openSwitcher() },
		{ id: 'Note.Save', title: 'Save the note', run: () => void app.workspace.save(true) },
		{ id: 'Note.Rename', title: 'Rename the note', run: () => app.workspace.note && app.noteHead.focusTitle() },
		{ id: 'Page.Flow', title: 'Page layout: Flow (one block under another)', run: () => app.setPageLayout('Flow') },
		{ id: 'Page.Masonry', title: 'Page layout: Masonry (cards in columns, Pinterest style)', run: () => app.setPageLayout('Masonry') },
		{ id: 'Page.Page', title: 'Page layout: Page (paper to write on)', run: () => app.setPageLayout('Page') },
		{ id: 'Page.Canvas', title: 'Page layout: Canvas (a board that goes on in every direction)', run: () => app.setPageLayout('Canvas') },
		{
			id: 'Note.Quick',
			title: 'New quick note (kept in this browser)',
			run: () =>
				void app.openQuickNote().then(async (opened) => {
					if (opened) await app.createNote();
				}),
		},
		{
			id: 'Note.Delete',
			title: 'Delete the note',
			run: () => {
				const note = app.workspace.note;
				if (note && !note.external) void app.workspace.delete(note.path);
			},
		},
		{
			id: 'Note.Export',
			title: 'Export the note (download .oi)',
			run: () => {
				const note = app.workspace.note;
				if (note) downloadText(note.path.split('/').pop()!.endsWith('.oi') ? note.path.split('/').pop()! : `${stemOf(note.path)}.oi`, note.model.serialize());
			},
		},
		{ id: 'Note.ExportPicture', title: 'Export the note as a picture (.png)', run: () => void app.exportPicture() },
		{ id: 'Note.ExportMarkdown', title: 'Export the note as Markdown (.md)', explain: 'Blocks Markdown can’t hold go beside it as pictures, in a .zip', run: () => void app.exportMarkdown() },
		{ id: 'Block.ExportPicture', title: 'Save the block as a picture (.png)', run: () => activeKey() && void app.exportPicture(activeKey()) },
		{ id: 'Vault.Export', title: 'Export the vault as .zip', run: () => void app.exportVault() },
		{ id: 'Vault.Import', title: 'Import a vault from .zip', run: () => app.chooseVaultZip() },
		{ id: 'Tab.Close', title: 'Close the tab', run: () => void app.workspace.closeTab() },
		{ id: 'Pane.SplitRight', title: 'Split right: a pane beside this one', run: () => app.splitPane('Right') },
		{ id: 'Pane.SplitDown', title: 'Split down: a pane below this one', run: () => app.splitPane('Bottom') },
		{
			id: 'Pane.Next',
			title: 'Go to the next pane',
			run: () => {
				const order = paneIdListOf(app.workspace.layout);
				app.workspace.focusPane(order[(order.indexOf(app.workspace.paneId) + 1) % order.length]!);
			},
		},
		{ id: 'Tab.Next', title: 'Next tab', run: () => app.workspace.cycleTab(1) },
		{ id: 'Tab.Previous', title: 'Previous tab', run: () => app.workspace.cycleTab(-1) },
		{ id: 'Guide.Open', title: 'Open the welcome guide', run: () => void app.openGuide() },
		{ id: 'File.Open', title: 'Open a file', run: () => void app.openFile() },
		{ id: 'Vault.Create', title: 'Create new vault', run: () => void app.createVault() },
		{ id: 'Vault.Open', title: 'Open folder as vault', run: () => void app.openFolder() },
		{ id: 'Vault.Switch', title: 'Switch vault', run: () => void app.switchVault() },
		{ id: 'Vault.Close', title: 'Close the vault', run: () => void app.closeVault() },
		{ id: 'Trash.Open', title: 'Open the trash', run: () => app.openTrash() },
		// your whole setup as one file (settings, hotkeys, themes, snippets), and back in on another device
		{ id: 'Setup.Export', title: 'Export your setup as a file', run: () => void import('./setup-file').then((module) => module.exportSetup(appVersion)) },
		{ id: 'Setup.Import', title: 'Import a setup file', run: () => void import('./setup-file').then((module) => module.importSetup()) },
		{ id: 'Command.Palette', title: 'Open the command palette', run: () => openCommandPalette(commandRegistry, app.hotkeyText) },
		{ id: 'Setting.Open', title: 'Open Setting', explain: 'Argument: a page (Editor, Appearance, or Module:AI for a module’s or plugin’s own)', run: (argument) => app.openSetting(typeof argument === 'string' && argument ? argument : undefined) },
		{
			id: 'Theme.Switch',
			title: 'Switch theme',
			explain: 'Argument: a theme name (Dark) or System. Without one, pick from the list',
			run: (argument) => {
				const name = typeof argument === 'string' ? argument : argument instanceof Map ? argument.get('Name') : (argument as { Name?: unknown } | undefined)?.Name;
				if (typeof name === 'string' && name.trim() !== '') app.chooseTheme(name.trim());
				else app.openThemePicker();
			},
		},
		{
			id: 'Theme.Cycle',
			title: 'Next theme',
			run: () => {
				const list = themeRegistry.list();
				const next = list[(list.findIndex((theme) => theme.name === themeRegistry.current().name) + 1) % list.length]!.name;
				app.chooseTheme(next);
				toast(tr`Theme: ${next}`);
			},
		},
		{ id: 'Theme.Mode', title: 'Switch between light and dark', run: () => app.toggleMode() },
		{ id: 'Setting.Toggle', title: 'Toggle a setting', explain: 'Argument: the setting’s ID, e.g. Code.LineNumber', run: toggleSetting },
		{ id: 'Sidebar.Toggle', title: 'Show or hide the sidebar', run: () => app.setSidebar(!app.sidebar.isOpen()) },
		{ id: 'Property.Add', title: 'Add a property', run: () => app.addProperty() },
		{ id: 'View.Source', title: 'Source view (the note as text)', run: () => app.setView(app.viewMode === 'Source' ? 'Edit' : 'Source') },
		{ id: 'View.Edit', title: 'Edit view', run: () => app.setView('Edit') },
		{ id: 'View.Read', title: 'Read view', run: () => app.setView('Read') },
		{ id: 'View.Toggle', title: 'Switch between Edit and Read', run: () => app.setView(app.viewMode === 'Edit' ? 'Read' : 'Edit') },
		{ id: 'View.Set', title: 'Set the view', explain: 'Argument: Source, Edit, or Read', run: (argument) => (['Source', 'Edit', 'Read'].includes(String(argument)) ? app.setView(String(argument) as ViewMode) : undefined) },
		{
			id: 'Find.Open',
			title: 'Find in the note',
			run: () => {
				if (app.workspace.note) app.findBar.open(false, app.currentSelection());
			},
		},
		{
			id: 'Find.Replace',
			title: 'Find and replace in the note',
			run: () => {
				if (app.workspace.note) app.findBar.open(true, app.currentSelection());
			},
		},
		{ id: 'Search.Vault', title: 'Search every note', run: () => app.openVaultSearch(app.currentSelection() || undefined) },
		{ id: 'Graph.Open', title: 'Open the graph view', run: () => app.toggleGraph() },
		{ id: 'Navigate.Back', title: 'Go back', run: () => void app.workspace.goBack() },
		{ id: 'Navigate.Forward', title: 'Go forward', run: () => void app.workspace.goForward() },
		{ id: 'Edit.Undo', title: 'Undo', run: () => app.undoGlobal('Undo') },
		{ id: 'Edit.Redo', title: 'Redo', run: () => app.undoGlobal('Redo') },
		{ id: 'Format.Bold', title: 'Bold', run: () => app.applyFormat('Bold') },
		{ id: 'Format.Italic', title: 'Italic', run: () => app.applyFormat('Italic') },
		{ id: 'Format.Strike', title: 'Strikethrough', run: () => app.applyFormat('Strike') },
		{ id: 'Format.Highlight', title: 'Highlight', run: () => app.applyFormat('Highlight') },
		{ id: 'Format.Code', title: 'Inline code', run: () => app.applyFormat('Code') },
		{ id: 'Format.Math', title: 'Inline math', run: () => app.applyFormat('Math') },
		{ id: 'Format.Link', title: 'Link', run: () => app.applyFormat('Link') },
		{
			id: 'Block.Insert',
			title: 'Insert a block',
			run: () => {
				if (!app.model()) return;
				const key = activeKey();
				const rect = (key ? app.host.frameOf(key) : app.noteElement)?.getBoundingClientRect();
				new Menu(app.templateItemList((template) => app.insertBlock(template.source)), { x: rect?.left ?? 80, y: (rect?.bottom ?? 120) + 4, search: true });
			},
		},
		{ id: 'Block.Delete', title: 'Delete the block', run: () => activeKey() && app.deleteBlock(activeKey()!) },
		{
			id: 'Block.EditAsText',
			title: 'Edit the block as text',
			explain: 'Its own text in place (a table’s lines, a column with its blocks); again to go back',
			run: () => {
				// the block typed in or selected, else the one the focus is in (a table's cells)
				const key = activeKey() ?? (document.activeElement ? app.host.keyAt(document.activeElement) : undefined);
				if (app.viewMode === 'Edit' && key) app.session.editAsText(key);
			},
		},
		// the link the cursor is in (the link card's Open, from the keyboard)
		{ id: 'Link.OpenHere', title: 'Open the link here', explain: 'The link clicked, or the one the cursor is in', run: () => void app.openLinkAtCursor('ThisTab') },
		{ id: 'Link.OpenNewTab', title: 'Open the link in a new tab', explain: 'The link clicked, or the one the cursor is in', run: () => void app.openLinkAtCursor('NewTab') },
		{ id: 'Link.OpenBehind', title: 'Open the link in a tab behind', explain: 'The link clicked, or the one the cursor is in; the note you are in stays in front', run: () => void app.openLinkAtCursor('TabBehind') },
		{ id: 'Block.Duplicate', title: 'Duplicate the block', run: () => app.model() && activeKey() && duplicateBlock(app.model()!, activeKey()!) },
		{ id: 'Block.MoveUp', title: 'Move the block up', run: () => app.model() && activeKey() && moveBlock(app.model()!, activeKey()!, -1) },
		{ id: 'Block.MoveDown', title: 'Move the block down', run: () => app.model() && activeKey() && moveBlock(app.model()!, activeKey()!, 1) },
	];
	for (const command of commandList) commandRegistry.register(command);

	let macroDisposeList: (() => void)[] = [];
	/** Your macros become commands (with hotkeys and a place in the palette). */
	function registerMacro(): void {
		for (const dispose of macroDisposeList) dispose();
		macroDisposeList = [];
		for (const macro of setting.macroList()) {
			try {
				macroDisposeList.push(
					commandRegistry.register({
						id: macro.id,
						title: `Macro: ${macro.title}`,
						run: () => {
							for (const step of macro.stepList) commandRegistry.run(step.command, step.argument);
						},
					}),
				);
			} catch {
				// a macro whose ID clashes with a command is skipped
			}
		}
	}
	registerMacro();
	return { registerMacro };
}
