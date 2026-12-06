// Ink written out with the document it is on. A PDF: the original pages, their text still selectable, with every
// stroke drawn on them as a vector path (pdf-lib, loaded when first used); blank pages, a roll, and a picture as the page are made at their size. Slides
// (.pptx): the original deck, byte for byte but for the slides with ink, where each stroke becomes a freeform shape
// PowerPoint can move, recolor, or delete. Strokes are in a page's px (Board in pages, 96 to the inch); both formats count
// in points (72 to the inch).

import type { BlockNode, PropertyMap } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { type PageSize, backgroundOf, blankSizeOf, boardPropertyOf, isBoardNote, isRoll, pageOf, paperSize, pointPx, sheetListOf, toPagePx } from '@octaether/module-board';
import { paintName } from '@octaether/core-sdk';
import { entryText, packEntry, readZip, writeZip } from '@octaether/core-sdk/zip';
import { bendList, centerPath, headPath, isOutline, outlineSideList, outlinePath, radiusAt } from './draw';
import { type Stroke, strokeBox, strokeListOf } from './stroke';
import { readDeck } from '@octaether/module-board/pptx';

/** Ink's colors as they print on white paper (the light ones), and the theme's two text colors. */
const printColor: Readonly<Record<string, string>> = {
	...paintName,
	Text: '#1f1d1a',
	TextMuted: '#66615a',
};

