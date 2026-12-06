// Any color, picked by eye: a field for how strong and how bright it is with its hue on a line (Square), on a ring around it
// (Ring), or hue and strength on a disk with its brightness on a line (Wheel); the shape is yours to choose and kept. Its
// hex code is typed under it (an `rgb()`, an `hsl()`, or a name reads too), and the dropper, where the browser has one, takes a
// color from the screen. The arrow keys work on all of it.

import { installStyle, normalizeHex, t } from '@octaether/core-sdk';
import { readJson, writeJson } from './storage';

const fieldStyle = `
.oi-color-field { display: grid; gap: 9px; min-width: 0; }
.oi-color-field[data-shape="Ring"] .oi-color-line, .oi-color-field:not([data-shape="Ring"]) .oi-color-ring { display: none; }
.oi-color-room { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: start; }
.oi-color-stage { position: relative; display: grid; place-items: center; min-height: 128px; }
.oi-color-area, .oi-color-line, .oi-color-ring { position: relative; touch-action: none; cursor: crosshair; outline: none; box-sizing: border-box; }
.oi-color-field[data-shape="Square"] .oi-color-area { width: min(100%, 196px); aspect-ratio: 1; border-radius: var(--oi-radius-control, 6px); background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(var(--hue) 100% 50%); }
.oi-color-field[data-shape="Ring"] .oi-color-area { position: absolute; width: 99px; height: 99px; border-radius: 0; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(var(--hue) 100% 50%); }
.oi-color-field[data-shape="Wheel"] .oi-color-area { width: 176px; height: 176px; border-radius: 50%; corner-shape: round; background: linear-gradient(rgb(0 0 0 / calc(1 - var(--value))) 0 0), radial-gradient(closest-side, #fff, transparent), conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.oi-color-ring { width: 176px; height: 176px; border-radius: 50%; corner-shape: round; background: conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); -webkit-mask: radial-gradient(closest-side, transparent 70px, #000 71px); mask: radial-gradient(closest-side, transparent 70px, #000 71px); }
.oi-color-line { height: 14px; border-radius: min(7px, var(--oi-radius-tag, 999px)); corner-shape: round; cursor: ew-resize; }
.oi-color-field[data-shape="Square"] .oi-color-line { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.oi-color-field[data-shape="Wheel"] .oi-color-line { background: linear-gradient(to right, #000, hsl(var(--hue) 100% calc(100% - 50% * var(--strong)))); }
.oi-color-area, .oi-color-line { box-shadow: inset 0 0 0 1px rgb(127 127 127 / 0.25); }
.oi-color-dot { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box; border: 2px solid #fff; border-radius: 50%; corner-shape: round; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.45), inset 0 0 0 1px rgb(0 0 0 / 0.2); pointer-events: none; }
:is(.oi-color-area, .oi-color-line, .oi-color-ring):focus-visible + .oi-color-dot, :is(.oi-color-area, .oi-color-line):focus-visible > .oi-color-dot { outline: 2px solid var(--oi-color-accent); outline-offset: 2px; }
.oi-color-shape { display: grid; gap: 2px; }
.oi-color-shape > button { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 6px); background: none; color: var(--oi-color-text-muted); cursor: pointer; }
.oi-color-shape > button:hover { background: var(--oi-color-surface1); color: var(--oi-color-text); }
.oi-color-shape > button[aria-pressed="true"] { background: var(--oi-color-accent-soft); color: var(--oi-color-accent); }
.oi-color-code { display: flex; align-items: center; gap: 6px; min-width: 0; }
.oi-color-now { flex: none; width: 28px; height: 28px; border-radius: var(--oi-radius-control, 6px); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--oi-color-text) 20%, transparent); }
.oi-color-drop { flex: none; display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: none; color: inherit; cursor: pointer; }
.oi-color-drop:hover { border-color: var(--oi-color-accent); color: var(--oi-color-accent); }
`;

export type FieldShape = 'Square' | 'Ring' | 'Wheel';
const shapeKey = 'OctaetherInk.ColorField';
const mark = (body: string): string => `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${body}</svg>`;
const shapeList: readonly { name: FieldShape; title: string; icon: string }[] = [
	{ name: 'Square', title: 'Square', icon: mark('<rect x="2.500" y="2" width="11" height="8" rx="1"/><path d="M2.500 13.500h11" stroke-width="2"/>') },
	{ name: 'Ring', title: 'Ring', icon: mark('<circle cx="8" cy="8" r="6"/><rect x="5.500" y="5.500" width="5" height="5"/>') },
	{ name: 'Wheel', title: 'Wheel', icon: mark('<circle cx="8" cy="8" r="6"/><path d="M8 2v12M2.800 5l10.400 6M13.200 5L2.800 11"/>') },
];

/** Hue in degrees, how strong, how bright (0 to 1). */
export interface Hsv {
	hue: number;
	strong: number;
	value: number;
}

