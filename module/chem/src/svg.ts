// Scene → SVG (+ HTML labels on top). One SVG unit = 1em, so drawings scale with the block's
// font size. Strokes use currentColor, so every theme applies. Every piece carries its source
// span (data-oi-s / data-oi-e) for click-to-edit.

import type { FormulaPiece } from './formula';
import type { Molecule } from './molecule';
import { line, number, paintMolecule, spanOf, strokeWidth, textPieces } from './paint';
import type { CurveArrow, PlacedArrow, PlacedText, Point, Scene } from './scene';
import { escapeHtml as escapeXml } from '@octaether/core-sdk';
import { barbLength, headBack, headLength, headShape, trimCurve } from '@octaether/module-board';

export interface RenderOption {
	/** Renders a label's inline text (Markdown, math) to HTML; `offset` = its source offset. */
	renderLabel(content: string, offset: number): string;
	resolveColor(value: string): string | undefined;
}

class Painter {
	readonly partList: string[] = [];

	constructor(
		readonly scene: Scene,
		readonly option: RenderOption,
	) {}

	/** Scene (em, y up) → SVG (em, y down). */
	point(x: number, y: number): Point {
		return { x: x - this.scene.box.minX, y: this.scene.box.maxY - y };
	}

	line(from: Point, to: Point, extra = ''): string {
		return line(from, to, extra);
	}

	/** Atoms, bonds, and electrons, drawn as the drawing tool draws them (paint.ts). */
	molecule(molecule: Molecule, unit: number, dx: number, dy: number): void {
		this.partList.push(...paintMolecule(molecule, (x, y) => this.point(x * unit + dx, y * unit + dy), unit, this.option));
	}

	/** A head as the Board draws its arrows (arrow.ts): a dart, or one barb, on the left of where it goes, for a fishhook or a harpoon. */
	head(tip: Point, from: Point, kind: 'Pair' | 'Fishhook' | 'Harpoon', side = 1): string {
		return headShape(tip, from, kind === 'Pair' ? 'Pair' : 'Half', 1, side);
	}

	schemeArrow(arrow: PlacedArrow): void {
		const from = this.point(arrow.from.x, arrow.from.y);
		const to = this.point(arrow.to.x, arrow.to.y);
		const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
		const nx = -(to.y - from.y) / length;
		const ny = (to.x - from.x) / length;
		const partList: string[] = [];
		if (arrow.type === '<=>') {
			const shift = (point: Point, distance: number): Point => ({ x: point.x + nx * distance, y: point.y + ny * distance });
			const top = [shift(from, -0.09), shift(to, -0.09)] as const;
			const bottom = [shift(to, 0.09), shift(from, 0.09)] as const;
			partList.push(this.line(top[0], top[1]), this.head(top[1], top[0], 'Harpoon', 1), this.line(bottom[0], bottom[1]), this.head(bottom[1], bottom[0], 'Harpoon', 1));
		} else {
			partList.push(this.line(from, to));
			if (arrow.type === '->' || arrow.type === '<->' || arrow.type === '-/>') partList.push(this.head(to, from, 'Pair'));
			if (arrow.type === '<-' || arrow.type === '<->') partList.push(this.head(from, to, 'Pair'));
			if (arrow.type === '-/>') {
				const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
				partList.push(this.line({ x: middle.x - 0.18, y: middle.y + 0.22 }, { x: middle.x + 0.18, y: middle.y - 0.22 }));
			}
		}
		this.partList.push(`<g class="oi-chem-arrow"${spanOf(arrow.span.start, arrow.span.end)}>${partList.join('')}</g>`);
		for (const label of [arrow.above, arrow.below]) if (label) this.text(label, 'oi-chem-condition');
	}

	text(text: PlacedText, className: string): void {
		const at = this.point(text.x, text.y);
		const pieceList: readonly FormulaPiece[] = text.pieceList;
		this.partList.push(`<text class="${className}" x="${number(at.x)}" y="${number(at.y)}"${spanOf(text.span.start, text.span.end)}>${textPieces(pieceList)}</text>`);
	}

