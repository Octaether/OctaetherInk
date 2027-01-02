// The app on a phone: rows that scroll instead of wrapping (tabs, the ribbon, the ink bar), everything below the clock and
// above the home bar, and nothing typed in behind the on-screen keyboard. A browser here has neither a notch nor a
// keyboard: the safe areas are given as the page's own variables, and the keyboard is a smaller visual viewport.

import { type Page, devices, expect, test } from '@playwright/test';
import { click, editorValue, newNote, noError, sourceText, start } from './helper';

const { defaultBrowserType: _, ...phone } = devices['iPhone 13 Pro Max'];
const height = 926;
test.use({ ...phone, viewport: { width: 428, height } });

const safe = { top: 47, bottom: 34 };
const keyboard = 370;

async function startPhone(page: Page, setting: Record<string, unknown> = {}, guide = true): Promise<string[]> {
	await page.addInitScript((safe) => {
		addEventListener('DOMContentLoaded', () => {
			const style = document.createElement('style');
			style.textContent = `:root { --oi-safe-top: ${safe.top}px !important; --oi-safe-bottom: ${safe.bottom}px !important; }`;
			document.head.append(style);
		});
		const view = new EventTarget() as EventTarget & Record<string, unknown>;
		let covered = 0;
		const size: Record<string, () => number> = { height: () => window.innerHeight - covered, width: () => window.innerWidth, scale: () => 1, offsetTop: () => 0, offsetLeft: () => 0, pageTop: () => 0, pageLeft: () => 0 };
		for (const name in size) Object.defineProperty(view, name, { get: size[name] });
		Object.defineProperty(window, 'visualViewport', { value: view });
		(window as unknown as { setKeyboard(height: number): void }).setKeyboard = (height) => {
			covered = height;
			view.dispatchEvent(new Event('resize'));
		};
	}, safe);
	return start(page, { setting, guide });
}

/** The keyboard comes up (or, with 0, goes). */
async function setKeyboard(page: Page, height: number): Promise<void> {
	await page.evaluate((height) => (window as unknown as { setKeyboard(height: number): void }).setKeyboard(height), height);
	await page.waitForTimeout(150);
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
const focused = (page: Page) =>
	page.evaluate(() => {
		const rect = document.activeElement!.getBoundingClientRect();
		return { name: (document.activeElement as HTMLElement).className, top: rect.top, bottom: rect.bottom };
	});

for (const theme of ['Swiss', 'Classic', 'Dock']) {
	test(`${theme}: what is at the top is below the clock, and the ribbon is one row that scrolls`, async ({ page }) => {
		const errorList = await startPhone(page, { 'Theme.Active': theme });
		const first = theme === 'Dock' ? '#viewHeader' : '#tabBar';
		expect((await box(page, first)).y).toBe(safe.top);
		const ribbon = await page.locator('.ribbon').evaluate((element) => {
			const list = [...element.querySelectorAll<HTMLElement>('.ribbon-button')].filter((button) => button.offsetParent !== null).map((button) => button.getBoundingClientRect());
			return { row: new Set(list.map((rect) => Math.round(rect.top))).size, least: Math.min(...list.map((rect) => Math.min(rect.width, rect.height))), low: Math.max(...list.map((rect) => rect.bottom)), scrolls: element.scrollWidth > element.clientWidth };
		});
		expect(ribbon.row).toBe(1);
		expect(ribbon.least).toBeGreaterThanOrEqual(44);
		expect(ribbon.low).toBeLessThanOrEqual(height - safe.bottom);
		expect(ribbon.scrolls).toBe(true);
		// its last button is reached by scrolling
		await page.locator('#ribbonSetting').scrollIntoViewIfNeeded();
		await page.locator('#ribbonSetting').tap();
		await page.locator('.setting-modal').waitFor();
		expect((await box(page, '.setting-modal')).y).toBeGreaterThanOrEqual(safe.top);
		noError(errorList);
	});
}

test('many tabs scroll in their row, each as wide as its name, the open one in sight', async ({ page }) => {
	const errorList = await startPhone(page, { 'Theme.Active': 'Swiss' });
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tree-folder')].filter((row) => row.dataset.path === 'Block').forEach((row) => row.click()));
	for (const name of ['Calendar', 'Plot', 'Chemistry', 'Property', 'Table']) {
		await page.evaluate((path) => document.querySelector(`.tree-item[data-path="${path}"]`)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), `Block/${name}.oi`);
		await page.waitForTimeout(400);
	}
	const list = await page.locator('#tabBar .tab-list').evaluate((element) => ({ scrolls: element.scrollWidth > element.clientWidth, cut: [...element.querySelectorAll<HTMLElement>('.tab-title')].filter((title) => title.scrollWidth > title.clientWidth + 1).length }));
	expect(list.scrolls).toBe(true);
	expect(list.cut).toBe(0);
	const open = await box(page, '#tabBar .tab.active');
	expect(open.x).toBeGreaterThanOrEqual(0);
	expect(open.x + open.width).toBeLessThanOrEqual(428);
	noError(errorList);
});

