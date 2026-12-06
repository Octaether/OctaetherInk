// Dragging: what is dragged (a tag, a status chip) has a copy under the pointer, set down where it lands.

import { expect, test } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start } from './helper';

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

test('property rows picked and dragged out make a Property block of their own; dropped on another, they join it', async ({ page }) => {
	const errorList = await start(page);
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'Property:\n\tCourse: CHEM\n\tTerm: Fall\n\tRoom: 101\n\nFirst paragraph.\n\nSecond paragraph.\n\nThird paragraph.');
	const kind = (name: string) => page.locator(`.oi-property-row[data-key="${name}"] .oi-property-kind`);
	await kind('Term').click({ modifiers: ['Shift'] });
	await kind('Room').click({ modifiers: ['Shift'] });
	const from = (await kind('Term').boundingBox())!;
	const second = (await page.locator('#note > .oi-frame', { hasText: 'Second paragraph' }).boundingBox())!;
	// a plain drag on a row moves nothing; Alt + drag moves it, as it moves a block
	await page.mouse.move(from.x + 8, from.y + 8);
	await page.mouse.down();
	for (let step = 1; step <= 10; step++) await page.mouse.move(from.x + 8 + step * 5, from.y + 8 + ((second.y + second.height - 4 - from.y) * step) / 10);
	await page.mouse.up();
	expect((await sourceText(page)).replace(/^---[\s\S]*?---\n+/, '')).toContain('Property:\n\tCourse: CHEM\n\tTerm: Fall\n\tRoom: 101\n');
	await page.keyboard.press('Escape');
	await page.keyboard.down('Alt');
	await page.mouse.move(from.x + 8, from.y + 8);
	await page.mouse.down();
	for (let step = 1; step <= 20; step++) await page.mouse.move(from.x + 8 + step * 5, from.y + 8 + ((second.y + second.height - 4 - from.y) * step) / 20);
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	const body = (await sourceText(page)).replace(/^---[\s\S]*?---\n+/, '');
	expect(body).toContain('Property:\n\tCourse: CHEM\n\nFirst paragraph.\n\nSecond paragraph.\n\nProperty:\n\tTerm: Fall\n\tRoom: 101\n\nThird paragraph.');
	// its rows picked and dragged (Alt) onto the first: one block again
	await kind('Term').click({ modifiers: ['Shift'] });
	await kind('Room').click({ modifiers: ['Shift'] });
	const made = (await page.locator('.oi-frame[data-oi-type="Property"]').nth(1).boundingBox())!;
	const first = (await page.locator('.oi-frame[data-oi-type="Property"]').first().boundingBox())!;
	await page.keyboard.down('Alt');
	await page.mouse.move(made.x + 200, made.y + 10);
	await page.mouse.down();
	for (let step = 1; step <= 15; step++) await page.mouse.move(made.x + 200, made.y + 10 + ((first.y + 20 - made.y - 10) * step) / 15);
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	expect((await sourceText(page)).replace(/^---[\s\S]*?---\n+/, '')).toContain('Property:\n\tCourse: CHEM\n\tTerm: Fall\n\tRoom: 101\n\nFirst paragraph.');
	noError(errorList);
});

test('Enter on an empty line keeps the space: empty paragraphs between blocks stay, as blank lines in the file', async ({ page }) => {
	const errorList = await start(page);
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'One.\n\nTwo.');
	await page.locator('#note > .oi-frame', { hasText: 'One.' }).click();
	await page.keyboard.press('End');
	for (let count = 0; count < 3; count++) await page.keyboard.press('Enter');
	await page.keyboard.type('Middle.');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	const body = async () => (await sourceText(page)).replace(/^---[\s\S]*?---\n+/, '').trim();
	expect(await body()).toBe('One.\n\n\n\n\n\nMiddle.\n\nTwo.');
	// the empty lines are one box: an arrow goes from line to line in it, words typed there split it, and deleted they join it
	const frame = page.locator('#note > .oi-frame');
	await frame.filter({ hasText: 'Middle.' }).click();
	await page.keyboard.press('ArrowUp');
	await expect(frame).toHaveCount(4);
	await expect(page.locator('[data-oi-space-open]')).toHaveCount(1);
	await page.keyboard.press('ArrowUp');
	await page.keyboard.type('new');
	expect(await body()).toBe('One.\n\nnew\n\n\n\nMiddle.\n\nTwo.');
	await frame.filter({ hasText: 'new' }).click();
	await page.keyboard.press('End');
	for (let count = 0; count < 3; count++) await page.keyboard.press('Backspace');
	await expect(page.locator('[data-oi-space-open]')).toHaveCount(1);
	await page.keyboard.press('ArrowUp');
	await expect(frame).toHaveCount(3);
	expect(await body()).toBe('One.\n\n\n\n\n\nMiddle.\n\nTwo.');
	// a note written with blank lines between blocks: that much space there
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'Up.\n\n\n\n\n\nDown.');
	await expect(page.locator('#note > .oi-frame', { hasText: 'Down.' })).toHaveAttribute('data-oi-space', '2');
	noError(errorList);
});
