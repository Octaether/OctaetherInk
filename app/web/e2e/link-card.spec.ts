// The link card: in the Edit view a click on a link edits it (the cursor where you clicked) and a card over it
// says where it goes and opens it; the same with a finger on a phone. Ctrl+click opens at once (here, by default),
// Ctrl+Shift+click in a tab behind, Alt+Enter from the keyboard.

import { expect, test } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start } from './helper';

const card = '.link-card:not([hidden])';

test('a click on a link edits it and shows its card: Open goes there; Ctrl+Shift+click opens it behind; Alt+Enter from the keyboard', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.waitForTimeout(800);
	// a click: the cursor in the link, the card over it, the note still here
	await page.locator('#note [data-oi-link="Write"]').first().click();
	await expect(page.locator(card)).toBeVisible();
	await expect(page.locator(`${card} .link-card-where`)).toHaveText('Write');
	await expect(page.locator('.inline-title')).toHaveValue('Welcome');
	// Open: there, in this tab
	await page.locator(`${card} .link-card-open`).click();
	await expect(page.locator('.inline-title')).toHaveValue('Write');
	await expect(page.locator(card)).toHaveCount(0);
	// Ctrl+Shift+click: a tab behind, this note stays in front
	await openNote(page, 'Welcome.oi');
	await page.waitForTimeout(500);
	const tabCount = await page.locator('.tab').count();
	await page.locator('#note [data-oi-link="Write"]').first().click({ modifiers: ['Control', 'Shift'] });
	await expect(page.locator('.tab')).toHaveCount(tabCount + 1);
	await expect(page.locator('.inline-title')).toHaveValue('Welcome');
	// (the tab behind settles)
	await page.waitForTimeout(500);
	// Alt+Enter with the cursor in the link: there
	await page.keyboard.press('Escape');
	await page.locator('#note [data-oi-link="Write"]').first().click();
	await expect(page.locator(card)).toBeVisible();
	await page.keyboard.press('Alt+Enter');
	await expect(page.locator('.inline-title')).toHaveValue('Write');
	noError(errorList);
});

test('the card for a note not made yet (Create), a web address, a tag; Remove keeps the text', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, 'See [[Nowhere Yet]] and [the site](https://example.org/page) and #exam here.');
	await page.waitForTimeout(800);
	const paragraph = page.locator('#note > .oi-frame[data-oi-type="Text"]').last();
	// a note that doesn't exist: says so, and offers Create
	await paragraph.locator('[data-oi-link="Nowhere Yet"]').click();
	await expect(page.locator(`${card} .link-card-where`)).toHaveText('No note “Nowhere Yet” yet');
	await expect(page.locator(`${card} .link-card-open`)).toHaveText('Create');
	// Remove: the label stays, the brackets go
	await page.locator(`${card} [data-action="Remove"]`).click();
	await page.keyboard.press('Escape');
	await expect.poll(() => sourceText(page)).toContain('See Nowhere Yet and [the site](https://example.org/page)');
	// a web link: where it goes
	await paragraph.locator('a[href]', { hasText: 'the site' }).click();
	await expect(page.locator(`${card} .link-card-where`)).toHaveText('example.org/page');
	await page.keyboard.press('Escape');
	// a tag: Search
	await paragraph.getByText('exam').first().click();
	await expect(page.locator(`${card} .link-card-where`)).toHaveText('#exam');
	await expect(page.locator(`${card} .link-card-open`)).toHaveText('Search');
	noError(errorList);
});

test.describe('on a phone', () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
	test('a tap on a link edits it and shows the card; a tap on Open goes there', async ({ page }) => {
		const errorList = await start(page);
		await openNote(page, 'Welcome.oi');
		await page.waitForTimeout(800);
		await page.locator('#note [data-oi-link="Write"]').first().tap();
		await expect(page.locator(card)).toBeVisible();
		await expect(page.locator('.inline-title')).toHaveValue('Welcome');
		await page.locator(`${card} .link-card-open`).tap();
		await expect(page.locator('.inline-title')).toHaveValue('Write');
		noError(errorList);
	});
});

test('a middle-click opens a link in a tab behind (a key of Open the link in a tab behind); a right-click gives the block menu', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.waitForTimeout(800);
	const link = page.locator('#note [data-oi-link="Write"]').first();
	const tabCount = await page.locator('.tab').count();
	// the wheel: a tab behind, this note stays in front
	await link.click({ button: 'middle' });
	await expect(page.locator('.tab')).toHaveCount(tabCount + 1);
	await expect(page.locator('.inline-title')).toHaveValue('Welcome');
	await page.waitForTimeout(400);
	// right-click: the block menu, as anywhere (the card already opens the link)
	await link.click({ button: 'right' });
	await expect(page.locator('.menu')).toBeVisible();
	await expect(page.locator('.menu')).not.toContainText('Open in a tab behind');
	await expect(page.locator('.inline-title')).toHaveValue('Welcome');
	noError(errorList);
});

test('in Setting → Hotkey a click is recorded as a key, its button named (Right-click, Shift+Left-click); Esc ends the recording, not the window', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.locator('[data-command="Setting.Open"]').first().click();
	await page.locator('.setting-nav [data-section="Hotkey"]').click();
	await page.locator('.hotkey-search').fill('new tab');
	const add = page.locator('[data-record="Link.OpenNewTab"]');
	const row = add.locator('xpath=ancestor::div[contains(@class,"hotkey-row")]');
	// a click on the command's name (not a control): that is the key
	const name = async () => (await row.locator('.hotkey-command span').boundingBox())!;
	// a right click: the key, and no menu
	await add.click();
	const first = await name();
	await page.mouse.click(first.x + 5, first.y + first.height / 2, { button: 'right' });
	await expect(row.locator('.key-chip')).toHaveText(['Right-click']);
	await expect(page.locator('.menu')).toHaveCount(0);
	// Shift + a left click
	await add.click();
	await page.keyboard.down('Shift');
	const second = await name();
	await page.mouse.click(second.x + 5, second.y + second.height / 2);
	await page.keyboard.up('Shift');
	await expect(row.locator('.key-chip')).toHaveText(['Right-click', 'Shift+Left-click']);
	await expect(row.locator('[data-reset]')).toHaveCount(1);
	// Esc while recording: the recording ends, the window stays
	await add.click();
	await page.keyboard.press('Escape');
	await expect(page.locator('.key-type')).toHaveCount(0);
	await expect(page.locator('.setting-nav')).toBeVisible();
	// both taken off: the default again (none), so no ↺
	await row.locator('[data-remove-key]').first().click();
	await row.locator('[data-remove-key]').first().click();
	await expect(row.locator('.key-chip')).toHaveCount(0);
	await expect(row.locator('[data-reset]')).toHaveCount(0);
	noError(errorList);
});

test('in Setting → Hotkey, + on one row then another: only the last one records; a click outside ends it', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.locator('[data-command="Setting.Open"]').first().click();
	await page.locator('.setting-nav [data-section="Hotkey"]').click();
	await page.locator('.hotkey-search').fill('block');
	const addList = page.locator('.hotkey-table [data-record]');
	for (let index = 0; index < 3; index++) await addList.nth(index).click();
	await expect(page.locator('.key-add.recording')).toHaveCount(1);
	await expect(addList.nth(2)).toHaveClass(/recording/);
	await expect(page.locator('.key-type')).toHaveCount(1);
	// a click on the page outside it: nothing recorded, the + back
	await page.locator('.setting-body h2').click();
	await expect(page.locator('.key-add.recording')).toHaveCount(0);
	await expect(page.locator('.key-type')).toHaveCount(0);
	noError(errorList);
});
