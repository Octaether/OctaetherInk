// CSS of your own, over every theme: the theme's own CSS (its `CSS:` section) and your snippets. Each
// goes through the CSS filter (core/render css-safe: nothing loads from outside, nothing runs) and into
// its layer (index.html gives the order: a theme's CSS over the app's, snippets over the theme's).
//
// Snippets: `.oi/Snippet/<Name>.css` in the vault (they travel with it) and a library on this device;
// which are on is the setting Appearance.Snippet. Safe mode (`?safe` in the address, or Ctrl+Shift+Alt+S)
// turns all of it off for the session, whatever the CSS hides: its notice is drawn where no CSS reaches.

import type { ThemeRegistry } from '@octaether/core-render';
import type { VaultFile } from '@octaether/core-sdk';
import { lastingVault, t } from '@octaether/core-sdk';
import type { SettingStore } from './setting-store';
import { readJson, writeJson } from './storage';

export const snippetSetting = 'Appearance.Snippet';
const deviceKey = 'OctaetherInk.Snippet';
export const snippetFolder = '.oi/Snippet';

export interface Snippet {
	name: string;
	text: string;
	/** Kept with the vault (`.oi/Snippet/<Name>.css`), or in this browser's storage for the app (every vault opened here sees it). */
	where: 'Vault' | 'Device';
}

export interface CustomCssApi {
	/** Every snippet: the vault's, then this device's (a vault's of the same name is the one used). */
	snippetList(): readonly Snippet[];
	isOn(name: string): boolean;
	/** Turns one on or off (a step of Ctrl+Z, as a setting is). */
	setOn(name: string, on: boolean): void;
	/** Writes a snippet (new or changed); `where` for a new one. */
	save(name: string, text: string, where?: Snippet['where']): Promise<void>;
	remove(name: string): Promise<void>;
	/** Gives a snippet another name, where it is kept, on if it was. */
	rename(name: string, next: string): Promise<void>;
	/** Moves a snippet into the open vault or into this browser, on if it was. */
	move(name: string, where: Snippet['where']): Promise<void>;
	/** The open vault's name (undefined with none, or the guide, which lives in memory: new snippets go into this browser). */
	vaultName(): string | undefined;
	/** What the filter took out of a snippet, or of the theme's CSS ('' as the name). */
	report(name: string): readonly string[];
	/** Safe mode: the theme's CSS and snippets are off for this session. */
	safe(): boolean;
	setSafe(on: boolean): void;
	/** Reads the vault's snippets again (a vault opened, a file changed). */
	reload(): Promise<void>;
	subscribe(listener: () => void): () => void;
}

