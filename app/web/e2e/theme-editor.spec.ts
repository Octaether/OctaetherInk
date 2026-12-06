// The theme editor: a built-in theme looked through and made yours by a change, one Light/Dark, delete
// with Undo, each surface its own color (and its picture), the status bar, the language, the text size,
// the Theme plugin off; the Section tabs in their folder's color.

import { expect, test } from '@playwright/test';
import { click, noError, openEditor, openNote, openSetting, slide, start, undo } from './helper';

const savedTheme = (page: import('@playwright/test').Page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('OctaetherInk.Theme') ?? '{}')));

test('one Light/Dark: the editor’s and Appearance’s together, one step of Ctrl+Z', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Glass' } });
	await openEditor(page, 'Surface');
	await click(page, '.theme-editor-mode [data-mode="Dark"]');
	await page.waitForTimeout(300);
	const dark = await page.evaluate(() => ({
		mode: document.documentElement.dataset.oiMode,
		radio: document.querySelector<HTMLElement>('[data-theme-mode][aria-checked="true"]')?.dataset.themeMode,
		editor: document.querySelector<HTMLElement>('.theme-editor-mode [aria-pressed="true"]')?.dataset.mode,
	}));
	expect(dark).toEqual({ mode: 'Dark', radio: 'Dark', editor: 'Dark' });
	await click(page, '[data-theme-mode="Light"]');
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => document.querySelector<HTMLElement>('.theme-editor-mode [aria-pressed="true"]')?.dataset.mode)).toBe('Light');
	await undo(page);
	expect(await page.evaluate(() => document.documentElement.dataset.oiMode)).toBe('Dark');
	noError(errorList);
});

test('a built-in theme: shown as it is; the first change makes it yours, and Ctrl+Z takes that back', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page);
	expect(await page.locator('[data-theme-action="Customize"]').count()).toBe(0);
	expect(await page.locator('.theme-editor-built-in').textContent()).toContain('MyFolio');
	expect(await page.locator('.theme-editor [data-action="Delete"]').count()).toBe(0);
	expect(await savedTheme(page)).toEqual([]);
	await click(page, '.theme-editor [data-layout="Ribbon"][data-value="Left"]');
	await page.waitForTimeout(600);
	expect(await page.evaluate(() => ({ theme: document.documentElement.dataset.oiTheme, ribbon: document.documentElement.dataset.oiRibbon }))).toEqual({ theme: 'MyFolio', ribbon: 'Left' });
	expect(await savedTheme(page)).toEqual(['MyFolio']);
	expect(await page.locator('[data-theme-card="MyFolio"][aria-pressed="true"]').count()).toBe(1);
	await expect(page.locator('.theme-editor-name')).toHaveValue('MyFolio');
	await undo(page);
	await page.waitForTimeout(300);
	expect(await page.evaluate(() => ({ theme: document.documentElement.dataset.oiTheme, ribbon: document.documentElement.dataset.oiRibbon }))).toEqual({ theme: 'Folio', ribbon: 'Top' });
	expect(await savedTheme(page)).toEqual([]);
	await page.locator('.theme-editor-built-in').waitFor();
	noError(errorList);
});

test('delete: one press, Undo where the editor was, and Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page);
	// a change makes Folio a theme of yours, which can be deleted
	await click(page, '.theme-editor [data-layout="Ribbon"][data-value="Left"]');
	await page.waitForTimeout(600);
	await click(page, '.theme-editor [data-action="Delete"]');
	await page.waitForTimeout(500);
	await expect(page.locator('.theme-editor-gone')).toContainText('deleted');
	expect(await savedTheme(page)).not.toContain('MyFolio');
	await click(page, '[data-gone-undo]');
	await page.locator('.theme-editor').waitFor();
	expect(await page.evaluate(() => document.documentElement.dataset.oiTheme)).toBe('MyFolio');
	// from the card's menu: at once, a note with Undo; then Ctrl+Z brings it back
	await click(page, '[data-theme-more]');
	await page.waitForTimeout(200);
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu [role="menuitem"], .menu button, .menu-item')].find((item) => item.textContent?.trim() === 'Delete')?.click());
	await page.waitForTimeout(500);
	await expect(page.locator('.toast')).toContainText('Undo');
	expect(await savedTheme(page)).not.toContain('MyFolio');
	await undo(page);
	expect(await savedTheme(page)).toContain('MyFolio');
	noError(errorList);
});

