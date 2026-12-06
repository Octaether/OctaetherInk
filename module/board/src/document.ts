// A document's pages behind a Board in pages: a PDF drawn by pdf.js (Mozilla's, loaded with the first PDF, its
// worker a file of the app), slides drawn by our own reader (pptx.ts). Each file is read once and kept while the
// app is open; pages are drawn as they come into view, at the screen's own sharpness.

import type { AssetResolver, PageBackground } from '@octaether/core-sdk';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { type Deck, readDeck, slideHtml } from './pptx';

type Loaded = { kind: 'Pdf'; pdf: PDFDocumentProxy; sizeList: { width: number; height: number }[] } | { kind: 'Slides'; deck: Deck; sizeList: { width: number; height: number }[] };

export const isPdf = (source: string): boolean => /\.pdf$/i.test(source.trim());
export const isSlides = (source: string): boolean => /\.pptx$/i.test(source.trim());

let pdfCode: Promise<typeof import('pdfjs-dist')> | undefined;

/** pdf.js, set up once: its worker is a file of the app (the page's rules allow workers only from the app). */
function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
	return (pdfCode ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([pdfjs, worker]) => {
		pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
		return pdfjs;
	}));
}

async function readPdfSize(pdf: PDFDocumentProxy): Promise<{ width: number; height: number }[]> {
	const list: { width: number; height: number }[] = [];
	for (let index = 1; index <= pdf.numPages; index++) {
		const viewport = (await pdf.getPage(index)).getViewport({ scale: 1 });
		list.push({ width: viewport.width, height: viewport.height });
	}
	return list;
}

/** What draws PDFs and slides behind Boards in pages, reading files as the note's pictures are found. */
export function documentBackground(asset: () => AssetResolver | undefined): PageBackground {
	const cache = new Map<string, Promise<Loaded | undefined>>();
	const taskMap = new WeakMap<HTMLElement, RenderTask>();

	const load = (source: string): Promise<Loaded | undefined> => {
		let loaded = cache.get(source);
		if (!loaded) {
			loaded = (async (): Promise<Loaded | undefined> => {
				const blob = await asset()?.blob?.(source);
				if (!blob) return undefined;
				const bytes = new Uint8Array(await blob.arrayBuffer());
				if (isPdf(source)) {
					const pdfjs = await loadPdfJs();
					const pdf = await pdfjs.getDocument({ data: bytes }).promise;
					return { kind: 'Pdf', pdf, sizeList: await readPdfSize(pdf) };
				}
				const deck = await readDeck(bytes);
				return { kind: 'Slides', deck, sizeList: deck.slidePathList.map(() => ({ width: deck.width, height: deck.height })) };
			})().catch(() => undefined);
			cache.set(source, loaded);
			// a file that wasn't there yet is looked for again next time
			void loaded.then((value) => value === undefined && cache.delete(source));
		}
		return loaded;
	};

	return {
		reads: (source) => isPdf(source) || isSlides(source),
		pageList: async (source) => (await load(source))?.sizeList,
		async draw(source, index, element, scale) {
			const loaded = await load(source);
			if (!loaded) return;
			element.querySelector('.oi-board-page-note')?.remove();
			if (loaded.kind === 'Slides') {
				element.innerHTML = await slideHtml(loaded.deck, index, scale);
				return;
			}
			const page = await loaded.pdf.getPage(index + 1);
			const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
			const viewport = page.getViewport({ scale: scale * ratio });
			taskMap.get(element)?.cancel();
			// drawn on a canvas of its own, put in place when done (the old one stays until then: nothing blinks)
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(viewport.width);
			canvas.height = Math.round(viewport.height);
			canvas.style.width = `${viewport.width / ratio}px`;
			canvas.style.height = `${viewport.height / ratio}px`;
			const task = page.render({ canvas, viewport });
			taskMap.set(element, task);
			try {
				await task.promise;
			} catch {
				return;
			}
			element.querySelector('canvas')?.remove();
			element.prepend(canvas);
		},
	};
}
