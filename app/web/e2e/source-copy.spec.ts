// What was added after the first look at 1.4: $…$ as inline math, text on the page copied as the note's own
// text, a link in the Edit view edited by a click and followed with Ctrl, and brackets colored in TeX.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start } from './helper';

const editor = '[data-oi-editing] .oi-source';
const editorValue = (page: Page) => page.evaluate((editor) => document.querySelector<HTMLTextAreaElement>(editor)?.value ?? '', editor);

/** What Copy (or Cut) puts on the clipboard for what is selected now. */
const copied = (page: Page, kind: 'copy' | 'cut' = 'copy') =>
	page.evaluate((kind) => {
		const data = new DataTransfer();
		document.dispatchEvent(new ClipboardEvent(kind, { clipboardData: data, bubbles: true, cancelable: true }));
		return data.getData('text/plain');
	}, kind);

/** Selects the page's text from one piece of text to another (inside the drawn note). */
const selectText = (page: Page, from: string, to: string) =>
	page.evaluate(
		([from, to]) => {
			const find = (text: string): { node: Text; at: number } => {
				const walker = document.createTreeWalker(document.querySelector('#note')!, NodeFilter.SHOW_TEXT);
				for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
					const at = node.data.indexOf(text);
					if (at >= 0) return { node, at };
				}
				throw new Error(`no ${text}`);
			};
			const start = find(from);
			const end = find(to);
			const range = document.createRange();
			range.setStart(start.node, start.at);
			range.setEnd(end.node, end.at + to.length);
			const selection = document.getSelection()!;
			selection.removeAllRanges();
			selection.addRange(range);
		},
		[from, to] as const,
	);

test('$x^2$ in a sentence is math: drawn on the page and in the live editor, the \\ list inside it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'Rate $k[A]^2$ here, and $5 and $10 stay money.');
	const paragraph = page.locator('#note > .oi-frame', { hasText: 'stay money' }).last();
	await expect(paragraph.locator('math')).toHaveCount(1);
	await expect(paragraph).toContainText('$5 and $10');
	await paragraph.getByText('stay money').click();
	await page.locator(`${editor} .cm-content`).waitFor();
	await expect(page.locator(`${editor} .oi-live-inline math`)).toHaveCount(1);
	await page.keyboard.press('End');
	await page.keyboard.type(' Then $\\alpha');
	await expect(page.locator('.menu.oi-math-menu')).toBeVisible();
	await page.keyboard.type(' + 1$');
	await expect.poll(() => editorValue(page)).toMatch(/ Then \$α \+ 1\$$/);
	noError(errorList);
});

test('text selected on the page copies as the note’s own text; Cut takes it out as one step', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['First **bold** words here.', '', 'Math: x^2 + 1', '', 'Last [link](https://example.org) end.'].join('\n'));
	// inside one paragraph: its Markdown
	await selectText(page, 'bold', 'words');
	expect(await copied(page)).toBe('bold** words');
	// across blocks: the paragraphs cut where the selection is, the equation whole
	await selectText(page, 'here.', 'Last');
	expect(await copied(page)).toBe('here.\n\nMath: x^2 + 1\n\nLast');
	expect(await copied(page, 'cut')).toBe('here.\n\nMath: x^2 + 1\n\nLast');
	const text = await sourceText(page);
	expect(text).toContain('First **bold** words ');
	expect(text).not.toContain('Math: x^2 + 1');
	expect(text).toContain(' [link](https://example.org) end.');
	noError(errorList);
});

test('a link in the Edit view: a click edits it, Ctrl+click follows it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.waitForTimeout(800);
	await page.locator('#note [data-oi-link="Write"]').first().click();
	await page.locator(editor).waitFor();
	expect(await page.locator('.tab.active .tab-title, .tab-title').first().textContent()).toBe('Welcome');
	// in the live editor too, Ctrl+click on it follows it
	await page.locator(`${editor} [data-oi-link="Write"]`).first().click({ modifiers: ['Control'] });
	await expect(page.locator('.inline-title')).toHaveValue('Write');
	noError(errorList);
});

test('brackets in TeX colored by depth: a Math block, an equation in a sentence', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'Math: \\frac{(a+b)}{2}');
	await page.locator('#note .oi-frame[data-oi-type="Math"] math').last().click();
	await page.locator(`${editor}.oi-source-live .cm-content`).waitFor();
	await expect(page.locator(`${editor} .oi-bracket-1`)).toHaveCount(4);
	await expect(page.locator(`${editor} .oi-bracket-2`)).toHaveCount(2);
	await page.keyboard.press('End');
	await page.keyboard.type(' + (');
	await expect(page.locator(`${editor} .oi-bracket-unmatched`)).toHaveCount(1);
	noError(errorList);
});
