// Hook 1: the names a theme's own CSS and your snippets may use, kept from version to version. The
// app's parts are here; each block type lists its own (`hookList` in its definition). Anything not
// listed (other class names, the order of elements) can change in any version. The README's "Theme
// CSS" section, the AI's ThemeCss guide, and a browser test that every listed name is on the page
// all come from this list.

import type { Registry } from '@octaether/core-render';
import type { HookEntry } from '@octaether/core-sdk';

/** The version of the names below: a theme file says which it was written for (`Hook: 1`). */
export const hookVersion = 1;

export interface HookGroup {
	title: string;
	entryList: readonly HookEntry[];
}

/** The app's own parts and markers. */
export const appHookList: readonly HookGroup[] = [
	{
		title: 'The page as a whole',
		entryList: [
			{ selector: ':root[data-oi-theme="Folio"]', explain: 'The theme in use' },
			{ selector: ':root[data-oi-mode="Dark"]', explain: 'Light or Dark' },
			{ selector: ':root[data-oi-ribbon="Top"], [data-oi-sidebar], [data-oi-tab], [data-oi-tree], [data-oi-page], [data-oi-start]', explain: 'The theme’s layout, one marker per choice' },
			{ selector: ':root[data-oi-on~="Calendar"]', explain: 'A module or plugin that is on (rules for one that is off then do nothing)' },
			{ selector: 'var(--oi-color-accent), var(--oi-font-body), var(--oi-radius-card), …', explain: 'Every theme token as a variable: Color.Accent is --oi-color-accent' },
		],
	},
	{
		title: 'The app’s parts',
		entryList: [
			{ selector: '[data-oi-part="Ribbon"]', explain: 'The ribbon of buttons' },
			{ selector: '[data-oi-part="Sidebar"]', explain: 'The sidebar' },
			{ selector: '[data-oi-part="TreeRow"]', explain: 'A row of the file tree: [data-kind="Folder"], [data-depth="2"], [data-active], [data-path="Class/Exam.oi"]' },
			{ selector: '[data-oi-part="TabBar"]', explain: 'The row of tabs' },
			{ selector: '[data-oi-part="Tab"]', explain: 'A tab; [data-active] for the open one' },
			{ selector: '[data-oi-part="ViewHeader"]', explain: 'The bar above the note: back, forward, the title, the views' },
			{ selector: '[data-oi-part="View"]', explain: 'The scrolling area that holds the page (one per pane)' },
			{ selector: '[data-oi-part="Start"]', explain: 'The start screen' },
			{ selector: '[data-oi-part="Page"]', explain: 'A note’s page: [data-oi-tag~="Exam"], [data-oi-folder="Class"], [data-oi-property-status="Draft"]' },
			{ selector: '[data-oi-part="NoteHead"]', explain: 'The note’s title and its properties' },
			{ selector: '[data-oi-part="StatusBar"]', explain: 'The status bar' },
			{ selector: '[data-oi-part="Menu"]', explain: 'A menu' },
			{ selector: '[data-oi-part="Modal"]', explain: 'A dialog (Setting is .setting-modal)' },
			{ selector: '[data-command="Graph.Open"]', explain: 'A button, by the command it runs (a plugin’s too)' },
		],
	},
	{
		title: 'Every block',
		entryList: [
			{ selector: '[data-oi-block="Plot"]', explain: 'A block of a type, only while it draws (not when its module is off)' },
			{ selector: '[data-oi-module="Chem"]', explain: 'The module that draws it' },
			{ selector: '[data-oi-property-kind="Pie"]', explain: 'Its properties with a plain value (a word, a number, True), a list as words apart' },
			{ selector: '[data-oi-part="BlockOff"]', explain: 'A block whose module is off, shown as its text' },
			{ selector: '[data-oi-selected], [data-oi-editing]', explain: 'The block selected, and the one being edited' },
		],
	},
];

/** The app's groups, then each block type's that is on. */
export function hookList(registry: Registry): HookGroup[] {
	const list: HookGroup[] = [...appHookList];
	for (const definition of registry.definitionList()) {
		if (definition.kind !== 'Module' || !registry.isEnabled(definition.name)) continue;
		for (const blockType of definition.blockTypeList) if (blockType.hookList?.length) list.push({ title: `${blockType.name} blocks`, entryList: blockType.hookList });
	}
	return list;
}

/** The list as text: the AI's ThemeCss guide, and what the README's table is made from. */
export function hookText(registry: Registry): string {
	return hookList(registry)
		.map((group) => [`### ${group.title}`, ...group.entryList.map((entry) => `- \`${entry.selector}\`: ${entry.explain}`)].join('\n'))
		.join('\n\n');
}