test('the page’s color leaves the sidebar’s alone; the Block part’s link shows the part from its top', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Glass' } });
	await openEditor(page, 'Surface');
	const variable = (name: string) => page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(name), name);
	const sidebar = await variable('--oi-color-sidebar');
	const pageColor = await variable('--oi-color-page');
	await click(page, '.theme-editor-part [data-color="Color.Page"]');
	await page.waitForTimeout(400);
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.oi-palette [data-color], .palette-swatch, .oi-color-menu button')].find((item) => /#|color/i.test(item.outerHTML))?.click());
	await page.waitForTimeout(400);
	expect(await variable('--oi-color-sidebar')).toBe(sidebar);
	expect(await variable('--oi-color-page')).not.toBe(pageColor);
	await page.evaluate(() => (document.querySelector('.setting-modal .setting-body')!.scrollTop = 99999));
	await click(page, '.theme-glass-grid [data-part="Block"]');
	await page.waitForTimeout(400);
	const nav = await page.evaluate(() => {
		const box = document.querySelector('.theme-editor-nav')!.getBoundingClientRect();
		const body = document.querySelector('.setting-modal .setting-body')!.getBoundingClientRect();
		return { top: Math.round(box.top - body.top), height: Math.round(body.height), part: document.querySelector<HTMLElement>('.theme-editor-nav [aria-pressed="true"]')?.dataset.part };
	});
	expect(nav.part).toBe('Block');
	// the part's tabs in view, near the top
	expect(nav.top).toBeGreaterThanOrEqual(-2);
	expect(nav.top).toBeLessThan(nav.height / 2);
	noError(errorList);
});

test('the Surface picture shows each layer’s color: the sidebar’s and the card’s too', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Surface');
	// as rgb(): Chrome gives a mixed color as color(srgb 0.88 0.19 0.12)
	const colorOf = (selector: string) =>
		page.evaluate((selector) => {
			const css = getComputedStyle(document.querySelector(selector)!).backgroundColor;
			const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(css);
			return srgb ? `rgb(${srgb.slice(1, 4).map((part) => Math.round(Number(part) * 255)).join(', ')})` : css;
		}, selector);
	const before = { side: await colorOf('.tw-side'), card: await colorOf('.tw-card') };
	await page.evaluate(() => {
		document.documentElement.style.setProperty('--oi-color-sidebar', 'rgb(224, 49, 31)');
		document.documentElement.style.setProperty('--oi-color-card', 'rgb(31, 120, 224)');
	});
	expect(await colorOf('.tw-side')).toBe('rgb(224, 49, 31)');
	expect(await colorOf('.tw-card')).toBe('rgb(31, 120, 224)');
	expect(before.side).not.toBe('rgb(224, 49, 31)');
	// the theme cards' pictures draw the sidebar and the cards in each theme's own colors
	expect(await page.locator('.theme-card .tt-card').count()).toBeGreaterThan(0);
	noError(errorList);
});

