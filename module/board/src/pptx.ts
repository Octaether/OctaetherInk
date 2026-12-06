// Slides from a PowerPoint file (.pptx), drawn without PowerPoint: a .pptx is a zip of XML parts (DrawingML), read
// with the browser's own XML parser and drawn as HTML, a slide at a time, as big as asked. What it draws: the
// slide's background (or its layout's, or its master's), the layout's and master's own shapes under the slide's,
// shapes with their fill, line, and geometry (preset shapes and custom paths), text with its sizes, colors, fonts,
// bullets, and alignment (inherited from the placeholder it fills, the layout, the master, and the theme), pictures
// (cropped), groups, and tables. Charts, SmartArt, and video show as their picture where the file keeps one.
// Lengths in the file are EMU: 12700 to a point.

import { type ZipEntry, entryBytes, entryText, readZip } from '@octaether/core-sdk/zip';

const emuPerPoint = 12700;

export interface Deck {
	/** The slide's size in points. */
	width: number;
	height: number;
	/** Each slide's part (`ppt/slides/slide1.xml`), in the order shown. */
	slidePathList: string[];
	entryMap: Map<string, ZipEntry>;
	/** Parts read so far, by path. */
	xmlCache: Map<string, Promise<Document | undefined>>;
	/** Pictures as blob URLs, by path. */
	mediaCache: Map<string, Promise<string | undefined>>;
}

// ---------------------------------------------------------------- reading the parts

const parser = (): DOMParser => new DOMParser();

function xmlOf(deck: Deck, path: string): Promise<Document | undefined> {
	let cached = deck.xmlCache.get(path);
	if (!cached) {
		const entry = deck.entryMap.get(path);
		cached = entry
			? entryText(entry).then(
					(text) => parser().parseFromString(text, 'application/xml'),
					() => undefined,
				)
			: Promise.resolve(undefined);
		deck.xmlCache.set(path, cached);
	}
	return cached;
}

/** A part's folder joined with a relative target (`../slideLayouts/slideLayout2.xml`). */
export function joinTarget(from: string, target: string): string {
	if (target.startsWith('/')) return target.slice(1);
	const partList = from.split('/').slice(0, -1);
	for (const part of target.split('/')) {
		if (part === '..') partList.pop();
		else if (part !== '.') partList.push(part);
	}
	return partList.join('/');
}

const relsPath = (path: string): string => {
	const at = path.lastIndexOf('/');
	return `${path.slice(0, at)}/_rels/${path.slice(at + 1)}.rels`;
};

/** A part's relationships: id → { target path, type }. */
async function relsOf(deck: Deck, path: string): Promise<Map<string, { target: string; type: string; external: boolean }>> {
	const map = new Map<string, { target: string; type: string; external: boolean }>();
	const xml = await xmlOf(deck, relsPath(path));
	if (!xml) return map;
	for (const element of descendantList(xml.documentElement, 'Relationship')) {
		const external = element.getAttribute('TargetMode') === 'External';
		const target = element.getAttribute('Target') ?? '';
		map.set(element.getAttribute('Id') ?? '', { target: external ? target : joinTarget(path, target), type: element.getAttribute('Type') ?? '', external });
	}
	return map;
}

/** An element's name without its prefix (`p:sp` → `sp`), whether the XML parser kept the prefix or not. */
const local = (element: Element): string => {
	const name = element.localName;
	const colon = name.indexOf(':');
	return colon < 0 ? name : name.slice(colon + 1);
};
// child elements by local name, whatever their prefix
const kid = (element: Element | null | undefined, name: string): Element | undefined => {
	if (!element) return undefined;
	for (const child of element.children) if (local(child) === name) return child;
	return undefined;
};
const kidList = (element: Element | null | undefined, name: string): Element[] => (element ? [...element.children].filter((child) => local(child) === name) : []);
/** Every element under one with a local name, in document order. */
const descendantList = (element: Element | undefined, name: string): Element[] => (element ? [...element.getElementsByTagName('*')].filter((child) => local(child) === name) : []);
const path = (element: Element | null | undefined, ...nameList: string[]): Element | undefined => {
	let at = element ?? undefined;
	for (const name of nameList) at = kid(at, name);
	return at;
};
const attribute = (element: Element | undefined, name: string): string | undefined => element?.getAttribute(name) ?? undefined;
const numberAttribute = (element: Element | undefined, name: string): number | undefined => {
	const value = attribute(element, name);
	return value === undefined || value === '' ? undefined : Number(value);
};

/** A relationship attribute (`r:id`, `r:embed`), however the XML parser keeps its prefix. */
function relationOf(element: Element, name: string): string | undefined {
	for (const item of element.attributes) if (item.name === `r:${name}` || (item.localName === name && item.namespaceURI?.endsWith('/relationships'))) return item.value;
	return undefined;
}

/** Reads a .pptx's slide size and slides; throws when it isn't one. */
export async function readDeck(bytes: Uint8Array): Promise<Deck> {
	const entryMap = new Map(readZip(bytes).map((entry) => [entry.name, entry]));
	const deck: Deck = { width: 720, height: 540, slidePathList: [], entryMap, xmlCache: new Map(), mediaCache: new Map() };
	const presentation = await xmlOf(deck, 'ppt/presentation.xml');
	if (!presentation) throw new Error('not a PowerPoint file');
	const root = presentation.documentElement;
	const size = kid(root, 'sldSz');
	deck.width = (numberAttribute(size, 'cx') ?? 9144000) / emuPerPoint;
	deck.height = (numberAttribute(size, 'cy') ?? 6858000) / emuPerPoint;
	const rels = await relsOf(deck, 'ppt/presentation.xml');
	// the slides' relationships, read from the text (an element has both `id` and `r:id`, which some XML readers mix up)
	const text = await entryText(entryMap.get('ppt/presentation.xml')!);
	const list = text.slice(text.indexOf('sldIdLst')).match(/<(?:\w+:)?sldId\b[^>]*>/g) ?? [];
	for (const tag of list) {
		const id = /\br:id="([^"]+)"/.exec(tag)?.[1] ?? '';
		const target = rels.get(id)?.target;
		if (target && entryMap.has(target)) deck.slidePathList.push(target);
	}
	return deck;
}