/** A stroke's color as `#rrggbb` for paper: Ink's own, the theme's (as the page shows it), or as written. */
export function hexOf(name: string): string {
	if (printColor[name]) return printColor[name]!;
	if (/^#[0-9a-f]{6}$/i.test(name)) return name.toLowerCase();
	if (/^#[0-9a-f]{3}$/i.test(name)) return `#${[...name.slice(1)].map((digit) => digit + digit).join('')}`.toLowerCase();
	if (typeof document === 'undefined') return '#000000';
	// a theme color or a CSS name: as the page draws it
	const probe = document.createElement('span');
	probe.style.color = /^[A-Z][A-Za-z]*$/.test(name) ? `var(--oi-color-${name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()})` : name;
	document.body.append(probe);
	const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color);
	probe.remove();
	return match ? `#${match.slice(1, 4).map((value) => Number(value).toString(16).padStart(2, '0')).join('')}` : '#000000';
}

/** A Board in pages: a block, or a note that is one. */
export interface PageBoard {
	property: PropertyMap;
	childList: readonly BlockNode[];
}

/** Every stroke on a Board in pages, each in its page's px (its Ink block's X and Y added), by page (from 1). */
export function strokeOfPage(board: PageBoard): Map<number, Stroke[]> {
	const map = new Map<number, Stroke[]>();
	for (const child of board.childList) {
		if (child.type !== 'Ink') continue;
		const page = pageOf(child.property);
		const x = Number(child.property.get('X') ?? 0) || 0;
		const y = Number(child.property.get('Y') ?? 0) || 0;
		const list = map.get(page) ?? [];
		for (const { stroke } of strokeListOf(child.body)) list.push({ ...stroke, pointList: stroke.pointList.map((point) => ({ ...point, x: point.x + x, y: point.y + y })) });
		map.set(page, list);
	}
	return map;
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** A stroke in points, as PDFs and slides count. */
const inPoints = (stroke: Stroke): Stroke => ({ ...stroke, width: stroke.width / pointPx, pointList: stroke.pointList.map((point) => ({ ...point, x: point.x / pointPx, y: point.y / pointPx })) });

/** What of a note is in pages: the note itself, or the Boards in it. */
export function pageBoardOf(note: NoteModel): PageBoard[] {
	const property = boardPropertyOf(note, null);
	if (isBoardNote(note) && property.get('Paper') === 'Page') return [{ property, childList: note.document.itemList }];
	return pageBoardList(note.document.itemList);
}

/** Boards in pages in a note, outermost first. */
export function pageBoardList(itemList: readonly BlockNode[]): BlockNode[] {
	const list: BlockNode[] = [];
	const walk = (nodeList: readonly BlockNode[]): void => {
		for (const node of nodeList) {
			if (node.type === 'Board' && node.property.get('Paper') === 'Page') list.push(node);
			else if (node.content === 'Item') walk(node.childList);
		}
	};
	walk(itemList);
	return list;
}

const opacityOf = (stroke: Stroke): number => {
	const own = Number(stroke.extra.get('Opacity'));
	const base = Number.isFinite(own) && own > 0 && own <= 1 ? own : 1;
	return stroke.tool === 'Highlighter' ? base * 0.4 : stroke.tool === 'Pencil' ? base * 0.85 : base;
};

/** A picture as PNG or JPEG bytes, which a PDF holds as they are; others (WebP, SVG) are drawn and kept as PNG. */
async function pictureBytes(bytes: Uint8Array, source: string): Promise<{ kind: 'Png' | 'Jpg'; bytes: Uint8Array }> {
	if (/\.png$/i.test(source)) return { kind: 'Png', bytes };
	if (/\.jpe?g$/i.test(source)) return { kind: 'Jpg', bytes };
	const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: /\.svg$/i.test(source) ? 'image/svg+xml' : '' }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement('canvas');
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		canvas.getContext('2d')!.drawImage(image, 0, 0);
		const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('no picture'))), 'image/png'));
		return { kind: 'Png', bytes: new Uint8Array(await blob.arrayBuffer()) };
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** The PDF of a Board in pages: its file's pages (`bytes`: a PDF's, or a picture), or blank ones, with its ink drawn on them. */
export async function exportPdf(board: PageBoard, bytes: Uint8Array | undefined): Promise<Uint8Array> {
	const { BlendMode, LineCapStyle, PDFDocument, rgb } = await import('pdf-lib');
	const source = backgroundOf(board.property) ?? '';
	const isPicture = bytes !== undefined && !/\.pdf$/i.test(source);
	const pdf = bytes && !isPicture ? await PDFDocument.load(bytes, { ignoreEncryption: true }) : await PDFDocument.create();
	const strokeMap = strokeOfPage(board);
	const picture = isPicture ? await pictureBytes(bytes, source) : undefined;
	const image = picture && (picture.kind === 'Png' ? await pdf.embedPng(picture.bytes) : await pdf.embedJpg(picture.bytes));
	const a4 = paperSize.A4!;
	const fileList: PageSize[] = image
		? [board.property.has('Page') ? blankSizeOf(board.property) : { width: a4.width, height: (a4.width * image.height) / image.width }]
		: bytes
			? pdf.getPages().map((page) => toPagePx(page.getCropBox()))
			: [];
	// a roll is cut into its pages: a stroke over the cut is on both
	const height = blankSizeOf(board.property).height;
	let bottom = 0;
	if (isRoll(board.property))
		for (const [page, strokeList] of [...strokeMap].sort((a, b) => a[0] - b[0]))
			for (const stroke of [...strokeList]) {
				const box = strokeBox(stroke);
				bottom = Math.max(bottom, (page - 1) * height + box.maxY);
				for (let on = Math.floor(box.minY / height); on <= Math.floor(box.maxY / height); on++) {
					if (on === 0) continue;
					const moved = { ...stroke, pointList: stroke.pointList.map((point) => ({ ...point, y: point.y - on * height })) };
					const list = strokeMap.get(page + on) ?? [];
					strokeMap.set(page + on, [...list, moved]);
				}
			}
	// as the page shows them: a file of one page on each, blank ones after a longer one, a roll as long as what is on it
	for (const [index, sheet] of sheetListOf(board.property, board.childList, fileList, bottom).entries()) {
		if (!image && index < fileList.length) continue;
		if (image || sheet.index === undefined) {
			const width = round(sheet.size.width / pointPx);
			const height = round(sheet.size.height / pointPx);
			const page = pdf.addPage([width, height]);
			if (image && sheet.index !== undefined) page.drawImage(image, { x: 0, y: 0, width, height });
		} else pdf.addPage((await pdf.copyPages(pdf, [sheet.index]))[0]);
	}
	const colorOf = (name: string) => {
		const hex = hexOf(name);
		return rgb(Number.parseInt(hex.slice(1, 3), 16) / 255, Number.parseInt(hex.slice(3, 5), 16) / 255, Number.parseInt(hex.slice(5, 7), 16) / 255);
	};
	for (const [pageNumber, strokeList] of strokeMap) {
		if (pageNumber > pdf.getPageCount()) continue;
		const page = pdf.getPage(pageNumber - 1);
		// the visible part of the page: its top left is where our points start
		const box = page.getCropBox();
		const origin = { x: box.x, y: box.y + box.height };
		for (const stroke of strokeList.map(inPoints)) {
			const color = colorOf(stroke.color);
			const opacity = opacityOf(stroke);
			const blendMode = stroke.tool === 'Highlighter' ? BlendMode.Multiply : BlendMode.Normal;
			if (isOutline(stroke)) page.drawSvgPath(outlinePath(stroke), { ...origin, color, opacity, blendMode, borderWidth: 0 });
			else {
				const dash = stroke.extra.get('Dash');
				page.drawSvgPath(centerPath(stroke), {
					...origin,
					borderColor: color,
					borderWidth: stroke.width,
					borderOpacity: opacity,
					borderLineCap: LineCapStyle.Round,
					blendMode,
					...(dash === 'Dashed' ? { borderDashArray: [stroke.width * 3, stroke.width * 2.5] } : dash === 'Dotted' ? { borderDashArray: [0.01, stroke.width * 2] } : {}),
				});
			}
			const head = headPath(stroke);
			if (head) page.drawSvgPath(head, { ...origin, borderColor: color, borderWidth: stroke.width, borderOpacity: opacity, borderLineCap: LineCapStyle.Round });
		}
	}
	return pdf.save();
}