test('the status bar: its items as chips in the Layout part (+ adds, × takes off, a drag moves), for the theme; the language in the Type part', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Layout');
	// the Appearance page itself has neither: they are in the editor
	expect(await page.locator('.setting-body > h3', { hasText: 'Status bar' }).count()).toBe(0);
	const shown = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#status [data-id]')].map((item) => item.dataset.id));
	const chipList = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.theme-status-chip')].map((item) => item.dataset.statusId));
	expect(await shown()).not.toContain('App.BlockCount');
	// + lists the others; a pick goes last
	await click(page, '.theme-editor [data-status-add]');
	await page.locator('.theme-status-menu').waitFor();
	await click(page, '.theme-status-menu [data-status-pick="App.BlockCount"]');
	await page.waitForTimeout(600);
	expect((await shown()).at(-1)).toBe('App.BlockCount');
	expect(await page.evaluate(() => JSON.parse(localStorage.getItem('OctaetherInk.Theme') ?? '{}').MyFolio)).toMatch(/Status: \[.*App\.BlockCount\]/);
	// dragged to the front, with the pointer: first in the bar too
	const first = (await chipList())[0]!;
	await page.locator('.theme-status-row[data-list="Status"]').scrollIntoViewIfNeeded();
	const from = (await page.locator('.theme-status-chip[data-status-id="App.BlockCount"] > span').boundingBox())!;
	const to = (await page.locator(`.theme-status-chip[data-status-id="${first}"]`).boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x - 20, from.y + from.height / 2, { steps: 4 });
	await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 8 });
	// a copy of the chip under the pointer while it moves
	expect(await page.locator('.oi-drag-ghost').count()).toBe(1);
	await page.mouse.up();
	await page.waitForTimeout(500);
	expect((await chipList())[0]).toBe('App.BlockCount');
	expect((await shown())[0]).toBe('App.BlockCount');
	// × takes one off
	await click(page, '.theme-editor [data-status-remove="App.BlockCount"]');
	await page.waitForTimeout(500);
	expect(await shown()).not.toContain('App.BlockCount');
	// another theme: as Setting has it
	await click(page, '[data-theme-card="Classic"] .theme-card-pick');
	await page.waitForTimeout(400);
	expect(await shown()).not.toContain('App.BlockCount');
	await click(page, '.theme-editor-nav [data-part="Type"]');
	await page.waitForTimeout(200);
	expect(await page.locator('.theme-editor-slot select[data-language] option').count()).toBeGreaterThanOrEqual(3);
	noError(errorList);
});

test('the cards: ⋯ clear of the name and colors; Delete themes puts a red × on each of yours, Delete all yours, Ctrl+Z brings them back', async ({ page }) => {
	const file = (name: string) => `Kind: Theme\nName: ${name}\nFormat: Oi 1\nBase: Folio\n`;
	const errorList = await start(page, { library: { MyNotebook2: file('MyNotebook2'), Imported1: file('Imported1'), Imported2: file('Imported2') } });
	await openSetting(page, 'Appearance');
	const overlap = await page.evaluate(() => {
		const card = document.querySelector('[data-theme-card="MyNotebook2"]')!;
		const more = card.querySelector('.theme-card-more')!.getBoundingClientRect();
		return [...card.querySelectorAll('.theme-card-name, .theme-swatch-row')].some((element) => {
			const box = element.getBoundingClientRect();
			return more.left < box.right && more.right > box.left && more.top < box.bottom && more.bottom > box.top;
		});
	});
	expect(overlap).toBe(false);
	await click(page, '[data-theme-action="DeleteMode"]');
	await page.waitForTimeout(200);
	expect(await page.locator('.theme-card-delete').count()).toBe(3);
	await click(page, '[data-theme-card="Imported1"] [data-theme-delete]');
	await page.waitForTimeout(400);
	expect(await savedTheme(page)).toEqual(['MyNotebook2', 'Imported2']);
	await expect(page.locator('[data-theme-action="DeleteAll"]')).toContainText('2');
	await click(page, '[data-theme-action="DeleteAll"]');
	await page.waitForTimeout(400);
	expect(await savedTheme(page)).toEqual([]);
	// none of yours left: the delete buttons go
	expect(await page.locator('[data-theme-action="DeleteAll"], [data-theme-action="DeleteMode"]').count()).toBe(0);
	await undo(page);
	expect((await savedTheme(page)).sort()).toEqual(['Imported2', 'MyNotebook2']);
	noError(errorList);
});

