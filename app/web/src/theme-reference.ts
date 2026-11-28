// What the AI's Theme guide can't know by heart, made from the app as it is: every kind of block's theme
// tokens (the modules that are on), and the ids a theme orders (the status bar's items, the ribbon's and the
// view header's buttons). A module added later, or a third party's, shows here with no change to the guide.

import type { Registry } from '@octaether/core-render';

export interface ReferenceItem {
	id: string;
	title: string;
}

/** What a block token takes when it isn't a color. */
function valueNote(token: string): string {
	if (/\.Gradient$/.test(token)) return 'a CSS linear-gradient(…) of colors and places, or var(--oi-color-gradient)';
	if (/Radius$/.test(token)) return 'a length, or a kind of corner: var(--oi-radius-control)';
	return '';
}

const itemText = (list: readonly ReferenceItem[]): string => list.map((item) => `${item.id} (${item.title})`).join(', ');

/** The reference as text, for read_skill Theme. */
export function themeReferenceText(registry: Registry, statusList: readonly ReferenceItem[], ribbonList: readonly ReferenceItem[], headerList: readonly ReferenceItem[]): string {
	const blockList = [...registry.tokenBlockList()]
		.sort((left, right) => left.name.localeCompare(right.name))
		.map(
			(blockType) =>
				`- ${blockType.name}: ${Object.entries(blockType.token ?? {})
					.map(([token, entry]) => {
						const note = [entry.title, valueNote(token)].filter(Boolean).join('; ');
						return note ? `${token} (${note})` : token;
					})
					.join(', ')}`,
		);
	return [
		'### Each kind of block’s tokens (under Module:, inside Light: and Dark: for colors that differ by mode)',
		...blockList,
		'',
		'### Status: the status bar’s items, left to right (a list of ids)',
		itemText(statusList),
		'',
		'### RibbonButton: the ribbon’s buttons by command, in order (Setting and the guide always stay)',
		itemText(ribbonList),
		'',
		'### HeaderButton: the view header’s buttons, in order',
		itemText(headerList),
	].join('\n');
}