// ---------------------------------------------------------------- colors

interface Theme {
	colorMap: Map<string, string>;
	majorFont: string;
	minorFont: string;
}

function hexToRgb(hex: string): [number, number, number] {
	const value = Number.parseInt(hex.padStart(6, '0').slice(0, 6), 16);
	return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
	const red = r / 255;
	const green = g / 255;
	const blue = b / 255;
	const max = Math.max(red, green, blue);
	const min = Math.min(red, green, blue);
	const light = (max + min) / 2;
	if (max === min) return [0, 0, light];
	const delta = max - min;
	const saturation = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
	const hue = max === red ? (green - blue) / delta + (green < blue ? 6 : 0) : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4;
	return [hue / 6, saturation, light];
}

function hslToRgb([hue, saturation, light]: [number, number, number]): [number, number, number] {
	if (saturation === 0) return [light * 255, light * 255, light * 255];
	const q = light < 0.5 ? light * (1 + saturation) : light + saturation - light * saturation;
	const p = 2 * light - q;
	const channel = (t: number): number => {
		const at = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
		if (at < 1 / 6) return p + (q - p) * 6 * at;
		if (at < 1 / 2) return q;
		if (at < 2 / 3) return p + (q - p) * (2 / 3 - at) * 6;
		return p;
	};
	return [channel(hue + 1 / 3) * 255, channel(hue) * 255, channel(hue - 1 / 3) * 255];
}

const presetColor: Readonly<Record<string, string>> = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080' };

/** A color element's parent (`a:solidFill`, a `fillRef`) → CSS, its tints and shades applied; `fallback` for a placeholder's `phClr`. */
function colorOf(holder: Element | undefined, theme: Theme, fallback?: string): string | undefined {
	if (!holder) return undefined;
	const element = [...holder.children].find((child) => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'].includes(local(child)));
	if (!element) return undefined;
	let hex: string | undefined;
	if (local(element) === 'srgbClr') hex = attribute(element, 'val');
	else if (local(element) === 'sysClr') hex = attribute(element, 'lastClr') ?? (attribute(element, 'val') === 'window' ? 'FFFFFF' : '000000');
	else if (local(element) === 'prstClr') hex = presetColor[attribute(element, 'val') ?? ''];
	else if (local(element) === 'schemeClr') {
		const name = attribute(element, 'val') ?? '';
		hex = name === 'phClr' ? fallback?.replace('#', '') : theme.colorMap.get(name);
	} else if (local(element) === 'scrgbClr') {
		const part = (name: string): string => Math.round(((numberAttribute(element, name) ?? 0) / 100000) * 255).toString(16).padStart(2, '0');
		hex = part('r') + part('g') + part('b');
	}
	if (!hex) return undefined;
	let rgb = hexToRgb(hex);
	let alpha = 1;
	for (const change of element.children) {
		const value = (numberAttribute(change, 'val') ?? 0) / 100000;
		if (local(change) === 'lumMod' || local(change) === 'lumOff') {
			const hsl = rgbToHsl(rgb);
			hsl[2] = local(change) === 'lumMod' ? hsl[2] * value : hsl[2] + value;
			hsl[2] = Math.max(0, Math.min(1, hsl[2]));
			rgb = hslToRgb(hsl);
		} else if (local(change) === 'tint') rgb = rgb.map((channel) => channel + (255 - channel) * (1 - value)) as [number, number, number];
		else if (local(change) === 'shade') rgb = rgb.map((channel) => channel * value) as [number, number, number];
		else if (local(change) === 'alpha') alpha = value;
	}
	const [r, g, b] = rgb.map((channel) => Math.round(Math.max(0, Math.min(255, channel))));
	return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})` : `#${[r, g, b].map((channel) => channel!.toString(16).padStart(2, '0')).join('')}`;
}

/** A fill (`spPr`, `bgPr`, `tcPr`) → CSS background; undefined when it has none of its own, 'none' for no fill. */
async function fillOf(holder: Element | undefined, theme: Theme, deck: Deck, relPath: string): Promise<string | undefined> {
	if (!holder) return undefined;
	if (kid(holder, 'noFill')) return 'none';
	const solid = kid(holder, 'solidFill');
	if (solid) return colorOf(solid, theme);
	const gradient = kid(holder, 'gradFill');
	if (gradient) {
		const stopList = kidList(kid(gradient, 'gsLst'), 'gs').map((stop) => `${colorOf(stop, theme) ?? '#fff'} ${(numberAttribute(stop, 'pos') ?? 0) / 1000}%`);
		const angle = (numberAttribute(kid(gradient, 'lin'), 'ang') ?? 0) / 60000;
		return stopList.length > 0 ? `linear-gradient(${angle + 90}deg, ${stopList.join(', ')})` : undefined;
	}
	const picture = kid(holder, 'blipFill');
	if (picture) {
		const url = await mediaUrlOf(deck, relPath, picture);
		return url ? `center / cover no-repeat url("${url}")` : undefined;
	}
	const pattern = kid(holder, 'pattFill');
	if (pattern) return colorOf(kid(pattern, 'fgClr'), theme);
	return undefined;
}

