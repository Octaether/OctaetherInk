// Public types for module and plugin authors.
//   Module = adds a block type (storage + render + edit + theme protocol).
//   Plugin = adds a system function; can extend modules through extensions.

import type { BlockNode, ContentKind, PropertyMap, PropertyValue } from '@octaether/core-format';import type { NoteModel } from '@octaether/core-model';

// ---------------------------------------------------------------- language

let dictionary: Readonly<Record<string, string>> = {};
/** The translations themselves: text that is in the language already is not looked up again. */
let translatedSet = new Set<string>();
let translating = false;
const missingSet = new Set<string>();

let tag = 'en';

/** The words of the language in use: English text → its translation. None for English. The app sets it before anything is drawn.
 * `languageTag` is the language's BCP 47 tag (`zh-Hans`), for dates and numbers drawn with `Intl`. */
export function setDictionary(next: Readonly<Record<string, string>> | undefined, languageTag = next ? tag : 'en'): void {
	tag = languageTag;
	dictionary = next ?? {};
	translatedSet = new Set(Object.values(dictionary));
	translating = next !== undefined;
	missingSet.clear();
}

/** The language in use as a BCP 47 tag (`en`, `zh-Hans`): give it to `Intl` so weekdays, months, and numbers read in it. */
export function languageTag(): string {
	return tag;
}

/** True while a language other than English is in use. */
export function isTranslating(): boolean {
	return translating;
}

/**
 * The translation of text that is already on its way to the screen (a menu's title, a label in a
 * drawn page), or undefined when the language has none, which is also remembered for
 * `missingTextList`. For words written in code, use `t`.
 */
export function lookup(text: string): string | undefined {
	if (!translating || translatedSet.has(text)) return undefined;
	const found = dictionary[text];
	if (found === undefined && missingSet.size < 5000) missingSet.add(text);
	return found;
}

/** What was looked up and not found since the language was set: what a translation still lacks (for tests and translators). */
export function missingTextList(): string[] {
	return [...missingSet];
}

/**
 * The app's words in the language in use. The key is the English text itself, so code reads as it
 * always did, a missing translation shows the English, and a new language is one file of
 * `'English': 'translation'` lines. `{name}` in the text is filled from `value`:
 * `t('Moved {count} notes into “{name}”.', { count, name })`. Call it when the text is drawn, never
 * once at load: the language is known only after the app starts. A block's type, its properties,
 * and their values are syntax, not words: they are never translated.
 */
export function t(text: string, value?: Readonly<Record<string, string | number>>): string {
	const found = dictionary[text] ?? text;
	return value ? found.replace(/\{(\w+)\}/g, (whole, name: string) => (name in value ? String(value[name]) : whole)) : found;
}

/**
 * `t` for a sentence with values in it, written as a template: tr`Couldn’t open “${name}”.` looks
 * up `Couldn’t open “{0}”.` and puts the values back, wherever the translation wants them.
 */
export function tr(partList: TemplateStringsArray, ...valueList: readonly (string | number)[]): string {
	const key = partList.reduce((text, part, index) => `${text}{${index - 1}}${part}`);
	return t(key, Object.fromEntries(valueList.map((value, index) => [String(index), value])));
}

// ---------------------------------------------------------------- theme protocol

export type ThemeMode = 'Light' | 'Dark';

/**
 * A theme: how the app and every note look. A theme with `color` for both modes follows the
 * Mode setting (System, Light, Dark); a theme with one set of colors is always its `mode`.
 */
export interface ThemeDefinition {
	/** PascalCase, e.g. `Classic`, `Folio`, `Midnight`. */
	name: string;
	/** Its only mode, or the one it starts in when it has both. */
	mode: ThemeMode;
	/** Token path → CSS value, e.g. `Color.Text` → `#1f2328`, `Font.Heading`, `Radius.Large`. Shared by both modes. */
	token: Readonly<Record<string, string>>;
	/** Colors for each mode it has (`Color.Text`, `Color.Chrome`, …), over `token`. */
	color?: Partial<Record<ThemeMode, Readonly<Record<string, string>>>>;
	/** How the app is laid out: `Ribbon`, `Sidebar`, `Tab`, `Tree`, `Page` (see the app's Appearance page). */
	layout?: Readonly<Record<string, string>>;
	/** The theme it builds on: what it leaves out comes from there (else from Classic). */
	base?: string;
	/** One line for the theme picker. */
	explain?: string;
	/** Where it comes from: built in, this device's library, or the vault's `.oi/Theme/`. */
	origin?: 'BuiltIn' | 'Device' | 'Vault';
	/**
	 * Font files the theme brings (imported in the editor): a family name (PascalCase) → the file, in
	 * base64. Its fonts name them (`Font.Body: 'InterVar', system-ui`), and so can any block (`Font: InterVar`).
	 */
	font?: Readonly<Record<string, string>>;
	/**
	 * A picture behind the window, per mode, in base64 (WebP, JPEG, or PNG): a mode without one shows the
	 * other's. Only the app's theme draws it, under a frame and page made see-through by the `Glass.*`
	 * tokens; `Wallpaper.Gradient` is one drawn in CSS instead.
	 */
	wallpaper?: Readonly<Partial<Record<ThemeMode, string>>>;
	/**
	 * The status bar's items it shows, left to right, by id (`App.Cursor`, `Text.WordCount`, `App.Save`);
	 * an empty list shows none. Not given: its base theme's, else as Setting has them.
	 */
	status?: readonly string[];
	/**
	 * CSS of its own (the theme file's `CSS:` section), over the app's: made safe before it is used
	 * (nothing loads from outside), in the layer after the app's. A base's CSS comes first.
	 */
	css?: string;
	/** The ribbon's buttons, top to bottom, by command (`RibbonButton: [Note.Create, Search.Vault]`); a base's when absent. */
	ribbon?: readonly string[];
	/** The view header's buttons shown, by name (`HeaderButton: [Back, Forward, View, More]`). */
	header?: readonly string[];
	/** The theme editor's parts this theme shows (`Editor: [Color, Type, ThisTheme]`); every part when absent. */
	editor?: readonly string[];
	/** Controls of its own, shown in the editor's This theme part, read by its CSS (see ThemeOption). */
	option?: Readonly<Record<string, ThemeOption>>;
}

/**
 * A control a theme gives itself (`Option: {BannerHeight: {Title: Banner height, Kind: Length, Default: 160px}}`).
 * Its value is on the page for the theme's CSS: `--oi-option-banner-height: 160px`, and for a Toggle or a
 * Choice also `data-oi-option-banner-height` on the root (present when on; the choice as its value).
 */
export interface ThemeOption {
	title: string | Readonly<Record<string, string>>;
	kind: 'Toggle' | 'Choice' | 'Length' | 'Color' | 'Number' | 'Picture';
	default?: string;
	/** What you set it to (kept in the theme: a built-in one becomes your copy, as any change does). */
	value?: string;
	choice?: readonly string[];
	min?: number;
	max?: number;
	explain?: string;
}

export interface ThemeContext {
	name: string;
	mode: ThemeMode;
	token: Readonly<Record<string, string>>;
}

/** Every layout setting a theme can give, and its values (the first is Classic's). */
export const themeLayoutChoice: Readonly<Record<string, readonly string[]>> = {
	Ribbon: ['Left', 'Right', 'Top', 'Bottom', 'Dock', 'Hidden'],
	Sidebar: ['Left', 'Right', 'Float', 'Overlay'],
	Tab: ['Line', 'Underline', 'Pill', 'Section', 'Breadcrumb'],
	Tree: ['Plain', 'Index', 'Notebook'],
	Page: ['Flat', 'Sheet'],
	Start: ['Plain', 'Index', 'Sheet', 'Tile', 'Notebook'],
	/** The side of the page the Board's tools are at, until you choose one. */
	Bar: ['Bottom', 'Top', 'Left', 'Right'],
	/** The paper new pages and writing areas start with. */
	NewPaper: ['Blank', 'Lined', 'Grid', 'Dotted', 'Triangle', 'TriangleDot', 'Hexagon', 'Cube', 'Octahedron'],
	/** The side of the window a ribbon that is a dock (`Ribbon: Dock`) floats at, until you choose one. */
	DockSide: ['Bottom', 'Top', 'Left', 'Right'],
};

/**
 * The kinds of corner a theme rounds, smallest first: each a token (`Radius.Card`) and a CSS variable
 * (`--oi-radius-card`). A block's `Radius` can name one too (`Text {Radius: Card}`).
 */
export const themeRadiusList = ['Inline', 'Control', 'Highlight', 'Block', 'Card', 'Menu', 'Window', 'Tag'] as const;

/** A module's token as the theme editor offers it: its name, what it is called, and what it is in light and dark when a theme says nothing. */
export interface ThemeBlockToken {
	token: string;
	/** What it colors, in English (shown through `t`): `Grid`, `Header`. */
	title?: string;
	Light: string;
	Dark: string;
}

/** A kind of block with tokens of its own, as the theme editor's Block part shows it. */
export interface ThemeBlockGroup {
	/** The block type: `Plot`. */
	module: string;
	/** A small picture of the block in its tokens (`BlockTypeDefinition.tokenSample`). */
	sample?: string;
	tokenList: readonly ThemeBlockToken[];
}

export interface ThemeEditOption {
	/** Every kind of block with tokens of its own (Plot, Table…), for the editor's Block part. */
	blockGroupList?: readonly ThemeBlockGroup[];
	/** The part it opens on (`Block`), and in the Block part the block type (`Plot`). */
	part?: string;
	block?: string;
	/** A small picture of the app in a theme, as the theme cards show it. */
	thumb?(name: string): string;
	/** The status bar's items (the app's, every module's and plugin's), each on or off as Setting has it: the Layout part turns them on and off for the theme. */
	statusItemList?: readonly { id: string; title: string; on: boolean }[];
	/** The ribbon's buttons (the app's and the plugins'), by command: the Layout part orders them for the theme. */
	ribbonItemList?: readonly { id: string; title: string; on: boolean }[];
	/** The view header's buttons, by name (Back, Forward, Tabs, View, More). */
	headerItemList?: readonly { id: string; title: string; on: boolean }[];
	/** Rows the app adds at the top of a part, for every theme (the language, under `Type`): each fills the element it is given. */
	slot?: Readonly<Partial<Record<string, (host: HTMLElement) => void>>>;
}

/** The name of the extension the app registers for its settings: `context.extension<SettingAccess>(settingExtension)`. */
export const settingExtension = 'Setting';

/** One setting as `SettingAccess.list` gives it: what it is, what it takes, what it is now. */
export interface SettingEntry {
	id: string;
	title: string;
	type: SettingDefinition['type'];
	choiceList?: readonly string[];
	explain: string;
	value: PropertyValue | undefined;
}

/** Every setting, read and changed as Setting does it (the AI's set_setting, a plugin's own page). */
export interface SettingAccess {
	/** Every setting a value can be given (the app's, and every module's and plugin's that is on). */
	list(): readonly SettingEntry[];
	get(id: string): PropertyValue | undefined;
	/** Sets one (undefined: back to its default); what is wrong when the value doesn't fit, else undefined. */
	set(id: string, value: PropertyValue | undefined): string | undefined;
}

/** The name of the extension the app registers for its look beyond themes: `context.extension<LookAccess>(lookExtension)`. */
export const lookExtension = 'Look';

/** The app's CSS of your own and what a theme's CSS may name, and a picture of the window (the AI's). */
export interface LookAccess {
	/** What the CSS filter would take out of this CSS (nothing loads from outside), in sentences. */
	checkCss(text: string): Promise<string[]>;
	/** Reads the vault's snippets again (one was written). */
	reloadSnippet(): Promise<void>;
	/** The names a theme's CSS may use (Hook 1), as text. */
	hookText(): string;
	/** Problems in a code language file (`Kind: CodeLanguage`, how code blocks in it are colored), in sentences. */
	checkCodeLanguage(text: string): Promise<string[]>;
	/** A picture of the whole window as it is: private fields blanked. */
	windowPicture(): Promise<Blob | undefined>;
	/** What a theme file may name that comes from the app as it is: each kind of block's tokens, the status bar's items, the ribbon's and the header's buttons. */
	themeReferenceText(): string;
	/** Problems in a hotkey file (`.oi/Hotkey.oi`: keys and macros), in sentences. */
	checkHotkey(text: string): string[];
	/** Reads the vault's `.oi/Hotkey.oi` again (one was written). */
	reloadHotkey(): Promise<void>;
	/** The app's version (`1.2.0`). */
	appVersion(): string;
}

