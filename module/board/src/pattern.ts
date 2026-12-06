// Paper that isn't ruled by gradients: equilateral triangles (`Lines: Triangle`), a dot at each of their corners
// (`TriangleDot`, isometric dots), hexagons (`Hexagon`), each hexagon three parallelograms (`Cube`, a face of each shaded, so
// they stand as cubes), and octahedra (`Lines: Octahedron`, the diamond with its equator of Octaether's mark, tiled). Each is a tile drawn as a mask, so it takes the paper's line
// color and spacing like the others: on a writing area and a page (`--oi-board-rule`, its spacing), and on a canvas
// (`--oi-canvas-rule`, `--oi-canvas-step`). Loaded with the first paper of these kinds.

/** One tile of a pattern, 100 wide: how tall it is, its lines (1 px whatever its size), and what is filled. */
interface Tile {
	height: number;
	path: string;
	face?: string;
	/** Its path is dots (`M x y h0`), as round and as big at any size. */
	dot?: boolean;
}
const strokeOf = (tile: Tile): string => (tile.dot ? 'stroke-width="2.6" stroke-linecap="round"' : 'stroke-width="1.1"');
const tileOf = (tile: Tile): string => {
	const { height, path, face } = tile;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="${height}" viewBox="0 0 100 ${height}" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="#000" ${strokeOf(tile)} vector-effect="non-scaling-stroke"/>${face ? `<path d="${face}" fill="#000" fill-opacity="0.32"/>` : ''}</svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

const root3 = Math.sqrt(3);
/** Triangles of side 100: two rows, a line each way through them. */
const triangle: Tile = { height: 100 * root3, path: `M0 0.5H100M0 ${50 * root3}H100M0 0L100 ${100 * root3}M100 0L0 ${100 * root3}` };
/** A dot where the triangles' corners are. */
const triangleDot: Tile = { height: 100 * root3, dot: true, path: `M0 0h0M100 0h0M50 ${50 * root3}h0M0 ${100 * root3}h0M100 ${100 * root3}h0` };
/**
 * Hexagons standing on a point, side `s` (so 100 wide): one whole, and halves of the ones beside it, below. Each edge on the
 * tile's own edge is drawn on both sides, half each, so the tiles meet in one line.
 */
const side = 100 / root3;
const hexagonPath = (() => {
	const [w, s] = [100, side];
	return `M${w / 2} 0L${w} ${s / 2}V${1.5 * s}L${w / 2} ${2 * s}L0 ${1.5 * s}V${s / 2}ZM${w / 2} ${2 * s}V${3 * s}`;
})();
const hexagon: Tile = { height: 3 * side, path: hexagonPath };
/** Each hexagon three parallelograms from its middle (its top, its left, its right): the left ones shaded, they stand as cubes. */
const cube: Tile = (() => {
	const [w, s] = [100, side];
	return {
		height: 3 * s,
		path: `${hexagonPath}M${w / 2} ${s}V${2 * s}M${w / 2} ${s}L0 ${s / 2}M${w / 2} ${s}L${w} ${s / 2}M0 ${2.5 * s}L${w / 2} ${2 * s}L${w} ${2.5 * s}M0 ${2.5 * s}V${3 * s}M${w} ${2.5 * s}V${3 * s}M0 0V${s / 2}M${w} 0V${s / 2}`,
		face: `M${w / 2} ${s}L${w / 2} ${2 * s}L0 ${1.5 * s}L0 ${s / 2}ZM${w} ${2.5 * s}L${w / 2} ${2 * s}L${w / 2} ${3 * s}L${w} ${3 * s}ZM${w / 2} 0L${w} 0L${w} ${s / 2}Z`,
	};
})();
/**
 * The mark's octahedron, filling the plane: seen from the front, each is a diamond with its four front edges, from a vertex a
 * little below its middle to its corners. Side by side and row under row their edges join: the diamonds' outlines, upright
 * lines through every corner, and a shallow V across each. Each one's lower left face is filled, as the mark's is.
 */
const octahedron: Tile = { height: 100, path: 'M50 0L100 50L50 100L0 50Z M50 0V100 M0 0V100 M100 0V100 M0 50L50 58L100 50 M0 8L50 0L100 8', face: 'M0 50L50 58L50 100Z M50 0L100 8L100 50Z' };

/** Each pattern's tile, and how wide one is on a writing area whose lines' spacing isn't set. */
export const patternList = [
	{ name: 'Triangle', tile: triangle, step: 'calc(var(--oi-board-line-gap) / 1.6)' },
	{ name: 'TriangleDot', tile: triangleDot, step: 'calc(var(--oi-board-line-gap) / 1.6)' },
	{ name: 'Hexagon', tile: hexagon, step: 'calc(var(--oi-board-line-gap) * 1.2)' },
	{ name: 'Cube', tile: cube, step: 'calc(var(--oi-board-line-gap) * 1.2)' },
	{ name: 'Octahedron', tile: octahedron, step: 'calc(var(--oi-board-line-gap) * 1.6)' },
] as const satisfies readonly { name: string; tile: Tile; step: string }[];


/** A small page of a pattern (Page setup shows it), its tiles `step` wide: the very lines the paper has. */
export function patternPicture(name: string, width: number, height: number, step: number): string {
	const tile: Tile = patternList.find((item) => item.name === name)!.tile;
	let html = '';
	for (let y = 0; y < height; y += (step * tile.height) / 100)
		for (let x = 0; x < width; x += step)
			html += `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${step / 100})"><path d="${tile.path}" vector-effect="non-scaling-stroke"${tile.dot ? ' stroke-width="2" stroke-linecap="round"' : ''}/>${tile.face ? `<path d="${tile.face}" fill="currentColor" fill-opacity="0.32" stroke="none"/>` : ''}</g>`;
	return html;
}

const masked = (tile: string, step: string, tall: number, at = '0 0'): string =>
	`-webkit-mask: ${tile} ${at} / ${step} calc(${step} * ${tall}) repeat; mask: ${tile} ${at} / ${step} calc(${step} * ${tall}) repeat;`;

export const patternStyle = patternList
	.map(
		({ name, tile, step }) =>
			`:is(.oi-board-area, .oi-board-page)[data-oi-lines="${name}"]::before { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: var(--oi-board-rule); ${masked(tileOf(tile), `var(--oi-board-grid-step, ${step})`, tile.height / 100)} }\n` +
			`.oi-canvas-paper[data-oi-lines="${name}"] { background: var(--oi-canvas-rule); ${masked(tileOf(tile), 'var(--oi-canvas-step)', tile.height / 100, 'var(--oi-canvas-x, 0) var(--oi-canvas-y, 0)')} }`,
	)
	.join('\n');
