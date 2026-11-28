// The logo: a mark, drawn in a theme's own design. The official logo is the mark in Folio's design (flat,
// Swiss); each other built-in theme has a variant of its own (Classic's gold on black or ivory, Desk's sheet on a walnut
// desk, Dock's soft round button, Notebook's cover, Glass's frosted pane, Paper's letterpress, HighContrast's
// heavy lines), shown as the tab's icon in that theme. A theme of yours takes its base's design in its own colors.
// No imports, so a script outside the app can draw the logo's files from this same file.

/** The marks to choose the official one from: A Nib, B Red nib, C Swiss tile, D Facet, E Oi. */
export type MarkId = 'A' | 'B' | 'C' | 'D' | 'E';
/** The official mark: D, Facet (chosen 2026-11-27). The installed app's icon, the start screen, and every tab icon. */
export const officialMark: MarkId = 'D';
/** The themes with a design of their own; any other takes its base's, else Folio's. */
export const logoThemeList = ['Folio', 'Classic', 'Desk', 'Dock', 'Notebook', 'Glass', 'Paper', 'HighContrast'] as const;
export type LogoTheme = (typeof logoThemeList)[number];

/** The theme's colors the logo takes: its page, its text, its accent. */
export interface LogoColor {
	paper: string;
	ink: string;
	accent: string;
}

/** How a design draws a mark: its colors, the paint of its lines and accent (a color or a gradient), its line. */
export interface Pen extends LogoColor {
	/** What lines are painted with (`url(#gold-1)` in Classic). */
	line: string;
	/** What the accent is painted with (brass in Desk). */
	accentPaint: string;
	/** The line's width, in the mark's 512 units. */
	width: number;
	join: 'round' | 'miter';
	cap: 'round' | 'butt' | 'square';
	/** How strongly the nib's faces are tinted (0: not at all). */
	tint: number;
	/** The mark sits on its accent (C): the design fills its surface with the accent. */
	onAccent: boolean;
	/** Unique in its SVG: names its gradients and clips. */
	uid: string;
}

// The octahedron in a 512 box: its top, left, right, bottom tip, and the front's middle (the nib's breather hole).
const outline = 'M256 92 84 244 256 420 428 244Z';
const equator = 'M84 244 256 300 428 244';
const lowerFace = 'M84 244 256 300 256 420Z M428 244 256 300 256 420Z';
const leftLowerFace = 'M84 244 256 300 256 420Z';
const backEdge = 'M256 92 256 188 M84 244 256 188 428 244 M256 188 256 420';

/**
 * A line's look. The outline is one closed shape, so its corners are clean points (the octahedron's are 87° to 97°,
 * well inside the miter limit); a line inside it ends flat (`butt`) at a corner, within the outline's own stroke,
 * so no end sticks out past a corner.
 */
const stroke = (pen: Pen, paint: string, width = pen.width, cap: Pen['cap'] = pen.cap, fill = 'none'): string => `fill="${fill}" stroke="${paint}" stroke-width="${width}" stroke-linejoin="${pen.join}" stroke-linecap="${cap}" stroke-miterlimit="2.2"`;

// ---------------------------------------------------------------- B as exact shapes, not lines meeting

type Point = readonly [number, number];
type Line = readonly [Point, Point];
const top: Point = [256, 92];
const left: Point = [84, 244];
const right: Point = [428, 244];
const tip: Point = [256, 420];
const middle: Point = [256, 300];
const center: Point = [256, 256];

/** The line through a and b, moved by d toward the side `toward` is on. */
function shift(a: Point, b: Point, d: number, toward: Point): Line {
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	let nx = (b[1] - a[1]) / length;
	let ny = -(b[0] - a[0]) / length;
	if (nx * (toward[0] - a[0]) + ny * (toward[1] - a[1]) < 0) {
		nx = -nx;
		ny = -ny;
	}
	return [
		[a[0] + nx * d, a[1] + ny * d],
		[b[0] + nx * d, b[1] + ny * d],
	];
}

/** Where two lines cross. */
function meet([p1, p2]: Line, [p3, p4]: Line): Point {
	const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]);
	const a = p1[0] * p2[1] - p1[1] * p2[0];
	const b = p3[0] * p4[1] - p3[1] * p4[0];
	return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
}

/** A point just outside an edge (to move a line outward). */
const outside = (a: Point, b: Point): Point => [a[0] + b[0] - center[0], a[1] + b[1] - center[1]];
const polygon = (list: readonly Point[]): string => `M${list.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')}Z`;

