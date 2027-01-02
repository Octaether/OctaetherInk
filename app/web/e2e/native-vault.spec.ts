// The app inside a native shell (a stand-in for app/native/src-tauri/src/vault.rs, its files in
// localStorage): vaults are the app's own folders, made, imported, moved into, and opened again by name.

import { type Page, expect, test } from '@playwright/test';
import { makeZip } from '@octaether/core-sdk/zip';
import { click, noError, start } from './helper';

test.use({ viewport: { width: 390, height: 844 } });

async function standInShell(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const key = 'Test.Shell';
		type Disk = Record<string, Record<string, number[] | null>>;
		const load = (): Disk => JSON.parse(localStorage.getItem(key) ?? '{}') as Disk;
		const inside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);
		const run: Record<string, (disk: Disk, argument: Record<string, string>) => unknown> = {
			vault_list: (disk) => Object.keys(disk),
			vault_make: (disk, { vault }) => {
				if (disk[vault!] && Object.keys(disk[vault!]!).length) throw { kind: 'Exists', message: 'exists' };
				disk[vault!] = {};
			},
			file_list: (disk, { vault }) => {
				if (!disk[vault!]) throw { kind: 'NotFound', message: 'no vault' };
				return Object.entries(disk[vault!]!).map(([path, data]) => ({ path, kind: data ? 'File' : 'Folder' }));
			},
			file_time_list: (disk, { vault }) => Object.entries(disk[vault!] ?? {}).flatMap(([path, data]) => (data ? [[path, data.reduce((sum, byte) => (sum * 31 + byte) % 1e9, 7)]] : [])),
			file_read: (disk, { vault, path }) => {
				const data = disk[vault!]?.[path!];
				if (!data) throw { kind: 'NotFound', message: 'no file' };
				return new Uint8Array(data).buffer;
			},
			file_remove: (disk, { vault, path }) => {
				for (const item of Object.keys(disk[vault!]!)) if (inside(item, path!)) delete disk[vault!]![item];
			},
			file_move: (disk, { vault, from, to }) => {
				const folder = disk[vault!]!;
				for (const item of Object.keys(folder)) {
					if (!inside(item, from!)) continue;
					folder[to! + item.slice(from!.length)] = folder[item]!;
					delete folder[item];
				}
			},
			file_make_folder: (disk, { vault, path }) => void (disk[vault!]![path!] = null),
		};
		(window as unknown as { __TAURI_INTERNALS__: unknown }).__TAURI_INTERNALS__ = {
			async invoke(command: string, argument: unknown, option?: { headers: Record<string, string> }) {
				const disk = load();
				let answer: unknown;
				if (command === 'file_write') {
					const vault = decodeURIComponent(option!.headers.vault!);
					const path = decodeURIComponent(option!.headers.path!);
					if (!disk[vault]) throw { kind: 'NotFound', message: 'no vault' };
					for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) disk[vault][path.slice(0, at)] = null;
					disk[vault][path] = [...(argument as Uint8Array)];
				} else if (command === 'file_share') {
					localStorage.setItem('Test.Shared', `${decodeURIComponent(option!.headers.name!)}: ${new TextDecoder().decode((argument as Uint8Array).slice(0, 200))}`);
				} else if (command === 'link_open') {
					localStorage.setItem('Test.Opened', (argument as { address: string }).address);
				} else if (command === 'page_print') {
					localStorage.setItem('Test.Printed', (argument as { name: string }).name);
				} else if (command === 'text_copy') {
					localStorage.setItem('Test.Copied', (argument as { text: string }).text);
				} else if (command === 'look_set') {
					localStorage.setItem('Test.Look', (argument as { mode: string }).mode);
				} else answer = run[command]!(disk, (argument ?? {}) as Record<string, string>);
				localStorage.setItem(key, JSON.stringify(disk));
				return answer;
			},
		};
	});
}

const diskPathList = (page: Page, vault: string) => page.evaluate((vault) => Object.keys((JSON.parse(localStorage.getItem('Test.Shell') ?? '{}') as Record<string, object>)[vault] ?? {}).filter((path) => !path.startsWith('.oi')).sort(), vault);
const vaultName = (page: Page) => page.locator('.sidebar .vault-name');

test('a new vault is a folder of the app’s own, and opens by itself next time', async ({ page }) => {
	await standInShell(page);
	const errorList = await start(page, { guide: false });
	await expect(page.locator('.start-note')).toContainText('The Files app shows it too');
	await expect(page.locator('.start')).not.toContainText('browser');
	await click(page, '[data-action="CreateVault"]');
	// there is one place for vaults, so none to choose
	await expect(page.locator('.vault-modal .vault-location')).toHaveCount(0);
	await page.locator('.vault-modal .dialog-input').fill('Studium é');
	await click(page, '.vault-modal [data-answer="Yes"]');
	await expect(vaultName(page)).toHaveText('Studium é');
	await page.reload();
	await expect(vaultName(page)).toHaveText('Studium é');
	noError(errorList);
});

