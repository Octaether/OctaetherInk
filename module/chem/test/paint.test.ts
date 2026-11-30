// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { chargeLift, chargeShift, dotRadius, doubleBondLine, electronDotList, electronPlace, pairGap, strokeWidth, trailingCharge, trimEnd } from '../src/paint';
import { addAtom, addBond, buildScene, chargeMark, emptyGraph, renderScene, sceneAnchor, structureScene, writeStructure } from '../src';
import { openStructureEditor } from '../src/editor';
import type { Atom } from '../src/molecule';

const atom = (label: string, width: number, anchor: number, electronList: Atom['electronList'] = []): Atom => ({
	index: 0,
	label,
	pieceList: label === '' ? [] : [{ text: label, kind: 'Normal' }],
	electronList,
	x: 0,
	y: 0,
	span: { start: 0, end: 0 },
	anchor,
	width,
});

describe('the one drawing of a molecule (paint.ts)', () => {
	it('stops a bond at a label: half its width sideways, 0.52em up or down, never past 45% of the bond', () => {
		const bromine = atom('Br', 1.1, 0.35);
		// to the right: the label's right part (1.1 − 0.35) and a little air
		expect(trimEnd(bromine, { x: 0, y: 0 }, { x: 2.4, y: 0 }).x).toBeCloseTo(0.83, 5);
		// to the left: the part left of the main atom's centre
		expect(trimEnd(bromine, { x: 0, y: 0 }, { x: -2.4, y: 0 }).x).toBeCloseTo(-0.43, 5);
		// straight up
		expect(trimEnd(bromine, { x: 0, y: 0 }, { x: 0, y: -2.4 }).y).toBeCloseTo(-0.52, 5);
		// a short bond keeps 10% of it at least in the middle
		expect(trimEnd(bromine, { x: 0, y: 0 }, { x: 1, y: 0 }).x).toBeCloseTo(0.45, 5);
		// a bare vertex: no trim
		expect(trimEnd(atom('', 0, 0), { x: 1, y: 2 }, { x: 3, y: 2 })).toEqual({ x: 1, y: 2 });
	});

	it('puts a ring double bond inside the ring, and any other double bond centred on its bond', () => {
		const a = { x: 0, y: 0 };
		const b = { x: 2, y: 0 };
		const [outerRing, innerRing] = doubleBondLine(a, b, { x: 1, y: 1.5 });
		expect(outerRing).toEqual([a, b]);
		// inside (toward the centre, y down here), and shorter at both ends
		expect(innerRing[0].y).toBeCloseTo(0.16, 5);
		expect(innerRing[0].x).toBeGreaterThan(0.2);
		expect(innerRing[1].x).toBeLessThan(1.8);
		expect(doubleBondLine(a, b, { x: 1, y: -1.5 })[1][0].y).toBeCloseTo(-0.16, 5);
		// no ring: ±0.075em on both sides, as long as the bond (C=O on its own)
		const [first, second] = doubleBondLine(a, b, undefined);
		expect([first[0].y, second[0].y].sort()).toEqual([-0.075, 0.075]);
		expect(first[1].x - first[0].x).toBe(2);
	});

	it('puts electrons just outside the label, around the main atom, and a pair across the direction', () => {
		// OH⁻: the O at the anchor, the label going on to the right
		const hydroxide = atom('OH−', 1.6, 0.39, [{ angle: 180, kind: 'Pair' }, { angle: 90, kind: 'Pair' }]);
		const at = { x: 10, y: 10 };
		const left = electronPlace(hydroxide, at, 180);
		// the label's left edge (0.39) and 0.17em
		expect(left.center.x).toBeCloseTo(10 - 0.56, 5);
		expect(left.center.y).toBeCloseTo(10, 5);
		// up (y down in the drawing): 0.42 + 0.17 above the O, not around the whole label
		const up = electronPlace(hydroxide, at, 90);
		expect(up.center.x).toBeCloseTo(10, 5);
		expect(up.center.y).toBeCloseTo(10 - 0.59, 5);
		const dotList = electronDotList(hydroxide, at, { angle: 90, kind: 'Pair' });
		expect(dotList).toHaveLength(2);
		expect(Math.abs(dotList[0]!.x - dotList[1]!.x)).toBeCloseTo(2 * pairGap, 5);
		expect(dotList[0]!.y).toBeCloseTo(dotList[1]!.y, 5);
		expect(electronDotList(hydroxide, at, { angle: 0, kind: 'Single' })).toHaveLength(1);
	});

	it('draws the same markup in the note and in the drawing tool, scaled to the zoom', () => {
		const body = 'O@o^-:3[Accent] -0 C (=90 O) (<235 H) <:305 H';
		const page = renderScene(buildScene(body), { resolveColor: (value) => `var(--${value})`, renderLabel: (content) => content });
		openStructureEditor({ body, resolveColor: (value) => `var(--${value})`, onDone: () => {} });
		const group = document.querySelector('.oi-draw-molecule')!;
		expect(group.getAttribute('stroke-width')).toBe(String(strokeWidth));
		expect(group.getAttribute('font-size')).toBe('1');
		expect(group.getAttribute('transform')).toMatch(/^translate\([-\d.]+ [-\d.]+\) scale\([\d.]+\)$/);
		// the same parts, in the same order: bonds, then electrons and labels (only the place differs)
		const shape = (html: string): string[] =>
			[...html.matchAll(/<(\w+)([^>]*)>/g)].map((match) => [match[1], ...['class', 'data-element', 'style', 'r', 'font-size', 'stroke-dasharray'].map((name) => new RegExp(` ${name}="([^"]*)"`).exec(match[2]!)?.[1] ?? '')].join('|'));
		const pageSvg = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(page)![1]!;
		expect(shape(group.innerHTML)).toEqual(shape(pageSvg).slice(1));
		expect(group.innerHTML).toContain('class="oi-chem-atom oi-chem-plain" data-element="O"');
		expect(group.innerHTML).toContain('style="color: var(--Accent)"');
		document.body.innerHTML = '';
	});

	it('draws charges plain (as IUPAC recommends) or circled, by the Chem.Charge choice', () => {
		expect([chargeMark(1), chargeMark(-1), chargeMark(2), chargeMark(-2, true), chargeMark(1, true)]).toEqual(['+', '−', '2+', '2⊖', '⊕']);
		const text = (charge: 'Plain' | 'Circled'): string => structureScene('O^-:3', { charge }).moleculeList[0]!.molecule.atomList[0]!.label;
		expect(text('Plain')).toBe('OH−');
		expect(text('Circled')).toBe('OH⊖');
		// drawn so in the tool too
		openStructureEditor({ body: 'N^+', scene: { charge: 'Circled' }, onDone: () => {} });
		expect(document.querySelector('.oi-draw-molecule text')!.textContent).toContain('⊕');
		document.body.innerHTML = '';
	});

	it('puts lone pairs right at the atom and the charge raised above them (Ö:⁻), the pattern people know', () => {
		const molecule = structureScene('C -0 O^-:3').moleculeList[0]!.molecule;
		const oxygen = molecule.atomList[1]!;
		const at = { x: 10, y: 10 };
		// the pair on the right starts from the O itself, not from past its charge
		const right = electronPlace(oxygen, at, 0);
		expect(right.center.x - at.x).toBeCloseTo(oxygen.width - oxygen.anchor - trailingCharge(oxygen)!.width + 0.17, 5);
		// the charge is raised clear of that pair's dots (y down), so it stays right beside the atom
		const topDot = Math.min(...electronDotList(oxygen, at, { angle: 0, kind: 'Pair' }).map((dot) => dot.y)) - dotRadius;
		expect(at.y + 0.36 - chargeLift + 0.05).toBeLessThan(topDot);
		expect(chargeShift(oxygen, at)).toBe(0);
		expect(renderScene(structureScene('C -0 O^-:3'), { resolveColor: () => undefined, renderLabel: (content) => content })).toContain(`dy="-${chargeLift}"`);
		// a pair up at 45° is as high as the charge: then the charge moves past its dots
		const upper = { ...oxygen, electronList: [{ angle: 45, kind: 'Pair' as const }] };
		const shift = chargeShift(upper, at);
		expect(shift).toBeGreaterThan(0.1);
		const chargeStart = at.x - upper.anchor + upper.width - trailingCharge(upper)!.width + shift;
		expect(chargeStart).toBeGreaterThan(Math.max(...electronDotList(upper, at, { angle: 45, kind: 'Pair' }).map((dot) => dot.x)) + 0.06);
		// an arrow from that pair starts under the charge (y up), so it never runs through it
		const scene = structureScene('C -0 O@p^-:3');
		const placed = scene.moleculeList[0]!;
		const atomY = oxygen.y * placed.unit + placed.dy;
		const startPoint = sceneAnchor(scene, 'p.lp0', { x: 100, y: atomY })!;
		expect(startPoint.y).toBeLessThan(atomY - 0.15);
		// no pair on the right: the charge stays where it is (OH⁻)
		const hydroxide = structureScene('O^-:3').moleculeList[0]!.molecule.atomList[0]!;
		expect(chargeShift(hydroxide, at)).toBe(0);
	});

	it('writes no color on a bare vertex: it is never drawn, so it would only repeat its bonds’', () => {
		const graph = emptyGraph();
		const a = addAtom(graph, 0, 0, 'C', { color: '#2f5fd0' });
		const b = addAtom(graph, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 'C', { color: '#2f5fd0' });
		const c = addAtom(graph, 2 * Math.cos(Math.PI / 6), 0, 'O', { showLabel: true, color: '#2f5fd0' });
		addBond(graph, a.id, b.id, 1, { color: '#2f5fd0' });
		addBond(graph, b.id, c.id, 1, { color: '#2f5fd0' });
		expect(writeStructure(graph)).toBe('-30[#2f5fd0] -330[#2f5fd0] O[#2f5fd0]');
	});
});
