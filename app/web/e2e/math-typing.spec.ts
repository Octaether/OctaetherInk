// Typing math: \name becomes its symbol as you finish it, the \ list (the app's menu) picks a symbol or
// a structure, words become TeX with places Tab goes through, Tab and Enter in a matrix, Ctrl+Z gives back
// what you typed; and the same in a plot's line.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, openSetting, start } from './helper';

const editorValue = (page: Page) => page.evaluate(() => document.querySelector<HTMLTextAreaElement>('[data-oi-editing] .oi-source')?.value ?? '');
const caret = (page: Page) => page.evaluate(() => document.querySelector<HTMLTextAreaElement>('[data-oi-editing] .oi-source')?.selectionStart ?? -1);

/** The last Math block of the note, in its editor, with the cursor at the end. */
async function editLastMath(page: Page): Promise<void> {
	await page.locator('#note .oi-frame[data-oi-type="Math"] math').last().click();
	await page.locator('[data-oi-editing] .oi-source').waitFor();
	// the typing code loads as the first math field takes the focus
	await page.waitForTimeout(300);
	await page.keyboard.press('Control+End');
}

test('symbols, the \\ list, shortcuts with places, matrices, and Ctrl+Z, in a Math block', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	await addSource(page, 'Math: y = 1');
	await editLastMath(page);
	// \pi and any non-letter: π, no space needed
	await page.keyboard.type(' + 2\\pi)');
	expect(await editorValue(page)).toBe('Math: y = 1 + 2π)');
	// the list: \par narrows to ∂ and ∥; Enter picks the first
	await page.keyboard.type(' \\par');
	await expect(page.locator('.menu.oi-math-menu')).toBeVisible();
	const first = await page.locator('.menu.oi-math-menu .menu-item').first().textContent();
	expect(first).toContain('partial');
	await page.keyboard.press('Enter');
	expect(await editorValue(page)).toBe('Math: y = 1 + 2π) ∂');
	await expect(page.locator('.menu.oi-math-menu')).toHaveCount(0);
	// ppt and a space: ∂▢/∂t with the cursor where the function goes; Tab goes past it
	await page.keyboard.type(' ppt ');
	expect(await editorValue(page)).toBe('Math: y = 1 + 2π) ∂ \\frac{∂ }{∂ t}');
	await page.keyboard.type('u');
	await page.keyboard.press('Tab');
	expect(await caret(page)).toBe((await editorValue(page)).length);
	expect(await editorValue(page)).toBe('Math: y = 1 + 2π) ∂ \\frac{∂ u}{∂ t}');
	// Ctrl+Z right after: what was typed comes back, and stays
	await page.keyboard.type(' xbar ');
	expect(await editorValue(page)).toMatch(/\\bar\{x\} $/);
	await page.keyboard.press('Control+z');
	expect(await editorValue(page)).toMatch(/ xbar $/);
	// a matrix: Tab from cell to cell, Enter for a row with as many cells
	await page.keyboard.type('pmat ');
	await page.keyboard.type('a');
	await page.keyboard.press('Tab');
	await page.keyboard.type('b');
	await page.keyboard.press('Tab');
	await page.keyboard.type('c');
	await page.keyboard.press('Tab');
	await page.keyboard.type('d');
	expect(await editorValue(page)).toMatch(/\\begin\{pmatrix\} a & b \\\\ c & d \\end\{pmatrix\}$/);
	// `Math: …` on one line: the new row stays on it (a line break would end the block)
	await page.keyboard.press('Enter');
	await page.keyboard.type('e');
	await page.keyboard.press('Tab');
	await page.keyboard.type('f');
	expect(await editorValue(page)).toMatch(/c & d \\\\ e & f \\end\{pmatrix\}$/);
	// the drawn block reads it all: no mistake
	await page.keyboard.press('Escape');
	await page.waitForTimeout(400);
	expect(await page.locator('#note .oi-frame[data-oi-type="Math"]').last().getAttribute('class')).not.toContain('oi-has-problem');
	noError(errorList);
});

test('the \\ list follows the arrows, the page keys, and the mouse; Escape keeps what was typed', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	await addSource(page, 'Math: a');
	await editLastMath(page);
	await page.keyboard.type(' \\');
	const menu = page.locator('.menu.oi-math-menu');
	await expect(menu).toBeVisible();
	// grouped while nothing is typed after the backslash
	expect(await menu.locator('.menu-group').first().textContent()).toBe('Greek');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('PageDown');
	expect(await menu.locator('.menu-item.active').count()).toBe(1);
	await page.keyboard.type('alp');
	await menu.locator('.menu-item', { hasText: 'alpha' }).first().click();
	expect(await editorValue(page)).toBe('Math: a α');
	await page.keyboard.type(' \\sq');
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	expect(await editorValue(page)).toBe('Math: a α \\sq');
	noError(errorList);
});

