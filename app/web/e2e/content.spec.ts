// Content drawn richer: a table's Text column as a paragraph's line ([[links]], inline chemistry), a Math
// column's cells as math, a structure in line; a code block in a theme's colors and font for its language.

import { expect, test, type Page } from '@playwright/test';
import { click, noError, openNote, openSetting, start, undo } from './helper';

/** Text added at the end of the note in the Source view (as typed there), then back to Edit. */
async function addSource(page: Page, text: string): Promise<void> {
	await page.locator('#modeSource').click();
	const area = page.locator('#sourceHost textarea');
	await area.waitFor();
	await area.evaluate((element, text) => {
		const field = element as HTMLTextAreaElement;
		field.focus();
		field.setSelectionRange(field.value.length, field.value.length);
		document.execCommand('insertText', false, `\n${text}\n`);
	}, text);
	await page.waitForTimeout(500);
	await page.locator('#modeEdit').click();
	await page.waitForTimeout(600);
}

test('a table: Text cells as a paragraph’s line, Math cells as math, a structure in line', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table {Column: {Formula: {Type: Math}}}:', '\tName,Formula', '\t"[[Welcome]] and {Chem: H_2O}",x^2', '\t"{Chem: &1 =30 -330 =270 -210 =150 -&1}",y'].join('\n'));
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.locator('.oi-table-grid').waitFor();
	const first = table.locator('tbody tr[data-row="0"] td').nth(1);
	await expect(first.locator('.oi-wikilink, [data-oi-link]')).toHaveCount(1);
	await expect(first.locator('.oi-chem-formula, .oi-chem-inline')).toHaveCount(1);
	await expect(table.locator('tbody tr[data-row="0"] td').nth(2).locator('.oi-math, math')).not.toHaveCount(0);
	// the structure is drawn, and its row is taller than one line
	const second = table.locator('tbody tr[data-row="1"]');
	await expect(second.locator('.oi-chem-inline svg')).toHaveCount(1);
	expect((await second.boundingBox())!.height).toBeGreaterThan(36);
	noError(errorList);
});

test('a code block: its language’s own colors and font from the theme, the rest as every language’s', async ({ page }) => {
	const theme = ['Kind: Theme', 'Name: Inked', 'Format: Oi 1', 'Base: Classic', 'Module:', '\tCode.Python.Font: "Courier New"', 'Light:', '\tModule: {Code.Python.Keyword: "#123456"}', ''].join('\n');
	const errorList = await start(page, { setting: { 'Theme.Active': 'Inked', 'Theme.Mode': 'Light' }, library: { Inked: theme } });
	await openNote(page, 'Block/Code.oi');
	const python = page.locator('.oi-code[data-oi-language="Python"]').first();
	await python.waitFor();
	expect(await python.locator('.oi-code-keyword').first().evaluate((element) => getComputedStyle(element).color)).toBe('rgb(18, 52, 86)');
	expect(await python.locator('pre').evaluate((element) => getComputedStyle(element).fontFamily)).toMatch(/^"?Courier New"?/);
	const other = page.locator('.oi-code[data-oi-language]:not([data-oi-language="Python"])').first();
	if ((await other.count()) > 0 && (await other.locator('.oi-code-keyword').count()) > 0) expect(await other.locator('.oi-code-keyword').first().evaluate((element) => getComputedStyle(element).color)).not.toBe('rgb(18, 52, 86)');
	noError(errorList);
});

test('code rules: a list, each the names it covers as blocks write them, Latin and Chinese fonts from the Type part’s picker', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Code.oi');
	await click(page, '#ribbonSetting');
	await page.locator('.setting-modal').waitFor();
	await click(page, '[data-section="Appearance"]');
	await page.locator('.theme-editor').waitFor();
	await click(page, '.theme-editor-nav [data-part="Block"]');
	await page.waitForTimeout(200);
	await click(page, '.theme-editor [data-block="Code"]');
	await page.waitForTimeout(200);
	// one under another, every language first; it sets the code fonts, Latin and Chinese each its own
	await page.locator('.theme-code-rule-list').waitFor();
	expect(await page.locator('.theme-code-rule-list .theme-editor-chip').count()).toBe(0);
	expect(await page.locator('[data-code-rule=""][aria-pressed="true"]').count()).toBe(1);
	expect(await page.locator('[data-font-open="Font.Code"]').count()).toBe(1);
	expect(await page.locator('[data-font-open="Font.Chinese.Code"]').count()).toBe(1);
	// a rule for three spellings at once
	await click(page, '[data-code-rule-add]');
	await page.locator('[data-code-rule-new]').fill('Python, python, py');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	const rule = page.locator('[data-code-rule="Python"][aria-pressed="true"]');
	await expect(rule).toHaveCount(1);
	await expect(rule.locator('b')).toHaveText('Python, python, py');
	expect(await page.locator('[data-code-rule-name="Python"]').inputValue()).toBe('Python, python, py');
	// a name already in a rule is refused
	await click(page, '[data-code-rule-add]');
	await page.locator('[data-code-rule-new]').fill('py');
	await page.keyboard.press('Enter');
	await expect(page.locator('.theme-code-rule-problem')).toContainText('py');
	// clicking away from the field takes it back to Add a rule
	await page.locator('[data-code-rule-new]').fill('');
	await page.locator('.theme-editor-nav').click();
	await expect(page.locator('[data-code-rule-add]')).toHaveCount(1);
	// its Latin font, from the same cards as the Type part
	await click(page, '[data-code-rule="Python"]');
	await click(page, '[data-font-open="Code.Python.Font"]');
	await page.waitForTimeout(200);
	const card = page.locator('.theme-font-card[data-font-pick]').first();
	const font = await card.getAttribute('data-font-pick');
	await card.click();
	await page.waitForTimeout(600);
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--oi-code-python-font').trim())).toBe(font);
	expect(await page.locator('[data-font-open="Code.Python.Font.Chinese"]').count()).toBe(1);
	// the Python blocks take the rule
	await page.keyboard.press('Escape');
	await page.waitForTimeout(400);
	expect(await page.locator('.oi-code[data-oi-language="Python"]').first().getAttribute('style')).toContain('--oi-code-python-font');
	noError(errorList);
});