test('the sidebar: the vault’s name clear of the screen’s corner', async ({ page }) => {
	await startPhone(page, { 'Theme.Active': 'Swiss' });
	await page.locator('#ribbonSidebar').tap();
	const vault = await box(page, '.vault-button');
	expect(vault.y + vault.height).toBeLessThanOrEqual(height - safe.bottom);
	expect(vault.x).toBeGreaterThanOrEqual(12);
});

test('a new note from the sidebar: the sidebar closes, its four layouts in one row', async ({ page }) => {
	const errorList = await startPhone(page, { 'Theme.Active': 'Swiss' });
	await page.locator('#ribbonSidebar').tap();
	await page.locator('.sidebar [data-action="NewNote"]').tap();
	await expect(page.locator('body')).not.toHaveClass(/sidebar-open/);
	expect((await focused(page)).name).toContain('inline-title');
	const top = await page.locator('.layout-choice').evaluateAll((list) => new Set(list.map((item) => Math.round(item.getBoundingClientRect().top))).size);
	expect(await page.locator('.layout-choice').count()).toBe(4);
	expect(top).toBe(1);
	noError(errorList);
});

test('the ink bar: one row, its tools scroll, Undo, Redo, and Close stay', async ({ page }) => {
	const errorList = await startPhone(page, { 'Theme.Active': 'Swiss' });
	await click(page, '.ribbon [data-command="Ink.Pen"]');
	await page.locator('.oi-tool-row').waitFor();
	await page.locator('.oi-tool-bar [data-tool="Shape"]').tap();
	for (const row of ['.oi-tool-row', '.oi-tool-option']) expect((await box(page, row)).height).toBeLessThan(54);
	const end = async (): Promise<number[]> => Promise.all(['Undo', 'Redo', 'Close'].map(async (name) => (await box(page, `.oi-tool-row [data-do="${name}"]`)).x));
	const before = await end();
	expect(Math.max(...before)).toBeLessThan(428 - 34);
	const scroll = page.locator('.oi-tool-scroll');
	expect(await scroll.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
	await page.locator('.oi-tool-bar [data-do="Insert"]').scrollIntoViewIfNeeded();
	expect(await end()).toEqual(before);
	// the bar drawn again: its tools stay where they were scrolled to
	const along = await scroll.evaluate((element) => element.scrollLeft);
	expect(along).toBeGreaterThan(0);
	await page.locator('.oi-tool-bar [data-tool="Arrow"]').tap();
	expect(await scroll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
	noError(errorList);
});

test('the keyboard: a new event’s card, a field low in the page, and the sidebar’s are above it, and a tap beside puts it away', async ({ page }) => {
	const errorList = await startPhone(page, { 'Theme.Active': 'Swiss' });
	await newNote(page, `${'A paragraph.\n\n'.repeat(4)}Calendar {Show: Week, Date: 2026-09-02}:\n\tEvent {Start: 2026-09-02 09:00, End: 10:30}: Algebra\n\n${'Another paragraph.\n\n'.repeat(30)}`);
	// (the page is at its end, where the text was put in; the blocks at its start take their real size as they are drawn)
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(200);
	await page.locator('.oi-calendar [data-action="New"]').tap();
	const card = page.locator('.oi-calendar-popover');
	await card.waitFor();
	const before = await box(page, '.oi-calendar-popover');
	await setKeyboard(page, keyboard);
	expect((await focused(page)).name).toContain('oi-calendar-name-input');
	expect((await focused(page)).bottom).toBeLessThan(height - keyboard);
	const now = await box(page, '.oi-calendar-popover');
	expect(now.y).toBeGreaterThanOrEqual(safe.top);
	expect(now.y + now.height).toBeLessThanOrEqual(height - keyboard);
	// its last field too
	await card.locator('input[name="place"]').focus();
	await page.waitForTimeout(150);
	expect((await focused(page)).bottom).toBeLessThanOrEqual(height - keyboard);
	// the keyboard gone: the card as it was
	await setKeyboard(page, 0);
	expect((await box(page, '.oi-calendar-popover')).y).toBeCloseTo(before.y, 0);
	await page.keyboard.press('Escape');

	// text low in the page
	const text = page.locator('#note .oi-frame[data-oi-type="Text"]').nth(20);
	await text.evaluate((element) => element.scrollIntoView({ block: 'end' }));
	await page.waitForTimeout(200);
	await text.tap();
	await page.waitForTimeout(300);
	await setKeyboard(page, keyboard);
	expect((await focused(page)).bottom).toBeLessThanOrEqual(height - keyboard);
	await expect(page.locator('.ribbon')).toBeHidden();
	await setKeyboard(page, 0);
	await expect(page.locator('.ribbon')).toBeVisible();

	// a search in the sidebar; a tap beside it puts the keyboard away
	await page.locator('#ribbonSidebar').tap();
	await page.locator('.sidebar-tab').nth(1).tap();
	await page.locator('.search-input').focus();
	await setKeyboard(page, keyboard);
	expect((await focused(page)).name).toContain('search-input');
	expect(Number.parseFloat(await page.locator('.search-input').evaluate((element) => getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
	await page.locator('.sidebar').tap({ position: { x: 150, y: 400 } });
	await page.waitForTimeout(150);
	expect((await focused(page)).name).not.toContain('search-input');
	noError(errorList);
});

test('the keyboard: the slash menu opens above it', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, 'A paragraph.\n\n'.repeat(9));
	const box7 = (await page.locator('#note .oi-frame[data-oi-type="Text"]').nth(7).boundingBox())!;
	await page.touchscreen.tap(box7.x + 200, box7.y + box7.height / 2);
	await page.waitForTimeout(300);
	await setKeyboard(page, keyboard);
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('/');
	await page.locator('.menu').waitFor();
	const menu = await box(page, '.menu');
	expect(menu.y + menu.height).toBeLessThanOrEqual(height - keyboard);
	noError(errorList);
});

// ---------------------------------------------------------------- a finger

interface Finger {
	swipe(x: number, y: number, dx: number, dy: number): Promise<void>;
	/** Held still, moved by (dx, dy) if given, and let go. */
	hold(x: number, y: number, dx?: number, dy?: number): Promise<void>;
}

async function finger(page: Page): Promise<Finger> {
	const cdp = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
	const move = async (x: number, y: number, dx: number, dy: number): Promise<void> => {
		for (let step = 1; step <= 12; step++) {
			await send('touchMove', x + (dx * step) / 12, y + (dy * step) / 12);
			await page.waitForTimeout(16);
		}
	};
	return {
		async swipe(x, y, dx, dy) {
			await send('touchStart', x, y);
			await move(x, y, dx, dy);
			await send('touchEnd');
			await page.waitForTimeout(400);
		},
		async hold(x, y, dx = 0, dy = 0) {
			await send('touchStart', x, y);
			await page.waitForTimeout(600);
			if (dx || dy) await move(x, y, dx, dy);
			await send('touchEnd');
			await page.waitForTimeout(300);
		},
	};
}

const middle = async (page: Page, selector: string): Promise<{ x: number; y: number }> => {
	const rect = await box(page, selector);
	return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
};
const pageTop = (page: Page) => page.evaluate(() => document.getElementById('viewContent')!.scrollTop);

test('a plot: a swipe over it scrolls the page, a tap picks it, then it moves, a tap beside lets go', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, `${'A paragraph.\n\n'.repeat(4)}Plot {X: -5..5, Y: -5..5}:\n\ty = x^2\n\n${'Another paragraph.\n\n'.repeat(20)}`);
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(400);
	const touch = await finger(page);
	const label = () => page.locator('.oi-plot-frame svg').first().innerHTML();
	const at = await middle(page, '.oi-plot-frame');
	const before = await label();
	await touch.swipe(at.x, at.y, 0, -120);
	expect(await pageTop(page)).toBeGreaterThan(60);
	expect(await label()).toBe(before);
	// picked with a tap (the page stays), then a finger moves the view, and the page stays too
	const now = await middle(page, '.oi-plot-frame');
	await page.touchscreen.tap(now.x, now.y);
	await expect(page.locator('.oi-plot-focused')).toHaveCount(1);
	const top = await pageTop(page);
	await touch.swipe(now.x, now.y, 40, -60);
	expect(await pageTop(page)).toBe(top);
	expect(await label()).not.toBe(before);
	await page.touchscreen.tap(200, (await box(page, '.oi-plot')).y - 20);
	await expect(page.locator('.oi-plot-focused')).toHaveCount(0);
	noError(errorList);
});

test('a calendar: a swipe over the hours scrolls them and makes nothing; an event held opens its menu, held and dragged it moves', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, `Calendar {Show: Week, Date: 2026-09-02}:\n\tEvent {Start: 2026-09-02 10:00, End: 11:30}: Algebra\n\n${'Another paragraph.\n\n'.repeat(20)}`);
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(400);
	const touch = await finger(page);
	const hour = () => page.locator('.oi-calendar-scroll').evaluate((element) => element.scrollTop);
	const event = page.locator('.oi-calendar-event', { hasText: 'Algebra' });
	const grid = await box(page, '.oi-calendar-scroll');
	const before = await hour();
	// from an empty hour, and from the event itself
	await touch.swipe(grid.x + 300, grid.y + 200, 0, -80);
	expect(await hour()).toBeGreaterThan(before + 40);
	const from = (await event.boundingBox())!;
	const then = await hour();
	await touch.swipe(from.x + 30, from.y + 30, 0, 60);
	expect(await hour()).toBeLessThan(then - 30);
	await expect(page.locator('.oi-calendar-popover')).toHaveCount(0);
	expect(await page.locator('.oi-calendar-event').count()).toBe(1);
	await expect(event).toContainText('10:00–11:30');
	// held, its menu
	const still = (await event.boundingBox())!;
	await touch.hold(still.x + 30, still.y + 20);
	await expect(page.locator('.menu')).toHaveCount(1);
	await expect(page.locator('.menu')).toContainText('Delete');
	await page.keyboard.press('Escape');
	// held, then dragged two hours down: the page and the hours stay
	const top = [await pageTop(page), await hour()];
	const lifted = (await event.boundingBox())!;
	await touch.hold(lifted.x + 30, lifted.y + 20, 0, 88);
	expect([await pageTop(page), await hour()]).toEqual(top);
	await expect(event).toContainText('12:00–13:30');
	noError(errorList);
});