/**
 * B's two shapes, worked out from the octahedron's lines and the line's width: the frame (its outline's top half,
 * the equator, the line down the middle, with its two upper faces as windows) and the nib (the lower half, up to
 * the equator's lower edge). They meet along one straight edge, the equator's lower edge carried out to the
 * outline, so every corner is a clean point. A round design rounds them by `round`, keeping their size.
 */
function nibShape(width: number, round: number): { frame: string; nib: string } {
	const h = width / 2;
	const out = h - round;
	const edge = (a: Point, b: Point): Line => shift(a, b, out, outside(a, b));
	// the outer corners
	const topEdge = [edge(top, left), edge(top, right)] as const;
	const lowEdge = [edge(left, tip), edge(right, tip)] as const;
	const outerTop = meet(topEdge[0], topEdge[1]);
	const outerLeft = meet(topEdge[0], lowEdge[0]);
	const outerRight = meet(topEdge[1], lowEdge[1]);
	const outerTip = meet(lowEdge[0], lowEdge[1]);
	// the equator's lower edge: where the nib starts (the frame goes a little under it, so no seam shows)
	const under = (d: number): Point[] => {
		const leftLow = shift(left, middle, d, tip);
		const rightLow = shift(middle, right, d, tip);
		return [meet(leftLow, lowEdge[0]), meet(leftLow, rightLow), meet(rightLow, lowEdge[1])];
	};
	const [nibLeft, nibMiddle, nibRight] = under(h + round);
	const frameLow = under(h + round + 3);
	// the windows: each upper face, its edges moved in by the line's half width
	const window = (side: Point): Point[] => {
		// (a round design's stroke eats `round` into the window, so it is cut that much larger)
		const outer = shift(top, side, h - round, center);
		const equatorTop = shift(side, middle, h - round, top);
		const spine = shift(middle, top, h - round, side);
		return [meet(outer, equatorTop), meet(equatorTop, spine), meet(spine, outer)];
	};
	return {
		frame: polygon([outerLeft, outerTop, outerRight, frameLow[2]!, frameLow[1]!, frameLow[0]!]) + polygon(window(left)) + polygon(window(right)),
		nib: polygon([nibLeft!, nibMiddle!, nibRight!, outerTip]),
	};
}

/** Each mark, in a 512 box, drawn with a design's pen. */
export const markDraw: Readonly<Record<MarkId, (pen: Pen) => string>> = {
	// the octahedron in lines, the nib's slit and breather hole in the accent, its lower faces tinted
	A: (pen) =>
		(pen.tint ? `<path d="${lowerFace}" fill="${pen.accentPaint}" fill-opacity="${pen.tint}"/>` : '') +
		// the slit under the outline, so the tip's corner covers its end
		`<path d="M256 300 256 420" ${stroke(pen, pen.accentPaint, pen.width, 'butt')}/>` +
		`<path d="${outline}" ${stroke(pen, pen.line)}/>` +
		`<path d="${equator} M256 92 256 300" ${stroke(pen, pen.line, pen.width, 'butt')}/>` +
		`<circle cx="256" cy="300" r="${pen.width * 1.1}" fill="${pen.paper}" stroke="${pen.accentPaint}" stroke-width="${pen.width * 0.72}"/>`,
	// the top half in lines, the lower half a solid nib with its slit cut out
	B: (pen) => {
		// two exact shapes (see nibShape); a round design rounds their corners with a stroke of their own color
		const round = pen.join === 'round' ? pen.width * 0.2 : 0;
		const { frame, nib } = nibShape(pen.width, round);
		const edge = (paint: string): string => (round ? ` stroke="${paint}" stroke-width="${round * 2}" stroke-linejoin="round"` : '');
		return (
			`<path d="${frame}" fill="${pen.line}" fill-rule="evenodd"${edge(pen.line)}/>` +
			`<path d="${nib}" fill="${pen.accentPaint}"${edge(pen.accentPaint)}/>` +
			`<path d="M256 ${300 + pen.width * 0.8} 256 404" stroke="${pen.paper}" stroke-width="${pen.width * 0.72}" stroke-linecap="round"/>` +
			`<circle cx="256" cy="304" r="${pen.width}" fill="${pen.paper}"/>`
		);
	},
	// on its accent: the octahedron in the page's color, its faces lightly lit
	C: (pen) =>
		`<path d="${lowerFace}" fill="${pen.paper}" fill-opacity="0.2"/>` +
		`<path d="${outline}" ${stroke(pen, pen.paper, pen.width * 1.1)}/>` +
		`<path d="${equator} M256 92 256 420" ${stroke(pen, pen.paper, pen.width * 1.1, 'butt')}/>` +
		`<circle cx="256" cy="300" r="${pen.width * 1.15}" fill="${pen.accentPaint}" stroke="${pen.paper}" stroke-width="${pen.width * 0.8}"/>`,
	// a solid crystal, its faces parted by fine lines, the lower left one in the accent
	D: (pen) =>
		`<path d="${outline}" ${stroke(pen, pen.line, pen.width * 0.7, pen.cap, pen.line)}/>` +
		`<path d="${leftLowerFace}" fill="${pen.accentPaint}"/>` +
		`<path d="${equator} M256 92 256 420" fill="none" stroke="${pen.paper}" stroke-width="${pen.width * 0.42}" stroke-linecap="round"/>` +
		`<circle cx="256" cy="300" r="${+(pen.width * 0.85).toFixed(2)}" fill="${pen.paper}"/>`,
	// OI: a round O, and an i whose dot is the octahedron seen from the front
	E: (pen) =>
		`<circle cx="200" cy="296" r="108" fill="none" stroke="${pen.line}" stroke-width="${pen.width * 2}"/>` +
		`<rect x="${378 - pen.width}" y="206" width="${pen.width * 2}" height="198" rx="${pen.join === 'round' ? pen.width : 4}" fill="${pen.line}"/>` +
		`<path d="M378 82 412 132 378 182 344 132Z" fill="${pen.accentPaint}"/>`,
};

