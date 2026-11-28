import { describe, expect, it } from 'vitest';
import { bandOf, bendOf, lensFilterMarkup, lensVector } from '../src/glass';

const allFree = { left: true, top: true, right: true, bottom: true };

describe('liquid glass', () => {
	it('bends most at the rim and not at all past its band', () => {
		expect(bendOf(0)).toBe(1);
		expect(bendOf(0.1)).toBe(1);
		expect(bendOf(0.5)).toBeLessThan(0.2);
		expect(bendOf(1)).toBe(0);
		for (let at = 0.15; at < 1; at += 0.1) expect(bendOf(at + 0.05)).toBeLessThanOrEqual(bendOf(at));
	});

	it('pulls what is further in to a free edge, along the rounded corner too', () => {
		// a 200 × 100 part, corners of 20, a rim of 20
		expect(lensVector(1, 50, 200, 100, 20, 20, allFree)[0]).toBeGreaterThan(0.9);
		expect(lensVector(199, 50, 200, 100, 20, 20, allFree)[0]).toBeLessThan(-0.9);
		expect(lensVector(100, 1, 200, 100, 20, 20, allFree)[1]).toBeGreaterThan(0.9);
		expect(lensVector(100, 50, 200, 100, 20, 20, allFree)).toEqual([0, 0]);
		// at a corner the pull points to its middle, both ways at once
		const [across, down] = lensVector(6, 6, 200, 100, 20, 20, allFree);
		expect(across).toBeGreaterThan(0.3);
		expect(Math.abs(across - down)).toBeLessThan(0.01);
	});

	it('leaves a side on the window’s edge or against another part straight', () => {
		const docked = { left: false, top: false, right: true, bottom: false };
		expect(lensVector(1, 50, 200, 100, 20, 20, docked)).toEqual([0, 0]);
		expect(lensVector(100, 1, 200, 100, 20, 20, docked)).toEqual([0, 0]);
		expect(lensVector(199, 50, 200, 100, 20, 20, docked)[0]).toBeLessThan(-0.9);
	});

	it('splits the colors a little where it bends, the rim as wide as the part allows', () => {
		const markup = lensFilterMarkup('oi-lens-1', 280, 880, 'data:image/png;base64,AA', bandOf(280, 880));
		expect(markup).toContain('<filter id="oi-lens-1" x="0" y="0" width="280" height="880"');
		expect(markup.match(/<feDisplacementMap /g)).toHaveLength(3);
		expect(markup.match(/mode="screen"/g)).toHaveLength(2);
		expect(bandOf(60, 28)).toBeLessThan(bandOf(280, 880));
		expect(bandOf(280, 880)).toBe(26);
	});
});