async function mediaUrlOf(deck: Deck, relPath: string, blipFill: Element): Promise<string | undefined> {
	const blip = kid(blipFill, 'blip');
	const id = blip && relationOf(blip, 'embed');
	if (!id) return undefined;
	const target = (await relsOf(deck, relPath)).get(id);
	if (!target || target.external) return target?.target;
	let cached = deck.mediaCache.get(target.target);
	if (!cached) {
		const entry = deck.entryMap.get(target.target);
		const extension = target.target.split('.').pop()?.toLowerCase() ?? '';
		const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' }[extension];
		cached = entry && type ? entryBytes(entry).then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type }))) : Promise.resolve(undefined);
		deck.mediaCache.set(target.target, cached);
	}
	return cached;
}

async function themeOf(deck: Deck, masterPath: string, master: Document): Promise<Theme> {
	const colorMap = new Map<string, string>();
	let majorFont = 'Calibri Light';
	let minorFont = 'Calibri';
	const themeTarget = [...(await relsOf(deck, masterPath)).values()].find((rel) => rel.type.endsWith('/theme'))?.target;
	const theme = themeTarget ? await xmlOf(deck, themeTarget) : undefined;
	const elements = theme?.documentElement;
	const scheme = path(elements, 'themeElements', 'clrScheme');
	const raw = new Map<string, string>();
	for (const child of scheme?.children ?? []) {
		const color = child.firstElementChild;
		const hex = color && local(color) === 'srgbClr' ? attribute(color, 'val') : color && local(color) === 'sysClr' ? attribute(color, 'lastClr') : undefined;
		if (hex) raw.set(local(child), hex);
	}
	for (const [name, hex] of raw) colorMap.set(name, hex);
	// the master's map: bg1 → lt1, tx1 → dk1, …
	const map = kid(master.documentElement, 'clrMap');
	for (const name of ['bg1', 'tx1', 'bg2', 'tx2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']) {
		const to = attribute(map, name) ?? { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }[name] ?? name;
		const hex = raw.get(to);
		if (hex) colorMap.set(name, hex);
	}
	const fontScheme = path(elements, 'themeElements', 'fontScheme');
	majorFont = attribute(path(fontScheme, 'majorFont', 'latin'), 'typeface') ?? majorFont;
	minorFont = attribute(path(fontScheme, 'minorFont', 'latin'), 'typeface') ?? minorFont;
	return { colorMap, majorFont, minorFont };
}

// ---------------------------------------------------------------- drawing a slide

interface Place {
	x: number;
	y: number;
	width: number;
	height: number;
	rotate: number;
	flipX: boolean;
	flipY: boolean;
}

/** Group transforms: a child's EMU → the slide's. */
type MapEmu = (x: number, y: number, width: number, height: number) => { x: number; y: number; width: number; height: number };
const noMap: MapEmu = (x, y, width, height) => ({ x, y, width, height });

function placeOf(xfrm: Element | undefined, map: MapEmu): Place | undefined {
	const off = kid(xfrm, 'off');
	const ext = kid(xfrm, 'ext');
	if (!off || !ext) return undefined;
	const box = map(numberAttribute(off, 'x') ?? 0, numberAttribute(off, 'y') ?? 0, numberAttribute(ext, 'cx') ?? 0, numberAttribute(ext, 'cy') ?? 0);
	return { ...box, rotate: (numberAttribute(xfrm, 'rot') ?? 0) / 60000, flipX: attribute(xfrm, 'flipH') === '1', flipY: attribute(xfrm, 'flipV') === '1' };
}

interface Part {
	path: string;
	xml: Document;
}

/** What a slide's shape inherits: its placeholder on the layout and the master, the master's text styles. */
interface Context {
	deck: Deck;
	theme: Theme;
	scale: number;
	master: Part;
	layout: Part | undefined;
	/** The part whose relationships pictures are found through (the slide, the layout, or the master). */
	relPath: string;
}

const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);

/** A placeholder's type and index (`p:nvPr/p:ph`). */
function placeholderOf(shape: Element): { type: string; index: string | undefined } | undefined {
	const holder = [...shape.children].find((child) => local(child).startsWith('nv'));
	const ph = path(holder, 'nvPr', 'ph');
	if (!ph) return undefined;
	return { type: attribute(ph, 'type') ?? 'body', index: attribute(ph, 'idx') };
}

/** The shape on a layout or master that a placeholder fills: the same index, else the same type. */
function matchingPlaceholder(part: Part | undefined, want: { type: string; index: string | undefined }): Element | undefined {
	if (!part) return undefined;
	const tree = path(part.xml.documentElement, 'cSld', 'spTree');
	const shapeList = descendantList(tree, 'sp');
	const sameType = (type: string): boolean => type === want.type || (want.type === 'ctrTitle' && type === 'title') || (want.type === 'subTitle' && type === 'body') || (want.type === 'obj' && type === 'body');
	if (want.index !== undefined) {
		const byIndex = shapeList.find((shape) => placeholderOf(shape)?.index === want.index);
		if (byIndex) return byIndex;
	}
	return shapeList.find((shape) => {
		const ph = placeholderOf(shape);
		return ph !== undefined && sameType(ph.type);
	});
}

/** The master's text style a placeholder type takes. */
function masterStyleOf(context: Context, type: string | undefined): Element | undefined {
	const styles = kid(context.master.xml.documentElement, 'txStyles');
	if (type === 'title' || type === 'ctrTitle') return kid(styles, 'titleStyle');
	if (type === undefined) return kid(styles, 'otherStyle');
	return kid(styles, 'bodyStyle');
}

const fontOf = (typeface: string | undefined, theme: Theme): string | undefined => {
	if (!typeface) return undefined;
	if (typeface.startsWith('+mj')) return theme.majorFont;
	if (typeface.startsWith('+mn')) return theme.minorFont;
	return typeface;
};
const fontStack = (font: string): string => `"${font.replace(/"/g, '')}", Calibri, Carlito, "Helvetica Neue", Arial, sans-serif`;