export function snippetNameOf(text: string): string {
	return text.replace(/\.css$/i, '').replace(/[<>:"/\\|?*]/g, ' ').trim();
}

export function installCustomCss(option: { setting: SettingStore; themeRegistry: ThemeRegistry; vault(): VaultFile | undefined }): CustomCssApi {
	const { setting, themeRegistry } = option;
	let safe = new URLSearchParams(location.search).has('safe');
	let vaultList: Snippet[] = [];
	const reportMap = new Map<string, readonly string[]>();
	const listenerSet = new Set<() => void>();
	const notify = (): void => {
		for (const listener of [...listenerSet]) listener();
	};
	const deviceMap = (): Record<string, string> => readJson<Record<string, string>>(deviceKey, {});

	const snippetList = (): Snippet[] => {
		const list: Snippet[] = [...vaultList];
		for (const [name, text] of Object.entries(deviceMap())) if (!list.some((item) => item.name === name)) list.push({ name, text, where: 'Device' });
		return list.sort((left, right) => left.name.localeCompare(right.name));
	};
	const onList = (): string[] => {
		const value = setting.get(snippetSetting);
		return (Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : []).map(String);
	};

	/** A layer's style element, made once, at the end of <head> (the layers' order keeps it in place anyway). */
	const styleOf = (id: string): HTMLStyleElement => {
		let element = document.getElementById(id) as HTMLStyleElement | null;
		if (!element) {
			element = document.createElement('style');
			element.id = id;
			document.head.append(element);
		}
		return element;
	};

	let applying = 0;
	const apply = async (): Promise<void> => {
		const run = ++applying;
		const themeCss = safe ? '' : (themeRegistry.current().css ?? '');
		const snippetText = safe ? [] : snippetList().filter((item) => onList().includes(item.name));
		const themeElement = document.getElementById('oiThemeCss');
		const snippetElement = document.getElementById('oiSnippetCss');
		if (!themeCss.trim() && snippetText.length === 0) {
			// nothing of yours: the filter isn't even loaded
			themeElement?.remove();
			snippetElement?.remove();
			reportMap.clear();
			document.documentElement.toggleAttribute('data-oi-safe', safe);
			return;
		}
		const { safeCss, checkSheet } = await import('./css-filter');
		if (run !== applying) return;
		reportMap.clear();
		const theme = safeCss(themeCss);
		reportMap.set('', theme.removedList);
		const partList: string[] = [];
		for (const snippet of snippetText) {
			const result = safeCss(snippet.text);
			reportMap.set(snippet.name, result.removedList);
			partList.push(`/* ${snippet.name.replace(/\*\//g, '')} */\n${result.css}`);
		}
		const themeStyle = styleOf('oiThemeCss');
		themeStyle.textContent = theme.css.trim() ? `@layer oi.theme {\n${theme.css}\n}` : '';
		checkSheet(themeStyle.sheet);
		const snippetStyle = styleOf('oiSnippetCss');
		snippetStyle.textContent = partList.length ? `@layer oi.snippet {\n${partList.join('\n')}\n}` : '';
		checkSheet(snippetStyle.sheet);
		document.documentElement.toggleAttribute('data-oi-safe', safe);
		notify();
	};

	const reload = async (): Promise<void> => {
		const vault = option.vault();
		const list: Snippet[] = [];
		if (vault?.name()) {
			for (const entry of vault.list(snippetFolder)) {
				if (entry.kind !== 'File' || !/\.css$/i.test(entry.path) || entry.path.slice(snippetFolder.length + 1).includes('/')) continue;
				const text = await vault.read(entry.path);
				if (text !== undefined) list.push({ name: snippetNameOf(entry.path.slice(snippetFolder.length + 1)), text, where: 'Vault' });
			}
		}
		vaultList = list;
		await apply();
		notify();
	};

	setting.subscribe((id) => {
		if (id === snippetSetting || id === '*') void apply();
	});
	themeRegistry.subscribe(() => void apply());

	// safe mode by keys, before anything else sees them (they work whatever the CSS has hidden)
	document.addEventListener(
		'keydown',
		(event) => {
			if (event.ctrlKey && event.shiftKey && event.altKey && event.code === 'KeyS') {
				event.preventDefault();
				event.stopPropagation();
				api.setSafe(!safe);
			}
		},
		true,
	);

	const api: CustomCssApi = {
		snippetList,
		isOn: (name) => onList().includes(name),
		setOn(name, on) {
			const list = onList().filter((item) => item !== name);
			if (on) list.push(name);
			setting.set(snippetSetting, list.length ? list : undefined);
		},
		async save(name, text, where) {
			const known = snippetList().find((item) => item.name === name);
			const place = known?.where ?? where ?? (lastingVault(option.vault()) ? 'Vault' : 'Device');
			if (place === 'Vault') {
				const vault = option.vault();
				if (!vault) return;
				await vault.write(`${snippetFolder}/${name}.css`, text);
				const at = vaultList.findIndex((item) => item.name === name);
				if (at >= 0) vaultList[at] = { name, text, where: 'Vault' };
				else vaultList.push({ name, text, where: 'Vault' });
			} else writeJson(deviceKey, { ...deviceMap(), [name]: text });
			await apply();
			notify();
		},
		async remove(name) {
			const known = snippetList().find((item) => item.name === name);
			if (!known) return;
			if (known.where === 'Vault') {
				await option.vault()?.remove?.(`${snippetFolder}/${name}.css`);
				vaultList = vaultList.filter((item) => item.name !== name);
			} else {
				const map = deviceMap();
				delete map[name];
				writeJson(deviceKey, Object.keys(map).length ? map : undefined);
			}
			api.setOn(name, false);
			await apply();
			notify();
		},
		async rename(name, next) {
			const known = snippetList().find((item) => item.name === name);
			if (!known || next === name || snippetList().some((item) => item.name === next)) return;
			const on = api.isOn(name);
			await api.save(next, known.text, known.where);
			await api.remove(name);
			if (on) api.setOn(next, true);
		},
		async move(name, where) {
			const known = snippetList().find((item) => item.name === name);
			const vault = option.vault();
			if (!known || known.where === where || (where === 'Vault' && !lastingVault(vault))) return;
			// written in the new place first, then taken from the old: never in neither
			if (where === 'Vault') {
				await vault!.write(`${snippetFolder}/${name}.css`, known.text);
				vaultList.push({ name, text: known.text, where: 'Vault' });
				const map = deviceMap();
				delete map[name];
				writeJson(deviceKey, Object.keys(map).length ? map : undefined);
			} else {
				writeJson(deviceKey, { ...deviceMap(), [name]: known.text });
				await vault?.remove?.(`${snippetFolder}/${name}.css`);
				vaultList = vaultList.filter((item) => item.name !== name);
			}
			await apply();
			notify();
		},
		vaultName: () => lastingVault(option.vault())?.name(),
		report: (name) => reportMap.get(name) ?? [],
		safe: () => safe,
		setSafe(on) {
			safe = on;
			showSafeNotice(on, () => api.setSafe(false));
			void apply();
			notify();
		},
		reload,
		subscribe(listener) {
			listenerSet.add(listener);
			return () => listenerSet.delete(listener);
		},
	};
	if (safe) showSafeNotice(true, () => api.setSafe(false));
	void apply();
	return api;
}

/**
 * The notice of safe mode, in a closed shadow root with its look inline: no CSS of a theme or a
 * snippet can reach inside it, and its own styles win over theirs.
 */
function showSafeNotice(on: boolean, turnBack: () => void): void {
	document.getElementById('oiSafeNotice')?.remove();
	if (!on) return;
	const host = document.createElement('div');
	host.id = 'oiSafeNotice';
	host.setAttribute('style', 'all: initial !important; position: fixed !important; z-index: 2147483647 !important; left: 12px !important; bottom: 12px !important; display: block !important; visibility: visible !important; opacity: 1 !important; transform: none !important; clip-path: none !important;');
	const root = host.attachShadow({ mode: 'closed' });
	root.innerHTML =
		'<div style="font: 13px/1.4 system-ui, sans-serif; color: #fff; background: #333; padding: 8px 12px; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.3); display: flex; gap: 10px; align-items: center;">' +
		`<span></span><button type="button" style="font: inherit; color: #333; background: #fff; border: 0; border-radius: 6px; padding: 3px 10px; cursor: pointer;"></button></div>`;
	root.querySelector('span')!.textContent = t('Safe mode: the theme’s CSS and your snippets are off.');
	const button = root.querySelector('button')!;
	button.textContent = t('Turn them on');
	button.addEventListener('click', turnBack);
	document.documentElement.append(host);
}
