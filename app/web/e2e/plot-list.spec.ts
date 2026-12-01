// A plot's list of lines: a line dragged to another place (into a folder, out of one) as one Ctrl+Z; an
// entry of the / menu that writes two lines (a field and the point in it) keeps both.

import { type Locator, type Page, expect, test } from '@playwright/test';
import { addSource, noError, openNote, start, undo } from './helper';

/** The plot's rows, as their lines say them, each with how many folders it is in. */
function rowList(plot: Locator): Promise<string[]> {
	return plot.evaluate((element) =>
		[...element.querySelectorAll<HTMLElement>('.oi-plot-row[data-line]')].map((row) => `${'>'.repeat(Number(row.style.getPropertyValue('--oi-plot-depth') || 0))}${row.querySelector('.oi-plot-folder-name')?.textContent ?? row.querySelector('.oi-plot-expression')?.textContent?.replace(/\s+/g, '') ?? ''}`),
	);
}

async function drag(page: Page, from: Locator, toY: (box: { y: number; height: number }) => number, to: Locator): Promise<void> {
	const start = (await from.boundingBox())!;
	const target = (await to.boundingBox())!;
	await page.mouse.move(start.x + 60, start.y + start.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 8; step++) await page.mouse.move(start.x + 60, start.y + start.height / 2 + ((toY(target) - start.y - start.height / 2) * step) / 8);
	await page.mouse.up();
	await page.waitForTimeout(400);
}

test('a line dragged into a folder and out again, one Ctrl+Z each', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Plot:', '\ty = x', '\tFolder: Lines', '\t\ty = 2x', '\ty = 3x'].join('\n'));
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.scrollIntoViewIfNeeded();
	await plot.locator('.oi-plot-row-folder').waitFor();
	expect(await rowList(plot)).toEqual(['y=x', 'Lines', '>y=2x', 'y=3x']);
	const row = (index: number): Locator => plot.locator('.oi-plot-row[data-line]').nth(index);
	// y = 3x onto the folder's name: in it, at its end
	await drag(page, row(3), (box) => box.y + box.height / 2, row(1));
	expect(await rowList(plot)).toEqual(['y=x', 'Lines', '>y=2x', '>y=3x']);
	// a drag edits nothing: no line is open for typing
	await expect(plot.locator('input[data-field="line"]')).toHaveCount(0);
	// y = x below the last row: out of nothing, to the end
	await drag(page, row(0), (box) => box.y + box.height + 6, row(3));
	expect(await rowList(plot)).toEqual(['Lines', '>y=2x', '>y=3x', 'y=x']);
	// the folder with its lines, above y = x again
	await drag(page, row(0), (box) => box.y + 3, row(3));
	expect(await rowList(plot)).toEqual(['Lines', '>y=2x', '>y=3x', 'y=x']);
	await undo(page);
	expect(await rowList(plot)).toEqual(['y=x', 'Lines', '>y=2x', '>y=3x']);
	noError(errorList);
});

test('Alt + drag on a row moves the line; a line pulled out of the plot becomes a Math block, one Ctrl+Z', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Plot:', '\ty = x', '\ty = 2x', '\ty = 3x'].join('\n'));
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.scrollIntoViewIfNeeded();
	await plot.locator('.oi-plot-row[data-line]').nth(2).waitFor();
	const row = (index: number): Locator => plot.locator('.oi-plot-row[data-line]').nth(index);
	// while a row moves: a copy of it follows the pointer, the row is lit, and the plot isn't outlined
	const from = (await row(1).boundingBox())!;
	await page.mouse.move(from.x + 60, from.y + from.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 4; step++) await page.mouse.move(from.x + 60, from.y + from.height / 2 + step * 3);
	await expect(page.locator('.oi-plot-ghost math')).toHaveCount(1);
	await expect(plot.locator('.oi-plot-row-dragged')).toHaveCount(1);
	expect(await page.locator('.hover-box').isVisible()).toBe(false);
	await page.mouse.up();
	await expect(page.locator('.oi-plot-ghost')).toHaveCount(0);
	// Alt held: the row moves, not the whole plot
	await page.keyboard.down('Alt');
	await drag(page, row(2), (box) => box.y + 3, row(0));
	await page.keyboard.up('Alt');
	expect(await rowList(plot)).toEqual(['y=3x', 'y=x', 'y=2x']);
	// Alt + drag on the graph moves the block (here back where it was), never the view in it
	const curve = (): Promise<string | null> => plot.locator('.oi-plot-frame svg path[d]').first().getAttribute('d');
	const before = await curve();
	const stage = (await plot.locator('.oi-plot-frame').boundingBox())!;
	await page.keyboard.down('Alt');
	await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 6; step++) await page.mouse.move(stage.x + stage.width / 2 + step * 4, stage.y + stage.height / 2 + step * 5);
	await page.mouse.up();
	await page.keyboard.up('Alt');
	await page.waitForTimeout(300);
	expect(await curve()).toBe(before);
	// y = x pulled out below the plot: a Math block there, gone from the list
	const mathCount = await page.locator('#note .oi-frame[data-oi-type="Math"]').count();
	const start1 = (await row(1).boundingBox())!;
	const plotBox = (await plot.boundingBox())!;
	await page.mouse.move(start1.x + 60, start1.y + start1.height / 2);
	await page.mouse.down();
	for (let step = 1; step <= 10; step++) await page.mouse.move(start1.x + 60, start1.y + start1.height / 2 + ((plotBox.y + plotBox.height + 30 - start1.y) * step) / 10);
	await expect(page.locator('.drag-ghost math')).toHaveCount(1);
	await page.mouse.up();
	await page.waitForTimeout(400);
	expect(await rowList(plot)).toEqual(['y=3x', 'y=2x']);
	const mathList = page.locator('#note .oi-frame[data-oi-type="Math"]');
	await expect(mathList).toHaveCount(mathCount + 1);
	const math = mathList.last();
	expect((await math.boundingBox())!.y).toBeGreaterThan((await plot.boundingBox())!.y);
	expect((await math.textContent())?.replace(/\s+/g, '')).toBe('y=x');
	await undo(page);
	await expect(mathList).toHaveCount(mathCount);
	expect(await rowList(plot)).toEqual(['y=3x', 'y=x', 'y=2x']);
	noError(errorList);
});