export function toHsv(hex: string): Hsv {
	const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
	const value = Math.max(red, green, blue);
	const range = value - Math.min(red, green, blue);
	const hue = range === 0 ? 0 : value === red ? ((green - blue) / range + 6) % 6 : value === green ? (blue - red) / range + 2 : (red - green) / range + 4;
	return { hue: hue * 60, strong: value === 0 ? 0 : range / value, value };
}

export function fromHsv({ hue, strong, value }: Hsv): string {
	const part = (at: number): string => {
		const k = (at + hue / 60) % 6;
		return Math.round(255 * (value - value * strong * Math.max(0, Math.min(k, 4 - k, 1))))
			.toString(16)
			.padStart(2, '0');
	};
	return `#${part(5)}${part(3)}${part(1)}`;
}

/** A hex code, or any color as CSS writes it (`rgb(71, 96, 225)`, `teal`), as a hex code. */
export function readColor(text: string): string | undefined {
	const hex = normalizeHex(text);
	if (hex || text.trim() === '' || typeof CSS === 'undefined' || !CSS.supports?.('color', text.trim())) return hex;
	const context = document.createElement('canvas').getContext('2d');
	if (!context) return undefined;
	context.fillStyle = text.trim();
	return normalizeHex(String(context.fillStyle));
}

export interface ColorField {
	element: HTMLElement;
	/** The row of its code; what uses the color goes at its end. */
	row: HTMLElement;
	hex(): string;
	set(hex: string): void;
	/** What is typed, when it reads as a color; else it is marked and undefined. */
	typed(): string | undefined;
}