/** The name of the extension the app registers for what plugins keep on the device: `context.extension<StorageAccess>(storageExtension)`. */
export const storageExtension = 'Storage';

/**
 * Small things a plugin keeps on this device, never in a vault (a vault travels, and may sit in git):
 * your palettes, your themes, the AI's connection. The app decides where: the browser's storage on the
 * web, the app's own files in the desktop and phone apps. A secret (an AI key) goes apart, to the
 * system's keychain where there is one; a web page has none, so there it is kept as the rest is.
 * Reading is at once: an app whose keychain answers later reads it before plugins start.
 */
export interface StorageAccess {
	read(key: string): string | undefined;
	/** Keeps a value (undefined: removes it). False when it couldn't be kept (a private window, no room). */
	write(key: string, value: string | undefined): boolean;
	readSecret(name: string): string | undefined;
	writeSecret(name: string, value: string | undefined): boolean;
}

/** In a browser: its localStorage (a secret as `OctaetherInk.Secret.<name>`); with none (tests), kept in memory. */
export function browserStorage(): StorageAccess {
	const memory = new Map<string, string>();
	const local = (): Storage | undefined => {
		try {
			return typeof localStorage === 'undefined' ? undefined : localStorage;
		} catch {
			// a browser that refuses storage altogether
			return undefined;
		}
	};
	const read = (key: string): string | undefined => {
		try {
			const store = local();
			return store ? (store.getItem(key) ?? undefined) : memory.get(key);
		} catch {
			return undefined;
		}
	};
	const write = (key: string, value: string | undefined): boolean => {
		try {
			const store = local();
			if (!store) {
				if (value === undefined) memory.delete(key);
				else memory.set(key, value);
			} else if (value === undefined) store.removeItem(key);
			else store.setItem(key, value);
			return true;
		} catch {
			return false;
		}
	};
	return { read, write, readSecret: (name) => read(`OctaetherInk.Secret.${name}`), writeSecret: (name, value) => write(`OctaetherInk.Secret.${name}`, value) };
}

/** The app's Storage, or the browser's when the app gives none (a plugin's own tests). */
export function storageOf(context: Pick<HostContext, 'extension'> | undefined): StorageAccess {
	return context?.extension<StorageAccess>(storageExtension) ?? (fallbackStorage ??= browserStorage());
}
let fallbackStorage: StorageAccess | undefined;

/** A value kept as JSON, read back (the fallback when it is missing or not JSON). */
export function readStoredJson<T>(storage: StorageAccess, key: string, fallback: T): T {
	const text = storage.read(key);
	if (text === undefined) return fallback;
	try {
		return JSON.parse(text) as T;
	} catch {
		return fallback;
	}
}

/** The name of the extension the Theme plugin registers: `context.extension<ThemeLibrary>(themeLibraryExtension)`. */
export const themeLibraryExtension = 'ThemeLibrary';

/** Themes you make, import, and keep: on this device (every vault) or in a vault's `.oi/Theme/`. */
export interface ThemeLibrary {
	/**
	 * Reads the vault's `.oi/Theme/` again (after a vault opened or closed). `source`: the vault being
	 * opened, before it is the open one (null: no vault); without it, the open vault.
	 */
	reload(source?: { list(): readonly VaultFileEntry[]; read(path: string): Promise<string | undefined> } | null): Promise<void>;
	/** A theme as the text of a theme file (`Kind: Theme`). */
	format(theme: ThemeDefinition): string;
	/** Reads a theme file: the theme, or what is wrong with it. */
	parse(text: string): { theme: ThemeDefinition | undefined; problemList: string[] };
	/** Keeps a theme (and shows it in every list): on this device, or in the vault's `.oi/Theme/`. */
	save(theme: ThemeDefinition, where: 'Device' | 'Vault'): Promise<void>;
	/** Takes a theme of yours away (from the device and the vault). */
	remove(name: string): Promise<void>;
	/** True for a theme you made or imported (one that can be changed). */
	isOwn(name: string): boolean;
	/** Where a theme of yours is kept: on this device, or in the vault (undefined for one not yours). */
	whereOf(name: string): 'Device' | 'Vault' | undefined;
	/** Your themes, in your order. */
	ownList(): string[];
	/** Puts your themes in this order (in every list of themes). */
	order(nameList: readonly string[]): void;
	/** Opens the theme editor in `container` for a theme of yours; `onChange` after each change. */
	edit(container: HTMLElement, name: string, onChange: () => void, option?: ThemeEditOption): Promise<void>;
}

/** A module token with a default for each mode (every module must support Light and Dark), and what it colors (`title`, for the theme editor). */
export type ModuleToken = Readonly<Record<string, { Light: string; Dark: string; title?: string }>>;

// ---------------------------------------------------------------- render

export interface ResolvedBlock {
	/** Runtime key (never written). */
	key: string;
	/** Persistent ID, only when something links to the block. */
	id: string | undefined;
	type: string;
	version: number;
	body: string;
	property: PropertyMap;
	node: BlockNode;
}

/**
 * What an inline renderer gets. An inline block is a block like any other: the same type, the
 * same module, the same properties and settings, drawn inside a line of text. Every rendered
 * piece should carry `data-oi-s` (source start).
 */
export interface InlineContext {
	theme: ThemeContext;
	/** Theme token (`Accent`, `Color.Accent`) or raw color → safe CSS color, or undefined. */
	resolveColor(value: string): string | undefined;
	/** Renders `{Type {Props}: content}` of any block type inline; undefined when the type has no inline form. */
	renderInline(type: string, content: string, property: PropertyMap, offset: number): string | undefined;
	/** A setting's value (or its default), e.g. a module's own `Code.LineNumber`. Changing a setting re-renders. */
	setting(id: string): PropertyValue | undefined;
	/**
	 * A line of text as a paragraph draws it: **bold**, links, [[links to notes]], #tags, and inline blocks
	 * (`{Math: x^2}`, `{Chem: H_2O}`). The Text module draws it (always on); escaped text without it.
	 */
	renderInlineText?(text: string, offset?: number): string;
}

export interface RenderContext extends InlineContext {
	note: NoteModel;
	/** Shared extension points registered by modules and plugins. */
	extension<T>(name: string): T | undefined;
	/** Changes a property of this block as one undo step. */
	setProperty(name: string, value: PropertyValue | undefined): void;
	/** Replaces this block's body as one undo step (e.g. ticking a checkbox, a drawing tool). */
	setBody(body: string): void;
	/** Replaces this block, children included, with the blocks written in `source` (OI text), as one undo step. */
	replaceWith(source: string): void;
	/** True when a module's feature is on and every module it needs is on (`Chem.Board`). */
	feature(id: string): boolean;
	/** True in the Read view: hide editing affordances (buttons, handles). */
	readOnly(): boolean;
	/**
	 * Hands a drag that leaves this block to the note, which goes on with it as with a block moved: `source`
	 * (OI text) drops where the pointer lets go, and `take` (what left this block, such as `setBody`) runs in
	 * the same undo step. A drag let go nowhere changes nothing. False (the block keeps the drag) where a
	 * note takes no drops: another pane, the Read view.
	 */
	dragOut?(drag: DragOut): boolean;
	/**
	 * A text field from the app for typing in the block (a table's cell): the live editor once it has loaded (a
	 * Markdown preview draws inline blocks as the note does), else a plain one. The block places `element`,
	 * destroys the field when done, and hears keys through `onKey`.
	 */
	textField?(option: TextFieldOption): TextField;
}

/** A drag handed from inside a block to the note (`RenderContext.dragOut`). */
export interface DragOut {
	/** The blocks that drop, as OI text (`Math: x^2`). */
	source: string;
	/** The move that left the block: the drag goes on with its pointer. */
	event: PointerEvent;
	/** What follows the pointer (a copy of the row); nothing does when absent. */
	ghost?: HTMLElement;
	/** Takes it out of the block, in the drop's undo step. */
	take(): void;
	/** Dropped into a paragraph's text, this goes in where it was let go (`{Chem: H_2O}`); absent: it drops as blocks only. */
	inline?: string;
	/** Dropped on a cell (`data-oi-drop-text`): the rows of cells it fills from there; absent: worked out from `source`. */
	grid?: string[][];
}

/**
 * Something dragged and let go on an element marked `data-oi-drop-text` (a table's cell): the drag layer sends this
 * event there, in the drop's undo step, with `DropText` as its detail; the block calls `preventDefault()` when it
 * took it. The block it came from is then taken out (or its cells cleared), unless `copy` (Ctrl held).
 */
export const dropTextEvent = 'oi-drop-text';

/**
 * Sent (bubbling) from inside a block to pick the block itself, as a click on a paragraph picks it: detail `true`
 * (a click on a table's empty part: then Ctrl+/ shows its text, Delete removes it), `false` to let go of it when it
 * is the one picked (a cell picked inside it, so keys act on the cell).
 */
export const selectBlockEvent = 'oi-select-block';

/**
 * Sent (bubbling) from inside a block to open an empty paragraph to type in, inside `parentKey` after
 * `afterKey` (null: first): an event's notes, started from the calendar. Left empty, it goes again.
 */
export const insertTextEvent = 'oi-insert-text';
export interface InsertText {
	parentKey: string | null;
	afterKey: string | null;
}
export interface DropText {
	/** Rows of cells, from the cell let go on (one cell: `[['Chem: H_2O']]`). */
	grid: string[][];
	/** Ctrl held: what was dragged stays where it was. */
	copy: boolean;
	/** Set by the block that took it when it moved the cells itself (inside one table): nothing more is taken out. */
	handled?: boolean;
}

/** A point on screen (CSS px from the viewport's top left, as getBoundingClientRect gives). */
export interface Point {
	x: number;
	y: number;
}

export interface RenderHandle {
	/** Update in place; return `Remount` to be re-mounted from scratch. */
	update?(next: ResolvedBlock, context: RenderContext): 'Done' | 'Remount';
	/**
	 * A named point inside the block, for arrows and placement in a Board (`Anchor`): Chem answers for
	 * atoms (`c`), lone pairs (`o.lp`), and bonds (`cb`). With `toward`, the point moves to the edge
	 * of what it names on that side, so an arrow stops short of a label. Undefined for unknown names.
	 */
	anchor?(name: string, toward?: Point): Point | undefined;
	/** Repaint for a new theme (only needed when colors are not CSS variables). */
	theme?(context: ThemeContext): void;
	destroy?(): void;
}

export interface Renderer {
	/**
	 * Draws the block into `frame`. Mark every rendered piece with `data-oi-s="<source start>"`
	 * (plus `data-oi-e` when it doesn't map 1:1 to the source) so a click lands on that exact spot.
	 */
	mount(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): RenderHandle | void;
}

export interface InlineRenderer {
	/** HTML for `{Type {Props}: content}` inside text; `offset` is where `content` starts in the host source. */
	render(content: string, property: PropertyMap, context: InlineContext, offset: number): string;
}

// ---------------------------------------------------------------- layout protocol (containers)

export interface ChildFrame {
	key: string;
	element: HTMLElement;
	property: PropertyMap;
	type: string;
	/** The block's `^id`, when it has one. */
	id: string | undefined;
	/** The block's own named points (RenderHandle.anchor), in screen px. */
	anchor(name: string, toward?: Point): Point | undefined;
}