test('a note’s own color: from its tab’s menu, over its folder’s, on its tab; Ctrl+Z takes it back', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Notebook', 'Folder.Color': ['Basic: #7a3db8'] } });
	await openNote(page, 'Basic/Write.oi');
	const tabColor = () => page.evaluate(() => document.querySelector<HTMLElement>('#tabBar .tab.active')!.style.getPropertyValue('--oi-folder-color'));
	expect(await tabColor()).toBe('#7a3db8');
	await page.locator('#tabBar .tab.active').click({ button: 'right' });
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((item) => item.textContent?.includes('Note color'))!.click());
	await page.locator('.oi-palette-swatch').first().waitFor();
	const picked = await page.evaluate(() => {
		const swatch = [...document.querySelectorAll<HTMLElement>('.oi-palette-swatch')].find((item) => /^#[0-9a-f]{6}$/i.test(item.dataset.color ?? ''))!;
		swatch.click();
		return swatch.dataset.color!.toLowerCase();
	});
	await page.waitForTimeout(300);
	expect((await tabColor()).toLowerCase()).toBe(picked);
	// in the sidebar: its name in its color, and the open one's bar; no dot
	const row = await page.evaluate(() => {
		const item = document.querySelector<HTMLElement>('.sidebar [data-path="Basic/Write.oi"]')!;
		const name = item.querySelector('.tree-name')!;
		return { own: item.classList.contains('own-color'), dot: getComputedStyle(name, '::before').content, bar: getComputedStyle(item).boxShadow, text: getComputedStyle(name).color };
	});
	expect(row.own).toBe(true);
	expect(row.dot === 'none' || row.dot === 'normal').toBe(true);
	expect(row.bar).toContain('inset');
	expect(row.text).not.toBe('rgb(0, 0, 0)');
	await undo(page);
	expect(await tabColor()).toBe('#7a3db8');
	noError(errorList);
});

test('a new note and a new folder: Ctrl+Z takes either back; a folder left as it came goes, as a blank note does', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Basic/Write.oi');
	const tabCount = () => page.locator('#tabBar .tab').count();
	const before = await tabCount();
	await click(page, '#tabBar .tab-new');
	await page.waitForTimeout(400);
	expect(await tabCount()).toBe(before + 1);
	await undo(page);
	expect(await tabCount()).toBe(before);
	expect(await page.evaluate(() => document.querySelector('#tabBar .tab.active .tab-title')?.textContent)).toBe('Write');
	await undo(page, true);
	expect(await tabCount()).toBe(before + 1);
	await undo(page);
	// a folder: Escape leaves nothing behind, and nor does Ctrl+Z in its name field
	const folderList = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sidebar .tree-folder')].map((item) => item.dataset.path));
	const start0 = await folderList();
	await click(page, '.sidebar [data-action="NewFolder"]');
	await page.locator('.tree-rename').waitFor();
	await page.keyboard.press('Escape');
	await page.waitForTimeout(400);
	expect(await folderList()).toEqual(start0);
	await click(page, '.sidebar [data-action="NewFolder"]');
	await page.locator('.tree-rename').waitFor();
	await page.keyboard.press('Control+z');
	await page.waitForTimeout(400);
	expect(await folderList()).toEqual(start0);
	expect(await page.locator('.tree-rename').count()).toBe(0);
	// named, it stays, and Ctrl+Z takes it back
	await click(page, '.sidebar [data-action="NewFolder"]');
	await page.locator('.tree-rename').waitFor();
	await page.keyboard.type('Physics');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(400);
	expect(await folderList()).toContain('Physics');
	await undo(page);
	expect(await folderList()).not.toContain('Physics');
	// a folder renamed from the sidebar (F2): Ctrl+Z gives it its name back
	await page.locator('.sidebar [data-path="Example"]').click({ button: 'right' });
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.menu-item')].find((item) => item.textContent?.includes('Rename'))!.click());
	await page.locator('.tree-rename').waitFor();
	await page.keyboard.press('Control+a');
	await page.keyboard.type('Sample');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(400);
	expect(await folderList()).toContain('Sample');
	await undo(page);
	expect(await folderList()).toContain('Example');
	expect(await folderList()).not.toContain('Sample');
	noError(errorList);
});

