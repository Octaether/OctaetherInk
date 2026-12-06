// Ink: the pen writes below the blocks (a writing area appears there) and on it (into the same Ink block), the
// eraser cuts a stroke, the lasso picks strokes and moves them, each one step of Ctrl+Z.

import { expect, test, type Page } from '@playwright/test';
import { addSource, noError, openNote, sourceText, start, undo } from './helper';

/** A stroke with the mouse through points on screen. */
async function draw(page: Page, pointList: readonly [number, number][]): Promise<void> {
	await page.mouse.move(pointList[0]![0], pointList[0]![1]);
	await page.mouse.down();
	for (const [x, y] of pointList.slice(1)) await page.mouse.move(x, y, { steps: 6 });
	await page.mouse.up();
	await page.waitForTimeout(250);
}

/** The space under the note's last block, scrolled into view. */
async function spaceBelow(page: Page): Promise<{ x: number; y: number }> {
	await page.evaluate(() => {
		const box = document.querySelector('#viewContent')!;
		box.scrollTop = box.scrollHeight;
	});
	await page.waitForTimeout(200);
	const box = (await page.locator('#note > .oi-frame').last().boundingBox())!;
	return { x: box.x + 60, y: box.y + box.height + 60 };
}

/** Every stroke drawn on the page. */
const drawnStroke = (page: Page) => page.locator('#note .oi-frame[data-oi-type="Ink"] [data-oi-line]');

const inkLineCount = (text: string): number => text.split('\n').filter((line) => /^\t+(Pen|Pencil|Highlighter) /.test(line)).length;

test('the pen writes a writing area into the space below the blocks, more strokes join its Ink block, Ctrl+Z takes each back', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	const before = await sourceText(page);
	await page.locator('#ribbon [data-command="Ink.Pen"], [data-command="Ink.Pen"]').first().click();
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	const at = await spaceBelow(page);
	await draw(page, [
		[at.x, at.y],
		[at.x + 40, at.y + 10],
		[at.x + 80, at.y - 5],
	]);
	await expect(page.locator('#note .oi-frame[data-oi-type="Ink"] svg path')).toHaveCount(1);
	const area = page.locator('#note > .oi-frame[data-oi-type="Board"]').last();
	await expect(area.locator('.oi-board-area[data-oi-paper="Roll"]')).toHaveCount(1);
	// a second stroke near the first: the same Ink block
	await draw(page, [
		[at.x + 10, at.y + 30],
		[at.x + 70, at.y + 32],
	]);
	await expect(page.locator('#note .oi-frame[data-oi-type="Ink"]')).toHaveCount(1);
	let text = await sourceText(page);
	expect(text).toMatch(/\nBoard \{Paper: Roll, Height: \d+\}:\n\tInk \{X: -?\d+(\.\d)?, Y: -?\d+(\.\d)?\}:\n\t\tPen Text 2: /);
	expect(inkLineCount(text)).toBe(2);
	// the stroke is drawn where it was written (its box over the points drawn)
	const drawn = (await page.locator('#note .oi-frame[data-oi-type="Ink"] svg').boundingBox())!;
	expect(Math.abs(drawn.x - at.x)).toBeLessThan(8);
	await undo(page);
	text = await sourceText(page);
	expect(inkLineCount(text)).toBe(1);
	// the first stroke and its writing area go in one step
	await undo(page);
	expect(await sourceText(page)).toBe(before);
	noError(errorList);
});

