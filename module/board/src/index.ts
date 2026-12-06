// The Board module: a block that holds blocks and places each one where its X and Y say, Arrow blocks between them, and
// Shape blocks for flowcharts (board.ts, arrow.ts, diagram.ts). A note can be a Board too: a canvas (canvas.ts), or pages
// (page.ts). One bar of tools works on all of them (kit.ts, tool.ts); Ink and Chem add theirs to it. It knows nothing
// about chemistry: the Chem module names atoms, lone pairs, and bonds (Anchor).

import { type AssetResolver, type HostContext, type ModuleDefinition, type PageBackground, assetExtension, lazyCode, pageBackgroundExtension } from '@octaether/core-sdk';
import { arrowType, boardType, shapeType, usePageSource } from './board';
import { openBoardTool, useBoardTool } from './kit';

const documentCode = lazyCode(() => import('./document'));

/** What draws a document's pages, its code loaded with the first one. */
function documentPage(host: HostContext): PageBackground {
	let made: Promise<PageBackground> | undefined;
	const real = (): Promise<PageBackground> => (made ??= documentCode.load().then((module) => module.documentBackground(() => host.extension<AssetResolver>(assetExtension))));
	return {
		reads: (source) => /\.(?:pdf|pptx)$/i.test(source.trim()),
		pageList: async (source) => (await real()).pageList(source),
		draw: async (source, index, element, scale) => (await real()).draw(source, index, element, scale),
	};
}

export * from './arrow';
export * from './kit';
export * from './shape';
export { arrangeBoard, arrowAt, arrowType, boardLayoutEvent, boardStyle, boardType, isDiagramArrow, settleAt, settleLabel, shapeType, toPx } from './board';
export { type BoardSpot, type PageSize, type Sheet, areaZoom, backgroundOf, blankSizeOf, boardPropertyOf, isBoardNote, isRoll, openPageNote, pageCountOf, pageNoteText, pageOf, paperSize, pointPx, setBoard, sheetListOf, sidewaysOf, spotOf, toPagePx } from './paper';

/** The bar's own tools: each a command, its key yours to change; the keys work while the bar shows. */
const commandList: readonly { name: string; title: string; key: string }[] = [
	{ name: 'Select', title: 'Board: select and move', key: 'V' },
	{ name: 'Text', title: 'Board: text', key: 'T' },
	{ name: 'Shape', title: 'Board: shape', key: 'S' },
	{ name: 'Arrow', title: 'Board: arrow', key: 'A' },
];

function activate(host: HostContext): () => void {
	// a PDF's or slides' pages behind a Board in pages (pdf.js and the slide reader load with the first one)
	const removePage = host.registerExtension<PageBackground>(pageBackgroundExtension, documentPage(host));
	usePageSource(() => ({ background: host.extension<PageBackground>(pageBackgroundExtension), asset: host.extension<AssetResolver>(assetExtension) }));
	useBoardTool(host);
	const cleanupList = commandList.map(({ name, title, key }) => host.registerCommand({ id: `Board.Tool.${name}`, title, key: [key], when: 'Board', run: () => openBoardTool(name) }));
	cleanupList.push(removePage, host.registerCommand({ id: 'Board.Import', title: 'Import a PDF or slides', explain: 'Keeps a PDF or a PowerPoint file in the vault and makes a note whose pages are its own, to write on.', run: () => void import('./import').then((module) => module.importDocument(host)) }));
	return () => {
		for (const cleanup of cleanupList) cleanup();
		useBoardTool(undefined);
		usePageSource(() => ({}));
	};
}

export const boardModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Board',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.5.0',
	title: 'Board',
	explain:
		'Blocks placed freely by X and Y, or next to a named point, with arrows between them (straight, curved, in right angles, fishhook, equilibrium, retrosynthesis) and text along the arrows; shapes for flowcharts; a note as a canvas that goes on in every direction, or as pages, blank or a PDF’s or slides’. One bar of tools works on all of them, and the Ink and Chemistry modules add their own to it.',
	use: ['Anchor'],
	buttonList: [{ command: 'Board.Import', place: 'NoteMenu', title: 'Import a PDF or slides', icon: '⇪' }],
	settingList: [
		{
			id: 'Board.Fit',
			title: 'A Board wider than the page',
			type: 'Choice',
			choiceList: ['Scroll', 'Shrink'],
			default: 'Scroll',
			explain: 'Scroll: it stays as big as it is and scrolls sideways, so its text stays readable and bonds are as long in every mechanism. Shrink: it shrinks until it fits.',
		},
		{
			id: 'Board.Bar',
			title: 'Where the tools are',
			type: 'Choice',
			choiceList: ['Theme', 'Bottom', 'Top', 'Left', 'Right'],
			default: 'Theme',
			explain: 'Theme: where the theme puts it. Dragging the bar’s dots sets it too.',
		},
		{ id: 'Board.Between', title: 'Draw between blocks', type: 'Toggle', default: true, explain: 'The pen, or a shape, between two blocks of a document makes a space to draw in there. Off: it stays with the nearest block.' },
		{
			id: 'Board.Lines',
			title: 'Paper for writing',
			type: 'Choice',
			choiceList: ['Theme', 'Blank', 'Lined', 'Grid', 'Dotted', 'Triangle', 'TriangleDot', 'Hexagon', 'Cube', 'Octahedron'],
			default: 'Theme',
			explain: 'What a space the pen makes between blocks starts with. Page setup changes it, and its lines’ spacing and color.',
		},
		{
			id: 'Board.Wheel',
			title: 'The mouse wheel on a canvas',
			type: 'Choice',
			choiceList: ['Auto', 'Zoom', 'Pan'],
			default: 'Auto',
			explain: 'Auto: a mouse’s wheel zooms where the pointer is, two fingers on a trackpad pan (and pinch to zoom). Zoom or Pan: always that one; Ctrl with the wheel zooms either way, Shift pans sideways.',
		},
	],
	blockTypeList: [boardType, arrowType, shapeType],
	activate,
};
