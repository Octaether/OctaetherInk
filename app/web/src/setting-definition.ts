// The app's own settings (Setting → Editor, Appearance, Files), and the theme and its mode. Modules and
// plugins define theirs themselves (registry.settingList()).

import type { SettingDefinition } from '@octaether/core-sdk';

/** Where you moved the dock to, theme by theme (its dots dragged): `{Dock: Left}`. */
export const dockPlaceKey = 'OctaetherInk.DockPlace';

export const appSettingList: SettingDefinition[] = [
	{
		id: 'Editor.ClickToEdit',
		title: 'Click to edit',
		type: 'Choice',
		choiceList: ['SingleClick', 'DoubleClick', 'HotkeyOnly'],
		default: 'SingleClick',
		explain: 'How a block switches into editing. SingleClick edits right where you click. DoubleClick avoids accidental edits while reading or scrolling on a tablet. HotkeyOnly keeps notes still until you select a block and press Enter.',
	},
	{ id: 'Editor.LivePreview', title: 'Live preview', type: 'Toggle', default: true, explain: 'A paragraph you type in looks as it does on the page: bold words bold, links as links, {Math: …} drawn. The marks (**, [ ](…)) show when the cursor is in them. Off: the plain Markdown.' },
	{
		id: 'Editor.DateFormat',
		title: 'Dates',
		type: 'Choice',
		choiceList: ['Theme', 'Short', 'Long', 'DayMonth', 'ISO', 'US', 'DayFirst', 'Chinese'],
		default: 'Theme',
		explain: 'How a date shows wherever one is shown (a table’s cells): Short Nov 4, 2026; Long November 4, 2026; DayMonth 4 Nov 2026; ISO 2026-11-04; US 11/04/2026; DayFirst 04/11/2026; Chinese, in Chinese characters. Theme follows the theme (Type → Dates in its editor). A table column’s own Format comes first. It is always written 2026-11-04.',
	},
	{ id: 'Editor.EmptyBlock', title: 'Blocks start empty', type: 'Toggle', default: false, explain: 'A block picked from / comes without its example: a table without rows, a board with nothing on it. Off: with a short example to change.' },
	{ id: 'Editor.DefaultView', title: 'View for a note you open', type: 'Choice', choiceList: ['Edit', 'Read', 'Source'], default: 'Edit', explain: 'Edit: blocks turn into text where you click. Read: nothing changes by accident. Source: the whole note as text, like a code editor.' },
	{ id: 'Editor.SyncScroll', title: 'Scroll panes together', type: 'Toggle', default: true, explain: 'When two panes show the same note (its source beside it, say), scrolling one scrolls the other to the same place.' },
	{ id: 'Editor.ReadableWidth', title: 'Readable line length', type: 'Toggle', default: true, explain: 'Keeps lines about 750 px wide on a big screen. Off: text uses the whole window.' },
	{
		id: 'Editor.BlockHandle',
		title: 'Show the block handle',
		type: 'Toggle',
		default: false,
		explain: 'The ⋮⋮ handle (drag it, or click it for the block menu) and + beside the block under the mouse. Without it: hold Alt (Option on a Mac) and drag any block, Alt + the wheel for the block around it, right-click for the menu. On a touch screen, hold a block, then drag.',
	},
	{ id: 'Editor.BlockOutline', title: 'Outline the block being edited', type: 'Toggle', default: true, explain: 'A soft outline (and the block’s type) shows which block you’re editing, and a dashed one the block around it.' },
	{ id: 'Appearance.FontSize', title: 'Text size', type: 'Range', range: { min: 13, max: 22, step: 1, unit: 'px' }, default: '16px', explain: 'The size of the note’s text; math, chemistry, and diagrams grow with it.' },
	{ id: 'Appearance.AccentColor', title: 'Accent color', type: 'Color', default: '', explain: 'The color of links, buttons, outlines, and tags. Pick one or type a hex code; ↺ goes back to the theme’s own (Octaether gold).' },
	{ id: 'Appearance.BackgroundColor', title: 'Background color', type: 'Color', default: '', explain: 'Tints the whole app: the page, the sidebar and tabs, and the panels, in light and in dark. Pick any color; its hue is kept and its lightness set for each part, so text stays readable. ↺ goes back to the theme’s own.' },
	// which CSS snippets are on (drawn by Appearance → CSS snippets, not as a row of its own)
	{ id: 'Appearance.Snippet', title: 'CSS snippets that are on', type: 'Custom', default: null, explain: 'A list of the names of your CSS snippets that are on, e.g. [Exam, Wide]. They live in .oi/Snippet/<Name>.css (or on this device).' },
	{ id: 'Appearance.HoverHighlight', title: 'Highlight what the pointer is over', type: 'Toggle', default: true, explain: 'In the Edit view, the character (or the piece of an equation or drawing) under the pointer lights up, so you see where a click will land.' },
	{ id: 'Appearance.HoverColor', title: 'Hover highlight color', type: 'Color', default: '', explain: 'The color of that highlight, drawn see-through over the text. Default: the accent color.' },
	{ id: 'File.OpenLast', title: 'Reopen what was open', type: 'Toggle', default: true, explain: 'Opens the last vault (with its tabs) or file when the app starts. In a browser tab, a folder may need one click to allow access again.' },
	{ id: 'File.NewNoteLocation', title: 'Where a new note goes', type: 'Choice', choiceList: ['VaultRoot', 'CurrentFolder'], default: 'VaultRoot', explain: 'VaultRoot: the top of the vault. CurrentFolder: the folder of the note you are in.' },
	{
		id: 'File.DeleteTo',
		title: 'A deleted file goes to',
		type: 'Choice',
		choiceList: ['Trash', 'Permanent'],
		default: 'Trash',
		explain: 'Trash: the vault’s own trash, the .oi/Trash folder inside it (browsers can’t reach the computer’s recycle bin). Permanent: deleted, with no trash to restore from. Either way, the Undo button shown for a few seconds after a delete brings it back. Quick notes have no trash, and a blank Untitled note is always removed permanently.',
	},
	{ id: 'File.ConfirmDelete', title: 'Ask before deleting', type: 'Toggle', default: true, explain: 'Asks before a note or folder is deleted. Quick notes, kept in this browser, always ask.' },
	{ id: 'File.UpdateLink', title: 'Update links when renaming', type: 'Toggle', default: true, explain: 'Renaming a note rewrites the [[links]] to it in every other note.' },
	{ id: 'File.AttachmentFolder', title: 'Folder for pasted pictures', type: 'Text', default: 'Attachment', explain: 'A picture or video pasted or dropped on a note is saved in this folder of the vault, and an Image or Video block shows it. Empty: next to the note.' },
];

/**
 * The theme. The app owns this choice (Setting → Appearance, Switch theme); plugins and modules
 * only add themes, and its list follows every theme registered. `Theme.Active` is the ID vault
 * setting files already use.
 */
/** The theme a new install starts with. */
export const defaultThemeName = 'Folio';

export const themeSetting: SettingDefinition = {
	id: 'Theme.Active',
	title: 'Theme',
	type: 'Choice',
	choiceList: [defaultThemeName],
	default: defaultThemeName,
	scopeList: ['Profile', 'Vault', 'Device'],
	explain: 'How the app and every note look: where the ribbon, sidebar, and tabs sit, the shapes, fonts, and colors. Folio until you choose another (Classic with the Theme plugin off). The Theme plugin adds Folio, Desk, Dock, Notebook, and more, and themes you make or import; they all show here.',
};

export const modeSetting: SettingDefinition = {
	id: 'Theme.Mode',
	title: 'Light or dark',
	type: 'Choice',
	choiceList: ['System', 'Light', 'Dark'],
	default: 'System',
	scopeList: ['Profile', 'Vault', 'Device'],
	explain: 'System follows your device: light by day, dark when the device is dark. A theme with only one set of colors (Paper, HighContrast) keeps its own.',
};