export interface LayoutContext {
	theme: ThemeContext;
	/** Number → px; validated CSS length text → as-is; otherwise undefined. */
	resolveLength(value: PropertyValue | undefined): string | undefined;
	/** Theme token (`Accent`) or raw color → safe CSS color, or undefined. */
	resolveColor(value: string): string | undefined;
	/** A setting's value (or its default), e.g. `Layout.StackWidth`. */
	setting(id: string): PropertyValue | undefined;
	/** The note being laid out (a button of the layout's own changes it: one more page). */
	note: NoteModel;
	/** True in the Read view. */
	readOnly: boolean;
}

/**
 * Sent on a note's own area when its page layout stops (another layout, another note, none): a layout that put
 * something around the blocks (pages under them, the page as a canvas's window) takes it away.
 */
export const layoutResetEvent = 'oi-layout-reset';

export interface LayoutProtocol {
	coordinate: 'Flow' | 'Fixed';
	/** Placement properties this container reads from its children. */
	childPropertyList: readonly string[];
	/**
	 * Its blocks are placed freely, each by itself (a Board, an arrow's text): typing in one never joins it with, or goes
	 * on into, the block before or after it in the file; Enter is a new line.
	 */
	free?(property: PropertyMap): boolean;
	/** Whether an empty container of this kind still gets its child area, laid out (a Board that is a writing area keeps its size). */
	emptyArea?(property: PropertyMap): boolean;
	/** A note's own layout changed only in its properties (one more page): it is arranged again as it stands, nothing drawn anew. */
	sameRoot?(before: PropertyMap, after: PropertyMap): boolean;
	/** Places the child frames inside `area` (the block's child area). */
	arrange(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], context: LayoutContext): void;
}

// ---------------------------------------------------------------- edit

/**
 * How a block is edited in place. Whatever the kind, the editor shows the block's own source,
 * header included (`Math: x^2`), so its type and properties can be changed there too; only a
 * paragraph shows just its Markdown.
 */
export type EditorKind = 'InlineText' | 'SourcePreview' | 'Structured' | 'Surface';

export interface Editor {
	kind: EditorKind;
	/**
	 * SourcePreview: typed where it is drawn, as a code editor does: the body alone, in the block's own font
	 * and place (so nothing moves and the caret lands where you click), colored, with no second copy under it.
	 * Gets the editor's text, the drawn block (hidden, kept up to date as you type), and whether the text is the
	 * whole source (`Code: Python` and the body one tab deeper: ArrowUp from the first line, or a click on a
	 * part marked `data-oi-edit-header`); gives the text back as HTML, each character once and in its place
	 * (lines may be `<div>`s, a number on each). The drawn block's first element's style (its variables) goes along.
	 */
	colorSource?(text: string, drawn: HTMLElement, whole: boolean): string;
	/** Its text alone is typed, where it is drawn (a shape's label): not its header, and the drawing around it stays. */
	label?: boolean;
	/** False: a click picks the block and doesn't open its source (ink, whose text is numbers); Enter or Ctrl+/ still does. */
	click?: boolean;
}

/**
 * A text field the app hands out for typing: a plain one (a textarea) or the live editor (CodeMirror,
 * loaded on first use). Blocks and the edit session only know this, never which it is. Changes made
 * through it (`setRangeText`, `setValue`) aren't reported back: whoever makes them tells the note.
 */
export interface TextField {
	/** The box placed in the page (class `oi-source`). */
	readonly element: HTMLElement;
	/** What holds the focus and gets the keys (the textarea, or the editor's content). */
	readonly focusElement: HTMLElement;
	readonly value: string;
	readonly selectionStart: number;
	readonly selectionEnd: number;
	setSelectionRange(start: number, end: number): void;
	/** Puts text over a range; `end` leaves the caret after it, `select` selects it, `preserve` keeps the selection. */
	setRangeText(text: string, start: number, end: number, select?: 'end' | 'select' | 'preserve'): void;
	/** Replaces the whole text (an undo, the note changed elsewhere). */
	setValue(text: string): void;
	/** Text put in by `setRangeText` is to count as typed: the field's owner hears of it (an add-on's change). */
	changed(): void;
	focus(option?: FocusOptions): void;
	hasFocus(): boolean;
	/** Where a position is drawn, in the window. */
	caretRect(at: number): { left: number; top: number; bottom: number } | undefined;
	/** The position drawn at a point in the window (a press dragged through a cell selects as it goes); undefined: can't be told. */
	offsetAt?(x: number, y: number): number | undefined;
	/** The box around the selection (or the field, when that can't be told). */
	selectionRect(): DOMRect;
	/** The caret can't go further up (-1) or down (1) inside the field: an arrow leaves it. */
	atEdge(direction: -1 | 1): boolean;
	/** The field was placed in the page or its look changed: measure again. */
	refresh(): void;
	destroy(): void;
}

export interface TextFieldOption {
	text: string;
	/** Classes for the box: `oi-source` and its kind. */
	className: string;
	label: string;
	spellcheck: boolean;
	/** A paragraph's Markdown, shown as it is drawn: marks hidden unless the caret is in them, inline blocks drawn. */
	preview?: 'Markdown';
	/** What it is for, for typing help (Math's `\` list): set as the box's `data-oi-typing`. */
	typing?: TypingKind;
	/** Colors in a block's own text: `Math`, its brackets by depth. */
	highlight?: 'Math';
	/** HTML for a piece of inline Markdown (`{Math: x}`, `[[Note]]`), drawn as the block draws it, pictures loaded. */
	drawInline?(text: string, into: HTMLElement): void;
	/** A theme color or raw color → CSS, for `[words]{Color: Red}`. */
	resolveColor?(value: string): string | undefined;
	/** The text was changed by typing (not by `setRangeText`); `apart`: an undo step of its own (a box ticked), not joined to the typing. */
	onChange(change?: { apart?: boolean }): void;
	/** A key pressed in the field, before the field acts on it: `preventDefault()` to take it. */
	onKey(event: KeyboardEvent): void;
	/** The field lost the focus to `next` (null: to nothing). */
	onBlur(next: Element | null): void;
}

export interface TextFieldEngine {
	create(option: TextFieldOption): TextField;
}

// ---------------------------------------------------------------- typing add-ons

/**
 * What a field is for, as typing help reads it: `Math` (all of it is math: a Math block, a table's Math
 * column), `Plot` (a plot's line), `Text` (Markdown, where math is `{Math: …}`), `Note` (a whole note's text,
 * the Source view: math in its Math blocks and in `{Math: …}`). A field says it with
 * `data-oi-typing` (a text field from the app gets it from `TextFieldOption.typing`).
 */
export type TypingKind = 'Math' | 'Plot' | 'Text' | 'Note';

/** A field being typed in, as typing help sees it: an input, a textarea, or a text field from the app. */
export interface TypingField {
	readonly kind: TypingKind;
	/** What has the focus while the field has it. */
	readonly focusElement: HTMLElement;
	readonly value: string;
	readonly selectionStart: number;
	readonly selectionEnd: number;
	setSelectionRange(start: number, end: number): void;
	setRangeText(text: string, start: number, end: number, select?: 'end' | 'select' | 'preserve'): void;
	/** Text put in by the add-on counts as typed: the note (or the block) hears it. */
	changed(): void;
	/** Where a position is drawn, in the window. */
	caretRect(at: number): { left: number; top: number; bottom: number };
	focus(): void;
}

export interface TypingAddOn {
	/** Something was typed (after the field took it): `inputType` and `data` as an `input` event says them. */
	input?(field: TypingField, input: { inputType: string; data: string | null }): void;
	/** A key, before the field acts on it: true when the add-on took it. */
	key?(field: TypingField, event: KeyboardEvent): boolean;
	/** The field lost the focus. */
	leave?(field: TypingField): void;
}

export interface TypingContext {
	setting(id: string): PropertyValue | undefined;
	/** The app's menus, for a list that follows what is typed. */
	menu: PopupMenu | undefined;
}

export interface TypingDefinition {
	kindList: readonly TypingKind[];
	/** Loaded when a field of one of its kinds first takes the focus, so the first start stays small. */
	load(context: TypingContext): Promise<TypingAddOn>;
}

const textFieldMap = new WeakMap<Element, TextField>();

/** Marks an element as a text field's box, so code that gets events from it can find the field. */
export function registerTextField(field: TextField): void {
	textFieldMap.set(field.element, field);
}

/** The text field an element (its box, or anything inside it) belongs to. */
export function textFieldOf(element: Element | null | undefined): TextField | undefined {
	for (let at = element; at; at = at.parentElement) {
		const field = textFieldMap.get(at);
		if (field) return field;
	}
	return undefined;
}

// ---------------------------------------------------------------- definition

/** An entry in the "+" and "/" block menus: OI source that becomes the new block(s). */
export interface BlockTemplate {
	title: string;
	/** OI source, e.g. `Math:` or `# ` or a Grid with two columns. */
	source: string;
	/** Short glyph shown in the menu. */
	icon?: string;
	keywordList?: readonly string[];
	explain?: string;
	/** Offered only while this feature is on (`Chem.Board`). */
	feature?: string;
}

/**
 * Symbols that open the block instead of `Type:` (``` for Code, $$ for Math). The module's
 * settings page gets a switch and a text field for them, and symbols two modules share are
 * reported there (the module listed first keeps them).
 */
export interface AliasDefinition {
	marker: string;
	/** Argument: the rest of the opening line is what `Type:` would hold (```Python); Body: it starts the body ($$x^2$$). */
	opening: 'Argument' | 'Body';
	/** A longer run of the marker's character opens it too (```` holds ```), as in Markdown. */
	repeat?: boolean;
}

/** A name a theme's CSS may use, and what it marks (see README, Theme CSS). */
export interface HookEntry {
	selector: string;
	explain: string;
}

export interface BlockTypeDefinition {
	/**
	 * Its body is text as you write it (a paragraph, an equation, code, a structure written out): *Turn into* carries it to
	 * another block like it, and offers only those (a table, a plot, a picture are no text to carry).
	 */
	textBody?: boolean;
	/** PascalCase block type, e.g. `Math`. */
	name: string;
	/** Raw: the body is the block's own syntax. Item: the block holds child blocks. */
	content: ContentKind;
	/** False: a one-line body is still written on its own indented line (a Property block). Default true. */
	inlineBody?: boolean;
	/**
	 * Envelope properties (Align, Width, Margin, … §5.5) this type starts with, under the block's own,
	 * so a module can centre its blocks by default and let a setting change that. The host applies them
	 * like any block property, so every layout property works the same for every type.
	 */
	defaultProperty?(setting: (id: string) => PropertyValue | undefined): ReadonlyMap<string, PropertyValue>;
	/**
	 * The property the value after the colon sets: `Code: Python` is `Code {Language: Python}:`
	 * (Raw types). Other properties stay in `{…}`, as for every block; the body goes on indented lines.
	 */
	argument?: string;
	aliasList?: readonly AliasDefinition[];
	render: Renderer;
	edit?: Editor;
	layout?: LayoutProtocol;
	/**
	 * A block let go onto one of this type joins it: its body with the dropped block in it (a Property block takes
	 * another's rows, a plot an equation), or undefined when it doesn't take that kind of block.
	 */
	join?(body: string, dropped: { type: string; body: string }): string | undefined;
	/** How the type renders inline inside text: `{Math: x^2}`, `{Chem: H_2O}`. */
	inline?: InlineRenderer;
	token?: ModuleToken;
	/**
	 * A small picture of this kind of block for the theme editor: SVG or HTML whose parts carry
	 * `data-token="Plot.Grid"` and are painted with that token's variable (`var(--oi-plot-grid)`), so
	 * each color can be pointed at and changed where it shows. Text that is no token's: `class="plain"`.
	 */
	tokenSample?(): string;
	/** CSS for this block type; use `var(--oi-…)` tokens so it follows every theme. Installed while enabled. */
	style?: string;
	/**
	 * Its parts a theme's CSS may name, kept from version to version (Hook 1): `.oi-code-keyword`,
	 * `.oi-table-grid th`. Anything else inside the block can change without notice.
	 */
	hookList?: readonly HookEntry[];
	/** The kind of text its lines are (Code): a script its `Font` property leaves out takes the theme's font for it. */
	fontRole?: 'Body' | 'Code';
	/** Draws a line of inline markup (the Text module's): what `renderInlineText` uses for every block. */
	inlineMarkup?(text: string, option: { resolveColor(value: string): string | undefined; renderInline(type: string, content: string, property: PropertyMap, offset: number): string | undefined }, offset: number): string;
	/** Extra classes on the block's frame (e.g. to space list items tightly). */
	frameClassList?(block: ResolvedBlock): string[];
	templateList?: readonly BlockTemplate[];
	/**
	 * How to write this block, for an AI: its syntax in a few plain lines with an example (what goes after
	 * the colon, in `{…}`, and on the lines below). The AI plugin reads the guides of the modules that are
	 * on (`BlockGuide`), so a new module teaches the AI by itself; without one, its templates are shown.
	 * A function loads it when it is first asked for (`() => import('./guide').then(…)`), so it costs the
	 * app nothing until then.
	 */
	guide?: string | (() => Promise<string>);
	plainText?(block: ResolvedBlock): string;
	/** The page uses the window's whole width when this is the note's only block (a Property block aside): a Table, a Calendar. */
	fillPage?: boolean;
	/** Its `Height` is its own to read (a Calendar's hours), not its frame's: the blocks it holds still show below it. */
	ownHeight?: boolean;
	/** Left empty it would hardly be seen: in the Edit view the page shows its name then (`Math:`), in a dashed box. `Fixed`: only where blocks are placed freely. */
	emptyName?: true | 'Fixed';
}

