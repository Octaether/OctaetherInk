// The numeric pieces under every plot: from numbers to pixels and back, curves and regions sampled,
// contours and 3D curves, nice axis steps, gradients, and numbers written back into the source.

import { describe, expect, it } from 'vitest';
import { gradientCss, gradientRgb } from '../src/field';
import { contourList, curveList, fromBox, toBox } from '../src/mesh';
import { niceStep } from '../src/parse';
import { type Viewport, fromPixelX, fromPixelY, pathOf, sampleCurve, segmentPathOf, shadeRegion, toPixelX, toPixelY } from '../src/sample';
import { numberText } from '../src/source';

const view: Viewport = { xMin: -2, xMax: 2, yMin: -1, yMax: 1, width: 400, height: 200 };

describe('pixels', () => {
	it('a point to pixels and back is the point; y grows down on screen', () => {
		for (const [x, y] of [
			[0, 0],
			[-2, 1],
			[1.5, -0.25],
		] as const) {
			expect(fromPixelX(view, toPixelX(view, x))).toBeCloseTo(x, 10);
			expect(fromPixelY(view, toPixelY(view, y))).toBeCloseTo(y, 10);
		}
		expect(toPixelX(view, -2)).toBe(0);
		expect(toPixelY(view, 1)).toBe(0);
		expect(toPixelY(view, -1)).toBe(200);
	});
});

describe('sampling', () => {
	it('a circle sampled as a curve stays on the circle, closed', () => {
		const lineList = sampleCurve((t) => [Math.cos(t), Math.sin(t)], 0, 2 * Math.PI, { ...view, xMin: -2, xMax: 2, yMin: -2, yMax: 2, width: 400, height: 400 });
		const pointList = lineList.flat();
		expect(pointList.length).toBeGreaterThan(40);
		for (let index = 0; index < pointList.length; index += 2) {
			const x = (pointList[index]! / 400) * 4 - 2;
			const y = 2 - (pointList[index + 1]! / 400) * 4;
			expect(Math.hypot(x, y)).toBeCloseTo(1, 1);
		}
	});

	it('a region shades the cells inside it, as rectangles in rows', () => {
		const rectList = shadeRegion((x) => x > 0, view, 10);
		expect(rectList.length % 4).toBe(0);
		// one run per row, from the middle to the right edge
		const rowCount = 200 / 10;
		expect(rectList.length / 4).toBe(rowCount);
		for (let index = 0; index < rectList.length; index += 4) {
			expect(rectList[index]).toBe(200);
			expect(rectList[index + 2]).toBe(200);
		}
		expect(shadeRegion(() => false, view)).toEqual([]);
		// a condition that throws is outside, not an error
		expect(
			shadeRegion(() => {
				throw new Error('no');
			}, view),
		).toEqual([]);
	});

	it('polylines and segments as SVG path data, rounded', () => {
		expect(pathOf([[0, 0, 10.04, 5.06]])).toBe('M0 0L10 5.1');
		expect(pathOf([])).toBe('');
		// each piece on its own (joinSegment joins them first where a dash must run on)
		expect(segmentPathOf([0, 0, 1, 1, 1, 1, 2, 0])).toBe('M0 0L1 1M1 1L2 0');
	});
});

describe('3D and contours', () => {
	it('to the unit box and back', () => {
		expect(toBox(5, [0, 10])).toBe(0);
		expect(toBox(0, [0, 10])).toBe(-1);
		expect(fromBox(1, [0, 10])).toBe(10);
		expect(fromBox(toBox(3.7, [-2, 8]), [-2, 8])).toBeCloseTo(3.7, 10);
	});

	it('the contour x² + y² − 1 = 0 lies on the unit circle, at the height asked', () => {
		const box = { x: [-2, 2] as [number, number], y: [-2, 2] as [number, number], z: [0, 4] as [number, number] };
		const pieceList = contourList((x, y) => x * x + y * y - 1, box, 0.5, 48);
		expect(pieceList.length).toBeGreaterThan(0);
		for (const piece of pieceList) {
			for (let index = 0; index + 2 < piece.length; index += 3) {
				const x = fromBox(piece[index]!, box.x);
				const y = fromBox(piece[index + 1]!, box.y);
				expect(Math.hypot(x, y)).toBeCloseTo(1, 1);
				expect(piece[index + 2]).toBe(0.5);
			}
		}
	});

	it('a 3D curve, in box space, broken where it is undefined', () => {
		const box = { x: [-1, 1] as [number, number], y: [-1, 1] as [number, number], z: [-1, 1] as [number, number] };
		const inside = curveList((t) => [Math.cos(t) / 2, Math.sin(t) / 2, 0], 0, 2 * Math.PI, box, 100);
		expect(inside).toHaveLength(1);
		expect(inside[0]![0]).toBeCloseTo(0.5, 6);
		// 1/t at t = 0: two pieces, one each side
		const broken = curveList((t) => [t, 1 / t, 0], -1, 1, box, 100);
		expect(broken).toHaveLength(2);
		expect(broken.every((line) => line.length % 3 === 0)).toBe(true);
	});
});

describe('axes, gradients, numbers', () => {
	it('a step is 1, 2, or 5 times a power of ten', () => {
		expect(niceStep(0.13)).toBeCloseTo(0.1);
		expect(niceStep(0.3)).toBeCloseTo(0.2);
		expect(niceStep(4)).toBe(5);
		expect(niceStep(8)).toBe(10);
		expect(niceStep(2400)).toBe(2000);
		expect(niceStep(0)).toBe(1);
		expect(niceStep(Number.NaN)).toBe(1);
	});

	it('a gradient between its stops: mixed in CSS, interpolated in RGB', () => {
		const stopList = [
			{ color: '#000', at: 0 },
			{ color: '#fff', at: 1 },
		];
		expect(gradientCss(stopList, 0)).toBe('#000');
		expect(gradientCss(stopList, 1)).toBe('#fff');
		expect(gradientCss(stopList, 0.25)).toBe('color-mix(in oklab, #000 75.0%, #fff)');
		const rgb = gradientRgb(
			[
				{ rgb: [0, 0, 0], at: 0 },
				{ rgb: [1, 0.5, 0], at: 1 },
			],
			0.5,
		);
		expect(rgb).toEqual([0.5, 0.25, 0]);
	});

	it('a number written back into the source has no float noise', () => {
		expect(numberText(0.1 + 0.2)).toBe('0.3');
		expect(numberText(1 / 3)).toBe('0.3333333333');
		expect(numberText(-2)).toBe('-2');
	});
});
