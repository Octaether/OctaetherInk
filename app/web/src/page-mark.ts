// Markers a theme's CSS reads (Hook 1, see README "Theme CSS"): on a note's page, its tags, folder, and
// simple properties; on the page's root, which modules and plugins are on. They change only how things
// look: nothing here is read back.

import { type PropertyMap, sectionToMap } from '@octaether/core-format';
import type { Change, NoteModel } from '@octaether/core-model';
import { type Registry, markProperty } from '@octaether/core-render';
import { entryList } from '@octaether/module-property';
import { propertyBlockOf, systemKeySet } from './note-head';

/** A note's own properties: its header's (the app's keys aside), then its first Property block's over them. */
function notePropertyOf(model: NoteModel): PropertyMap {
	const property: PropertyMap = new Map();
	if (model.document.front) for (const [key, value] of sectionToMap(model.document.front)) if (!systemKeySet.has(key)) property.set(key, value);
	const block = propertyBlockOf(model);
	if (block) for (const [key, value] of entryList(block.body)) property.set(key, value);
	return property;
}

/**
 * Marks a page with the note it shows: `data-oi-tag="Exam Biology"` (each tag, spaces as `-`, so
 * `[data-oi-tag~="Exam"]` finds one), `data-oi-folder="Class/Chemistry"`, and `data-oi-property-*`.
 */
export function markPage(page: HTMLElement, model: NoteModel | undefined, path: string | undefined): void {
	const property = model ? notePropertyOf(model) : new Map();
	markProperty(page, property);
	const tag = property.get('Tag');
	const tagList = (Array.isArray(tag) ? tag : typeof tag === 'string' ? [tag] : []).map((item) => String(item).trim().replace(/\s+/g, '-')).filter(Boolean);
	if (tagList.length) page.dataset.oiTag = tagList.join(' ');
	else delete page.dataset.oiTag;
	const folder = path && path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : path !== undefined ? '' : undefined;
	if (folder !== undefined && model) page.dataset.oiFolder = folder;
	else delete page.dataset.oiFolder;
}

/** Whether a change can change the page's markers: the header, a block added or gone, the Property block. */
export function pageMarkChanged(change: Change, model: NoteModel): boolean {
	if (change.notePropertyChanged || change.structure) return true;
	const block = propertyBlockOf(model);
	return block !== undefined && change.changedKeySet.has(block.key);
}

/** The modules and plugins that are on, on the page's root: `:root[data-oi-on~="Calendar"] …` holds only while it is. */
export function markEnabled(registry: Registry): void {
	const nameList = registry
		.definitionList()
		.filter((definition) => registry.isEnabled(definition.name))
		.map((definition) => definition.name.replace(/\s+/g, '-'));
	document.documentElement.dataset.oiOn = nameList.join(' ');
}