/**
 * A part of a module that can be switched on and off by itself, with its own settings, and that may
 * need other modules: Chem's drawing on Boards (`Chem.Board`) needs the Board module, while Chem's
 * formulas and structures don't. Its switch is a setting with its id.
 */
export interface FeatureDefinition {
	/** Full name, e.g. `Code.Run`. */
	id: string;
	title: string;
	explain: string;
	default: boolean;
	cost?: 'Low' | 'Medium' | 'High';
	/** Modules it needs besides its own (by name); it is off while any of them is off. */
	use?: readonly string[];
	/** Its own settings, shown under it on the module's page. */
	settingList?: readonly SettingDefinition[];
}

export type SettingDemo = { kind: 'Live'; note: string; compareList?: readonly PropertyValue[] } | { kind: 'Clip'; source: string };

export interface SettingDefinition {
	/** Full name, e.g. `Editor.ClickToEdit`. */
	id: string;
	title: string;
	/**
	 * Color: a `#rrggbb` value you pick or type ('' = the default). Action: no value, a button that runs
	 * `command`. Custom: no value of the app's; `mount` draws its own control across the row (the AI's connection).
	 */
	type: 'Choice' | 'Toggle' | 'Text' | 'Number' | 'Range' | 'Color' | 'Action' | 'Custom';
	/** Range: a slider from `min` to `max`; its value is written with `unit` (`16px`). */
	range?: { min: number; max: number; step?: number; unit?: string };
	/** Custom: draws the control into `element`; returns what to do when the page goes. */
	mount?(element: HTMLElement): (() => void) | void;
	choiceList?: readonly string[];
	/** Action: the command its button runs (`AI.Connect`), and the button's words (default: the title). */
	command?: string;
	action?: string;
	default: PropertyValue;
	scopeList?: readonly ('Profile' | 'Vault' | 'Device')[];
	explain: string;
	demo?: SettingDemo;
}

/** What a status bar item can read. */
export interface StatusContext {
	note: NoteModel;
	/** The selected text (in the block editor, the page, or the source view); '' when nothing is selected. */
	selection: string;
}

/** An item in the status bar (bottom right); each one can be switched off in the settings. */
/** A button a module or plugin adds: where it goes, what it runs, how it looks. */
export interface ButtonDefinition {
	/** The command it runs (one of its own, registered with registerCommand). */
	command: string;
	/** The ribbon (a theme orders it), or the note's ⋯ menu. */
	place: 'Ribbon' | 'NoteMenu';
	title: string;
	/** An SVG of 18 px drawn with currentColor, or one character. */
	icon: string;
}

export interface StatusItemDefinition {
	/** `Module.Item`, e.g. `Text.WordCount`. */
	id: string;
	title: string;
	/** Lower comes first (further left). */
	order?: number;
	/** The text to show, or undefined to hide the item for now. */
	text(context: StatusContext): string | undefined;
}

export interface CommandDefinition {
	/** `Object.Action`, e.g. `Theme.Switch`. */
	id: string;
	title: string;
	explain?: string;
	run(argument?: unknown): void;
	/** Default keys (`V`, `Shift+W`, `Mod+K Mod+C`); you change them in Setting → Hotkey. */
	key?: readonly string[];
	/**
	 * Where the keys work: a context the module handles itself, such as `Drawing` (the drawing tool).
	 * Such commands are listed in Setting → Hotkey but not in the command palette, and the app never runs
	 * them from a key itself; the module asks for them (`HotkeyLookup`).
	 */
	when?: string;
}

/** The name of the extension the app registers for keys of your own: `context.extension<HotkeyLookup>(hotkeyExtension)`. */
export const hotkeyExtension = 'Hotkey';

export interface HotkeyLookup {
	/** The command whose key (yours, or its default) this keydown is, among those of a context (`Drawing`). */
	commandFor(event: KeyboardEvent, when: string): string | undefined;
	/** The keys of a command as shown (`⇧W`, `Ctrl+K`), for titles. */
	keyText(command: string): string;
}

export interface HostContext {
	registerCommand(command: CommandDefinition): () => void;
	registerTheme(theme: ThemeDefinition): () => void;
	/** An extension; with `feature`, it is there only while that feature is on. */
	registerExtension<T>(name: string, value: T, feature?: string): () => void;
	/** True when a feature is on and every module it needs is on; for a module's or plugin's name, when it is on. */
	feature(id: string): boolean;
	extension<T>(name: string): T | undefined;
	setting(id: string): PropertyValue | undefined;
	/** Changes one of its own settings, as Setting does (saved, one step of Ctrl+Z); undefined: back to the default. */
	setSetting?(id: string, value: PropertyValue | undefined): void;
	theme(): ThemeContext;
	/**
	 * Chooses the app's theme, as picking it in Setting → Appearance does (saved; `System` follows the
	 * device). `history: false`: not a step of Setting's undo (the theme editor keeps its own).
	 */
	applyTheme(name: string, option?: { history?: boolean }): void;
	/**
	 * The app's Undo history, the one Ctrl+Z on the page takes back (in order with note edits and setting
	 * changes): a step made elsewhere, such as a theme edited (`record`; another of the same key within a
	 * moment joins it), a step taken back or made again, and whether there is one.
	 */
	history?: {
		record(key: string, undo: () => void, redo: () => void): void;
		step(kind: 'Undo' | 'Redo'): boolean;
		can(kind: 'Undo' | 'Redo'): boolean;
	};
	/** Every theme registered by the app, plugins, and modules. */
	themeList(): readonly ThemeDefinition[];
}

interface DefinitionBase {
	name: string;
	publisher: string;
	version: string;
	title: string;
	explain: string;
	featureList?: readonly FeatureDefinition[];
	/** Abilities this module or plugin gives others (`Anchor`), and those it relies on, for a view of which needs which. */
	provide?: readonly string[];
	use?: readonly string[];
	/** The module's or plugin's own settings, shown on its page in Setting. */
	settingList?: readonly SettingDefinition[];
	/** The Setting page its controls are on, when it is not its own (the Theme plugin's editor: `Appearance`): its own page links there. */
	settingHome?: 'Editor' | 'File' | 'Appearance' | 'Hotkey';
	/**
	 * Its words in other languages, by language id (`zh-Hans`): each loads only when that language is
	 * chosen and gives `'English text': 'translation'` for the texts it passes to `t()`, so a module
	 * from anyone brings its own translations. A language it lacks shows its words in English.
	 */
	language?: Readonly<Record<string, () => Promise<Readonly<Record<string, string>>>>>;
	statusItemList?: readonly StatusItemDefinition[];
	/**
	 * Buttons it adds where the app has room for them, each running one of its commands. The app draws
	 * them as its own, so every theme styles them, and a theme can order or leave out the ribbon's.
	 */
	buttonList?: readonly ButtonDefinition[];
}

export interface ModuleDefinition extends DefinitionBase {
	kind: 'Module';
	/** Core modules can't be switched off (Text, Layout). */
	core?: boolean;
	blockTypeList: readonly BlockTypeDefinition[];
	/** Help while typing (Math's `\` list and shortcuts), in every field of the kinds it names, wherever it is. */
	typing?: TypingDefinition;
	/** Register extensions and commands; return a cleanup function if needed. */
	activate?(context: HostContext): void | (() => void);
}

export interface PluginDefinition extends DefinitionBase {
	kind: 'Plugin';
	activate(context: HostContext): void | (() => void);
}

export type Definition = ModuleDefinition | PluginDefinition;

export function fullName(definition: Definition): string {
	return `${definition.publisher}.${definition.name}`;
}

/** Escapes text for HTML. Every renderer should use it (or its own) for user text. */
export function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** `#abc` or `#aabbcc` (any case) → `#aabbcc`; anything else → undefined. */
export function normalizeHex(text: string): string | undefined {
	const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
	if (!match) return undefined;
	const hex = match[1]!.toLowerCase();
	return `#${hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex}`;
}

/** Plain colors a note can name (`Color: Red`), as they are on light paper. */
export const paintName: Readonly<Record<string, string>> = { Red: '#d93025', Orange: '#e8710a', Yellow: '#f9d71c', Green: '#188038', Blue: '#1a5fd0', Purple: '#8430ce', Pink: '#e52592' };

/**
 * A color something is drawn in (a `#hex` as it is on light paper, or a plain one's name), as CSS for the paper it is on:
 * on a dark page at least so light that it is seen, its hue the same (`--oi-paint-light`, the Dark mode's). Undefined for
 * anything else.
 */
export function paintOn(color: string): string | undefined {
	const hex = Object.hasOwn(paintName, color) ? paintName[color] : (color.startsWith('#') ? normalizeHex(color) : undefined);
	if (!hex || typeof CSS === 'undefined' || !CSS.supports?.('color', 'oklch(from red l c h)')) return hex;
	return `oklch(from ${hex} max(l, var(--oi-paint-light, 0)) calc(c * var(--oi-paint-chroma, 1)) h)`;
}

// ---------------------------------------------------------------- choosing a color

/** The name of the extension that lets you choose a color (the Palette plugin gives one). */
export const colorPickerExtension = 'ColorPicker';

export interface ColorPicker {
	/**
	 * Opens the picker at a point on screen (client px). `onPick` gets a theme color's name (`Accent`),
	 * a hex code (`#c0392b`), or undefined for no color; closing it without a choice calls nothing.
	 */
	open(option: {
		x: number;
		y: number;
		current?: string;
		title?: string;
		/** False: no "No color" (a color must be chosen, as for a gradient's). */
		none?: boolean;
		/** A button that leaves one color for a gradient (a bar line's colors by value): the picker closes and this opens. */
		gradient?: { title?: string; open(): void };
		/** Hex codes only: no theme color by its name (a setting's color, which is the same in every theme). */
		plain?: boolean;
		/**
		 * For what uses one list of colors at a time (the pens): `used` is which ('' the theme's, `theme()`, read again when the theme changes;
		 * `Theme:Desk` another theme's, each theme offering its list in `token`, `Ink.Pen`; else one of yours); `onUse` gets another chosen there. The theme's, changed there, become a palette of yours, and that one is used. The panel stays open:
		 * a color clicked is used at once (`onPick`, again for each), and the field changes it.
		 */
		palette?: { theme(): ColorPalette; token: string; used: string; onUse(name: string): void };
		/** Opens editing the list, the field changing this color of it (a right click on a color somewhere else). */
		edit?: string;
		onPick(color: string | undefined): void;
	}): void;
	close(): void;
	/** The panel inside `element` for a list of colors something keeps itself (a theme's pens); `refresh` draws it again. */
	mount?(element: HTMLElement, list: ColorListOption): { refresh(): void; destroy(): void };
}

