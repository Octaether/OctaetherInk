// Your code languages (how code blocks in a language the app doesn't know are colored): files in the vault's `.oi/CodeLanguage/` (they travel with it) and a
// library on this device. Read when the module starts and again when the vault changes; code blocks
// draw again with them. Setting → Module → Code lists them: new, edit (the file's text, checked as you
// save), delete, import, export, each a step of Ctrl+Z.

import { type HostContext, type NoteIndex, type StorageAccess, type VaultFile, codeLoaded, escapeHtml, lastingVault, noteIndexExtension, storageExtension, t, tr, vaultFileExtension } from '@octaether/core-sdk';
import { setOwnLanguageList } from './highlight';
import { type OwnLanguage, languageStarter, parseLanguageDocument } from './language-file';

// its own key: OctaetherInk.Language is the app's interface language
const deviceKey = 'OctaetherInk.CodeLanguage';
export const languageFolder = '.oi/CodeLanguage';

interface Entry {
	name: string;
	text: string;
	where: 'Vault' | 'Device';
	language: OwnLanguage | undefined;
	problemList: string[];
}

let context: HostContext | undefined;
let entryList: Entry[] = [];
let signature = '';
const listenerSet = new Set<() => void>();

const storage = (): StorageAccess | undefined => context?.extension<StorageAccess>(storageExtension);
/** The open vault, when what is written there stays (not the guide, which lives in memory). */
const vault = (): VaultFile | undefined => lastingVault(context?.extension<VaultFile>(vaultFileExtension));
const deviceMap = (): Record<string, string> => {
	try {
		return JSON.parse(storage()?.read(deviceKey) ?? '{}') as Record<string, string>;
	} catch {
		return {};
	}
};

/** Reads every language again; code blocks draw again when any changed. */
async function load(): Promise<void> {
	const list: Entry[] = [];
	const open = vault();
	if (open) {
		for (const item of open.list(languageFolder)) {
			if (item.kind !== 'File' || !/\.oi$/i.test(item.path) || item.path.slice(languageFolder.length + 1).includes('/')) continue;
			const text = await open.read(item.path);
			if (text === undefined) continue;
			const read = parseLanguageDocument(text);
			list.push({ name: read.language?.name ?? item.path.slice(languageFolder.length + 1).replace(/\.oi$/i, ''), text, where: 'Vault', language: read.language, problemList: read.problemList });
		}
	}
	for (const [name, text] of Object.entries(deviceMap())) {
		if (list.some((item) => item.name === name)) continue;
		const read = parseLanguageDocument(text);
		list.push({ name, text, where: 'Device', language: read.language, problemList: read.problemList });
	}
	list.sort((left, right) => left.name.localeCompare(right.name));
	const next = list.map((item) => `${item.where}:${item.name}:${item.text}`).join('\n');
	entryList = list;
	if (next === signature) return;
	signature = next;
	setOwnLanguageList(list.filter((item) => item.language).map((item) => ({ name: item.language!.name, alias: item.language!.alias, rule: item.language!.rule })));
	codeLoaded.dispatchEvent(new Event('loaded'));
	for (const listener of [...listenerSet]) listener();
}

/** The Code module started: its languages read now, and whenever the vault's files change. */
export function startOwnLanguage(hostContext: HostContext): () => void {
	context = hostContext;
	void load();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const stop = hostContext.extension<NoteIndex>(noteIndexExtension)?.subscribe(() => {
		clearTimeout(timer);
		timer = setTimeout(() => void load(), 300);
	});
	return () => {
		clearTimeout(timer);
		stop?.();
		context = undefined;
	};
}

/** Writes a language's file (vault or device); undefined text takes it away. */
async function write(name: string, text: string | undefined, where: Entry['where']): Promise<void> {
	if (where === 'Vault') {
		const open = vault();
		if (!open) return;
		if (text === undefined) await open.remove?.(`${languageFolder}/${name}.oi`);
		else await open.write(`${languageFolder}/${name}.oi`, text);
	} else {
		const map = deviceMap();
		if (text === undefined) delete map[name];
		else map[name] = text;
		storage()?.write(deviceKey, Object.keys(map).length ? JSON.stringify(map) : undefined);
	}
	await load();
}

/** Moves a language into the open vault or into this browser (written there first, then taken from where it was). */
async function move(entry: Entry, where: Entry['where']): Promise<void> {
	if (entry.where === where || (where === 'Vault' && !vault())) return;
	await write(entry.name, entry.text, where);
	await write(entry.name, undefined, entry.where);
}

/** Where a language is kept: the vault's file, or this browser; with a vault open, a choice that moves it. */
function whereHtml(entry: Entry): string {
	const open = vault()?.name();
	if (!open) return escapeHtml(t('In this browser, for every vault opened here'));
	return (
		`<select data-language-where aria-label="${escapeHtml(t('Where it is kept'))}">` +
		`<option value="Vault"${entry.where === 'Vault' ? ' selected' : ''}>${escapeHtml(tr`In the vault ${open}`)}</option>` +
		`<option value="Device"${entry.where === 'Device' ? ' selected' : ''}>${escapeHtml(t('In this browser, for every vault'))}</option>` +
		'</select>' +
		(entry.where === 'Vault' ? ` <code data-oi-literal>${escapeHtml(`${languageFolder}/${entry.name}.oi`)}</code>` : '')
	);
}

