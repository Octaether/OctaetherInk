// The app's parts, for the feature files (vault-open.ts, block-action.ts, …) that main.ts installs: each
// gets this one object and reads what it needs from it when it runs, so a feature installed before the
// window's parts are made (the theme, the plugin pages) still finds them. main.ts makes the parts and
// adds every feature's own functions to it as it installs them.

import type { CommandRegistry, EditSession } from '@octaether/core-edit';
import type { NoteModel } from '@octaether/core-model';
import type { Registry, RenderHost, ThemeRegistry } from '@octaether/core-render';
import type { AppExtensionApi } from './app-extension';
import type { BlockActionApi } from './block-action';
import type { ChromeThemeApi } from './chrome-theme';
import type { ColorMenuApi } from './color-menu';
import type { CommandApi } from './command';
import type { FileViewApi } from './file-view';
import type { FindBar } from './find-bar';
import type { HistoryRouter } from './history';
import type { KeyboardApi } from './keyboard';
import type { NoteHead } from './note-head';
import type { NoteMenuApi } from './note-menu';
import type { NoteOpenApi } from './note-open';
import type { LinkCardApi } from './link-card';
import type { PanelApi } from './panel';
import type { SettingStore } from './setting-store';
import type { Sidebar } from './sidebar';
import type { SourceView } from './source-editor';
import type { StartScreen } from './start-screen';
import type { StatusBar } from './status-bar';
import type { TabBar } from './tab-bar';
import type { TrashApi } from './trash';
import type { VaultOpenApi } from './vault-open';
import type { OpenNote, Workspace } from './workspace';

export type ViewMode = 'Source' | 'Edit' | 'Read';

/** An element of the page (index.html) by its id. */
export function element<T extends HTMLElement>(id: string): T {
	return document.getElementById(id) as T;
}

/** What main.ts makes itself. */
export interface AppCore {
	readonly registry: Registry;
	readonly themeRegistry: ThemeRegistry;
	readonly commandRegistry: CommandRegistry;
	readonly setting: SettingStore;
	readonly workspace: Workspace;
	readonly session: EditSession;
	readonly host: RenderHost;
	readonly history: HistoryRouter;
	/** The note's blocks, and the page around them (the note's head, its blocks, the space below). */
	readonly noteElement: HTMLElement;
	readonly pageElement: HTMLElement;
	readonly startScreen: StartScreen;
	readonly sidebar: Sidebar;
	readonly tabBar: TabBar;
	readonly noteHead: NoteHead;
	readonly statusBar: StatusBar;
	readonly findBar: Pick<FindBar, 'open' | 'close' | 'isOpen' | 'refresh'>;
	readonly graphView: { show(): void; hide(): void; rebuild(): void; label(): void };
	/** Source, Edit, or Read, in the pane with the focus. */
	readonly viewMode: ViewMode;
	/** The Source view's editor, while it is shown. */
	readonly sourceEditor: SourceView | undefined;
	/** The note shown last, for a plugin's page in front of it (what the AI's chat is about). */
	readonly lastNote: OpenNote | undefined;
	/** The workspace and the note's renderer exist (the page can be painted). */
	readonly pageReady: boolean;
	model(): NoteModel | undefined;
	graphShown(): boolean;
	setView(mode: ViewMode): void;
	showTab(): void;
	updateLayout(): void;
	updateHeader(): void;
	setSidebar(open: boolean): void;
	toggleGraph(): void;
	focusFirstBlock(): void;
	currentSelection(): string;
	splitPane(side: 'Right' | 'Bottom'): void;
	createNote(folder?: string): Promise<void>;
	openSetting(start?: string, themeBlock?: string): void;
	openVaultSearch(query?: string): void;
	hotkeyText(command: string): string;
	applyTip(): void;
	exportPicture(key?: string): Promise<void>;
	exportMarkdown(): Promise<void>;
	exportVault(): Promise<void>;
	chooseVaultZip(): void;
	importVault(file: Blob, name: string): Promise<void>;
	undoGlobal(kind: 'Undo' | 'Redo'): void;
}

/** The app's parts and every feature's functions. */
export type AppContext = AppCore & PanelApi & ChromeThemeApi & VaultOpenApi & NoteOpenApi & LinkCardApi & FileViewApi & AppExtensionApi & ColorMenuApi & BlockActionApi & CommandApi & KeyboardApi & NoteMenuApi & TrashApi;