/** A list of colors kept by something else, changed in the panel: a palette of yours chosen there gives it its colors. */
export interface ColorListOption {
	/** What it is called, and its name kept as a palette. */
	readonly name: string;
	/** The token each theme has such a list in (`Ink.Pen`): the themes' are offered, one chosen giving its colors. */
	readonly token?: string;
	colorList(): string[];
	/** Changed there (a color changed, added, moved, or taken away): one step of its owner's Ctrl+Z. */
	write(next: string[]): void;
}

/** A list of colors with a name, in order: hex codes, and the theme's own by name (`Text`). */
export interface ColorPalette {
	name: string;
	colorList: string[];
}

/** The name of the extension the Palette plugin registers for your palettes: `context.extension<PaletteAccess>(paletteExtension)`. */
export const paletteExtension = 'Palette';
/** Sent on the document when they changed; its `detail`, when one was named anew: `{ from, to }`. */
export const paletteChangeEvent = 'oi-palette-change';

export interface PaletteAccess {
	list(): readonly ColorPalette[];
	/** A new one; gives the name it got (another when that one was taken). */
	add(name: string, colorList: readonly string[]): string;
	set(name: string, colorList: readonly string[]): void;
}

/**
 * What a palette chosen from the themes is called where a palette's name goes (`Theme:Desk`: Desk's own colors), so it is
 * never one of yours.
 */
export const themePaletteMark = 'Theme:';

/** A theme's token, or its base theme's where it has none (`Ink.Pen`, `Color.Gradient`): undefined, none has it. */
export function themeTokenOf(themeList: readonly ThemeDefinition[], name: string, token: string): string | undefined {
	const seen = new Set<string>();
	for (let at = themeList.find((item) => item.name === name); at && !seen.has(at.name); at = at.base ? themeList.find((item) => item.name === at!.base) : undefined) {
		seen.add(at.name);
		const value = at.token[token] ?? at.color?.Light?.[token];
		if (value) return value;
	}
	return undefined;
}

/**
 * Every theme's own colors for a list (`Ink.Pen`, `Ink.Highlighter`), each as a palette named `Theme:Name`: a theme with
 * none of its own, or the same as its base's, is left out.
 */
export function themePaletteList(themeList: readonly ThemeDefinition[], token: string): ColorPalette[] {
	return themeList.flatMap((theme) => {
		const value = themeTokenOf(themeList, theme.name, token);
		if (!value || (theme.base && themeTokenOf(themeList, theme.base, token) === value)) return [];
		const colorList = value.split(',').map((item) => item.trim()).filter(Boolean);
		return colorList.length > 0 ? [{ name: themePaletteMark + theme.name, colorList }] : [];
	});
}

/** Which palettes the Board's bar uses instead of the theme's, for each theme by its name (`{ Folio: { Pen, Highlighter } }`, each a palette's name). */
export const barPaletteKey = 'OctaetherInk.Board.Palette';

// ---------------------------------------------------------------- tags across the vault

/** The name of the extension the app registers for tags: `context.extension<TagAccess>(tagExtension)`. */
export const tagExtension = 'Tag';

export interface TagAccess {
	/** A tag's color across the vault, as written (`Danger`, `#2f7d6d`); undefined without one. */
	colorOf(tag: string): string | undefined;
	/** Sets (or, with undefined, removes) a tag's color, the same in text, properties, and tables. */
	setColor(tag: string, color: string | undefined): void;
	/** The tag's menu (its color, the notes with it, rename everywhere) at a point on screen. */
	openMenu(tag: string, x: number, y: number): void;
}

/** A color of a gradient, at its place along it (0 = the weak end, 1 = the strong end). */
export interface GradientStop {
	color: string;
	at: number;
}

/**
 * A gradient as written (`[Blue, "Teal 40%", Yellow]`) → its stops, in order. A color without a
 * place sits evenly between its neighbors that have one (the ends at 0% and 100%), as in CSS.
 */
export function readGradient(list: readonly string[]): GradientStop[] {
	const partList = list.map((item) => {
		const match = /^(.*?)\s+(-?\d+(?:\.\d+)?)%$/.exec(String(item).trim());
		return match ? { color: match[1]!.trim(), at: Math.max(0, Math.min(1, Number(match[2]) / 100)) as number | undefined } : { color: String(item).trim(), at: undefined as number | undefined };
	});
	if (partList.length === 0) return [];
	if (partList[0]!.at === undefined) partList[0]!.at = 0;
	if (partList.at(-1)!.at === undefined) partList.at(-1)!.at = partList.length === 1 ? 0 : 1;
	for (let index = 1; index < partList.length; index++) {
		if (partList[index]!.at !== undefined) continue;
		let next = index;
		while (partList[next]!.at === undefined) next++;
		const from = partList[index - 1]!.at!;
		const span = (partList[next]!.at! - from) / (next - index + 1);
		for (let at = index; at < next; at++) partList[at]!.at = from + span * (at - index + 1);
	}
	return partList.map((part) => ({ color: part.color, at: part.at! })).sort((left, right) => left.at - right.at);
}

/**
 * A CSS gradient (`linear-gradient(to right, #3d8a7a 0%, var(--oi-color-accent) 100%)`, as a theme keeps
 * one) → its colors as written for `readGradient` (`["#3d8a7a 0%", "var(--oi-color-accent) 100%"]`), or
 * undefined when it isn't a linear gradient of two or more colors.
 */
export function gradientListOfCss(css: string): string[] | undefined {
	const match = /^\s*(?:repeating-)?linear-gradient\(([\s\S]*)\)\s*$/i.exec(css);
	if (!match) return undefined;
	const body = match[1]!;
	const partList: string[] = [];
	let depth = 0;
	let from = 0;
	for (let at = 0; at < body.length; at++) {
		const char = body[at];
		if (char === '(') depth++;
		else if (char === ')') depth--;
		else if (char === ',' && depth === 0) {
			partList.push(body.slice(from, at).trim());
			from = at + 1;
		}
	}
	partList.push(body.slice(from).trim());
	// its direction first (`to right`, `90deg`) is not a color
	if (partList.length && /^(?:to\s|-?[\d.]+(?:deg|turn|rad|grad)$)/i.test(partList[0]!)) partList.shift();
	const list = partList.filter(Boolean).map((part) => {
		const place = /^(.*?)\s+(-?\d+(?:\.\d+)?)%$/.exec(part);
		return place ? `${place[1]!.trim()} ${Number(place[2])}%` : part;
	});
	return list.length >= 2 ? list : undefined;
}

/** Stops → as written: a color alone where it sits evenly, `Teal 40%` where it doesn't. */
export function writeGradient(stopList: readonly GradientStop[]): string[] {
	const sorted = [...stopList].sort((left, right) => left.at - right.at);
	const even = sorted.every((stop, index) => Math.abs(stop.at - (sorted.length < 2 ? 0 : index / (sorted.length - 1))) < 0.005);
	return sorted.map((stop) => (even ? stop.color : `${stop.color} ${Math.round(stop.at * 1000) / 10}%`));
}

/** The CSS of a gradient from left to right, its colors made CSS by `cssOf` (a theme color's name → its variable). */
export function gradientCssText(stopList: readonly GradientStop[], cssOf: (color: string) => string = (color) => color): string {
	if (stopList.length === 1) return cssOf(stopList[0]!.color);
	return `linear-gradient(to right, ${stopList.map((stop) => `${cssOf(stop.color)} ${(stop.at * 100).toFixed(1)}%`).join(', ')})`;
}

/** The name of the extension the Palette plugin registers for gradients: `context.extension<GradientPicker>(gradientPickerExtension)`. */
export const gradientPickerExtension = 'GradientPicker';

export interface GradientPicker {
	/**
	 * Opens the gradient picker at a point on screen (client px), with `current` (two or more colors,
	 * as the color picker gives them: a theme color's name or a hex code). `onPick` gets the colors
	 * chosen, or undefined for none (the thing's one color); closing it without a choice calls nothing.
	 */
	open(option: {
		x: number;
		y: number;
		current?: readonly string[];
		title?: string;
		/** The two ends' names under the bar (default Low, High). */
		lowTitle?: string;
		highTitle?: string;
		/** The None button's words; left out when `color` is given (then that button switches instead). */
		noneTitle?: string;
		/** False: no None button (a gradient must be had, as one of yours being changed). */
		none?: boolean;
		/** A button that leaves the gradient for one color: the picker closes and this opens (the color picker, in its place). */
		color?: { title?: string; open(): void };
		/** Each change as it is made, to show it at once; Esc gives back `current` (undefined: none). */
		onChange?(stopList: string[] | undefined): void;
		onPick(stopList: string[] | undefined): void;
	}): void;
	close(): void;
}

// ---------------------------------------------------------------- files a note shows (images, videos)

/** The name of the extension the app registers for a picture or a video chosen in a block: `context.extension<MediaFileAccess>(mediaFileExtension)`. */
export const mediaFileExtension = 'MediaFile';

export interface MediaFileAccess {
	/** Keeps the file where a pasted picture goes (Setting → File); what the block names it by. Undefined: it wasn't kept (said to the user, or their choice). */
	add(file: File): Promise<string | undefined>;
}

/** The name of the extension the app registers for files notes show: `context.extension<AssetResolver>(assetExtension)`. */
export const assetExtension = 'Asset';

export interface AssetResolver {
	/**
	 * A URL for what a block names: a path in the vault (from the vault's top, from the note's
	 * folder, or just a file name found anywhere, as in Obsidian), or a web address. Undefined
	 * when it can't be found.
	 */
	url(source: string): Promise<string | undefined>;
	/** The file's bytes, found as `url` finds it (a PDF to draw, a slide deck); undefined when it can't be found. */
	blob?(source: string): Promise<Blob | undefined>;
}

// ---------------------------------------------------------------- pages a Board shows behind its blocks (a PDF, slides)

/** The name of the extension that draws a document's pages behind a Board in pages (`Board {Paper: Page, Background: Lecture.pdf}`). */
export const pageBackgroundExtension = 'Board.Page';

export interface PageBackground {
	/** Whether it draws this kind of file (by its name). */
	reads(source: string): boolean;
	/** The pages of a file, each one's size in points (1/72 in); undefined when it can't be read. */
	pageList(source: string): Promise<readonly { width: number; height: number }[] | undefined>;
	/** Draws page `index` (from 0) into `element`, `scale` CSS px per point; replaces what was drawn there. */
	draw(source: string, index: number, element: HTMLElement, scale: number): Promise<void>;
}

/** Web addresses and inline data load as they are; anything else is a file in the vault. */
export function isWebSource(source: string): boolean {
	return /^(?:https?:|data:image\/|blob:)/i.test(source.trim());
}

/**
 * Loads the images a renderer marked `<img data-oi-asset="path">` (it can't know their URL
 * until the vault is asked). A missing one gets `data-oi-problem`, so the block is outlined.
 */
export function loadAssetImage(root: ParentNode, context: { extension<T>(name: string): T | undefined }): void {
	const resolver = context.extension<AssetResolver>(assetExtension);
	for (const image of root.querySelectorAll<HTMLImageElement>('img[data-oi-asset]')) {
		const source = image.dataset.oiAsset ?? '';
		if (isWebSource(source)) {
			image.src = source.trim();
			continue;
		}
		void (resolver?.url(source) ?? Promise.resolve(undefined)).then((url) => {
			if (url) image.src = url;
			else {
				image.setAttribute('data-oi-problem', `“${source}” is not in the vault`);
				image.title = `“${source}” is not in the vault`;
			}
		});
	}
}

// ---------------------------------------------------------------- loading a renderer when it is first needed

