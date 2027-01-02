// Octaether Ink, web app: wires the core (registry, render host, edit session), the modules and
// plugins, the workspace (a vault or single files, in tabs), and the Obsidian-style shell around them.

import './app.css';
import './layout.css';
import { formatName } from '@octaether/core-format';
import { type ClickToEdit, CommandRegistry, EditSession, type HotkeyBinding, insertTemplate, installEditStyle, mouseChord, plainFieldEngine } from '@octaether/core-edit';
import { type HostService, Registry, RenderHost, ThemeRegistry, installBaseStyle, themeContext } from '@octaether/core-render';
import { type Definition, type InsertText, insertTextEvent, type LookAccess, type PageBackground, pageBackgroundExtension, type PopupMenu, type TextFieldEngine, type ThemeLibrary, type VaultFile, lookExtension, menuExtension, normalizeHex, readStoredJson, storageExtension, storageOf, t, themeLibraryExtension, tr, vaultFileExtension } from '@octaether/core-sdk';
import { baseName, parentPath, stemOf } from '@octaether/core-vault';
import { calendarModule } from '@octaether/module-calendar';
import { chemModule } from '@octaether/module-chem';
import { codeModule, loadLanguageFile } from '@octaether/module-code';
import { htmlModule } from '@octaether/module-html';
import { inkModule } from '@octaether/module-ink';
import { boardModule, insertOnBoard, isBoardNote } from '@octaether/module-board';
import { layoutModule } from '@octaether/module-layout';
import { markdownModule } from '@octaether/module-markdown';
import { mathModule } from '@octaether/module-math';
import { imageModule, videoModule } from '@octaether/module-media';
import { plotModule } from '@octaether/module-plot';
import { propertyModule } from '@octaether/module-property';
import { tableModule } from '@octaether/module-table';
import { textModule } from '@octaether/module-text';
import { tikzModule } from '@octaether/module-tikz';
import { aiPlugin } from '@octaether/plugin-ai';
import { palettePlugin } from '@octaether/plugin-palette';
import { themePlugin } from '@octaether/plugin-theme';
import { canOpenFolder } from './file-system';
import type { FindBar } from './find-bar';
import { setupFormatBar } from './format-bar';
import type { GraphView } from './graph-view';
import { setupGutter } from './gutter';
import { setupHoverHighlight } from './hover-highlight';
import { icon } from './icon';
import { resolveLanguage, saveLanguage, savedLanguage, startLanguage, switchLanguage } from './language';
import { NoteHead } from './note-head';
import { SettingStore } from './setting-store';
import type { openSettingModal as OpenSettingModal } from './setting-modal';
import { Sidebar } from './sidebar';
import type { SourceEditorOption, SourceView } from './source-editor';
import { StartScreen } from './start-screen';
import { StatusBar } from './status-bar';
import { createId, forgetRecent, lastEntry, onRecentChange, readJson, recentList, rememberRecent, storageKey, writeJson } from './storage';
import { TabBar } from './tab-bar';
import { markEnabled, markPage, pageMarkChanged } from './page-mark';
import { installCustomCss } from './custom-css';
import { hookText } from './hook-list';
import { themeReferenceText } from './theme-reference';
import { hotkeyProblemList } from './setting-store';
import { applyRibbon, drawPluginRibbon, headerButtonList, ribbonItemList } from './theme-button';
import { holdScroll, scrollBoxTo } from './scroll-hold';
import { type NoteSpot, captureAnchor, holdAnchor, spotOf } from './scroll-anchor';
import { blockOfLine, lineOfBlock, startLineList } from './source-place';
import { cssColorOf, tagColorMap, tagColorSetting } from './tag-color';
import { folderColorSetting, movedFolderColor, noteColorSetting, pathColorOf } from './folder-color';
import { Menu, closeAllMenu, confirmDialog, currentMenu, escapeHtml, toast } from './ui';
import { type Tab, Workspace } from './workspace';
import { type AppContext, type AppCore, type ViewMode, element } from './app-context';
import { installAppExtension } from './app-extension';
import { installAppUpdate } from './app-update';
import { installBlockAction } from './block-action';
import { installChromeTheme } from './chrome-theme';
import { installColorMenu } from './color-menu';
import { apple, appBindingList as defaultAppBindingList, installCommand, keyText } from './command';
import { installFileView } from './file-view';
import { HistoryRouter, revertField } from './history';
import { installKeyboard } from './keyboard';
import { installMediaDrop } from './media-drop';
import { enabledOf } from './migration';
import { installNoteMenu } from './note-menu';
import { installNoteOpen } from './note-open';
import { installLinkCard } from './link-card';
import { installNoteTarget } from './note-target';
import { installPanel } from './panel';
import { phoneQuery, platform } from './platform';
import { appSettingList, dockPlaceKey, modeSetting, themeSetting } from './setting-definition';
import { installTrash } from './trash';
import { installVaultOpen } from './vault-open';
// the one place the version is written: the repository's package.json (README §12.3)
import { version as packageVersion } from '../../../package.json';


export const appVersion: string = packageVersion;
export type { ViewMode };

const setting = new SettingStore();
setting.define([...appSettingList, themeSetting, modeSetting]);

// ---------------------------------------------------------------- core

installBaseStyle();
installEditStyle();

const registry = new Registry();
const themeRegistry = new ThemeRegistry();
const commandRegistry = new CommandRegistry();
// what is on and off, with the names earlier versions gave them (migration.ts)
const enabledState = enabledOf(readJson<Record<string, boolean>>(storageKey.Enabled, {}));
const definitionList: Definition[] = [
	textModule,
	propertyModule,
	layoutModule,
	boardModule,
	inkModule,
	mathModule,
	codeModule,
	chemModule,
	tikzModule,
	tableModule,
	plotModule,
	calendarModule,
	imageModule,
	videoModule,
	markdownModule,
	htmlModule,
	themePlugin,
	palettePlugin,
	aiPlugin,
];
for (const definition of definitionList) registry.add(definition, enabledState[definition.name] ?? true);
// the modules' own settings, and the alias switch and symbols of each block type that has aliases
setting.define(registry.settingList().map((item) => item.setting));

/** The app's own default keys, and those modules and plugins give their commands (the drawing tool's, in its `Drawing` context). */
let appBindingList: HotkeyBinding[] = [];
const moduleBindingList: HotkeyBinding[] = [];
function refreshDefaultBinding(): void {
	setting.defaultBindingList = [...appBindingList, ...moduleBindingList];
	setting.defaultBindingChanged();
}

const service: HostService = {
	registerCommand: (command) => {
		const remove = commandRegistry.register(command);
		const bindingList = (command.key ?? []).map((key): HotkeyBinding => ({ key, command: command.id, ...(command.when ? { when: command.when } : {}) }));
		moduleBindingList.push(...bindingList);
		refreshDefaultBinding();
		return () => {
			remove();
			// a cleanup may run twice (the module's own, then the registry's): a binding already gone must not take another's place
			for (const binding of bindingList) if (moduleBindingList.includes(binding)) moduleBindingList.splice(moduleBindingList.indexOf(binding), 1);
			refreshDefaultBinding();
		};
	},
	registerTheme: (theme) => themeRegistry.register(theme),
	setting: (id) => setting.get(id),
	setSetting: (id, value) => setting.set(id, value),
	theme: () => themeContext(themeRegistry.current()),
	// a plugin choosing a theme chooses it as you would: saved, and shown in Appearance
	applyTheme: (name, option) => app.chooseTheme(name, option),
	// a theme edited in its editor is a step of the page's Ctrl+Z too, in order with note edits and settings
	history: {
		record: (key, undo, redo) => setting.recordStep(key, undo, redo),
		step: (kind) => {
			const done = setting.history(kind);
			// Setting, if open, shows what is now so
			if (done) document.dispatchEvent(new Event('oi-setting-redraw'));
			return done;
		},
		can: (kind) => (kind === 'Undo' ? setting.undoTime() !== undefined : setting.canRedo()),
	},
	themeList: () => themeRegistry.list(),
};

/** The page can be painted (the workspace and the note's renderer exist). */
let pageReady = false;

// ---------------------------------------------------------------- the app's parts, for the feature files

/**
 * Ctrl+Z from anywhere: a field typed into and not kept yet is put back first; then the latest step of
 * the note's history or Setting's (history.ts).
 */
