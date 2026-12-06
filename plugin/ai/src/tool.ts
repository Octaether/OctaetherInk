// What the AI can do in the vault, as Claude Code or Copilot can in a project: look (list, read,
// search, see a note drawn, read a module's guide), and change (write, edit, move, delete, make
// folders, remember, run a command). A change is first prepared, so it can be shown (with its diff)
// and asked about before it is made, as the mode says; every change made can be undone.

import { withNoteHeader } from '@octaether/core-format';
import { type BlockGuide, type CommandAccess, type LookAccess, type NoteIndex, type SettingAccess, type ThemeLibrary, type VaultChange, type VaultFile, t, tr } from '@octaether/core-sdk';
import { blobOf } from './picture';

/** Read: looks or shows, never changes a file. Change: changes the vault or the app, asked about in Manual mode, refused in Plan mode. */
export type ToolKind = 'Read' | 'Change';

export interface ToolDefinition {
	name: string;
	description: string;
	kind: ToolKind;
	schema: { type: 'object'; properties: Record<string, { type: string; description: string }>; required: string[]; additionalProperties: false };
	/** Its answer is a picture, which only Claude reads in a tool result. */
	picture?: boolean;
}

const string = (description: string): { type: string; description: string } => ({ type: 'string', description });
const schema = (properties: ToolDefinition['schema']['properties'], required: string[] = Object.keys(properties)): ToolDefinition['schema'] => ({ type: 'object', properties, required, additionalProperties: false });

export const memoryPath = '.oi/AI/Memory.oi';

export const toolList: readonly ToolDefinition[] = [
	{ name: 'list_files', kind: 'Read', description: 'Lists the files and folders of the vault (or of one folder in it), one path per line; folders end with /.', schema: schema({ folder: string('A folder of the vault; empty for the whole vault.') }, []) },
	{ name: 'read_file', kind: 'Read', description: 'Reads a text file of the vault: a note (.oi, as OI text), or .md, .txt, .csv and similar. A note that is open includes its unsaved edits.', schema: schema({ path: string('The path from the top of the vault, e.g. Chemistry/SN2.oi') }) },
	{ name: 'search_notes', kind: 'Read', description: 'Finds the notes whose text matches the words (or, with tag:Name, that have a tag), with a line from each.', schema: schema({ query: string('Words to find, or tag:Name') }) },
	{ name: 'read_skill', kind: 'Read', description: 'Reads how to write a block type of a module (its syntax, settings, and examples). Read the skill of a type before writing blocks of it. Also Theme (every token a theme sets), ThemeCss, CodeLanguage, and Hotkey (keys and macros).', schema: schema({ type: string('The block type, e.g. Table, Plot, Chem, Calendar; or Theme, ThemeCss, CodeLanguage, Hotkey') }) },
	{ name: 'view_note', kind: 'Read', picture: true, description: 'Shows a note as the app draws it, as a picture (as Save as picture makes it): to check how blocks look. The whole note is made small when it is long, so to check one block (a plot, a table, a structure) give block.', schema: schema({ path: string('The note’s path'), block: string('Optional: one block only, by its type (Plot, or Plot 2 for the second) or by words from it') }, ['path']) },
	{ name: 'view_app', kind: 'Read', picture: true, description: 'Shows the whole app window as it is now, as a picture: the ribbon, the sidebar, the tabs, the page, menus that are open. To check how a theme or CSS looks everywhere, not only in a note. Off unless the user turned it on (Setting → Plugin → AI → Let the AI see the app); when it is off, say so and where to turn it on.', schema: schema({}) },
	{ name: 'list_commands', kind: 'Read', description: 'Lists the app’s commands (the buttons and menu items of the command palette), one “id: title” per line.', schema: schema({}, []) },
	{ name: 'open_note', kind: 'Read', description: 'Opens a note or file for the user, in a tab behind this one.', schema: schema({ path: string('The path of the note or file') }) },
	{ name: 'write_file', kind: 'Change', description: 'Creates a file, or replaces the whole text of one. For a small change to a long note, edit_file is better. A new note gets the app’s header (Created, Id, Format) on top; write a --- header yourself only for its own fields (Theme, Layout). A theme file goes in .oi/Theme/<Name>.oi (read_skill Theme), a CSS snippet in .oi/Snippet/<Name>.css (read_skill ThemeCss), a code language in .oi/CodeLanguage/<Name>.oi (read_skill CodeLanguage), the keys and macros in .oi/Hotkey.oi (read_skill Hotkey).', schema: schema({ path: string('The path, e.g. Chemistry/SN2.oi; missing folders are made'), content: string('The whole text of the file (a note: OI text)') }) },
	{ name: 'edit_file', kind: 'Change', description: 'Replaces one piece of text in a file with another. old_text must be found exactly once (include enough of the lines around it).', schema: schema({ path: string('The file’s path'), old_text: string('The exact text to replace, as it is in the file'), new_text: string('What goes in its place') }) },
	{ name: 'move_file', kind: 'Change', description: 'Moves or renames a file or folder; [[links]] to it follow.', schema: schema({ path: string('Where it is'), to: string('Its new full path') }) },
	{ name: 'delete_file', kind: 'Change', description: 'Moves a file or folder to the vault’s trash.', schema: schema({ path: string('The path') }) },
	{ name: 'create_folder', kind: 'Change', description: 'Makes a folder.', schema: schema({ path: string('The folder’s path') }) },
	{ name: 'remember', kind: 'Change', description: 'Adds a line to your memory for this vault (read before every conversation): a preference of the user, a fact about the vault, a way of working. Keep it short.', schema: schema({ text: string('What to remember, in one or two sentences') }) },
	{ name: 'list_settings', kind: 'Read', description: 'Lists the app’s settings: id, kind, choices, what it is now, and what it does. The theme (Theme.Active), light or dark (Theme.Mode), the accent and background colors, text size, and every module’s.', schema: schema({ filter: string('Words to keep only matching settings, e.g. Theme, Appearance, Code') }, []) },
	{ name: 'set_setting', kind: 'Change', description: 'Changes one of the app’s settings (see list_settings), as Setting does. An empty value puts it back to its default.', schema: schema({ id: string('The setting’s id, e.g. Theme.Active'), value: string('Its new value: one of its choices, True or False, a number, a color as #rrggbb, or empty for the default') }, ['id']) },
	{ name: 'save_image', kind: 'Change', description: 'Saves a picture you made in this chat (named “Picture 1.png” and so on) as a file of the vault, to show in a note with an Image block (Image: <path>).', schema: schema({ image: string('The picture’s name, e.g. Picture 1.png'), path: string('Where to save it in the vault, e.g. Attachment/Cell.png') }) },
	{ name: 'run_command', kind: 'Change', description: 'Runs one of the app’s commands (see list_commands), as a click on its button would.', schema: schema({ id: string('The command’s id, e.g. View.Read'), argument: string('Its argument, if it takes one') }, ['id']) },
];