/** Adds a module's CSS to the page once (for CSS that loads with the module's code, not with the app). */
// ---------------------------------------------------------------- dragging

/** A copy of what is being dragged (a tag, a chip, a row), following the pointer. */
export interface DragGhost {
	move(x: number, y: number): void;
	/** Glides to where it lands (`target`: the drop line), else back to where it came from, and goes. */
	end(target?: Element | null): void;
}

const dragGhostStyle = `
.oi-drag-ghost { position: fixed; left: 0; top: 0; z-index: 90; margin: 0 !important; pointer-events: none; will-change: transform; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1); transition: box-shadow 0.16s ease, scale 0.16s ease, opacity 0.16s ease; }
.oi-drag-ghost.lifted { scale: 1.06; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.2); }
.oi-drag-ghost.settling { scale: 1; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08); transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), scale 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease; }
`;

/** An element's own background, else the nearest one behind it (a row has none of its own). */
function backgroundBehind(element: HTMLElement): string {
	for (let at: HTMLElement | null = element; at; at = at.parentElement) {
		const color = getComputedStyle(at).backgroundColor;
		if (color && color !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(color)) return color;
	}
	return 'Canvas';
}

/** How far a corner's handles reach (of its radius) to match CSS `corner-shape: superellipse(1.5)`. */
const smoothHandle = (8 * 2 ** -(2 ** -1.5) - 4) / 3;

/**
 * An SVG path for a rectangle with the app's continuous corners (CSS `corner-shape` doesn't reach SVG).
 * `radius` is one for every corner or [top left, top right, bottom right, bottom left]; each is kept
 * within half the shorter side.
 */
export function smoothRectPath(x: number, y: number, width: number, height: number, radius: number | readonly [number, number, number, number]): string {
	const most = Math.max(0, Math.min(width, height) / 2);
	const [a, b, c, d] = (typeof radius === 'number' ? [radius, radius, radius, radius] : radius).map((value) => Math.max(0, Math.min(most, value))) as [number, number, number, number];
	const n = (value: number): string => String(Math.round(value * 100) / 100);
	const k = 1 - smoothHandle;
	const right = x + width;
	const bottom = y + height;
	return (
		`M${n(x + a)} ${n(y)}H${n(right - b)}` +
		(b ? `C${n(right - b * k)} ${n(y)} ${n(right)} ${n(y + b * k)} ${n(right)} ${n(y + b)}` : '') +
		`V${n(bottom - c)}` +
		(c ? `C${n(right)} ${n(bottom - c * k)} ${n(right - c * k)} ${n(bottom)} ${n(right - c)} ${n(bottom)}` : '') +
		`H${n(x + d)}` +
		(d ? `C${n(x + d * k)} ${n(bottom)} ${n(x)} ${n(bottom - d * k)} ${n(x)} ${n(bottom - d)}` : '') +
		`V${n(y + a)}` +
		(a ? `C${n(x)} ${n(y + a * k)} ${n(x + a * k)} ${n(y)} ${n(x + a)} ${n(y)}` : '') +
		'Z'
	);
}

/** A theme's radius (`--oi-radius-control` and the like) on `element`, in pixels; `fallback` when unset. */
export function radiusOf(element: Element, name: string, fallback: number): number {
	const value = Number.parseFloat(getComputedStyle(element).getPropertyValue(name));
	return Number.isFinite(value) ? value : fallback;
}

/**
 * Lifts a copy of `element` under the pointer (at `x`, `y`): it follows `move`, and `end` sets it down. The
 * copy is drawn as the element was (its colors, font, and size, a note's own theme too) though it sits on
 * the page's top layer; the element itself stays where it was, for the caller to dim.
 */
export function startDragGhost(element: HTMLElement, x: number, y: number): DragGhost {
	installStyle('oi-drag-ghost', dragGhostStyle);
	const rect = element.getBoundingClientRect();
	const style = getComputedStyle(element);
	const ghost = element.cloneNode(true) as HTMLElement;
	for (const name of ['id', 'tabindex', 'data-dragging', 'draggable']) ghost.removeAttribute(name);
	ghost.setAttribute('aria-hidden', 'true');
	ghost.classList.add('oi-drag-ghost');
	Object.assign(ghost.style, {
		width: `${rect.width}px`,
		height: `${rect.height}px`,
		boxSizing: 'border-box',
		padding: style.padding,
		border: style.border,
		borderRadius: style.borderRadius,
		background: backgroundBehind(element),
		color: style.color,
		font: style.font,
		opacity: '1',
	});
	// its corners' shape too (a round one stays round)
	const cornerShape = style.getPropertyValue('corner-shape');
	if (cornerShape) ghost.style.setProperty('corner-shape', cornerShape);
	const offsetX = x - rect.left;
	const offsetY = y - rect.top;
	const place = (left: number, top: number): void => void (ghost.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`);
	place(rect.left, rect.top);
	document.body.append(ghost);
	// lifted a moment later, so it grows from where it was
	setTimeout(() => ghost.classList.add('lifted'), 0);
	return {
		move(pointerX, pointerY) {
			place(pointerX - offsetX, pointerY - offsetY);
		},
		end(target) {
			if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return ghost.remove();
			const to = (target ?? element).getBoundingClientRect();
			ghost.classList.remove('lifted');
			ghost.classList.add('settling');
			// onto the drop line (thin: its middle), or back where it came from; gone (drawn again): it fades
			if (to.width || to.height) place(to.left, to.top + (to.height - rect.height) / 2);
			else ghost.style.opacity = '0';
			setTimeout(() => ghost.remove(), 170);
		},
	};
}

export function installStyle(id: string, css: string): void {
	if (typeof document === 'undefined' || document.head.querySelector(`style[data-oi-style="${id}"]`)) return;
	const element = document.createElement('style');
	element.dataset.oiStyle = id;
	// in the layer of blocks' and plugins' styles (the app's order: base, app, module, layout, theme, snippet)
	element.textContent = `@layer oi.module {
${css}
}`;
	document.head.append(element);
}

// ---------------------------------------------------------------- loading a renderer when it is first needed

/** Told when a module's code that loads on first use has arrived: the registry draws every block again. */
export const codeLoaded: EventTarget = new EventTarget();

/**
 * A module's code that loads the first time it is wanted (`lazyCode(() => import('./view'))`): `now()`
 * is it when it has arrived (else undefined, and it starts loading); `load()` waits for it. Once it is
 * there, `codeLoaded` tells the app, which draws every block again, so what drew a placeholder before
 * (an inline drawing) draws itself. `soon()` fetches it when the page is idle, so it is usually there
 * by the time it is wanted.
 */
export function lazyCode<T>(load: () => Promise<T>): { now(): T | undefined; load(): Promise<T>; soon(): void } {
	let value: T | undefined;
	let loading: Promise<T> | undefined;
	const start = (): Promise<T> =>
		(loading ??= load().then(
			(loaded) => {
				value = loaded;
				codeLoaded.dispatchEvent(new Event('loaded'));
				return loaded;
			},
			(error: unknown) => {
				loading = undefined;
				throw error;
			},
		));
	return {
		now() {
			if (value === undefined) void start().catch(() => undefined);
			return value;
		},
		load: start,
		soon() {
			if (value !== undefined || loading) return;
			const idle = (globalThis as { requestIdleCallback?: (run: () => void, option?: { timeout: number }) => void }).requestIdleCallback;
			if (idle) idle(() => void start().catch(() => undefined), { timeout: 4000 });
			else setTimeout(() => void start().catch(() => undefined), 1500);
		},
	};
}

/**
 * A renderer whose code loads the first time a block of its type is drawn (`import('./view')`), so a
 * module costs nothing until it is used. Until then the block shows a quiet placeholder; updates
 * that come meanwhile are kept, and the last one is drawn. `now` gives the renderer when its code
 * has arrived already (a module's `lazyCode`), so a block drawn after that draws at once.
 */
export function lazyRenderer(load: () => Promise<Renderer>, placeholderText = '', now?: () => Renderer | undefined): Renderer {
	let loaded: Renderer | undefined;
	let loading: Promise<Renderer> | undefined;
	return {
		mount(frame, block, context) {
			// `now`: the code is here already (loaded for another reason): drawn at once, no placeholder
			loaded ??= now?.();
			if (loaded) return loaded.mount(frame, block, context);
			loading ??= load().then((renderer) => (loaded = renderer));
			const holder = document.createElement('div');
			holder.className = 'oi-loading';
			holder.textContent = placeholderText;
			frame.append(holder);
			let latest = { block, context };
			let handle: RenderHandle | void = undefined;
			let destroyed = false;
			loading.then(
				(renderer) => {
					if (destroyed) return;
					holder.remove();
					handle = renderer.mount(frame, latest.block, latest.context);
				},
				(error: unknown) => {
					loading = undefined;
					holder.textContent = `Could not load: ${error instanceof Error ? error.message : String(error)}`;
					holder.setAttribute('data-oi-problem', holder.textContent);
				},
			);
			return {
				update(next, nextContext) {
					if (!handle) {
						latest = { block: next, context: nextContext };
						return 'Done';
					}
					return handle.update ? handle.update(next, nextContext) : 'Remount';
				},
				anchor: (name, toward) => (handle ? handle.anchor?.(name, toward) : undefined),
				theme: (theme) => (handle ? handle.theme?.(theme) : undefined),
				destroy() {
					destroyed = true;
					if (handle) handle.destroy?.();
				},
			};
		},
	};
}

// ---------------------------------------------------------------- the vault's notes (calendars, tables of notes)

/** The name of the extension the app registers for the vault's notes: `context.extension<NoteIndex>(noteIndexExtension)`. */
export const noteIndexExtension = 'NoteIndex';

export interface NoteSummary {
	/** `Class/Linear Algebra.oi` */
	path: string;
	/** The file name without `.oi`. */
	name: string;
	/** Its folder (`Class`), '' at the top. */
	folder: string;
	/** Your properties: the note's first Property block, over any kept in its `---` header. */
	property: PropertyMap;
	tagList: readonly string[];
}

export interface NoteIndex {
	/** Every note of the vault, with its properties (unsaved edits of open notes included). */
	noteList(): readonly NoteSummary[];
	/** The path of an open note (the one a block is in). */
	pathOf(note: NoteModel): string | undefined;
	/** Called after any note changes, is added, or goes. */
	subscribe(listener: () => void): () => void;
	/**
	 * Sets (or, with undefined, removes) properties of a note, in its Property block. Like every write
	 * here, it is a step of the app's Ctrl+Z: the writes an action starts together (a loop over cells)
	 * are one step, and `change` makes a longer action one step too.
	 */
	setProperty(path: string, change: ReadonlyMap<string, PropertyValue | undefined>): Promise<void>;
	/**
	 * Runs an action whose writes (properties, files, new notes, changes to a note a block shows) are
	 * taken back by one Ctrl+Z. `notice`: a message with Undo, for changes made where you can't see them
	 * (`Cleared 12 values in 6 notes`).
	 */
	change<T>(run: () => Promise<T> | T, notice?: string): Promise<T>;
	/** Writes a new note with a Property block and a body (OI text); a taken name gets a number. Resolves to its path. */
	createNote(option: { folder: string; name: string; property: PropertyMap; body?: string }): Promise<string | undefined>;
	/** Moves a note to the trash (with Undo); true when it went. */
	trashNote(path: string): Promise<boolean>;
	/** A note's text, unsaved edits included. */
	readNote(path: string): Promise<string | undefined>;
	/**
	 * A note's live model, to show and change a block that lives there (`Table {From: "[[Gym]]"}`): the
	 * one of its tab when it is open (changes join that tab's undo), otherwise one read from the file,
	 * whose changes are written back at once. Undefined when there is no such note.
	 */
	modelOf(path: string): Promise<NoteModel | undefined>;
	/** A link's target (`Gym`, `Folder/Gym`) → a note's path. */
	resolve(target: string, from?: string): string | undefined;
	/** Opens a note (or a file the app shows, like a .csv) in this tab, or a new one. */
	open(path: string, newTab?: boolean): void;
	/** A file a block names (`Data/Gym.csv`, or just `Gym.csv` found anywhere, as Obsidian does) → its path. */
	findFile(source: string, from?: string): string | undefined;
	readFile(path: string): Promise<Blob | undefined>;
	/** Writes a file in place (text or bytes). */
	writeFile(path: string, data: string | Blob): Promise<void>;
	/** Writes a new file in a folder under a free name (`Table 1.csv`); resolves to its path. */
	createFile(folder: string, name: string, data: string | Blob): Promise<string | undefined>;
}

// ---------------------------------------------------------------- where a block's notes come from (Source)

/** A block's `Source` as its parts: `tag:Exam`, `Class/`, `/` (any number, one or a list). */
export function sourcePartList(value: PropertyValue | undefined): string[] {
	const list = Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value];
	return list.map((item) => String(item).trim()).filter(Boolean);
}

/** The parts written back: one as itself, several as a list, none as nothing. */
export function sourceValue(partList: readonly string[]): PropertyValue | undefined {
	if (partList.length === 0) return undefined;
	return partList.length === 1 ? partList[0]! : [...partList];
}

/** The folders and tags of the vault, as `Source` parts to pick from (each with how many notes it holds). */
export function sourceChoiceList(noteList: readonly NoteSummary[], taken: readonly string[] = []): { part: string; title: string; count: number }[] {
	const folderCount = new Map<string, number>();
	const tagCount = new Map<string, number>();
	for (const note of noteList) {
		for (let folder = note.folder; folder; folder = folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '') folderCount.set(folder, (folderCount.get(folder) ?? 0) + 1);
		for (const tag of note.tagList) tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
	}
	const takenSet = new Set(taken.map((part) => part.toLowerCase().replace(/\/+$/, '')));
	const list = [
		...[...tagCount].map(([tag, count]) => ({ part: `tag:${tag}`, title: `#${tag}`, count })),
		...[...folderCount].map(([folder, count]) => ({ part: `${folder}/`, title: `${folder}/`, count })),
	];
	return list.filter((item) => !takenSet.has(item.part.toLowerCase().replace(/\/+$/, '')));
}

