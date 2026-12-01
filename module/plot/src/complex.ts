// Complex numbers for a plot's `w = f(z)`: the line's expression worked out with z = x + iy and i the
// imaginary unit (other names are the plot's numbers), and the colors a domain coloring paints: the angle
// of w as the hue, its size as bands of light that close in on zeros and open out at poles.

import { type ExpressionNode, ExpressionError } from '@octaether/core-expression';

export type Complex = [number, number];

const add = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const subtract = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]];
const multiply = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
function divide(a: Complex, b: Complex): Complex {
	const size = b[0] * b[0] + b[1] * b[1];
	return [(a[0] * b[0] + a[1] * b[1]) / size, (a[1] * b[0] - a[0] * b[1]) / size];
}
const exp = (a: Complex): Complex => {
	const size = Math.exp(a[0]);
	return [size * Math.cos(a[1]), size * Math.sin(a[1])];
};
const log = (a: Complex): Complex => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
function power(a: Complex, b: Complex): Complex {
	// a whole power: multiplied out (exact, and right at 0)
	if (b[1] === 0 && Number.isInteger(b[0]) && Math.abs(b[0]) <= 64) {
		let result: Complex = [1, 0];
		for (let count = 0; count < Math.abs(b[0]); count++) result = multiply(result, a);
		return b[0] < 0 ? divide([1, 0], result) : result;
	}
	if (a[0] === 0 && a[1] === 0) return [0, 0];
	return exp(multiply(b, log(a)));
}

const functionMap: Readonly<Record<string, (a: Complex) => Complex>> = {
	exp,
	ln: log,
	log,
	sqrt: (a) => power(a, [0.5, 0]),
	sin: (a) => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])],
	cos: (a) => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])],
	tan: (a) => divide(functionMap.sin!(a), functionMap.cos!(a)),
	sinh: (a) => [Math.sinh(a[0]) * Math.cos(a[1]), Math.cosh(a[0]) * Math.sin(a[1])],
	cosh: (a) => [Math.cosh(a[0]) * Math.cos(a[1]), Math.sinh(a[0]) * Math.sin(a[1])],
	abs: (a) => [Math.hypot(a[0], a[1]), 0],
	conj: (a) => [a[0], -a[1]],
	re: (a) => [a[0], 0],
	im: (a) => [a[1], 0],
	arg: (a) => [Math.atan2(a[1], a[0]), 0],
};

/**
 * An expression as a function of z (complex), with `real` the plot's own numbers (sliders, constants):
 * + − × ÷ ^, the functions above, i, e, π. A name it doesn't know is a mistake, said once compiled.
 */
export function compileComplex(node: ExpressionNode, real: (name: string) => number | undefined): (z: Complex) => Complex {
	switch (node.kind) {
		case 'Number': {
			const value: Complex = [node.value, 0];
			return () => value;
		}
		case 'Name': {
			if (node.name === 'z') return (z) => z;
			if (node.name === 'i') return () => [0, 1];
			const value = node.name === 'e' ? Math.E : node.name === 'π' || node.name === 'pi' ? Math.PI : real(node.name);
			if (value === undefined) throw new ExpressionError(`${node.name} is not defined`, node.start, node.end);
			return () => [value, 0];
		}
		case 'Unary': {
			const operand = compileComplex(node.operand, real);
			if (node.operator !== '-') throw new ExpressionError(`${node.operator} has no meaning for complex numbers`, node.start, node.end);
			return (z) => {
				const value = operand(z);
				return [-value[0], -value[1]];
			};
		}
		case 'Binary': {
			const left = compileComplex(node.left, real);
			const right = compileComplex(node.right, real);
			const work = { '+': add, '-': subtract, '*': multiply, '/': divide, '^': power }[node.operator as '+' | '-' | '*' | '/' | '^'];
			if (!work) throw new ExpressionError(`${node.operator} has no meaning for complex numbers`, node.start, node.end);
			return (z) => work(left(z), right(z));
		}
		case 'Call': {
			const work = functionMap[node.name];
			if (!work || node.argumentList.length !== 1) throw new ExpressionError(`${node.name} isn’t known for complex numbers`, node.start, node.end);
			const argument = compileComplex(node.argumentList[0]!, real);
			return (z) => work(argument(z));
		}
		default:
			throw new ExpressionError('not a complex expression', node.start, node.end);
	}
}

/**
 * A domain coloring's color for w: its angle as the hue (red for positive real numbers, then yellow, green,
 * blue as it turns), its size as light: bands at each doubling, dark toward 0, bright toward ∞. RGB, 0–255.
 */
export function domainColor(w: Complex): [number, number, number] {
	const size = Math.hypot(w[0], w[1]);
	if (!Number.isFinite(size)) return [255, 255, 255];
	const hue = ((Math.atan2(w[1], w[0]) / (2 * Math.PI)) % 1 + 1) % 1;
	const band = Math.log2(size || Number.MIN_VALUE);
	const step = band - Math.floor(band);
	const light = Math.max(0.06, Math.min(0.94, (2 / Math.PI) * Math.atan(Math.sqrt(size)) * (0.78 + 0.22 * step)));
	// HSL to RGB (full saturation)
	const chroma = (1 - Math.abs(2 * light - 1)) * 1;
	const part = chroma * (1 - Math.abs(((hue * 6) % 2) - 1));
	const [r, g, b] = hue < 1 / 6 ? [chroma, part, 0] : hue < 2 / 6 ? [part, chroma, 0] : hue < 3 / 6 ? [0, chroma, part] : hue < 4 / 6 ? [0, part, chroma] : hue < 5 / 6 ? [part, 0, chroma] : [chroma, 0, part];
	const lift = light - chroma / 2;
	return [Math.round((r + lift) * 255), Math.round((g + lift) * 255), Math.round((b + lift) * 255)];
}
