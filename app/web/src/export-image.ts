// A note, or one block, as a picture (PNG), with no library: the drawn blocks are copied into an
// SVG's foreignObject together with the page's own styles and theme, and the browser paints that
// onto a canvas. So the picture is what the screen shows, in the theme in use: math, chemistry,
// plots, tables. What a page may not read back (a video player, a picture from another site that
// doesn't allow it) is left as an empty box. Loaded only when a picture is asked for.

export interface PictureOption {
	/** The page's color behind the blocks. */
	background: string;
	/** Space around the blocks, in px. */
	padding?: number;
	/** Pixels per CSS px (2 is sharp on every screen); lowered by itself for a very long note. */
	scale?: number;
}

/** Browsers refuse canvases beyond this many pixels (Safari's limit, the smallest). */
const areaLimit = 16_000_000;

function dataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
		reader.readAsDataURL(blob);
	});
}

/** Every style rule of the page, as text (the app's and each module's are all the page's own). */
function pageStyle(asWindow = false): string {
	const partList: string[] = [];
	for (const sheet of document.styleSheets) {
		try {
			for (const rule of sheet.cssRules) partList.push(asWindow ? windowRuleText(rule) : rule.cssText);
		} catch {
			// a sheet from elsewhere can't be read: there is none in this app
		}
	}
	return partList.join('\n');
}

/**
 * A rule for the picture of the window: a media query answered by the window itself (inside the
 * picture it would be asked of the picture), its rules kept when it holds and dropped when not.
 */
function windowRuleText(rule: CSSRule): string {
	if (rule instanceof CSSMediaRule) return matchMedia(rule.conditionText || rule.media.mediaText).matches ? [...rule.cssRules].map(windowRuleText).join('\n') : '';
	if (typeof CSSLayerBlockRule !== 'undefined' && rule instanceof CSSLayerBlockRule) return `@layer ${rule.name} {\n${[...rule.cssRules].map(windowRuleText).join('\n')}\n}`;
	return rule.cssText;
}

/** A box of the same size where something can't be copied. */
function placeholder(original: Element): HTMLElement {
	const rect = original.getBoundingClientRect();
	const box = document.createElement('div');
	box.setAttribute('style', `width:${rect.width}px;height:${rect.height}px;border:1px solid currentColor;opacity:0.35;box-sizing:border-box`);
	return box;
}

/** Makes the copy self-contained: canvases and pictures become data, players become boxes, fields show what they hold. */
async function settle(original: Element, copy: Element): Promise<void> {
	const originalList = [original, ...original.querySelectorAll('*')];
	const copyList = [copy, ...copy.querySelectorAll('*')];
	const workList: Promise<void>[] = [];
	originalList.forEach((source, index) => {
		const target = copyList[index];
		if (!target) return;
		// marks of the moment (a selected or edited block, a hover) are not part of the note
		for (const name of ['data-oi-selected', 'data-oi-editing', 'data-oi-editing-parent']) target.removeAttribute(name);
		// what is private never goes into a picture: a key's field, the AI's connection (data-oi-private)
		if (source instanceof HTMLElement && source.hasAttribute('data-oi-private')) {
			target.replaceWith(placeholder(source));
			return;
		}
		if (source instanceof HTMLInputElement && source.type === 'password') {
			target.setAttribute('value', '');
			return;
		}
		if (source instanceof HTMLCanvasElement) {
			const image = document.createElement('img');
			const rect = source.getBoundingClientRect();
			image.setAttribute('style', `width:${rect.width}px;height:${rect.height}px;display:block`);
			try {
				image.src = source.toDataURL('image/png');
				target.replaceWith(image);
			} catch {
				target.replaceWith(placeholder(source));
			}
		} else if (source instanceof HTMLImageElement && target instanceof HTMLImageElement) {
			const rect = source.getBoundingClientRect();
			target.width = Math.round(rect.width);
			target.height = Math.round(rect.height);
			target.removeAttribute('loading');
			target.removeAttribute('srcset');
			const address = source.currentSrc || source.src;
			if (address && !address.startsWith('data:')) {
				workList.push(
					fetch(address)
						.then((response) => (response.ok ? response.blob() : Promise.reject(new Error('missing'))))
						.then(dataUrl)
						.then(
							(data) => void (target.src = data),
							() => void target.replaceWith(placeholder(source)),
						),
				);
			}
		} else if (source instanceof HTMLIFrameElement || source instanceof HTMLVideoElement || source instanceof HTMLAudioElement) {
			target.replaceWith(placeholder(source));
		} else if (source instanceof HTMLTextAreaElement) {
			target.textContent = source.value;
		} else if (source instanceof HTMLInputElement) {
			if (source.type === 'checkbox' || source.type === 'radio') {
				if (source.checked) target.setAttribute('checked', '');
				else target.removeAttribute('checked');
			} else target.setAttribute('value', source.value);
		} else if (source instanceof HTMLSelectElement) {
			[...target.querySelectorAll('option')].forEach((option, at) => (at === source.selectedIndex ? option.setAttribute('selected', '') : option.removeAttribute('selected')));
		}
	});
	await Promise.all(workList);
}

/**
 * The whole window as it is (the app, its menus and dialogs), for the AI's view_app when you allow it:
 * at most about 1600 px wide. The page's root markers (the theme's layout, `data-oi-ribbon`) are put on
 * the picture's page, and `:root` in the styles is read as it, so the theme draws as on screen.
 */