const history = new HistoryRouter({
	note: () => {
		const note = graphShown() ? undefined : model();
		return note ? { undoTime: () => note.undoTime(), canRedo: () => note.canRedo(), step: (kind) => (onPhone() ? showStep(note, () => void session.history(kind)) : void session.history(kind)) } : undefined;
	},
	// (on a phone Undo is a button over the note: the note's steps only, never a setting's you can't see change)
	setting: { undoTime: () => (onPhone() ? undefined : setting.undoTime()), canRedo: () => !onPhone() && setting.canRedo(), step: (kind) => void setting.history(kind) },
});

/** A phone, held either way (app.css). */
function onPhone(): boolean {
	return window.matchMedia?.(phoneQuery).matches === true;
}

/** A step taken back or again, and the view at what it changed when that is out of sight. */
function showStep(note: NonNullable<ReturnType<typeof model>>, step: () => void): void {
	let keyList: string[] = [];
	const stop = note.subscribe((change) => (keyList = [...change.changedKeySet]));
	step();
	stop();
	requestAnimationFrame(() => {
		const port = element('viewContent').getBoundingClientRect();
		const rectList = keyList.flatMap((key) => host.frameOf(key) ?? []).map((frame) => ({ frame, rect: frame.getBoundingClientRect() }));
		if (rectList.length === 0 || rectList.some(({ rect }) => rect.bottom > port.top + 8 && rect.top < port.bottom - 8)) return;
		rectList[0]!.frame.scrollIntoView({ block: 'center' });
	});
}

function undoGlobal(kind: 'Undo' | 'Redo'): void {
	if (kind === 'Undo' && revertField(document.activeElement)) return;
	history.step(kind);
}

/** A command's first key, as the device writes it (`Ctrl+Shift+M`, `⌘⇧M`). */
function hotkeyText(command: string): string {
	const key = setting.keyListOf(command)[0];
	return key ? keyText(key) : '';
}

// Every part is read when used (a getter), so a feature installed before a part is made still finds it.
const app = {
	registry,
	themeRegistry,
	commandRegistry,
	setting,
	get workspace() {
		return workspace;
	},
	get session() {
		return session;
	},
	get host() {
		return host;
	},
	history,
	get noteElement() {
		return noteElement;
	},
	get pageElement() {
		return pageElement;
	},
	get startScreen() {
		return startScreen;
	},
	get sidebar() {
		return sidebar;
	},
	get tabBar() {
		return tabBar;
	},
	get noteHead() {
		return noteHead;
	},
	get statusBar() {
		return statusBar;
	},
	get findBar() {
		return findBar;
	},
	get graphView() {
		return graphView;
	},
	get viewMode() {
		return viewMode;
	},
	get sourceEditor() {
		return sourceEditor;
	},
	get lastNote() {
		return lastNote;
	},
	get pageReady() {
		return pageReady;
	},
	model: () => model(),
	graphShown,
	setView,
	showTab,
	updateLayout,
	updateHeader,
	setSidebar,
	toggleGraph,
	focusFirstBlock,
	currentSelection,
	splitPane,
	createNote,
	openSetting,
	openVaultSearch,
	hotkeyText,
	applyTip,
	exportPicture: (key?: string) => exportPicture(key),
	exportMarkdown: () => exportMarkdown(),
	exportVault: () => exportVault(),
	chooseVaultZip: () => chooseVaultZip(),
	importVault: (file: Blob, name: string) => importVault(file, name),
	undoGlobal,
} satisfies AppCore as AppCore as AppContext;

// what plugins keep on the device, plugin pages (there before plugins start, since they add their
// pages as they start), and the theme
registry.registerExtension(storageExtension, platform.storage);
Object.assign(app, installPanel(app), installChromeTheme(app));
registry.attach(service);
app.applyAccentColor();
app.applySavedTheme();

const noteElement = element<HTMLDivElement>('note');
const pageElement = element('page');
const host = new RenderHost(noteElement, registry, themeRegistry);
// blocks far off screen wait to be laid out and drawn (a long note with many plots opens at once)
host.setLazy(true);
host.onTheme(() => app.paintPage());
// the notes of the last few tabs stay drawn, so switching back to one shows it at once
host.setKeep(6);


// ---------------------------------------------------------------- workspace

const workspace = new Workspace({
	formatOption: () => registry.formatOption(),
	setting: (id) => setting.get(id),
	confirm: (message, action, danger) => confirmDialog(message, action, danger),
	notify: (message, action) => toast(message, undefined, action),
	// another app's change (Claude Code writing the file): the view stays on the same block, the editor open where it was
	aroundOutside: (note, apply) => {
		const shown = note === workspace.note && viewMode !== 'Source' && !pageElement.hidden;
		const anchor = shown ? captureAnchor(element('viewContent'), noteElement) : undefined;
		apply();
		if (note === workspace.note) session.followModel();
		if (anchor) holdAnchor(element('viewContent'), noteElement, anchor, 800);
	},
	// where the tab in front is in its note, kept in its history (Back comes back there)
	spotOf: (tab) => {
		const note = workspace.note;
		if (tab !== shownTab || !note || note.model !== shownModel) return undefined;
		return currentSpot(note.model);
	},
	// a vault's own settings (theme, aliases, hotkeys) apply before its notes show, so they are drawn once
	prepareVault: async (vault, source) => {
		await setting.attachVault(source?.kind === 'Guide' ? undefined : vault);
		// the vault's own themes (.oi/Theme/) come before its theme setting is read
		await registry
			.extension<ThemeLibrary>(themeLibraryExtension)
			?.reload(vault && source?.kind !== 'Guide' ? { list: () => vault.allEntryList(), read: (path) => vault.read(path) } : null)
			.catch(() => undefined);
		app.applyAccentColor();
		app.applySavedTheme();
		app.applyEditorSetting();
		app.hotkeyManager.setBindingList(setting.bindingList());
		app.registerMacro();
	},
	// a note or a folder made: a step of the app's own history (the notes' are their own)
	record: (key, undo, redo) => setting.recordStep(key, undo, redo),
	forgetStep: (key) => setting.forgetStep(key),
	madeAgain: (note) => readyNewNote(note.model),
	// a folder's color, and a note's, follow it when it moves or is renamed
	moved: (from, to) => {
		for (const id of [folderColorSetting, noteColorSetting]) {
			const value = setting.get(id);
			if (!Array.isArray(value)) continue;
			const next = movedFolderColor(value, from, to);
			if (JSON.stringify(next) !== JSON.stringify(value)) setting.set(id, next, { history: false });
		}
	},
});

pageReady = true;

const model = (): import('@octaether/core-model').NoteModel | undefined => workspace.note?.model;


let viewMode: ViewMode = (setting.get('Editor.DefaultView') as ViewMode | undefined) ?? 'Edit';
let slashMenu: Menu | undefined;
let slashAnchor: HTMLElement | undefined;
let sourceEditor: SourceView | undefined;
let sourceCursor: { line: number; column: number } | undefined;
let unsubscribeNote: (() => void) | undefined;
let applyingSource = false;
/** The tab and note on screen, to keep each tab's scroll position when switching. */
let shownTab: Tab | undefined;
let shownModel: import('@octaether/core-model').NoteModel | undefined;
/** The note shown last (its path follows a rename), for a plugin's page in front of it: what the AI's chat is about. */
let lastNote: import('./workspace').OpenNote | undefined;

function placeSlashMenu(): void {
	if (!slashMenu || !slashAnchor) return;
	const rect = slashAnchor.getBoundingClientRect();
	slashMenu.place(rect.left, rect.bottom + 4, rect.top);
}

// the live editor (paragraphs drawn as you type them): its code loads soon after the start, or on the first edit
let liveEngine: TextFieldEngine | Promise<TextFieldEngine> | undefined;
/** The live editor's code, once loaded: the Source view is drawn with it too. */
let liveModule: typeof import('./live-field') | undefined;
const loadLiveEngine = (): TextFieldEngine | Promise<TextFieldEngine> =>
	(liveEngine ??= import('./live-field').then((module) => {
		liveModule = module;
		return (liveEngine = module.liveFieldEngine);
	}));

/** A click on a link edits it: in the Edit view, without Ctrl (⌘), unless Setting says a click opens links. */
function linkClickEdits(event: MouseEvent): boolean {
	return viewMode === 'Edit' && app.linkOpenFor(mouseChord(event, apple)) === undefined;
}

// a block's own text fields (a table's cell): the live editor once loaded and on, else the plain one
host.setTextField((option) => (liveEngine && !(liveEngine instanceof Promise) && setting.get('Editor.LivePreview') !== false ? liveEngine : plainFieldEngine).create(option));