test('a file held in the sidebar: its menu, and the file under the finger isn’t opened; a tab held: its own', async ({ page }) => {
	const errorList = await startPhone(page);
	const touch = await finger(page);
	await page.locator('#ribbonSidebar').tap();
	await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tree-folder')].filter((row) => row.dataset.path === 'Block').forEach((row) => row.click()));
	const row = await middle(page, '.tree-item[data-path="Block/Plot.oi"]');
	await touch.hold(row.x, row.y);
	await expect(page.locator('.menu')).toHaveCount(1);
	for (const name of ['Open in a new tab', 'Rename', 'Note color']) await expect(page.locator('.menu')).toContainText(name);
	await expect(page.locator('#viewTitle')).toContainText('Welcome');
	await page.locator('.menu').getByText('Open in a new tab').tap();
	await expect(page.locator('#tabBar .tab')).toHaveCount(2);
	await page.waitForTimeout(300);
	const tab = await middle(page, '#tabBar .tab:not(.active) .tab-title');
	await touch.hold(tab.x, tab.y);
	await expect(page.locator('.menu')).toContainText('Close every other tab');
	await expect(page.locator('#viewTitle')).toContainText('Plot');
	noError(errorList);
});

test('Undo and Redo over the note: its own steps only, the page going to what changed', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, `First.\n\n${'Another paragraph.\n\n'.repeat(40)}`);
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(300);
	const undo = page.locator('#viewUndo');
	const first = page.locator('#note .oi-frame[data-oi-type="Text"]').first();
	const at = (await first.boundingBox())!;
	await page.touchscreen.tap(at.x + at.width - 6, at.y + at.height / 2);
	await page.waitForTimeout(300);
	await page.keyboard.press('End');
	await page.keyboard.type(' Typed.');
	await page.locator('#viewHeader .view-title').tap();
	await expect(first).toContainText('First. Typed.');
	// a setting changed since, and the page far from what was typed
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 900));
	await page.locator('#ribbonSetting').scrollIntoViewIfNeeded();
	await page.locator('#ribbonSetting').tap();
	await click(page, '[data-section="Appearance"]');
	await page.locator('[data-theme-mode="Dark"]').first().evaluate((element) => (element as HTMLElement).click());
	await page.locator('.setting-modal .modal-close').tap();
	await expect(page.locator('html')).toHaveAttribute('data-oi-mode', 'Dark');
	await undo.tap();
	await page.waitForTimeout(300);
	await expect(first).not.toContainText('Typed.');
	await expect(page.locator('html')).toHaveAttribute('data-oi-mode', 'Dark');
	await expect(first).toBeInViewport();
	await page.locator('#viewRedo').tap();
	await expect(first).toContainText('Typed.');
	await expect(page.locator('#viewRedo')).toBeDisabled();
	noError(errorList);
});

