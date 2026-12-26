// Text between two blocks that aren't text: the gap between two tables shows a line with a + under the
// pointer, and a click opens a paragraph there; left empty, it goes without a blank line. Shift+Enter on a
// selected table opens one below it. On a phone a tap in the gap does it.

import { type Page, devices, expect, test } from '@playwright/test';
import { editorValue, newNote, noError, sourceText, start } from './helper';

const twoTable = 'Table:\n\tA, B\n\t1, 2\n\nTable:\n\tC, D\n\t3, 4\n';
const tableFrame = (page: Page) => page.locator('#note > .oi-frame[data-oi-type="Table"]');

/** The middle of the gap between the two tables. */
async function gapPoint(page: Page): Promise<{ x: number; y: number }> {
	const first = (await tableFrame(page).nth(0).boundingBox())!;
	const second = (await tableFrame(page).nth(1).boundingBox())!;
	return { x: first.x + first.width / 2, y: (first.y + first.height + second.y) / 2 };
}

test('the gap between two tables: a line under the pointer, a paragraph on a click', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, twoTable);
	await tableFrame(page).nth(1).waitFor();
	await page.waitForTimeout(1500);
	const point = await gapPoint(page);
	await page.mouse.move(point.x, point.y - 40);
	await page.mouse.move(point.x, point.y);
	await expect(page.locator('.gap-line')).toBeVisible();
	// the pointing hand says a click does something there
	expect(await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, point)).toBe('pointer');
	await page.mouse.click(point.x, point.y);
	await page.waitForTimeout(300);
	expect(await editorValue(page)).toBe('');
	await page.keyboard.type('Between the tables');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).trim()).toBe('Table:\n\tA, B\n\t1, 2\n\nBetween the tables\n\nTable:\n\tC, D\n\t3, 4');
	noError(errorList);
});

test('left empty, the paragraph goes with no blank line; Shift+Enter on a selected table opens one below it', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, twoTable);
	await tableFrame(page).nth(1).waitFor();
	await page.waitForTimeout(1500);
	const point = await gapPoint(page);
	await page.mouse.move(point.x, point.y);
	await page.mouse.click(point.x, point.y);
	await page.waitForTimeout(300);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).trim()).toBe(twoTable.trim());
	// the second table selected from the keyboard (Esc out of the paragraph left nothing selected)
	await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	const second = tableFrame(page).nth(1);
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await page.waitForTimeout(200);
	expect(await second.getAttribute('data-oi-selected')).not.toBeNull();
	await page.keyboard.press('Shift+Enter');
	await page.waitForTimeout(300);
	await page.keyboard.type('Under the second');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).trim()).toBe(`${twoTable.trim()}\n\nUnder the second`);
	noError(errorList);
});

test.describe('on a phone', () => {
	const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
	test.use({ ...phone });

	test('a tap in the gap between two tables opens a paragraph there', async ({ page }) => {
		const errorList = await start(page);
		await newNote(page, twoTable);
		await tableFrame(page).nth(1).waitFor();
		await page.waitForTimeout(1500);
		await tableFrame(page).nth(1).scrollIntoViewIfNeeded();
		const point = await gapPoint(page);
		await page.touchscreen.tap(point.x, point.y);
		await page.waitForTimeout(400);
		expect(await editorValue(page)).toBe('');
		await page.keyboard.type('Tapped');
		await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
		await page.waitForTimeout(400);
		expect(await sourceText(page)).toContain('Table:\n\tA, B\n\t1, 2\n\nTapped\n\nTable:\n\tC, D\n\t3, 4');
		noError(errorList);
	});
});
