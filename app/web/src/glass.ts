// Glass over the wallpaper: the two things the stylesheet (layout.css, Backdrop) can't work out alone.
//
// Liquid: each glass part that floats on the wallpaper (the ribbon, the sidebar, the status bar, the
// view's buttons, the open pill tab) bends what is behind it near its edges, as the rounded rim of a lens does,
// and splits the colors a little where it bends most. A backdrop filter can bend only through an SVG
// filter (feDisplacementMap), which Chromium draws and Safari and Firefox don't: there the glass stays
// frosted. A side that rests on the window's edge or on another part doesn't bend, so a docked bar
// bends only along the side that faces the page. Never the page: it is tall and scrolls, and a lens
// over it would be redrawn on every frame of a scroll.
//
// The page's frost (outside a sheet) lies under the whole workspace, but under the tab row, which has
// its own: how tall that row is.

import { canBend } from './platform';

/** The parts that bend, as glass on the wallpaper. */
const lensSelectorList = [":root:not([data-oi-ribbon='Top']) .ribbon", '.sidebar', '.status-bar', '.view-mode', ":root[data-oi-tab='Pill'] .tab.active", '.oi-tool-row', '.oi-tool-option', '.oi-view-bar'];
const svgNamespace = 'http://www.w3.org/2000/svg';
/** A lens map is drawn at the part's own size: one stretched from smaller draws the bent edge in steps. */
const mapScale = 1;

let lensOn = false;
let pageTopOn = false;
/** How deep the glass looks, 0 to 1 (Glass.Depth): how far in its edge bends. */
let depth = 0.5;
let svg: SVGSVGElement | undefined;
let resizeObserver: ResizeObserver | undefined;
let mutationObserver: MutationObserver | undefined;
/** The update to come (a moment after the last change asked for one), or 0. */
let timer: ReturnType<typeof setTimeout> | 0 = 0;
let count = 0;
const filterMap = new Map<Element, { id: string; key: string }>();
/** Parts whose size is watched: all found, sized or not yet (one shown later, a sidebar opened, gets its lens then). */
const watchedSet = new Set<Element>();

/** Which sides of a part are free to bend (not on the window's edge or against another part). */
export interface FreeSide {
	left: boolean;
	top: boolean;
	right: boolean;
	bottom: boolean;
}

/**
 * How much a point near a free edge bends, 0 to 1, by how far in it is (0 at the edge, 1 at the band's
 * inner end): the slope of a rounded rim (a squircle), most at the very edge and soon none, so the middle
 * stays clear and the rim looks thick.
 */
export function bendOf(depth: number): number {
	if (depth <= 0) return 1;
	if (depth >= 1) return 0;
	const rest = 1 - depth;
	return Math.min(1, rest ** 3 / (1 - rest ** 4) ** 0.75 / 1.07);
}

/**
 * Where a point of a part looks, as a pull of -1 to 1 across and down: toward the middle near a free
 * edge (what is further in shows at the rim), none elsewhere. A rounded rectangle's distance to its
 * edge, the sides that are not free pushed far out, so they have no edge to bend at.
 */
export function lensVector(x: number, y: number, width: number, height: number, radius: number, band: number, free: FreeSide): [number, number] {
	const far = band * 4 + radius;
	const left = free.left ? 0 : -far;
	const right = free.right ? width : width + far;
	const top = free.top ? 0 : -far;
	const bottom = free.bottom ? height : height + far;
	const halfX = (right - left) / 2;
	const halfY = (bottom - top) / 2;
	const round = Math.max(0, Math.min(radius, halfX, halfY));
	const px = x - (left + right) / 2;
	const py = y - (top + bottom) / 2;
	const qx = Math.abs(px) - (halfX - round);
	const qy = Math.abs(py) - (halfY - round);
	let depth: number;
	let nx = 0;
	let ny = 0;
	if (qx > 0 && qy > 0) {
		const length = Math.hypot(qx, qy);
		depth = round - length;
		nx = (qx / length) * Math.sign(px);
		ny = (qy / length) * Math.sign(py);
	} else if (qx > qy) {
		depth = round - qx;
		nx = Math.sign(px);
	} else {
		depth = round - qy;
		ny = Math.sign(py);
	}
	if (depth < 0 || depth >= band) return [0, 0];
	const bend = bendOf(depth / band);
	// the outward way, turned in: what shows at the rim comes from further in
	return [-nx * bend, -ny * bend];
}

/** How wide the bending rim of a part this size is, in px: up to 52 at the deepest, never past near half of it across. */
export function bandOf(width: number, height: number, deep = 0.5): number {
	return Math.min(52 * deep, Math.min(width, height) * 0.45);
}

