// A Board in pages (`Paper: Page`): sheets one under another, as a PDF viewer shows them. Its blocks sit on a page
// (`Page: 2`, from 1) at X and Y in px (96 to the inch) from the page's top left, and scale with the page, so ink on a
// slide stays on its words at any width. The pages are blank (`Page: A4` or `Letter`, `PageCount`, `Lines`), or a
// document's (`Background: Lecture 3.pdf`), drawn by whatever reads that kind of file (Ink reads PDFs and slides; a
// picture is drawn here). `Roll: True` joins them into one that gets longer as you write.
//
//   Board {Paper: Page, Background: Lecture 3.pdf}:
//   	Ink {Page: 2, X: 120, Y: 300}:
//   		Pen Red 2: 0 0, 40 2
//
// Paper is as wide as a document's column, about, so what is on it is as big as anywhere; a slide's text is larger.
// A page's own px are `scale` CSS px each (its column's width over the page's; a note's is zoomed, page-view.ts); blocks on it are scaled with
// a transform from their top left, `Rotate` and `Scale` around their centre.

import { type AssetResolver, type ChildFrame, type LayoutContext, type PageBackground, type ResolvedBlock, escapeHtml, installStyle, isWebSource, layoutResetEvent, t } from '@octaether/core-sdk';
import { type DrawnArrow, keepArrow, paperLineList, paperOf, placeItem } from './board';
import { dropPageInfo, keepPageInfo } from './page-list';
import { closePageView, pageZoom, showPageView } from './page-view';
import { patternStyle } from './pattern';
import { type PageSize, addPage, backgroundOf, blankSizeOf, isRoll, pageEm, pageGap, pageOf, paperSize, pointPx, setBoard, sheetListOf, toPagePx } from './paper';

/** A picture as the page behind the ink (a template of your own): as wide as an A4 page, or the `Page` you give it. */
export const isPicture = (source: string): boolean => /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(source);

/** Draws pictures as pages, from the vault or an address; every other file is `other`'s. */
export function withPicture(other: PageBackground | undefined, asset: AssetResolver | undefined): PageBackground {
	const read = async (source: string): Promise<HTMLImageElement | undefined> => {
		const url = isWebSource(source) ? source : await asset?.url(source);
		if (!url) return undefined;
		const image = new Image();
		image.src = url;
		await image.decode();
		return image;
	};
	return {
		reads: (source) => isPicture(source) || other?.reads(source) === true,
		async pageList(source) {
			if (!isPicture(source)) return other?.pageList(source);
			const image = await read(source);
			if (!image?.naturalWidth) return undefined;
			const width = paperSize.A4!.width / pointPx;
			return [{ width, height: (width * image.naturalHeight) / image.naturalWidth }];
		},
		async draw(source, index, element, scale) {
			if (!isPicture(source)) return other?.draw(source, index, element, scale);
			const image = await read(source);
			if (!image) return;
			image.className = 'oi-board-page-picture';
			image.alt = '';
			element.replaceChildren(image);
		},
	};
}

// a document's pages, read once per file
const sizeCache = new Map<string, Promise<readonly PageSize[] | undefined>>();
const sizeKnown = new Map<string, readonly PageSize[] | undefined>();

function documentSizeList(source: string, background: PageBackground): readonly PageSize[] | undefined | 'Loading' {
	if (sizeKnown.has(source)) return sizeKnown.get(source);
	if (!sizeCache.has(source)) {
		sizeCache.set(
			source,
			background.pageList(source).then(
				(points) => {
					const list = points?.map(toPagePx);
					sizeKnown.set(source, list);
					return list;
				},
				() => {
					sizeKnown.set(source, undefined);
					return undefined;
				},
			),
		);
	}
	return 'Loading';
}

const drawTimerMap = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const drawObserverMap = new WeakMap<HTMLElement, IntersectionObserver>();

/**
 * Lays out a Board in pages: the pages (in a layer under the blocks), every block on its page at its scale, the
 * area as tall as the pages. `relayout` runs it again once a document's pages are known.
 */