// ---------------------------------------------------------------- Setting

/** What is wrong with the Setting page shown: things pressed that cover each other, run off its side, or are too small for a finger. */
const settingFault = (page: Page): Promise<string[]> =>
	page.evaluate(() => {
		const body = document.querySelector('.setting-body')!;
		const port = body.getBoundingClientRect();
		const name = (element: Element) => `${(element.getAttribute('aria-label') || element.textContent || element.tagName).trim().slice(0, 30)} (${element.className})`;
		// (links in a line of text are as high as the text; a folded group's parts aren't there)
		const list = [...body.querySelectorAll('button, select, input:not([type="hidden"]), textarea')].filter((element) => (element as HTMLElement).checkVisibility({ contentVisibilityAuto: true, opacityProperty: true, visibilityProperty: true }) && !element.closest('details:not([open]) > :not(summary)') && !element.matches('.setting-link, .oi-shortcut-grip'));
		const faultList: string[] = body.scrollWidth > body.clientWidth ? ['the page scrolls sideways'] : [];
		const rectList = list.map((element) => (element.closest('label') ?? element).getBoundingClientRect());
		list.forEach((element, index) => {
			const rect = rectList[index]!;
			if (Math.min(rect.width, rect.height) < 28 && !element.matches('[type="checkbox"]')) faultList.push(`small: ${name(element)} ${Math.round(rect.width)} x ${Math.round(rect.height)}`);
			if (rect.left < port.left - 1 || rect.right > port.right + 1) faultList.push(`off the side: ${name(element)}`);
			for (let other = index + 1; other < Math.min(list.length, index + 30); other++) {
				const next = rectList[other]!;
				if (element.contains(list[other]!) || list[other]!.contains(element)) continue;
				if (Math.min(rect.right, next.right) - Math.max(rect.left, next.left) > 2 && Math.min(rect.bottom, next.bottom) - Math.max(rect.top, next.top) > 2) faultList.push(`over each other: ${name(element)}, ${name(list[other]!)}`);
			}
		});
		return [...new Set(faultList)];
	});