test('a row of the file tree stays inside its folder: what lights it starts past the folder’s guide line', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Classic' } });
	await openNote(page, 'Block/Plot.oi');
	const look = await page.evaluate(() => {
		const row = document.querySelector<HTMLElement>('.sidebar [data-path="Block/Plot.oi"]')!;
		const folder = document.querySelector<HTMLElement>('.sidebar [data-path="Block"]')!;
		const guide = getComputedStyle(row, '::before');
		const rowBox = row.getBoundingClientRect();
		// the guide line of its folder: 1px at the start of the ::before, drawn left of the row
		const guideX = rowBox.left + Number.parseFloat(guide.left);
		return { rowLeft: rowBox.left, guideX, folderLeft: folder.getBoundingClientRect().left, background: getComputedStyle(row).backgroundColor };
	});
	expect(look.rowLeft).toBeGreaterThan(look.guideX + 1);
	expect(look.rowLeft).toBeGreaterThan(look.folderLeft);
	expect(look.background).not.toBe('rgba(0, 0, 0, 0)');
	noError(errorList);
});

test('Section tabs: each in its folder’s color, the open one solid over a band of its color', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Notebook', 'Folder.Color': ['Basic: #7a3db8', 'Block: #2f8a5a'] } });
	await openNote(page, 'Basic/Write.oi');
	// a second note in a tab behind it (Ctrl+click)
	await click(page, '.sidebar [data-path="Block"]');
	await page.waitForTimeout(150);
	await page.evaluate(() => document.querySelector('.sidebar [data-path="Block/Table.oi"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })));
	await page.waitForTimeout(500);
	const look = await page.evaluate(() => {
		const bar = document.querySelector<HTMLElement>('#tabBar')!;
		const tabList = [...bar.querySelectorAll<HTMLElement>('.tab')];
		const active = bar.querySelector<HTMLElement>('.tab.active')!;
		const other = tabList.find((tab) => !tab.classList.contains('active') && tab.style.getPropertyValue('--oi-folder-color'))!;
		return {
			active: getComputedStyle(active).backgroundColor,
			activeText: getComputedStyle(active).color,
			other: getComputedStyle(other).backgroundColor,
			band: getComputedStyle(bar).boxShadow,
			corner: getComputedStyle(active).borderTopLeftRadius,
			bottom: getComputedStyle(active).borderBottomLeftRadius,
		};
	});
	expect(look.active).toBe('rgb(122, 61, 184)');
	expect(look.activeText).toMatch(/rgb\((25[0-5]|24\d), (25[0-5]|24\d), (25[0-5]|24\d)\)|oklab|oklch|color\(/);
	expect(look.other).not.toBe('rgba(0, 0, 0, 0)');
	expect(look.other).not.toBe(look.active);
	expect(look.band).toContain('rgb(122, 61, 184)');
	expect(Number.parseFloat(look.corner)).toBeGreaterThanOrEqual(6);
	expect(look.bottom).toBe('0px');
	noError(errorList);
});

test('the text size: a size chosen before goes into the theme, the Type part’s slider sizes the note', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Appearance.FontSize': '19px' } });
	await page.waitForTimeout(500);
	const noteSize = () => page.evaluate(() => getComputedStyle(document.getElementById('note')!).fontSize);
	expect(await page.evaluate(() => document.documentElement.dataset.oiTheme)).toBe('MyFolio');
	expect(await noteSize()).toBe('19px');
	await openEditor(page, 'Type');
	await slide(page, '[data-glass="Size.Body"]', 21);
	await page.waitForTimeout(300);
	expect(await noteSize()).toBe('21px');
	expect(await page.evaluate(() => [...document.querySelectorAll('.setting-row .setting-name')].some((item) => item.textContent === 'Text size'))).toBe(false);
	noError(errorList);
});

test('the Theme plugin off: Classic, and Text size in Appearance as a slider', async ({ page }) => {
	const errorList = await start(page, { enabled: { Theme: false } });
	await openSetting(page, 'Appearance');
	const field = 'input[type="range"][data-setting="Appearance.FontSize"]';
	expect(await page.locator(field).inputValue()).toBe('16');
	expect(await page.locator('select[data-setting="Appearance.FontSize"]').count()).toBe(0);
	await slide(page, field, 18);
	await page.waitForTimeout(200);
	expect(await page.evaluate(() => getComputedStyle(document.getElementById('note')!).fontSize)).toBe('18px');
	expect(await page.evaluate(() => document.documentElement.dataset.oiTheme)).toBe('Classic');
	noError(errorList);
});

test('Ink’s palettes, in the Palette’s own panel: a color moved, changed, added, taken away; the bar has them at once', async ({ page }) => {
	const errorList = await start(page);
	await openEditor(page, 'Block');
	await click(page, '[data-block="Ink"]');
	await page.waitForTimeout(200);
	const panel = (kind: string) => page.locator(`.oi-palette[data-palette-for="${kind}"]`);
	const chip = (kind: string) => panel(kind).locator('.oi-palette-grid > [data-color]');
	const list = (kind: string) => chip(kind).evaluateAll((all) => all.map((element) => (element as HTMLElement).dataset.color));
	/** The list of palettes, opened where it is behind its name (a narrow window). */
	const palette = async (kind: string, name: string): Promise<void> => {
		const now = panel(kind).locator('.oi-palette-now');
		if (await now.isVisible()) await now.click();
		await panel(kind).locator('.oi-palette-list button', { hasText: name }).click();
	};
	const first = await list('Pen');
	expect(first[0]).toBe('Text');
	await chip('Pen').first().scrollIntoViewIfNeeded();
	const from = (await chip('Pen').nth(2).boundingBox())!;
	const to = (await chip('Pen').nth(1).boundingBox())!;
	await page.mouse.move(from.x + 12, from.y + 12);
	await page.mouse.down();
	await page.mouse.move(to.x + 4, to.y + 12, { steps: 6 });
	await expect(page.locator('.oi-drag-ghost')).toHaveCount(1);
	await page.mouse.up();
	await expect.poll(() => list('Pen')).toEqual([first[0], first[2], first[1], ...first.slice(3)]);
	// a click: the field changes that color; + adds the field's
	await chip('Pen').nth(1).click();
	await panel('Pen').locator('.oi-palette-hex').fill('#123456');
	await panel('Pen').locator('.oi-palette-hex').press('Enter');
	await panel('Highlighter').locator('.oi-palette-hex').fill('#abcdef');
	await panel('Highlighter').locator('[data-do="Add"]').click();
	// Edit: × on each
	await panel('Pen').locator('[data-do="Edit"]').click();
	await chip('Pen').last().locator('[data-take]').click();
	await expect.poll(() => list('Pen')).toEqual([first[0], '#123456', first[1], ...first.slice(3, -1)]);
	expect((await list('Highlighter')).at(-1)).toBe('#abcdef');
	// another theme's colors taken (Desk's inks), and back; kept as a palette
	const before = await list('Pen');
	await palette('Pen', 'Desk');
	await expect.poll(async () => (await list('Pen'))[1]).toBe('#1f2f5c');
	await page.locator('[data-history="Undo"]').click();
	await expect.poll(() => list('Pen')).toEqual(before);
	await palette('Pen', 'Keep as a palette');
	await expect(panel('Pen').locator('.oi-palette-item[data-name="MyFolio"]')).toHaveCount(1);
	await page.keyboard.press('Escape');
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Control+Alt+p');
	await page.waitForTimeout(400);
	await page.keyboard.press('h');
	await expect(page.locator('.oi-tool-option [data-color="#abcdef"]')).toBeVisible();
	await page.keyboard.press('p');
	await page.keyboard.press('2');
	await expect(page.locator('.oi-tool-option [data-color="#123456"]')).toHaveAttribute('aria-pressed', 'true');
	noError(errorList);
});
