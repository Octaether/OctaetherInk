// A calendar's event panel: a click on an event of its own shows it under the calendar, the page staying where it
// is (a tag at the window's bottom goes down to it when it is out of sight). Its head is its details: the name to
// type over, and when, repeat, and place, each with a small picker; ⋯ for its menu, ⌃ to hide it. Its notes are
// drawn and edited by the page's editor (a list, a link); an event without notes has Write notes. A wide calendar's
// notes are as wide as the page's text. The Week view's bottom edge drags taller, up to the whole day, where the
// page scrolls instead of the calendar, its bar and the days' names staying at the top.

import { type Page, devices, expect, test } from '@playwright/test';
import { editorValue, newNote, noError, sourceText, start } from './helper';

const calendarText = ['Calendar {Show: Week, Date: 2026-09-02}:', '\tEvent {Start: 2026-09-02 09:00, End: 10:30}: Linear Algebra', '\t\tRoom 204', '\tEvent {Start: 2026-09-03 13:00, End: 14:00}: Chemistry lab', ''].join('\n');

const chip = (page: Page, name: string) => page.locator('.oi-calendar-event', { hasText: name }).first();
const panel = (page: Page) => page.locator('#note .oi-frame.oi-event-open');
const head = (page: Page) => panel(page).locator('.oi-event-head');
const scrollTop = (page: Page): Promise<number> => page.evaluate(() => document.getElementById('viewContent')!.scrollTop);

test('an event under the calendar: the page stays, its head changes it, its notes are edited as the page is, ⌃ hides it', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, calendarText);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	const before = await scrollTop(page);
	await chip(page, 'Linear Algebra').click();
	await page.waitForTimeout(300);
	await expect(panel(page)).toBeAttached();
	await expect(panel(page)).toContainText('Room 204');
	// the page didn't move, and nothing floats over it
	expect(await scrollTop(page)).toBe(before);
	await expect(page.locator('.oi-calendar-popover')).toHaveCount(0);
	await head(page).scrollIntoViewIfNeeded();
	await expect(head(page).locator('.oi-event-name')).toHaveValue('Linear Algebra');
	await expect(head(page).locator('[data-panel="When"]')).toContainText('09:00–10:30');
	// the place: its picker under it, Enter keeps it
	await head(page).locator('[data-panel="Place"]').click();
	const picker = page.locator('.oi-calendar-popover[data-only="Place"]');
	await expect(picker).toBeVisible();
	await expect(picker.locator('input[name="title"]')).toBeHidden();
	await picker.locator('input[name="place"]').fill('B12');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	await expect(picker).toHaveCount(0);
	await expect(head(page).locator('[data-panel="Place"]')).toContainText('B12');
	// the name, typed over in place
	await head(page).locator('.oi-event-name').fill('Linear Algebra II');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	await expect(chip(page, 'Linear Algebra II')).toBeAttached();
	// the notes are the page's: a click on them edits them
	const room = panel(page).locator('.oi-frame[data-oi-type="Text"]', { hasText: 'Room 204' });
	await room.scrollIntoViewIfNeeded();
	const box = (await room.boundingBox())!;
	await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
	await page.waitForTimeout(300);
	await page.keyboard.press('End');
	await page.keyboard.type(', see [[Welcome]]');
	await page.keyboard.press('Enter');
	await page.keyboard.type('- bring the textbook');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	await expect(panel(page).locator('.oi-wikilink')).toHaveCount(1);
	await expect(panel(page).locator('li')).toContainText('bring the textbook');
	// ⌃ hides the panel; the notes are in the file, inside the event
	await head(page).locator('[data-panel="Hide"]').click();
	await page.waitForTimeout(200);
	await expect(panel(page)).toHaveCount(0);
	const text = await sourceText(page);
	expect(text).toMatch(/\tEvent \{Start: 2026-09-02 09:00, End: 10:30, Place: B12\}: Linear Algebra II\n\t\tRoom 204, see \[\[Welcome\]\]\n\n\t\t- bring the textbook/);
	noError(errorList);
});

test('an event without notes: Write notes opens a paragraph in it; a second click on the event hides it', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, calendarText);
	await chip(page, 'Chemistry lab').waitFor();
	await page.waitForTimeout(500);
	await chip(page, 'Chemistry lab').click();
	await page.waitForTimeout(200);
	await head(page).locator('[data-panel="Notes"]').click();
	await page.waitForTimeout(300);
	expect(await editorValue(page)).toBe('');
	await page.keyboard.type('Goggles');
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	await expect(panel(page)).toContainText('Goggles');
	await expect(head(page).locator('[data-panel="Notes"]')).toBeHidden();
	expect(await sourceText(page)).toContain('Chemistry lab\n\t\tGoggles');
	// open: a click on the event again hides it
	await chip(page, 'Chemistry lab').scrollIntoViewIfNeeded();
	await chip(page, 'Chemistry lab').click();
	await page.waitForTimeout(200);
	await expect(panel(page)).toHaveCount(0);
	noError(errorList);
});

