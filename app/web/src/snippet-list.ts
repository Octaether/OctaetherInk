// Setting → Appearance → CSS snippets: your own CSS over every theme. Each snippet on or off, edited
// in place (it applies as you type, after a pause), with what the filter took out said under it; new
// ones go with the vault when one is open. Every change is a step of Ctrl+Z.

import { escapeHtml, t, tr } from '@octaether/core-sdk';
import type { CustomCssApi, Snippet } from './custom-css';
import type { SettingStore } from './setting-store';

const starter = `/* Your CSS, over every theme. The names it can use are in the README, under Theme CSS.
   For example, one look for notes tagged #Exam: */
[data-oi-part="Page"][data-oi-tag~="Exam"] {
	--oi-color-accent: #b4532a;
}
`;

export function snippetSectionHtml(customCss: CustomCssApi): string {
	return (
		`<h3>${escapeHtml(t('CSS snippets'))}</h3>` +
		`<p class="setting-explain">${escapeHtml(t('Your own CSS, over every theme. Nothing in it can load from the web: such parts are taken out. Safe mode (Ctrl+Shift+Alt+S, or ?safe at the end of the address) turns all of it off.'))}</p>` +
		`<p class="setting-explain">${escapeHtml(t('A new snippet goes into the open vault, as a file in its .oi/Snippet folder, so it travels with the vault. With no vault open it is kept in this browser’s storage for the app, where every vault you open here can use it; that one is not a file, and clearing this site’s data in the browser deletes it.'))}</p>` +
		(customCss.safe() ? `<p class="snippet-safe">${escapeHtml(t('Safe mode is on: the theme’s CSS and your snippets are off.'))} <button type="button" class="setting-button" data-snippet-action="Unsafe">${escapeHtml(t('Turn them on'))}</button></p>` : '') +
		'<div class="snippet-list"></div>' +
		`<div class="theme-action"><button type="button" class="setting-button" data-snippet-action="New">${escapeHtml(t('New snippet'))}</button></div>`
	);
}