// ---------------------------------------------------------------- slides

/** px to a slide's own units. */
const emu = (px: number): number => Math.round(px * 9525);

/** A stroke as a freeform shape (DrawingML), `id` its number on the slide. */
export function strokeShapeXml(stroke: Stroke, id: number): string {
	const pointList = stroke.pointList;
	const reach = Math.max(...pointList.map((point) => radiusAt(stroke, point)), stroke.width / 2);
	const minX = Math.min(...pointList.map((point) => point.x)) - reach;
	const minY = Math.min(...pointList.map((point) => point.y)) - reach;
	const maxX = Math.max(...pointList.map((point) => point.x)) + reach;
	const maxY = Math.max(...pointList.map((point) => point.y)) + reach;
	const width = Math.max(1, emu(maxX - minX));
	const height = Math.max(1, emu(maxY - minY));
	const at = (point: { x: number; y: number }): string => `<a:pt x="${emu(point.x - minX)}" y="${emu(point.y - minY)}"/>`;
	const hex = hexOf(stroke.color).slice(1).toUpperCase();
	const opacity = opacityOf(stroke);
	const color = `<a:srgbClr val="${hex}">${opacity < 1 ? `<a:alpha val="${Math.round(opacity * 100000)}"/>` : ''}</a:srgbClr>`;
	/** Smooth through points as the page draws them: curves through the middles. */
	const through = (list: readonly { x: number; y: number }[], start: boolean): string => {
		let text = start ? `<a:moveTo>${at(list[0]!)}</a:moveTo>` : `<a:lnTo>${at(list[0]!)}</a:lnTo>`;
		for (const bend of bendList(list)) text += `<a:lnTo>${at(bend.start)}</a:lnTo><a:quadBezTo>${at(bend.at)}${at(bend.end)}</a:quadBezTo>`;
		if (list.length > 1) text += `<a:lnTo>${at(list[list.length - 1]!)}</a:lnTo>`;
		return text;
	};
	let path: string;
	let look: string;
	if (isOutline(stroke) && pointList.length > 1) {
		const { leftList, rightList, startRadius, endRadius } = outlineSideList(stroke);
		const cap = (center: { x: number; y: number }, from: { x: number; y: number }, radius: number): string => {
			// a round end: half a circle around the end point, from one edge to the other
			const angle = Math.atan2(from.y - center.y, from.x - center.x);
			let text = '';
			for (let step = 1; step <= 6; step++) {
				const turn = angle - (Math.PI * step) / 6;
				text += `<a:lnTo>${at({ x: center.x + radius * Math.cos(turn), y: center.y + radius * Math.sin(turn) })}</a:lnTo>`;
			}
			return text;
		};
		const rightBack = [...rightList].reverse();
		path = `<a:path w="${width}" h="${height}">${through(leftList, true)}${cap(pointList[pointList.length - 1]!, leftList[leftList.length - 1]!, endRadius)}${through(rightBack, false)}${cap(pointList[0]!, rightBack[rightBack.length - 1]!, startRadius)}<a:close/></a:path>`;
		look = `<a:solidFill>${color}</a:solidFill><a:ln><a:noFill/></a:ln>`;
	} else {
		const list = pointList.length === 1 ? [pointList[0]!, { ...pointList[0]!, x: pointList[0]!.x + 0.01 }] : pointList;
		path = `<a:path w="${width}" h="${height}" fill="none">${through(list, true)}</a:path>`;
		const dash = stroke.extra.get('Dash');
		look = `<a:noFill/><a:ln w="${emu(stroke.width)}" cap="rnd"><a:solidFill>${color}</a:solidFill>${dash === 'Dashed' ? '<a:prstDash val="dash"/>' : dash === 'Dotted' ? '<a:prstDash val="sysDot"/>' : ''}<a:round/></a:ln>`;
	}
	return (
		`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Ink ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
		`<p:spPr><a:xfrm><a:off x="${emu(minX)}" y="${emu(minY)}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm>` +
		`<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${path}</a:pathLst></a:custGeom>${look}</p:spPr>` +
		'<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>'
	);
}