test('a new event is made on the card, then opens under the calendar for its notes', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, calendarText);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	await page.locator('.oi-calendar-allday-cell').nth(4).click();
	await expect(page.locator('.oi-calendar-popover')).toBeVisible();
	await page.keyboard.type('Seminar');
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	await expect(page.locator('.oi-calendar-popover')).toHaveCount(0);
	await expect(panel(page)).toBeAttached();
	await expect(head(page).locator('.oi-event-name')).toHaveValue('Seminar');
	await expect(head(page).locator('[data-panel="Notes"]')).toBeAttached();
	noError(errorList);
});

test('the whole day: the calendar’s bar and days stay at the top; an open event below the window has a tag that goes there', async ({ page }) => {
	const errorList = await start(page);
	// (text after it, so the page scrolls past the calendar's top)
	const after = Array.from({ length: 30 }, (_, index) => `After ${index + 1}.`).join('\n\n');
	await newNote(page, `${calendarText.replace('Show: Week, Date: 2026-09-02', 'Show: Week, Date: 2026-09-02, Height: Full')}\n${after}\n`);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	// halfway through the calendar: its bar and the days' names at the window's top
	await page.evaluate(() => {
		const box = document.getElementById('viewContent')!;
		box.scrollTop += document.querySelector('.oi-calendar-scroll')!.getBoundingClientRect().top - box.getBoundingClientRect().top + 300;
	});
	await page.waitForTimeout(300);
	const top = await page.evaluate(() => document.getElementById('viewContent')!.getBoundingClientRect().top);
	expect(Math.abs((await page.locator('.oi-calendar-bar').boundingBox())!.y - top)).toBeLessThan(2);
	const bar = (await page.locator('.oi-calendar-bar').boundingBox())!;
	expect(Math.abs((await page.locator('.oi-calendar-week-head').boundingBox())!.y - (bar.y + bar.height))).toBeLessThan(2);
	// an event: its panel is below the window, so the tag shows; it goes there
	await chip(page, 'Linear Algebra').evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await page.waitForTimeout(200);
	await chip(page, 'Linear Algebra').click();
	await page.waitForTimeout(400);
	const tag = page.locator('.oi-event-tag');
	await expect(tag).toBeVisible();
	await expect(tag).toContainText('Linear Algebra');
	await tag.click();
	await page.waitForTimeout(900);
	await expect(head(page)).toBeInViewport();
	await expect(tag).toHaveCount(0);
	noError(errorList);
});

test('a wide calendar’s notes are as wide as the page’s text; NoteWidth: Wide, as wide as it', async ({ page }) => {
	const errorList = await start(page);
	await page.setViewportSize({ width: 1500, height: 900 });
	await newNote(page, `Before.\n\n${calendarText.replace('Show: Week, Date: 2026-09-02', 'Show: Week, Date: 2026-09-02, Wide: True')}`);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	await chip(page, 'Linear Algebra').click();
	await page.waitForTimeout(300);
	const text = (await page.locator('#note > .oi-frame[data-oi-type="Text"]').first().boundingBox())!;
	const calendar = (await page.locator('#note > .oi-frame[data-oi-type="Calendar"]').boundingBox())!;
	expect(calendar.width).toBeGreaterThan(text.width + 100);
	const notes = (await panel(page).boundingBox())!;
	expect(Math.abs(notes.width - text.width)).toBeLessThan(3);
	expect(Math.abs(notes.x - text.x)).toBeLessThan(3);
	await newNote(page, calendarText.replace('Date: 2026-09-02', 'Date: 2026-09-02, Wide: True, NoteWidth: Wide'));
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	await chip(page, 'Linear Algebra').click();
	await page.waitForTimeout(300);
	expect(Math.abs((await panel(page).boundingBox())!.width - calendar.width)).toBeLessThan(3);
	noError(errorList);
});

