// CSS of your own: a snippet applies over the theme and the blocks' own styles whatever order they
// load in; nothing in it loads from the web; safe mode turns it off and its notice can't be hidden;
// the public names (Hook 1) are on the page, and a block whose module is off isn't one a rule reaches.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { click, noError, openEditor, openNote, openSetting, start, undo } from './helper';

const snippetLibrary = (map: Record<string, string>, on: string[]) => ({
	setting: { 'Appearance.Snippet': on },
	init: map,
});

async function withSnippet(page: import('@playwright/test').Page, map: Record<string, string>, on: string[]): Promise<string[]> {
	await page.addInitScript((map) => {
		if (!sessionStorage.getItem('OctaetherInk.SnippetSet')) {
			sessionStorage.setItem('OctaetherInk.SnippetSet', '1');
			localStorage.setItem('OctaetherInk.Snippet', JSON.stringify(map));
		}
	}, snippetLibrary(map, on).init);
	return start(page, { setting: { 'Appearance.Snippet': on } });
}

test('a snippet: over the theme and the blocks’ styles, in any order; nothing loads from the web', async ({ page }) => {
	const outsideList: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('example.com')) outsideList.push(request.url());
	});
	const errorList = await withSnippet(
		page,
		{
			Mark: '[data-oi-part="Page"] { --oi-color-accent: rgb(1, 2, 3) } .oi-code { border-top-width: 7px; border-top-style: solid } .oi-note { background-image: url(https://example.com/x.png) }',
		},
		['Mark'],
	);
	await page.waitForTimeout(400);
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('#page')!).getPropertyValue('--oi-color-accent').trim())).toBe('rgb(1, 2, 3)');
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('.oi-note')!).backgroundImage)).toBe('none');
	// the Code module's style arrives after the snippet: the snippet's layer still wins
	await openNote(page, 'Block/Code.oi');
	await page.locator('.oi-code').first().waitFor();
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('.oi-code')!).borderTopWidth)).toBe('7px');
	expect(outsideList).toEqual([]);
	// Setting → Appearance lists it, says what was taken out, and turns it off
	await openSetting(page, 'Appearance');
	const row = page.locator('.snippet-row[data-snippet="Mark"]');
	await row.waitFor();
	await expect(page.locator('.snippet-report')).toContainText('loads from outside');
	// where it is kept: this browser; with a vault open, moved into it (its file shown) and back with Ctrl+Z
	const where = row.locator('select[data-snippet-where]');
	if ((await where.count()) > 0) {
		await where.selectOption('Vault');
		await expect(row.locator('.snippet-where code')).toHaveText('.oi/Snippet/Mark.css');
		await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
		await page.keyboard.press('Control+z');
		await expect(row.locator('.snippet-where code')).toHaveCount(0);
		expect(await row.locator('select[data-snippet-where]').inputValue()).toBe('Device');
	} else await expect(row.locator('.snippet-where')).toContainText('In this browser');
	// renamed: still on, and Ctrl+Z gives it its name back
	await row.locator('[data-snippet-action="Rename"]').click();
	await page.locator('.dialog-input').fill('Marked');
	await page.keyboard.press('Enter');
	await page.locator('.snippet-row[data-snippet="Marked"]').waitFor();
	expect(await page.locator('.snippet-row[data-snippet="Marked"] input[data-snippet-on]').isChecked()).toBe(true);
	await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
	await page.keyboard.press('Control+z');
	await page.locator('.snippet-row[data-snippet="Mark"]').waitFor();
	await row.locator('input[data-snippet-on]').uncheck({ force: true });
	await page.waitForTimeout(400);
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('#page')!).getPropertyValue('--oi-color-accent').trim())).not.toBe('rgb(1, 2, 3)');
	noError(errorList);
});

