// @vitest-environment happy-dom
import { NoteModel } from '@octaether/core-model';
import { entryText, readZip } from '@octaether/core-sdk/zip';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { addShapeToSlide, exportPdf, exportSlides, firstFreeId, hexOf, pageBoardList, pageBoardOf, strokeOfPage, strokeShapeXml } from '../src/export';
import { joinTarget, presetPath, readDeck, slideHtml } from '@octaether/module-board/pptx';
import { parseStroke } from '../src/stroke';
import { pageNoteText } from '@octaether/module-board';
import { deckBytes } from './deck';

const option = { inlineBody: (type: string) => type !== 'Ink', contentKind: (type: string) => (type === 'Board' ? ('Item' as const) : ('Raw' as const)) };
const boardOf = (text: string) => pageBoardList(NoteModel.fromText(text, option).document.itemList)[0]!;

describe('slides from a .pptx', () => {
	it('reads the slide size and the slides in order', async () => {
		const deck = await readDeck(await deckBytes());
		expect(deck.width).toBe(720);
		expect(deck.height).toBe(540);
		expect(deck.slidePathList).toEqual(['ppt/slides/slide1.xml', 'ppt/slides/slide2.xml']);
		expect(joinTarget('ppt/slides/slide1.xml', '../slideLayouts/slideLayout1.xml')).toBe('ppt/slideLayouts/slideLayout1.xml');
	});

	it('draws a title and bullets as the layout and master say: places, sizes, colors, fonts, bullets', async () => {
		const html = await slideHtml(await readDeck(await deckBytes()), 0, 1);
		const holder = document.createElement('div');
		holder.innerHTML = html;
		const title = [...holder.querySelectorAll('span')].find((span) => span.textContent === 'Kinetics')!;
		expect(title.getAttribute('style')).toContain('font-size:44.00px');
		expect(title.getAttribute('style')).toContain('color:#1F2937'.toLowerCase());
		expect(title.getAttribute('style')).toContain('Georgia');
		// the title's place is the layout's (the slide gives none)
		expect(title.closest('div[style*="left:36.00px"]')).not.toBeNull();
		const first = [...holder.querySelectorAll('span')].find((span) => span.textContent === 'Rate laws')!;
		expect(first.getAttribute('style')).toContain('font-size:32.00px');
		expect(first.getAttribute('style')).toContain('Verdana');
		expect(html).toContain('>•<');
		expect(html).toContain('>–<');
		// the master's own band, under the slide's shapes; its layout's prompt text isn't drawn
		expect(html).toContain('background:#2563eb');
		expect(html).not.toContain('Click to add');
	});

	it('draws shapes: a turned rounded box in a darker theme color with its text, and a line', async () => {
		const html = await slideHtml(await readDeck(await deckBytes()), 1, 1);
		expect(html).toContain('rotate(90deg)');
		expect(html).toMatch(/<path d="M[^"]*A[^"]*" fill="#[0-9a-f]{6}"/);
		expect(html).not.toContain('fill="#dc2626"');
		expect(html).toContain('font-weight:700');
		expect(html).toContain('>Step 1<');
		expect(html).toMatch(/stroke="#333333"/);
	});

	it('knows preset shapes', () => {
		expect(presetPath('rect', 10, 10)).toBeUndefined();
		expect(presetPath('triangle', 10, 20)).toBe('M5 0L10 20L0 20Z');
		expect(presetPath('ellipse', 10, 20)).toMatch(/^M0 10A5 10/);
	});
});

