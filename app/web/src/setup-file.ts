// Your whole setup in one file, to move to another device or browser at once: settings (the modules' and
// plugins' too, with which are on), hotkeys and macros, the language, your themes and their order, CSS
// snippets, palettes and gradients. Never the AI key, drafts, or what only this window remembers.
// Importing shows what it brings first (each part can be left out), then the app starts again with it;
// the toast that follows takes it all back. A part for a module or plugin you don't have is kept as it
// is, and works once you add it. Loaded only when used.

import { t, tr } from '@octaether/core-sdk';
import { downloadBlob } from './file-system';
import { storage, storageKey } from './storage';
import { escapeHtml, openModal, toast } from './ui';

/** The parts of a setup, each where this device keeps it, in the order the import shows them. */
export const setupPartList = [
	{ key: storageKey.Setting, name: 'Setting', title: 'Settings, the modules’ and plugins’ too' },
	{ key: storageKey.Enabled, name: 'Enabled', title: 'Which modules and plugins are on' },
	{ key: storageKey.Hotkey, name: 'Hotkey', title: 'Hotkeys and macros' },
	{ key: 'OctaetherInk.Language', name: 'Language', title: 'Language' },
	{ key: 'OctaetherInk.Theme', name: 'Theme', title: 'Your themes' },
	{ key: 'OctaetherInk.ThemeOrder', name: 'ThemeOrder', title: 'The order of the themes' },
	{ key: 'OctaetherInk.Snippet', name: 'Snippet', title: 'CSS snippets kept on this device' },
	{ key: 'OctaetherInk.Palette', name: 'Palette', title: 'Palettes' },
	{ key: 'OctaetherInk.Gradient', name: 'Gradient', title: 'Gradients' },
	{ key: 'OctaetherInk.Graph', name: 'Graph', title: 'How the graph looks' },
] as const;

const backupKey = 'OctaetherInk.SetupBackup';
const doneKey = 'OctaetherInk.SetupImported';

export interface SetupFile {
	Kind: 'OctaetherInkSetup';
	Format: 1;
	App: string;
	Time: string;
	/** Each part by name, as this device keeps it. */
	Part: Record<string, unknown>;
}

/** A part as kept: JSON where it is JSON (most), else the text (the language). */
function readPart(key: string): unknown {
	const text = storage.get(key);
	if (text === undefined) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

function writePart(key: string, value: unknown): void {
	storage.set(key, value === undefined ? undefined : typeof value === 'string' && key === 'OctaetherInk.Language' ? value : JSON.stringify(value));
}

/** This device's setup, as a file's content. */
export function collectSetup(version: string): SetupFile {
	const part: Record<string, unknown> = {};
	for (const item of setupPartList) {
		const value = readPart(item.key);
		if (value !== undefined) part[item.name] = value;
	}
	return { Kind: 'OctaetherInkSetup', Format: 1, App: version, Time: new Date().toISOString(), Part: part };
}

/** Reads a setup file; undefined when it isn't one. */
export function readSetup(text: string): SetupFile | undefined {
	try {
		const value = JSON.parse(text) as Partial<SetupFile>;
		return value?.Kind === 'OctaetherInkSetup' && typeof value.Part === 'object' && value.Part !== null ? (value as SetupFile) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * What a part becomes once a file's is brought in: a map (settings, themes, snippets) takes the file's
 * entries over its own, keeping the rest; anything else (the language, a list) is the file's.
 */
export function mergedPart(now: unknown, incoming: unknown): unknown {
	const isMap = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
	return isMap(now) && isMap(incoming) ? { ...now, ...incoming } : incoming;
}

/** A part's size, for the import's list: how many settings, themes, snippets. */
function countOf(value: unknown): string {
	if (Array.isArray(value)) return String(value.length);
	if (typeof value === 'object' && value !== null) return String(Object.keys(value).length);
	return typeof value === 'string' ? value : '';
}

export function exportSetup(version: string): void {
	const setup = collectSetup(version);
	downloadBlob(`Octaether Ink setup ${setup.Time.slice(0, 10)}.json`, new Blob([`${JSON.stringify(setup, null, '\t')}\n`], { type: 'application/json' }));
	toast(tr`Your setup is saved: ${Object.keys(setup.Part).length} parts. Import it on another device in Setting → About.`);
}

/** Picks a setup file, shows what it brings (each part can be left out), and brings it in. */
export function importSetup(): void {
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = '.json,application/json';
	input.addEventListener('change', async () => {
		const file = input.files?.[0];
		if (!file) return;
		const setup = readSetup(await file.text());
		if (!setup) {
			toast(t('This file isn’t an Octaether Ink setup.'));
			return;
		}
		const present = setupPartList.filter((item) => setup.Part[item.name] !== undefined);
		openModal('setup-import', (body, close) => {
			body.innerHTML =
				`<h2>${escapeHtml(t('Import a setup'))}</h2>` +
				`<p class="setting-explain">${escapeHtml(tr`From Octaether Ink ${setup.App}, ${setup.Time.slice(0, 10)}. What you leave ticked replaces yours; the app then starts again with it, and the toast after takes it all back.`)}</p>` +
				`<div class="setup-part-list">${present
					.map((item) => `<label class="setup-part"><input type="checkbox" data-part="${item.name}" checked> <span>${escapeHtml(t(item.title))}</span> <small>${escapeHtml(countOf(setup.Part[item.name]))}</small></label>`)
					.join('')}</div>` +
				`<div class="setup-action"><button type="button" class="setting-button" data-action="Cancel">${escapeHtml(t('Cancel'))}</button><button type="button" class="setting-button primary" data-action="Import">${escapeHtml(t('Import'))}</button></div>`;
			body.querySelector('[data-action="Cancel"]')!.addEventListener('click', close);
			body.querySelector('[data-action="Import"]')!.addEventListener('click', () => {
				const chosen = new Set([...body.querySelectorAll<HTMLInputElement>('[data-part]')].filter((box) => box.checked).map((box) => box.dataset.part!));
				const backup: Record<string, string | null> = {};
				for (const item of setupPartList) {
					if (!chosen.has(item.name)) continue;
					backup[item.key] = storage.get(item.key) ?? null;
					writePart(item.key, mergedPart(readPart(item.key), setup.Part[item.name]));
				}
				storage.set(backupKey, JSON.stringify(backup));
				sessionStorage.setItem(doneKey, String(chosen.size));
				close();
				location.reload();
			});
		});
	});
	input.click();
}

/** After an import, as the app starts: says so, with Undo (everything as it was, and the app again). */
export function announceImport(): void {
	let count: string | null = null;
	try {
		count = sessionStorage.getItem(doneKey);
		sessionStorage.removeItem(doneKey);
	} catch {
		return;
	}
	if (count === null) return;
	toast(tr`Your setup is in: ${count} parts.`, 12000, {
		title: t('Undo'),
		run: () => {
			const backup = JSON.parse(storage.get(backupKey) ?? '{}') as Record<string, string | null>;
			for (const [key, value] of Object.entries(backup)) storage.set(key, value ?? undefined);
			storage.set(backupKey, undefined);
			location.reload();
		},
	});
}