test('a right-click on text in a tagged note is the text’s menu; on a tag, the tag’s', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Block/Table.oi');
	// the page carries its note's tags for CSS: that is not a tag to right-click
	await expect(page.locator('[data-oi-part="Page"][data-oi-tag]').first()).toHaveCount(1);
	const text = page.locator('#note .oi-frame[data-oi-type="Text"] p').first();
	await text.click({ button: 'right' });
	await page.waitForTimeout(200);
	await expect(page.locator('.menu-item', { hasText: 'Notes with this tag' })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await addSource(page, 'A line with #Exam in it.');
	await page.locator('#note .oi-tag[data-oi-tag="Exam"]').first().click({ button: 'right' });
	await expect(page.locator('.menu-item', { hasText: 'Notes with this tag' })).toHaveCount(1);
	noError(errorList);
});

test('a table: a click picks a cell, a click in its text types there at that character; handles pick rows to take out', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Table:', '\tName,Number', '\tapple pie,1', '\tbanana,2', '\tcherry,3'].join('\n'));
	const table = page.locator('#note .oi-frame[data-oi-type="Table"]').last();
	await table.locator('.oi-table-grid').waitFor();
	const cell = table.locator('tbody tr[data-row="0"] td[data-column="0"]');
	await cell.click();
	await expect(table.locator('input[data-field="cell"]')).toHaveCount(0);
	await expect(cell).toHaveAttribute('data-oi-text', '');
	// the character under the pointer lights, as in text; a click there puts the caret before it
	const spot = await cell.locator('.oi-table-text').evaluate((element) => {
		const range = document.createRange();
		range.setStart(element.firstChild!, 3);
		range.setEnd(element.firstChild!, 4);
		const rect = range.getBoundingClientRect();
		return { x: rect.left + rect.width * 0.3, y: rect.top + rect.height / 2 };
	});
	await page.mouse.move(spot.x, spot.y);
	await expect(page.locator('.hover-character')).toBeVisible();
	await page.mouse.click(spot.x, spot.y);
	const input = table.locator('input[data-field="cell"]');
	await expect(input).toHaveValue('apple pie');
	expect(await input.evaluate((element) => (element as HTMLInputElement).selectionStart)).toBe(3);
	await page.keyboard.press('Escape');
	// two rows by their handles, then Delete: both go, and one Ctrl+Z brings them back
	await table.locator('tbody tr[data-row="0"]').hover();
	await table.locator('tbody tr[data-row="0"] .oi-table-row-handle').click();
	await table.locator('tbody tr[data-row="1"]').hover();
	await table.locator('tbody tr[data-row="1"] .oi-table-row-handle').click({ modifiers: ['Shift'] });
	await expect(table.locator('tbody tr.oi-table-line-selected')).toHaveCount(2);
	await page.keyboard.press('Delete');
	await page.waitForTimeout(300);
	await expect(table.locator('tbody tr[data-row]')).toHaveCount(1);
	await undo(page);
	await expect(page.locator('#note .oi-frame[data-oi-type="Table"]').last().locator('tbody tr[data-row]')).toHaveCount(3);
	noError(errorList);
});

test('a plot: a drag is one Ctrl+Z; bars and legend keys take the theme’s corners, again when the theme changes', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Desk' } });
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'Plot:\n\ty = x');
	const stage = page.locator('#note .oi-plot-frame').last();
	await stage.locator('svg.oi-plot-svg').waitFor();
	await stage.scrollIntoViewIfNeeded();
	await page.waitForTimeout(200);
	const box = (await stage.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 30, { steps: 6 });
	await page.mouse.up();
	await expect(stage.locator('[data-action="Reset"]')).toHaveCount(1);
	await undo(page);
	await expect(stage.locator('[data-action="Reset"]')).toHaveCount(0);
	await undo(page, true);
	await expect(stage.locator('[data-action="Reset"]')).toHaveCount(1);
	// a bar chart in Desk (rounded): its bars' ends curve; in Folio (square), they don't, without a reload
	await openNote(page, 'Example/Budget.oi');
	const bar = page.locator('#note path[data-bar]').first();
	await bar.waitFor();
	expect(await bar.getAttribute('d')).toContain('C');
	const dot = page.locator('#note .oi-plot-dot:not([data-empty])').first();
	expect(await dot.evaluate((element) => Number.parseFloat(getComputedStyle(element).getPropertyValue('--oi-plot-dot-radius')))).toBeGreaterThan(0);
	await openSetting(page, 'Appearance');
	await click(page, '[data-theme-card="Folio"] .theme-card-pick');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(400);
	expect(await bar.getAttribute('d')).not.toContain('C');
	expect(await dot.evaluate((element) => Number.parseFloat(getComputedStyle(element).getPropertyValue('--oi-plot-dot-radius')))).toBe(0);
	noError(errorList);
});