test('a plot’s line takes the same: \\mu becomes μ, a slider', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	await addSource(page, 'Plot:\n\ty = x');
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.locator('.oi-plot-row-new .oi-plot-line').click();
	await page.waitForTimeout(300);
	await page.keyboard.type('\\mu = 2');
	await expect.poll(() => plot.locator('[data-field="line"]').evaluate((element) => (element as HTMLInputElement).value)).toBe('μ = 2');
	noError(errorList);
});

test('a table’s Math column and {Math: …} in a paragraph take the same: the \\ list, \\mu becomes μ', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	// a paragraph: only inside {Math: …}
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	const last = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	await page.mouse.click(last.x + 40, Math.min(last.y + last.height + 24, 860));
	await page.locator('[data-oi-editing] .oi-source-live .cm-content').waitFor();
	await page.waitForTimeout(400);
	await page.keyboard.type('\\pi stays, {Math: 2\\pi)');
	await expect.poll(() => editorValue(page)).toBe('\\pi stays, {Math: 2π)');
	await page.keyboard.press('Escape');
	// a table's Math column
	await addSource(page, ['Table {Column: {Formula: {Type: Math}}}:', '\tName,Formula', '\tSpeed,v'].join('\n'));
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.scrollIntoViewIfNeeded();
	const cell = table.locator('td').filter({ has: page.locator('math') }).first();
	await cell.dblclick();
	const input = table.locator('[data-field="cell"][data-oi-typing="Math"]');
	await input.waitFor();
	await page.keyboard.press('End');
	await page.keyboard.type(' = \\mu');
	await expect(page.locator('.menu.oi-math-menu')).toBeVisible();
	await page.keyboard.type(' t');
	await expect.poll(() => input.evaluate((element) => (element as HTMLInputElement).value)).toBe('v = μ t');
	noError(errorList);
});

test('Setting → Math → Shortcut: :e also gives ε; Add puts the new row where it was pressed', async ({ page }) => {
	const errorList = await start(page);
	await openSetting(page, 'Module');
	await page.locator('[data-open="Math"]').click();
	const shortcut = page.locator('.oi-shortcut');
	await shortcut.waitFor();
	// another trigger on the built-in row, in its own field after a space, found by search
	await shortcut.locator('.oi-shortcut-search').fill('varepsilon');
	const row = shortcut.locator('.oi-shortcut-row[data-trigger="\\\\varepsilon"]');
	await row.locator('.oi-shortcut-trigger').fill('\\varepsilon :e');
	await row.locator('.oi-shortcut-trigger').press('Tab');
	await page.waitForTimeout(200);
	await expect(shortcut.locator('.oi-shortcut-row[data-trigger="\\\\varepsilon"] .oi-shortcut-trigger')).toHaveValue('\\varepsilon :e');
	// a structure drawn, not its TeX
	await shortcut.locator('.oi-shortcut-search').fill('frac');
	await expect(shortcut.locator('.oi-shortcut-row[data-trigger="\\\\frac"] .oi-shortcut-preview math')).toHaveCount(1);
	// Add: the row opens right under the bar, its trigger ready to type over
	await shortcut.locator('.oi-shortcut-search').fill('');
	await shortcut.locator('[data-action="Add"]').click();
	await expect(shortcut.locator('.oi-shortcut-fresh .oi-shortcut-row')).toHaveCount(1);
	expect(await page.evaluate(() => document.activeElement?.classList.contains('oi-shortcut-trigger'))).toBe(true);
	await page.keyboard.type('@a');
	await page.keyboard.press('Tab');
	await page.waitForTimeout(200);
	await page.keyboard.type('α');
	await page.keyboard.press('Tab');
	await page.waitForTimeout(200);
	await expect(shortcut.locator('.oi-shortcut-fresh .oi-shortcut-row[data-trigger="@a"] .oi-shortcut-becomes')).toHaveValue('α');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	// typed in math: both at once, no space needed
	await openNote(page, 'Basic/Write.oi');
	await addSource(page, 'Math: a');
	await editLastMath(page);
	await page.keyboard.type(' + :e + @a');
	expect(await editorValue(page)).toBe('Math: a + ε + α');
	noError(errorList);
});