const session = new EditSession(host, registry, model, {
	liveEngine: () => (setting.get('Editor.LivePreview') === false ? undefined : loadLiveEngine()),
	// a link in the Edit view: a click edits it, unless that click opens links (Setting → Hotkey: Ctrl+click, by default)
	linkEdits: (event) => linkClickEdits(event),
	// Ctrl+Z while typing: the latest step of the note's history or Setting's (a theme changed meanwhile)
	onHistory: (kind) => history.step(kind),
	clickToEdit: () => (setting.get('Editor.ClickToEdit') as ClickToEdit | undefined) ?? 'SingleClick',
	readOnly: () => viewMode !== 'Edit',
	spellcheck: () => setting.get('Text.SpellCheck') !== false,
	onStateChange: () => statusBar.schedule(),
	onSlash: (key, query, anchor) => {
		if (query === undefined) {
			slashMenu?.close();
			slashMenu = undefined;
			return;
		}
		slashAnchor = anchor;
		if (!slashMenu) {
			// inside an event (its notes, under a calendar): anything but a Calendar
			const note = model();
			let inEvent = false;
			for (let at = note?.parentOf(key); at && note; at = note.parentOf(at.key)) if (at.type === 'Event') inEvent = true;
			slashMenu = new Menu(app.templateItemList((template) => app.applySlash(key, template), inEvent ? (template) => template.type !== 'Calendar' : undefined), {
				x: 0,
				y: 0,
				externalQuery: true,
				emptyText: 'No block type matches',
				onClose: () => {
					slashMenu = undefined;
					slashAnchor = undefined;
				},
			});
		}
		slashMenu.setQuery(query);
		// measured on every keystroke: the block may have moved since the menu opened
		placeSlashMenu();
	},
});

// a block asks for an empty paragraph to type in (a calendar's event: Write notes)
host.root.addEventListener(insertTextEvent, (event) => {
	const detail = (event as CustomEvent<InsertText>).detail;
	if (viewMode === 'Edit') session.insertParagraph(detail.parentKey, detail.afterKey);
});

// ---------------------------------------------------------------- the features, each in a file of its own

appBindingList = defaultAppBindingList();
refreshDefaultBinding();
Object.assign(
	app,
	installVaultOpen(app),
	installNoteOpen(app),
	installLinkCard(app),
	installFileView(app),
	installAppExtension(app),
	installColorMenu(app),
	installBlockAction(app),
	installCommand(app),
	installKeyboard(app),
	installNoteMenu(app),
	installTrash(app),
);
installMediaDrop(app);
// text selected on the drawn page copies as the note's own text (Markdown, TeX, whole blocks), so it pastes
// anywhere as what it is; Cut (in the Edit view) takes it out as one undo step. Its code loads when the app is idle
let sourceCopy: typeof import('./selection-source') | undefined;
for (const kind of ['copy', 'cut'] as const) {
	document.addEventListener(kind, (event) => {
		if (!sourceCopy || viewMode === 'Source' || (kind === 'cut' && viewMode !== 'Edit')) return;
		const source = sourceCopy.selectionSource(session);
		if (!source || !event.clipboardData) return;
		event.preventDefault();
		event.clipboardData.setData('text/plain', kind === 'cut' ? source.cutText : source.text);
		if (kind === 'cut') {
			source.cut();
			document.getSelection()?.removeAllRanges();
		}
	});
}
installNoteTarget(app);
installAppUpdate(app);
// a setup just imported (the app started again with it): said so, with Undo
try {
	if (sessionStorage.getItem('OctaetherInk.SetupImported') !== null) void import('./setup-file').then((module) => module.announceImport());
} catch {
	// no session storage: nothing was imported in this tab
}
// typing help from the modules (Math: the \ list, symbols and shortcuts as you type, Tab through places and cells),
// after the keyboard's menu keys, in any field that says what it is for. Its code loads when such a field first
// takes the focus, so the first start stays small
let typingHost: Promise<void> | undefined;
document.addEventListener(
	'focusin',
	(event) => {
		if (typingHost || !(event.target as Element | null)?.closest?.('[data-oi-typing]')) return;
		typingHost = import('./typing-host').then((module) => module.installTypingHost({ registry, setting: (id) => setting.get(id), menu: () => registry.extension<PopupMenu>(menuExtension) }));
	},
	true,
);

// ---------------------------------------------------------------- views

const noteHead = new NoteHead(element('noteHead'), {
	model,
	name: () => (workspace.note ? stemOf(workspace.note.path) : ''),
	readOnly: () => viewMode === 'Read' || workspace.note === undefined,
	rename: async (name) => {
		const note = workspace.note;
		if (!note) return false;
		if (note.external && workspace.kind === 'Vault') {
			toast(t('This note isn’t in the vault. Save it into the vault first (Ctrl+S).'));
			return false;
		}
		return (await workspace.rename(note.path, name)) !== undefined;
	},
	onTitleDone: () => focusFirstBlock(),
	addProperty: () => app.addProperty(),
	pageLayout: () => app.pageLayoutOf(model()),
	setPageLayout: (layout) => app.setPageLayout(layout),
	moveHeaderProperty: () => app.moveHeaderProperty(),
});

// a block folded or deleted near the end leaves the page where it was (another note goes to its own place)
holdScroll(element('viewContent'));

// Find and replace, its code loaded the first time it opens (Ctrl+F); until then there is nothing to close or refresh
let findReal: FindBar | undefined;
let findLoad: Promise<FindBar> | undefined;
const loadFind = (): Promise<FindBar> =>
	(findLoad ??= import('./find-bar').then(({ FindBar: Bar, NoteFindTarget, SourceFindTarget }) => {
		const noteTarget = new NoteFindTarget(model, host, session);
		const sourceTarget = new SourceFindTarget(
			() => sourceEditor,
			() => sourceEditor?.flush(),
		);
		findReal = new Bar(element('viewContent'), () => (viewMode === 'Source' ? sourceTarget : workspace.note ? noteTarget : undefined), (message) => toast(message));
		return findReal;
	}));
const findBar: Pick<FindBar, 'open' | 'close' | 'isOpen' | 'refresh'> = {
	open: (...given) => void loadFind().then((bar) => bar.open(...given)),
	close: () => findReal?.close(),
	isOpen: () => findReal?.isOpen() ?? false,
	refresh: () => findReal?.refresh(),
};

// The graph view and the settings come in their own files, fetched right after the app starts
// (the first screen doesn't wait for them); `ready` waits, so they open at once afterwards.
let graphViewShown: GraphView | undefined;
/** A color as written (a theme color's name, a hex) as a canvas can draw it. */
function canvasColor(color: string | undefined): string | undefined {
	const css = color ? cssColorOf(color) : undefined;
	const variable = css && /^var\((--[\w-]+)\)$/.exec(css);
	return variable ? getComputedStyle(document.documentElement).getPropertyValue(variable[1]!).trim() || undefined : css;
}

const graphLoad = import('./graph-view').then(({ GraphView: View }) => {
	graphViewShown = new View(element('graphHost'), {
		vault: () => workspace.vault,
		currentPath: () => {
			const note = workspace.tab?.note;
			return note && !note.external ? note.path : undefined;
		},
		openNote: (path) => void workspace.openNote(path),
		searchTag: (tag) => openVaultSearch(`tag:${tag}`),
		tagColor: (tag) => canvasColor(tagColorMap(setting.get(tagColorSetting)).get(tag.toLowerCase())?.color),
		noteColor: (path) => canvasColor(pathColorOf(setting.get(folderColorSetting), setting.get(noteColorSetting), path)),
		tagMenu: (tag, x, y) => app.tagMenu(tag, x, y),
		close: () => void workspace.hideGraph(),
	});
	if (graphShown()) graphViewShown.show();
	return graphViewShown;
});
const graphView = {
	show: (): void => void graphLoad.then((view) => graphShown() && view.show()),
	hide: (): void => graphViewShown?.hide(),
	rebuild: (): void => graphViewShown?.rebuild(),
	/** Its own words in the language now (another chosen). */
	label: (): void => graphViewShown?.label(),
};
let openSettingModal: typeof OpenSettingModal | undefined;
const settingLoad = import('./setting-modal').then((module) => (openSettingModal = module.openSettingModal));