export function bindSnippetList(body: HTMLElement, customCss: CustomCssApi, setting: SettingStore, prompt: (message: string, value: string) => Promise<string | undefined>): () => void {
	const host = body.querySelector<HTMLElement>('.snippet-list');
	if (!host) return () => undefined;
	let editing: string | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Saves a snippet's text as one step of Ctrl+Z (a burst of typing joins one step). */
	const save = (snippet: Snippet, text: string): void => {
		const before = snippet.text;
		void customCss.save(snippet.name, text);
		setting.recordStep(`Snippet:${snippet.name}`, () => void customCss.save(snippet.name, before), () => void customCss.save(snippet.name, text));
	};
	/** Where a snippet is kept: the vault's file, or this browser; with a vault open, a choice that moves it. */
	const whereHtml = (snippet: Snippet): string => {
		const vault = customCss.vaultName();
		const path = `.oi/Snippet/${snippet.name}.css`;
		if (!vault) return escapeHtml(t('In this browser, for every vault opened here'));
		return (
			`<select data-snippet-where aria-label="${escapeHtml(t('Where it is kept'))}">` +
			`<option value="Vault"${snippet.where === 'Vault' ? ' selected' : ''}>${escapeHtml(tr`In the vault ${vault}`)}</option>` +
			`<option value="Device"${snippet.where === 'Device' ? ' selected' : ''}>${escapeHtml(t('In this browser, for every vault'))}</option>` +
			'</select>' +
			(snippet.where === 'Vault' ? `<code data-oi-literal>${escapeHtml(path)}</code>` : '')
		);
	};
	const draw = (): void => {
		const list = customCss.snippetList();
		host.innerHTML = list.length
			? list
					.map((snippet) => {
						const report = customCss.report(snippet.name);
						const open = editing === snippet.name;
						return (
							`<div class="setting-row snippet-row" data-snippet="${escapeHtml(snippet.name)}">` +
							`<div class="setting-text"><div class="setting-name">${escapeHtml(snippet.name)}</div><div class="setting-explain snippet-where">${whereHtml(snippet)}</div></div>` +
							'<div class="setting-control">' +
							`<button type="button" class="setting-button" data-snippet-action="Edit">${escapeHtml(open ? t('Done') : t('Edit'))}</button>` +
							`<button type="button" class="setting-button" data-snippet-action="Rename">${escapeHtml(t('Rename'))}</button>` +
							`<button type="button" class="setting-button" data-snippet-action="Delete">${escapeHtml(t('Delete'))}</button>` +
							`<label class="switch"><input type="checkbox" data-snippet-on${customCss.isOn(snippet.name) ? ' checked' : ''} aria-label="${escapeHtml(snippet.name)}"><span></span></label>` +
							'</div></div>' +
							(open ? `<textarea class="snippet-text" spellcheck="false" aria-label="${escapeHtml(snippet.name)}">${escapeHtml(snippet.text)}</textarea>` : '') +
							(report.length ? `<ul class="snippet-report">${report.map((item) => `<li>${escapeHtml(tr`Taken out: ${item}`)}</li>`).join('')}</ul>` : '')
						);
					})
					.join('')
			: `<p class="setting-explain">${escapeHtml(t('No snippet yet.'))}</p>`;
		const area = host.querySelector<HTMLTextAreaElement>('.snippet-text');
		if (area) {
			area.addEventListener('input', () => {
				clearTimeout(timer);
				const name = editing!;
				timer = setTimeout(() => {
					const snippet = customCss.snippetList().find((item) => item.name === name);
					if (snippet && snippet.text !== area.value) save(snippet, area.value);
				}, 500);
			});
			area.addEventListener('keydown', (event) => {
				// Tab writes a tab in the CSS
				if (event.key === 'Tab' && !event.shiftKey) {
					event.preventDefault();
					area.setRangeText('\t', area.selectionStart, area.selectionEnd, 'end');
					area.dispatchEvent(new Event('input'));
				}
			});
		}
	};
	host.addEventListener('click', (event) => {
		const target = event.target as HTMLElement;
		const row = target.closest<HTMLElement>('[data-snippet]');
		const action = target.closest<HTMLElement>('[data-snippet-action]')?.dataset.snippetAction;
		const name = row?.dataset.snippet;
		if (!name || !action) return;
		const snippet = customCss.snippetList().find((item) => item.name === name);
		if (!snippet) return;
		if (action === 'Edit') {
			editing = editing === name ? undefined : name;
			draw();
			host.querySelector<HTMLTextAreaElement>('.snippet-text')?.focus();
		} else if (action === 'Rename') {
			void prompt(t('Name of the snippet'), name).then((value) => {
				const next = value?.replace(/\.css$/i, '').replace(/[<>:"/\\|?*]/g, ' ').trim();
				if (!next || next === name || customCss.snippetList().some((item) => item.name === next)) return;
				if (editing === name) editing = next;
				void customCss.rename(name, next);
				setting.recordStep(`SnippetRename:${name}`, () => void customCss.rename(next, name), () => void customCss.rename(name, next));
			});
		} else if (action === 'Delete') {
			const on = customCss.isOn(name);
			void customCss.remove(name);
			setting.recordStep(
				`SnippetDelete:${name}`,
				() => void customCss.save(name, snippet.text, snippet.where).then(() => on && customCss.setOn(name, true)),
				() => void customCss.remove(name),
			);
		}
	});
	host.addEventListener('change', (event) => {
		const input = event.target as HTMLInputElement;
		const name = input.closest<HTMLElement>('[data-snippet]')?.dataset.snippet;
		if (name && input.matches('[data-snippet-on]')) customCss.setOn(name, input.checked);
		// moved into the vault or into this browser: one step of Ctrl+Z
		if (name && input.matches('[data-snippet-where]')) {
			const where = (input as unknown as HTMLSelectElement).value === 'Vault' ? 'Vault' : 'Device';
			const back = where === 'Vault' ? 'Device' : 'Vault';
			void customCss.move(name, where);
			setting.recordStep(`SnippetMove:${name}`, () => void customCss.move(name, back), () => void customCss.move(name, where));
		}
	});
	body.querySelector('[data-snippet-action="New"]')?.addEventListener('click', () => {
		void prompt(t('Name of the snippet'), '').then((value) => {
			const name = value?.replace(/\.css$/i, '').replace(/[<>:"/\\|?*]/g, ' ').trim();
			if (!name || customCss.snippetList().some((item) => item.name === name)) return;
			void customCss.save(name, starter).then(() => {
				customCss.setOn(name, true);
				editing = name;
				draw();
			});
			setting.recordStep(`SnippetNew:${name}`, () => void customCss.remove(name), () => void customCss.save(name, starter).then(() => customCss.setOn(name, true)));
		});
	});
	body.querySelector('[data-snippet-action="Unsafe"]')?.addEventListener('click', () => customCss.setSafe(false));
	const stop = customCss.subscribe(() => {
		// typing in a snippet keeps its field; anything else draws the list again
		if (!host.querySelector('.snippet-text:focus')) draw();
	});
	draw();
	return () => {
		clearTimeout(timer);
		stop();
	};
}