/** Draws a shape's text: its paragraphs with what they inherit. */
function textHtml(body: Element, context: Context, levelStyleList: readonly (Element | undefined)[], defaultColor: string | undefined): { html: string; anchor: string; inset: [number, number, number, number]; wrap: boolean; vertical: string | undefined } {
	const { theme, scale } = context;
	const bodyPr = kid(body, 'bodyPr');
	const inset: [number, number, number, number] = [numberAttribute(bodyPr, 'tIns') ?? 45720, numberAttribute(bodyPr, 'rIns') ?? 91440, numberAttribute(bodyPr, 'bIns') ?? 45720, numberAttribute(bodyPr, 'lIns') ?? 91440];
	const autofit = kid(bodyPr, 'normAutofit');
	const fontScale = (numberAttribute(autofit, 'fontScale') ?? 100000) / 100000;
	const lineReduce = (numberAttribute(autofit, 'lnSpcReduction') ?? 0) / 100000;
	const own = kid(body, 'lstStyle');
	let html = '';
	const counterMap = new Map<number, number>();
	for (const paragraph of kidList(body, 'p')) {
		const pPr = kid(paragraph, 'pPr');
		const level = numberAttribute(pPr, 'lvl') ?? 0;
		const levelName = `lvl${level + 1}pPr`;
		// what a paragraph or run looks like: its own, then its shape's list style, then what it inherits
		const chain = [pPr, kid(own, levelName), ...levelStyleList.map((style) => kid(style, levelName))].filter((element): element is Element => element !== undefined);
		const pick = (name: string): string | undefined => {
			for (const element of chain) {
				const value = attribute(element, name);
				if (value !== undefined) return value;
			}
			return undefined;
		};
		const runDefault = chain.map((element) => kid(element, 'defRPr')).filter((element): element is Element => element !== undefined);
		const align = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[pick('algn') ?? 'l'] ?? 'left';
		const marginLeft = Number(pick('marL') ?? 0) / emuPerPoint;
		const indent = Number(pick('indent') ?? 0) / emuPerPoint;
		const spacingOf = (name: string): number => {
			for (const element of chain) {
				const spacing = kid(element, name);
				if (!spacing) continue;
				const points = numberAttribute(kid(spacing, 'spcPts'), 'val');
				if (points !== undefined) return points / 100;
				const percent = numberAttribute(kid(spacing, 'spcPct'), 'val');
				if (percent !== undefined) return -percent / 100000;
			}
			return 0;
		};
		let lineHeight = 1.2;
		for (const element of chain) {
			const percent = numberAttribute(path(element, 'lnSpc', 'spcPct'), 'val');
			if (percent !== undefined) {
				lineHeight = 1.2 * (percent / 100000) * (1 - lineReduce);
				break;
			}
		}
		const runStyle = (rPr: Element | undefined): { css: string; size: number } => {
			const list = [rPr, ...runDefault].filter((element): element is Element => element !== undefined);
			const read = (name: string): string | undefined => {
				for (const element of list) {
					const value = attribute(element, name);
					if (value !== undefined) return value;
				}
				return undefined;
			};
			const size = (Number(read('sz') ?? 1800) / 100) * fontScale;
			let color: string | undefined;
			let font: string | undefined;
			for (const element of list) {
				color ??= colorOf(kid(element, 'solidFill'), theme);
				font ??= fontOf(attribute(kid(element, 'latin'), 'typeface') ?? attribute(kid(element, 'ea'), 'typeface'), theme);
			}
			color ??= defaultColor ?? (theme.colorMap.has('tx1') ? `#${theme.colorMap.get('tx1')}` : '#000');
			font ??= theme.minorFont;
			const bold = read('b') === '1' || read('b') === 'true';
			const italic = read('i') === '1' || read('i') === 'true';
			const underline = read('u') !== undefined && read('u') !== 'none';
			const strike = read('strike') !== undefined && read('strike') !== 'noStrike';
			const baseline = Number(read('baseline') ?? 0);
			const caps = read('cap');
			let css = `font-size:${(size * scale).toFixed(2)}px;color:${color};font-family:${escapeHtml(fontStack(font))};`;
			if (bold) css += 'font-weight:700;';
			if (italic) css += 'font-style:italic;';
			if (underline || strike) css += `text-decoration:${[underline ? 'underline' : '', strike ? 'line-through' : ''].join(' ').trim()};`;
			if (baseline) css += `vertical-align:${baseline > 0 ? 'super' : 'sub'};font-size:${(size * scale * 0.7).toFixed(2)}px;`;
			if (caps === 'all') css += 'text-transform:uppercase;';
			else if (caps === 'small') css += 'font-variant:small-caps;';
			return { css, size };
		};
		let runHtml = '';
		let biggest = 0;
		for (const run of paragraph.children) {
			if (local(run) === 'r' || local(run) === 'fld') {
				const style = runStyle(kid(run, 'rPr'));
				biggest = Math.max(biggest, style.size);
				runHtml += `<span style="${style.css}">${escapeHtml(kid(run, 't')?.textContent ?? '')}</span>`;
			} else if (local(run) === 'br') runHtml += '<br>';
		}
		const endStyle = runStyle(kid(paragraph, 'endParaRPr'));
		if (biggest === 0) biggest = endStyle.size;
		// the bullet: a character, a number, or none
		let bullet = '';
		const hasText = runHtml.replace(/<[^>]*>/g, '') !== '';
		const bulletOwner = chain.find((element) => kid(element, 'buNone') || kid(element, 'buChar') || kid(element, 'buAutoNum'));
		if (hasText && bulletOwner && !kid(bulletOwner, 'buNone')) {
			const bulletColor = chain.map((element) => colorOf(kid(element, 'buClr'), theme)).find(Boolean);
			const bulletFont = chain.map((element) => attribute(kid(element, 'buFont'), 'typeface')).find(Boolean);
			const sizePercent = chain.map((element) => numberAttribute(kid(element, 'buSzPct'), 'val')).find((value) => value !== undefined);
			const autoNumber = kid(bulletOwner, 'buAutoNum');
			let text: string;
			if (autoNumber) {
				const count = (counterMap.get(level) ?? (numberAttribute(autoNumber, 'startAt') ?? 1) - 1) + 1;
				counterMap.set(level, count);
				const scheme = attribute(autoNumber, 'type') ?? 'arabicPeriod';
				const letter = String.fromCharCode(96 + ((count - 1) % 26) + 1);
				const numberText = scheme.startsWith('alphaLc') ? letter : scheme.startsWith('alphaUc') ? letter.toUpperCase() : scheme.startsWith('romanLc') ? roman(count).toLowerCase() : scheme.startsWith('romanUc') ? roman(count) : String(count);
				text = scheme.endsWith('ParenR') ? `${numberText})` : scheme.endsWith('ParenBoth') ? `(${numberText})` : `${numberText}.`;
			} else text = attribute(kid(bulletOwner, 'buChar'), 'char') ?? '•';
			const fontCss = bulletFont && !/symbol|wingdings/i.test(bulletFont) ? `font-family:${escapeHtml(fontStack(bulletFont))};` : '';
			// Symbol and Wingdings bullets are private characters: a plain bullet stands in
			if (bulletFont && /symbol|wingdings/i.test(bulletFont) && !autoNumber) text = '•';
			const size = ((sizePercent ?? 100000) / 100000) * biggest * scale;
			bullet = `<span style="display:inline-block;min-width:${(Math.max(0, -indent) * scale).toFixed(2)}px;margin-left:${(Math.min(0, indent) * scale).toFixed(2)}px;font-size:${size.toFixed(2)}px;color:${bulletColor ?? 'inherit'};${fontCss}">${escapeHtml(text)}</span>`;
		} else counterMap.delete(level);
		const before = spacingOf('spcBef');
		const after = spacingOf('spcAft');
		const space = (value: number): string => (value >= 0 ? `${(value * scale).toFixed(2)}px` : `${(-value * biggest * scale * 1.2).toFixed(2)}px`);
		const textIndent = bullet ? '' : `text-indent:${(indent * scale).toFixed(2)}px;`;
		html += `<p style="margin:${space(before)} 0 ${space(after)};padding-left:${(marginLeft * scale).toFixed(2)}px;${textIndent}text-align:${align};line-height:${lineHeight.toFixed(3)};font-size:${(biggest * scale).toFixed(2)}px">${bullet}${runHtml || '&#8203;'}</p>`;
	}
	const anchor = attribute(bodyPr, 'anchor') ?? 't';
	return { html, anchor, inset, wrap: attribute(bodyPr, 'wrap') !== 'none', vertical: attribute(bodyPr, 'vert') };
}