const sidebar = new Sidebar(element('sidebar'), {
	workspace,
	openNote: (path, how) => {
		void app.openHow(path, how);
		if (how !== 'Background' && app.sidebarCovers()) setSidebar(false);
	},
	openFile: (path, how) => {
		void app.openHow(path, how);
		if (how !== 'Background' && app.sidebarCovers()) setSidebar(false);
	},
	// a PDF or slides: their pages (file-view.ts), when a module draws them
	moduleOpens: (path) => registry.extension<PageBackground>(pageBackgroundExtension)?.reads(path) === true,
	newNote: (folder) => void createNote(folder),
	notify: (message) => toast(message),
	tagMenu: (tag, x, y) => app.tagMenu(tag, x, y),
	folderColor: (path, own) => app.folderCss(path, own),
	colorFolder: (path, x, y) => app.colorFolder(path, x, y),
	colorNote: (path, x, y) => app.colorNote(path, x, y),
	openSearchResult: (path, query, matchCase, regex, how) => {
		if (how === 'Background') {
			void workspace.openNote(path, { newTab: true, background: true });
			return;
		}
		void workspace.openNote(path, { newTab: how === 'NewTab' }).then((opened) => {
			if (opened) findBar.open(false, query, { matchCase, regex });
		});
	},
	vaultMenu: (x, y) => void app.openVaultMenu(x, y),
	copyLink: (path) => void navigator.clipboard?.writeText(app.linkTextOf(path)).then(() => toast(t('Link copied.'))),
	canOpenFolder: canOpenFolder(),
	moveToFolder: () => void app.moveToFolder(),
	downloadAll: () => void app.downloadAll(),
	renderNoVault: (container) => app.renderNoVault(container),
});



const tabBar = new TabBar(element('tabBar'), {
	workspace,
	newNote: () => void createNote(),
	closeTab: (id) => void workspace.closeTab(id),
	menu: (tab, x, y) => app.tabMenu(tab, x, y),
	color: (tab) => tabColor(tab),
	onDragStart: () => void loadPane().then((pane) => pane.armDrop(paneHost)),
});


/** A tab's color: its note's or file's folder's. */
function tabColor(tab: import('./workspace').Tab): string | undefined {
	const path = tab.view === 'File' ? tab.file : tab.view === 'Note' && tab.note && !tab.note.external ? tab.note.path : undefined;
	return path ? app.folderCss(path) : undefined;
}

// ---------------------------------------------------------------- panes

// The screen splits into panes (pane.ts, loaded when it first does). The pane with the focus holds
// the app's own tab bar, header, and view; each pane keeps how it shows a note (Edit, Read, Source).
let paneModule: typeof import('./pane') | undefined;
const loadPane = async (): Promise<typeof import('./pane')> => (paneModule ??= await import('./pane'));
const paneHost: import('./pane').PaneHost = {
	workspace,
	registry,
	themeRegistry,
	root: document.querySelector<HTMLElement>('.workspace')!,
	tabBar: element('tabBar'),
	header: element('viewHeader'),
	content: element('viewContent'),
	mode: () => viewMode,
	setMode: (mode) => setView(mode as ViewMode),
	newNote: () => void createNote(),
	closeTab: (id) => void workspace.closeTab(id),
	tabMenu: (tab, x, y) => app.tabMenu(tab, x, y),
	syncScroll: () => setting.get('Editor.SyncScroll') !== false,
	tabColor: (tab) => tabColor(tab),
};
let focusedPane = workspace.paneId;
let paneShape = '';

/** After the panes changed: the focus moves the app's parts (and each pane's own view), and the layout is drawn again. */
function arrangePane(): void {
	if (workspace.paneId !== focusedPane) {
		const left = workspace.paneList.find((pane) => pane.id === focusedPane);
		if (left) left.mode = viewMode;
		// where the tab being left was scrolled to, before its view moves
		if (shownTab) rememberScroll(shownTab);
		focusedPane = workspace.paneId;
		const mode = (workspace.pane.mode as ViewMode | undefined) ?? viewMode;
		if (mode !== viewMode) setView(mode);
	}
	const shape = `${JSON.stringify(workspace.layout)} ${focusedPane}`;
	if (shape === paneShape) return;
	paneShape = shape;
	if (workspace.paneList.length < 2 && !paneModule) return;
	void loadPane().then((pane) => pane.layoutPane(paneHost));
}

/** A new pane beside the one with the focus, showing what it shows. */
function splitPane(side: 'Right' | 'Bottom'): void {
	session.close();
	sourceEditor?.flush();
	paneModule?.glideLayout();
	workspace.splitPane(side);
}

const statusBar = new StatusBar(element('status'), {
	registry,
	setting,
	workspace,
	selection: () => currentSelection(),
	cursor: () => (viewMode === 'Source' ? sourceCursor : undefined),
	save: () => void workspace.save(true),
	themeStatus: () => themeRegistry.current().status,
});
// another theme (or the one in use changed): the items it shows
themeRegistry.subscribe(() => statusBar.schedule());

const startScreen = new StartScreen(element('startScreen'), {
	canOpenFolder: canOpenFolder(),
	version: appVersion,
	createVault: () => void app.createVault(),
	openFolder: () => void app.openFolder(),
	quickNote: () => void createNote(),
	openFile: () => void app.openFile(),
	openSample: () => void app.openGuide(),
	openRecent: (entry) => void app.openRecent(entry, true),
	removeRecent: (entry) => forgetRecent(entry.id),
	recentList,
	onRecentChange,
	hotkeyText,
});

function currentSelection(): string {
	if (viewMode === 'Source' && sourceEditor) {
		const { start, end } = sourceEditor.selection();
		return sourceEditor.text().slice(start, end);
	}
	const textarea = session.activeField();
	if (textarea) return textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
	const selection = document.getSelection();
	return selection && !selection.isCollapsed && noteElement.contains(selection.anchorNode) ? selection.toString() : '';
}

function focusFirstBlock(): void {
	const note = model();
	if (!note || viewMode !== 'Edit') return;
	// start writing in the first text block (a Property block at the top is skipped)
	let first = note.document.itemList.find((node) => node.type !== 'Property');
	if (isBoardNote(note)) {
		if (!first) insertOnBoard('');
		else if (first.type === 'Text') app.editFirst([first.key]);
		return;
	}
	if (!first) first = note.get(insertTemplate(note, null, note.document.itemList.at(-1)?.key ?? null, '')[0]!);
	if (first) app.editFirst([first.key]);
}

function graphShown(): boolean {
	return workspace.tab?.view === 'Graph';
}

/** Shows what is open: the start screen, an empty vault, a note, a file, or the graph. */
function updateLayout(): void {
	app.paintPage();
	const kind = workspace.kind;
	const note = workspace.note;
	const graphOpen = graphShown();
	const file = workspace.file;
	document.body.classList.toggle('in-vault', kind === 'Vault');
	document.body.classList.toggle('no-vault', kind !== 'Vault');
	const start = kind === 'None' && workspace.tabList.length === 0;
	element('startScreen').hidden = !start;
	// the start screen is a page of its own: no Back, Forward, or view buttons over it
	element('viewHeader').hidden = start;
	element('emptyView').hidden = !(kind === 'Vault' && !note && !graphOpen && !file && workspace.tab?.view !== 'Panel');
	pageElement.hidden = !note || graphOpen || workspace.tab?.view === 'Panel';
	element('graphHost').hidden = !graphOpen;
	element('fileView').hidden = file === undefined;
	element('panelHost').hidden = workspace.tab?.view !== 'Panel';
	// a plugin's page has its own buttons: no Source, Edit, and Read over it
	element('viewHeader').classList.toggle('no-mode', graphOpen || file !== undefined || workspace.tab?.view === 'Panel');
	element('tabBar').hidden = kind === 'None';
	// with no vault the sidebar offers vaults to open (shut unless you open it)
	const showSidebar = sidebar.isOpen();
	element('sidebar').hidden = !showSidebar;
	document.body.classList.toggle('sidebar-open', showSidebar);
	element('sidebar').style.width = `${sidebar.width()}px`;
	element('ribbonSidebar').classList.toggle('active', showSidebar);
	element('ribbonGraph').classList.toggle('active', graphOpen);
	element('viewHeader').classList.toggle('empty', !note && !graphOpen && !file && workspace.tab?.view !== 'Panel');
	updateHeader();
	if (kind === 'Vault' && !note && !graphOpen && !file && workspace.tab?.view !== 'Panel') renderEmptyView();
}

