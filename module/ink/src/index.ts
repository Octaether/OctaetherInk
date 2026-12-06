// The Ink module: handwriting kept as text. An Ink block holds strokes, one per line (stroke.ts), and draws them
// (view.ts, loaded when ink is first drawn). Its pens and eraser are on the Board's bar (pen.ts, loaded when the bar
// first shows): they write on a Board where they land, or, in the space between blocks, in a writing area made there (a
// Board with `Paper: Roll`). Its code costs the app nothing until it is used.

import { type BlockTypeDefinition, type ModuleDefinition, lazyCode, lazyRenderer } from '@octaether/core-sdk';
import { type BoardTool, openBoardTool, registerBoardKit } from '@octaether/module-board';

export * from './stroke';

const view = lazyCode(() => import('./view'));
const transfer = lazyCode(() => import('./transfer'));

const palette = (text: string, title: string) => ({ Light: text, Dark: text, title });

export const inkType: BlockTypeDefinition = {
	name: 'Ink',
	content: 'Raw',
	// strokes on their own lines, never after the header's colon
	inlineBody: false,
	// a click picks the drawing; its text, numbers, opens with Ctrl+/ only
	edit: { kind: 'SourcePreview', click: false },
	// the colors the bar offers, in order, as they are on light paper (in dark mode each is drawn lighter)
	token: {
		'Ink.Pen': palette('Text, #d93025, #1a5fd0, #188038, #e8710a, #8430ce, #8a6a1c', 'Pen'),
		'Ink.Highlighter': palette('#ffe14d, #9be27a, #ff9ccf, #8fd0ff, #ffbf69, #d3b3ff', 'Highlighter'),
	},
	emptyName: true,
	guide: () => import('./guide').then((module) => module.inkGuide),
	render: lazyRenderer(() => view.load().then((module) => module.inkRenderer), '', () => view.now()?.inkRenderer),
	plainText: () => '',
};

const icon = (body: string): string => `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const penIcon = icon('<path d="M12.2 2.8l3 3L6.5 14.5l-4 1 1-4z"/><path d="M10.7 4.3l3 3"/>');

/** The pens' buttons on the Board's bar, each with its command. */
const toolList: readonly (BoardTool & { key: string })[] = [
	{ name: 'Pen', title: 'Pen', key: 'P', command: 'Ink.Tool.Pen', icon: icon('<path d="M12.2 2.8l3 3L6.5 14.5l-4 1 1-4z"/>') },
	{ name: 'Pencil', title: 'Pencil', key: 'N', command: 'Ink.Tool.Pencil', icon: icon('<path d="M12.2 2.8l3 3L6.5 14.5l-4 1 1-4z"/><path d="M10.7 4.3l3 3M3.5 11.5l3 3"/>') },
	{ name: 'Highlighter', title: 'Highlighter', key: 'H', command: 'Ink.Tool.Highlighter', icon: icon('<path d="M10 3l5 5-6 6H5v-4z"/><path d="M5 14l-2 2"/>') },
	{ name: 'Eraser', title: 'Eraser', key: 'E', command: 'Ink.Tool.Eraser', icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 21l-4.3-4.3a2.4 2.4 0 010-3.4l9.6-9.6a2.4 2.4 0 013.4 0l5.6 5.6a2.4 2.4 0 010 3.4L13 21z"/><path d="M21 21H7M5.5 11.5l8 8"/></svg>' },
];

export const inkModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Ink',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.5.0',
	title: 'Ink',
	explain:
		'Handwriting kept as text: a pen, a pencil, and a highlighter with pressure, and an eraser for whole strokes or just what it passes over. Strokes are picked, moved, turned, scaled, and recolored like anything on a Board. Write on a Board, or anywhere between blocks and a writing area appears there and grows as you write.',
	settingList: [
		{ id: 'Ink.Smoothing', title: 'Smoothing', type: 'Range', range: { min: 0, max: 1, step: 0.05 }, default: 0.45, explain: 'How much a stroke is steadied as you write: more is smoother, less follows the pen exactly.' },
		{ id: 'Ink.Prediction', title: 'Prediction', type: 'Toggle', default: true, explain: 'Draws a little ahead of a real pen (not a mouse or a finger) while it goes straight on, so the line keeps up with the tip. Off if the tip overshoots.' },
		{
			id: 'Ink.Finger',
			title: 'Finger',
			type: 'Choice',
			choiceList: ['Auto', 'Draw', 'Scroll'],
			default: 'Auto',
			explain: 'What a finger does while the pen is on. Auto: it writes until a real pen (Apple Pencil, a stylus) is used on this device, then it scrolls from then on, so your palm never writes. Draw: it always writes. Scroll: it always scrolls.',
		},
	],
	buttonList: [
		{ command: 'Ink.Pen', place: 'Ribbon', title: 'Pen', icon: penIcon },
		{ command: 'Ink.ExportPdf', place: 'NoteMenu', title: 'Export as PDF with ink', icon: '⇩' },
		{ command: 'Ink.ExportSlides', place: 'NoteMenu', title: 'Export as slides with ink (.pptx)', icon: '⇩' },
	],
	blockTypeList: [inkType],
	activate(host) {
		const cleanupList = [
			host.registerCommand({ id: 'Ink.Pen', title: 'Pen: on or off', explain: 'Write and draw on the page with the mouse, a pen, or a finger.', key: ['Mod+Alt+P'], run: () => openBoardTool('Pen', true) }),
			host.registerCommand({ id: 'Ink.ExportPdf', title: 'Export as PDF with ink', explain: 'The note’s PDF (or its blank pages) with your ink drawn on them, its text still selectable.', run: () => void transfer.load().then((module) => module.exportDocument(host, 'Pdf')) }),
			host.registerCommand({ id: 'Ink.ExportSlides', title: 'Export as slides with ink (.pptx)', explain: 'The note’s slides with your ink on them, each stroke a shape PowerPoint can move or delete.', run: () => void transfer.load().then((module) => module.exportDocument(host, 'Slides')) }),
			// the pens on the Board's bar; early: what picks strokes is needed as soon as the bar shows
			registerBoardKit({ name: 'Ink', order: 10, toolList, early: true, load: () => import('./pen').then((module) => module.penKit) }),
			...toolList.map((tool) => host.registerCommand({ id: tool.command!, title: `Pen: ${tool.title}`, key: [tool.key], when: 'Board', run: () => openBoardTool(tool.name) })),
			host.registerCommand({ id: 'Ink.Tool.Lasso', title: 'Pen: Lasso', key: ['L'], when: 'Board', run: () => openBoardTool('Lasso') }),
		];
		return () => {
			for (const cleanup of cleanupList) cleanup();
		};
	},
};