function roman(value: number): string {
	const list: [number, string][] = [
		[1000, 'M'],
		[900, 'CM'],
		[500, 'D'],
		[400, 'CD'],
		[100, 'C'],
		[90, 'XC'],
		[50, 'L'],
		[40, 'XL'],
		[10, 'X'],
		[9, 'IX'],
		[5, 'V'],
		[4, 'IV'],
		[1, 'I'],
	];
	let rest = value;
	let text = '';
	for (const [size, letter] of list)
		while (rest >= size) {
			text += letter;
			rest -= size;
		}
	return text;
}

/** A preset shape's outline as an SVG path in a box `w` × `h`; undefined for a plain rectangle. */
export function presetPath(name: string, w: number, h: number, adjust?: number): string | undefined {
	const half = (value: number): string => (Math.round(value * 100) / 100).toString();
	switch (name) {
		case 'ellipse':
		case 'flowChartConnector':
			return `M0 ${half(h / 2)}A${half(w / 2)} ${half(h / 2)} 0 1 0 ${half(w)} ${half(h / 2)}A${half(w / 2)} ${half(h / 2)} 0 1 0 0 ${half(h / 2)}Z`;
		case 'roundRect':
		case 'flowChartAlternateProcess': {
			const radius = Math.min(w, h) * ((adjust ?? 16667) / 100000);
			return `M${half(radius)} 0H${half(w - radius)}A${half(radius)} ${half(radius)} 0 0 1 ${half(w)} ${half(radius)}V${half(h - radius)}A${half(radius)} ${half(radius)} 0 0 1 ${half(w - radius)} ${half(h)}H${half(radius)}A${half(radius)} ${half(radius)} 0 0 1 0 ${half(h - radius)}V${half(radius)}A${half(radius)} ${half(radius)} 0 0 1 ${half(radius)} 0Z`;
		}
		case 'triangle':
		case 'flowChartExtract':
			return `M${half(w / 2)} 0L${half(w)} ${half(h)}L0 ${half(h)}Z`;
		case 'rtTriangle':
			return `M0 0L${half(w)} ${half(h)}L0 ${half(h)}Z`;
		case 'diamond':
		case 'flowChartDecision':
			return `M${half(w / 2)} 0L${half(w)} ${half(h / 2)}L${half(w / 2)} ${half(h)}L0 ${half(h / 2)}Z`;
		case 'parallelogram':
		case 'flowChartInputOutput':
			return `M${half(w * 0.25)} 0H${half(w)}L${half(w * 0.75)} ${half(h)}H0Z`;
		case 'trapezoid':
			return `M${half(w * 0.25)} 0H${half(w * 0.75)}L${half(w)} ${half(h)}H0Z`;
		case 'pentagon':
		case 'homePlate':
			return `M0 0H${half(w - h / 2)}L${half(w)} ${half(h / 2)}L${half(w - h / 2)} ${half(h)}H0Z`;
		case 'chevron':
			return `M0 0H${half(w - h / 2)}L${half(w)} ${half(h / 2)}L${half(w - h / 2)} ${half(h)}H0L${half(h / 2)} ${half(h / 2)}Z`;
		case 'hexagon':
			return `M${half(w * 0.25)} 0H${half(w * 0.75)}L${half(w)} ${half(h / 2)}L${half(w * 0.75)} ${half(h)}H${half(w * 0.25)}L0 ${half(h / 2)}Z`;
		case 'rightArrow':
			return `M0 ${half(h * 0.25)}H${half(w - h / 2)}V0L${half(w)} ${half(h / 2)}L${half(w - h / 2)} ${half(h)}V${half(h * 0.75)}H0Z`;
		case 'leftArrow':
			return `M${half(w)} ${half(h * 0.25)}H${half(h / 2)}V0L0 ${half(h / 2)}L${half(h / 2)} ${half(h)}V${half(h * 0.75)}H${half(w)}Z`;
		case 'upArrow':
			return `M${half(w * 0.25)} ${half(h)}V${half(w / 2)}H0L${half(w / 2)} 0L${half(w)} ${half(w / 2)}H${half(w * 0.75)}V${half(h)}Z`;
		case 'downArrow':
			return `M${half(w * 0.25)} 0V${half(h - w / 2)}H0L${half(w / 2)} ${half(h)}L${half(w)} ${half(h - w / 2)}H${half(w * 0.75)}V0Z`;
		case 'line':
		case 'straightConnector1':
		case 'bentConnector2':
		case 'bentConnector3':
		case 'curvedConnector3':
			return `M0 0L${half(w)} ${half(h)}`;
		default:
			return undefined;
	}
}