function renderEmptyView(): void {
	const key = (command: string): string => (hotkeyText(command) ? `<kbd>${escapeHtml(hotkeyText(command))}</kbd>` : '');
	element('emptyView').innerHTML =
		'<div class="empty-state"><div class="empty-title">No note is open</div>' +
		`<button type="button" class="empty-link" data-command="Note.Create">Create a new note ${key('Note.Create')}</button>` +
		`<button type="button" class="empty-link" data-command="Note.Switch">Go to a note ${key('Note.Switch')}</button>` +
		`<button type="button" class="empty-link" data-command="Graph.Open">Open graph view ${key('Graph.Open')}</button>` +
		`<button type="button" class="empty-link" data-command="Vault.Close">${workspace.source?.kind === 'Guide' ? 'Close the guide' : 'Close this vault'}</button></div>`;
	for (const button of element('emptyView').querySelectorAll<HTMLButtonElement>('[data-command]')) button.addEventListener('click', () => commandRegistry.run(button.dataset.command!));
}

function updateHeader(): void {
	const note = workspace.note;
	const title = element('viewTitle');
	const file = workspace.file;
	if (graphShown()) {
		title.innerHTML = '<span class="view-crumb-name">Graph view</span>';
	} else if (file) {
		const folder = parentPath(file);
		title.innerHTML = `${folder ? `<span class="view-crumb">${escapeHtml(folder.split('/').join(' / '))} / </span>` : ''}<span class="view-crumb-name">${escapeHtml(baseName(file))}</span>`;
	} else if (note) {
		const folder = !note.external && workspace.kind === 'Vault' ? parentPath(note.path) : '';
		const badge = note.external && workspace.kind === 'Vault' ? `<span class="view-badge" title="${escapeHtml(t('Not saved in this vault'))}">${escapeHtml(t('outside vault'))}</span>` : workspace.source?.kind === 'Guide' ? `<span class="view-badge" title="${escapeHtml(t('The guide lives in memory: changes stay until you close it'))}">${escapeHtml(t('guide'))}</span>` : '';
		title.innerHTML = `${folder ? `<span class="view-crumb">${escapeHtml(folder.split('/').join(' / '))} / </span>` : ''}<span class="view-crumb-name">${escapeHtml(stemOf(note.path))}</span>${badge}`;
	} else title.textContent = '';
	const panelTitle = workspace.tab?.view === 'Panel' ? workspace.tab.panel?.title || t('New tab') : undefined;
	if (panelTitle !== undefined) title.innerHTML = `<span class="view-crumb-name">${escapeHtml(panelTitle)}</span>`;
	const name = panelTitle ?? (graphShown() ? t('Graph view') : file ? baseName(file) : note ? stemOf(note.path) : '');
	document.title = name ? `${name}${workspace.source ? ` - ${workspace.source.name}` : ''} - Octaether Ink` : workspace.source ? `${workspace.source.name} - Octaether Ink` : 'Octaether Ink';
	for (const button of document.querySelectorAll<HTMLButtonElement>('.view-mode [data-mode]')) {
		const active = button.dataset.mode === viewMode;
		button.classList.toggle('active', active);
		button.setAttribute('aria-checked', String(active));
	}
	(element('viewBack') as HTMLButtonElement).disabled = !workspace.canGoBack();
	(element('viewForward') as HTMLButtonElement).disabled = !workspace.canGoForward();
	updateUndo();
	document.body.dataset.view = viewMode;
}

/** The header's Undo and Redo (a phone's): there while a note is written in, lit while there is a step. */
function updateUndo(): void {
	const note = graphShown() ? undefined : model();
	for (const [id, can] of [['viewUndo', note?.canUndo()], ['viewRedo', note?.canRedo()]] as const) {
		const button = element(id) as HTMLButtonElement;
		button.hidden = !note || viewMode === 'Read';
		button.disabled = !can;
	}
}

/** Shows the tab in front: its note (mounted, with its own scroll position), or the graph. */
function showTab(): void {
	const tab = workspace.tab;
	const note = workspace.note;
	// the tab being left keeps where it was scrolled to; a tab that moved on to another note starts that one at its own place
	if (shownTab && shownModel && shownTab.note?.model === shownModel) rememberScroll(shownTab);
	if (tab === shownTab && note?.model === shownModel && note) {
		updateLayout();
		return;
	}
	session.close();
	session.select(undefined);
	findBar.close();
	gutterControl.hide();
	hoverControl.hide();
	unsubscribeNote?.();
	unsubscribeNote = undefined;
	shownTab = tab;
	shownModel = note?.model;
	if (note && !note.external && tab?.view === 'Note') lastNote = note;
	app.showPanel(tab?.view === 'Panel' ? tab : undefined);
	if (tab?.view === 'Panel') {
		host.unmount();
		sourceEditor?.destroy();
		sourceEditor = undefined;
		graphView.hide();
		app.renderFileView();
		updateLayout();
		// another view: from its top (the note's length kept by the scroll hold would leave it far down)
		scrollBoxTo(element('viewContent'), 0);
		statusBar.schedule();
		return;
	}
	if (graphShown()) {
		host.unmount();
		sourceEditor?.destroy();
		sourceEditor = undefined;
		app.renderFileView();
		updateLayout();
		scrollBoxTo(element('viewContent'), 0);
		graphView.show();
		statusBar.schedule();
		return;
	}
	graphView.hide();
	app.renderFileView();
	if (workspace.file) {
		host.unmount();
		sourceEditor?.destroy();
		sourceEditor = undefined;
		updateLayout();
		scrollBoxTo(element('viewContent'), tab?.scroll ?? 0);
		statusBar.schedule();
		return;
	}
	if (!note) {
		host.unmount();
		sourceEditor?.destroy();
		sourceEditor = undefined;
		updateLayout();
		scrollBoxTo(element('viewContent'), 0);
		statusBar.schedule();
		return;
	}
	host.mount(note.model);
	// a Full width block on the page (a class, not CSS's :has(): that looks at every block again after each change)
	const markWide = (): void => void app.pageElement.classList.toggle('has-wide', note.model.document.itemList.some((node) => node.property.get('Wide') === true));
	markWide();
	unsubscribeNote = note.model.subscribe((change) => {
		statusBar.schedule();
		queueMicrotask(updateUndo);
		markWide();
		// a Property block added or removed changes what the note's top offers
		if (change.notePropertyChanged) noteHead.refresh();
		else noteHead.noteChanged(change.structure);
		if (pageMarkChanged(change, note.model)) markPage(app.pageElement, note.model, note.external ? undefined : note.path);
		if (change.notePropertyChanged || change.structure) app.applyPageLayout();
		if (viewMode === 'Source' && sourceEditor && !applyingSource) sourceEditor.setText(note.model.serialize());
		if (findBar.isOpen()) scheduleFindRefresh();
	});
	markPage(app.pageElement, note.model, note.external ? undefined : note.path);
	// show the page first: the title and the Source view measure their text
	app.applyPageLayout();
	updateLayout();
	noteHead.refresh();
	if (viewMode === 'Source') openSourceEditor();
	// back to the block that was at the top (blocks drawing late, math or a table, would move a pixel place)
	if (tab?.anchor && viewMode !== 'Source') holdAnchor(element('viewContent'), noteElement, tab.anchor);
	else scrollBoxTo(element('viewContent'), tab?.scroll ?? 0);
	statusBar.schedule();
}

/** Where the note in front is, by the block at the top of the view (the Edit and Read views; Source: by its line). */
function currentSpot(note: import('@octaether/core-model').NoteModel): NoteSpot | undefined {
	if (pageElement.hidden) return undefined;
	if (viewMode === 'Source') return undefined;
	return spotOf(note.document.itemList, captureAnchor(element('viewContent'), noteElement));
}

/** Where a tab's note is scrolled to, as pixels and by the block at the top of the view. */
function rememberScroll(tab: NonNullable<typeof shownTab>): void {
	const box = element('viewContent');
	tab.scroll = box.scrollTop;
	tab.anchor = tab.view === 'Note' && viewMode !== 'Source' && !pageElement.hidden ? captureAnchor(box, noteElement) : undefined;
}


let findTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleFindRefresh(): void {
	clearTimeout(findTimer);
	findTimer = setTimeout(() => findBar.refresh(), 250);
}

/** A Source view being made (its code loading): one at a time. */
let sourcePending = false;

/**
 * The Source view: the live one (the live editor's code, loaded after the start), or with Live preview off the
 * textarea one, loaded then. The note's text goes in (and the focus, with `focus`) once it is made.
 */