/** Whether a mark is the octahedron (its hidden back edges can show through, as on octaether.com). */
const isCrystal = (mark: MarkId | 'Custom'): boolean => mark === 'A' || mark === 'B' || mark === 'C';

/** Black or white, whichever stands out more on a #rrggbb color. */
function contrastInk(hex: string): string {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const c = parseInt(hex.slice(at, at + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
	return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? '#000000' : '#ffffff';
}

/** The mark placed on a design's surface: centered at (x, y), at a scale of the 512 box. */
const place = (x: number, y: number, scale: number, body: string): string => `<g transform="translate(${x} ${y}) scale(${scale}) translate(-256 -256)">${body}</g>`;

const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`;

let uidCount = 0;

/**
 * A mark in a theme's design and mode, in that theme's colors (yours, for a theme of yours). `draw` may be a
 * mark of its own (the design files' Chinese monogram); `onAccent` then says whether it sits on the accent.
 */
export function logoSvg(mark: MarkId | ((pen: Pen) => string), theme: LogoTheme, mode: 'Light' | 'Dark', color: LogoColor, option: { onAccent?: boolean } = {}): string {
	const uid = `oi${++uidCount}`;
	const draw = typeof mark === 'function' ? mark : markDraw[mark];
	const id = typeof mark === 'function' ? 'Custom' : mark;
	const onAccent = option.onAccent ?? id === 'C';
	const dark = mode === 'Dark';
	const base: Pen = { ...color, line: color.ink, accentPaint: color.accent, width: 26, join: 'round', cap: 'round', tint: 0.16, onAccent, uid };
	switch (theme) {
		case 'Classic': {
			// octaether.com's gold: on black when dark, on ivory (gold foil on a letterhead) when light; the hidden edges
			// faintly through; Facet's nib face in a deeper bronze, so it shows against the gold
			const gold = `<linearGradient id="${uid}g" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#e6c76a"/><stop offset="0.55" stop-color="#c8a032"/><stop offset="1" stop-color="#9a7720"/></linearGradient>`;
			const bronze = `<linearGradient id="${uid}d" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9c7621"/><stop offset="1" stop-color="#5e440e"/></linearGradient>`;
			const tile = dark ? '#0c0b09' : '#f6efdf';
			const pen: Pen = { ...base, paper: onAccent ? '#c8a032' : tile, ink: '#e6c76a', accent: '#c8a032', line: onAccent ? '#0c0b09' : `url(#${uid}g)`, accentPaint: id === 'D' ? `url(#${uid}d)` : `url(#${uid}g)`, width: 18, tint: 0.12 };
			const surface = onAccent ? `url(#${uid}g)` : tile;
			const back = isCrystal(id) && !onAccent ? `<path d="${backEdge}" fill="none" stroke="#c8a032" stroke-opacity="0.26" stroke-width="8" stroke-linecap="round"/>` : '';
			return svg(`<defs>${gold}${bronze}</defs><rect width="512" height="512" rx="112" fill="${surface}"/>${back}${draw(onAccent ? { ...pen, paper: '#0c0b09', accentPaint: '#0c0b09' } : pen)}`);
		}
		case 'Desk': {
			// a sheet of paper on a walnut desk, the nib in brass; at night the desk darkens but the sheet stays a
			// lamp-lit cream (a dark sheet would vanish into the wood, and the icon would look smaller)
			const wood = dark ? ['#2b1d12', '#140d07'] : ['#70492c', '#3b2615'];
			const paper = dark ? '#e9dcc3' : color.paper;
			const ink = dark ? '#2a241c' : color.ink;
			const sheet = onAccent ? `url(#${uid}b)` : paper;
			const brass = `<linearGradient id="${uid}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark ? '#f0c878' : '#d9ac56'}"/><stop offset="1" stop-color="${dark ? '#b07a28' : '#7f5512'}"/></linearGradient>`;
			const grain = [120, 210, 330, 430].map((y, index) => `<path d="M-20 ${y} C 140 ${y - 24 + index * 6} 320 ${y + 26} 540 ${y - 8}" fill="none" stroke="#000" stroke-opacity="0.13" stroke-width="5"/>`).join('');
			const pen: Pen = { ...base, accentPaint: `url(#${uid}b)`, line: ink, paper: onAccent ? (dark ? '#2a241c' : '#fffdf9') : paper, width: 34, tint: 0.2 };
			return svg(
				`<defs>${brass}<linearGradient id="${uid}w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${wood[0]}"/><stop offset="1" stop-color="${wood[1]}"/></linearGradient></defs>` +
					`<rect width="512" height="512" rx="104" fill="url(#${uid}w)"/>${grain}` +
					`<g transform="rotate(-5 256 256)"><rect x="96" y="76" width="332" height="372" rx="12" fill="#000" fill-opacity="0.32" transform="translate(10 14)"/><rect x="96" y="76" width="332" height="372" rx="12" fill="${sheet}"/>` +
					place(262, 262, 0.6, draw(pen)) +
					'</g>',
			);
		}
		case 'Dock': {
			// a soft round button in sage, everything rounded
			const button = dark ? ['#243024', '#151a15'] : ['#f3f6f1', '#d6e2d2'];
			const pen: Pen = { ...base, width: 32, tint: 0.3, paper: onAccent ? (dark ? '#121512' : '#ffffff') : button[0]! };
			return svg(
				`<defs><linearGradient id="${uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${button[0]}"/><stop offset="1" stop-color="${button[1]}"/></linearGradient></defs>` +
					`<circle cx="256" cy="256" r="248" fill="${onAccent ? color.accent : `url(#${uid}s)`}"/>` +
					`<circle cx="256" cy="256" r="236" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.08 : 0.7}" stroke-width="6"/>` +
					place(256, 262, 0.74, draw(pen)),
			);
		}
		case 'Notebook': {
			// a notebook's cover: a spine with rings, colored section tabs, a page with the mark
			const cover = dark ? '#5c1d33' : color.accent;
			const spine = dark ? '#43142a' : '#86264a';
			const page = onAccent ? color.accent : dark ? '#1f1a1c' : '#ffffff';
			const pen: Pen = { ...base, paper: onAccent ? '#ffffff' : page, width: 36, tint: 0.18 };
			const tab = [['#e8a33d', 96], ['#4a8fd1', 196], ['#5aa36b', 296]].map(([fill, y]) => `<rect x="440" y="${y}" width="60" height="78" rx="10" fill="${fill}"/>`).join('');
			const ring = [150, 256, 362].map((y) => `<circle cx="60" cy="${y}" r="15" fill="${dark ? '#211c1f' : '#f4f0f2'}"/>`).join('');
			const body = `<rect width="512" height="512" rx="36" fill="${cover}"/>${tab}<rect width="476" height="512" rx="36" fill="${cover}"/><rect width="112" height="512" rx="36" fill="${spine}"/><rect x="76" width="36" height="512" fill="${spine}"/>${ring}`;
			// Facet is pressed straight into the cover, as a foil stamp: the crystal in the page's white, its fine
			// lines in the cover, the nib's face in the spine's deeper color
			if (id === 'D') return svg(body + place(291, 256, 0.64, draw({ ...pen, line: dark ? '#ede6ea' : '#ffffff', paper: cover, accentPaint: spine })));
			return svg(`${body}<rect x="132" y="52" width="318" height="408" rx="14" fill="${page}"/>` + place(291, 262, 0.58, draw(pen)));
		}
		case 'Glass': {
			// a frosted pane over a warm wallpaper, the mark in light with a lit rim
			const wall = dark ? ['#4a3352', '#2a1d2b', '#120e0d'] : ['#ffd7a8', '#ec9467', '#9a5c8e'];
			const pen: Pen = { ...base, paper: onAccent ? '#ffffff' : dark ? '#3a2c3a' : '#f3b48e', line: '#ffffff', accentPaint: color.accent, width: 30, tint: 0.3 };
			const lit = { ...pen, accentPaint: '#ffffff' };
			return svg(
				`<defs><linearGradient id="${uid}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${wall[0]}"/><stop offset="0.55" stop-color="${wall[1]}"/><stop offset="1" stop-color="${wall[2]}"/></linearGradient>` +
					`<linearGradient id="${uid}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.15"/><stop offset="1" stop-color="#fff" stop-opacity="0.55"/></linearGradient></defs>` +
					`<rect width="512" height="512" rx="112" fill="url(#${uid}a)"/>` +
					`<rect x="60" y="60" width="392" height="392" rx="92" fill="${onAccent ? color.accent : '#ffffff'}" fill-opacity="${onAccent ? 0.82 : dark ? 0.12 : 0.26}"/>` +
					`<rect x="60" y="60" width="392" height="392" rx="92" fill="none" stroke="url(#${uid}r)" stroke-width="5"/>` +
					`<ellipse cx="170" cy="118" rx="110" ry="34" fill="#fff" fill-opacity="${dark ? 0.08 : 0.22}" transform="rotate(-18 170 118)"/>` +
					place(256, 262, 0.7, draw(id === 'D' || id === 'E' || id === 'Custom' ? lit : pen)),
			);
		}
		case 'Paper': {
			// letterpress: a printed double rule, the mark printed twice, its accent pass a little off register
			const pen: Pen = { ...base, width: 26, join: 'miter', cap: 'butt', tint: 0 };
			const plate = (paint: string, part: Pen): string => draw({ ...part, line: paint, ink: paint });
			const offPen: Pen = { ...pen, accentPaint: color.accent, paper: 'none' };
			return svg(
				`<rect width="512" height="512" rx="40" fill="${onAccent ? color.accent : color.paper}"/>` +
					`<rect x="30" y="30" width="452" height="452" rx="16" fill="none" stroke="${onAccent ? color.paper : color.ink}" stroke-width="5"/>` +
					`<rect x="44" y="44" width="424" height="424" rx="8" fill="none" stroke="${onAccent ? color.paper : color.ink}" stroke-width="1.6"/>` +
					(onAccent ? '' : `<g opacity="0.5">${place(264, 268, 0.66, plate(color.accent, offPen))}</g>`) +
					place(256, 260, 0.66, draw(onAccent ? { ...pen, paper: color.paper, accentPaint: color.accent } : pen)),
			);
		}
		case 'HighContrast': {
			// heavy lines and a hard border; the accent only where it means something
			const pen: Pen = { ...base, width: 40, join: 'miter', cap: 'square', tint: 0 };
			// Facet on a tile of the vivid accent (a small face of it is hard to see): the crystal in whichever of black
			// and white stands out on the accent, its nib face in the other, its fine lines in the accent
			if (id === 'D') {
				const onBright = contrastInk(color.accent);
				const crystal = { ...pen, line: onBright, accentPaint: onBright === '#000000' ? '#ffffff' : '#000000', paper: color.accent };
				return svg(`<rect width="512" height="512" rx="28" fill="${color.accent}"/><rect x="14" y="14" width="484" height="484" rx="18" fill="none" stroke="${color.ink}" stroke-width="20"/>` + place(256, 258, 0.78, draw(crystal)));
			}
			return svg(`<rect width="512" height="512" rx="28" fill="${onAccent ? color.accent : color.paper}"/><rect x="14" y="14" width="484" height="484" rx="18" fill="none" stroke="${color.ink}" stroke-width="20"/>` + place(256, 258, 0.78, draw(onAccent ? { ...pen, paper: color.ink === '#000000' ? '#ffffff' : color.paper } : pen)));
		}
		default: {
			// Folio, the official logo: flat and Swiss, nearly square corners, sharp joins
			const pen: Pen = { ...base, width: 26, join: 'miter', cap: 'square' };
			return svg(`<rect width="512" height="512" rx="64" fill="${onAccent ? color.accent : color.paper}"/>${draw(pen)}`);
		}
	}
}

/** The design a theme's logo takes: its own, its base's, or Folio's. */
export function logoThemeOf(name: string, baseOf: (name: string) => string | undefined): LogoTheme {
	let at: string | undefined = name;
	for (let step = 0; at && step < 8; step++) {
		if ((logoThemeList as readonly string[]).includes(at)) return at as LogoTheme;
		at = baseOf(at);
	}
	return 'Folio';
}