for (const width of [428, 375]) {
	test(`Setting at ${width} px: every page fits, × is clear of the pages’ row, and everything is a finger’s size`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		const errorList = await startPhone(page, { 'Theme.Active': 'Folio' });
		await click(page, '#ribbonSetting');
		await page.locator('.setting-modal').waitFor();
		const faultMap: Record<string, string[]> = {};
		const look = async (name: string): Promise<void> => {
			await page.waitForTimeout(250);
			const list = await settingFault(page);
			if (list.length > 0) faultMap[name] = list.slice(0, 8);
		};
		const sectionList = await page.locator('.setting-nav [data-section]').evaluateAll((list) => list.map((item) => (item as HTMLElement).dataset.section!));
		for (const section of sectionList) {
			await page.locator(`.setting-nav [data-section="${section}"]`).tap();
			// the page chosen is in sight, beside ×
			const nav = await box(page, '.setting-nav .active');
			const close = await box(page, '.setting-modal > .modal-close');
			expect(nav.x + nav.width, section).toBeLessThanOrEqual(close.x + 1);
			expect(nav.x, section).toBeGreaterThanOrEqual(0);
			await look(section);
			if (section === 'Appearance') {
				for (const part of ['Surface', 'Color', 'Type', 'Shape', 'Block']) {
					await click(page, `.theme-editor-nav [data-part="${part}"]`);
					await look(`${section}, ${part}`);
				}
			}
			if (section !== 'Module' && section !== 'Plugin') continue;
			for (const name of await page.locator('.setting-open[data-open]').evaluateAll((list) => list.filter((item) => /Setting \(/.test(item.textContent ?? '')).map((item) => (item as HTMLElement).dataset.open!))) {
				await click(page, `.setting-nav [data-section="${section}"]`);
				await click(page, `.setting-open[data-open="${name}"]`);
				await look(`${section}, ${name}`);
			}
		}
		expect(faultMap).toEqual({});
		noError(errorList);
	});
}