function openSourceEditor(focus = false): void {
	const note = model();
	if (!note) return;
	if (sourceEditor) {
		sourceEditor.setText(note.serialize());
		if (focus) sourceEditor.focus();
		return;
	}
	const make = (Editor: new (container: HTMLElement, option: SourceEditorOption) => SourceView): void => {
		const current = model();
		if (sourceEditor || viewMode !== 'Source' || !current) return;
		sourceEditor = new Editor(element('sourceHost'), sourceOption());
		sourceEditor.setText(current.serialize());
		if (focus) sourceEditor.focus();
		if (pendingSourceLine !== undefined) sourceEditor.showLine(element('viewContent'), pendingSourceLine);
		pendingSourceLine = undefined;
		findBar.refresh();
		statusBar.schedule();
	};
	const live = setting.get('Editor.LivePreview') !== false;
	if (live && liveModule) {
		make(liveModule.LiveSourceEditor);
		return;
	}
	if (sourcePending) return;
	sourcePending = true;
	const plain = (): Promise<new (container: HTMLElement, option: SourceEditorOption) => SourceView> => import('./source-editor').then((module) => module.SourceEditor);
	const load = live ? Promise.resolve(loadLiveEngine()).then(() => liveModule!.LiveSourceEditor) : plain();
	void load
		.catch(plain)
		.then(make)
		.finally(() => (sourcePending = false));
}

function sourceOption(): SourceEditorOption {
	return {
		onChange: (text) => {
			const current = model();
			if (!current) return;
			applyingSource = true;
			try {
				current.setText(text, { coalesceKey: 'Source' });
			} finally {
				applyingSource = false;
			}
		},
		onCursor: (line, column) => {
			sourceCursor = { line, column };
			statusBar.schedule();
		},
		isRawType: (type) => registry.formatOption().contentKind?.(type) === 'Raw',
		takesArgument: (type) => registry.formatOption().argumentKey?.(type) !== undefined,
		aliasList: () => registry.aliasState().aliasList,
		// Ctrl+Z in the live Source view: the note's own steps (the view shows the text they leave)
		onHistory: (kind) => {
			const current = model();
			if (kind === 'Undo') current?.undo();
			else current?.redo();
		},
	};
}

/** Switches between Source (the whole note as text), Edit, and Read. */
function setView(mode: ViewMode): void {
	if (mode === viewMode && (mode !== 'Source' || sourceEditor || sourcePending || !workspace.note)) {
		updateHeader();
		return;
	}
	const previous = viewMode;
	// what is at the top of the view stays there: the line in Source, the block in Edit and Read
	const carry = carryPlace(previous, mode);
	session.close();
	session.select(undefined);
	if (previous === 'Source' && sourceEditor) {
		sourceEditor.flush();
		sourceEditor.destroy();
		sourceEditor = undefined;
		sourceCursor = undefined;
	}
	viewMode = mode;
	workspace.pane.mode = mode;
	host.setReadOnly(mode === 'Read');
	gutterControl.hide();
	hoverControl.hide();
	element('sourceHost').hidden = mode !== 'Source';
	noteElement.hidden = mode === 'Source';
	if (mode === 'Source') openSourceEditor(true);
	noteHead.refresh();
	updateHeader();
	findBar.refresh();
	statusBar.schedule();
	app.pageChanged();
	carry?.();
}

/** The line a Source view being made goes to once it is there (its code may still be loading). */
let pendingSourceLine: number | undefined;

/**
 * Read before a view switch: what is at the top of the view, as the other view finds it. Returns what puts
 * it at the top of the new view (undefined: nothing to carry, Edit and Read are the same page).
 */
function carryPlace(from: ViewMode, to: ViewMode): (() => void) | undefined {
	const note = model();
	if (!note || (from === 'Source') === (to === 'Source')) return undefined;
	const box = element('viewContent');
	const option = registry.formatOption();
	const startOf = (): { startList: number[]; lineCount: number } => {
		const text = note.serialize();
		return { startList: startLineList(text, note.document.itemList, option), lineCount: text.split('\n').length };
	};
	if (from === 'Source') {
		if (!sourceEditor) return undefined;
		const line = sourceEditor.topLine(box);
		return () => {
			if (line === 0) {
				scrollBoxTo(box, 0);
				return;
			}
			const { startList, lineCount } = startOf();
			const at = blockOfLine(startList, lineCount, line);
			const key = at ? note.document.itemList[at.index]?.key : undefined;
			const frame = key ? noteElement.querySelector<HTMLElement>(`:scope > .oi-frame[data-oi-key="${CSS.escape(key)}"]`) : null;
			if (!frame || !key) return;
			holdAnchor(box, noteElement, { key, offset: frame.getBoundingClientRect().height * at!.part, top: box.scrollTop });
		};
	}
	// from the page: the block of the note crossing the view's top (or the first below it)
	const boxTop = box.getBoundingClientRect().top;
	let line = 0;
	if (box.scrollTop > 0) {
		const frame = [...noteElement.querySelectorAll<HTMLElement>(':scope > .oi-frame[data-oi-key]')].find((item) => item.getBoundingClientRect().bottom > boxTop + 1);
		const index = frame ? note.document.itemList.findIndex((node) => node.key === frame.dataset.oiKey) : -1;
		if (frame && index >= 0) {
			const rect = frame.getBoundingClientRect();
			const { startList, lineCount } = startOf();
			line = lineOfBlock(startList, lineCount, index, rect.height > 0 ? (boxTop - rect.top) / rect.height : 0);
		}
	}
	return () => {
		if (sourceEditor) sourceEditor.showLine(box, line);
		else pendingSourceLine = line;
	};
}

function toggleGraph(): void {
	if (graphShown()) {
		void workspace.hideGraph();
		return;
	}
	if (workspace.kind !== 'Vault') {
		toast(t('The graph shows the notes of a vault. Open a folder as a vault, your quick notes, or the welcome guide.'));
		return;
	}
	workspace.showGraph();
}

function setSidebar(open: boolean): void {
	sidebar.setOpen(open);
	updateLayout();
}

// a sidebar that lies over the page (a theme's Overlay) closes on a press anywhere else, and that
// press still does what it does (the dock's buttons, a link, the page): nothing is in its way
document.addEventListener(
	'pointerdown',
	(event) => {
		if (document.documentElement.dataset.oiSidebar !== 'Overlay' || window.matchMedia?.('(max-width: 640px)').matches || !sidebar.isOpen()) return;
		const target = event.target as Element;
		if (target.closest('#sidebar, .menu, .modal-backdrop, #ribbonSidebar, #layer')) return;
		setSidebar(false);
	},
	true,
);

function openVaultSearch(query?: string): void {
	if (workspace.kind !== 'Vault') {
		findBar.open(false, query);
		return;
	}
	setSidebar(true);
	sidebar.focusSearch(query);
}

// the theme's own CSS and your snippets, each in its layer, made safe first (safe mode: ?safe, Ctrl+Shift+Alt+S)
const customCss = installCustomCss({ setting, themeRegistry, vault: () => registry.extension<VaultFile>(vaultFileExtension) });
// for plugins (the AI): checking CSS and language files before writing them, the names CSS may use, a picture of the window
registry.registerExtension(lookExtension, {
	checkCss: async (text) => (await import('./css-filter')).safeCss(text).removedList,
	reloadSnippet: () => customCss.reload(),
	hookText: () => hookText(registry),
	checkCodeLanguage: async (text) => (await loadLanguageFile()).parseLanguageDocument(text).problemList,
	windowPicture: async () => (await import('./export-image')).windowPicture().catch(() => undefined),
	themeReferenceText: () =>
		themeReferenceText(
			registry,
			statusBar.itemList().map((item) => ({ id: item.id, title: item.title })),
			ribbonItemList(registry),
			headerButtonList.map((item) => ({ id: item.name, title: item.title })),
		),
	checkHotkey: (text) => hotkeyProblemList(text),
	reloadHotkey: () => setting.reloadHotkey(),
	appVersion: () => appVersion,
} satisfies LookAccess);

workspace.subscribe((event) => {
	if (event === 'Tab') arrangePane();
	if (event === 'Vault') {
		// its settings are attached already (prepareVault)
		sidebar.attach();
		updateLayout();
		void customCss.reload();
	} else if (event === 'Note') {
		showTab();
		// a note whose tabs all closed isn't kept drawn
		const openSet = new Set(workspace.openNoteList().map((note) => note.model));
		host.release((model) => openSet.has(model));
		// the file tree opens the folders above the note (or file), as VS Code's explorer does
		const note = workspace.note;
		const shown = workspace.file ?? (note && !note.external ? note.path : undefined);
		if (shown) sidebar.reveal(shown);
		else sidebar.render();
		graphView.rebuild();
	} else if (event === 'Tab') {
		tabBar.render();
		updateLayout();
	} else if (event === 'Tree') {
		sidebar.render();
		sidebar.refreshSearch();
		graphView.rebuild();
	} else if (event === 'Rename') {
		noteHead.refresh();
		sidebar.render();
		tabBar.render();
		updateHeader();
	} else if (event === 'Save') {
		tabBar.render();
	}
	if (paneModule) paneModule.refreshPane(paneHost);
	statusBar.schedule();
});