export const toolByName = new Map(toolList.map((tool) => [tool.name, tool]));

export interface ToolOutput {
	text: string;
	/** A PNG, base64. */
	picture?: string;
	isError?: boolean;
}

/** What a change will do, for the card that shows (and asks about) it. */
export interface ChangePreview {
	title: string;
	path?: string;
	/** The file's text before and after, for a diff. */
	before?: string;
	after?: string;
	/** A picture that would be sent (PNG, base64), shown as it is. */
	picture?: string;
}

export type PreparedTool =
	| { kind: 'Read'; title: string; run(): Promise<ToolOutput> }
	/** A look that sends something you may not want sent (a picture of the window): shown first, and asked in Manual mode. */
	| { kind: 'Show'; title: string; preview: ChangePreview; run(): Promise<ToolOutput> }
	| { kind: 'Change'; title: string; preview: ChangePreview; apply(): Promise<{ output: ToolOutput; change?: VaultChange }> }
	| { kind: 'Error'; title: string; output: ToolOutput };

export interface ToolHost {
	vault: VaultFile | undefined;
	command: CommandAccess | undefined;
	guide: BlockGuide | undefined;
	setting?: SettingAccess | undefined;
	theme?: ThemeLibrary | undefined;
	noteIndex?: NoteIndex | undefined;
	/** The app's look beyond themes: checking CSS and language files, the names CSS may use, a picture of the window. */
	look?: LookAccess | undefined;
	/** A picture made in this chat, by its name (`Picture 1.png`). */
	picture?(name: string): Promise<{ mediaType: string; data: string } | undefined>;
}

