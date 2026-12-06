// The chemistry drawing on a phone: a block held and dragged on a Board shrunk to fit keeps the Board's size while
// its arrow follows the finger, and the drawing tool's Elements group has Other (the top bar has no room for it).

import { devices, expect, test } from '@playwright/test';
import { noError, openNote, start } from './helper';

const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
test.use({ ...phone });

test('on a phone: a held block drags its arrow along on a Board shrunk to fit, and Other is in the Elements group', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Chemistry.oi');
	// the mechanism's Board (the one with the hydroxide)
	const board = page.locator('#note .oi-frame[data-oi-type="Board"]').filter({ has: page.locator('text.oi-chem-atom', { hasText: /^OH/ }) }).first();
	await board.scrollIntoViewIfNeeded();
	await page.evaluate(() => document.fonts.ready.then(() => undefined));
	await page.waitForTimeout(500);
	const cdp = await page.context().newCDPSession(page);
	const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0): Promise<void> => void (await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }));
	const hydroxide = (await board.locator('text.oi-chem-atom', { hasText: /^OH/ }).first().boundingBox())!;
	const grab = { x: hydroxide.x + hydroxide.width / 2, y: hydroxide.y + hydroxide.height / 2 };
	/** The start of the arrow nearest `near`, and the width of a label far from the dragged block (the Board's scale). */
	const measure = async (near: { x: number; y: number }): Promise<{ start: { x: number; y: number }; scale: number }> =>
		board.evaluate((element, near) => {
			const startList = [...element.querySelectorAll<SVGPathElement>('.oi-arrow-svg path')].map((path) => path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!));
			const start = startList.sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y))[0]!;
			const label = [...element.querySelectorAll<SVGTextElement>('text.oi-chem-atom')].at(-1)!;
			return { start: { x: start.x, y: start.y }, scale: label.getBoundingClientRect().width };
		}, near);
	const before = await measure(grab);
	// hold, then drag
	await touch('touchStart', grab.x, grab.y);
	await page.waitForTimeout(650);
	for (let step = 1; step <= 8; step++) {
		await touch('touchMove', grab.x + step * 4, grab.y + step * 2);
		await page.waitForTimeout(30);
	}
	await page.waitForTimeout(150);
	const during = await measure({ x: before.start.x + 32, y: before.start.y + 16 });
	expect(Math.abs(during.start.x - before.start.x - 32)).toBeLessThan(3);
	expect(Math.abs(during.start.y - before.start.y - 16)).toBeLessThan(3);
	// the Board kept its size (a Board shrunk to fit stays shrunk while held)
	expect(Math.abs(during.scale - before.scale)).toBeLessThan(0.5);
	await touch('touchEnd');
	await page.waitForTimeout(400);

	// the drawing tool: Other is in the Elements group, and asks in the tool's own popover
	await board.locator('.oi-board-edit').click();
	await page.locator('.oi-tool-bar [data-tool="Chem"]').click();
	await page.locator('.oi-draw-molecule').waitFor();
	const group = page.locator('[data-group="Element"]');
	await group.click();
	await group.click();
	await page.locator('.oi-draw-flyout [data-member="Element:Other"]').click();
	const ask = page.locator('.oi-draw-ask');
	await expect(ask).toBeVisible();
	const box = (await ask.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
	await ask.locator('[data-chip="Si"]').click();
	await expect(ask).toBeHidden();
	noError(errorList);
});