/**
 * The chips of a block's `Source`, for its bar: each part with a × (`data-oi-source-remove` holds its
 * place), then a + (`data-oi-source-add`). The block handles the clicks (see `sourceChoiceList`).
 */
export function sourceChipHtml(partList: readonly string[], option: { readOnly: boolean; label: string; keepOne?: boolean }): string {
	const removable = !option.readOnly && (!option.keepOne || partList.length > 1);
	const chip = (part: string, index: number): string => {
		const tag = /^tag:\s*#?(.+)$/i.exec(part);
		const text = tag ? `#${tag[1]!.trim()}` : part === '/' ? t('Every note') : part;
		return (
			`<span class="oi-source-chip" data-oi-source-part="${escapeHtml(part)}">${escapeHtml(text)}` +
			(removable ? `<button type="button" class="oi-source-remove" data-oi-source-remove="${index}" aria-label="${escapeHtml(t('Remove'))}">×</button>` : '') +
			'</span>'
		);
	};
	return (
		`<span class="oi-source-bar" title="${escapeHtml(t('The notes it lists: their folders and tags'))}"><span class="oi-source-label">${escapeHtml(option.label)}</span>` +
		partList.map(chip).join('') +
		(option.readOnly ? '' : `<button type="button" class="oi-source-add" data-oi-source-add aria-label="${escapeHtml(t('Add a folder or tag'))}">+</button>`) +
		'</span>'
	);
}

/** Styles of the Source chips (installed by each block that shows them). */
export const sourceChipStyle = `
.oi-source-bar { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 0.85em; }
.oi-source-label { color: var(--oi-color-text-muted); margin-inline-end: 2px; }
.oi-source-chip { display: inline-flex; align-items: center; gap: 2px; height: 22px; padding: 0 3px 0 9px; border-radius: var(--oi-radius-tag, 999px); background: var(--oi-color-accent-soft); color: var(--oi-color-accent); white-space: nowrap; }
.oi-source-chip:not(:has(.oi-source-remove)) { padding-inline-end: 9px; }
.oi-source-remove, .oi-source-add { display: inline-grid; place-items: center; border: 0; padding: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; line-height: 1; }
.oi-source-remove { width: 16px; height: 16px; border-radius: 50%; corner-shape: round; opacity: 0.7; }
.oi-source-remove:hover { opacity: 1; background: color-mix(in srgb, currentColor 16%, transparent); }
.oi-source-add { width: 22px; height: 22px; border-radius: 50%; corner-shape: round; border: 1px dashed var(--oi-color-border); color: var(--oi-color-text-muted); }
.oi-source-add:hover { color: var(--oi-color-accent); border-color: var(--oi-color-accent); }
`;

// ---------------------------------------------------------------- a table's data (Plot, Calendar)

/** The name of the extension the Table module registers for reading tables: `context.extension<TableData>(tableDataExtension)`. */
export const tableDataExtension = 'TableData';

/** A cell: a number (Number, Checkbox as 1/0, Date and DateTime as days from 1970), text, a list, or nothing. */
export type TableCell = number | string | readonly string[] | undefined;

export interface TableColumnData {
	name: string;
	/** Text, Number, Date, DateTime, Checkbox, Choice, List, Link, Formula */
	type: string;
	unit?: string;
	valueList: readonly TableCell[];
}

export interface TableSnapshot {
	columnList: readonly TableColumnData[];
	rowCount: number;
	/** For a table of notes, each row's note. */
	pathList?: readonly (string | undefined)[];
}

export interface TableData {
	/**
	 * A table's rows after its Filter and Sort, found by its title: `Gym log` (in this note) or
	 * `Gym#Gym log` (in the note Gym). Undefined when there is no such table.
	 */
	read(context: RenderContext, reference: string): Promise<TableSnapshot | undefined>;
	/** Calls `listener` when that table may have changed; returns the cleanup. */
	watch(context: RenderContext, reference: string, listener: () => void): () => void;
}

// ---------------------------------------------------------------- menus

/** The name of the extension the app registers for its menus, so a module's menus look like the app's: `context.extension<PopupMenu>(menuExtension)`. */
export const menuExtension = 'Menu';

export interface MenuEntry {
	title: string;
	/** A short line under the title. */
	explain?: string;
	/** Right-aligned: a key, a value. */
	hint?: string;
	/** A tick before the title (the current choice). */
	checked?: boolean;
	/** Other words a search finds it by. */
	keywordList?: readonly string[];
	/** Before the title: a short glyph, or markup the module drew itself (MathML), never text from a note. */
	icon?: string;
	/** A heading the entry sits under. */
	group?: string;
	/** The title is shown as it is, not translated (a name, a command). */
	literal?: boolean;
	danger?: boolean;
	separatorBefore?: boolean;
	/** The menu stays open after it runs (a switch, one of a few choices), redrawn from the menu's `refresh`. */
	stay?: boolean;
	run?(): void;
	/** A submenu. */
	childList?: readonly MenuEntry[];
}

/** A menu that filters by what is typed in a field of your own (a "/" in a line), as the note's "/" menu does. */
export interface QueryMenu {
	/** Shows the entries that match (case aside), best first. */
	setQuery(query: string): void;
	/** Moves it under a point (or, with no room below, above `above`). */
	place(x: number, y: number, above?: number): void;
	/** Other entries in it, kept open where it is. */
	replace?(itemList: readonly MenuEntry[]): void;
	close(): void;
}

export interface PopupMenu {
	/** Opens a menu at a point on screen (client px); one menu is open at a time. */
	open(option: { x: number; y: number; itemList: readonly MenuEntry[]; search?: boolean; onClose?(): void; /** The entries anew, after one that stays runs (its checks moved). */ refresh?(): readonly MenuEntry[] }): void;
	/**
	 * Opens a menu that the keys of your field drive: typing stays in the field (give the menu what is
	 * typed with `setQuery`), while ↑ ↓ Enter Tab and Esc go to the menu. `onClose` runs however it closes.
	 */
	openQuery?(option: { x: number; y: number; itemList: readonly MenuEntry[]; emptyText?: string; /** Nothing picked until an arrow key, so Enter keeps what is typed. */ free?: boolean; /** A class on the menu, for a theme or a test. */ className?: string; onClose?(): void }): QueryMenu;
	close(): void;
	/** Asks for a line of text in the app's own dialog; undefined when cancelled. */
	prompt(message: string, value?: string, action?: string): Promise<string | undefined>;
	/** Asks yes or no in the app's own dialog (`danger`: the yes button warns). */
	confirm?(message: string, action?: string, danger?: boolean): Promise<boolean>;
	/** Says something for a moment, as the app's own notes do (a file made, what went wrong). */
	notify?(message: string): void;
}

export interface ComboItem {
	title: string;
	/** What a pick gives (default: the title). */
	value?: string;
	/** Right-aligned: a count, a provider. */
	hint?: string;
	checked?: boolean;
}

export interface ComboOption {
	/** What to offer; asked each time the list opens. */
	itemList(): readonly ComboItem[];
	onPick(value: string): void;
	/** Sorted by title (default), or kept in the order given. */
	sort?: boolean;
	/** Opens as soon as the field has the focus (default: once typing, or the down arrow). */
	openOnFocus?: boolean;
	emptyText?: string;
}

/**
 * A field that suggests, in the app's own menu (never the browser's list): it filters as you type,
 * the arrow keys choose, Enter takes the one chosen (or, with none chosen, stays with the field), Esc
 * closes. Returns its removal. Without the app's menu (a test, another host) it is a plain field.
 */
export function comboField(menu: PopupMenu | undefined, input: HTMLInputElement, option: ComboOption): () => void {
	if (!menu?.openQuery) return () => undefined;
	let open: QueryMenu | undefined;
	const show = (): void => {
		if (!input.isConnected) return;
		const rect = input.getBoundingClientRect();
		if (!open) {
			const list = [...option.itemList()];
			if (option.sort !== false) list.sort((left, right) => left.title.localeCompare(right.title, undefined, { sensitivity: 'base', numeric: true }));
			if (list.length === 0) return;
			open = menu.openQuery!({
				x: rect.left,
				y: rect.bottom + 2,
				free: true,
				itemList: list.map((item) => ({ title: item.title, ...(item.hint ? { hint: item.hint } : {}), ...(item.checked ? { checked: true } : {}), run: () => option.onPick(item.value ?? item.title) })),
				...(option.emptyText ? { emptyText: option.emptyText } : {}),
				onClose: () => {
					open = undefined;
				},
			});
		}
		open.setQuery(input.value);
		open.place(rect.left, rect.bottom + 2, rect.top);
	};
	const close = (): void => open?.close();
	const onKey = (event: KeyboardEvent): void => {
		if (!open && event.key === 'ArrowDown') {
			event.preventDefault();
			show();
		}
	};
	const onFocus = (): void => {
		if (option.openOnFocus) show();
	};
	input.addEventListener('input', show);
	input.addEventListener('keydown', onKey);
	input.addEventListener('focus', onFocus);
	input.addEventListener('blur', close);
	return () => {
		close();
		input.removeEventListener('input', show);
		input.removeEventListener('keydown', onKey);
		input.removeEventListener('focus', onFocus);
		input.removeEventListener('blur', close);
	};
}

// ---------------------------------------------------------------- how blocks are written (for the AI plugin)

/** The name of the extension the app registers for the block types that are on: `context.extension<BlockGuide>(blockGuideExtension)`. */
export const blockGuideExtension = 'BlockGuide';

export interface BlockGuideEntry {
	/** `Math` */
	type: string;
	/** The title of the module that gives it. */
	module: string;
	content: ContentKind;
	/** The property the text after the colon sets (`Code` → `Language`). */
	argument?: string;
	/** The symbols that open it instead of `Type:`, as set now. */
	aliasList: readonly string[];
	/** The module's own words on how to write it (`BlockTypeDefinition.guide`). */
	guide?: string;
	/** Its templates' OI text, as examples for a type without a guide. */
	exampleList: readonly string[];
}

