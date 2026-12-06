// PDFs and slides to write on: Import keeps the file in the vault and opens a note whose pages are the file's
// (a PDF drawn by pdf.js, slides by our own reader); the pen writes on a page in its points; Export gives the file
// back with the ink on it.

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { deckBytes } from '../../../module/ink/test/deck';
import { click, noError, sourceText, start } from './helper';

/** Runs a command from the palette (Ctrl+P). */
async function runCommand(page: Page, title: string): Promise<void> {
	await page.keyboard.press('Control+p');
	await page.locator('.palette-input').fill(title);
	await page.waitForTimeout(150);
	await page.keyboard.press('Enter');
}

/** A quick note in this browser: a vault whose files stay, so an imported file can be kept. */
async function quickNote(page: Page): Promise<string[]> {
	const errorList = await start(page, { guide: false });
	await click(page, '[data-action="QuickNote"]');
	await page.locator('.oi-note').first().waitFor();
	await page.waitForTimeout(300);
	return errorList;
}

async function importFile(page: Page, name: string, mimeType: string, buffer: Buffer): Promise<void> {
	const chooser = page.waitForEvent('filechooser');
	await runCommand(page, 'Import a PDF or slides');
	await (await chooser).setFiles({ name, mimeType, buffer });
	await expect(page.locator('#note.oi-board-area[data-oi-paper="Page"]')).toHaveCount(1, { timeout: 15_000 });
}

async function draw(page: Page, from: [number, number], to: [number, number]): Promise<void> {
	await page.mouse.move(from[0], from[1]);
	await page.mouse.down();
	await page.mouse.move(to[0], to[1], { steps: 8 });
	await page.mouse.up();
	await page.waitForTimeout(250);
}

test('a PDF imported becomes pages to write on, and exports with the ink, its pages kept', async ({ page }) => {
	const errorList = await quickNote(page);
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	for (const text of ['Lecture 3', 'Rate laws']) pdf.addPage([400, 300]).drawText(text, { x: 40, y: 240, size: 24, font });
	await importFile(page, 'Lecture 3.pdf', 'application/pdf', Buffer.from(await pdf.save()));
	const pageList = page.locator('#note .oi-board-page');
	await expect(pageList).toHaveCount(2);
	// pdf.js draws each page on a canvas
	await expect(pageList.nth(0).locator('canvas')).toHaveCount(1, { timeout: 15_000 });
	const first = (await pageList.nth(0).boundingBox())!;
	expect(first.width / first.height).toBeCloseTo(400 / 300, 1);
	// the pen on the second page: its px, its page
	await page.keyboard.press('Control+Alt+p');
	await pageList.nth(1).scrollIntoViewIfNeeded();
	const second = (await pageList.nth(1).boundingBox())!;
	await draw(page, [second.x + second.width * 0.25, second.y + second.height * 0.5], [second.x + second.width * 0.75, second.y + second.height * 0.5]);
	const text = await sourceText(page);
	expect(text).toMatch(/\nLayout: Board \{Paper: Page, Background: (?:"Lecture 3\.pdf"|Lecture 3\.pdf)\}\n/);
	const ink = /Ink \{Page: 2, X: ([\d.]+), Y: ([\d.]+)\}:/.exec(text);
	expect(ink).not.toBeNull();
	// a quarter of the way across a 400-point page is about 133 px (96 to the inch), whatever its size on screen
	expect(Number(ink![1])).toBeGreaterThan(115);
	expect(Number(ink![1])).toBeLessThan(145);
	expect(Number(ink![2])).toBeGreaterThan(180);
	expect(Number(ink![2])).toBeLessThan(212);
	const download = page.waitForEvent('download');
	await runCommand(page, 'Export as PDF with ink');
	const file = await download;
	expect(file.suggestedFilename()).toBe('Lecture 3 with ink.pdf');
	const out = await PDFDocument.load(readFileSync((await file.path())!));
	expect(out.getPageCount()).toBe(2);
	expect(out.getPage(1).getSize()).toEqual({ width: 400, height: 300 });
	// the PDF itself, opened from the sidebar: its pages, and Write on it makes another note of them
	await page.keyboard.press('Control+Alt+p');
	await click(page, '.sidebar [data-path="Lecture 3.pdf"]');
	await expect(page.locator('#fileView .oi-board-page')).toHaveCount(2, { timeout: 15_000 });
	await expect(page.locator('#fileView .oi-board-page canvas').first()).toBeVisible({ timeout: 15_000 });
	await page.locator('#fileView .file-view-write').click();
	await expect(page.locator('#note.oi-board-area[data-oi-paper="Page"]')).toHaveCount(1, { timeout: 15_000 });
	await expect(page.locator('.sidebar [data-path="Lecture 3 2.oi"]')).toHaveCount(1);
	await page.waitForTimeout(500);
	expect(await sourceText(page)).toMatch(/\nLayout: Board \{Paper: Page, Background: "?Lecture 3\.pdf"?\}\n/);
	noError(errorList);
});

test('slides imported become pages drawn from the deck, and export as a .pptx with the ink as shapes', async ({ page }) => {
	const errorList = await quickNote(page);
	await importFile(page, 'Kinetics.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', Buffer.from(await deckBytes()));
	const pageList = page.locator('#note .oi-board-page');
	await expect(pageList).toHaveCount(2);
	await expect(pageList.nth(0).locator('.oi-board-slide')).toContainText('Kinetics', { timeout: 15_000 });
	await expect(pageList.nth(0).locator('.oi-board-slide')).toContainText('Rate laws');
	await page.keyboard.press('Control+Alt+p');
	const first = (await pageList.nth(0).boundingBox())!;
	await draw(page, [first.x + first.width * 0.3, first.y + first.height * 0.8], [first.x + first.width * 0.6, first.y + first.height * 0.8]);
	expect(await sourceText(page)).toMatch(/\nInk \{X: [\d.]+, Y: [\d.]+\}:\n\tPen Text 2: /);
	const download = page.waitForEvent('download');
	await runCommand(page, 'Export as slides with ink');
	const file = await download;
	expect(file.suggestedFilename()).toBe('Kinetics with ink.pptx');
	const bytes = readFileSync((await file.path())!);
	// the deck's first slide now holds an Ink shape
	const { readZip, entryText } = await import('@octaether/core-sdk/zip');
	const slide = readZip(new Uint8Array(bytes)).find((entry) => entry.name === 'ppt/slides/slide1.xml')!;
	expect(await entryText(slide)).toContain('name="Ink 4"');
	noError(errorList);
});