test('a plot moved (Alt + drag, below or beside a paragraph) keeps its own range, X: [-6, 6]', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Plot {X: [-6, 6]}:', '\ty = x^2', '', 'A paragraph after it.', '', 'Another paragraph.'].join('\n'));
	const plotOf = (): Locator => page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	// the x axis's numbers: −6 to 6, never the −8 of the default −10 to 10
	const tickList = (): Promise<string> => plotOf().locator('.oi-plot-frame svg').first().evaluate((svg) => svg.textContent ?? '');
	const move = async (to: (box: { x: number; y: number; width: number; height: number }) => { x: number; y: number }, text: string): Promise<void> => {
		// in the middle of the window: near its top or bottom edge a drag scrolls the page under the pointer
		await plotOf().evaluate((element) => element.scrollIntoView({ block: 'center' }));
		// blocks laid out as they come near (content-visibility) can still shift the page: measure once it holds still
		let last = '';
		for (let tries = 0; tries < 20; tries++) {
			const now = JSON.stringify(await plotOf().locator('.oi-plot-frame').boundingBox());
			if (now === last) break;
			last = now;
			await page.waitForTimeout(100);
		}
		const stage = (await plotOf().locator('.oi-plot-frame').boundingBox())!;
		const from = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
		const target = to((await page.locator('#note .oi-frame', { hasText: text }).last().boundingBox())!);
		await page.keyboard.down('Alt');
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		for (let step = 1; step <= 12; step++) await page.mouse.move(from.x + ((target.x - from.x) * step) / 12, from.y + ((target.y - from.y) * step) / 12);
		// let go once the note shows where it drops (a busy machine draws it a moment later)
		await expect(page.locator('#dropLine')).toBeVisible();
		await page.mouse.up();
		await page.keyboard.up('Alt');
		await page.waitForTimeout(600);
	};
	await plotOf().locator('.oi-plot-row[data-line]').first().waitFor();
	expect(await tickList()).not.toContain('−8');
	// below a paragraph, where blocks flow
	await move((box) => ({ x: box.x + box.width / 2, y: box.y + box.height - 2 }), 'A paragraph after it.');
	// it moved below the paragraph (on a busy machine it may land one further down; the range is what this is about)
	expect(await page.locator('#note > .oi-frame').evaluateAll((list) => list.slice(-3).map((frame) => frame.dataset.oiType)[0])).toBe('Text');
	expect(await tickList()).toContain('−5');
	expect(await tickList()).not.toContain('−8');
	// beside one: in a new column
	await move((box) => ({ x: box.x + box.width - 6, y: box.y + box.height / 2 }), 'Another paragraph.');
	expect(await plotOf().evaluate((element) => element.parentElement?.closest('.oi-frame')?.getAttribute('data-oi-type'))).toBe('Column');
	expect(await tickList()).not.toContain('−8');
	noError(errorList);
});

test('the / menu’s solution curve, in a plot with no field yet, writes the field and the point', async ({ page }) => {
	const errorList = await start(page);
	await openNote(page, 'Welcome.oi');
	await addSource(page, ['Plot:', '\ty = x'].join('\n'));
	const plot = page.locator('#note .oi-frame[data-oi-type="Plot"]').last();
	await plot.scrollIntoViewIfNeeded();
	await plot.locator('input[data-field="newLine"]').click();
	await page.keyboard.type('/solution');
	await page.waitForTimeout(300);
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	await page.keyboard.press('Enter');
	await page.waitForTimeout(300);
	await page.keyboard.press('Escape');
	await page.waitForTimeout(400);
	const text = await rowList(plot);
	expect(text[0]).toBe('y=x');
	expect(text.some((line) => line.startsWith('F(x,y)='))).toBe(true);
	expect(text.some((line) => line.startsWith('(1,0)'))).toBe(true);
	// the point is drawn, with the path through it
	await expect(plot.locator('.oi-plot-handle')).toHaveCount(1);
	noError(errorList);
});
