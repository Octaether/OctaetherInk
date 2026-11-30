// Atoms, bonds, and electrons → SVG: the one drawing of a molecule, used by the note (svg.ts, a whole
// scene) and by the drawing tool (editor.ts, at its zoom). Everything here is in em with y pointing
// down; the caller says where each atom goes (`place`), and an SVG unit of 1em (the note), or a
// transform that scales em to screen px (the drawing tool), sets the size. Strokes use currentColor
// at `strokeWidth`, and labels are `font-size: 1`, so both draw the same lines, dots, and text.

import { escapeHtml as escapeXml } from '@octaether/core-sdk';
import { characterWidth } from './formula';
import { type Atom, type Bond, type ElectronGroup, type LabelPiece, type Molecule, edgeDistance } from './molecule';

export interface Point {
	x: number;
	y: number;
}

/** Line width (em). */
export const strokeWidth = 0.058;
/** A lone pair's or single electron's dot (em), and half the gap between a pair's two dots. */
export const dotRadius = 0.062;
export const pairGap = 0.14;
/** How far beyond the label's edge the electrons sit (em). */
export const electronGap = 0.17;
/** A double bond's lines apart from its middle (em); a ring's inner line apart from the ring bond. */
export const doubleGap = 0.075;
export const ringInset = 0.16;
export const tripleGap = 0.12;
/** Half the width of a wedge's (or a hash's) wide end (em). */
export const wedgeWidth = 0.14;
/** One hash line per this much bond (em). */
export const hashStep = 0.16;

export function number(value: number): string {
	return (Math.round(value * 1000) / 1000).toString();
}

export function spanOf(start: number, end: number): string {
	return ` data-oi-s="${start}" data-oi-e="${end}"`;
}

export function line(from: Point, to: Point, extra = ''): string {
	return `<line x1="${number(from.x)}" y1="${number(from.y)}" x2="${number(to.x)}" y2="${number(to.y)}"${extra}/>`;
}

/** How high a formal charge sits (em above the baseline): above other superscripts, clear of a pair's dots beside the atom. */
export const chargeLift = 0.76;

/**
 * Text with sub/superscripts as tspans (dy shifts work in every engine, unlike baseline-shift). The last piece
 * may be a charge: `lastShift` em more to its left, and raised to `lastLift` em instead of a superscript's 0.45.
 */
export function textPieces(pieceList: readonly { text: string; kind: string }[], lastShift = 0, lastLift?: number): string {
	let shift = 0;
	let out = '';
	pieceList.forEach((piece, index) => {
		const last = index === pieceList.length - 1;
		const target = piece.kind === 'Sub' ? 0.3 : piece.kind === 'Sup' ? -(last && lastLift !== undefined ? lastLift : 0.45) : 0;
		const size = piece.kind === 'Sub' || piece.kind === 'Sup' ? ' font-size="0.7"' : '';
		const dy = target - shift;
		shift = target;
		const dx = last && lastShift > 0 ? ` dx="${number(lastShift)}"` : '';
		out += `<tspan${dx}${dy !== 0 ? ` dy="${number(dy)}"` : ''}${size}>${escapeXml(piece.text)}</tspan>`;
	});
	return out;
}

/** A label's trailing charge (a superscript +, −, ⊕, ⊖, or 2+ after the atom) and its width (em), if it ends with one. */
export function trailingCharge(atom: Pick<Atom, 'pieceList'>): { width: number } | undefined {
	const last = atom.pieceList[atom.pieceList.length - 1];
	if (!last || atom.pieceList.length < 2 || last.kind !== 'Sup' || !/^\d*[+\u2212\u2295\u2296-]$/.test(last.text)) return undefined;
	return { width: [...last.text].reduce((sum, character) => sum + characterWidth(character) * 0.7, 0) };
}

/**
 * How far from an atom's centre its electrons start (em, along ux, uy): the edge of the label without its
 * trailing charge, so lone pairs sit right at the atom (Ö:⁻), the pattern people know, and the charge goes beyond.
 */
export function electronEdge(atom: Atom, ux: number, uy: number): number {
	const charge = trailingCharge(atom);
	return edgeDistance(charge ? { ...atom, width: atom.width - charge.width } : atom, ux, uy);
}

/** The main element of an atom's label: its first symbol other than hydrogen (H_3C: C, OH: O), else H. */
export function mainElement(label: string): string {
	const symbolList = label.replace(/\\[a-zA-Z]+\{[^}]*\}/g, '').match(/[A-Z][a-z]?/g) ?? [];
	return symbolList.find((symbol) => symbol !== 'H') ?? symbolList[0] ?? '';
}

/** Pulls a bond end back from a labelled atom at `from` toward `toward`, so the line stops at the label's edge. */
export function trimEnd(atom: Pick<Atom, 'label' | 'width' | 'anchor'>, from: Point, toward: Point): Point {
	if (atom.label === '') return from;
	const dx = toward.x - from.x;
	const dy = toward.y - from.y;
	const length = Math.hypot(dx, dy) || 1;
	const cos = dx / length;
	const sin = dy / length;
	const horizontal = cos > 0 ? atom.width - atom.anchor + 0.08 : atom.anchor + 0.08;
	const distance = Math.min(Math.abs(cos) * horizontal + Math.abs(sin) * 0.52, length * 0.45);
	return { x: from.x + cos * distance, y: from.y + sin * distance };
}