describe('ink written out with its document', () => {
	const text = ['Board {Paper: Page, Background: Deck.pptx}:', '\tInk {Page: 1, X: 100, Y: 50}:', '\t\tPen Red 2: 0 0, 40 10', '\t\tHighlighter Yellow 14: 0 20, 50 0', '\tInk {Page: 2, X: 10, Y: 10}:', '\t\tPen Text 2 {Dash: Dashed}: 0 0 .5, 20 0 .8', ''].join('\n');

	it('finds Boards in pages and their strokes by page, in the page’s px', () => {
		const board = boardOf(text);
		const map = strokeOfPage(board);
		expect([...map.keys()]).toEqual([1, 2]);
		expect(map.get(1)![0]!.pointList[0]).toEqual({ x: 100, y: 50 });
		expect(map.get(1)![0]!.pointList[1]).toEqual({ x: 140, y: 60 });
	});

	it('gives print colors', () => {
		expect(hexOf('Red')).toBe('#d93025');
		expect(hexOf('#ABC')).toBe('#aabbcc');
		expect(hexOf('Text')).toBe('#1f1d1a');
	});

	it('makes a stroke a freeform shape, numbered after the slide’s shapes, on top of them', () => {
		const xml = strokeShapeXml(parseStroke('Pen Red 2: 100 50, 40 10')!, 7);
		expect(xml).toContain('<p:cNvPr id="7" name="Ink 7"/>');
		expect(xml).toContain('<a:off x="942975" y="466725"/>');
		expect(xml).toContain('<a:ln w="19050" cap="rnd"><a:solidFill><a:srgbClr val="D93025">');
		const pressed = strokeShapeXml(parseStroke('Pen Text 2: 0 0 .2, 20 0 .9, 20 5 .5')!, 8);
		expect(pressed).toContain('<a:close/>');
		expect(pressed).toContain('<a:ln><a:noFill/></a:ln>');
		const slide = '<p:sld><p:cSld><p:spTree><p:cNvPr id="1"/><p:cNvPr id="5" name="x"/></p:spTree></p:cSld></p:sld>';
		expect(firstFreeId(slide)).toBe(6);
		expect(addShapeToSlide(slide, (id) => `<s${id}/>`, 2)).toBe('<p:sld><p:cSld><p:spTree><p:cNvPr id="1"/><p:cNvPr id="5" name="x"/><s6/><s7/></p:spTree></p:cSld></p:sld>');
	});

	it('writes the deck back with the ink on its slides, every other part as it was', async () => {
		const bytes = await deckBytes();
		const out = await exportSlides(boardOf(text), bytes);
		const before = new Map(readZip(bytes).map((entry) => [entry.name, entry]));
		const after = readZip(out);
		expect(after.map((entry) => entry.name)).toEqual([...before.keys()]);
		for (const entry of after) {
			if (entry.name.startsWith('ppt/slides/slide')) continue;
			expect(entry.raw).toEqual(before.get(entry.name)!.raw);
		}
		const slide1 = await entryText(after.find((entry) => entry.name === 'ppt/slides/slide1.xml')!);
		expect(slide1.match(/name="Ink \d+"/g)).toEqual(['name="Ink 4"', 'name="Ink 5"']);
		expect(slide1.indexOf('Ink 4')).toBeGreaterThan(slide1.indexOf('Rate laws'));
		const slide2 = await entryText(after.find((entry) => entry.name === 'ppt/slides/slide2.xml')!);
		expect(slide2).toContain('<a:prstDash val="dash"/>');
		// it still reads as a deck
		expect((await readDeck(out)).slidePathList).toHaveLength(2);
	});

	it('writes a PDF: blank pages at their size with the ink, or the document’s pages kept', async () => {
		const blank = boardOf(['Board {Paper: Page, Page: Letter, PageCount: 2}:', '\tInk {Page: 2, X: 10, Y: 10}:', '\t\tPen Text 2: 0 0, 20 0', ''].join('\n'));
		const made = await PDFDocument.load(await exportPdf(blank, undefined));
		expect(made.getPageCount()).toBe(2);
		expect(made.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
		const original = await PDFDocument.create();
		original.addPage([400, 300]);
		const kept = await PDFDocument.load(await exportPdf(boardOf(['Board {Paper: Page, Background: Lecture.pdf}:', '\tInk {Page: 1, X: 10, Y: 10}:', '\t\tPen Red 2: 0 0 .3, 20 0 .9, 10 10 .5', '\tInk {Page: 9}:', '\t\tPen Red 2: 0 0, 1 1', ''].join('\n')), await original.save()));
		// (a one-page file is on every page that has something)
		expect(kept.getPageCount()).toBe(9);
		expect(kept.getPage(0).getSize()).toEqual({ width: 400, height: 300 });
	});

	it('writes pages as the note shows them: a one-page file on each, blank ones after a longer one, a roll as long as its ink', async () => {
		const ink = (page: number, y = 10): string => `Ink {Page: ${page}, X: 10, Y: ${y}}:\n\tPen Text 2: 0 0, 20 0\n`;
		const boardNote = (layout: string, body: string) => pageBoardOf(NoteModel.fromText(`---\nLayout: ${layout}\n---\n\n${body}`, option))[0]!;
		const one = await PDFDocument.create();
		one.addPage([300, 400]);
		const repeated = await PDFDocument.load(await exportPdf(boardNote('Board {Paper: Page, Background: Template.pdf}', `${ink(1)}\n${ink(3)}`), await one.save()));
		expect(repeated.getPages().map((page) => page.getWidth())).toEqual([300, 300, 300]);
		one.addPage([200, 200]);
		const longer = await PDFDocument.load(await exportPdf(boardNote('Board {Paper: Page, Background: Two.pdf, PageCount: 3}', ink(1)), await one.save()));
		expect(longer.getPages().map((page) => page.getWidth())).toEqual([300, 200, 200]);
		const roll = await PDFDocument.load(await exportPdf(boardNote('Board {Paper: Page, Roll: True}', ink(1, 2000)), undefined));
		expect(roll.getPageCount()).toBe(2);
		expect(roll.getPage(1).getHeight()).toBeCloseTo(842.25, 0);
	});

	it('makes a note whose pages are a file’s', () => {
		expect(pageNoteText('Course/Lecture 3.pdf')).toBe('---\nLayout: Board {Paper: Page, Background: Course/Lecture 3.pdf}\n---\n');
	});
});