// ---------------------------------------------------------------- the row above the keyboard

test('the row above the keyboard: formats, Undo, a list’s levels, and a block, with the keyboard staying; its last button puts it away', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, 'Some words here.\n\n- alpha\n- beta\n');
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(1500);
	const row = page.locator('.key-row');
	const key = (name: string) => row.locator(`[data-key="${name}"]`);
	const open = async (text: string): Promise<void> => {
		const rect = (await page.locator('#note .oi-frame[data-oi-type="Text"]', { hasText: text }).last().locator('p, li').last().boundingBox())!;
		await page.touchscreen.tap(rect.x + rect.width - 4, rect.y + rect.height / 2);
		await page.waitForTimeout(300);
		await setKeyboard(page, keyboard);
	};
	await expect(row).toBeHidden();
	await open('Some words');
	await expect(row).toBeVisible();
	// it stands on the keyboard, in one line, and the page ends above it
	const bar = await box(page, '.key-row');
	expect(bar.y + bar.height).toBeCloseTo(height - keyboard, 0);
	expect((await box(page, '#viewContent')).y + (await box(page, '#viewContent')).height).toBeLessThanOrEqual(bar.y + 1);
	const hide = await box(page, '.key-row > [data-key="Hide"]');
	expect(hide.x + hide.width).toBeCloseTo(428, 0);
	expect(Math.min(...(await row.locator('button:visible').evaluateAll((list) => list.map((item) => Math.min(item.getBoundingClientRect().width, item.getBoundingClientRect().height)))))).toBeGreaterThanOrEqual(40);
	await expect(key('Indent')).toBeDisabled();
	// bold, typed, and over; the keyboard's field keeps the focus all along
	await page.keyboard.press('End');
	await page.keyboard.type(' So ');
	await key('Bold').tap();
	await page.keyboard.type('very bold');
	await key('Bold').tap();
	await page.keyboard.type(' now');
	expect(await editorValue(page)).toBe('Some words here. So **very bold** now');
	await expect(page.locator('.format-bar')).toBeHidden();
	await key('Undo').tap();
	expect(await editorValue(page)).not.toContain('now');
	await key('Redo').tap();
	expect(await editorValue(page)).toContain('** now');
	// "/" on a line with words: a new line below, with the list of blocks over the row
	await key('Insert').scrollIntoViewIfNeeded();
	await key('Insert').tap();
	await page.locator('.menu').waitFor();
	const menu = await box(page, '.menu');
	expect(menu.y + menu.height).toBeLessThanOrEqual(bar.y);
	expect(menu.y).toBeGreaterThanOrEqual(safe.top);
	expect((await box(page, '.key-row > [data-key="Hide"]')).x).toBe(hide.x);
	await page.keyboard.type('quote');
	await page.keyboard.press('Backspace');
	for (let count = 0; count < 5; count++) await page.keyboard.press('Backspace');
	// put away: the row with it, and what was typed is kept
	await key('Hide').tap();
	await page.waitForTimeout(200);
	expect(await editorValue(page)).toBeUndefined();
	await setKeyboard(page, 0);
	await expect(row).toBeHidden();
	// a list item: its levels
	await open('beta');
	await expect(page.locator('.list-bar')).toBeHidden();
	await key('Indent').scrollIntoViewIfNeeded();
	await key('Indent').tap();
	await page.waitForTimeout(200);
	expect(await editorValue(page)).toBe('- beta');
	await key('Hide').tap();
	await setKeyboard(page, 0);
	expect(await sourceText(page)).toContain('- alpha\n\t- beta');
	expect(await sourceText(page)).toContain('Some words here. So **very bold** now');
	noError(errorList);
});