/** Saves a language's text as one step of Ctrl+Z; the name it has inside decides the file's. */
async function save(before: Entry | undefined, text: string): Promise<string[]> {
	const read = parseLanguageDocument(text);
	if (!read.language) return read.problemList;
	const where = before?.where ?? (vault() ? 'Vault' : 'Device');
	const name = read.language.name;
	if (before && before.name !== name) await write(before.name, undefined, before.where);
	await write(name, text, where);
	context?.history?.record(
		`CodeLanguage:${name}`,
		() => void (before ? write(name, undefined, where).then(() => write(before.name, before.text, before.where)) : write(name, undefined, where)),
		() => void (before && before.name !== name ? write(before.name, undefined, before.where).then(() => write(name, text, where)) : write(name, text, where)),
	);
	return [];
}

/** Setting → Module → Code → Code languages of your own. */
export function mountLanguageList(element: HTMLElement): () => void {
	let editing: { name: string | undefined; text: string; problemList: string[] } | undefined;
	const draw = (): void => {
		element.innerHTML =
			'<div class="oi-language-list">' +
			(entryList.length
				? entryList
						.map(
							(entry) =>
								`<div class="oi-language-row" data-language="${escapeHtml(entry.name)}"><span class="oi-language-name">${escapeHtml(entry.name)}</span>` +
								`<span class="oi-language-where">${whereHtml(entry)}${entry.problemList.length ? ` · ${escapeHtml(t('Has a problem'))}` : ''}</span>` +
								`<button type="button" data-language-action="Edit">${escapeHtml(t('Edit'))}</button><button type="button" data-language-action="Export">${escapeHtml(t('Export'))}</button><button type="button" data-language-action="Delete">${escapeHtml(t('Delete'))}</button></div>`,
						)
						.join('')
				: `<p class="oi-language-empty">${escapeHtml(t('None yet. A code language of your own colors the keywords, strings, and comments of code blocks in it.'))}</p>`) +
			(editing
				? `<textarea class="oi-language-text" spellcheck="false" aria-label="${escapeHtml(t('Code language file'))}">${escapeHtml(editing.text)}</textarea>` +
					(editing.problemList.length ? `<ul class="oi-language-problem">${editing.problemList.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '') +
					`<div class="oi-language-action"><button type="button" data-language-action="Save">${escapeHtml(t('Save'))}</button><button type="button" data-language-action="Cancel">${escapeHtml(t('Cancel'))}</button></div>`
				: `<div class="oi-language-action"><button type="button" data-language-action="New">${escapeHtml(t('New code language'))}</button><button type="button" data-language-action="Import">${escapeHtml(t('Import'))}</button></div>`) +
			'</div>';
	};
	element.addEventListener('change', (event) => {
		const select = event.target as HTMLSelectElement;
		const entry = entryList.find((item) => item.name === select.closest<HTMLElement>('[data-language]')?.dataset.language);
		if (!entry || !select.matches('[data-language-where]')) return;
		const where = select.value === 'Vault' ? 'Vault' : 'Device';
		const moved = { ...entry, where } as Entry;
		void move(entry, where).then(() => {
			context?.history?.record(`CodeLanguageMove:${entry.name}`, () => void move(moved, entry.where), () => void move(entry, where));
			draw();
		});
	});
	element.addEventListener('click', (event) => {
		const button = (event.target as Element).closest<HTMLElement>('[data-language-action]');
		if (!button) return;
		const action = button.dataset.languageAction;
		const name = button.closest<HTMLElement>('[data-language]')?.dataset.language;
		const entry = entryList.find((item) => item.name === name);
		if (action === 'New') editing = { name: undefined, text: languageStarter, problemList: [] };
		else if (action === 'Edit' && entry) editing = { name: entry.name, text: entry.text, problemList: entry.problemList };
		else if (action === 'Cancel') editing = undefined;
		else if (action === 'Save' && editing) {
			const text = element.querySelector<HTMLTextAreaElement>('.oi-language-text')?.value ?? editing.text;
			const before = entryList.find((item) => item.name === editing!.name);
			void save(before, text).then((problemList) => {
				editing = problemList.length ? { ...editing!, text, problemList } : undefined;
				draw();
			});
			return;
		} else if (action === 'Delete' && entry) {
			void write(entry.name, undefined, entry.where).then(() => {
				context?.history?.record(`CodeLanguageDelete:${entry.name}`, () => void write(entry.name, entry.text, entry.where), () => void write(entry.name, undefined, entry.where));
				draw();
			});
			return;
		} else if (action === 'Export' && entry) {
			const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([entry.text], { type: 'text/plain' })), download: `${entry.name}.oi` });
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 1000);
			return;
		} else if (action === 'Import') {
			const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.oi,text/plain' });
			input.addEventListener('change', () => {
				void input.files?.[0]?.text().then((text) => {
					const read = parseLanguageDocument(text);
					editing = { name: undefined, text, problemList: read.problemList };
					if (read.language) void save(undefined, text).then(() => ((editing = undefined), draw()));
					else draw();
				});
			});
			input.click();
			return;
		}
		draw();
	});
	const listener = (): void => {
		if (!element.querySelector('.oi-language-text:focus')) draw();
	};
	listenerSet.add(listener);
	draw();
	return () => listenerSet.delete(listener);
}