export interface BlockGuide {
	/** Every block type whose module is on and that is written by hand, with its guide loaded. */
	list(): Promise<readonly BlockGuideEntry[]>;
}

// ---------------------------------------------------------------- the note on screen (for plugins that write into it)

/** The name of the extension the app registers for the note on screen: `context.extension<NoteEditor>(noteEditorExtension)`. */
export const noteEditorExtension = 'NoteEditor';

/** Text: characters highlighted in a block's editor. Block: a selected block, with what it holds. Note: the whole note. */
export type NoteScope = 'Text' | 'Block' | 'Note';

/** The note on screen and what is selected in it, as it was when captured; `apply` writes into that place. */
export interface NoteTarget {
	/** The note's name (its file's, without `.oi`). */
	name: string;
	/** The note's blocks as OI text, without the app's `---` header. */
	text: string;
	scope: NoteScope;
	/** The highlighted text, or the selected block's OI text; '' for the whole note. */
	selection: string;
	/** The type of the block the selection is in. */
	type?: string;
	/**
	 * Writes OI text as one undo step. Replace: in place of the selection (of every block, for the whole
	 * note). After: under the selection's block (for the whole note: under the block being written in,
	 * else at the end). False when it can't (the note was closed, the block is gone or has changed).
	 */
	apply(source: string, where: 'Replace' | 'After'): boolean;
	/** The same place, with the whole note as the scope. */
	whole(): NoteTarget;
}

export interface NoteEditor {
	/** The note on screen and its selection now; undefined when no note is shown. */
	capture(): NoteTarget | undefined;
	/** Draws OI text in `element` as the note would show it (read-only, with the modules that are on). */
	preview(element: HTMLElement): { update(source: string): void; destroy(): void };
}

export * from './caret';

// ---------------------------------------------------------------- the AI reading a picture, for a module (Ink's Convert)

/** The name of the extension the AI plugin registers to read pictures: `context.extension<AiReader>(aiReaderExtension)`. */
export const aiReaderExtension = 'AI.Read';

export interface AiReader {
	/** Whether an AI is connected (Setting → AI). */
	connected(): boolean;
	/** What reads it, as shown to you: the provider and the model chosen for it (`Anthropic (Claude) · claude-haiku-5-5`); undefined when none is connected. */
	model?(): string | undefined;
	/** A menu at a point on screen to choose that model (apart from the chat's); `done` once another is chosen. */
	chooseModel?(at: { x: number; y: number }, done: () => void): void;
	/**
	 * Sends a picture (PNG) with a request to the AI you connected, and gives its answer as OI text, written as the
	 * blocks it knows are (the guides of the modules that are on). Throws when it can't (no AI, a refused key).
	 */
	read(picture: Blob, request: string, signal?: AbortSignal): Promise<string>;
}

// ---------------------------------------------------------------- the page itself, for a tool that works across blocks (Ink's pen)

/** The name of the extension the app registers for the page on screen: `context.extension<PageAccess>(pageExtension)`. */
export const pageExtension = 'Page';

/** The note on screen in the Edit view, for a tool that writes across its blocks and in the space around them. */
export interface PageView {
	/** The note's blocks (`.oi-note`, the RenderHost's root). */
	readonly noteElement: HTMLElement;
	/** The page around them: the note's head, its blocks, the space below; what scrolls is its scroll parent. */
	readonly pageElement: HTMLElement;
	readonly note: NoteModel;
	/** Lets go of what is being typed or picked (the pen starts writing). */
	release(): void;
	/** Picks a block, as a click on it does. */
	select(key: string): void;
	/**
	 * Types in a block where it is (its editor opens), the caret at a point on screen when given. False: it has no text of
	 * its own to open (a table's cells, the blocks in a column), so its own controls are to be used instead.
	 */
	edit(key: string, at?: { x: number; y: number }): boolean;
	/** Puts new blocks in the note after the one picked or typed in, or at its end. */
	insert(source: string): void;
	/** The block being typed in, if any. */
	editing(): string | undefined;
	/** Every template (what `/` offers) in a menu at a point on screen: `run` gets the source of the one picked. */
	pickTemplate(at: { x: number; y: number }, run: (source: string) => void): void;
	/** The block's own menu (right-click). */
	menu(key: string, at: { x: number; y: number }): void;
}

export interface PageAccess {
	/** The note on screen in the Edit view of the pane with the focus; undefined in the Source or Read view, or with no note. */
	current(): PageView | undefined;
	/** The note shown in the pane with the focus, in any view (what an export writes out); undefined with none. */
	shown(): { note: NoteModel; name: string; path: string | undefined } | undefined;
	/** Called when the page on screen changes (another note, view, or pane); returns the way to stop. */
	onChange(listener: () => void): () => void;
}

// ---------------------------------------------------------------- the vault's files, for a plugin that changes them (the AI)

/** The name of the extension the app registers for the open vault's files: `context.extension<VaultFile>(vaultFileExtension)`. */
export const vaultFileExtension = 'VaultFile';

/** The open vault when what is written there stays (a folder, notes in this browser); undefined with none, or with the guide (in memory). */
export function lastingVault(vault: VaultFile | undefined): VaultFile | undefined {
	return vault?.name() && vault.lasting?.() !== false ? vault : undefined;
}

export interface VaultFileEntry {
	path: string;
	kind: 'File' | 'Folder';
}

/** A change made to the vault, and the way back while the vault stays open. */
export interface VaultChange {
	/** Where the file is now (a move or a rename may give it another name). */
	path: string;
	undo(): Promise<void>;
}

/**
 * The open vault's files, read and changed as the app does it: a note that is open is changed in
 * its tab (one undo step there, its unsaved edits read), links follow a move, a delete goes to the
 * trash. Paths are from the vault's top; `.oi/` (the app's own folder) is reachable but never listed
 * unless asked.
 */
export interface VaultFile {
	/** The open vault's name, or undefined when none is open. */
	name(): string | undefined;
	/** Whether what is written stays: false for one kept only in memory (the welcome guide), so nothing of yours is kept there. */
	lasting?(): boolean;
	/** Every file and folder in `folder` and under it ('' = all); `.oi/` only when it is the folder asked for. */
	list(folder?: string): readonly VaultFileEntry[];
	has(path: string): boolean;
	/** A text file's text (a note's, unsaved edits included); undefined when there is no such file or it isn't text. */
	read(path: string): Promise<string | undefined>;
	/** Creates or replaces a text file. Missing folders are made. */
	write(path: string, text: string): Promise<VaultChange>;
	/** Saves a file of any kind (a PDF imported) in `folder` under a name not taken yet; gives the path it got. */
	addFile?(folder: string, name: string, data: Blob): Promise<string>;
	makeFolder(path: string): Promise<VaultChange>;
	/** Moves or renames a file or folder (the target is the new full path); `[[links]]` to it follow. */
	move(path: string, target: string): Promise<VaultChange>;
	/** To the trash (or, where there is none, deleted with a copy kept for undo). */
	trash(path: string): Promise<VaultChange>;
	/** Deletes a file or folder of the app's own folder (`.oi/`) for good: a plugin's own data, such as a chat. */
	remove?(path: string): Promise<void>;
	/** Notes whose text (or name, or tags with `tag:Name`) matches, with a line where. */
	search(query: string, limit?: number): readonly { path: string; line: string }[];
	/** Shows a note or file in a tab (in the background: a tab behind the one in front). */
	open(path: string, option?: { background?: boolean }): void;
	/**
	 * A picture of a note as the app draws it (PNG), without showing it, as *Save as picture* makes it; with
	 * `block`, of one block only: its type (`Plot`, `Plot 2` for the second) or words from it. Undefined when it
	 * can't (or no block matches).
	 */
	picture(path: string, block?: string): Promise<Blob | undefined>;
	/** The note on screen, or (with a page such as the chat in front) the note shown last. */
	currentPath(): string | undefined;
}

// ---------------------------------------------------------------- a page of a plugin's own in a tab (the AI's chat)

/** The name of the extension the app registers for plugin pages in tabs: `context.extension<PanelHost>(panelExtension)`. */
export const panelExtension = 'Panel';

/** What a panel's page can do to its tab. */
export interface PanelTab {
	/** The page moves on to another state (a new chat got its id): kept with the tab, for when the app opens again. */
	setState(state: string): void;
	setTitle(title: string): void;
	/** True while the tab is the one shown. */
	isShown(): boolean;
}

export interface PanelDefinition {
	/** `AI.Chat` */
	id: string;
	/** The tab's title before the page gives one. */
	title: string;
	/** Draws the page for a state (which chat) into `element`, which stays while the tab is open. */
	mount(element: HTMLElement, state: string, tab: PanelTab): { destroy(): void; shown?(): void };
}

export interface PanelHost {
	/** Adds a kind of page; returns its removal (its open tabs then say it is gone). */
	register(panel: PanelDefinition): () => void;
	/**
	 * Opens a page in a tab: the tab showing it already, or a new one (in the background: behind the
	 * tab in front). `beside`: in a pane beside the note (made when there is one pane), which takes the focus.
	 */
	open(id: string, state: string, option?: { title?: string; background?: boolean; beside?: boolean }): void;
	/** Shows a page of this kind that is open already (one in front of a pane first); false when none is. */
	show?(id: string): boolean;
	/** The page in the tab with the focus, when that tab shows one. */
	current?(): { id: string; state: string } | undefined;
	/** Called when another tab or pane comes to the front. */
	subscribe?(listener: () => void): () => void;
}

// ---------------------------------------------------------------- the app's commands, for a plugin that runs them (the AI)

/** The name of the extension the app registers for its commands: `context.extension<CommandAccess>(commandExtension)`. */
export const commandExtension = 'Command';

export interface CommandAccess {
	/** The commands the palette offers (not those of a context of their own, such as the drawing tool's). */
	list(): readonly { id: string; title: string; explain?: string }[];
	/** Runs one, as the palette would; false when there is no such command. */
	run(id: string, argument?: unknown): boolean;
}

// ---------------------------------------------------------------- a block that lives in another note (From)

/** Where a block with `From: "[[Note]]"` keeps its content: that note's model, the block's key there, and its path. */
export interface LinkedBlock {
	model: NoteModel;
	key: string;
	path: string;
}

/**
 * The block a `From` names: `[[Gym]]` (the first block of `type` there) or `[[Gym#Gym log]]` (the
 * one with that title). Undefined when the note or the block isn't there.
 */
export async function linkedBlock(context: RenderContext, from: string, type: string): Promise<LinkedBlock | undefined> {
	const match = /^\s*\[?\[?([^\]#|]+?)(?:#([^\]|]+))?\]?\]?\s*$/.exec(from);
	const index = context.extension<NoteIndex>(noteIndexExtension);
	if (!match || !index) return undefined;
	const here = index.pathOf(context.note);
	const path = index.resolve(match[1]!.trim(), here);
	if (!path || path === here) return undefined;
	const model = await index.modelOf(path);
	if (!model) return undefined;
	const title = match[2]?.trim().toLowerCase();
	const find = (list: readonly BlockNode[]): BlockNode | undefined => {
		for (const node of list) {
			const own = node.property.get('Title');
			if (node.type === type && (title ? typeof own === 'string' && own.trim().toLowerCase() === title : node.property.get('From') === undefined)) return node;
			const inner = find(node.childList);
			if (inner) return inner;
		}
		return undefined;
	};
	const node = find(model.document.itemList);
	return node ? { model, key: node.key, path } : undefined;
}

/** A linked block's properties, with the ones written on the reference itself on top (From left out). */
export function linkedProperty(own: PropertyMap, linked: PropertyMap): PropertyMap {
	const map: PropertyMap = new Map(linked);
	for (const [key, value] of own) if (key !== 'From') map.set(key, value);
	return map;
}
