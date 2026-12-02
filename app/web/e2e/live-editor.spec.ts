// The live editor (a paragraph typed in CodeMirror): Markdown marks hidden until the caret is in them,
// {Math: …} drawn and opened in the line, a preview box above the line (never over the \ list), bullets
// and headings drawn; and its seams: Enter, Backspace, arrows between blocks, Ctrl+Z, Chinese input.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, start, undo, sourceText } from './helper';

const editor = '[data-oi-editing] .oi-source';
const editorValue = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.value ?? '', editor);
const caret = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.selectionStart ?? -1, editor);
/** What the editor shows: its lines' text as drawn (hidden marks aren't there). */
const shown = (page: Page) => page.locator(`${editor} .cm-content`).evaluate((element) => (element as HTMLElement).innerText);

/** A new empty paragraph at the end of the note, in the live editor. */
async function newLine(page: Page): Promise<void> {
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	await page.waitForTimeout(200);
	const box = await page.locator('#note > .oi-frame').last().boundingBox();
	const viewport = page.viewportSize()!;
	await page.mouse.click(box!.x + 40, Math.min(box!.y + box!.height + 24, viewport.height - 40));
	await page.locator(`${editor}.oi-source-live .cm-content`).waitFor();
}

test('marks hidden until the caret is in them; {Math: …} drawn, opened in the line, previewed above it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Some **bold** and [a link](https://example.org) here.');
	// the caret at the end: the words drawn, their marks gone
	await expect.poll(() => shown(page)).toBe('Some bold and a link here.');
	await expect(page.locator(`${editor} .oi-live-strong`)).toHaveText('bold');
	await expect(page.locator(`${editor} .oi-live-link`)).toHaveText('a link');
	// the caret in the bold word: its marks show, the link's stay hidden
	await page.locator(`${editor} .oi-live-strong`).click();
	await expect.poll(() => shown(page)).toBe('Some **bold** and a link here.');
	await page.keyboard.press('End');
	await expect.poll(() => shown(page)).toBe('Some bold and a link here.');
	// an equation: drawn while the caret is elsewhere
	await page.keyboard.type(' Area {Math: x^2} end');
	await expect(page.locator(`${editor} .oi-live-inline math`)).toHaveCount(1);
	await expect.poll(() => shown(page)).not.toContain('{Math');
	await expect(page.locator('.oi-live-preview')).toBeHidden();
	// the caret at it: its source in the line, and the box above the line draws it
	for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowLeft');
	await expect.poll(() => shown(page)).toContain('{Math: x^2}');
	await expect(page.locator(`${editor} .oi-live-inline`)).toHaveCount(0);
	const preview = page.locator('.oi-live-preview');
	await expect(preview).toBeVisible();
	await expect(preview.locator('math')).toHaveCount(1);
	const line = (await page.locator(`${editor} .cm-line`).last().boundingBox())!;
	const box = (await preview.boundingBox())!;
	expect(box.y + box.height).toBeLessThanOrEqual(line.y + 2);
	// typing in it: the box follows
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.type('+1');
	await expect(preview.locator('mn')).toHaveCount(2);
	// out of it: drawn again, no box
	await page.keyboard.press('End');
	await expect(page.locator(`${editor} .oi-live-inline math`)).toHaveCount(1);
	await expect(preview).toBeHidden();
	expect(await editorValue(page)).toBe('Some **bold** and [a link](https://example.org) here. Area {Math: x^2+1} end');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	await expect(page.locator('.oi-live-preview')).toHaveCount(0);
	expect(await sourceText(page)).toContain('Area {Math: x^2+1} end');
	noError(errorList);
});

test('the \\ list opens below the caret, the preview above the line: never over each other', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Then {Math: x + }');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.type('\\al');
	await page.waitForTimeout(300);
	const menu = page.locator('.menu.oi-math-menu');
	await expect(menu).toBeVisible();
	const preview = page.locator('.oi-live-preview');
	await expect(preview).toBeVisible();
	const menuBox = (await menu.boundingBox())!;
	const previewBox = (await preview.boundingBox())!;
	expect(previewBox.y + previewBox.height).toBeLessThanOrEqual(menuBox.y);
	await page.keyboard.press('Enter');
	expect(await editorValue(page)).toBe('Then {Math: x + α}');
	noError(errorList);
});