/** A part's lens map as a picture: red the pull across, green the pull down (128 none). Undefined where a canvas can't draw. */
function lensMapUrl(width: number, height: number, radius: number, band: number, free: FreeSide): string | undefined {
	const w = Math.max(2, Math.ceil(width * mapScale));
	const h = Math.max(2, Math.ceil(height * mapScale));
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const context = canvas.getContext('2d');
	if (!context) return undefined;
	const picture = context.createImageData(w, h);
	const data = picture.data;
	for (let row = 0; row < h; row++) {
		const y = ((row + 0.5) / h) * height;
		for (let column = 0; column < w; column++) {
			const [across, down] = lensVector(((column + 0.5) / w) * width, y, width, height, radius, band, free);
			const at = (row * w + column) * 4;
			data[at] = Math.round(128 + 127 * across);
			data[at + 1] = Math.round(128 + 127 * down);
			data[at + 2] = 128;
			data[at + 3] = 255;
		}
	}
	context.putImageData(picture, 0, 0);
	return canvas.toDataURL('image/png');
}

/**
 * The filter for a part: what is behind it moved by its map, three times a little apart (red least,
 * blue most), so the colors part where it bends most, as glass splits light at its rim.
 */
export function lensFilterMarkup(id: string, width: number, height: number, mapUrl: string, band: number): string {
	const w = Math.round(width);
	const h = Math.round(height);
	// the map's pull of ±0.5 moves a point by half the scale: up to 85% of the rim's width in
	const scale = band * 1.7;
	const channel = (name: string, at: number, row: string): string =>
		`<feDisplacementMap in="SourceGraphic" in2="map" scale="${(scale * at).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="${name}0"/>` +
		`<feColorMatrix in="${name}0" type="matrix" values="${row} 0 0 0 1 0" result="${name}"/>`;
	return (
		`<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
		`<feImage href="${mapUrl}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>` +
		channel('red', 0.94, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0') +
		channel('green', 1, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0') +
		channel('blue', 1.06, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0') +
		'<feBlend in="red" in2="green" mode="screen" result="redGreen"/>' +
		'<feBlend in="redGreen" in2="blue" mode="screen"/>' +
		'</filter>'
	);
}

/** Which sides of `rect` are free: not on the window's edge, and not against another part's side. */
function freeSideOf(rect: DOMRect, otherList: readonly DOMRect[]): FreeSide {
	const near = (a: number, b: number): boolean => Math.abs(a - b) < 1.5;
	const crossY = (other: DOMRect): boolean => other.bottom > rect.top + 1 && other.top < rect.bottom - 1;
	const crossX = (other: DOMRect): boolean => other.right > rect.left + 1 && other.left < rect.right - 1;
	return {
		left: !(rect.left < 1 || otherList.some((other) => crossY(other) && near(other.right, rect.left))),
		right: !(rect.right > innerWidth - 1 || otherList.some((other) => crossY(other) && near(other.left, rect.right))),
		top: !(rect.top < 1 || otherList.some((other) => crossX(other) && near(other.bottom, rect.top))),
		bottom: !(rect.bottom > innerHeight - 1 || otherList.some((other) => crossX(other) && near(other.top, rect.bottom))),
	};
}

/** A part's corner in px (a percentage of its shorter side; a pill's 999px kept to half of it). */
function radiusOf(element: Element, width: number, height: number): number {
	const text = getComputedStyle(element).borderTopLeftRadius;
	const value = Number.parseFloat(text) || 0;
	const px = text.endsWith('%') ? (Math.min(width, height) * value) / 100 : value;
	return Math.min(px, Math.min(width, height) / 2);
}

/** The page's frost starts below the tab row (one drawn in the page's color, Underline, is the page's own). */
function placePageFrost(): void {
	const workspace = document.querySelector<HTMLElement>('.workspace');
	if (!workspace) return;
	if (!pageTopOn) {
		workspace.style.removeProperty('--oi-glass-page-top');
		return;
	}
	const tabBar = document.getElementById('tabBar');
	const top = tabBar && tabBar.parentElement === workspace && document.documentElement.dataset.oiTab !== 'Underline' ? tabBar.offsetHeight : 0;
	workspace.style.setProperty('--oi-glass-page-top', `${top}px`);
}

/** Every glass part on the page now gets its lens, made again when its size or place changed; parts gone lose theirs. */
function update(): void {
	timer = 0;
	placePageFrost();
	if (!lensOn || !svg) return;
	const partList = [...new Set(lensSelectorList.flatMap((selector) => [...document.querySelectorAll(selector)]))];
	const partSet = new Set(partList);
	for (const [element, entry] of filterMap) {
		if (partSet.has(element) && element.isConnected) continue;
		svg.querySelector(`#${entry.id}`)?.remove();
		(element as HTMLElement).style.removeProperty('--oi-lens');
		filterMap.delete(element);
	}
	for (const element of watchedSet) {
		if (partSet.has(element) && element.isConnected) continue;
		resizeObserver?.unobserve(element);
		watchedSet.delete(element);
	}
	const rectList = partList.map((element) => element.getBoundingClientRect());
	let markup = '';
	partList.forEach((element, index) => {
		if (!watchedSet.has(element)) {
			watchedSet.add(element);
			resizeObserver?.observe(element);
		}
		const rect = rectList[index]!;
		if (rect.width < 4 || rect.height < 4) return;
		const free = freeSideOf(
			rect,
			rectList.filter((_, at) => at !== index && rectList[at]!.width > 0),
		);
		const radius = radiusOf(element, rect.width, rect.height);
		const band = bandOf(rect.width, rect.height, depth);
		const key = `${Math.round(rect.width)}x${Math.round(rect.height)} ${radius.toFixed(1)} ${band.toFixed(1)} ${+free.left}${+free.top}${+free.right}${+free.bottom}`;
		const entry = filterMap.get(element);
		if (entry?.key === key) return;
		// glass with no depth bends nothing: its frost and rim alone
		if (band < 2) {
			if (entry) {
				svg!.querySelector(`#${entry.id}`)?.remove();
				(element as HTMLElement).style.removeProperty('--oi-lens');
				filterMap.delete(element);
			}
			return;
		}
		const mapUrl = lensMapUrl(rect.width, rect.height, radius, band, free);
		if (!mapUrl) return;
		const id = entry?.id ?? `oi-lens-${++count}`;
		svg!.querySelector(`#${id}`)?.remove();
		markup += lensFilterMarkup(id, rect.width, rect.height, mapUrl, band);
		filterMap.set(element, { id, key });
		(element as HTMLElement).style.setProperty('--oi-lens', `url(#${id})`);
	});
	if (markup) svg.querySelector('defs')!.insertAdjacentHTML('beforeend', markup);
}

// a short timer, not an animation frame: an idle page may draw no frame for a while
const schedule = (): void => {
	if (!timer) timer = setTimeout(update, 40);
};

/** A change in the app's parts (a tab opened, the sidebar's list): not what is typed in a note. */
const onMutation = (recordList: MutationRecord[]): void => {
	// (of the page's own, only the Board's bar coming and going; its options change its size, which is watched)
	if (recordList.some((record) => (record.target === document.body ? [...record.addedNodes].some((node) => node instanceof Element && node.classList.contains('oi-tool-bar')) : !(record.target instanceof Element && record.target.closest('.view-content, .pane-note'))))) schedule();
};

/**
 * The glass's own work, on or off: `lens` bends the floating parts (where the browser can) as far in
 * as `depth` says, `pageTop` keeps the page's frost below the tab row.
 */
export function setGlass(next: { lens: boolean; pageTop: boolean; depth?: number }): void {
	const wantLens = next.lens && canBend();
	depth = Math.max(0, Math.min(1, next.depth ?? 0.5));
	const was = lensOn || pageTopOn;
	pageTopOn = next.pageTop;
	if (wantLens !== lensOn) {
		lensOn = wantLens;
		if (lensOn) {
			svg = document.createElementNS(svgNamespace, 'svg');
			svg.setAttribute('aria-hidden', 'true');
			svg.setAttribute('width', '0');
			svg.setAttribute('height', '0');
			svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
			svg.append(document.createElementNS(svgNamespace, 'defs'));
			document.body.append(svg);
		} else {
			for (const element of filterMap.keys()) (element as HTMLElement).style.removeProperty('--oi-lens');
			filterMap.clear();
			for (const element of watchedSet) resizeObserver?.unobserve(element);
			watchedSet.clear();
			svg?.remove();
			svg = undefined;
		}
	}
	const now = lensOn || pageTopOn;
	if (now && !was) {
		resizeObserver = new ResizeObserver(schedule);
		const tabBar = document.getElementById('tabBar');
		if (tabBar) resizeObserver.observe(tabBar);
		// parts come and go (a tab opened or made the active one, the sidebar shown, the layout changed)
		mutationObserver = new MutationObserver(onMutation);
		mutationObserver.observe(document.getElementById('app') ?? document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
		mutationObserver.observe(document.body, { childList: true });
		addEventListener('resize', schedule);
	} else if (!now && was) {
		resizeObserver?.disconnect();
		mutationObserver?.disconnect();
		resizeObserver = undefined;
		mutationObserver = undefined;
		removeEventListener('resize', schedule);
		if (timer) clearTimeout(timer);
		timer = 0;
		placePageFrost();
		return;
	}
	if (now) schedule();
}