	curve(curve: CurveArrow): void {
		const from = this.point(curve.from.x, curve.from.y);
		const control1 = this.point(curve.control1.x, curve.control1.y);
		const control2 = this.point(curve.control2.x, curve.control2.y);
		const to = this.point(curve.to.x, curve.to.y);
		const color = curve.color ? this.option.resolveColor(curve.color) : undefined;
		const style = color ? ` style="color: ${escapeXml(color)}"` : '';
		const kind = curve.kind === 'Fishhook' ? 'Fishhook' : 'Pair';
		// the line stops inside its head, so its round end never blunts the tip
		const inset = (kind === 'Fishhook' ? barbLength : headLength) * 0.7;
		const shaft = trimCurve({ from, control1, control2, to }, curve.head !== 'End' ? inset : 0, curve.head !== 'Start' ? inset : 0);
		const path = `<path d="M ${number(shaft.from.x)} ${number(shaft.from.y)} C ${number(shaft.control1.x)} ${number(shaft.control1.y)} ${number(shaft.control2.x)} ${number(shaft.control2.y)} ${number(shaft.to.x)} ${number(shaft.to.y)}" fill="none"/>`;
		const headList: string[] = [];
		if (curve.head !== 'Start') headList.push(this.head(to, headBack({ from, control1, control2, to }, kind === 'Fishhook' ? barbLength : headLength, true), kind));
		if (curve.head !== 'End') headList.push(this.head(from, headBack({ from, control1, control2, to }, kind === 'Fishhook' ? barbLength : headLength, false), kind));
		this.partList.push(`<g class="oi-chem-curve"${style}${spanOf(curve.span.start, curve.span.end)}>${path}${headList.join('')}</g>`);
	}
}

export function renderScene(scene: Scene, option: RenderOption): string {
	const painter = new Painter(scene, option);
	for (const placed of scene.moleculeList) painter.molecule(placed.molecule, placed.unit, placed.dx, placed.dy);
	for (const text of scene.textList) painter.text(text, text.plus ? 'oi-chem-plus' : 'oi-chem-text');
	for (const arrow of scene.arrowList) painter.schemeArrow(arrow);
	for (const curve of scene.curveList) painter.curve(curve);
	const width = scene.box.maxX - scene.box.minX;
	const height = scene.box.maxY - scene.box.minY;
	const labelList = scene.labelList.map((label) => {
		const at = painter.point(label.at.x, label.at.y);
		// the scene already placed the label clear of the drawing; this only picks the edge that touches `at`
		const translate = {
			Below: 'translate(-50%, 0)',
			Above: 'translate(-50%, -100%)',
			Left: 'translate(-100%, -50%)',
			Right: 'translate(0, -50%)',
			Center: 'translate(-50%, -50%)',
		}[label.side];
		const color = label.property.get('Color');
		const resolved = typeof color === 'string' ? option.resolveColor(color) : undefined;
		return `<div class="oi-chem-label" style="left: ${number(at.x)}em; top: ${number(at.y)}em; transform: ${translate};${resolved ? ` color: ${escapeXml(resolved)};` : ''}"><div class="oi-chem-label-text">${option.renderLabel(label.content, label.contentOffset)}</div></div>`;
	});
	return (
		`<div class="oi-chem-scene" style="width: ${number(width)}em; height: ${number(height)}em">` +
		// font-size lives on the inner group: on the <svg> itself it would also shrink the em-based size
		`<svg class="oi-chem-svg" viewBox="0 0 ${number(width)} ${number(height)}" style="width: ${number(width)}em; height: ${number(height)}em" role="img" aria-label="chemical drawing">` +
		`<g stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" font-size="1">${painter.partList.join('')}</g>` +
		'</svg>' +
		labelList.join('') +
		'</div>'
	);
}