test('a vault’s .zip becomes a vault with its folders and settings; a taken name is refused; a deleted vault leaves the list', async ({ page }) => {
	await standInShell(page);
	const errorList = await start(page, { guide: false });
	const byte = (text: string) => new TextEncoder().encode(text);
	const zip = Buffer.from(await makeZip([{ path: 'Study/Class/日历.oi', data: byte('Hello\n') }, { path: 'Study/.oi/Setting.oi', data: byte('') }]).arrayBuffer());
	const file = { name: 'Study 2026-12-27.zip', mimeType: 'application/zip', buffer: zip };
	await page.locator('#fileInput').setInputFiles(file);
	await expect(page.locator('.vault-modal .dialog-input')).toHaveValue('Study');
	await click(page, '.vault-modal [data-answer="Yes"]');
	await expect(vaultName(page)).toHaveText('Study');
	expect(await diskPathList(page, 'Study')).toEqual(['Class', 'Class/日历.oi']);
	expect(await page.evaluate(() => '.oi/Setting.oi' in JSON.parse(localStorage.getItem('Test.Shell')!).Study)).toBe(true);
	// the same name again
	await page.locator('#fileInput').setInputFiles(file);
	await click(page, '.vault-modal [data-answer="Yes"]');
	await expect(page.locator('.vault-modal .dialog-problem')).toContainText('There is a vault “Study”');
	await click(page, '.vault-modal [data-answer="No"]');
	// deleted in the Files app meanwhile
	await page.evaluate(() => localStorage.setItem('Test.Shell', '{}'));
	await page.reload();
	await expect(page.locator('.start')).toBeVisible();
	await expect(page.locator('.start-recent')).toBeHidden();
	noError(errorList);
});

test('quick notes move into a new vault, and Open folder as vault lists the vaults there', async ({ page }) => {
	await standInShell(page);
	const errorList = await start(page, { guide: false });
	await click(page, '[data-action="QuickNote"]');
	await page.locator('.oi-note').first().waitFor();
	await page.keyboard.type('Milk');
	await page.waitForTimeout(1500);
	await click(page, '[data-notice="Move"]');
	await page.locator('.vault-modal .dialog-input').fill('Home');
	await click(page, '.vault-modal [data-answer="Yes"]');
	await expect(vaultName(page)).toHaveText('Home');
	expect((await diskPathList(page, 'Home')).length).toBe(1);
	await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar .vault-button')?.click());
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((item) => item.textContent?.includes('Close vault'))!.click());
	await click(page, '.start [data-action="OpenFolder"]');
	await expect(page.locator('.palette-item')).toHaveText(['Home']);
	await click(page, '.palette-item');
	await expect(vaultName(page)).toHaveText('Home');
	noError(errorList);
});

test('a file saved goes to the share sheet, a link out to the phone’s browser, and the shell hears light or dark', async ({ page }) => {
	await standInShell(page);
	const errorList = await start(page, { guide: false });
	const kept = (name: string) => page.evaluate((name) => localStorage.getItem(name), `Test.${name}`);
	await expect.poll(() => kept('Look')).toBe('Light');
	await click(page, '.start-foot a[href*="github.com"]');
	await expect.poll(() => kept('Opened')).toContain('https://github.com/sponsors/');
	expect(page.context().pages()).toHaveLength(1);
	await click(page, '[data-action="QuickNote"]');
	await page.locator('.oi-note').first().waitFor();
	await page.keyboard.type('Milk');
	await page.waitForTimeout(600);
	await page.keyboard.press('Escape');
	await click(page, '#ribbonPalette');
	await page.locator('.palette-input').fill('Export the note as Markdown');
	await page.keyboard.press('Enter');
	await expect.poll(() => kept('Shared')).toMatch(/\.md: [\s\S]*/);
	noError(errorList);
});

test('a note another app changed while this one was away shows it on coming back; printing and copying go through the shell', async ({ page }) => {
	await standInShell(page);
	const errorList = await start(page, { guide: false });
	const zip = Buffer.from(await makeZip([{ path: 'Study/Plan.oi', data: new TextEncoder().encode('Old plan\n') }]).arrayBuffer());
	await page.locator('#fileInput').setInputFiles({ name: 'Study.zip', mimeType: 'application/zip', buffer: zip });
	await expect(page.locator('.vault-modal .dialog-input')).toHaveValue('Study');
	await click(page, '.vault-modal [data-answer="Yes"]');
	await expect(vaultName(page)).toHaveText('Study');
	await page.evaluate(() => document.querySelector<HTMLElement>('.tree-item[data-path="Plan.oi"]')!.click());
	await expect(page.locator('#note')).toContainText('Old plan');
	const turn = (state: 'hidden' | 'visible') =>
		page.evaluate((state) => {
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
			document.dispatchEvent(new Event('visibilitychange'));
		}, state);
	await turn('hidden');
	await page.waitForTimeout(200);
	await page.evaluate(() => {
		const disk = JSON.parse(localStorage.getItem('Test.Shell')!);
		disk.Study['Plan.oi'] = [...new TextEncoder().encode('New plan from the laptop\n')];
		disk.Study['Added.oi'] = [...new TextEncoder().encode('Added\n')];
		localStorage.setItem('Test.Shell', JSON.stringify(disk));
	});
	await turn('visible');
	await expect(page.locator('#note')).toContainText('New plan from the laptop');
	await expect(page.locator('.tree-item[data-path="Added.oi"]')).toHaveCount(1);
	await page.evaluate(() => window.print());
	await expect.poll(() => page.evaluate(() => localStorage.getItem('Test.Printed'))).toBe('Plan - Study');
	noError(errorList);
});