test('the row above the keyboard in any other field: only its last button; menus show no keys', async ({ page }) => {
	const errorList = await startPhone(page);
	await page.locator('#ribbonSidebar').tap();
	await page.locator('.sidebar-tab').nth(1).tap();
	await page.locator('.search-input').focus();
	await setKeyboard(page, keyboard);
	await expect(page.locator('.key-row button:visible')).toHaveCount(1);
	await page.locator('.key-row [data-key="Hide"]').tap();
	await page.waitForTimeout(150);
	expect((await focused(page)).name).not.toContain('search-input');
	await setKeyboard(page, 0);
	await page.evaluate(() => document.querySelector<HTMLElement>('#sidebarBackdrop')!.click());
	const text = await middle(page, '#note .oi-frame[data-oi-type="Text"]');
	await (await finger(page)).hold(text.x, text.y);
	await expect(page.locator('.menu')).toContainText('Duplicate');
	await expect(page.locator('.menu .menu-key:visible')).toHaveCount(0);
	noError(errorList);
});

test('math, code, and a plot’s line: the phone’s keyboard adds no capitals; a paragraph has them', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, 'Words here.\n\nMath: x^2\n\nPlot {X: -5..5, Y: -5..5}:\n\ty = x^2\n');
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(1200);
	const capital = () => page.evaluate(() => document.activeElement?.getAttribute('autocapitalize'));
	for (const [type, want] of [['Text', 'sentences'], ['Math', 'off']] as const) {
		const at = await middle(page, `#note .oi-frame[data-oi-type="${type}"] .oi-content`);
		await page.touchscreen.tap(type === 'Text' ? 60 : at.x, at.y);
		await page.waitForTimeout(400);
		expect(await capital(), type).toBe(want);
		await page.keyboard.press('Escape');
	}
	await page.locator('.oi-plot-line').last().tap();
	expect(await capital()).toBe('off');
	noError(errorList);
});