/** A slide's XML with shapes added on top: after everything else in its shape tree, numbered after its highest id. */
export function addShapeToSlide(xml: string, shapeOf: (id: number) => string, count: number): string {
	let next = firstFreeId(xml);
	let added = '';
	for (let index = 0; index < count; index++) added += shapeOf(next++);
	const end = xml.lastIndexOf('</p:spTree>');
	return end < 0 ? xml : xml.slice(0, end) + added + xml.slice(end);
}

/** The deck with the Board's ink on its slides. */
export async function exportSlides(board: PageBoard, bytes: Uint8Array): Promise<Uint8Array> {
	const deck = await readDeck(bytes);
	const entryList = readZip(bytes);
	const strokeMap = strokeOfPage(board);
	for (const [pageNumber, strokeList] of strokeMap) {
		const slidePath = deck.slidePathList[pageNumber - 1];
		const index = entryList.findIndex((entry) => entry.name === slidePath);
		if (!slidePath || index < 0 || strokeList.length === 0) continue;
		const xml = await entryText(entryList[index]!);
		const start = firstFreeId(xml);
		entryList[index] = await packEntry(entryList[index]!, addShapeToSlide(xml, (id) => strokeShapeXml(strokeList[id - start]!, id), strokeList.length));
	}
	return writeZip(entryList);
}

/** The first shape number not taken on a slide (shapes added get it and those after it). */
export function firstFreeId(xml: string): number {
	return Math.max(1, ...[...xml.matchAll(/<p:cNvPr\b[^>]*\bid="(\d+)"/g)].map((match) => Number(match[1]))) + 1;
}

/** What a Board's export is called and holds: its document's name, or the note's. */
export function exportName(board: PageBoard, noteName: string, extension: 'pdf' | 'pptx'): string {
	const source = backgroundOf(board.property);
	const stem = (source?.replace(/^.*\//, '').replace(/\.[^.]+$/, '') ?? noteName).trim() || 'Notes';
	return `${stem} with ink.${extension}`;
}
