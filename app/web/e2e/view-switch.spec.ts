// Switching between the Source and the Edit views keeps what is at the top of the view: the line in Source,
// the block it is in on the page, both ways. (The page used to keep the pixels: from a long Source view
// that is far below the page's end, and the page jumped to its bottom, then grew as its blocks drew.)

import { type Page, expect, test } from '@playwright/test';
import { newNote, noError, pressMode, start } from './helper';

// paragraphs with an equation every tenth, so the two views' heights don't match line for line
const text = Array.from({ length: 120 }, (_, index) => (index % 10 === 9 ? `Math: x^{${index + 1}} + \\frac{1}{${index + 1}}` : `Line ${index + 1} of the note.`)).join('\n\n') + '\n';

/** The text at the top of the view, in whichever view shows. */
function topText(page: Page): Promise<string> {
	return page.evaluate(() => {
		const box = document.getElementById('viewContent')!;
		const rect = box.getBoundingClientRect();
		const source = document.getElementById('sourceHost')!;
		if (!source.hidden) {
			// the first line of words from the top (blank lines are between them)
			const line = [...source.querySelectorAll<HTMLElement>('.cm-line, .source-line')].find((item) => item.getBoundingClientRect().bottom > rect.top + 1 && /Line \d+/.test(item.textContent ?? ''));
			return line?.textContent ?? '';
		}
		const frame = [...document.querySelectorAll<HTMLElement>('#note > .oi-frame')].find((item) => item.getBoundingClientRect().bottom > rect.top + 1 && /Line \d+/.test(item.textContent ?? ''));
		return frame?.textContent ?? '';
	});
}

const lineNumber = (value: string): number => Number(/Line (\d+)/.exec(value)?.[1] ?? NaN);

test('Source to Edit and back keeps the same part of the note at the top', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, text);
	// Edit: line 81 at the top (scrolled while the place carried from Source is still held: the hold gives way)
	await page.locator('#note > .oi-frame', { hasText: 'Line 81 of' }).evaluate((element) => element.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(300);
	expect(lineNumber(await topText(page))).toBe(81);
	await pressMode(page, 'Source');
	await page.waitForTimeout(600);
	expect(Math.abs(lineNumber(await topText(page)) - 81)).toBeLessThanOrEqual(1);
	// Source: further up, then back to the page
	await page.evaluate(() => {
		const box = document.getElementById('viewContent')!;
		box.scrollTop = box.scrollTop * 0.5;
	});
	await page.waitForTimeout(300);
	const sourceTop = lineNumber(await topText(page));
	expect(sourceTop).toBeGreaterThan(5);
	await pressMode(page, 'Edit');
	await page.waitForTimeout(1500);
	const box = await page.evaluate(() => {
		const element = document.getElementById('viewContent')!;
		return { top: element.scrollTop, most: element.scrollHeight - element.clientHeight };
	});
	// not at the page's end, and the same lines at the top
	expect(box.most - box.top).toBeGreaterThan(200);
	expect(Math.abs(lineNumber(await topText(page)) - sourceTop)).toBeLessThanOrEqual(2);
	noError(errorList);
});