test('the eraser cuts a stroke in two, the whole-stroke eraser takes it, the lasso moves strokes, Delete removes them', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	const at = await spaceBelow(page);
	await draw(page, [
		[at.x, at.y],
		[at.x + 200, at.y],
	]);
	await draw(page, [
		[at.x, at.y + 40],
		[at.x + 200, at.y + 40],
	]);
	await expect(drawnStroke(page)).toHaveCount(2);
	await page.locator('.oi-tool-bar [data-tool="Eraser"]').click();
	await page.locator('.oi-tool-bar [data-eraser="Partial"]').click();
	await draw(page, [
		[at.x + 100, at.y - 15],
		[at.x + 100, at.y + 15],
	]);
	await expect(drawnStroke(page)).toHaveCount(3);
	await page.locator('.oi-tool-bar [data-eraser="Stroke"]').click();
	await draw(page, [
		[at.x + 150, at.y + 30],
		[at.x + 150, at.y + 50],
	]);
	await expect(drawnStroke(page)).toHaveCount(2);
	// the lasso around what is left, then a drag on what it holds
	await page.keyboard.press('l');
	await draw(page, [
		[at.x - 20, at.y - 20],
		[at.x + 220, at.y - 20],
		[at.x + 220, at.y + 20],
		[at.x - 20, at.y + 20],
		[at.x - 20, at.y - 19],
	]);
	const box = page.locator('.oi-tool-box');
	await expect(box).toBeVisible();
	const before = (await page.locator('#note .oi-frame[data-oi-type="Ink"] svg').boundingBox())!;
	const middle = (await box.boundingBox())!;
	await draw(page, [
		[middle.x + middle.width / 3, middle.y + middle.height / 2],
		[middle.x + middle.width / 3 + 30, middle.y + middle.height / 2 + 50],
	]);
	const after = (await page.locator('#note .oi-frame[data-oi-type="Ink"] svg').boundingBox())!;
	expect(after.y + after.height).toBeGreaterThan(before.y + before.height + 20);
	await page.keyboard.press('Delete');
	await page.waitForTimeout(250);
	await expect(page.locator('#note .oi-frame[data-oi-type="Ink"]')).toHaveCount(0);
	await undo(page);
	await expect(page.locator('#note .oi-frame[data-oi-type="Ink"]')).toHaveCount(1);
	noError(errorList);
});

test('a pen touching with its side button held erases, the pen still picked, and no menu opens', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	const at = await spaceBelow(page);
	await draw(page, [
		[at.x, at.y],
		[at.x + 200, at.y],
	]);
	await expect(drawnStroke(page)).toHaveCount(1);
	// (an S Pen on Android: the button is the browser's right one, with the tip's contact)
	const menu = await page.evaluate(
		({ x, y }) => {
			let shown = true;
			const send = (type: string, dy: number, buttons: number) => {
				const target = document.elementFromPoint(x, y + dy)!;
				target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'pen', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, pressure: buttons ? 0.5 : 0, clientX: x, clientY: y + dy }));
			};
			send('pointerdown', -15, 3);
			for (let dy = -12; dy <= 15; dy += 3) send('pointermove', dy, 3);
			const target = document.elementFromPoint(x, y)!;
			shown = target.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'pen', button: 2, clientX: x, clientY: y }));
			send('pointerup', 15, 0);
			return shown;
		},
		{ x: at.x + 100, y: at.y },
	);
	expect(menu).toBe(false);
	// the line cut in two, nothing written across it
	await expect(drawnStroke(page)).toHaveCount(2);
	for (const box of await drawnStroke(page).evaluateAll((list) => list.map((item) => item.getBoundingClientRect().toJSON() as DOMRect))) {
		expect(box.height).toBeLessThan(12);
		expect(box.width).toBeLessThan(110);
	}
	await expect(page.locator('.oi-tool-bar [data-tool="Pen"]')).toHaveAttribute('aria-pressed', 'true');
	noError(errorList);
});

test('once a pen is seen, an S Pen’s touch (unmarked, as Chrome on Android sends it) never scrolls the page, a finger’s does', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	const at = await spaceBelow(page);
	const prevented = await page.evaluate(
		({ x, y }) => {
			const target = document.elementFromPoint(x, y)!;
			const press = (pointerType: string, id: number): boolean => {
				target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: id, pointerType, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y }));
				const touch = new Touch({ identifier: id, target, clientX: x, clientY: y });
				const event = new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], changedTouches: [touch] });
				target.dispatchEvent(event);
				target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: id, pointerType, button: 0, buttons: 0, clientX: x, clientY: y }));
				return event.defaultPrevented;
			};
			// (the first pen marks the pen seen: a finger scrolls from then on)
			return [press('pen', 11), document.documentElement.dataset.oiPenFinger, press('pen', 12), press('touch', 13)];
		},
		at,
	);
	expect(prevented).toEqual([true, 'Scroll', true, false]);
	noError(errorList);
});

