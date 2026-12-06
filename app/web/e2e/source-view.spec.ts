// The Source view on the live editor: colors and line numbers, a block's lines folded under its header,
// Find marks, math typed in a Math block (the \ list's symbols), and Ctrl+Z going to the note's own history.

import { expect, test, type Page } from '@playwright/test';
import { noError, openNote, start } from './helper';

const sourceValue = (page: Page) => page.evaluate(() => document.querySelector<HTMLTextAreaElement>('#sourceHost .source-editor')?.value ?? '');

async function openSource(page: Page): Promise<void> {
	await page.waitForTimeout(1200);
	await page.locator('#modeSource').click();
	await page.locator('#sourceHost .source-live .cm-content').waitFor();
}

test('colors, line numbers, and a block folded under its header', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await openSource(page);
	const source = page.locator('#sourceHost .source-live');
	await expect(source.locator('.cm-lineNumbers .cm-gutterElement', { hasText: /^1$/ })).toHaveCount(1);
	await expect(source.locator('.s-type').first()).toBeVisible();
	// the callout's header: its marker folds its lines away, and back
	const header = source.locator('.cm-line', { hasText: 'Callout {Kind: Tip}: Three minutes' });
	const box = (await header.boundingBox())!;
	const lineCount = await source.locator('.cm-line').count();
	const marker = source.locator('.source-fold-gutter .cm-gutterElement').filter({ has: page.locator('.source-fold') }).nth(1);
	await page.mouse.move(box.x - 20, box.y + box.height / 2);
	await marker.click();
	await expect(source.locator('.source-fold-mark')).toHaveCount(1);
	expect(await source.locator('.cm-line').count()).toBeLessThan(lineCount);
	await source.locator('.source-fold-closed').click();
	await expect(source.locator('.source-fold-mark')).toHaveCount(0);
	// the text is the note's, whatever is drawn
	expect(await sourceValue(page)).toContain('Callout {Kind: Tip}: Three minutes, then pick what you need\n\t1. Read [[Write]] first');
	noError(errorList);
});

test('Find marks its matches in the live Source view', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await openSource(page);
	await page.keyboard.press('Control+f');
	await expect(page.getByLabel('Find in note')).toBeFocused();
	await page.keyboard.type('Callout');
	await page.waitForTimeout(500);
	expect(await page.locator('#sourceHost mark.s-find').count()).toBeGreaterThan(0);
	await expect(page.locator('#sourceHost mark.s-find-current')).toHaveCount(1);
	noError(errorList);
});

test('math typed in a Math block of the Source view; Ctrl+Z steps through the note’s own history', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await openSource(page);
	await page.locator('#sourceHost .cm-content').focus();
	await page.keyboard.press('Control+End');
	await page.waitForTimeout(300);
	await page.keyboard.type('\nMath: 2\\pi)');
	await expect.poll(() => sourceValue(page)).toMatch(/\nMath: 2π\)$/);
	// not in a paragraph
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await page.keyboard.type('A \\pi) here');
	await expect.poll(() => sourceValue(page)).toMatch(/\nA \\pi\) here$/);
	// the note hears it a moment later; Ctrl+Z takes the last step back
	await page.waitForTimeout(1300);
	await page.keyboard.type(' and more');
	await page.waitForTimeout(500);
	await page.keyboard.press('Control+z');
	await expect.poll(() => sourceValue(page)).toMatch(/\nA \\pi\) here$/);
	await page.keyboard.press('Control+Shift+z');
	await expect.poll(() => sourceValue(page)).toMatch(/ here and more$/);
	// and the drawn note has it
	await page.locator('#modeEdit').click();
	await expect(page.locator('#note .oi-frame[data-oi-type="Math"]').last()).toContainText('2π');
	noError(errorList);
});