// ---------------------------------------------------------------- export and import (transfer.ts, loaded when first used)

const transferApp = (): import('./transfer').TransferApp => ({
	workspace,
	session,
	host,
	noteElement,
	themeRegistry,
	registry,
	viewMode: () => viewMode,
	setView,
	graphShown,
	newVaultFolder: app.newVaultFolder,
	openFolderVault: app.openFolderVault,
	openQuickNote: app.openQuickNote,
	quickNote: app.quickNote,
});
const transfer = (): Promise<typeof import('./transfer')> => import('./transfer');
const exportPicture = async (key?: string): Promise<void> => (await transfer()).exportPicture(transferApp(), key);
const exportMarkdown = async (): Promise<void> => (await transfer()).exportMarkdown(transferApp());
const exportVault = async (): Promise<void> => (await transfer()).exportVault(transferApp());
const chooseVaultZip = (): void => void transfer().then((module) => module.chooseVaultZip(transferApp()));
const importVault = async (file: Blob, name: string): Promise<void> => (await transfer()).importVault(transferApp(), file, name);



/** A new note in the vault; outside a vault, a quick note, kept in this browser. */
async function createNote(folder?: string): Promise<void> {
	if (workspace.kind !== 'Vault' && !(await app.openQuickNote())) return;
	if (viewMode === 'Read') setView('Edit');
	const created = await workspace.newNote(folder ?? workspace.newNoteFolder());
	if (!created) return;
	if (app.sidebarCovers()) setSidebar(false);
	readyNewNote(created.model);
}

/** A note just made (or made again by Redo): an empty paragraph to write in, not a step to take back; its name first, as in Obsidian. */
function readyNewNote(note: import('@octaether/core-model').NoteModel): void {
	insertTemplate(note, null, null, '');
	note.forgetHistory();
	if (viewMode === 'Source') {
		sourceEditor?.setText(note.serialize());
		sourceEditor?.focus();
		return;
	}
	noteHead.focusTitle();
}
















/**
 * Another language now, no restart: kept, its words loaded, and every part drawn again in it (the welcome
 * guide in its own notes, Setting on the page it was on). A step of Ctrl+Z, in order with the rest.
 */
async function applyLanguage(choice: string, record = true): Promise<void> {
	const from = savedLanguage();
	if (choice === from) return;
	saveLanguage(choice);
	if (!(await switchLanguage(resolveLanguage(choice), registry.definitionList()))) {
		saveLanguage(from);
		toast(t('That language couldn’t load. Try again when online.'));
		return;
	}
	if (record) setting.recordStep('Language', () => void applyLanguage(from, false), () => void applyLanguage(choice, false));
	applyTip();
	sidebar.render();
	tabBar.render();
	updateHeader();
	noteHead.refresh();
	statusBar.schedule();
	// every block drawn again: its menus and labels, a calendar's weekdays
	registry.touch();
	if (paneModule) paneModule.refreshPane(paneHost);
	graphView.label();
	if (workspace.kind === 'None') void startScreen.render();
	// the welcome guide in the language's own notes, on the note it was on
	await app.reopenGuide();
	document.dispatchEvent(new Event('oi-setting-redraw'));
}

/** Opens Setting on a page; `themeBlock`: on Appearance, with the theme editor on that block type's colors. */
function openSetting(start?: string, themeBlock?: string): void {
	if (!openSettingModal) {
		void settingLoad.then(() => openSetting(start, themeBlock));
		return;
	}
	openSettingModal({
		customCss,
		ribbonItemList: () => ribbonItemList(registry),
		headerItemList: () => headerButtonList.map((item) => ({ id: item.name, title: item.title, on: true })),
		registry,
		themeRegistry,
		setting,
		appSettingList,
		commandRegistry,
		chooseTheme: app.chooseTheme,
		setEnabled: (name, enabled) => {
			const turn = (on: boolean): void => {
				registry.setEnabled(name, on);
				enabledState[name] = on;
				writeJson(storageKey.Enabled, enabledState);
				// the colors and size over every theme: on with the Theme plugin off, into a theme with it on
				app.applyAccentColor();
				app.applyEditorSetting();
				app.applyChromeTheme();
			};
			const before = registry.isEnabled(name);
			turn(enabled);
			// a step of Ctrl+Z, as a setting is
			if (before !== enabled) setting.recordStep(`Enabled:${name}`, () => turn(before), () => turn(enabled));
		},
		statusItemList: () => statusBar.itemList(),
		onHotkeyChange: () => {
			app.registerMacro();
			app.hotkeyManager.setBindingList(setting.bindingList());
			applyTip();
		},
		keyText,
		// a color left at its default shows the theme's accent in its swatch
		defaultColor: () => normalizeHex(themeRegistry.current().token['Color.Accent'] ?? '') ?? '#8a6a1c',
		storageText: () => (workspace.vault && workspace.source?.kind === 'Folder' ? `this browser and in the vault (${workspace.source.name}/.oi/Setting.oi, .oi/Hotkey.oi)` : 'this browser'),
		version: appVersion,
		formatName,
		setLanguage: (choice) => applyLanguage(choice),
		toast: (message, action) => toast(message, 8000, action),
		undoSetting: (kind) => setting.history(kind),
	}, (start as Parameters<typeof OpenSettingModal>[1]) ?? undefined, themeBlock);
}



const moduleSettingSet = new Set(registry.settingList().map((item) => item.setting.id));
setting.subscribe((id) => {
	if (id === '*' || /\.Alias(?:Marker)?$/.test(id)) {
		// an alias switched on, off, or to other symbols: open notes read their lines again
		session.close();
		for (const note of workspace.openNoteList()) note.model.reparse();
	}
	if (id === '*' || moduleSettingSet.has(id)) registry.touch();
	if (id === '*' || id === 'Appearance.AccentColor' || id === 'Appearance.BackgroundColor' || id === 'Appearance.HoverColor' || id === 'Appearance.HoverHighlight' || id === 'Appearance.FontSize') app.applyAccentColor();
	if (id === '*' || id === tagColorSetting) app.applyTagColor();
	if (id === '*' || id === folderColorSetting || id === noteColorSetting) {
		sidebar.render();
		tabBar.render();
		graphView.rebuild();
	}
	if (id === '*' || id === 'Theme.Active' || id === 'Theme.Mode') app.applySavedTheme();
	// another theme: its place for the Board's tools, not the one you dragged them to (the dock keeps one per theme)
	if (id === 'Theme.Active') setting.set('Board.Bar', undefined, { history: false });
	if (id === '*' || id.startsWith('Editor.') || id.startsWith('Appearance.')) {
		app.applyEditorSetting();
		noteHead.refresh();
	}
	if (id === '*' || id.startsWith('Status.')) statusBar.schedule();
});

// ---------------------------------------------------------------- start

function applyTip(): void {
	for (const button of document.querySelectorAll<HTMLElement>('[data-tip]')) {
		const command = button.dataset.tip!;
		const key = hotkeyText(command);
		button.title = `${t(commandRegistry.get(command)?.title ?? '')}${key ? ` (${key})` : ''}`;
	}
	for (const button of document.querySelectorAll<HTMLElement>('.view-mode [data-mode]')) {
		const mode = button.dataset.mode!;
		const key = hotkeyText(mode === 'Source' ? 'View.Source' : 'View.Toggle');
		button.title = `${t(`${mode} view`)}${key ? ` (${key})` : ''}`;
	}
}