test('ink on a paragraph follows its word: typing before it carries it along, Ctrl+Z brings it back', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['', 'Kinetics is the study of rates.'].join('\n'));
	await page.locator('#modeEdit').click();
	await page.waitForTimeout(500);
	const paragraph = page.locator('#note > .oi-frame[data-oi-type="Text"]').last();
	await paragraph.scrollIntoViewIfNeeded();
	const box = (await paragraph.boundingBox())!;
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	// under "study"
	await draw(page, [
		[box.x + 120, box.y + box.height - 2],
		[box.x + 160, box.y + box.height - 2],
	]);
	const text = await sourceText(page);
	expect(text).toMatch(/Kinetics is the study of rates\. \^[a-z0-9]+\n/);
	expect(text).toMatch(/\nInk \{On: \^[a-z0-9]+, At: \d+, X: -?[\d.]+, Y: -?[\d.]+\}:\n\tPen Text 2: /);
	await paragraph.scrollIntoViewIfNeeded();
	const ink = page.locator('#note > .oi-frame[data-oi-type="Ink"]').last();
	const before = (await ink.boundingBox())!;
	expect(Math.abs(before.x - (box.x + 120))).toBeLessThan(6);
	// the pen off, words typed at the paragraph's start: the underline moves with "study" (waited for, not timed: a
	// slow machine is still putting the tools away, or redrawing)
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeHidden();
	// (where the paragraph is now: the page may have scrolled since, by more where the text is drawn taller, as on Linux)
	await paragraph.click({ position: { x: 1, y: (await paragraph.boundingBox())!.height / 2 } });
	await expect(page.locator('#note > .oi-frame[data-oi-editing]')).toContainText('Kinetics');
	await page.keyboard.press('Home');
	await page.keyboard.type('Chemical ');
	await page.keyboard.press('Escape');
	const inkX = async (): Promise<number> => (await ink.boundingBox())!.x;
	await expect.poll(async () => (await inkX()) - before.x).toBeGreaterThan(30);
	await undo(page);
	await expect.poll(async () => Math.abs((await inkX()) - before.x)).toBeLessThan(3);
	noError(errorList);
});

test('a drawing in the margin, stroke by stroke beside several blocks, is one; ink on a word follows it while you type', async ({ page }) => {
	const errorList = await start(page);
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'A paragraph with several words in it, that goes on.\n\nSecond paragraph.\n\n- a list');
	const word = await page.evaluate(() => {
		const text = [...document.querySelectorAll('#note p')].find((item) => item.textContent?.startsWith('A paragraph'))!.firstChild!.firstChild ?? document.querySelector('#note p')!.firstChild!;
		const range = document.createRange();
		range.setStart(text, text.textContent!.indexOf('several'));
		range.setEnd(text, text.textContent!.indexOf(' words'));
		const rect = range.getBoundingClientRect();
		return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
	});
	await page.keyboard.press('Control+Alt+p');
	await page.waitForTimeout(500);
	await draw(page, [[word.x, word.y + word.height + 2], [word.x + word.width, word.y + word.height + 2]]);
	// right of the page's column: a pot, its last line beside another block, or between two
	const x = 1225;
	await draw(page, [[x, word.y], [x + 5, word.y + 70]]);
	await draw(page, [[x + 70, word.y], [x + 65, word.y + 70]]);
	await draw(page, [[x + 8, word.y + 74], [x + 62, word.y + 74]]);
	const bound = page.locator('#note > .oi-frame[data-oi-type="Ink"][data-oi-property-on]');
	await expect(bound).toHaveCount(2);
	await expect(bound.last().locator('[data-oi-line]')).toHaveCount(3);
	// the pointer is the pen's everywhere on the page, over words and links too
	await page.mouse.move(word.x + 4, word.y + 6);
	expect(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor, [word.x + 4, word.y + 6])).toContain('data:image/svg+xml');
	await page.locator('.oi-tool-bar [data-do="Close"]').click();
	const line = bound.first().locator('[data-oi-line]');
	const before = (await line.boundingBox())!;
	await page.mouse.click(word.x - 20, word.y + 8);
	await page.waitForTimeout(300);
	expect(Math.abs((await line.boundingBox())!.y - before.y)).toBeLessThan(3);
	await page.keyboard.press('Home');
	await page.keyboard.type('Some more in front: ');
	await page.waitForTimeout(200);
	// still typing: it has gone along already
	await expect(page.locator('#note [data-oi-editing]')).toHaveCount(1);
	const typed = (await line.boundingBox())!;
	expect(typed.x).toBeGreaterThan(before.x + 100);
	expect(Math.abs(typed.y - before.y)).toBeLessThan(3);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(300);
	expect(Math.abs((await line.boundingBox())!.x - typed.x)).toBeLessThan(3);
	noError(errorList);
});