test('a calendar that scrolls inside: the wheel goes through its hours, then on to the page without a stop, its bar at the top', async ({ page }) => {
	const errorList = await start(page);
	const after = Array.from({ length: 40 }, (_, index) => `After ${index + 1}.`).join('\n\n');
	await newNote(page, `${calendarText}\n${after}\n`);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	const put = (inner: number, past: number) =>
		page.evaluate(({ inner, past }) => {
			const view = document.getElementById('viewContent')!;
			const scroller = document.querySelector('.oi-calendar-scroll')!;
			scroller.scrollTop = inner;
			view.scrollTop += document.querySelector('.oi-calendar')!.getBoundingClientRect().top - view.getBoundingClientRect().top + past;
		}, { inner, past });
	/** One turn of the wheel over the hours, and where both were in each frame of it. */
	const turn = async (delta: number, count: number): Promise<{ time: number; inner: number; page: number }[]> => {
		await page.evaluate(() => {
			const list: { time: number; inner: number; page: number }[] = [];
			(window as unknown as { list: typeof list }).list = list;
			const note = (time: number): void => {
				list.push({ time, inner: document.querySelector('.oi-calendar-scroll')!.scrollTop, page: document.getElementById('viewContent')!.scrollTop });
				if (list.length < 400) requestAnimationFrame(note);
			};
			requestAnimationFrame(note);
		});
		for (let index = 0; index < count; index++) {
			await page.mouse.wheel(0, delta);
			await page.waitForTimeout(40);
		}
		await page.waitForTimeout(500);
		return page.evaluate(() => (window as unknown as { list: { time: number; inner: number; page: number }[] }).list);
	};
	const same = (list: number[]): number => list.findIndex((value) => value !== list[0]);
	await put(0, 0);
	await page.waitForTimeout(600);
	const scroller = (await page.locator('.oi-calendar-scroll').boundingBox())!;
	await page.mouse.move(scroller.x + scroller.width / 2, scroller.y + 300);
	const most = await page.locator('.oi-calendar-scroll').evaluate((element) => element.scrollHeight - element.clientHeight);
	const count = Math.ceil((most + 200) / 100);
	const down = await turn(100, count);
	const first = down[0]!;
	const last = down.at(-1)!;
	// the hours first, to their end; then the page, with nothing of the turn lost
	const began = same(down.map((item) => item.page));
	expect(down[began]!.inner).toBeGreaterThan(most - 1.5);
	expect(Math.abs(last.inner - first.inner + last.page - first.page - count * 100)).toBeLessThan(4);
	// no stop between them
	const ended = down.findIndex((item) => item.inner > most - 1.5);
	expect(down[began]!.time - down[ended]!.time).toBeLessThan(120);
	// past the calendar's top: its bar and days at the window's, the first hours under them
	await put(150, 150);
	await page.waitForTimeout(600);
	const top = await page.evaluate(() => document.getElementById('viewContent')!.getBoundingClientRect().top);
	expect(Math.abs((await page.locator('.oi-calendar-bar').boundingBox())!.y - top)).toBeLessThan(2);
	// scrolled up in one turn: the hours to their first, then the page, which uncovers them
	const up = await turn(-100, 14);
	expect(up[same(up.map((item) => item.page))]!.inner).toBeLessThan(1.5);
	expect(up.at(-1)).toMatchObject({ inner: 0, page: 0 });
	const head = (await page.locator('.oi-calendar-week-head').boundingBox())!;
	expect(head.y + head.height).toBeLessThanOrEqual((await page.locator('.oi-calendar-scroll').boundingBox())!.y + 1);
	// a turn begun beside the hours (on the days' names) is the page's, though the hours come under the pointer
	await put(0, -200);
	await page.waitForTimeout(700);
	const days = (await page.locator('.oi-calendar-week-head').boundingBox())!;
	await page.mouse.move(days.x + days.width / 2, days.y + 10);
	const past = await turn(100, 5);
	expect(past.at(-1)!.inner).toBe(0);
	expect(past.at(-1)!.page - past[0]!.page).toBeGreaterThan(400);
	noError(errorList);
});

test('an all-day event is as tall as its name needs; its row is no taller than its events, and scrolls away', async ({ page }) => {
	const errorList = await start(page);
	const allDay = '\tEvent {Start: 2026-09-01}: Ask 2 people for recommendation\n\tEvent {Start: 2026-09-05}: Resume\n';
	const after = Array.from({ length: 30 }, (_, index) => `After ${index + 1}.`).join('\n\n');
	await newNote(page, `${calendarText.replace('Date: 2026-09-02', 'Date: 2026-09-02, Height: Full')}${allDay}\n${after}\n`);
	await chip(page, 'Resume').waitFor();
	await page.waitForTimeout(500);
	const row = page.locator('.oi-calendar-allday');
	await page.evaluate(() => (document.getElementById('viewContent')!.scrollTop = 0));
	await page.waitForTimeout(200);
	const long = (await chip(page, 'Ask 2 people').boundingBox())!;
	const short = (await chip(page, 'Resume').boundingBox())!;
	expect(long.height).toBeGreaterThan(short.height + 8);
	const box = (await row.boundingBox())!;
	expect(box.y + box.height - (long.y + long.height)).toBeLessThan(14);
	// the strip under an event: a click there makes another
	const strip = { x: long.x + long.width / 2, y: long.y + long.height + 5 };
	await page.mouse.click(strip.x, strip.y);
	await expect(page.locator('.oi-calendar-popover')).toBeVisible();
	await expect(page.locator('.oi-calendar-popover input[name="allDay"]')).toBeChecked();
	await page.keyboard.press('Escape');
	// scrolled through: the days' names stay, the all-day row doesn't
	await page.evaluate(() => {
		const view = document.getElementById('viewContent')!;
		view.scrollTop += document.querySelector('.oi-calendar-scroll')!.getBoundingClientRect().top - view.getBoundingClientRect().top + 300;
	});
	await page.waitForTimeout(300);
	await expect(page.locator('.oi-calendar-week-head')).toBeInViewport();
	const head = (await page.locator('.oi-calendar-week-head').boundingBox())!;
	expect((await row.boundingBox())!.y + box.height).toBeLessThan(head.y + head.height);
	noError(errorList);
});