/**
 * A double bond's two lines from `a` to `b` (already trimmed): in a ring, the bond itself and a shorter
 * line inside, toward `ringCenter`; elsewhere two lines centred on the bond. The second one is the one a
 * dashed double bond dashes.
 */
export function doubleBondLine(a: Point, b: Point, ringCenter: Point | undefined): [[Point, Point], [Point, Point]] {
	const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
	const nx = -(b.y - a.y) / length;
	const ny = (b.x - a.x) / length;
	const offset = (point: Point, distance: number): Point => ({ x: point.x + nx * distance, y: point.y + ny * distance });
	if (ringCenter) {
		const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		const side = (ringCenter.x - middle.x) * nx + (ringCenter.y - middle.y) * ny > 0 ? 1 : -1;
		const shrink = (point: Point, toward: Point): Point => ({ x: point.x + (toward.x - point.x) * 0.14, y: point.y + (toward.y - point.y) * 0.14 });
		return [
			[a, b],
			[offset(shrink(a, b), ringInset * side), offset(shrink(b, a), ringInset * side)],
		];
	}
	return [
		[offset(a, doubleGap), offset(b, doubleGap)],
		[offset(a, -doubleGap), offset(b, -doubleGap)],
	];
}

/** Where an atom's electrons at `angle` (degrees, y up) sit: their centre, and the direction across a pair (y down). */
export function electronPlace(atom: Atom, at: Point, angle: number): { center: Point; across: Point } {
	const radian = (angle * Math.PI) / 180;
	const ux = Math.cos(radian);
	const uy = Math.sin(radian);
	const distance = electronEdge(atom, ux, uy) + electronGap;
	return { center: { x: at.x + ux * distance, y: at.y - uy * distance }, across: { x: uy, y: ux } };
}

/** The dots' centres of an electron group (one for a single electron, two for a pair, none for a bar). */
export function electronDotList(atom: Atom, at: Point, group: ElectronGroup): Point[] {
	const { center, across } = electronPlace(atom, at, group.angle);
	const dot = (offset: number): Point => ({ x: center.x + across.x * offset, y: center.y + across.y * offset });
	return group.kind === 'Single' ? [dot(0)] : group.kind === 'Pair' ? [dot(pairGap), dot(-pairGap)] : [];
}

export interface PaintOption {
	resolveColor(value: string): string | undefined;
	/** More attributes on a bond's group (the drawing tool marks its bonds), by the bond's index. */
	bondAttribute?(index: number): string;
}

/**
 * A molecule's markup: aromatic circles, bonds, then each atom's electrons and label. `place` turns the
 * molecule's coordinates (bond units, y up) into the drawing's (em, y down); `unit` is a bond in em.
 */
export function paintMolecule(molecule: Molecule, place: (x: number, y: number) => Point, unit: number, option: PaintOption): string[] {
	const partList: string[] = [];
	const position = (atom: Atom): Point => place(atom.x, atom.y);
	for (const ring of molecule.ringList) {
		if (!ring.aromatic) continue;
		const center = place(ring.x, ring.y);
		partList.push(`<circle cx="${number(center.x)}" cy="${number(center.y)}" r="${number(ring.radius * unit)}" fill="none"${spanOf(ring.span.start, ring.span.end)}/>`);
	}
	molecule.bondList.forEach((bond, index) => {
		if (!bond.hidden) partList.push(paintBond(molecule, bond, position, place, option, index));
	});
	for (const atom of molecule.atomList) {
		const at = position(atom);
		const color = atom.color ? option.resolveColor(atom.color) : undefined;
		const start = partList.length;
		for (const group of atom.electronList) partList.push(paintElectron(atom, at, group));
		if (atom.label !== '' && atom.pieceList.length > 0) {
			// an atom of no color of its own takes the theme's, by its main element (OH: oxygen)
			const own = color ? '' : ` oi-chem-plain" data-element="${escapeXml(mainElement(atom.label))}`;
			partList.push(`<text class="oi-chem-atom${own}" x="${number(at.x - atom.anchor)}" y="${number(at.y + 0.36)}"${spanOf(atom.span.start, atom.span.end)}>${textPieces(atom.pieceList as LabelPiece[], chargeShift(atom, at), trailingCharge(atom) ? chargeLift : undefined)}</text>`);
		}
		// a colored atom: its label and electrons in one group of that color
		if (color && partList.length > start) partList.splice(start, Infinity, `<g style="color: ${escapeXml(color)}">${partList.slice(start).join('')}</g>`);
	}
	return partList;
}