test('with a pen picked, Alt + drag moves what is under it and the pen stays; two fingers tapped take a step back, twice forward', async ({ page, context }) => {
	const errorList = await start(page);
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await page.locator('.layout-choice[data-action="Canvas"]').click();
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	await page.waitForTimeout(400);
	await page.keyboard.press('p');
	await draw(page, [[700, 400], [750, 500], [800, 400]]);
	const stroke = page.locator('#note [data-oi-line]');
	const before = (await stroke.boundingBox())!;
	await page.keyboard.down('Alt');
	await draw(page, [[750, 498], [850, 558]]);
	await page.keyboard.up('Alt');
	const after = (await stroke.boundingBox())!;
	expect(after.x - before.x).toBeCloseTo(100, 0);
	expect(after.y - before.y).toBeCloseTo(60, 0);
	await expect(page.locator('html')).toHaveAttribute('data-oi-tool', 'Pen');
	await expect(page.locator('.oi-tool-box')).toBeHidden();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
	const tap = async (): Promise<void> => {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 600, y: 600, id: 0 }, { x: 680, y: 610, id: 1 }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	};
	await tap();
	await page.waitForTimeout(500);
	expect((await stroke.boundingBox())!.x).toBeCloseTo(before.x, 0);
	await tap();
	await tap();
	await page.waitForTimeout(500);
	expect((await stroke.boundingBox())!.x).toBeCloseTo(after.x, 0);
	await expect(stroke).toHaveCount(1);
	noError(errorList);
});

test('a color added on the panel is kept in a palette of yours, used by a click there, and taken away with its ×', async ({ page }) => {
	const errorList = await start(page);
	await page.keyboard.press('Control+Alt+p');
	await page.locator('[data-color-more]').click();
	await page.locator('.oi-palette-hex').fill('#12a4b8');
	await page.locator('.oi-palette [data-do="Add"]').click();
	await page.locator('.oi-palette-grid [data-color="#12a4b8"]').click();
	const own = page.locator('.oi-tool-option [data-color="#12a4b8"]');
	await expect(own).toHaveAttribute('aria-pressed', 'true');
	// (the panel stays, the field changing that color; Esc lets it go, then puts the panel away)
	await expect(page.locator('.oi-palette-hex')).toHaveValue('#12a4b8');
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-palette')).toHaveCount(0);
	// the same one is there for shapes
	await page.locator('.oi-tool-bar [data-tool="Shape"]').click();
	await expect(own).toBeVisible();
	// a right click: the panel in Edit, × on each
	await own.click({ button: 'right' });
	await page.locator('.oi-palette-grid [data-color="#12a4b8"] [data-take]').click();
	await expect(own).toHaveCount(0);
	noError(errorList);
});

test('Convert: strokes picked with the lasso are read by the AI (a faked Claude), Replace puts the answer in their place in one step', async ({ page }) => {
	await page.addInitScript(() => {
		if (sessionStorage.getItem('OctaetherInk.AISet')) return;
		sessionStorage.setItem('OctaetherInk.AISet', '1');
		localStorage.setItem('OctaetherInk.AI', JSON.stringify({ current: 'Anthropic', list: [{ provider: 'Anthropic', model: 'claude-opus-5-5' }] }));
		localStorage.setItem('OctaetherInk.Secret.AI.Key.Anthropic', 'test-key');
	});
	const bodyList: string[] = [];
	const event = (value: unknown): string => 'data: ' + JSON.stringify(value) + '\n\n';
	await page.route('https://api.anthropic.com/**', async (route) => {
		bodyList.push(route.request().postData() ?? '');
		const body = [
			{ type: 'message_start' },
			{ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
			{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Math: E = mc^2' } },
			{ type: 'content_block_stop', index: 0 },
			{ type: 'message_delta', delta: { stop_reason: 'end_turn' } },
			{ type: 'message_stop' },
		].map(event).join('');
		await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body });
	});
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await page.keyboard.press('Control+Alt+p');
	const at = await spaceBelow(page);
	await draw(page, [
		[at.x, at.y],
		[at.x + 40, at.y + 20],
		[at.x + 80, at.y],
	]);
	await page.keyboard.press('l');
	await draw(page, [
		[at.x - 20, at.y - 20],
		[at.x + 100, at.y - 20],
		[at.x + 100, at.y + 40],
		[at.x - 20, at.y + 40],
		[at.x - 20, at.y - 19],
	]);
	await page.locator('.oi-tool-option [data-convert]').click();
	const card = page.locator('.oi-ink-convert');
	await expect(card.locator('[data-convert="Replace"]')).toBeEnabled({ timeout: 10_000 });
	// the picture went with the request
	expect(bodyList[0]).toContain('"type":"image"');
	expect(bodyList[0]).toContain('image/png');
	await card.locator('[data-convert="Replace"]').click();
	await expect(page.locator('#note .oi-frame[data-oi-type="Ink"]')).toHaveCount(0);
	const text = await sourceText(page);
	expect(text).toMatch(/\nMath: E = mc\^2\n?$/);
	expect(text).not.toContain('Paper: Roll');
	noError(errorList);
});

