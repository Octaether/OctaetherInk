// A scroll box that gets shorter doesn't pull the view: Setting's page when the theme editor shows a shorter
// part, the file tree when a folder near its end closes. The length that went stays at the end and goes as
// you scroll up; going somewhere on purpose (another page of Setting) starts at its top.

import { expect, test } from '@playwright/test';
import { click, noError, openEditor, openNote, start, undo } from './helper';

test('Setting: a shorter part leaves the part tabs where they were; scrolling up takes the space back', async ({ page }) => {
	const errorList = await start(page);
	// (Setting tall enough that the shortest part, and the settings under the editor, are shorter than it)
	await page.setViewportSize({ width: 1360, height: 1300 });
	await page.addStyleTag({ content: '.setting-modal { height: min(1000px, 92vh) !important; }' });
	await openEditor(page, 'Color');
	// the longest part and the shortest, measured (the parts grow as the editor does)
	const heightList: { part: string; height: number }[] = [];
	for (const part of ['Layout', 'Surface', 'Color', 'Type', 'Shape', 'Block']) {
		await click(page, `.theme-editor-nav [data-part="${part}"]`);
		await page.waitForTimeout(150);
		heightList.push({ part, height: await page.evaluate(() => document.querySelector('.theme-editor-part')!.getBoundingClientRect().height) });
	}
	heightList.sort((left, right) => right.height - left.height);
	const long = heightList[0]!.part;
	const short = heightList.at(-1)!.part;
	await click(page, `.theme-editor-nav [data-part="${long}"]`);
	await page.waitForTimeout(300);
	// the part tabs at the top of the view, the long part under them
	await page.evaluate(() => document.querySelector('.theme-editor-nav')!.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(200);
	const navTop = () => page.evaluate(() => Math.round(document.querySelector('.theme-editor-nav')!.getBoundingClientRect().top));
	const kept = () => page.evaluate(() => document.querySelector<HTMLElement>('.setting-modal .setting-body')!.style.getPropertyValue('--oi-scroll-hold'));
	const before = await navTop();
	await click(page, `.theme-editor-nav [data-part="${short}"]`);
	await page.waitForTimeout(300);
	expect(await navTop()).toBe(before);
	expect(await kept()).not.toBe('');
	// back to a long part: it just adds at the end, nothing moves
	await click(page, `.theme-editor-nav [data-part="${long}"]`);
	await page.waitForTimeout(300);
	expect(await navTop()).toBe(before);
	expect(await kept()).toBe('');
	// short again, then scrolled up: the space kept at the end goes
	await click(page, `.theme-editor-nav [data-part="${short}"]`);
	await page.waitForTimeout(300);
	await page.mouse.move(700, 450);
	await page.mouse.wheel(0, -2000);
	await page.waitForTimeout(400);
	expect(await kept()).toBe('');
	// another page of Setting starts at its top
	await click(page, '[data-section="Editor"]');
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => document.querySelector('.setting-modal .setting-body')!.scrollTop)).toBe(0);
	noError(errorList);
});

test('the file tree: a folder at the end closed and opened again leaves the rows where they were', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Classic' } });
	await openNote(page, 'Block/Text.oi');
	await openNote(page, 'Example/Lab.oi');
	// a short window, so the tree scrolls
	await page.setViewportSize({ width: 1360, height: 560 });
	await page.waitForTimeout(300);
	await page.evaluate(() => {
		const box = document.querySelector<HTMLElement>('.sidebar .file-tree')!;
		box.scrollTop = box.scrollHeight;
	});
	await page.waitForTimeout(200);
	const rowTop = (path: string) => page.evaluate((path) => Math.round(document.querySelector(`.sidebar [data-path="${path}"]`)!.getBoundingClientRect().top), path);
	const before = await rowTop('Example');
	// with the pointer, as you would
	await page.locator('.sidebar [data-path="Example"]').click();
	await page.waitForTimeout(300);
	expect(await rowTop('Example')).toBe(before);
	await page.locator('.sidebar [data-path="Example"]').click();
	await page.waitForTimeout(300);
	expect(await rowTop('Example')).toBe(before);
	// nothing kept once the folder's rows are back
	expect(await page.evaluate(() => document.querySelector<HTMLElement>('.sidebar .file-tree')!.style.getPropertyValue('--oi-scroll-hold'))).toBe('');
	noError(errorList);
});

test('Ctrl+Z in the theme editor: the editor never blinks out and stays where it was on screen', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Layout');
	await page.evaluate(() => {
		const box = document.querySelector<HTMLElement>('.setting-body')!;
		box.scrollTop = 900;
	});
	await page.waitForTimeout(300);
	// a change (Folio becomes MyFolio, a card more), then Ctrl+Z (the card goes: the page above gets shorter)
	await click(page, '.theme-editor [data-layout="Ribbon"][data-value="Left"]');
	await page.waitForTimeout(800);
	await page.evaluate(() => {
		const log: { editor: boolean; top: number }[] = [];
		(window as unknown as { log: typeof log }).log = log;
		let count = 0;
		const tick = (): void => {
			log.push({ editor: document.querySelector('.theme-editor') !== null, top: Math.round(document.querySelector('.theme-editor-host')!.getBoundingClientRect().top) });
			if (++count < 30) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	});
	await undo(page);
	await page.waitForTimeout(600);
	const log = await page.evaluate(() => (window as unknown as { log: { editor: boolean; top: number }[] }).log);
	expect(log.every((frame) => frame.editor)).toBe(true);
	expect(new Set(log.map((frame) => frame.top)).size).toBe(1);
	noError(errorList);
});