for (const [id, svg] of Object.entries({
	ribbonSidebar: icon.Sidebar,
	ribbonSwitcher: icon.Switch,
	ribbonSearch: icon.Search,
	ribbonGraph: icon.Graph,
	ribbonNew: icon.FilePlus,
	ribbonAI: icon.Sparkle,
	ribbonPalette: icon.Command,
	ribbonHelp: icon.Help,
	ribbonSetting: icon.Setting,
	viewBack: icon.Back,
	viewForward: icon.Forward,
	viewTabs: icon.ChevronUpDown,
	viewUndo: icon.Undo,
	viewRedo: icon.Redo,
	modeSource: icon.Source,
	modeEdit: icon.Edit,
	modeRead: icon.Read,
	moreButton: icon.More,
	gutterAdd: icon.Plus,
	gutterHandle: icon.Grip,
})) {
	element(id).innerHTML = svg;
}
applyTip();
// (the keyboard stays up, and what is being typed stays open)
for (const id of ['viewUndo', 'viewRedo']) element(id).addEventListener('pointerdown', (event) => event.preventDefault());
app.applyChromeTheme();
// the Dock theme's ribbon is dragged by its dots to another side of the window (dock-move.ts, loaded with the first drag)
{
	const grip = document.createElement('span');
	grip.className = 'ribbon-grip';
	grip.title = t('Drag the dock to another side of the window');
	grip.setAttribute('aria-hidden', 'true');
	document.querySelector('.ribbon')?.prepend(grip);
	grip.addEventListener('pointerdown', (event) => {
		if (event.button !== 0 || document.documentElement.dataset.oiRibbon !== 'Dock') return;
		event.preventDefault();
		void import('./dock-move').then((module) =>
			module.dragDock(event, (side) => {
				// kept for the theme in use: its own place, as you moved it
				const store = storageOf({ extension: (name) => registry.extension(name) });
				store.write(dockPlaceKey, JSON.stringify({ ...readStoredJson<Record<string, string>>(store, dockPlaceKey, {}), [themeRegistry.current().name]: side }));
				app.applyChromeTheme();
			}),
		);
	});
}
app.applyEditorSetting();
// the AI button is there while the AI plugin is on
const showAIButton = (): void => void (element('ribbonAI').hidden = !registry.isEnabled('AI'));
registry.subscribe(showAIButton);
// which modules and plugins are on, for a theme's CSS (`:root[data-oi-on~="Calendar"]`)
markEnabled(registry);
registry.subscribe(() => markEnabled(registry));
// the plugins' ribbon buttons, drawn as the app's own, in the theme's order
const drawRibbon = (): void => {
	drawPluginRibbon(registry, (command) => commandRegistry.run(command));
	applyRibbon(themeRegistry.current());
};
drawRibbon();
registry.subscribe(drawRibbon);
showAIButton();
host.setReadOnly(viewMode === 'Read');
element('sourceHost').hidden = viewMode !== 'Source';
noteElement.hidden = viewMode === 'Source';

const gutterControl = setupGutter({
	host,
	session,
	model,
	readOnly: () => viewMode !== 'Edit',
	showHandle: () => setting.get('Editor.BlockHandle') === true,
	onAdd: (key, x, y) => {
		const note = model();
		if (!note) return;
		new Menu(app.templateItemList((template) => app.insertBlock(template.source, { parentKey: note.placeOf(key).parentKey, afterKey: key })), { x, y, search: true });
	},
	onMenu: app.blockMenu,
});
const hoverControl = setupHoverHighlight({
	host,
	style: () => (registry.extension(themeLibraryExtension) ? app.hoverStyleOf(themeRegistry.current().token['Hover.Style']) : setting.get('Appearance.HoverHighlight') === false ? 'None' : 'Character'),
	// (nor while a block moves a part of itself, a plot's line)
	// (nor with one of the Board's tools, which take the press)
	enabled: () => hoverControlEnabled(),
});
/** The Edit view with nothing else taking the pointer: no Board tool out, nothing being dragged. */
function hoverControlEnabled(): boolean {
	return viewMode === 'Edit' && (document.documentElement.dataset.oiTool ?? 'Select') === 'Select' && !document.body.classList.contains('dragging') && !gutterControl.innerDrag();
}
setupFormatBar({
	session,
	model,
	format: app.applyFormat,
	color: app.openTextColor,
	hasColor: () => app.colorPicker() !== undefined,
	hotkey: hotkeyText,
});
closeAllMenu();
// popups belong to a spot on the page: the "/" menu follows its block when the view scrolls, and
// the other menus close when the user scrolls (not when the app scrolls a block into view)
element('viewContent').addEventListener('scroll', placeSlashMenu, { passive: true });
for (const type of ['wheel', 'touchmove'] as const) {
	element('viewContent').addEventListener(
		type,
		() => {
			if (currentMenu() && currentMenu() !== slashMenu) closeAllMenu();
		},
		{ passive: true },
	);
}
document.addEventListener('selectionchange', () => statusBar.schedule());

// saving never waits for you: leaving the page saves, and warns only when it can't
window.addEventListener('pagehide', () => void workspace.saveAll());
window.addEventListener('beforeunload', (event) => {
	const unsaved = workspace.openNoteList().some((note) => !workspace.canAutoSave(note) && workspace.isDirty(note) && !(workspace.kind === 'Vault' && note.external));
	if (unsaved) {
		event.preventDefault();
		event.returnValue = '';
	}
});
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'hidden') void workspace.saveAll();
});


// the installed app opens .oi files from the computer's file manager ("Open with Octaether Ink")
let launchedFile = false;
window.launchQueue?.setConsumer((params) => {
	const handle = params.files.find((item): item is FileSystemFileHandle => item.kind === 'file');
	if (!handle) return;
	launchedFile = true;
	void handle
		.getFile()
		.then(async (file) => {
			await workspace.openText(await file.text(), file.name, { handle });
			await rememberRecent({ id: createId(), kind: 'File', name: file.name, handle, time: Date.now() });
		})
		.catch(() => toast(tr`Couldn’t open “${handle.name}”.`));
});

/** What the app opens first: the last vault or file (when allowed), a kept draft, or the start screen. */
async function boot(): Promise<void> {
	// the language first: nothing is drawn in English and then again in yours
	// every module and plugin brings its own words for the language too
	await startLanguage(undefined, registry.definitionList());
	applyTip();
	sidebar.attach();
	updateLayout();
	tabBar.render();
	await startScreen.render();
	// a file opened from the computer's file manager wins over what was open last time
	if (launchedFile) return;
	if (setting.get('File.OpenLast') !== false) {
		const last = await lastEntry();
		// something was opened meanwhile (a click on the start screen, a launched file): that wins
		if (launchedFile || workspace.kind !== 'None') return;
		if (last) {
			if (await app.openRecent(last, false)) return;
			if (last.kind !== 'Browser') void startScreen.render(`Click “${last.name}” under Recent to open it again (the browser asks for access once).`);
			return;
		}
	}
	const draft = readJson<{ name?: string; text?: string; saved?: boolean } | undefined>(storageKey.Draft, undefined);
	if (draft?.text !== undefined && draft.saved === false && !launchedFile) await workspace.openText(draft.text, draft.name ?? 'Untitled.oi', { saved: false });
}

/** For tests and the console: the app's parts and features. */
export { app };
export const ready = boot().then(async () => {
	await Promise.all([graphLoad, settingLoad]);
	// the live editor, loaded while nothing else is going on, so the first click on a paragraph opens it at once
	const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1500));
	if (setting.get('Editor.LivePreview') !== false) idle(() => void loadLiveEngine());
	idle(() => void import('./selection-source').then((module) => (sourceCopy = module)));
	// and Find, so the first Ctrl+F opens at once and nothing typed right after it goes into the note
	idle(() => void loadFind());
	// on a touch screen: the page kept clear of the on-screen keyboard, and (no Tab key) Outdent and Indent over it while typing in a list
	if (window.matchMedia('(pointer: coarse)').matches) {
		void import('./screen-keyboard').then((module) => module.setupScreenKeyboard(platform.kind === 'Native'));
		void import('./long-press').then((module) => module.setupLongPress());
		void import('./key-row').then((module) => module.setupKeyRow({ session, model, run: (id) => void commandRegistry.run(id), format: app.applyFormat, color: app.openTextColor, hasColor: () => app.colorPicker() !== undefined }));
		idle(() => void import('./list-bar').then((module) => module.setupListBar(session)));
	}
	if (platform.kind === 'Native') void import('./native-shell').then((module) => module.setupNativeShell({ themeMode: () => setting.get('Theme.Mode'), shareFailed: () => toast(t('Couldn’t share the file.')), say: (text) => toast(text) }));
	// the line with a + between two blocks that aren't text (a paragraph below a table)
	idle(
		() =>
			void import('./gap-line').then((module) =>
				module.setupGapLine({
					note: noteElement,
					session,
					model,
					enabled: () => hoverControlEnabled() && !host.isReadOnly(),
					flowArea: (parentKey) => {
						const note = model();
						if (!note) return false;
						if (parentKey === null) return note.noteProperty('Layout') === undefined;
						const parent = note.get(parentKey);
						if (!parent || host.coordinateOf(parentKey) !== 'Flow') return false;
						// blocks one under another: a list item's, a column's, an event's notes (not a calendar's or a Board's own)
						return parent.type === 'Column' || registry.blockType(parent.type)?.layout === undefined;
					},
				}),
			),
	);
});