test('the pen’s colors are the theme’s, or a palette of yours, changed in its window; many of them in a row that scrolls', async ({ page }) => {
	const errorList = await start(page, { setting: { 'Theme.Active': 'Desk' } });
	await page.evaluate(() => localStorage.setItem('OctaetherInk.Palette', JSON.stringify({ current: 'Many', list: [{ name: 'Many', colorList: ['Text', ...Array.from({ length: 14 }, (_, index) => `#${(index * 1100000 + 2000000).toString(16).padStart(6, '0')}`)] }] })));
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'Words to write over, here.\n\nMath: x^2 + y\n\n- [ ] to do');
	await page.keyboard.press('Control+Alt+p');
	await page.waitForTimeout(400);
	await page.keyboard.press('p');
	const row = page.locator('.oi-tool-option');
	const strip = row.locator('.oi-tool-color');
	await expect(strip.locator('button')).toHaveCount(7);
	// the theme's blue-black, picked by a click: a stroke has it, right under its paragraph in the file
	await strip.locator('[data-color="#1f2f5c"]').click();
	await expect(strip.locator('[data-color="#1f2f5c"]')).toHaveAttribute('aria-pressed', 'true');
	const words = (await page.locator('#note > .oi-frame', { hasText: 'Words to write' }).boundingBox())!;
	await page.mouse.move(words.x + 20, words.y + 14);
	await page.mouse.down();
	await page.mouse.move(words.x + 120, words.y + 18, { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(500);
	expect(await sourceText(page)).toMatch(/Words to write over, here\. \^(\w{4})\n\nInk \{On: \^\1, [^}]*\}:\n\tPen #1f2f5c 2: [^\n]+\n\nMath: x\^2 \+ y\n/);
	// over math: its block is outlined, no piece of it lit; over a box to tick: a hand, and it is ticked
	const piece = page.locator('#note math mi').first();
	await piece.hover();
	await expect(page.locator('.oi-tool-where[data-kind="Block"]')).toBeVisible();
	expect(await piece.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
	const box = page.locator('#note input[type="checkbox"]');
	await box.hover();
	expect(await box.evaluate((element) => getComputedStyle(element).cursor)).toBe('pointer');
	await box.click();
	await expect(page.locator('#note input[type="checkbox"]')).toBeChecked();
	// a palette of yours instead, from the window; too long for the row, a wheel goes along it
	await row.locator('[data-color-more]').click();
	await page.locator('.oi-palette [data-do="List"]').click();
	const item = page.locator('.oi-palette-item');
	await expect(item.first()).toHaveAttribute('aria-pressed', 'true');
	await item.filter({ hasText: 'Many' }).click();
	await expect(strip.locator('[data-palette]')).toHaveCount(16);
	const chip = page.locator('.oi-palette-grid [data-color]');
	// one taken away with its × (Edit), the bar with it; Ctrl+Z has it back
	await page.locator('.oi-palette [data-do="Edit"]').click();
	await chip.nth(1).locator('[data-take]').click();
	await expect(chip).toHaveCount(14);
	// (the bar has the one in use besides them)
	await expect(strip.locator('[data-palette]')).toHaveCount(15);
	await page.keyboard.press('Control+z');
	await expect(chip).toHaveCount(15);
	// (Esc: Edit left, then the panel put away)
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-palette')).toHaveCount(0);
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	await expect(strip).toHaveAttribute('data-before', '');
	await strip.hover();
	await page.mouse.wheel(0, -2000);
	await expect(strip).toHaveAttribute('data-after', '');
	expect((await row.boundingBox())!.height).toBeLessThan(50);
	// another theme brings its own (the palette was chosen for Desk); one added to those is a palette of yours, for Folio
	await page.evaluate(() => document.querySelector<HTMLElement>('#ribbonSetting')?.click());
	await page.evaluate(() => document.querySelector<HTMLElement>('[data-section="Appearance"]')?.click());
	await page.locator('.theme-card', { hasText: 'Folio' }).first().click();
	await page.keyboard.press('Escape');
	await expect(strip.locator('[data-color="#ffb000"]')).toHaveCount(1);
	await row.locator('[data-color-more]').click();
	await page.locator('.oi-palette-hex').fill('#123456');
	await page.locator('.oi-palette [data-do="Add"]').click();
	await page.locator('.oi-palette-grid [data-color="#123456"]').click();
	await expect(strip.locator('[data-color="#123456"]')).toHaveAttribute('aria-pressed', 'true');
	const kept = await page.evaluate(() => localStorage.getItem('OctaetherInk.Board.Palette'));
	expect(kept).toContain('"Folio":{"Pen":"Folio"}');
	expect(kept).toContain('"Desk":{"Pen":"Many"}');
	noError(errorList);
});

test('Convert: a model of its own, named on the card, another chosen there reads it again', async ({ page }) => {
	await page.route('https://api.anthropic.com/**', async (route) => {
		const { model } = route.request().postDataJSON() as { model: string };
		const event = (data: object): string => `event: ${(data as { type: string }).type}\ndata: ${JSON.stringify(data)}\n\n`;
		await route.fulfill({
			contentType: 'text/event-stream',
			headers: { 'access-control-allow-origin': '*' },
			body:
				event({ type: 'message_start', message: { id: 'a', type: 'message', role: 'assistant', model, content: [], usage: { input_tokens: 1, output_tokens: 1 } } }) +
				event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
				event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `read by ${model}` } }) +
				event({ type: 'content_block_stop', index: 0 }) +
				event({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } }) +
				event({ type: 'message_stop' }),
		});
	});
	const errorList = await start(page);
	await page.evaluate(() => localStorage.setItem('OctaetherInk.AI', JSON.stringify({ current: 'Anthropic', list: [{ provider: 'Anthropic', key: 'test', model: 'claude-opus-5-5', modelList: [{ id: 'claude-opus-5-5', title: 'Opus' }, { id: 'claude-sonnet-5-5', title: 'Sonnet' }] }] })));
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'Board:\n\tInk {X: 20, Y: 20}:\n\t\tPen Text 2: 0 0, 40 30, 20 -10');
	await page.locator('.oi-board-edit').click({ force: true });
	await page.waitForTimeout(500);
	const ink = (await page.locator('.oi-ink-svg').boundingBox())!;
	await page.mouse.click(ink.x + 20, ink.y + 15);
	await page.locator('[data-convert]').click();
	const card = page.locator('.oi-ink-convert');
	await expect(card).toContainText('claude-haiku-5-5');
	await expect(card.locator('.oi-ink-convert-body')).toContainText('read by claude-haiku-5-5');
	await card.locator('[data-convert="Model"]').click();
	await page.locator('.menu').getByText('claude-sonnet-5-5').click();
	await expect(card.locator('.oi-ink-convert-body')).toContainText('read by claude-sonnet-5-5');
	await card.locator('[data-convert="Replace"]').click();
	expect(await sourceText(page)).toContain('read by claude-sonnet-5-5');
	// the chat's is as it was
	expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('OctaetherInk.AI')!) as { list: { model: string }[] }).list[0]!.model)).toBe('claude-opus-5-5');
	noError(errorList);
});