/** `onInput` while it changes, `onDone` when the pointer lets go or a code is typed (`enter`: with Enter). */
export function createColorField(start: string, onInput: (hex: string) => void, onDone: (hex: string, enter: boolean) => void): ColorField {
	installStyle('oi-color-field', fieldStyle);
	const element = document.createElement('div');
	element.className = 'oi-color-field';
	let hsv = toHsv(start);
	let shape = readJson<FieldShape>(shapeKey, 'Square');
	if (!shapeList.some((item) => item.name === shape)) shape = 'Square';
	const dropper = (globalThis as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
	const slider = (name: string, title: string): string => `<div class="oi-color-${name}" data-part="${name}" role="slider" tabindex="0" aria-label="${t(title)}"`;
	element.innerHTML =
		`<div class="oi-color-room"><div class="oi-color-stage">${slider('ring', 'Hue')}></div><span class="oi-color-dot" data-dot="ring"></span>${slider('area', 'How strong and how bright')}><span class="oi-color-dot" data-dot="area"></span></div></div>` +
		`<div class="oi-color-shape" role="group" aria-label="${t('Shape')}">${shapeList.map((item) => `<button type="button" data-shape-pick="${item.name}" title="${t(item.title)}" aria-label="${t(item.title)}">${item.icon}</button>`).join('')}</div></div>` +
		`${slider('line', 'Hue or brightness')}><span class="oi-color-dot" data-dot="line"></span></div>` +
		`<div class="oi-color-code"><span class="oi-color-now"></span>${dropper ? `<button type="button" class="oi-color-drop" title="${t('Take a color from the screen')}" aria-label="${t('Take a color from the screen')}">${'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M11.200 1.800a1.700 1.700 0 012.400 0l.6.6a1.700 1.700 0 010 2.400L12.600 6.400 9.600 3.400z" fill="currentColor"/><path d="M8.300 4.100l3.600 3.600"/><path d="M9.100 4.900L3.400 10.600l-.8 2.800 2.800-.8 5.700-5.700"/></svg>'}</button>` : ''}<input class="oi-palette-hex" size="7" spellcheck="false" aria-label="${t('Hex code')}"></div>`;
	const part = (name: string): HTMLElement => element.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
	const dot = (name: string): HTMLElement => element.querySelector<HTMLElement>(`[data-dot="${name}"]`)!;
	const text = element.querySelector<HTMLInputElement>('input')!;

	const draw = (): void => {
		const hex = fromHsv(hsv);
		element.dataset.shape = shape;
		element.style.setProperty('--hue', String(hsv.hue));
		element.style.setProperty('--strong', String(hsv.strong));
		element.style.setProperty('--value', String(hsv.value));
		element.querySelector<HTMLElement>('.oi-color-now')!.style.background = hex;
		for (const button of element.querySelectorAll<HTMLElement>('[data-shape-pick]')) button.setAttribute('aria-pressed', String(button.dataset.shapePick === shape));
		const angle = (hsv.hue * Math.PI) / 180;
		const place = (name: string, x: string, y: string): void => void Object.assign(dot(name).style, { left: x, top: y });
		dot('ring').hidden = shape !== 'Ring';
		if (shape === 'Ring') place('ring', `calc(50% + ${79.5 * Math.cos(angle)}px)`, `calc(50% + ${79.5 * Math.sin(angle)}px)`);
		if (shape === 'Wheel') place('area', `${50 + 50 * hsv.strong * Math.cos(angle)}%`, `${50 + 50 * hsv.strong * Math.sin(angle)}%`);
		else place('area', `${hsv.strong * 100}%`, `${(1 - hsv.value) * 100}%`);
		place('line', `${(shape === 'Wheel' ? hsv.value : hsv.hue / 360) * 100}%`, '50%');
		part('area').setAttribute('aria-valuetext', hex);
		part('line').setAttribute('aria-valuetext', shape === 'Wheel' ? `${Math.round(hsv.value * 100)}%` : `${Math.round(hsv.hue)}°`);
		part('ring').setAttribute('aria-valuetext', `${Math.round(hsv.hue)}°`);
	};
	const write = (): void => {
		text.value = fromHsv(hsv);
		text.removeAttribute('aria-invalid');
	};
	const change = (next: Partial<Hsv>): void => {
		hsv = { ...hsv, ...next };
		draw();
		write();
		onInput(fromHsv(hsv));
	};
	const unit = (value: number): number => Math.max(0, Math.min(1, value));
	const turn = (value: number): number => ((value % 360) + 360) % 360;

	element.addEventListener('pointerdown', (event) => {
		const name = (event.target as Element).closest<HTMLElement>('[data-part]')?.dataset.part;
		if (!name || event.button !== 0) return;
		event.preventDefault();
		part(name).focus({ preventScroll: true });
		const at = (point: PointerEvent): void => {
			const rect = part(name).getBoundingClientRect();
			const x = (point.clientX - rect.left) / rect.width;
			const y = (point.clientY - rect.top) / rect.height;
			if (name === 'line') change(shape === 'Wheel' ? { value: unit(x) } : { hue: unit(x) * 359.99 });
			else if (name === 'ring') change({ hue: turn((Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI) });
			else if (shape === 'Wheel') change({ hue: turn((Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI), strong: unit(Math.hypot(x - 0.5, y - 0.5) * 2) });
			else change({ strong: unit(x), value: 1 - unit(y) });
		};
		const move = (next: PointerEvent): void => void (next.pointerId === event.pointerId && at(next));
		const end = (next: PointerEvent): void => {
			if (next.pointerId !== event.pointerId) return;
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
			onDone(fromHsv(hsv), false);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
		at(event);
	});
	element.addEventListener('keydown', (event) => {
		const name = (event.target as HTMLElement).dataset.part;
		const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
		if (!name || !step || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		event.stopPropagation();
		const by = event.shiftKey ? 0.1 : 0.01;
		const [x, y] = step as [number, number];
		if (name === 'ring' || (name === 'line' && shape !== 'Wheel')) change({ hue: turn(hsv.hue + (x + y) * by * 360) });
		else if (name === 'line') change({ value: unit(hsv.value + (x + y) * by) });
		else if (shape === 'Wheel') change({ hue: turn(hsv.hue + x * by * 360), strong: unit(hsv.strong + y * by) });
		else change({ strong: unit(hsv.strong + x * by), value: unit(hsv.value + y * by) });
		onDone(fromHsv(hsv), false);
	});
	element.addEventListener('click', (event) => {
		const target = event.target as Element;
		const picked = target.closest<HTMLElement>('[data-shape-pick]')?.dataset.shapePick as FieldShape | undefined;
		if (picked) {
			shape = picked;
			writeJson(shapeKey, shape);
			draw();
		} else if (dropper && target.closest('.oi-color-drop'))
			void new dropper().open().then(
				({ sRGBHex }) => {
					const hex = readColor(sRGBHex);
					if (!hex) return;
					change(toHsv(hex));
					onDone(hex, false);
				},
				() => undefined,
			);
	});
	const typed = (): string | undefined => {
		const hex = readColor(text.value);
		if (!hex) text.setAttribute('aria-invalid', 'true');
		return hex;
	};
	text.addEventListener('input', () => {
		const hex = readColor(text.value);
		text.toggleAttribute('aria-invalid', !hex && text.value.trim() !== '');
		if (!hex) return;
		hsv = toHsv(hex);
		draw();
		onInput(hex);
	});
	text.addEventListener('change', () => {
		const hex = readColor(text.value);
		if (hex) onDone(hex, false);
	});
	text.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		event.stopPropagation();
		const hex = typed();
		if (hex) onDone(hex, true);
	});
	draw();
	write();
	return {
		element,
		row: element.querySelector<HTMLElement>('.oi-color-code')!,
		hex: () => fromHsv(hsv),
		set(hex) {
			if (hex === fromHsv(hsv)) return;
			hsv = toHsv(hex);
			draw();
			write();
		},
		typed,
	};
}