test('the Week view’s bottom edge drags taller, up to the whole day; a double-click goes back', async ({ page }) => {
	const errorList = await start(page);
	await newNote(page, calendarText);
	await chip(page, 'Linear Algebra').waitFor();
	await page.waitForTimeout(500);
	const scroller = page.locator('.oi-calendar-scroll');
	const before = (await scroller.boundingBox())!.height;
	const edge = page.locator('.oi-calendar-edge');
	await edge.scrollIntoViewIfNeeded();
	const box = (await edge.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y + 150, { steps: 5 });
	await page.mouse.up();
	await page.waitForTimeout(300);
	const after = (await page.locator('.oi-calendar-scroll').boundingBox())!.height;
	expect(after - before).toBeGreaterThan(120);
	expect(await sourceText(page)).toMatch(/Calendar \{Show: Week, Date: 2026-09-02, Height: \d+px\}:/);
	// a double-click: the whole day, the calendar scrolling with the page
	await page.locator('.oi-calendar-edge').dblclick();
	await page.waitForTimeout(300);
	expect(await page.locator('.oi-calendar-scroll').evaluate((element) => getComputedStyle(element).overflowY)).toBe('visible');
	expect(await sourceText(page)).toContain('Height: Full');
	await page.locator('.oi-calendar-edge').dblclick();
	await page.waitForTimeout(300);
	expect(await sourceText(page)).not.toContain('Height');
	noError(errorList);
});

test.describe('on a phone', () => {
	const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
	test.use({ ...phone });

	test('a tap on an event shows it under the calendar; ⌃ hides it', async ({ page }) => {
		const errorList = await start(page);
		await newNote(page, calendarText.replace('Show: Week', 'Show: Day'));
		await chip(page, 'Linear Algebra').waitFor();
		await page.waitForTimeout(500);
		await chip(page, 'Linear Algebra').tap();
		await page.waitForTimeout(400);
		await expect(panel(page)).toBeAttached();
		await expect(panel(page)).toContainText('Room 204');
		await expect(page.locator('.oi-calendar-popover')).toHaveCount(0);
		await head(page).scrollIntoViewIfNeeded();
		await head(page).locator('[data-panel="Hide"]').tap();
		await page.waitForTimeout(300);
		await expect(panel(page)).toHaveCount(0);
		noError(errorList);
	});
});

for (const show of ['Week', 'Month'])
	test(`scrolled past the end of a ${show} calendar, the days’ names never cover its bar`, async ({ page }) => {
		const errorList = await start(page);
		const after = Array.from({ length: 40 }, (_, index) => `After ${index + 1}.`).join('\n\n');
		await newNote(page, `${calendarText.replace('Show: Week', `Show: ${show}`)}\n${after}\n`);
		await chip(page, 'Linear Algebra').waitFor();
		await page.waitForTimeout(500);
		const found = await page.evaluate(async () => {
			const view = document.getElementById('viewContent')!;
			const place = (name: string): DOMRect => document.querySelector(name)!.getBoundingClientRect();
			const top = view.getBoundingClientRect().top;
			let covered = 0;
			let stuck = 0;
			view.scrollTop = 0;
			// (a frame a step, until the calendar has left the window)
			while (place('.oi-calendar').bottom > top && view.scrollTop + view.clientHeight < view.scrollHeight - 1) {
				view.scrollTop += 8;
				await new Promise((done) => requestAnimationFrame(done));
				covered = Math.max(covered, place('.oi-calendar-bar').bottom - place('.oi-calendar-week-head, .oi-calendar-month-head').top);
				if (Math.abs(place('.oi-calendar-bar').top - top) < 1) stuck++;
			}
			return { covered, stuck, left: place('.oi-calendar').bottom <= top };
		});
		expect(found.left).toBe(true);
		expect(found.stuck).toBeGreaterThan(20);
		expect(found.covered).toBeLessThan(1.5);
		noError(errorList);
	});