/** A custom shape's paths (`a:custGeom`) as one SVG path, in a box `w` × `h` (EMU scaled to px by `scale`). */
function customPath(geometry: Element, width: number, height: number): string {
	let svg = '';
	for (const one of kidList(kid(geometry, 'pathLst'), 'path')) {
		const pathWidth = numberAttribute(one, 'w') || width;
		const pathHeight = numberAttribute(one, 'h') || height;
		const sx = width / pathWidth;
		const sy = height / pathHeight;
		let x = 0;
		let y = 0;
		const point = (element: Element): [number, number] => [(numberAttribute(element, 'x') ?? 0) * sx, (numberAttribute(element, 'y') ?? 0) * sy];
		const n = (value: number): string => (Math.round(value * 100) / 100).toString();
		for (const command of one.children) {
			const pointList = kidList(command, 'pt').map(point);
			if (local(command) === 'moveTo' && pointList[0]) {
				[x, y] = pointList[0];
				svg += `M${n(x)} ${n(y)}`;
			} else if (local(command) === 'lnTo' && pointList[0]) {
				[x, y] = pointList[0];
				svg += `L${n(x)} ${n(y)}`;
			} else if (local(command) === 'cubicBezTo' && pointList.length === 3) {
				svg += `C${pointList.map(([px, py]) => `${n(px)} ${n(py)}`).join(' ')}`;
				[x, y] = pointList[2]!;
			} else if (local(command) === 'quadBezTo' && pointList.length === 2) {
				svg += `Q${pointList.map(([px, py]) => `${n(px)} ${n(py)}`).join(' ')}`;
				[x, y] = pointList[1]!;
			} else if (local(command) === 'arcTo') {
				const radiusX = (numberAttribute(command, 'wR') ?? 0) * sx;
				const radiusY = (numberAttribute(command, 'hR') ?? 0) * sy;
				const start = (((numberAttribute(command, 'stAng') ?? 0) / 60000) * Math.PI) / 180;
				const sweep = (((numberAttribute(command, 'swAng') ?? 0) / 60000) * Math.PI) / 180;
				const centerX = x - radiusX * Math.cos(start);
				const centerY = y - radiusY * Math.sin(start);
				x = centerX + radiusX * Math.cos(start + sweep);
				y = centerY + radiusY * Math.sin(start + sweep);
				svg += `A${n(radiusX)} ${n(radiusY)} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} ${n(x)} ${n(y)}`;
			} else if (local(command) === 'close') svg += 'Z';
		}
	}
	return svg;
}

/** Draws one shape tree's shapes (a slide's, a layout's, a master's, a group's) into HTML. */
async function treeHtml(tree: Element, context: Context, map: MapEmu, skipPlaceholder: boolean): Promise<string> {
	let html = '';
	for (const shape of tree.children) {
		let element = shape;
		// newer features with an older picture beside them: the picture (an equation, an object)
		if (local(element) === 'AlternateContent') {
			const fallback = kid(element, 'Fallback') ?? kid(element, 'Choice');
			if (!fallback?.firstElementChild) continue;
			element = fallback.firstElementChild;
		}
		const name = local(element);
		if (name === 'sp' || name === 'cxnSp') html += await shapeHtml(element, context, map, skipPlaceholder);
		else if (name === 'pic') html += await pictureHtml(element, context, map);
		else if (name === 'grpSp') {
			const xfrm = path(element, 'grpSpPr', 'xfrm');
			const off = kid(xfrm, 'off');
			const ext = kid(xfrm, 'ext');
			const childOff = kid(xfrm, 'chOff');
			const childExt = kid(xfrm, 'chExt');
			const outer = placeOf(xfrm, map);
			if (!outer || !off || !ext || !childOff || !childExt) {
				html += await treeHtml(element, context, map, skipPlaceholder);
				continue;
			}
			const scaleX = (numberAttribute(ext, 'cx') ?? 1) / (numberAttribute(childExt, 'cx') || 1);
			const scaleY = (numberAttribute(ext, 'cy') ?? 1) / (numberAttribute(childExt, 'cy') || 1);
			const inner: MapEmu = (x, y, width, height) =>
				map((numberAttribute(off, 'x') ?? 0) + (x - (numberAttribute(childOff, 'x') ?? 0)) * scaleX, (numberAttribute(off, 'y') ?? 0) + (y - (numberAttribute(childOff, 'y') ?? 0)) * scaleY, width * scaleX, height * scaleY);
			html += await treeHtml(element, context, inner, skipPlaceholder);
		} else if (name === 'graphicFrame') html += await frameHtml(element, context, map);
	}
	return html;
}