test('on its side: the keyboard leaves the note and the row, and Setting fits beside the camera', async ({ page }) => {
	await page.setViewportSize({ width: 926, height: 428 });
	const errorList = await startPhone(page);
	await newNote(page, 'Some words here.\n');
	await page.waitForTimeout(800);
	const at = (await page.locator('#note .oi-frame[data-oi-type="Text"]').first().boundingBox())!;
	await page.touchscreen.tap(at.x + 60, at.y + 12);
	await page.waitForTimeout(300);
	await setKeyboard(page, 200);
	await expect(page.locator('.key-row')).toBeVisible();
	await expect(page.locator('.ribbon')).toBeHidden();
	const row = await box(page, '.key-row');
	expect(row.y + row.height).toBeCloseTo(228, 0);
	expect((await focused(page)).bottom).toBeLessThanOrEqual(row.y);
	// (the clock's height is taken here too, which a phone on its side doesn't have)
	expect((await box(page, '#viewContent')).height).toBeGreaterThan(90);
	await page.locator('.key-row [data-key="Hide"]').tap();
	await setKeyboard(page, 0);
	await expect(page.locator('#viewUndo')).toBeVisible();
	noError(errorList);
});

// ---------------------------------------------------------------- pictures and videos from the phone

test('an empty Image or Video: its button asks the phone for a file, which is kept in the vault and shown', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, 'Words here.\n');
	const text = (await page.locator('#note .oi-frame[data-oi-type="Text"]').first().boundingBox())!;
	await page.touchscreen.tap(text.x + 60, text.y + 12);
	await page.waitForTimeout(300);
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.type('/image');
	await page.locator('.menu').waitFor();
	await page.keyboard.press('Enter');
	const button = page.locator('#note .oi-media-choose');
	await expect(button).toHaveText('Choose a picture');
	expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
	// taken with the camera: no name of its own, so the note's
	const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
	const [picker] = await Promise.all([page.waitForEvent('filechooser'), button.tap()]);
	await picker.setFiles({ name: 'image.png', mimeType: 'image/png', buffer: pixel });
	await expect(page.locator('#note img.oi-image')).toHaveJSProperty('naturalWidth', 1);
	expect(await page.locator('body > input[type="file"]:not(#fileInput)').count()).toBe(0);
	await expect(button).toHaveCount(0);
	expect(await sourceText(page)).toMatch(/Words here\.\n\nImage: (?:\S+\/)?Untitled\.png/);
	// one step back: the empty block, and its button, again
	await page.locator('#viewUndo').tap();
	await expect(button).toHaveCount(1);
	// the Read view only shows
	await click(page, '#modeRead');
	await expect(button).toHaveCount(0);
	noError(errorList);
});

test('a big video is asked about first', async ({ page }) => {
	const errorList = await startPhone(page);
	await newNote(page, 'Video:\n');
	const button = page.locator('#note .oi-media-choose');
	await expect(button).toHaveText('Choose a video');
	const pick = async (): Promise<void> => {
		// (a file that only says it is big: the page reads its size alone)
		await page.evaluate(() => {
			const click = HTMLInputElement.prototype.click;
			HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
				HTMLInputElement.prototype.click = click;
				const file = new File(['video'], 'Lecture.mp4', { type: 'video/mp4' });
				Object.defineProperty(file, 'size', { value: 120 * 1024 * 1024 });
				Object.defineProperty(this, 'files', { value: [file] });
				this.dispatchEvent(new Event('change'));
			};
		});
		await button.tap();
		await expect(page.locator('.modal').last()).toContainText('“Lecture.mp4” is 120 MB');
	};
	await pick();
	await page.locator('.modal').last().getByText('Cancel').tap();
	await expect(button).toHaveCount(1);
	await pick();
	await page.locator('.modal').last().getByText('Add it').tap();
	await expect(button).toHaveCount(0);
	expect(await sourceText(page)).toMatch(/Video: (?:\S+\/)?Lecture\.mp4/);
	noError(errorList);
});