test('the Theme guide’s CSS samples: each passes the filter whole and does what the guide says', async ({ page }) => {
	// the samples as written in the guide note (each a `Code: CSS` block), in English and Chinese alike
	const sampleOf = (path: string) =>
		[...readFileSync(join(import.meta.dirname, '../../../sample/Guide', path), 'utf8').matchAll(/^Code: CSS\n((?:\t.*\n)+)/gm)].map((match) => (match[1] ?? '').replace(/^\t/gm, ''));
	const sampleList = sampleOf('Basic/Theme.oi');
	expect(sampleList).toHaveLength(6);
	expect(sampleOf('zh-Hans/Basic/Theme.oi')).toEqual(sampleList);
	const map = Object.fromEntries(sampleList.map((css, index) => [`Sample${index + 1}`, css]));
	await page.addInitScript((map) => localStorage.setItem('OctaetherInk.Snippet', JSON.stringify(map)), map);
	const errorList = await start(page, { setting: { 'Appearance.Snippet': Object.keys(map), 'Theme.Mode': 'Dark' } });
	await openNote(page, 'Basic/Theme.oi');
	await page.locator('.oi-text h2').first().waitFor();
	await page.waitForTimeout(400);
	const style = (selector: string, property: string) => page.evaluate(({ selector, property }) => getComputedStyle(document.querySelector(selector)!).getPropertyValue(property), { selector, property });
	expect(await style('.oi-text h2', 'border-bottom-width')).toBe('1px');
	expect(await style('[data-oi-part="Page"][data-oi-tag~="Guide"]', 'border-top-width')).toBe('6px');
	expect(await style('[data-oi-part="TreeRow"][data-kind="Folder"]', 'font-weight')).toBe('600');
	expect(await style('.oi-code', 'border-left-width')).toBe('3px');
	expect(await page.locator('[data-oi-part="StatusBar"]').isVisible()).toBe(false);
	await openNote(page, 'Block/Plot.oi');
	await page.locator('[data-oi-block="Plot"]').first().waitFor();
	expect(await style('[data-oi-block="Plot"]', 'box-shadow')).not.toBe('none');
	// nothing taken out of any of them
	await openSetting(page, 'Appearance');
	await page.locator('.snippet-row[data-snippet="Sample1"]').waitFor();
	await expect(page.locator('.snippet-report')).toHaveCount(0);
	noError(errorList);
});

test('safe mode: Ctrl+Shift+Alt+S turns your CSS off, and its notice shows whatever the CSS hid', async ({ page }) => {
	const errorList = await withSnippet(page, { Hide: '#oiSafeNotice, html > div { display: none !important } [data-oi-part="Ribbon"] { display: none }' }, ['Hide']);
	await page.waitForTimeout(400);
	expect(await page.locator('[data-oi-part="Ribbon"]').isVisible()).toBe(false);
	await page.keyboard.press('Control+Shift+Alt+s');
	await page.waitForTimeout(400);
	expect(await page.locator('[data-oi-part="Ribbon"]').isVisible()).toBe(true);
	expect(await page.locator('#oiSafeNotice').isVisible()).toBe(true);
	await page.keyboard.press('Control+Shift+Alt+s');
	await page.waitForTimeout(400);
	expect(await page.locator('[data-oi-part="Ribbon"]').isVisible()).toBe(false);
	noError(errorList);
});

test('the public names are on the page; a block whose module is off is a BlockOff, not its type', async ({ page }) => {
	const errorList = await start(page, { enabled: { Calendar: false } });
	await openNote(page, 'Welcome.oi');
	for (const part of ['Ribbon', 'Sidebar', 'TreeRow', 'TabBar', 'Tab', 'ViewHeader', 'View', 'Page', 'NoteHead', 'StatusBar']) expect(await page.locator(`[data-oi-part="${part}"]`).count(), part).toBeGreaterThan(0);
	expect(await page.locator('[data-oi-part="Tab"][data-active]').count()).toBe(1);
	expect(await page.locator('[data-oi-part="TreeRow"][data-active]').count()).toBe(1);
	expect(await page.locator('[data-oi-part="Page"][data-oi-tag~="Guide"]').count()).toBe(1);
	expect(await page.locator('[data-oi-block="Text"][data-oi-module]').count()).toBeGreaterThan(0);
	const on = await page.evaluate(() => document.documentElement.dataset.oiOn ?? '');
	expect(on.split(' ')).toContain('Table');
	expect(on.split(' ')).not.toContain('Calendar');
	await openNote(page, 'Block/Calendar.oi');
	const calendar = page.locator('#note .oi-frame[data-oi-type="Calendar"]').first();
	await calendar.waitFor();
	expect(await calendar.getAttribute('data-oi-block')).toBeNull();
	expect(await calendar.getAttribute('data-oi-part')).toBe('BlockOff');
	noError(errorList);
});