test('Setting → Math → Shortcut: a group of your own, a row dragged into it, groups reordered, a built-in row removed and put back', async ({ page }) => {
	const errorList = await start(page);
	await openSetting(page, 'Module');
	await page.locator('[data-open="Math"]').click();
	const shortcut = page.locator('.oi-shortcut');
	await shortcut.waitFor();
	const groupName = (): Promise<string[]> => shortcut.locator('.oi-shortcut-group:not([data-removed])').evaluateAll((list) => list.map((group) => (group as HTMLElement).dataset.category!));
	// a new group, named as it is made
	await shortcut.locator('[data-action="NewGroup"]').click();
	const rename = shortcut.locator('.oi-shortcut-group-rename');
	await expect(rename).toBeFocused();
	await rename.fill('Physics');
	await rename.press('Enter');
	await expect(shortcut.locator('.oi-shortcut-group[data-category="Physics"]')).toHaveCount(1);
	expect((await groupName())[0]).toBe('Physics');
	// \alpha dragged by its grip into it
	const greek = shortcut.locator('.oi-shortcut-group[data-category="Greek"]');
	await greek.locator('summary').click();
	const alpha = greek.locator('.oi-shortcut-row[data-trigger="\\\\alpha"]');
	const from = (await alpha.locator('[data-row-grip]').boundingBox())!;
	const to = (await shortcut.locator('.oi-shortcut-group[data-category="Physics"] summary').boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 8; step++) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y + to.height / 2 - from.y - from.height / 2) * step) / 8);
	// a copy of the row follows the pointer
	await expect(page.locator('.oi-shortcut-ghost .oi-shortcut-row')).toHaveCount(1);
	await page.mouse.up();
	await expect(page.locator('.oi-shortcut-ghost')).toHaveCount(0);
	await page.waitForTimeout(300);
	await expect(shortcut.locator('.oi-shortcut-group[data-category="Physics"] .oi-shortcut-row[data-trigger="\\\\alpha"]')).toHaveCount(1);
	// Physics dragged below Greek by its heading's grip
	const grip = (await shortcut.locator('.oi-shortcut-group[data-category="Physics"] [data-group-grip]').boundingBox())!;
	const below = (await shortcut.locator('.oi-shortcut-group[data-category="Relation"] summary').boundingBox())!;
	await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 8; step++) await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + ((below.y + 4 - grip.y - grip.height / 2) * step) / 8);
	// and of the group's heading
	await expect(page.locator('.oi-shortcut-ghost summary')).toContainText('Physics');
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect((await groupName()).slice(0, 3)).toEqual(['Greek', 'Physics', 'Relation']);
	// a built-in row removed: under Removed, gone from typing; Put back brings it home
	const beta = greek.locator('.oi-shortcut-row[data-trigger="\\\\beta"]');
	await beta.locator('.oi-shortcut-remove').click();
	await expect(greek.locator('.oi-shortcut-row[data-trigger="\\\\beta"]')).toHaveCount(0);
	const removed = shortcut.locator('[data-removed]');
	await removed.locator('summary').click();
	await removed.locator('.oi-shortcut-row[data-trigger="\\\\beta"] [data-put-back]').click();
	await expect(shortcut.locator('.oi-shortcut-group[data-category="Greek"] .oi-shortcut-row[data-trigger="\\\\beta"]')).toHaveCount(1);
	// the group deleted with what is in it: \alpha (built in) goes to Removed
	await shortcut.locator('.oi-shortcut-group[data-category="Physics"] summary').hover();
	await shortcut.locator('.oi-shortcut-group[data-category="Physics"] [data-delete-group]').click();
	await expect(shortcut.locator('.oi-shortcut-group[data-category="Physics"]')).toHaveCount(0);
	await expect(shortcut.locator('[data-removed] .oi-shortcut-row[data-trigger="\\\\alpha"]')).toHaveCount(1);
	// Ctrl+Z brings the group back, the page drawn again with no frame where it stands empty
	await page.evaluate(() => {
		const record = { gap: false, frame: 0 };
		(window as unknown as { gapRecord: typeof record }).gapRecord = record;
		const look = (): void => {
			if (!document.querySelector('.oi-shortcut-group')) record.gap = true;
			if (++record.frame < 30) requestAnimationFrame(look);
		};
		new MutationObserver(() => {
			if (!document.querySelector('.oi-shortcut-group')) queueMicrotask(() => (record.gap ||= !document.querySelector('.oi-shortcut-group')));
		}).observe(document.body, { childList: true, subtree: true });
		requestAnimationFrame(look);
		(document.activeElement as HTMLElement | null)?.blur();
	});
	await page.keyboard.press('Control+z');
	await expect(shortcut.locator('.oi-shortcut-group[data-category="Physics"]')).toHaveCount(1);
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => (window as unknown as { gapRecord: { gap: boolean } }).gapRecord.gap)).toBe(false);
	noError(errorList);
});
