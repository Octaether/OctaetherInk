// @vitest-environment happy-dom
// CSS snippets: where they are kept (the vault's .oi/Snippet, or this browser), and moving them either way.
import type { VaultFile } from '@octaether/core-sdk';
import type { ThemeRegistry } from '@octaether/core-render';
import { beforeEach, describe, expect, it } from 'vitest';
import { installCustomCss } from '../src/custom-css';
import { SettingStore } from '../src/setting-store';

/** A vault of files in memory; `lasting` false is the guide's (it lives in memory, so nothing of yours is kept there). */
function fakeVault(lasting: boolean): VaultFile & { file: Map<string, string> } {
	const file = new Map<string, string>();
	return {
		file,
		name: () => 'Notes',
		lasting: () => lasting,
		list: (folder: string = '') => [...file.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => ({ path, kind: 'File' as const })),
		has: (path: string) => file.has(path),
		read: async (path: string) => file.get(path),
		write: async (path: string, text: string) => {
			file.set(path, text);
			return { path, undo: async () => undefined };
		},
		remove: async (path: string) => {
			file.delete(path);
			return { path, undo: async () => undefined };
		},
	} as unknown as VaultFile & { file: Map<string, string> };
}

function install(vault: VaultFile | undefined) {
	const setting = new SettingStore();
	setting.define([{ id: 'Appearance.Snippet', title: '', type: 'Custom', default: null, explain: '' }]);
	const themeRegistry = { current: () => ({ name: 'Classic', mode: 'Light', token: {} }), subscribe: () => () => undefined } as unknown as ThemeRegistry;
	return installCustomCss({ setting, themeRegistry, vault: () => vault });
}

describe('where a snippet is kept', () => {
	beforeEach(() => localStorage.clear());

	it('goes into a vault that lasts, as .oi/Snippet/<Name>.css, and moves to this browser and back', async () => {
		const vault = fakeVault(true);
		const css = install(vault);
		expect(css.vaultName()).toBe('Notes');
		await css.save('Wide', '.a { color: red }');
		expect(vault.file.get('.oi/Snippet/Wide.css')).toBe('.a { color: red }');
		expect(css.snippetList()[0]?.where).toBe('Vault');
		await css.move('Wide', 'Device');
		expect(vault.file.has('.oi/Snippet/Wide.css')).toBe(false);
		expect(JSON.parse(localStorage.getItem('OctaetherInk.Snippet') ?? '{}')).toEqual({ Wide: '.a { color: red }' });
		expect(css.snippetList()).toEqual([{ name: 'Wide', text: '.a { color: red }', where: 'Device' }]);
		await css.move('Wide', 'Vault');
		expect(vault.file.get('.oi/Snippet/Wide.css')).toBe('.a { color: red }');
		expect(localStorage.getItem('OctaetherInk.Snippet')).toBeNull();
	});

	it('stays in this browser with the guide open (it lives in memory) or with no vault', async () => {
		for (const vault of [fakeVault(false), undefined]) {
			localStorage.clear();
			const css = install(vault);
			expect(css.vaultName()).toBeUndefined();
			await css.save('Wide', '.a {}');
			expect(css.snippetList()[0]?.where).toBe('Device');
			await css.move('Wide', 'Vault');
			expect(css.snippetList()[0]?.where).toBe('Device');
		}
	});
});