test('a theme with its own CSS, options, ribbon order, and header buttons', async ({ page }) => {
	const atelier = [
		'Kind: Theme',
		'Name: Atelier',
		'Format: Oi 1',
		'Base: Classic',
		'RibbonButton: [Graph.Open, Note.Create]',
		'HeaderButton: [Back, View]',
		'',
		'Option:',
		'\tHeadingNumber: {Title: Heading numbers, Kind: Toggle, Default: True}',
		'\tGap: {Title: Gap, Kind: Length, Default: 21px}',
		'',
		'CSS:',
		'\t[data-oi-option-heading-number] .oi-text h2::before { content: "§ "; }',
		'\t[data-oi-part="Page"] { --atelier-gap: var(--oi-option-gap); }',
		'\t.oi-note { background-image: url(https://example.com/x.png); }',
		'',
	].join('\n');
	const errorList = await start(page, { setting: { 'Theme.Active': 'Atelier' }, library: { Atelier: atelier } });
	await openNote(page, 'Basic/Theme.oi');
	await page.waitForTimeout(400);
	expect(await page.evaluate(() => document.documentElement.hasAttribute('data-oi-option-heading-number'))).toBe(true);
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('.oi-text h2')!, '::before').content)).toBe('"§ "');
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('#page')!).getPropertyValue('--atelier-gap').trim())).toBe('21px');
	expect(await page.evaluate(() => getComputedStyle(document.querySelector('.oi-note')!).backgroundImage)).toBe('none');
	// the ribbon: its two in its order, the rest away, Setting kept
	const ribbon = await page.evaluate(() =>
		[...document.querySelectorAll<HTMLElement>('.ribbon > .ribbon-button')]
			.filter((button) => getComputedStyle(button).display !== 'none')
			.sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top)
			.map((button) => button.dataset.command),
	);
	expect(ribbon.slice(0, 2)).toEqual(['Graph.Open', 'Note.Create']);
	expect(ribbon).toContain('Setting.Open');
	expect(ribbon).not.toContain('Search.Vault');
	expect(await page.locator('#viewForward').isVisible()).toBe(false);
	expect(await page.locator('#viewBack').isVisible()).toBe(true);
	noError(errorList);
});

test('Ctrl+Z takes back each change in the theme editor’s new rows; a toast lets clicks through but on its buttons', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Shape');
	const root = (name: string) => page.evaluate((name) => document.documentElement.getAttribute(name), name);
	// a choice: Room → Compact, then back
	await click(page, '.theme-editor [data-token="Space.Density"][data-value="Compact"]');
	await page.waitForTimeout(500);
	expect(await root('data-oi-space-density')).toBe('Compact');
	await undo(page);
	expect(await root('data-oi-space-density')).toBeNull();
	// the header buttons: one taken off, then back
	await click(page, '.theme-editor-nav [data-part="Layout"]');
	await page.waitForTimeout(300);
	await click(page, '.theme-status-remove[data-list="Header"][data-status-remove="Forward"]');
	await page.waitForTimeout(500);
	expect(await page.locator('#viewForward').isVisible()).toBe(false);
	await undo(page);
	await page.waitForTimeout(300);
	expect(await page.locator('#viewForward').isVisible()).toBe(true);
	// a toast with Undo (a theme deleted): its words let clicks through to what is under them, × closes it
	await click(page, '.theme-editor [data-layout="Ribbon"][data-value="Left"]');
	await page.waitForTimeout(600);
	await click(page, '[data-theme-action="DeleteMode"]');
	await page.waitForTimeout(200);
	await click(page, '[data-theme-card="MyFolio"] [data-theme-delete]');
	const toast = page.locator('.toast.has-action').last();
	await toast.waitFor();
	expect(await toast.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
	expect(await toast.locator('.toast-action').evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('auto');
	await toast.locator('.toast-close').click();
	await expect(page.locator('.toast.has-action')).toHaveCount(0);
	noError(errorList);
});