export function layoutPages(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], background: PageBackground, context: LayoutContext, relayout: () => void): void {
	const property = container.property;
	area.dataset.oiPaper = 'Page';
	installStyle('board-pattern', patternStyle);
	const source = backgroundOf(property);
	let fileList: readonly PageSize[] = [];
	let problem = '';
	if (source) {
		if (!background.reads(source)) problem = t('This kind of file can’t be shown as pages');
		else {
			const known = documentSizeList(source, background);
			if (known === 'Loading') {
				void sizeCache.get(source)!.then(() => area.isConnected && relayout());
				problem = t('Loading pages');
			} else if (!known || known.length === 0) problem = t('Couldn’t read {name}', { name: source });
			// a picture stretched over the page size asked for, else a file's pages as they are
			else fileList = isPicture(source) && property.has('Page') ? [blankSizeOf(property)] : known;
		}
	}
	area.style.fontSize = `${pageEm(Math.max(...(fileList.length > 0 ? fileList : [blankSizeOf(property)]).map((size) => size.width)))}px`;
	// (a block's height is in the page's px: its scale is a transform)
	const roll = isRoll(property);
	const bottom = roll ? Math.max(0, ...childList.map((child) => (pageOf(child.property) - 1) * blankSizeOf(property).height + (Number(child.property.get('Y') ?? 0) || 0) + child.element.offsetHeight)) : 0;
	const sheetList = sheetListOf(property, childList, fileList, bottom);
	const sizeList = sheetList.map((sheet) => sheet.size);
	// as wide as the column the text has (the page's own margins around it are not paper)
	const parent = area.parentElement;
	const around = parent ? getComputedStyle(parent) : undefined;
	const available = (parent ? parent.clientWidth - (Number.parseFloat(around!.paddingLeft) || 0) - (Number.parseFloat(around!.paddingRight) || 0) : 0) || 600;
	const widest = Math.max(...sizeList.map((size) => size.width));
	const root = area.classList.contains('oi-note');
	// (a note's one page sideways among upright ones goes past the column: there is room around it, and the others stay as big)
	const usual = fileList.length > 0 ? fileList[0]! : blankSizeOf(property);
	const scale = root ? (available / usual.width) * pageZoom(context.note) : available / widest;
	// the pages, in a layer of their own under the blocks (the host leaves what isn't a block's frame alone)
	let layer = area.querySelector<HTMLElement>(':scope > .oi-board-pages');
	if (!layer) {
		layer = document.createElement('div');
		layer.className = 'oi-board-pages';
		layer.setAttribute('aria-hidden', 'true');
		// after the blocks (the host keeps those in order from the first); it lies under them
		area.append(layer);
		// the note isn't in pages any more
		area.addEventListener(layoutResetEvent, () => clearPages(area), { once: true });
	}
	const lines = property.get('Lines');
	const paper = paperOf(property, context);
	const placeList: { top: number; left: number; width: number; height: number }[] = [];
	let top = 0;
	for (const size of sizeList) {
		const width = size.width * scale;
		const height = size.height * scale;
		placeList.push({ top, left: (available - width) / 2, width, height });
		top += height + (roll ? 0 : pageGap);
	}
	const totalHeight = Math.max(0, roll ? top : top - pageGap);
	while (layer.children.length > sizeList.length) layer.lastElementChild!.remove();
	placeList.forEach((place, index) => {
		let page = layer.children[index] as HTMLElement | undefined;
		if (!page) {
			page = document.createElement('div');
			page.className = 'oi-board-page';
			layer.append(page);
		}
		page.dataset.page = String(index + 1);
		Object.assign(page.style, { top: `${place.top}px`, left: `${place.left}px`, width: `${place.width}px`, height: `${place.height}px` });
		page.dataset.oiScale = String(scale);
		page.style.setProperty('--oi-board-line-gap', `${((paper.gap ?? 30) * scale).toFixed(2)}px`);
		if (paper.gap) page.style.setProperty('--oi-board-grid-step', `${(paper.gap * scale).toFixed(2)}px`);
		else page.style.removeProperty('--oi-board-grid-step');
		if (paper.color) page.style.setProperty('--oi-board-rule', paper.color);
		else page.style.removeProperty('--oi-board-rule');
		if (paper.paper) page.style.setProperty('--oi-board-paper-color', paper.paper);
		else page.style.removeProperty('--oi-board-paper-color');
		const drawn = sheetList[index]!.index;
		const drawKey = drawn === undefined ? undefined : `${drawn}|${scale.toFixed(4)}|${source}`;
		page.toggleAttribute('data-oi-document', drawKey !== undefined);
		if (drawKey === undefined && typeof lines === 'string' && paperLineList.includes(lines)) page.dataset.oiLines = lines;
		else delete page.dataset.oiLines;
		if (drawKey === undefined) {
			if (page.childElementCount > 0) page.replaceChildren();
			delete page.dataset.oiDrawn;
			delete page.dataset.oiWant;
		} else page.dataset.oiWant = drawKey;
	});
	// a roll is one sheet: its paper is drawn once, behind all of its pages
	layer.toggleAttribute('data-oi-roll', roll);
	const first = layer.firstElementChild as HTMLElement;
	if (roll) {
		const sheet = document.createElement('div');
		sheet.className = 'oi-board-page';
		Object.assign(sheet.style, { left: '0', top: '0', width: `${placeList[0]!.width}px`, height: `${totalHeight}px` });
		if (typeof lines === 'string' && paperLineList.includes(lines)) sheet.dataset.oiLines = lines;
		first.replaceChildren(sheet);
	}
	// a file's pages are paper: ink on them keeps its colors on white paper in dark mode (Ink's own CSS)
	area.toggleAttribute('data-oi-document', fileList.length > 0);
	if (problem) first.innerHTML = `<span class="oi-board-page-note">${escapeHtml(problem)}</span>`;
	// one more page, where it goes: under the last one
	let add = area.querySelector<HTMLButtonElement>(':scope > .oi-board-page-add');
	if (context.readOnly || problem) add?.remove();
	else {
		if (!add) {
			add = document.createElement('button');
			add.type = 'button';
			add.className = 'oi-board-page-add';
			add.dataset.oiInteractive = '';
			add.dataset.oiToolUi = '';
			area.append(add);
		}
		add.textContent = '+';
		add.title = t('Add page');
		add.setAttribute('aria-label', add.title);
		add.style.top = `${totalHeight + pageGap}px`;
		const count = sheetList.length;
		const key = container.key === '' ? null : container.key;
		add.onclick = () => setBoard(context.note, key, addPage(property, count));
	}
	// a document's pages are drawn as they come into view (a 300-page PDF draws only what is seen)
	if (source && fileList.length > 0) {
		const drawPage = (page: HTMLElement, late = false): void => {
			const want = page.dataset.oiWant;
			if (!want || page.dataset.oiDrawn === want) return;
			// the same page at another size: stretched until the size stays
			const [from, to] = [page.dataset.oiDrawn, want].map((text) => /^(\d+)\|([\d.]+)\|(.*)$/.exec(text ?? ''));
			if (!late && from && to && from[1] === to[1] && from[3] === to[3]) {
				for (const child of page.children as HTMLCollectionOf<HTMLElement>) Object.assign(child.style, { transformOrigin: '0 0', scale: String(Number(to[2]) / Number(from[2])) });
				clearTimeout(drawTimerMap.get(page));
				drawTimerMap.set(page, setTimeout(() => page.isConnected && drawPage(page, true), 250));
				return;
			}
			page.dataset.oiDrawn = want;
			void background.draw(to![3]!, Number(to![1]), page, Number(to![2]) * pointPx).catch(() => {
				delete page.dataset.oiDrawn;
			});
		};
		let observer = drawObserverMap.get(area);
		if (!observer && typeof IntersectionObserver === 'function') {
			observer = new IntersectionObserver(
				(entryList) => {
					for (const entry of entryList) if (entry.isIntersecting) drawPage(entry.target as HTMLElement);
				},
				{ rootMargin: '600px 0px' },
			);
			drawObserverMap.set(area, observer);
		}
		if (observer) {
			observer.disconnect();
			for (const page of layer.children) observer.observe(page);
		} else for (const page of layer.children as HTMLCollectionOf<HTMLElement>) drawPage(page);
	}
	// the blocks: on their page, at their X and Y, scaled with the page
	const emPx = Number.parseFloat(getComputedStyle(area).fontSize) || 16;
	const arrowList: DrawnArrow[] = [];
	placeList.forEach((place, index) => {
		const onPage = childList.filter((child) => Math.min(placeList.length, pageOf(child.property)) === index + 1);
		if (onPage.length === 0) return;
		for (const { element } of onPage) {
			element.dataset.oiPageScale = String(scale);
			element.style.rotate = '';
			element.style.scale = '';
			element.style.transformOrigin = '0 0';
			element.style.transform = `scale(${scale})`;
		}
		const drawn = placeItem(
			onPage,
			{
				emPx,
				step: scale,
				put: (element, x, y) => {
					element.style.left = `${place.left + x * scale}px`;
					element.style.top = `${place.top + y * scale}px`;
				},
				turn: (element, { rotate, scale: own }) => {
					if (!rotate && own === 1) return;
					const halfX = element.offsetWidth / 2;
					const halfY = element.offsetHeight / 2;
					element.style.transform = `scale(${scale}) translate(${halfX}px, ${halfY}px) rotate(${rotate}deg) scale(${own}) translate(${-halfX}px, ${-halfY}px)`;
				},
				measure: () => {
					const rect = area.getBoundingClientRect();
					const left = rect.left + place.left;
					const top = rect.top + place.top;
					return { toArea: (point) => ({ x: (point.x - left) / scale, y: (point.y - top) / scale }), toScreen: (point) => ({ x: left + point.x * scale, y: top + point.y * scale }) };
				},
			},
			context,
		);
		arrowList.push(...drawn.arrowList.map((arrow) => ({ ...arrow, page: index + 1 })));
	});
	keepArrow(area, arrowList, emPx);
	area.style.width = `${available}px`;
	area.style.height = `${totalHeight + (add?.isConnected ? pageGap + 40 : 0)}px`;
	area.dataset.oiShiftX = '0';
	area.dataset.oiShiftY = '0';
	keepPageInfo(area, { note: context.note, key: container.key === '' ? null : container.key, sheetList, placeList, source, fileCount: fileList.length, background, readOnly: context.readOnly === true });
	if (root) showPageView(area, { note: context.note, column: available, paper: usual.width * scale, width: widest * scale, scale, readOnly: context.readOnly === true, layout: relayout });
}