/** The theme folder: a place in `.oi/` the AI may write (a theme it designs). */
const themeFilePattern = /^\.oi\/Theme\/[A-Z][A-Za-z0-9]*\.oi$/;
/** Your CSS snippets (`.oi/Snippet/<Name>.css`) and code languages (`.oi/CodeLanguage/<Name>.oi`): the other places it may write. */
const snippetFilePattern = /^\.oi\/Snippet\/[^/\\:*?"<>|]+\.css$/;
const languageFilePattern = /^\.oi\/CodeLanguage\/[A-Z][A-Za-z0-9]*\.oi$/;
/** The vault's keys and macros. */
const hotkeyFilePath = '.oi/Hotkey.oi';

/** How a theme's own CSS and your snippets are written, for read_skill ThemeCss (the names come from the app). */
export function themeCssGuide(hookText: string): string {
	return `## Theme CSS
Themes are settings first: colors, fonts, corners, layouts (read_skill Theme). Use CSS only for what they can't do. CSS goes in two places:
- A theme's own: a CSS: section, last in its file, on tab-indented lines. It is drawn over the app's, and a copy of a theme gets its base's CSS first.
- A snippet of the user's: .oi/Snippet/<Name>.css, over every theme. Turn it on with set_setting Appearance.Snippet, a list of the snippets that are on.

Rules the app keeps (the CSS filter):
- Nothing may load from outside: url() only with data: pictures and fonts; no @import. Such parts are taken out, and you are told.
- Styles come in layers, each over the one before: the app, the blocks, the theme layouts, a theme's CSS, snippets. So a plain selector is enough; avoid !important (an app rule that has it can't be beaten).
- A block's own settings in a note (Text {Color: Accent}) win over any CSS.
- Name only what is listed below (Hook 1): other class names can change in any version.
- Use the theme's variables (var(--oi-color-accent), var(--oi-font-body), var(--oi-radius-card)), so the user's color pickers still work.
- A theme's options (Option: {Name: {Title, Kind: Toggle|Choice|Length|Color|Number|Picture, Default}}) are on the page for its CSS as --oi-option-<name> and, for Toggle and Choice, data-oi-option-<name> on :root.
- If something looks wrong, Ctrl+Shift+Alt+S turns all of it off (safe mode).

${hookText}

<example>
/* notes tagged #Exam: a red rule above the page, headings numbered */
[data-oi-part="Page"][data-oi-tag~="Exam"] { border-top: 3px solid var(--oi-color-danger); }
[data-oi-part="Page"][data-oi-tag~="Exam"] .oi-text { counter-reset: h2; }
[data-oi-part="Page"][data-oi-tag~="Exam"] .oi-text h2::before { counter-increment: h2; content: counter(h2) ". "; }
</example>`;
}

/** How a code language is written, for read_skill CodeLanguage. */
export const languageGuide = `## CodeLanguage
A code language of the user's (how code blocks in a language the app doesn't color are colored): a file .oi/CodeLanguage/<Name>.oi (Name in PascalCase). Code blocks in it (Code: Kotlin, or an alias after \`\`\`) color its keywords, types, built-in names, comments, and strings. Lists of words only, no patterns.

<example>
Kind: CodeLanguage
Name: Kotlin
Format: Oi 1
Alias: [kt, kts]
Keyword: [fun, val, var, when, object, class, if, else, return]
Type: [Int, String, Boolean]
Builtin: [println, listOf]
LineComment: ["//"]
BlockComment: ["/*", "*/"]
String: ['"', "'"]
TripleQuote: True
</example>

Also Backtick: True (\`text\` is a string, as in JavaScript and Go), CaseInsensitive: True (keywords in any case, as in SQL). Aliases are what blocks may write after Code: or \`\`\` (kt), in any case.

A theme can color some languages its own way with a rule: Code.Kotlin.Language lists the names it covers, as blocks write them after Code: ("Kotlin, kotlin, kt"; case-sensitive), then Code.Kotlin.Keyword, Code.Kotlin.Background, Code.Kotlin.Font (and Code.Kotlin.Font.Chinese) in its Module section, each falling back to Code.Keyword and the rest. A rule with no Language list covers only its own name.`;

/**
 * How a theme file is written, for read_skill Theme: what holds for every theme, then the reference the app
 * makes as it is (each kind of block's tokens, the status bar's items, the buttons), so nothing is left out.
 */
export function themeGuide(referenceText = ''): string {
	return `## Theme
A theme is a file .oi/Theme/<Name>.oi (Name in PascalCase). It is a whole design: where the app's parts sit, its start screen, buttons, shapes, fonts, text, colors in light and dark, a wallpaper and glass, and how every kind of block is drawn. After it is written, choose it with set_setting Theme.Active <Name>. Write only what differs from its Base.

Three reaches, the narrowest wins: the app's theme (Theme.Active); a note's page (Theme: <Name> in its --- header); one block and the blocks inside it (Theme: <Name> in its braces, e.g. Plot {Theme: Folio}:). To change one block without a theme, give it its own properties (Color, Background, Font, Border, Radius, Padding) or, for a plot, its lines' colors.

<example>
Kind: Theme
Name: Forest
Format: Oi 1
Base: Desk
Explain: Deep greens on warm paper

Layout:
	Ribbon: Left
	Sidebar: Float
	Tab: Pill
	Tree: Plain
	Page: Sheet
	Start: Sheet
Status: [App.Cursor, Text.WordCount, App.Save]
Font:
	Heading: "'Iowan Old Style', Georgia, serif"
	Chinese.Heading: "'Songti SC', 'STSong', 'Noto Serif SC', 'SimSun'"
Radius:
	Control: 8px
	Card: 14px
Heading:
	Weight: 650
	H1: {Size: 2.2em, Color: "#1f3d2e"}
Text:
	LineHeight: 1.7
List:
	Bullet: Dash
	Checkbox: Round
Link:
	Underline: Dotted
Space:
	Density: Roomy
Light:
	Color:
		Accent: #2f6b4f
		Chrome: #e3e9e0
		Page: #fbfcf8
		Card: #f1f4ee
		Gradient: "linear-gradient(to right, #d9e8c4 0%, #2f6b4f 100%)"
	Module:
		Plot.Color1: #2f6b4f
		Table.HeaderBackground: #e3e9e0
Dark:
	Color:
		Accent: #7cc39a
		Chrome: #0f1411
		Page: #18201b
		Card: #1f2a23
	Module:
		Plot.Color1: #7cc39a
Module:
	Plot.BarRadius: 2px
</example>

### The file
- Base: the theme it builds on (Classic, Folio, Desk, Dock, Notebook, Glass, Paper, HighContrast, or one of the user's); what it leaves out comes from there. Explain: one line about it. Mode: Light or Dark for a theme of one mode, with Color: at the top instead of Light: and Dark:.
- Any group below is a section (Text: with LineHeight: under it) or a dotted key under Module: (Text.LineHeight: 1.7); both write the same token. Colors that differ by mode go under Light: and Dark: (Color:, Module:, Shadow:, Wallpaper:).
- Layout: Ribbon (Left, Right, Top, Bottom, Dock, Hidden), Sidebar (Left, Right, Float, Overlay), Tab (Line, Underline, Pill, Section, Breadcrumb), Tree (Plain, Index, Notebook), Page (Flat, Sheet), Start, the start screen (Plain, Index, Sheet, Tile, Notebook), Bar, the side the Board's tools are at (Bottom, Top, Left, Right), DockSide, the side a Dock ribbon floats at (Bottom, Top, Left, Right).
- Status, RibbonButton, HeaderButton: lists of ids, in order (left out: not shown); the ids are listed at the end. Editor: the parts of the theme editor it shows ([Layout, Surface, Color, Type, Shape, Block, ThisTheme]).
- Option: controls of its own, shown in the editor's This theme part and read by its CSS: {Name: {Title, Kind: Toggle|Choice|Length|Color|Number|Picture, Default, Choice: [A, B], Min, Max, Explain}}; Title may be {en: …, zh-Hans: …}.
- CSS: last in the file, on tab-indented lines: for what tokens can't do (read_skill ThemeCss first).
- Tokens of a module that is off, ids of a plugin that is off: kept and ignored, never a problem.

### Color (under Light: and Dark:; #rrggbb, or var(--oi-color-accent) to follow another)
Page (the note's paper, the open tab), Chrome (ribbon, tab row, status bar, the desk around a Sheet), Sidebar, Card (Masonry, Board, and table cards), Background (menus, dialogs, Setting), Surface1 (fields, keys, quiet buttons), Surface2 (hover), Surface3 (the selected item), Text, TextMuted (hints, labels), Border, Accent (buttons, focus), AccentSoft (behind tags and what is on), Highlight (marked text, matches), Selection (selected text), Danger, Success, Warning (also Red, Green, Orange of the color menu), Link (links; the accent until set), Caret (the text cursor), Focus (the focus ring), Hover (what the pointer is over in the Edit view), TextShadow (with Glass.TextShadow), Gradient (the theme's gradient: a CSS linear-gradient(to right, …) of colors and places; plots' vector fields and surfaces are colored along it, through Plot.Gradient, and a theme's CSS can use var(--oi-color-gradient)). Keep text readable: dark on light in Light, light on dark in Dark.

### Font, size, and text
- Font: Body, Heading, UI, Code, Math (CSS font lists in quotes; fonts on the device, or system stacks); Chinese.Body, Chinese.Heading, Chinese.UI, Chinese.Code: what Chinese characters take, a list led by the face that suits the theme: Hei 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC'; Song 'Songti SC', 'STSong', 'Noto Serif SC', 'SimSun'; Kai 'Kaiti SC', 'STKaiti', 'KaiTi'; also 'DengXian', 'Source Han Sans SC', 'Source Han Serif SC', 'Yuanti SC', 'LXGW WenKai'. A font file is brought in from the editor (Type → Import a font file), not written by you.
- Size: Body (the note's text, 13px to 22px), PageWidth (the text column, e.g. 720px), Sidebar (its width, e.g. 260px).
- Heading: Weight (400 to 800), Case (none or uppercase), Rule (a line under headings: 0px, 1px, 1.5px, 3px), Spacing (letters, e.g. -0.012em); each level its own: H1 to H6, each {Size: 2em, Weight: 700, Color: "#…"}.
- Text: LineHeight (1 to 3, e.g. 1.6), ParagraphSpace (between blocks, e.g. 0.75em). Title: Size (the note's name, e.g. 2.2em), Align (Start, Center).
- Link: Underline (Solid, Dotted, Hover, None). List: Checkbox (Square, Round, Check), Bullet (Dot, Dash, Square, Arrow), Number (Decimal, Alpha, Roman). Quote: Style (Bar, Fill, Card). Callout: Style (Fill, Bar, Card). Tag: Style (Fill, Outline, Text). Divider: Style (Line, Dotted, Ornament, Space).
- Hover: Style (Character lights the letter under the pointer, Caret draws a bar where a click puts the cursor, None).
- Math (under Module:): where the limits of big operators go, Above (over and under the symbol) or Side: Math.LimitBlock (∑ ∏ lim in a block, Above by default), Math.LimitInline (in a sentence, Side), Math.IntegralBlock and Math.IntegralInline (∫ ∮, Side). Plot.PointShape: Round or Square (a plot's points, and their dot in its list).

### Shape and frame
- Radius (corners, in px; 999px is round): Inline (inline code, keys, plot dots), Control (buttons, fields, tabs, bar ends), Highlight (the outline around a pointed block, a picked row), Block (code, tables, plots, pictures), Card (Masonry and Board cards, chat messages), Menu (menus, pop-ups), Window (Setting, dialogs, a floating sidebar, Desk's page), Tag (tags, chips, switches). A block's Radius can name one (Radius: Card).
- Shadow: Page (a CSS shadow, or none; per mode under Light:/Dark:).
- Space: Density (Normal, Compact, Roomy: the file tree's rows, the tabs). Icon: Size (16px to 22px), Stroke (its line, 1.25 to 2). Scrollbar: Style (Normal, Thin, Hidden). Motion: Normal, Less, None.

### Wallpaper and glass
Wallpaper: Gradient (per mode under Light:/Dark:: a CSS gradient of colors, or a color; none for no wallpaper; a picture comes from the editor, Setting → Appearance → Surface). Glass: Frame (ribbon, tab row, status bar), Sidebar, Page, Card, Block (callouts, code, plots): how opaque, 100% solid, e.g. 40% shows the wallpaper; FrameBlur, SidebarBlur, PageBlur, CardBlur, BlockBlur (each part's frost, e.g. 12px; 0px none); Blur (the wallpaper's own); TextShadow (e.g. 4px; 0px none); Style: Frosted or Liquid (floating parts bend what is behind them at their edges; Chrome and Edge), with Depth and Lift (0% to 100%).

### Code, per language
A rule colors code blocks of some languages their own way: Code.Python.Language lists the names it covers as blocks write them ("Python, python, py"; case-sensitive), then Code.Python.Keyword, String, Comment, Number, Function, Type, Operator, Punctuation, Text, Background, Border, Label, and Code.Python.Font with Code.Python.Font.Chinese, each falling back to the Code token of all (in Module:, under Light:/Dark: for colors).

${referenceText.trim()}`;
}

/** Keys and macros (`.oi/Hotkey.oi`), for read_skill Hotkey. */
export const hotkeyGuide = `## Hotkey
The vault's keys and macros are one file, .oi/Hotkey.oi; it replaces what Setting → Hotkey shows, so read it first (read_file) and keep what is there. Commands are by id (list_commands). A Binding gives a command its keys (several Bindings for several keys); a command with no Binding keeps its default keys, and {Command: X, Key: ""} takes them away. Keys: Mod (Ctrl, or ⌘ on a Mac), Ctrl, Alt, Shift, then a key (A, 1, F2, ArrowUp, Space, Enter); two chords in a row are written "Mod+K Mod+S". A browser keeps a few for itself (Mod+N, Mod+T, Mod+W).
A Macro is a command of the user's own: Id (Macro.<Name>), Title, and its Step list, each {Command, Argument}; it shows in the command palette and takes keys like any command. Steps such as Setting.Toggle (Argument: a setting's id), Theme.Switch (a theme's name), View.Set (Edit, Read, Source), AI.Ask (a request); any command of list_commands.

<example>
Kind: Hotkey
Format: Oi 1
Binding:
	- {Command: Graph.Open, Key: Mod+G}
	- {Command: Macro.LectureMode, Key: Mod+Alt+L}
Macro:
	- {Id: Macro.LectureMode, Title: Lecture mode, Step: [{Command: Setting.Toggle, Argument: Code.LineNumber}, {Command: View.Set, Argument: Read}]}
</example>`;

const textLimit = 120_000;

function stringOf(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

/** A path the AI may change: inside the vault, not the app's own folder (memory has its own tool). */
export function pathProblem(path: string): string | undefined {
	const clean = path.trim();
	if (clean === '' || clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split('/').some((part) => part === '..' || part === '.' || part === '')) return tr`“${path}” is not a path inside the vault.`;
	if ((clean === '.oi' || clean.startsWith('.oi/')) && !themeFilePattern.test(clean) && !snippetFilePattern.test(clean) && !languageFilePattern.test(clean) && clean !== hotkeyFilePath)
		return t('The app’s own folder (.oi) is not changed with files (a theme in .oi/Theme/, a CSS snippet in .oi/Snippet/, a code language in .oi/CodeLanguage/, and the keys in .oi/Hotkey.oi aside); memory has its own tool.');
	if (/[\\:*?"<>|]/.test(clean)) return tr`“${path}” has a character a file name can’t hold.`;
	return undefined;
}

const error = (title: string, text: string): PreparedTool => ({ kind: 'Error', title, output: { text, isError: true } });

/** A short line of what a call does, for its card. */
export function describe(name: string, input: Record<string, unknown>): string {
	const path = stringOf(input.path) ?? '';
	switch (name) {
		case 'list_files':
			return stringOf(input.folder) ? tr`Listed ${stringOf(input.folder)!}` : t('Listed the vault');
		case 'read_file':
			return tr`Read ${path}`;
		case 'search_notes':
			return tr`Searched the notes for “${stringOf(input.query) ?? ''}”`;
		case 'read_skill':
			return tr`Read how to write ${stringOf(input.type) ?? ''}`;
		case 'view_note':
			return tr`Looked at ${path}`;
		case 'view_app':
			return t('Looked at the app window');
		case 'list_commands':
			return t('Listed the app’s commands');
		case 'open_note':
			return tr`Opened ${path}`;
		case 'write_file':
			return tr`Write ${path}`;
		case 'edit_file':
			return tr`Edit ${path}`;
		case 'move_file':
			return tr`Move ${path} to ${stringOf(input.to) ?? ''}`;
		case 'delete_file':
			return tr`Delete ${path}`;
		case 'create_folder':
			return tr`Make the folder ${path}`;
		case 'remember':
			return tr`Remember: ${stringOf(input.text) ?? ''}`;
		case 'run_command':
			return tr`Run ${stringOf(input.id) ?? ''}`;
		case 'list_settings':
			return t('Listed the settings');
		case 'set_setting':
			return tr`Set ${stringOf(input.id) ?? ''} to ${stringOf(input.value) || t('its default')}`;
		case 'save_image':
			return tr`Save ${stringOf(input.image) ?? ''} as ${path}`;
		default:
			return name;
	}
}

/** Gets a call ready: what it reads, or what it would change (with the text before and after), or why it can't. */
export async function prepareTool(name: string, input: Record<string, unknown>, host: ToolHost): Promise<PreparedTool> {
	const title = describe(name, input);
	const tool = toolByName.get(name);
	if (!tool) return error(title, tr`There is no tool “${name}”.`);
	for (const key of tool.schema.required) if (typeof input[key] !== 'string') return error(title, tr`“${key}” is missing: the tool needs it as text.`);
	const vault = host.vault;
	const needVault = !['list_commands', 'run_command', 'read_skill', 'list_settings', 'set_setting'].includes(name);
	if (needVault && !vault?.name()) return error(title, t('No vault is open: open one to work with its files.'));
	const path = stringOf(input.path)?.trim() ?? '';
	switch (name) {
		case 'list_files': {
			const folder = (stringOf(input.folder) ?? '').replace(/^\/+|\/+$/g, '');
			const list = vault!.list(folder);
			return { kind: 'Read', title, run: async () => ({ text: list.length === 0 ? t('(nothing there)') : list.slice(0, 2000).map((entry) => (entry.kind === 'Folder' ? `${entry.path}/` : entry.path)).join('\n') }) };
		}
		case 'read_file':
			return {
				kind: 'Read',
				title,
				run: async () => {
					const text = await vault!.read(path);
					if (text === undefined) return { text: vault!.has(path) ? tr`“${path}” is not a text file.` : tr`There is no file “${path}”.`, isError: true };
					return { text: text.length > textLimit ? `${text.slice(0, textLimit)}\n…(${tr`cut here: the file has ${text.length} characters`})` : text };
				},
			};
		case 'search_notes': {
			const list = vault!.search(stringOf(input.query) ?? '');
			return { kind: 'Read', title, run: async () => ({ text: list.length === 0 ? t('No note matches.') : list.map((item) => `${item.path}: ${item.line}`).join('\n') }) };
		}
		case 'read_skill':
			return {
				kind: 'Read',
				title,
				run: async () => {
					const list = (await host.guide?.list()) ?? [];
					const wanted = (stringOf(input.type) ?? '').trim().toLowerCase();
					if (wanted === 'theme') return { text: themeGuide(host.look?.themeReferenceText() ?? '') };
					if (wanted === 'hotkey' || wanted === 'macro') return { text: hotkeyGuide };
					if (wanted === 'themecss' || wanted === 'css') return { text: themeCssGuide(host.look?.hookText() ?? '') };
					if (wanted === 'codelanguage') return { text: languageGuide };
					const entry = list.find((item) => item.type.toLowerCase() === wanted);
					if (!entry) return { text: tr`No block type “${stringOf(input.type) ?? ''}”. The types are: ${list.map((item) => item.type).join(', ')}.`, isError: true };
					const exampleList = entry.guide ? [] : entry.exampleList.filter((source) => source.trim() !== '').slice(0, 3);
					return { text: [`## ${entry.type}`, entry.guide ?? '', ...exampleList.map((source) => `<example>\n${source}\n</example>`)].filter(Boolean).join('\n\n') };
				},
			};
		case 'view_app': {
			// off unless you turned it on: the window shows file names, notes, menus, and goes to your AI provider
			if (host.setting?.get('AI.ViewApp') !== true) return error(title, t('Pictures of the app are off. Ask the user to turn on Setting → Plugin → AI → Let the AI see the app, if they want you to look; say that the picture shows everything in the window and goes to the AI provider.'));
			const blob = await host.look?.windowPicture();
			if (!blob) return error(title, t('Couldn’t draw the window.'));
			const bytes = new Uint8Array(await blob.arrayBuffer());
			let binary = '';
			for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
			const picture = btoa(binary);
			return { kind: 'Show', title, preview: { title: t('A picture of the app window'), picture }, run: async () => ({ text: t('The app window as it is now:'), picture }) };
		}
		case 'view_note':
			return {
				kind: 'Read',
				title,
				run: async () => {
					const block = stringOf(input.block)?.trim() || undefined;
					const blob = await vault!.picture(path, block);
					if (!blob) return { text: block ? tr`No block of “${path}” matches “${block}”: give its type (Plot, Plot 2) or words from it.` : tr`Couldn’t draw “${path}”.`, isError: true };
					const bytes = new Uint8Array(await blob.arrayBuffer());
					let binary = '';
					for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
					// a PNG's height (its header): a tall whole note reaches the model made small
					const height = bytes.length > 24 && bytes[12] === 0x49 && bytes[13] === 0x48 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(20) : 0;
					const tall = !block && height > 2000 ? ` ${tr`It is ${height} px tall, so its details are small: give block to look at one block.`}` : '';
					return { text: `${block ? tr`${block} in ${path}, as drawn:` : tr`${path} as drawn:`}${tall}`, picture: btoa(binary) };
				},
			};
		case 'list_commands': {
			const list = host.command?.list() ?? [];
			return { kind: 'Read', title, run: async () => ({ text: list.filter((item) => !item.id.startsWith('AI.')).map((item) => `${item.id}: ${item.title}${item.explain ? ` (${item.explain})` : ''}`).join('\n') }) };
		}
		case 'open_note':
			if (!vault!.has(path)) return error(title, tr`There is no file “${path}”.`);
			return {
				kind: 'Read',
				title,
				run: async () => {
					vault!.open(path, { background: true });
					return { text: tr`${path} is open in a tab.` };
				},
			};
		case 'write_file':
		case 'edit_file': {
			const problem = pathProblem(path);
			if (problem) return error(title, problem);
			if (vault!.list().some((entry) => entry.kind === 'Folder' && entry.path === path)) return error(title, tr`“${path}” is a folder.`);
			const before = vault!.has(path) ? await vault!.read(path) : undefined;
			if (vault!.has(path) && before === undefined) return error(title, tr`“${path}” is not a text file.`);
			let after: string;
			if (name === 'write_file') {
				after = stringOf(input.content) ?? '';
				// a new note has the header every note has (its fields of its own kept)
				if (before === undefined && path.endsWith('.oi') && !path.startsWith('.oi/')) after = withNoteHeader(after);
			}
			else {
				if (before === undefined) return error(title, tr`There is no file “${path}”.`);
				const oldText = stringOf(input.old_text) ?? '';
				const count = oldText === '' ? 0 : before.split(oldText).length - 1;
				if (count === 0) return error(title, tr`The text to replace isn’t in “${path}”. Read the file again and copy it exactly.`);
				if (count > 1) return error(title, tr`The text to replace is in “${path}” ${count} times. Include more of the lines around it.`);
				after = before.replace(oldText, () => stringOf(input.new_text) ?? '');
			}
			if (path.endsWith('.oi') && !after.endsWith('\n')) after += '\n';
			// a theme is checked before it is written, and shows in every list once it is
			// a snippet and a language file are checked before they are written: what the CSS filter would take out, a language's problems
			const snippetFile = snippetFilePattern.test(path);
			let snippetNote = '';
			if (snippetFile) {
				const removed = (await host.look?.checkCss(after)) ?? [];
				if (removed.length) snippetNote = ` ${tr`The CSS filter takes out: ${removed.join('; ')}. Nothing in a snippet may load from outside (data: pictures and fonts only).`}`;
			}
			if (languageFilePattern.test(path)) {
				const problemList = (await host.look?.checkCodeLanguage(after)) ?? [];
				if (problemList.length) return error(title, tr`That isn’t a code language file: ${problemList.join('; ')}`);
			}
			const hotkeyFile = path === hotkeyFilePath;
			if (hotkeyFile) {
				if (!host.look) return error(title, t('The keys can’t be checked here, so they aren’t written.'));
				const problemList = host.look.checkHotkey(after);
				if (problemList.length) return error(title, tr`That isn’t a hotkey file: ${problemList.join('; ')}`);
			}
			const themeFile = themeFilePattern.test(path);
			if (themeFile) {
				const parsed = host.theme?.parse(after);
				if (!host.theme) return error(title, t('Themes need the Theme plugin: turn it on in Setting → Plugin.'));
				if (!parsed?.theme) return error(title, tr`That isn’t a theme file: ${(parsed?.problemList ?? []).join('; ')}`);
				if (`.oi/Theme/${parsed.theme.name}.oi` !== path) return error(title, tr`The file of the theme ${parsed.theme.name} is .oi/Theme/${parsed.theme.name}.oi.`);
			}
			const own = after;
			return {
				kind: 'Change',
				title: before === undefined ? tr`Create ${path}` : title,
				preview: { title: before === undefined ? tr`Create ${path}` : title, path, before: before ?? '', after: own },
				apply: async () => {
					const change = await vault!.write(path, own);
					if (themeFile) {
						await host.theme?.reload();
						return { output: { text: tr`${before === undefined ? tr`Created ${path}.` : tr`Changed ${path}.`} Choose it with set_setting Theme.Active.` }, change: { path: change.path, undo: async () => (await change.undo(), await host.theme?.reload()) } };
					}
					if (hotkeyFile) {
						await host.look?.reloadHotkey();
						return { output: { text: before === undefined ? tr`Created ${path}.` : tr`Changed ${path}.` }, change: { path: change.path, undo: async () => (await change.undo(), await host.look?.reloadHotkey()) } };
					}
					if (snippetFile) {
						await host.look?.reloadSnippet();
						return { output: { text: `${before === undefined ? tr`Created ${path}.` : tr`Changed ${path}.`} ${t('Turn it on with set_setting Appearance.Snippet (a list of the snippets that are on).')}${snippetNote}` }, change: { path: change.path, undo: async () => (await change.undo(), await host.look?.reloadSnippet()) } };
					}
					return { output: { text: before === undefined ? tr`Created ${path}.` : tr`Changed ${path}.` }, change };
				},
			};
		}
		case 'move_file': {
			const target = (stringOf(input.to) ?? '').trim();
			const problem = pathProblem(path) ?? pathProblem(target);
			if (problem) return error(title, problem);
			if (!vault!.has(path)) return error(title, tr`There is no file “${path}”.`);
			if (vault!.has(target)) return error(title, tr`“${target}” exists already.`);
			return {
				kind: 'Change',
				title,
				preview: { title, path },
				apply: async () => {
					const change = await vault!.move(path, target);
					return { output: { text: tr`Moved ${path} to ${change.path}.` }, change };
				},
			};
		}
		case 'delete_file': {
			const problem = pathProblem(path);
			if (problem) return error(title, problem);
			if (!vault!.has(path)) return error(title, tr`There is no file “${path}”.`);
			const before = await vault!.read(path);
			return {
				kind: 'Change',
				title,
				preview: { title, path, ...(before !== undefined ? { before, after: '' } : {}) },
				apply: async () => {
					const change = await vault!.trash(path);
					return { output: { text: tr`${path} is in the trash.` }, change };
				},
			};
		}
		case 'create_folder': {
			const problem = pathProblem(path);
			if (problem) return error(title, problem);
			if (vault!.has(path)) return error(title, tr`“${path}” exists already.`);
			return {
				kind: 'Change',
				title,
				preview: { title, path },
				apply: async () => {
					const change = await vault!.makeFolder(path);
					return { output: { text: tr`Made the folder ${change.path}.` }, change };
				},
			};
		}
		case 'remember': {
			const text = (stringOf(input.text) ?? '').trim().replace(/\s*\n\s*/g, ' ');
			if (text === '') return error(title, t('There is nothing to remember.'));
			const before = (await vault!.read(memoryPath)) ?? `${t('# Memory')}\n\n${t('What the AI knows about this vault and how you like to work. It reads this before every conversation; edit it freely.')}\n`;
			const after = `${before.replace(/\s*$/, '')}\n\n- ${text}\n`;
			return {
				kind: 'Change',
				title,
				preview: { title, path: memoryPath, before, after },
				apply: async () => ({ output: { text: t('Remembered.') }, change: await vault!.write(memoryPath, after) }),
			};
		}
		case 'list_settings': {
			const access = host.setting;
			if (!access) return error(title, t('The settings can’t be reached here.'));
			const wordList = (stringOf(input.filter) ?? '').toLowerCase().split(/\s+/).filter(Boolean);
			const list = access.list().filter((item) => !item.id.startsWith('AI.') && wordList.every((word) => `${item.id} ${item.title}`.toLowerCase().includes(word)));
			return {
				kind: 'Read',
				title,
				run: async () => ({
					text:
						list.length === 0
							? t('No setting matches.')
							: list.map((item) => `${item.id} (${item.type}${item.choiceList ? `: ${item.choiceList.join(' | ')}` : ''}) = ${item.value === undefined || item.value === '' ? '(default)' : JSON.stringify(item.value)} — ${item.title}. ${item.explain}`).join('\n'),
				}),
			};
		}
		case 'set_setting': {
			const access = host.setting;
			const id = (stringOf(input.id) ?? '').trim();
			if (!access) return error(title, t('The settings can’t be reached here.'));
			const entry = access.list().find((item) => item.id === id);
			if (!entry) return error(title, tr`There is no setting “${id}”. list_settings lists them.`);
			if (id.startsWith('AI.')) return error(title, t('The AI’s own connection is yours to set, in Setting → AI.'));
			const value = stringOf(input.value)?.trim() ?? '';
			const before = access.get(id);
			return {
				kind: 'Change',
				title,
				preview: { title: tr`Set “${t(entry.title)}” to ${value || t('its default')}` },
				apply: async () => {
					const problem = access.set(id, value === '' ? undefined : value);
					if (problem) return { output: { text: problem, isError: true } };
					return { output: { text: tr`${id} is now ${JSON.stringify(access.get(id) ?? '(default)')}.` }, change: { path: '', undo: async () => void access.set(id, before) } };
				},
			};
		}
		case 'save_image': {
			const problem = pathProblem(path);
			if (problem) return error(title, problem);
			if (!/\.(png|jpe?g|gif|webp)$/i.test(path)) return error(title, t('A picture’s file name ends in .png, .jpg, .gif, or .webp.'));
			if (vault!.has(path)) return error(title, tr`“${path}” exists already.`);
			const picture = await host.picture?.(stringOf(input.image) ?? '');
			if (!picture) return error(title, tr`There is no picture “${stringOf(input.image) ?? ''}” in this chat.`);
			if (!host.noteIndex) return error(title, t('Files can’t be saved here.'));
			return {
				kind: 'Change',
				title,
				preview: { title, path },
				apply: async () => {
					await host.noteIndex!.writeFile(path, blobOf(picture.mediaType, picture.data));
					return { output: { text: tr`Saved ${path}. Show it in a note with “Image: ${path}”.` }, change: { path, undo: async () => void (await vault!.trash(path)) } };
				},
			};
		}
		case 'run_command': {
			const id = (stringOf(input.id) ?? '').trim();
			const known = host.command?.list().find((item) => item.id === id);
			if (!known || id.startsWith('AI.')) return error(title, tr`There is no command “${id}”. list_commands lists them.`);
			const argument = stringOf(input.argument);
			return {
				kind: 'Change',
				title: tr`Run “${t(known.title)}”`,
				preview: { title: tr`Run “${t(known.title)}”${argument ? ` (${argument})` : ''}` },
				apply: async () => {
					const ran = host.command!.run(id, argument);
					return { output: { text: ran ? tr`Ran ${id}.` : tr`${id} didn’t run.`, isError: !ran } };
				},
			};
		}
		default:
			return error(title, tr`There is no tool “${name}”.`);
	}
}

// ---------------------------------------------------------------- a diff of lines, for the cards

export interface DiffLine {
	kind: 'Same' | 'Add' | 'Remove' | 'Gap';
	text: string;
}

/** The lines that changed, with a little around them (longest common lines; a gap for what is left out). */
export function lineDiff(before: string, after: string, context = 2, limit = 80): DiffLine[] {
	const left = before === '' ? [] : before.replace(/\n$/, '').split('\n');
	const right = after === '' ? [] : after.replace(/\n$/, '').split('\n');
	let start = 0;
	while (start < left.length && start < right.length && left[start] === right[start]) start++;
	let endLeft = left.length;
	let endRight = right.length;
	while (endLeft > start && endRight > start && left[endLeft - 1] === right[endRight - 1]) {
		endLeft--;
		endRight--;
	}
	const middleLeft = left.slice(start, endLeft);
	const middleRight = right.slice(start, endRight);
	let middle: DiffLine[];
	if (middleLeft.length * middleRight.length > 250_000) {
		// too big to align: what went, then what came
		middle = [...middleLeft.map((text): DiffLine => ({ kind: 'Remove', text })), ...middleRight.map((text): DiffLine => ({ kind: 'Add', text }))];
	} else {
		const table = Array.from({ length: middleLeft.length + 1 }, () => new Uint32Array(middleRight.length + 1));
		for (let i = middleLeft.length - 1; i >= 0; i--) for (let j = middleRight.length - 1; j >= 0; j--) table[i]![j] = middleLeft[i] === middleRight[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
		middle = [];
		let i = 0;
		let j = 0;
		while (i < middleLeft.length || j < middleRight.length) {
			if (i < middleLeft.length && j < middleRight.length && middleLeft[i] === middleRight[j]) {
				middle.push({ kind: 'Same', text: middleLeft[i]! });
				i++;
				j++;
				// what went comes before what came, as diffs read
			} else if (i < middleLeft.length && (j >= middleRight.length || table[i + 1]![j]! >= table[i]![j + 1]!)) middle.push({ kind: 'Remove', text: middleLeft[i++]! });
			else middle.push({ kind: 'Add', text: middleRight[j++]! });
		}
	}
	const full: DiffLine[] = [...left.slice(Math.max(0, start - context), start).map((text): DiffLine => ({ kind: 'Same', text })), ...middle, ...left.slice(endLeft, endLeft + context).map((text): DiffLine => ({ kind: 'Same', text }))];
	if (start - context > 0) full.unshift({ kind: 'Gap', text: '' });
	if (endLeft + context < left.length) full.push({ kind: 'Gap', text: '' });
	// long unchanged runs inside fold up too
	const out: DiffLine[] = [];
	for (let at = 0; at < full.length; at++) {
		const line = full[at]!;
		if (line.kind === 'Same') {
			let end = at;
			while (end < full.length && full[end]!.kind === 'Same') end++;
			if (end - at > context * 2 + 1) {
				out.push(...full.slice(at, at + context), { kind: 'Gap', text: '' }, ...full.slice(end - context, end));
				at = end - 1;
				continue;
			}
		}
		out.push(line);
	}
	return out.length > limit ? [...out.slice(0, limit), { kind: 'Gap', text: '' }] : out;
}
