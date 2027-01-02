// Lists type as in Obsidian: Tab and Shift+Tab nest and un-nest an item wherever the caret is in it,
// Backspace right after the bullet takes the bullet away (the line keeps its place), once more comes out
// a level; numbers count on. Item 10 of a numbered list doesn't move when it opens. Tab never leaves the
// page for the app's buttons.

import { devices, expect, test, type Page } from '@playwright/test';
import { editorValue, newNote, noError, sourceText, start } from './helper';

const frameOfText = (page: Page, text: string) => page.locator('#note .oi-frame[data-oi-type="Text"]', { hasText: text }).last();

/** Opens a list item with the caret at the end of its words. */
async function openItem(page: Page, text: string): Promise<void> {
	const box = (await frameOfText(page, text).locator('li, p').first().boundingBox())!;
	await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
	await page.waitForTimeout(300);
	await page.keyboard.press('End');
}

test('Tab, Shift+Tab, and Backspace in a list, as in Obsidian', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, '- alpha\n- beta\n- gamma\n');
	await openItem(page, 'beta');
	// Tab with the caret at the end of the words nests it
	await page.keyboard.press('Tab');
	await page.waitForTimeout(250);
	expect(await editorValue(page)).toBe('- beta');
	await page.keyboard.type('!');
	expect(await editorValue(page)).toBe('- beta!');
	// the focus stayed in the note
	expect(await page.evaluate(() => Boolean(document.activeElement?.closest('#note')))).toBe(true);
	await page.keyboard.press('Shift+Tab');
	await page.waitForTimeout(250);
	await page.keyboard.press('Tab');
	await page.waitForTimeout(250);
	// Backspace right after the bullet: the bullet goes, the line stays nested
	await page.keyboard.press('Home');
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(250);
	expect(await editorValue(page)).toBe('beta!');
	// once more at its start: out a level
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(250);
	expect(await editorValue(page)).toBe('beta!');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).trim()).toMatch(/^- alpha\n+beta!\n+- gamma$/);
	noError(errorList);
});

test('numbers count on after Enter and Tab; item 10 doesn’t move when it opens', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, `${Array.from({ length: 12 }, (_, index) => `${index + 1}. item ${index + 1}`).join('\n')}\n`);
	const tenth = frameOfText(page, 'item 10');
	const eleventh = frameOfText(page, 'item 11');
	const textTop = async (): Promise<number> => (await eleventh.boundingBox())!.y;
	const before = { next: await textTop(), height: (await tenth.boundingBox())!.height };
	await openItem(page, 'item 10');
	expect(await editorValue(page)).toBe('10. item 10');
	await page.waitForTimeout(200);
	const after = { next: await textTop(), height: (await tenth.boundingBox())!.height };
	expect(Math.abs(after.height - before.height), JSON.stringify({ before, after })).toBeLessThan(2);
	expect(Math.abs(after.next - before.next)).toBeLessThan(2);
	// the caret at the number itself shows it as typed, still without moving the line below
	await page.keyboard.press('Home');
	await page.waitForTimeout(200);
	expect(Math.abs((await textTop()) - before.next)).toBeLessThan(2);
	// Enter in the middle: the rest counts on
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('new');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	const text = await sourceText(page);
	expect(text).toContain('10. item 10\n11. new\n12. item 11\n13. item 12');
	noError(errorList);
});

test('Tab after Esc stays in the page', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, 'First paragraph\n\nSecond paragraph\n');
	await openItem(page, 'Second paragraph');
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(200);
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await page.waitForTimeout(200);
	// no button of the app took the focus
	expect(await page.evaluate(() => document.activeElement?.closest('button, .ribbon, .sidebar, .tab-bar') === null)).toBe(true);
	noError(errorList);
});

test.describe('on a tablet', () => {
	const { defaultBrowserType: _, ...tablet } = devices['Galaxy Tab S4'];
	test.use({ ...tablet });

	test('a list item being typed in has Indent and Outdent over the keyboard', async ({ page }) => {
		const errorList = await start(page);
		await newNote(page, '- alpha\n- beta\n');
		await page.waitForTimeout(1500);
		const beta = frameOfText(page, 'beta').locator('li').first();
		const box = (await beta.boundingBox())!;
		await page.touchscreen.tap(box.x + box.width - 4, box.y + box.height / 2);
		await page.waitForTimeout(400);
		const bar = page.locator('.list-bar');
		await expect(bar).toBeVisible();
		await bar.locator('[data-step="1"]').tap();
		await page.waitForTimeout(300);
		// still typing in it, now nested
		expect(await editorValue(page)).toBe('- beta');
		expect(await sourceText(page)).toContain('- alpha\n\t- beta');
		noError(errorList);
	});
});
