// Dragging: what is dragged (a tag, a status chip) has a copy under the pointer, set down where it lands.

import { expect, test } from '@playwright/test';
import { noError, openNote, start } from './helper';

test('a tag dragged has a copy under the pointer, set down where it lands', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	const pillList = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.oi-property .oi-pill .oi-pill-text')].map((item) => item.textContent?.replace(/^#/, '')));
	expect(await pillList()).toEqual(['Guide', 'Basic']);
	const first = (await page.locator('.oi-property .oi-pill').first().boundingBox())!;
	const second = (await page.locator('.oi-property .oi-pill').nth(1).boundingBox())!;
	await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2);
	await page.mouse.down();
	await page.mouse.move(second.x - 10, second.y + second.height / 2, { steps: 4 });
	await page.mouse.move(first.x + 4, first.y + first.height / 2, { steps: 6 });
	const ghost = await page.evaluate(() => {
		const copy = document.querySelector<HTMLElement>('.oi-drag-ghost');
		return copy ? { text: copy.textContent, left: Math.round(copy.getBoundingClientRect().left), background: getComputedStyle(copy).backgroundColor } : undefined;
	});
	expect(ghost?.text).toContain('Basic');
	expect(ghost!.left).toBeLessThan(second.x - 10);
	expect(ghost!.background).not.toBe('rgba(0, 0, 0, 0)');
	await page.mouse.up();
	await page.waitForTimeout(400);
	expect(await page.locator('.oi-drag-ghost').count()).toBe(0);
	expect(await pillList()).toEqual(['Basic', 'Guide']);
	noError(errorList);
});