const px = (emu: number, scale: number): string => `${((emu / emuPerPoint) * scale).toFixed(2)}px`;

function boxCss(place: Place, scale: number): string {
	const transformList: string[] = [];
	if (place.rotate) transformList.push(`rotate(${place.rotate}deg)`);
	return `position:absolute;left:${px(place.x, scale)};top:${px(place.y, scale)};width:${px(place.width, scale)};height:${px(place.height, scale)};${transformList.length ? `transform:${transformList.join(' ')};` : ''}`;
}

async function shapeHtml(shape: Element, context: Context, map: MapEmu, skipPlaceholder: boolean): Promise<string> {
	const { theme, scale } = context;
	const placeholder = placeholderOf(shape);
	// a layout's or master's placeholders show only as filled on a slide
	if (placeholder && skipPlaceholder) return '';
	const layoutShape = placeholder ? matchingPlaceholder(context.layout, placeholder) : undefined;
	const masterShape = placeholder ? matchingPlaceholder(context.master, placeholder) : undefined;
	const spPr = kid(shape, 'spPr');
	const place = placeOf(kid(spPr, 'xfrm'), map) ?? placeOf(path(layoutShape, 'spPr', 'xfrm'), noMap) ?? placeOf(path(masterShape, 'spPr', 'xfrm'), noMap);
	if (!place) return '';
	const style = kid(shape, 'style');
	// the shape's own fill and line, else its style's (a style reference of 0 is none)
	const styleColor = (name: string): string | undefined => {
		const reference = kid(style, name);
		return reference && numberAttribute(reference, 'idx') !== 0 ? colorOf(reference, theme) : undefined;
	};
	let fill = await fillOf(spPr, theme, context.deck, context.relPath);
	if (fill === undefined) fill = styleColor('fillRef');
	const line = kid(spPr, 'ln');
	const lineColor = line && kid(line, 'noFill') ? undefined : (colorOf(kid(line, 'solidFill'), theme) ?? styleColor('lnRef'));
	const lineWidth = ((numberAttribute(line, 'w') ?? 12700) / emuPerPoint) * scale;
	const geometry = kid(spPr, 'prstGeom');
	const custom = kid(spPr, 'custGeom');
	const width = (place.width / emuPerPoint) * scale;
	const height = (place.height / emuPerPoint) * scale;
	const preset = attribute(geometry, 'prst') ?? (custom ? 'custom' : 'rect');
	const formula = attribute(kidList(kid(geometry, 'avLst'), 'gd')[0], 'fmla');
	const adjust = formula?.startsWith('val ') ? Number(formula.slice(4)) : undefined;
	const outline = custom ? customPath(custom, width, height) : presetPath(preset, width, height, adjust);
	let html = `<div style="${boxCss(place, scale)}">`;
	const flip = place.flipX || place.flipY ? ` transform="translate(${place.flipX ? width : 0} ${place.flipY ? height : 0}) scale(${place.flipX ? -1 : 1} ${place.flipY ? -1 : 1})"` : '';
	const paint = fill && fill !== 'none' && !fill.includes('gradient') && !fill.includes('url(') ? fill : 'none';
	if (outline !== undefined) {
		const open = /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(preset);
		// a straight line is a box of no height (or width): its picture gets one px, or it would not be drawn at all
		html += `<svg width="${Math.max(1, width).toFixed(2)}" height="${Math.max(1, height).toFixed(2)}" style="position:absolute;left:0;top:0;overflow:visible"><path${flip} d="${outline}" fill="${open ? 'none' : paint}" stroke="${lineColor ?? 'none'}" stroke-width="${lineWidth.toFixed(2)}"/></svg>`;
	} else if ((fill && fill !== 'none') || lineColor) {
		html += `<div style="position:absolute;inset:0;${fill && fill !== 'none' ? `background:${fill};` : ''}${lineColor ? `box-shadow:inset 0 0 0 ${lineWidth.toFixed(2)}px ${lineColor};` : ''}"></div>`;
	}
	const body = kid(shape, 'txBody');
	if (body && body.textContent?.trim()) {
		const styleList = [kid(kid(layoutShape, 'txBody'), 'lstStyle'), kid(kid(masterShape, 'txBody'), 'lstStyle'), masterStyleOf(context, placeholder?.type)];
		const fontColor = colorOf(kid(style, 'fontRef'), theme);
		const text = textHtml(body, context, styleList, fontColor);
		const [top, right, bottom, left] = text.inset.map((value) => px(value, scale));
		const justify = text.anchor === 'ctr' ? 'center' : text.anchor === 'b' ? 'flex-end' : 'flex-start';
		const vertical = text.vertical === 'vert' || text.vertical === 'eaVert' ? 'writing-mode:vertical-rl;' : text.vertical === 'vert270' ? 'writing-mode:vertical-rl;transform:rotate(180deg);' : '';
		html += `<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:${justify};padding:${top} ${right} ${bottom} ${left};box-sizing:border-box;${text.wrap ? 'overflow-wrap:break-word;' : 'white-space:nowrap;'}${vertical}">${text.html}</div>`;
	}
	return `${html}</div>`;
}