export async function windowPicture(): Promise<Blob> {
	const width = window.innerWidth;
	const height = window.innerHeight;
	{
		const copy = document.body.cloneNode(true) as HTMLElement;
		const { svg } = await documentSvg(copy, width, height);
		const scale = Math.min(1, 1600 / width);
		const image = new Image();
		image.decoding = 'sync';
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () => reject(new Error('the browser could not draw the picture'));
			image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
		});
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		const context = canvas.getContext('2d');
		if (!context) throw new Error('no canvas');
		context.fillStyle = getComputedStyle(document.body).backgroundColor || '#ffffff';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the browser made no picture'))), 'image/png'));
	}
}

/** The window's copy in an SVG: the root's markers and inline style on its page, `:root` rules pointed at it. */
async function documentSvg(copy: HTMLElement, width: number, height: number): Promise<{ svg: string }> {
	await settle(document.body, copy);
	const page = document.createElement('div');
	page.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
	for (const attribute of document.documentElement.attributes) if (attribute.name !== 'xmlns') page.setAttribute(attribute.name, attribute.value);
	page.classList.add('oi-shot-root');
	page.setAttribute('style', `${document.documentElement.getAttribute('style') ?? ''};width:${width}px;height:${height}px;margin:0;overflow:hidden;position:relative`);
	const style = document.createElement('style');
	// the page's root and body are divs in the picture: their rules are pointed at them
	style.textContent = pageStyle(true)
		.replace(/:root\b/g, '.oi-shot-root')
		.replace(/(^|[\s,>+~(])(?:html|body)(?=[\s.[:#,>+~){])/gm, '$1.oi-shot-body');
	const body = document.createElement('div');
	for (const attribute of copy.attributes) body.setAttribute(attribute.name, attribute.value);
	body.classList.add('oi-shot-body');
	body.setAttribute('style', `${copy.getAttribute('style') ?? ''};width:${width}px;height:${height}px;margin:0;position:relative;overflow:hidden`);
	body.append(...copy.childNodes);
	page.append(style, body);
	const text = new XMLSerializer().serializeToString(page);
	return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="100%" height="100%">${text}</foreignObject></svg>` };
}

/** The SVG that draws `element` as the page does: for the canvas below, and for tests. */
export async function elementSvg(element: HTMLElement, option: PictureOption): Promise<{ svg: string; width: number; height: number }> {
	const padding = option.padding ?? 0;
	const rect = element.getBoundingClientRect();
	const width = Math.ceil(rect.width) + padding * 2;
	const height = Math.ceil(rect.height) + padding * 2;
	// plots far down a long note wait to be drawn: all of them now, for the picture
	document.dispatchEvent(new Event('oi-draw-all'));
	const copy = element.cloneNode(true) as HTMLElement;
	await settle(element, copy);
	// the page around the blocks, as far as the styles look at it: the theme's values, the note's own box
	const page = document.createElement('div');
	page.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
	page.setAttribute('class', document.documentElement.className);
	page.setAttribute('style', `${document.documentElement.getAttribute('style') ?? ''};width:${width}px;height:${height}px;box-sizing:border-box;padding:${padding}px;margin:0;overflow:hidden;background:${option.background};color:var(--oi-color-text);font-family:var(--oi-font-body, system-ui, sans-serif)`);
	const style = document.createElement('style');
	// every block drawn in the picture, however far down the note
	style.textContent = `${pageStyle()}
.oi-frame { content-visibility: visible !important; }`;
	let inner: HTMLElement = page;
	const note = element.closest<HTMLElement>('.oi-note');
	if (note && note !== element) {
		// a block alone still sits in a note: its fonts, sizes, and theme come from there
		const shell = note.cloneNode(false) as HTMLElement;
		shell.removeAttribute('hidden');
		shell.setAttribute('style', `${note.getAttribute('style') ?? ''};margin:0;padding:0;width:auto;max-width:none;min-height:0`);
		page.append(shell);
		inner = shell;
	}
	copy.style.margin = '0';
	if (note === element) copy.style.cssText += ';padding:0;width:auto;max-width:none;min-height:0';
	inner.append(copy);
	page.prepend(style);
	const body = new XMLSerializer().serializeToString(page);
	return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="100%" height="100%">${body}</foreignObject></svg>`, width, height };
}

/** `element` as it is drawn now, as a PNG. Rejects when this browser won't paint or hand back the picture. */
export async function elementPicture(element: HTMLElement, option: PictureOption): Promise<Blob> {
	const { svg, width, height } = await elementSvg(element, option);
	if (width <= 0 || height <= 0) throw new Error('nothing to draw');
	const scale = Math.min(option.scale ?? 2, Math.sqrt(areaLimit / (width * height)));
	const image = new Image();
	image.decoding = 'sync';
	await new Promise<void>((resolve, reject) => {
		image.onload = () => resolve();
		image.onerror = () => reject(new Error('the browser could not draw the picture'));
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	});
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	const context = canvas.getContext('2d');
	if (!context) throw new Error('no canvas');
	context.fillStyle = option.background;
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	return new Promise<Blob>((resolve, reject) => {
		try {
			canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the browser made no picture'))), 'image/png');
		} catch (error) {
			reject(error instanceof Error ? error : new Error(String(error)));
		}
	});
}
