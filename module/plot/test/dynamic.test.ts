// Dynamical systems on a plot: sequences, cobwebs, orbit diagrams, paths through a field, arrows along them.
import { describe, expect, it } from 'vitest';
import { arrowAlong, cobweb, iterate, orbit, trace } from '../src/dynamic';
import { parsePlot } from '../src/parse';

const logistic = (r: number) => (x: number): number => r * x * (1 - x);

describe('a sequence, each value from the one before', () => {
	it('iterates from where it starts', () => {
		const list = iterate((x) => logistic(2.8)(x), 0.2, 3);
		expect(list.map((x) => Number(x.toFixed(4)))).toEqual([0.2, 0.448, 0.6924, 0.5963]);
		expect(iterate(() => Number.NaN, 1, 5)).toHaveLength(2);
	});
	it('a cobweb: up to the curve, across to y = x, again', () => {
		const web = cobweb((x) => x / 2, 1, 2);
		expect(web).toEqual([[1, 0], [1, 0.5], [0.5, 0.5], [0.5, 0.25], [0.25, 0.25]]);
	});
	it('an orbit diagram: one value where it settles (r = 2.8), two in a 2-cycle (r = 3.2)', () => {
		const settle = (r: number): number[] => [...new Set([...orbit((x, _n, p) => logistic(p)(x), [r], 0.2, 500, 20)].filter((_, index) => index % 2 === 1).map((x) => x.toFixed(4)))].map(Number);
		expect(settle(2.8)).toEqual([0.6429]);
		expect(settle(3.2).sort()).toEqual([0.513, 0.7995]);
	});
	it('reads x_{n+1} = … as a sequence, x_0 = … as where it starts (a slider), and r as a number', () => {
		const program = parsePlot('x_{n+1} = r x_n (1 - x_n) {Orbit: r}\nx_0 = 0.2\nr = 2.8');
		expect(program.problemList).toEqual([]);
		expect(program.itemList.map((item) => `${item.kind} ${item.name}`)).toEqual(['Sequence x', 'Define x_0', 'Define r']);
		expect(program.itemList[1]!.slider).toBeDefined();
	});
});

describe('a path through a field', () => {
	const bound = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 };
	it('goes around a closed orbit and stops where it began', () => {
		const path = trace((x, y) => [-y, x], [1, 0], bound, [40, 40]);
		expect(path.end).toBe('Cycle');
		const far = Math.max(...path.forward.map(([x, y]) => Math.abs(Math.hypot(x, y) - 1)));
		expect(far).toBeLessThan(0.01);
		// counterclockwise: up first
		expect(path.forward[5]![1]).toBeGreaterThan(0);
	});
	it('settles on a fixed point, and leaves through the edge the other way', () => {
		const path = trace((x, y) => [-x, -y], [1, 1], bound, [40, 40]);
		expect(path.end).toBe('Fixed');
		expect(Math.hypot(...path.forward.at(-1)!)).toBeLessThan(0.1);
		expect(Math.hypot(...path.backward.at(-1)!)).toBeGreaterThan(5);
	});
	it('puts arrows along it at even spacing, pointing the way it goes', () => {
		const list = arrowAlong([[0, 0], [100, 0], [200, 0]], 80);
		expect(list.map((arrow) => Math.round(arrow.x))).toEqual([40, 120, 200]);
		expect(list.every((arrow) => arrow.angle === 0)).toBe(true);
	});
});

describe('complex numbers: w = f(z)', () => {
	it('reads w = … in z as a complex line, and works it out with i', async () => {
		const { compileComplex, domainColor } = await import('../src/complex');
		const program = parsePlot('w = z^2 + a i\na = 1');
		expect(program.itemList.map((item) => item.kind)).toEqual(['Complex', 'Define']);
		const work = compileComplex(program.itemList[0]!.right!, (name) => (name === 'a' ? 2 : undefined));
		expect(work([1, 1])).toEqual([0, 4]);
		const exp = compileComplex(parsePlot('w = exp(i π z)').itemList[0]!.right!, () => undefined)([1, 0]);
		expect(exp[0]).toBeCloseTo(-1, 9);
		expect(exp[1]).toBeCloseTo(0, 9);
		// red for a positive real number, dark near zero, light far out
		const [r, g, b] = domainColor([1, 0]);
		expect(r).toBeGreaterThan(g + 50);
		expect(r).toBeGreaterThan(b + 50);
		expect(Math.max(...domainColor([0.001, 0]))).toBeLessThan(80);
		expect(Math.min(...domainColor([1e6, 0]))).toBeGreaterThan(150);
	});
});

describe('folders', () => {
	it('keeps the lines indented under Folder: in it, and hides them with it', async () => {
		const { isHidden } = await import('../src/parse');
		const program = parsePlot('Folder: Fixed points {Hidden: True}\n\ty = x\n\t# a note\n\tFolder: Inner\n\t\ty = 2x\ny = 3x');
		expect(program.problemList).toEqual([]);
		expect(program.itemList.map((item) => item.kind)).toEqual(['Folder', 'Explicit', 'Folder', 'Explicit', 'Explicit']);
		expect([...program.folderMap]).toEqual([[1, 0], [2, 0], [3, 0], [4, 3]]);
		expect(program.itemList.map((item) => isHidden(program, item))).toEqual([true, true, true, true, false]);
	});
});

describe('a word alone in a line’s braces', () => {
	it('says yes: {Cobweb}, {Cobweb, Steps: 20}; a list keeps its words', async () => {
		const { splitStyle } = await import('../src/parse');
		expect([...splitStyle('x_{n+1} = cos(x_n) {Cobweb}').style]).toEqual([['Cobweb', true]]);
		expect([...splitStyle('y = x {Cobweb, Steps: 20}').style]).toEqual([['Cobweb', true], ['Steps', 20]]);
		expect([...splitStyle('F(x, y) = (y, x) {Gradient: [Navy, Teal]}').style.keys()]).toEqual(['Gradient']);
		expect(parsePlot('x_{n+1} = cos(x_n) {Cobweb}\nx_0 = 0.2').problemList).toEqual([]);
	});
});