/** How far a trailing charge moves right (em) to clear electrons drawn on the atom's right (Ö:⁻ rather than Ö⁻ over the dots). */
export function chargeShift(atom: Atom, at: Point): number {
	const charge = trailingCharge(atom);
	if (!charge) return 0;
	// where the charge is now: right after the rest of the label, raised (y down: from the baseline at +0.36)
	const start = at.x - atom.anchor + atom.width - charge.width;
	const bottom = at.y + 0.36 - chargeLift + 0.05;
	const top = bottom - 0.6;
	let reach = -Infinity;
	for (const group of atom.electronList) {
		if (Math.cos((group.angle * Math.PI) / 180) < 0.3) continue;
		const { center, across } = electronPlace(atom, at, group.angle);
		const pointList = group.kind === 'Bar' ? [center, { x: center.x + across.x * 0.2, y: center.y + across.y * 0.2 }, { x: center.x - across.x * 0.2, y: center.y - across.y * 0.2 }] : electronDotList(atom, at, group);
		// only dots as high as the charge are in its way; the pair beside the atom sits under it
		for (const point of pointList) if (point.y + dotRadius > top && point.y - dotRadius < bottom) reach = Math.max(reach, point.x + dotRadius);
	}
	return reach === -Infinity ? 0 : Math.max(0, reach + 0.06 - start);
}

/** A lone pair (two dots), a single electron (one dot), or a bar, just outside the atom's label. */
function paintElectron(atom: Atom, at: Point, group: ElectronGroup): string {
	const { center, across } = electronPlace(atom, at, group.angle);
	const shape =
		group.kind === 'Bar'
			? line({ x: center.x - across.x * 0.2, y: center.y - across.y * 0.2 }, { x: center.x + across.x * 0.2, y: center.y + across.y * 0.2 })
			: electronDotList(atom, at, group)
					.map((dot) => `<circle cx="${number(dot.x)}" cy="${number(dot.y)}" r="${dotRadius}" fill="currentColor" stroke="none"/>`)
					.join('');
	return `<g class="oi-chem-electron"${spanOf(atom.span.start, atom.span.end)}>${shape}</g>`;
}

function paintBond(molecule: Molecule, bond: Bond, position: (atom: Atom) => Point, place: (x: number, y: number) => Point, option: PaintOption, index: number): string {
	const fromAtom = molecule.atomList[bond.from]!;
	const toAtom = molecule.atomList[bond.to]!;
	const a0 = position(fromAtom);
	const b0 = position(toAtom);
	const a = trimEnd(fromAtom, a0, b0);
	const b = trimEnd(toAtom, b0, a0);
	const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
	const nx = -(b.y - a.y) / length;
	const ny = (b.x - a.x) / length;
	const offset = (point: Point, distance: number): Point => ({ x: point.x + nx * distance, y: point.y + ny * distance });
	const partList: string[] = [];
	// partial bonds (transition states) and highlighted bonds
	const dash = bond.dash === 'Dashed' ? ' stroke-dasharray="0.16 0.12"' : bond.dash === 'Dotted' ? ' stroke-dasharray="0.001 0.14"' : '';
	const color = bond.color ? (/^[A-Z]/.test(bond.color) ? option.resolveColor(bond.color) : bond.color) : undefined;
	const style = color ? ` style="color: ${escapeXml(color)}"` : '';
	switch (bond.kind) {
		case 'Single':
			partList.push(line(a, b, dash));
			break;
		case 'Double': {
			// a dashed double bond is one solid line and one dashed line (delocalised)
			const [first, second] = doubleBondLine(a, b, bond.ringCenter ? place(bond.ringCenter.x, bond.ringCenter.y) : undefined);
			partList.push(line(first[0], first[1]), line(second[0], second[1], dash));
			break;
		}
		case 'Triple':
			partList.push(line(a, b, dash), line(offset(a, tripleGap), offset(b, tripleGap), dash), line(offset(a, -tripleGap), offset(b, -tripleGap), dash));
			break;
		case 'WedgeFront':
		case 'WedgeBack':
		case 'HollowFront':
		case 'HollowBack': {
			const [narrow, wide] = bond.kind.endsWith('Front') ? [a, b] : [b, a];
			const fill = bond.kind.startsWith('Hollow') ? ' fill="none"' : ' fill="currentColor"';
			const pointList = [narrow, offset(wide, wedgeWidth), offset(wide, -wedgeWidth)].map((point) => `${number(point.x)},${number(point.y)}`).join(' ');
			partList.push(`<polygon points="${pointList}"${fill} stroke-linejoin="round"/>`);
			break;
		}
		case 'DashFront':
		case 'DashBack': {
			const [narrow, wide] = bond.kind === 'DashFront' ? [a, b] : [b, a];
			const count = Math.max(4, Math.round(length / hashStep));
			for (let step = 1; step <= count; step++) {
				const share = step / count;
				const point = { x: narrow.x + (wide.x - narrow.x) * share, y: narrow.y + (wide.y - narrow.y) * share };
				partList.push(line(offset(point, wedgeWidth * share), offset(point, -wedgeWidth * share)));
			}
			break;
		}
	}
	return `<g class="oi-chem-bond"${style}${spanOf(bond.span.start, bond.span.end)}${option.bondAttribute?.(index) ?? ''}>${partList.join('')}</g>`;
}
