// Another app writing the vault's files while a note is open (Claude Code in the vault folder): the app's
// own saves while you type never read as such a change; one on other lines than yours goes in beside
// yours, the view and the editor staying where they were. And a tab switched back to comes back to the
// block that was at the top, after its math and plots have drawn.

import { type Page, expect, test } from '@playwright/test';
import { click, editorValue, noError, openNote, start } from './helper';

/** The folder picker gives a new OPFS folder `name` with one note, Long.oi (see folder-vault.spec.ts). */
async function standInFolder(page: Page, name: string, text: string): Promise<void> {
	await page.addInitScript(
		([name, text]) => {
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
				const writable = await (await vault.getFileHandle('Long.oi', { create: true })).createWritable();
				await writable.write(text);
				await writable.close();
				return vault;
			};
		},
		[name, text] as const,
	);
}

/** As another app would: the file read and written straight in the folder. */
function writeOutside(page: Page, folder: string, change: (text: string) => string): Promise<void> {
	return page.evaluate(
		async ([folder, source]) => {
			const vault = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder);
			const handle = await vault.getFileHandle('Long.oi');
			const text = await (await handle.getFile()).text();
			const next = new Function('text', `return (${source})(text)`)(text) as string;
			const writable = await handle.createWritable();
			await writable.write(next);
			await writable.close();
		},
		[folder, change.toString()] as const,
	);
}

const toastText = (page: Page) => page.locator('.toast').allTextContents();
const longText = `${Array.from({ length: 60 }, (_, index) => `Paragraph ${index + 1} with enough words to make a line of its own.`).join('\n\n')}\n`;

test('typing fast with saves going on never reads as another app’s change; one on other lines goes in beside yours', async ({ page }) => {
	await standInFolder(page, 'Outside', longText);
	const errorList = await start(page, { guide: false });
	test.skip(!(await page.evaluate(() => 'FileSystemObserver' in window)), 'no folder watcher in this browser');
	await click(page, '[data-action="OpenFolder"]');
	await page.locator('.sidebar [data-path="Long.oi"]').waitFor();
	await click(page, '.sidebar [data-path="Long.oi"]');
	await page.locator('#note .oi-frame').first().waitFor();
	await page.waitForTimeout(400);
	// Paragraph 30 in the middle of the window, opened
	const target = page.locator('#note .oi-frame', { hasText: 'Paragraph 30 ' }).first();
	await target.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await page.waitForTimeout(200);
	const box = (await target.boundingBox())!;
	await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
	await page.keyboard.press('End');
	// typing for a few seconds, with pauses long enough for autosaves (600 ms) in between
	for (let round = 0; round < 6; round++) {
		await page.keyboard.type(' more', { delay: 30 });
		await page.waitForTimeout(round % 2 ? 700 : 150);
	}
	await page.waitForTimeout(1200);
	expect((await toastText(page)).filter((text) => /another app|outside the app/.test(text))).toEqual([]);
	// another app changes paragraph 2 while yours still has unsaved words
	await page.keyboard.type(' typed');
	const top = await target.evaluate((element) => element.getBoundingClientRect().top);
	await writeOutside(page, 'Outside', (text) => text.replace('Paragraph 2 with', 'Paragraph 2, changed by another app, with'));
	await page.waitForTimeout(1500);
	expect(await toastText(page)).toEqual([]);
	// both in the note, the editor still open with the caret at the end, the view where it was
	expect(await page.locator('#note .oi-frame', { hasText: 'changed by another app' }).count()).toBe(1);
	expect(await editorValue(page)).toMatch(/more typed$/);
	expect(Math.abs((await target.evaluate((element) => element.getBoundingClientRect().top)) - top)).toBeLessThan(3);
	await page.keyboard.type('!');
	expect(await editorValue(page)).toMatch(/more typed!$/);
	// and saved so
	await page.waitForTimeout(1500);
	const file = await page.evaluate(async () => {
		const vault = await (await navigator.storage.getDirectory()).getDirectoryHandle('Outside');
		return (await (await vault.getFileHandle('Long.oi')).getFile()).text();
	});
	expect(file).toContain('changed by another app');
	expect(file).toMatch(/more typed!/);
	noError(errorList);
});

test('a tab switched back to comes back to the block at the top of its view', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Plot.oi');
	await page.locator('#note .oi-frame[data-oi-type="Plot"]').first().waitFor();
	await page.waitForTimeout(800);
	// a block halfway down at the top of the view
	const anchor = page.locator('#note > .oi-frame').nth(14);
	await anchor.evaluate((element) => element.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(300);
	const before = await anchor.evaluate((element) => element.getBoundingClientRect().top);
	// many other notes in tabs, so this one isn't kept drawn, then back to it
	for (const path of ['Welcome.oi', 'Block/Math.oi', 'Block/Table.oi', 'Block/Chemistry.oi', 'Block/Code.oi', 'Block/Calendar.oi', 'Block/Text.oi', 'Block/Board.oi']) {
		// in a tab of its own, then in front
		await page.locator(`.sidebar [data-path="${path}"]`).click({ modifiers: ['Control'] });
		await page.waitForTimeout(200);
		await page.locator('#tabBar .tab').last().click();
		await page.waitForTimeout(250);
	}
	await page.locator('#tabBar .tab', { hasText: 'Plot' }).click();
	await page.waitForTimeout(1800);
	const after = await page.locator('#note > .oi-frame').nth(14).evaluate((element) => element.getBoundingClientRect().top);
	expect(Math.abs(after - before)).toBeLessThan(4);
	noError(errorList);
});
