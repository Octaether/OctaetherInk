// Property module: a Property block holds a note's fields (tags, dates, numbers, checkboxes,
// lists) as rows you edit in place, like Obsidian's properties. The body is `Key: value` lines
// (YAML-like), so any tool can read it. A note's own `---` header is system metadata (Created,
// Id, Format), shown only in the Source view.
//
//   Property:
//   	Tag: [Organic, Mechanism]
//   	Due: 2026-10-05
//   	Done: False

import { type BlockTypeDefinition, type ModuleDefinition, installStyle, lazyCode, lazyRenderer } from '@octaether/core-sdk';
import { entryList, mergeBody, plainText } from './body';
import { addPropertyEvent } from './event';

export * from './body';

/** Drawn by view.ts, loaded with the first Property block. */
const viewCode = lazyCode(() => import('./view'));

/** Opens the "add property" form of the Property block in this frame (the app's Add property command). */
export function openPropertyForm(frame: HTMLElement | undefined): boolean {
	const view = frame?.querySelector('.oi-property');
	if (!view) return false;
	view.dispatchEvent(new CustomEvent(addPropertyEvent));
	return true;
}

/** The renderer, with view.ts here: its style once, a view for each block. */
function renderer(module: typeof import('./view')): Parameters<typeof lazyRenderer>[0] extends () => Promise<infer R> ? R : never {
	installStyle('property', module.propertyStyle);
	return {
		mount(frame, block, context) {
			const view = new module.PropertyView(frame, block, context);
			return {
				update(next, nextContext) {
					view.update(next, nextContext);
					return 'Done';
				},
				destroy() {
					view.destroy();
				},
			};
		},
	};
}

const propertyBlockType: BlockTypeDefinition = {
	name: 'Property',
	emptyName: true,
	content: 'Raw',
	guide: () => import('./guide').then((module) => module.propertyGuide),
	// `Property: Tag: [Chem]` would read oddly: the fields always go on their own lines
	inlineBody: false,
	// another Property block (or rows dragged out of one) let go on it: its rows join, a name already here keeps its value
	join: (body, dropped) => (dropped.type === 'Property' ? mergeBody(body, dropped.body) : undefined),
	render: lazyRenderer(
		() => viewCode.load().then(renderer),
		'',
		() => {
			const module = viewCode.now();
			return module && renderer(module);
		},
	),
	edit: { kind: 'Structured' },
	templateList: [
		{
			title: 'Property',
			icon: '☰',
			source: 'Property:',
			keywordList: ['tag', 'metadata', 'field', 'frontmatter', 'yaml', 'due', 'date'],
			explain: 'Tags, dates, checkboxes, and other fields, edited in place',
		},
	],
	plainText: (block) => entryList(block.body).map(([key, value]) => `${key} ${plainText(value)}`).join('\n'),
};

export const propertyModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Property',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.2.0',
	title: 'Property',
	explain:
		'A Property block holds the fields of a note (tags, dates, numbers, checkboxes, lists) as rows you edit in place, like Obsidian’s properties. It is written as plain Key: value lines, the basic types of YAML, so other tools can read it. Add one with + Add property under the title, /property, or Ctrl+;.',
	blockTypeList: [propertyBlockType],
	settingList: [
		{ id: 'Property.ShowType', title: 'Show the type icon', type: 'Toggle', default: true, explain: 'An icon before each name shows its type (text, list, number, checkbox, date). Click it to change the type, drag it to reorder.' },
		{ id: 'Property.TagHash', title: 'Show # on tags', type: 'Toggle', default: false, explain: 'Writes the tags in a Tag property as #Tag, like tags in text.' },
	],
};