async function pictureHtml(picture: Element, context: Context, map: MapEmu): Promise<string> {
	const spPr = kid(picture, 'spPr');
	const placeholder = placeholderOf(picture);
	const place = placeOf(kid(spPr, 'xfrm'), map) ?? (placeholder ? placeOf(path(matchingPlaceholder(context.layout, placeholder), 'spPr', 'xfrm'), noMap) : undefined);
	const blipFill = kid(picture, 'blipFill');
	if (!place || !blipFill) return '';
	const url = await mediaUrlOf(context.deck, context.relPath, blipFill);
	if (!url) return '';
	const crop = kid(blipFill, 'srcRect');
	const share = (name: string): number => (numberAttribute(crop, name) ?? 0) / 100000;
	const [left, top, right, bottom] = [share('l'), share('t'), share('r'), share('b')];
	const flip = place.flipX || place.flipY ? `transform:scale(${place.flipX ? -1 : 1}, ${place.flipY ? -1 : 1});` : '';
	const inner = `width:${(100 / Math.max(0.01, 1 - left - right)).toFixed(3)}%;height:${(100 / Math.max(0.01, 1 - top - bottom)).toFixed(3)}%;left:${((-left / Math.max(0.01, 1 - left - right)) * 100).toFixed(3)}%;top:${((-top / Math.max(0.01, 1 - top - bottom)) * 100).toFixed(3)}%;`;
	return `<div style="${boxCss(place, context.scale)}overflow:hidden;${flip}"><img src="${escapeHtml(url)}" alt="" style="position:absolute;max-width:none;${inner}"></div>`;
}

async function frameHtml(frame: Element, context: Context, map: MapEmu): Promise<string> {
	const place = placeOf(kid(frame, 'xfrm'), map);
	const data = path(frame, 'graphic', 'graphicData');
	if (!place || !data) return '';
	const table = kid(data, 'tbl');
	if (!table) return '';
	const { scale, theme } = context;
	const columnList = kidList(kid(table, 'tblGrid'), 'gridCol').map((column) => numberAttribute(column, 'w') ?? 0);
	let html = `<table style="${boxCss(place, scale)}border-collapse:collapse;table-layout:fixed;height:auto"><colgroup>${columnList.map((width) => `<col style="width:${px(width, scale)}">`).join('')}</colgroup>`;
	for (const row of kidList(table, 'tr')) {
		html += `<tr style="height:${px(numberAttribute(row, 'h') ?? 0, scale)}">`;
		for (const cell of kidList(row, 'tc')) {
			if (attribute(cell, 'hMerge') === '1' || attribute(cell, 'vMerge') === '1') continue;
			const span = numberAttribute(cell, 'gridSpan') ?? 1;
			const rowSpan = numberAttribute(cell, 'rowSpan') ?? 1;
			const tcPr = kid(cell, 'tcPr');
			const fill = await fillOf(tcPr, theme, context.deck, context.relPath);
			const body = kid(cell, 'txBody');
			const text = body ? textHtml(body, context, [masterStyleOf(context, undefined)], undefined).html : '';
			html += `<td${span > 1 ? ` colspan="${span}"` : ''}${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''} style="padding:${px(45720, scale)} ${px(91440, scale)};border:1px solid rgba(0,0,0,0.25);vertical-align:top;${fill && fill !== 'none' ? `background:${fill};` : ''}">${text}</td>`;
		}
		html += '</tr>';
	}
	return `${html}</table>`;
}

/** The part a slide (or a layout) points to by a relationship type. */
async function relatedPart(deck: Deck, from: string, typeEnd: string): Promise<Part | undefined> {
	const target = [...(await relsOf(deck, from)).values()].find((rel) => rel.type.endsWith(typeEnd))?.target;
	const xml = target ? await xmlOf(deck, target) : undefined;
	return target && xml ? { path: target, xml } : undefined;
}

/** A background (`p:bg`) → CSS. */
async function backgroundOf(part: Part, theme: Theme, deck: Deck): Promise<string | undefined> {
	const background = path(part.xml.documentElement, 'cSld', 'bg');
	if (!background) return undefined;
	const own = kid(background, 'bgPr');
	if (own) return fillOf(own, theme, deck, part.path);
	return colorOf(kid(background, 'bgRef'), theme);
}

/** The HTML of slide `index` (from 0), `scale` CSS px per point. */
export async function slideHtml(deck: Deck, index: number, scale: number): Promise<string> {
	const slidePath = deck.slidePathList[index];
	const slide = slidePath ? await xmlOf(deck, slidePath) : undefined;
	if (!slidePath || !slide) return '';
	const layout = await relatedPart(deck, slidePath, '/slideLayout');
	const master = layout ? await relatedPart(deck, layout.path, '/slideMaster') : undefined;
	if (!master) return '';
	const theme = await themeOf(deck, master.path, master.xml);
	const slidePart = { path: slidePath, xml: slide };
	const background = (await backgroundOf(slidePart, theme, deck)) ?? (layout ? await backgroundOf(layout, theme, deck) : undefined) ?? (await backgroundOf(master, theme, deck)) ?? '#fff';
	const width = deck.width * scale;
	const height = deck.height * scale;
	let html = '';
	// the master's own shapes, then the layout's, unless the slide (or layout) hides them
	const showMaster = (part: Part): boolean => attribute(part.xml.documentElement, 'showMasterSp') !== '0';
	const tree = (part: Part): Element | undefined => path(part.xml.documentElement, 'cSld', 'spTree');
	if (showMaster(slidePart) && (!layout || showMaster(layout))) {
		const masterTree = tree(master);
		if (masterTree) html += await treeHtml(masterTree, { deck, theme, scale, master, layout: undefined, relPath: master.path }, noMap, true);
	}
	if (layout && showMaster(slidePart)) {
		const layoutTree = tree(layout);
		if (layoutTree) html += await treeHtml(layoutTree, { deck, theme, scale, master, layout: undefined, relPath: layout.path }, noMap, true);
	}
	const slideTree = tree(slidePart);
	if (slideTree) html += await treeHtml(slideTree, { deck, theme, scale, master, layout, relPath: slidePath }, noMap, false);
	return `<div class="oi-board-slide" style="width:${width.toFixed(2)}px;height:${height.toFixed(2)}px;overflow:hidden;background:${escapeHtml(background)};color:#000;line-height:1.2;text-align:left">${html}</div>`;
}