test('with the pen: a block from / goes where the next click is (over a paragraph, on a wall before the card there), Esc leaves the tools; a block taken away takes its ink, Ctrl+Z has both back', async ({ page }) => {
	const errorList = await start(page);
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'Words with ink. ^aa11\n\nInk {On: ^aa11, At: 0, X: 0, Y: 10}:\n\tPen Red 2: 0 0, 30 1\n\nLast words.');
	await page.keyboard.press('Control+Alt+p');
	await expect(page.locator('.oi-tool-bar')).toBeVisible();
	const words = (await page.locator('#note > .oi-frame', { hasText: 'Last words' }).boundingBox())!;
	await page.mouse.move(words.x + 40, words.y + 8);
	await page.keyboard.press('/');
	await page.keyboard.type('Math');
	await page.keyboard.press('Enter');
	// picked: it follows the pointer until a click puts it there
	await expect(page.locator('.oi-tool-place')).toHaveText('Math');
	await expect(page.locator('.oi-tool-option .oi-tool-hint')).toContainText('Click where the Math goes');
	await page.mouse.move(words.x + 60, words.y + 4, { steps: 3 });
	await page.mouse.down();
	await page.mouse.up();
	await expect(page.locator('.oi-tool-place')).toHaveCount(0);
	await expect(page.locator('#note .oi-frame[data-oi-type="Math"][data-oi-editing]')).toHaveCount(1);
	// Esc: out of the equation (it is picked), let go of it, then the tools go
	for (const _ of [1, 2, 3]) {
		await page.keyboard.press('Escape');
		await page.waitForTimeout(150);
	}
	await expect(page.locator('.oi-tool-bar')).toBeHidden();
	let text = await sourceText(page);
	expect(text).toMatch(/Last words\. \^(\w{4})\n\nBoard \{On: \^\1\}:\n\tMath \{X: [\d.]+, Y: -?[\d.]+\}:/);
	// the block taken away: its ink with it, in one step
	await page.locator('#note > .oi-frame', { hasText: 'Words with ink' }).click();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Delete');
	text = await sourceText(page);
	expect(text).not.toContain('Words with ink');
	expect(text).not.toContain('Ink {On');
	await undo(page);
	expect(await sourceText(page)).toMatch(/Words with ink\. \^aa11\n\nInk \{On: \^aa11/);
	// a wall of cards: before the card clicked, in its column; Esc before the click puts nothing
	await page.locator('#modeSource').click();
	const area = page.locator('#sourceHost textarea, #sourceHost .source-live .cm-content').first();
	await area.focus();
	await page.keyboard.press('Control+a');
	await area.evaluate((element) => document.execCommand('insertText', false, '---\nLayout: Board {Arrange: Masonry}\n---\nOne.\n\nTwo, with more words in it to be a taller card than the others.\n\nThree.\n\nFour.\n\nFive.\n'));
	await page.waitForTimeout(400);
	await page.locator('#modeEdit').click();
	await page.waitForTimeout(600);
	await page.keyboard.press('Control+Alt+p');
	const four = (await page.locator('#note .oi-frame', { hasText: 'Four.' }).boundingBox())!;
	await page.mouse.move(four.x + 20, four.y + 4);
	await page.keyboard.press('/');
	await page.keyboard.type('Math');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Escape');
	await expect(page.locator('.oi-tool-place')).toHaveCount(0);
	await page.keyboard.press('/');
	await page.keyboard.type('Math');
	await page.keyboard.press('Enter');
	await page.mouse.move(four.x + 24, four.y + 2, { steps: 3 });
	await expect(page.locator('#note .oi-masonry-slot')).toHaveCount(1);
	await page.waitForTimeout(200);
	await page.mouse.down();
	await page.mouse.up();
	await expect(page.locator('#note .oi-masonry-slot')).toHaveCount(0);
	await page.keyboard.press('Escape');
	// (in its column: the order alone might put it in another)
	expect(await sourceText(page)).toMatch(/Three\.\n\nMath \{Lane: \d\}:[^\n]*\n*\n\nFour\./);
	noError(errorList);
});