test('headings at their size, bullets and to-do boxes drawn; a tick is one Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('# A title');
	const heading = page.locator(`${editor} .cm-line.oi-live-h1`);
	await expect(heading).toHaveCount(1);
	const size = await heading.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
	const body = await page.locator('#note').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
	expect(size).toBeGreaterThan(body * 1.4);
	await page.keyboard.press('Enter');
	await page.keyboard.type('- an item');
	await expect(page.locator(`${editor} .oi-live-marker`)).toHaveText('•');
	await expect.poll(() => shown(page)).toBe('•an item');
	await page.keyboard.press('Enter');
	// Enter in a list continues it: the next item's - is there already
	expect(await editorValue(page)).toBe('- ');
	await page.keyboard.type('[ ] to do');
	const box = page.locator(`${editor} .oi-live-marker input[type="checkbox"]`);
	await expect(box).toHaveCount(1);
	await box.click();
	expect(await editorValue(page)).toBe('- [x] to do');
	await page.keyboard.press('Control+z');
	expect(await editorValue(page)).toBe('- [ ] to do');
	noError(errorList);
});

test('Enter splits, Backspace at the start joins, arrows cross blocks only from the edge line; one Ctrl+Z each', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	const long = 'A sentence long enough to wrap around the line, '.repeat(6).trim();
	await page.keyboard.type('First part second part');
	for (let step = 0; step < 'second part'.length; step++) await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Enter');
	expect(await editorValue(page)).toBe('second part');
	expect(await caret(page)).toBe(0);
	// Backspace at the start: back into the paragraph before, the caret where they meet
	await page.keyboard.press('Backspace');
	expect(await editorValue(page)).toBe('First part second part');
	expect(await caret(page)).toBe('First part '.length);
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type(long);
	// a wrapped paragraph: ArrowUp from its last row stays in it; from its first row it goes up a block
	const rowCount = await page.locator(`${editor} .cm-content`).evaluate((element) => Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)));
	expect(rowCount).toBeGreaterThan(1);
	let press = 0;
	while (press < 20 && (await editorValue(page)) === long) {
		await page.keyboard.press('ArrowUp');
		press++;
	}
	expect(press).toBe(rowCount);
	expect(await editorValue(page)).toBe('First part second part');
	await page.keyboard.press('ArrowDown');
	expect(await editorValue(page)).toBe(long);
	// Ctrl+Z: the typing, then the split
	await page.keyboard.press('Escape');
	await undo(page);
	expect(await sourceText(page)).not.toContain('A sentence long');
	noError(errorList);
});

test('Chinese typed with an input method: one character, in the note, one Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await newLine(page);
	await page.keyboard.type('Hello ');
	const client = await page.context().newCDPSession(page);
	// composing: the letters typed so far stand in the text, underlined, until a character is chosen
	await client.send('Input.imeSetComposition', { text: 'n', selectionStart: 1, selectionEnd: 1 });
	await client.send('Input.imeSetComposition', { text: 'ni', selectionStart: 2, selectionEnd: 2 });
	await client.send('Input.imeSetComposition', { text: 'nih', selectionStart: 3, selectionEnd: 3 });
	await client.send('Input.insertText', { text: '你好' });
	await page.waitForTimeout(200);
	expect(await editorValue(page)).toBe('Hello 你好');
	await page.keyboard.type('!');
	expect(await editorValue(page)).toBe('Hello 你好!');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(await sourceText(page)).toContain('Hello 你好!');
	noError(errorList);
});

test('Setting → Editor → Live preview off: the plain editor', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Editor.LivePreview': false } });
	await openNote(page, 'Welcome.oi');
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	const box = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	await page.mouse.click(box.x + 40, Math.min(box.y + box.height + 24, 860));
	await page.locator(`textarea${editor.replace('[data-oi-editing] ', '')}`).waitFor();
	await page.keyboard.type('Plain **marks**');
	expect(await editorValue(page)).toBe('Plain **marks**');
	await expect(page.locator('.oi-source-live')).toHaveCount(0);
	noError(errorList);
});

test('a paragraph typed in keeps the size it is drawn at; Ctrl+Z while typing takes back a theme changed meanwhile', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	// a table on the page too (its Source chips' style once shrank every text field)
	await addSource(page, ['Table:', '\tName,Number', '\ta,1'].join('\n'));
	await page.waitForTimeout(800);
	await newLine(page);
	await page.keyboard.type('A line to measure.');
	await page.keyboard.press('Escape');
	const frame = page.locator('#note > .oi-frame[data-oi-type="Text"]', { hasText: 'A line to measure.' });
	const drawn = await frame.evaluate((element) => getComputedStyle(element.querySelector('p') ?? element).fontSize);
	await frame.click();
	const line = page.locator(`${editor} .cm-line`).first();
	await line.waitFor();
	expect(await line.evaluate((element) => getComputedStyle(element).fontSize)).toBe(drawn);
	// the next theme, then Ctrl+Z in the paragraph: the theme goes back, the text stays
	const background = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--oi-color-background').trim());
	const before = await background();
	await page.keyboard.press('Control+Shift+L');
	await expect.poll(background).not.toBe(before);
	await page.keyboard.press('Control+z');
	await expect.poll(background).toBe(before);
	expect(await editorValue(page)).toBe('A line to measure.');
	noError(errorList);
});
