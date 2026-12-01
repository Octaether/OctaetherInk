// A vault that is a folder (an OPFS folder stands in for the folder picker), with the folder watcher on;
// the vaults opened before, in every place they are listed; and tabs, whose notes stay drawn while
// another is in front.

import { type Page, expect, test } from '@playwright/test';
import { click, noError, openNote, start } from './helper';

/**
 * Before the app starts: the folder picker gives `name` (a new OPFS folder with one note), and the app's
 * State store lives in page memory, so the folder's handle is kept (Chromium crashes reading an OPFS
 * handle back from IndexedDB).
 */
async function standInFolder(page: Page, name: string): Promise<void> {
	await page.addInitScript((name) => {
		const stateMap = new Map<IDBValidKey, unknown>();
		const answer = (result: unknown): IDBRequest => {
			const request = { result, error: null, onsuccess: null as null | (() => void), onerror: null };
			setTimeout(() => request.onsuccess?.(), 0);
			return request as unknown as IDBRequest;
		};
		const { put, get, delete: remove } = IDBObjectStore.prototype;
		IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
			if (this.name !== 'State') return key === undefined ? put.call(this, value) : put.call(this, value, key);
			stateMap.set(key!, value);
			return answer(key);
		};
		IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
			return this.name === 'State' ? answer(stateMap.get(key as IDBValidKey)) : get.call(this, key);
		};
		IDBObjectStore.prototype.delete = function (key: IDBValidKey | IDBKeyRange) {
			if (this.name !== 'State') return remove.call(this, key);
			stateMap.delete(key as IDBValidKey);
			return answer(undefined);
		};
		(window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker = async () => {
			const root = await navigator.storage.getDirectory();
			await root.removeEntry(name, { recursive: true }).catch(() => undefined);
			const vault = await root.getDirectoryHandle(name, { create: true });
			const writable = await (await vault.getFileHandle('First.oi', { create: true })).createWritable();
			await writable.write('Hello\n');
			await writable.close();
			return vault;
		};
	}, name);
}

test('a new folder in a folder vault stays to be named, though the watcher hears it made', async ({ page }) => {
	await standInFolder(page, 'Watched');
	const errorList = await start(page, { guide: false });
	test.skip(!(await page.evaluate(() => 'FileSystemObserver' in window)), 'no folder watcher in this browser');
	await click(page, '[data-action="OpenFolder"]');
	await page.locator('.sidebar [data-path="First.oi"]').waitFor();
	await page.waitForTimeout(500);
	await click(page, '.sidebar [data-action="NewFolder"]');
	await page.locator('.tree-rename').waitFor();
	// the watcher hears the folder made and the tree draws again: the name field stays, still focused
	await page.waitForTimeout(1500);
	expect(await page.locator('.tree-rename').count()).toBe(1);
	await page.keyboard.type('Physics');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(800);
	expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sidebar .tree-folder')].map((item) => item.dataset.path))).toEqual(['Physics']);
	noError(errorList);
});

test('a vault that can’t be found leaves every list at once; an × in the sidebar or the vault menu takes one off', async ({ page }) => {
	await standInFolder(page, 'Test Vault');
	const errorList = await start(page, { guide: false });
	const sidebarList = () => page.evaluate(() => [...document.querySelectorAll('.sidebar-empty-item .sidebar-empty-link span')].map((item) => item.textContent));
	const startList = () => page.evaluate(() => [...document.querySelectorAll('.start-recent-item .start-link span')].map((item) => item.textContent));
	// open the folder, and the welcome guide's quick notes so there is a second vault in the list
	await click(page, '[data-action="OpenFolder"]');
	await page.locator('.sidebar [data-path="First.oi"]').waitFor();
	await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar .vault-button')?.click());
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((item) => item.textContent?.includes('Close vault'))!.click());
	await page.locator('.start-recent-item').first().waitFor();
	await page.waitForTimeout(300);
	expect(await sidebarList()).toEqual(['Test Vault']);
	expect(await startList()).toEqual(['Test Vault']);
	// renamed or moved on disk: opening it from the sidebar fails, and both lists drop it
	await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('Test Vault', { recursive: true }));
	await click(page, '.sidebar-empty-item .sidebar-empty-link');
	await page.waitForTimeout(600);
	expect(await sidebarList()).toEqual([]);
	expect(await startList()).toEqual([]);
	// the × in the sidebar: off both lists, nothing deleted
	await click(page, '[data-action="OpenFolder"]');
	await page.locator('.sidebar [data-path="First.oi"]').waitFor();
	await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar .vault-button')?.click());
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((item) => item.textContent?.includes('Close vault'))!.click());
	await page.locator('.sidebar-empty-item').first().waitFor({ state: 'attached' });
	await click(page, '.sidebar-empty-remove');
	await page.waitForTimeout(300);
	expect(await sidebarList()).toEqual([]);
	expect(await startList()).toEqual([]);
	expect(await page.evaluate(async () => Boolean(await (await navigator.storage.getDirectory()).getDirectoryHandle('Test Vault').catch(() => undefined)))).toBe(true);
	// the vault menu's ×: the row goes, the menu stays open
	await click(page, '[data-action="QuickNote"]');
	await page.waitForTimeout(500);
	await click(page, '[data-action="OpenFolder"]');
	await page.locator('.sidebar [data-path="First.oi"]').waitFor();
	await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar .vault-button')?.click());
	const quickRow = page.locator('.menu-item', { has: page.locator('.menu-remove') });
	expect(await quickRow.count()).toBe(1);
	await quickRow.locator('.menu-remove').click();
	await page.waitForTimeout(300);
	expect(await page.locator('.menu-remove').count()).toBe(0);
	expect(await page.locator('.menu').count()).toBe(1);
	noError(errorList);
});

test('a tab switched back to shows its note as it was drawn, not drawn again', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Plot.oi');
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').first();
	await plot.waitFor();
	await plot.evaluate((element) => ((element as HTMLElement & { kept?: boolean }).kept = true));
	// Welcome in a tab of its own (Ctrl+click: behind), then in front
	await page.locator('.sidebar [data-path="Welcome.oi"]').click({ modifiers: ['Control'] });
	await page.waitForTimeout(300);
	await page.locator('#tabBar .tab', { hasText: 'Welcome' }).click();
	await page.waitForTimeout(400);
	expect(await page.locator('#tabBar .tab.active .tab-title').textContent()).toBe('Welcome');
	await page.locator('#tabBar .tab', { hasText: 'Plot' }).click();
	await page.waitForTimeout(200);
	expect(await page.locator('#note .oi-frame[data-oi-type="Plot"]').first().evaluate((element) => (element as HTMLElement & { kept?: boolean }).kept)).toBe(true);
	noError(errorList);
});