test('Cut takes a paragraph’s ink along, and a paste has them together again', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const errorList = await start(page);
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press('Alt+n');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await addSource(page, 'First words.\n\nWords with ink. ^aa11\n\nInk {On: ^aa11, At: 0, X: 0, Y: 10}:\n\tPen Red 2: 0 0, 30 1\n\nLast words.');
	await page.evaluate(() => {
		const frame = [...document.querySelectorAll('#note > .oi-frame')].find((element) => element.textContent?.includes('Words with ink'))!;
		const range = document.createRange();
		range.setStart(frame.querySelector('.oi-content')!, 0);
		range.setEndAfter(frame);
		getSelection()!.removeAllRanges();
		getSelection()!.addRange(range);
	});
	await page.keyboard.press('Control+x');
	await page.waitForTimeout(300);
	expect(await sourceText(page)).not.toContain('Ink {On');
	await page.locator('#note > .oi-frame', { hasText: 'Last words' }).click();
	await page.keyboard.press('End');
	await page.keyboard.press('Enter');
	await page.keyboard.press('Control+v');
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	expect(await sourceText(page)).toMatch(/Last words\.\n\nWords with ink\. \^aa11\n\nInk \{On: \^aa11, [^}]*\}:\n\tPen Red 2: /);
	noError(errorList);
});