/** Takes the pages away from an area that isn't in pages any more; its blocks lose their page's scale. */
export function clearPages(area: HTMLElement): void {
	drawObserverMap.get(area)?.disconnect();
	drawObserverMap.delete(area);
	dropPageInfo(area);
	closePageView(area);
	for (const element of area.querySelectorAll(':scope > .oi-board-pages, :scope > .oi-board-page-add')) element.remove();
	area.removeAttribute('data-oi-document');
	area.style.fontSize = '';
	for (const element of area.children) {
		if (!(element instanceof HTMLElement) || element.dataset.oiPageScale === undefined) continue;
		element.style.transform = '';
		element.style.transformOrigin = '';
		delete element.dataset.oiPageScale;
	}
}

export const pageStyle = `
.oi-board-area[data-oi-paper="Page"] { margin: 0.4em 0 0; }
.oi-board-area[data-oi-paper="Page"] > .oi-frame { z-index: 1; max-width: none; }
.oi-board-pages { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
.oi-board-page { position: absolute; overflow: hidden; box-shadow: 0 0 0 1px var(--oi-color-border); background-color: var(--oi-board-paper-color, var(--oi-board-paper)); }
/* a roll: one sheet behind its pages, which show nothing of their own */
.oi-board-pages[data-oi-roll] > .oi-board-page { overflow: visible; box-shadow: none; background: none; }
.oi-board-page[data-oi-document] { background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12), 0 2px 10px rgb(0 0 0 / 0.08); }
.oi-board-page-picture { position: absolute; inset: 0; width: 100%; height: 100%; }
.oi-board-page-add { position: absolute; left: 50%; transform: translateX(-50%); width: 36px; height: 36px; padding: 0 0 2px; border: 1px solid var(--oi-color-border); border-radius: 50%; corner-shape: round; background: var(--oi-color-background); color: var(--oi-color-text-muted); font: 20px/1 var(--oi-font-body); cursor: pointer; }
.oi-board-page-add:hover { color: var(--oi-color-accent); border-color: var(--oi-color-accent); }
/* under a Board of pages in a document: there when it is pointed at, or in use */
.oi-frame > .oi-board-area > .oi-board-page-add { opacity: 0; transition: opacity 0.12s; }
.oi-frame:hover > .oi-board-area > .oi-board-page-add, .oi-frame > .oi-board-area[data-oi-open] > .oi-board-page-add, .oi-frame > .oi-board-area > .oi-board-page-add:focus-visible { opacity: 1; }
@media (hover: none) { .oi-frame > .oi-board-area > .oi-board-page-add { opacity: 1; } }
.oi-board-page > canvas, .oi-board-page > .oi-board-slide { position: absolute; left: 0; top: 0; }
.oi-board-page[data-oi-lines="Lined"] { background-image: repeating-linear-gradient(to bottom, transparent 0 calc(var(--oi-board-line-gap) - 1px), var(--oi-board-rule) calc(var(--oi-board-line-gap) - 1px) var(--oi-board-line-gap)); }
.oi-board-page[data-oi-lines="Grid"] { background-image: linear-gradient(to bottom, var(--oi-board-rule) 1px, transparent 1px), linear-gradient(to right, var(--oi-board-rule) 1px, transparent 1px); background-size: var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)) var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)); }
.oi-board-page[data-oi-lines="Dotted"] { background-image: radial-gradient(circle, var(--oi-board-rule) 1.2px, transparent 1.5px); background-size: var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)) var(--oi-board-grid-step, calc(var(--oi-board-line-gap) / 1.6)); }
.oi-board-page-note { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); color: var(--oi-color-text-muted); font: 13px/1.4 var(--oi-font-body); text-align: center; max-width: 80%; }
[data-oi-mode="Dark"] .oi-board-page[data-oi-document] { box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14); }
`;
