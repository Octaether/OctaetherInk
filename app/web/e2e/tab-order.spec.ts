// Tabs as in Chrome: the ones opened from a note line up after it in the order opened (the first nearest),
// another tab in front starts that afresh, and a new note's tab goes last. A note left in a tab keeps its
// place: a double-click in the sidebar (its first click showed the note here) and Back both return to it.

import { type Page, expect, test } from '@playwright/test';
import { noError, openNote, start } from './helper';

const titleList = (page: Page): Promise<string[]> => page.locator('#tabBar .tab-title').allTextContents();
const frame = (page: Page, index: number) => page.locator('#note > .oi-frame').nth(index);

async function openBehind(page: Page, path: string): Promise<void> {
	await page.locator(`.sidebar [data-path="${path}"]`).click({ modifiers: ['Control'] });
	await page.waitForTimeout(250);
}

/** Plot's guide note, with a block halfway down at the top of the view; where that block's top is. */
async function scrolledPlot(page: Page): Promise<number> {
	await openNote(page, 'Block/Plot.oi');
	await page.locator('#note .oi-frame[data-oi-type="Plot"]').first().waitFor();
	await page.waitForTimeout(800);
	await frame(page, 14).evaluate((element) => element.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(300);
	return frame(page, 14).evaluate((element) => element.getBoundingClientRect().top);
}

test('tabs opened from a note line up after it, first opened nearest; a new note goes last', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Math.oi');
	for (const path of ['Block/Table.oi', 'Block/Code.oi', 'Block/Plot.oi']) await openBehind(page, path);
	expect(await titleList(page)).toEqual(['Math', 'Table', 'Code', 'Plot']);
	// another tab in front: what it opens goes right after it
	await page.locator('#tabBar .tab', { hasText: 'Table' }).click();
	await page.waitForTimeout(200);
	await openBehind(page, 'Block/Text.oi');
	await openBehind(page, 'Block/Board.oi');
	expect(await titleList(page)).toEqual(['Math', 'Table', 'Text', 'Board', 'Code', 'Plot']);
	// a new note: last, as Chrome's new tab
	await page.locator('#ribbonNew').click();
	await page.waitForTimeout(400);
	const list = await titleList(page);
	expect(list.slice(0, 6)).toEqual(['Math', 'Table', 'Text', 'Board', 'Code', 'Plot']);
	expect(list).toHaveLength(7);
	noError(errorList);
});

test('a double-click in the sidebar opens a tab of its own, and the note it showed over is where it was', async ({ page }) => {
	const errorList = await start(page);
	const before = await scrolledPlot(page);
	await page.locator('.sidebar [data-path="Block/Math.oi"]').dblclick();
	await page.waitForTimeout(800);
	expect(await titleList(page)).toEqual(['Plot', 'Math']);
	await page.locator('#tabBar .tab', { hasText: 'Plot' }).click();
	await page.waitForTimeout(1800);
	const after = await frame(page, 14).evaluate((element) => element.getBoundingClientRect().top);
	expect(Math.abs(after - before)).toBeLessThan(4);
	noError(errorList);
});

test('Back returns to where you were in the note, not its top', async ({ page }) => {
	const errorList = await start(page);
	const before = await scrolledPlot(page);
	await page.locator('.sidebar [data-path="Block/Math.oi"]').click();
	await page.waitForTimeout(600);
	await page.locator('#viewBack').click();
	await page.waitForTimeout(1800);
	expect(await page.locator('#tabBar .tab-title').allTextContents()).toEqual(['Plot']);
	const after = await frame(page, 14).evaluate((element) => element.getBoundingClientRect().top);
	expect(Math.abs(after - before)).toBeLessThan(4);
	noError(errorList);
});
