// Graph view: every note as a dot, every [[link]] as a line (tags and unresolved links on
// request), laid out by a small spring simulation. It is meant to feel alive: links are springs,
// a dragged dot pulls its neighbors after it and they settle with a little bounce, a thrown dot
// keeps its speed, zoom glides, and hovering lights a note and its neighbors with a short fade.
// Drag dots, drag the background to pan, wheel or pinch to zoom, click a note to open it.
// Colors come from the theme.

import { readJson, writeJson } from './storage';
import type { GraphNode, Vault } from '@octaether/core-vault';
import { t } from '@octaether/core-sdk';
import { icon } from './icon';

export interface GraphViewOption {
	vault(): Vault | undefined;
	currentPath(): string | undefined;
	openNote(path: string): void;
	searchTag(tag: string): void;
	/** A tag's own color (any CSS color), when it has one. */
	tagColor?(tag: string): string | undefined;
	/** A note's own color (its folder's color), when it has one. */
	noteColor?(path: string): string | undefined;
	/** A tag's menu: its color, Rename everywhere. */
	tagMenu?(tag: string, x: number, y: number): void;
	close(): void;
}

interface SimNode extends GraphNode {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Where the pointer holds it (while dragged). */
	hold: { x: number; y: number } | undefined;
	match: boolean;
	/** 0…1, eased: how lit the dot is (hover and filter fade the others). */
	light: number;
	/** 0…1, eased: how much the dot has grown under the pointer. */
	grow: number;
	/** 0…1, eased: the dot fading in when it first appears. */
	appear: number;
}

const optionKey = 'OctaetherInk.Graph';

/** Spring simulation: tuned to settle with a small bounce rather than stop dead. */
const physic = {
	/** Speed kept from one frame to the next (lower: stiffer; higher: bouncier). */
	retain: 0.8,
	/** Push between every pair of dots. */
	charge: 150,
	/** Links pull toward this length. */
	linkLength: 54,
	linkStrength: 0.55,
	/** Everything drifts gently to the middle. */
	gravity: 0.035,
	/** A dragged dot follows the pointer on a stiff spring, so its neighbors trail and wobble. */
	holdStrength: 0.32,
	/** Heat: 1 when the layout starts, cooling to `alphaTarget` (kept warm while dragging). */
	alphaDecay: 0.0228,
	alphaMin: 0.002,
	/** Above this many dots the push is estimated with a quadtree (Barnes–Hut). */
	quadFrom: 300,
	theta2: 0.81,
};

/** Fraction of the way an eased value moves each frame (about 150 ms to settle). */
const ease = 0.22;

function hash(text: string): number {
	let value = 2166136261;
	for (let index = 0; index < text.length; index++) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
	return (value >>> 0) / 4294967296;
}

function smoothstep(from: number, to: number, value: number): number {
	const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return x * x * (3 - 2 * x);
}

/** A quadtree cell for Barnes–Hut: its total "charge" (dot count) and center of mass. */
interface Cell {
	x0: number;
	y0: number;
	size: number;
	count: number;
	cx: number;
	cy: number;
	node?: SimNode;
	child?: (Cell | undefined)[];
}

function buildQuad(list: SimNode[]): Cell | undefined {
	if (list.length === 0) return undefined;
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const node of list) {
		x0 = Math.min(x0, node.x);
		y0 = Math.min(y0, node.y);
		x1 = Math.max(x1, node.x);
		y1 = Math.max(y1, node.y);
	}
	const root: Cell = { x0, y0, size: Math.max(x1 - x0, y1 - y0, 1) + 1, count: 0, cx: 0, cy: 0 };
	const insert = (cell: Cell, node: SimNode, depth: number): void => {
		cell.cx = (cell.cx * cell.count + node.x) / (cell.count + 1);
		cell.cy = (cell.cy * cell.count + node.y) / (cell.count + 1);
		cell.count++;
		if (cell.count === 1) {
			cell.node = node;
			return;
		}
		if (depth > 24) return;
		cell.child ??= [undefined, undefined, undefined, undefined];
		const put = (item: SimNode): void => {
			const half = cell.size / 2;
			const right = item.x >= cell.x0 + half ? 1 : 0;
			const down = item.y >= cell.y0 + half ? 1 : 0;
			const index = right + down * 2;
			const child = (cell.child![index] ??= { x0: cell.x0 + right * half, y0: cell.y0 + down * half, size: half, count: 0, cx: 0, cy: 0 });
			insert(child, item, depth + 1);
		};
		if (cell.node) {
			const moved = cell.node;
			cell.node = undefined;
			put(moved);
		}
		put(node);
	};
	for (const node of list) insert(root, node, 0);
	return root;
}

export class GraphView {
	readonly element: HTMLElement;
	private readonly canvas: HTMLCanvasElement;
	private nodeList: SimNode[] = [];
	private edgeList: { from: SimNode; to: SimNode }[] = [];
	private neighborMap = new Map<string, Set<string>>();
	/** The view drawn, and the one it glides toward (zoom and Fit animate). */
	private view = { x: 0, y: 0, scale: 1 };
	private viewTarget = { x: 0, y: 0, scale: 1 };
	private alpha = 1;
	private alphaTarget = 0;
	private frame = 0;
	private hover: SimNode | undefined;
	private drag: { node?: SimNode; start: { x: number; y: number }; view: { x: number; y: number }; moved: boolean; pointerId: number } | undefined;
	private readonly pointerMap = new Map<number, { x: number; y: number }>();
	private pinch: { distance: number; scale: number } | undefined;
	private readonly setting: { tag: boolean; unresolved: boolean; orphan: boolean };
	private filter = '';
	private resizeObserver: ResizeObserver | undefined;
	private readonly reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	constructor(
		container: HTMLElement,
		readonly option: GraphViewOption,
	) {
		const saved = readJson<Partial<GraphView['setting']>>(optionKey, {});
		this.setting = { tag: saved.tag ?? false, unresolved: saved.unresolved ?? false, orphan: saved.orphan ?? true };
		this.element = document.createElement('div');
		this.element.className = 'graph-view';
		this.element.hidden = true;
		this.element.innerHTML =
			'<div class="graph-tool">' +
			'<input class="graph-filter" spellcheck="false">' +
			'<label><input type="checkbox" data-option="tag"> <span></span></label>' +
			'<label><input type="checkbox" data-option="unresolved"> <span></span></label>' +
			'<label><input type="checkbox" data-option="orphan"> <span></span></label>' +
			`<button type="button" class="icon-button" data-action="Fit">${icon.Fit}</button>` +
			`<button type="button" class="icon-button" data-action="Close">${icon.Close}</button></div>` +
			'<canvas class="graph-canvas"></canvas>' +
			'<div class="graph-empty" hidden></div>';
		container.append(this.element);
		this.canvas = this.element.querySelector('canvas')!;
		for (const input of this.element.querySelectorAll<HTMLInputElement>('[data-option]')) {
			const name = input.dataset.option as keyof GraphView['setting'];
			input.checked = this.setting[name];
			input.addEventListener('change', () => {
				this.setting[name] = input.checked;
				writeJson(optionKey, this.setting);
				this.rebuild();
			});
		}
		this.element.querySelector<HTMLInputElement>('.graph-filter')!.addEventListener('input', (event) => {
			this.filter = (event.target as HTMLInputElement).value.trim().toLowerCase();
			for (const node of this.nodeList) node.match = this.filter !== '' && node.label.toLowerCase().includes(this.filter);
			this.start();
		});
		this.element.querySelector('[data-action="Fit"]')!.addEventListener('click', () => this.fit());
		this.element.querySelector('[data-action="Close"]')!.addEventListener('click', () => this.option.close());
		this.bindPointer();
	}

	isOpen(): boolean {
		return !this.element.hidden;
	}

	/**
	 * Its own words, in the language now: drawn each time it opens (it is made before the language is
	 * loaded, and the translator of what is drawn leaves the graph alone, as it holds the notes' names).
	 */
	label(): void {
		const set = (selector: string, value: Readonly<Record<string, string>>): void => {
			const element = this.element.querySelector<HTMLElement>(selector);
			if (!element) return;
			for (const [name, text] of Object.entries(value)) {
				if (name === 'text') element.textContent = text;
				else element.setAttribute(name, text);
			}
		};
		set('.graph-filter', { placeholder: t('Filter by name'), 'aria-label': t('Filter by name') });
		set('[data-option="tag"] + span', { text: t('Tag') });
		set('[data-option="unresolved"] + span', { text: t('Unresolved link') });
		set('[data-option="orphan"] + span', { text: t('Unlinked note') });
		set('[data-action="Fit"]', { title: t('Fit everything'), 'aria-label': t('Fit everything') });
		set('[data-action="Close"]', { title: t('Close the graph (Esc)'), 'aria-label': t('Close the graph') });
		set('.graph-canvas', { 'aria-label': t('Graph view: every note and link') });
		set('.graph-empty', { text: t('No notes to show yet. Link notes with [[Note name]] and they appear here.') });
	}

	show(): void {
		this.label();
		const first = this.element.hidden === true;
		this.element.hidden = false;
		this.resizeObserver ??= typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.draw()) : undefined;
		this.resizeObserver?.observe(this.canvas);
		this.rebuild(first);
		this.fit(true);
	}

	hide(): void {
		this.element.hidden = true;
		cancelAnimationFrame(this.frame);
		this.frame = 0;
		this.resizeObserver?.disconnect();
	}

	/** Reads the vault again (after notes changed), keeping dots where they were; `bloom` grows them out of the middle. */
	rebuild(bloom = false): void {
		if (this.element.hidden) return;
		const vault = this.option.vault();
		const graph = vault ? vault.graph(this.setting) : { nodeList: [], edgeList: [] };
		const previous = new Map(this.nodeList.map((node) => [node.id, node]));
		const spread = Math.sqrt(graph.nodeList.length + 1) * 34;
		// opening the graph: the layout starts small and springs open (no motion if the device asks for less)
		const start = bloom && !this.reduceMotion ? 0.18 : 1;
		this.nodeList = graph.nodeList.map((node) => {
			const old = bloom ? undefined : previous.get(node.id);
			if (old) return { ...old, ...node, match: old.match };
			const angle = hash(node.id) * Math.PI * 2;
			const radius = Math.sqrt(hash(`${node.id}r`)) * spread * start;
			const was = previous.get(node.id);
			return {
				...node,
				x: was && !bloom ? was.x : Math.cos(angle) * radius,
				y: was && !bloom ? was.y : Math.sin(angle) * radius,
				vx: 0,
				vy: 0,
				hold: undefined,
				match: false,
				light: 1,
				grow: 0,
				appear: this.reduceMotion ? 1 : 0,
			};
		});
		const byId = new Map(this.nodeList.map((node) => [node.id, node]));
		this.edgeList = graph.edgeList.flatMap((edge) => {
			const from = byId.get(edge.from);
			const to = byId.get(edge.to);
			return from && to ? [{ from, to }] : [];
		});
		this.neighborMap = new Map();
		for (const { from, to } of this.edgeList) {
			if (!this.neighborMap.has(from.id)) this.neighborMap.set(from.id, new Set());
			if (!this.neighborMap.has(to.id)) this.neighborMap.set(to.id, new Set());
			this.neighborMap.get(from.id)!.add(to.id);
			this.neighborMap.get(to.id)!.add(from.id);
		}
		this.element.querySelector<HTMLElement>('.graph-empty')!.hidden = this.nodeList.length > 0;
		this.alpha = 1;
		if (this.reduceMotion) for (let step = 0; step < 300 && this.alpha > physic.alphaMin; step++) this.tick();
		this.start();
	}

	/** Keeps the frame loop going while anything moves: the layout, the view, or a fade. */
	private start(): void {
		if (this.frame || this.element.hidden) return;
		const loop = (): void => {
			this.frame = 0;
			const warm = this.alpha > physic.alphaMin || this.alphaTarget > 0;
			if (warm) this.tick();
			const moving = this.animate();
			this.draw();
			if (warm || moving || this.drag?.node) this.frame = requestAnimationFrame(loop);
		};
		this.frame = requestAnimationFrame(loop);
	}

	/** One step of the simulation (d3-style forces, scaled by the heat). */
	private tick(): void {
		const list = this.nodeList;
		const alpha = this.alpha;
		// push apart: every pair, or a quadtree estimate for big vaults
		if (list.length < physic.quadFrom) {
			for (let i = 0; i < list.length; i++) {
				const a = list[i]!;
				for (let j = i + 1; j < list.length; j++) {
					const b = list[j]!;
					let dx = a.x - b.x;
					let dy = a.y - b.y;
					let distance = dx * dx + dy * dy;
					if (distance < 1) {
						dx = hash(a.id + b.id) - 0.5;
						dy = hash(b.id + a.id) - 0.5;
						distance = 1;
					}
					if (distance > 160000) continue;
					// a soft core: dots very close don't fly apart
					const force = (physic.charge * alpha) / Math.max(distance, 36);
					a.vx += dx * force;
					a.vy += dy * force;
					b.vx -= dx * force;
					b.vy -= dy * force;
				}
			}
		} else {
			const root = buildQuad(list);
			for (const node of list) {
				const visit = (cell: Cell | undefined): void => {
					if (!cell || cell.count === 0 || cell.node === node) return;
					const dx = node.x - cell.cx;
					const dy = node.y - cell.cy;
					const distance = Math.max(dx * dx + dy * dy, 36);
					if (!cell.child || (cell.size * cell.size) / distance < physic.theta2) {
						const force = (physic.charge * alpha * cell.count) / distance;
						node.vx += dx * force;
						node.vy += dy * force;
						return;
					}
					for (const child of cell.child) visit(child);
				};
				visit(root);
			}
		}
		// links are springs
		for (const { from, to } of this.edgeList) {
			const dx = to.x + to.vx - from.x - from.vx;
			const dy = to.y + to.vy - from.y - from.vy;
			const distance = Math.hypot(dx, dy) || 1;
			const weight = 1 / Math.min(Math.max(from.degree, 1), Math.max(to.degree, 1));
			const force = ((distance - physic.linkLength) / distance) * alpha * physic.linkStrength * weight;
			const share = from.degree / (from.degree + to.degree || 1);
			to.vx -= dx * force * share;
			to.vy -= dy * force * share;
			from.vx += dx * force * (1 - share);
			from.vy += dy * force * (1 - share);
		}
		for (const node of list) {
			node.vx -= node.x * physic.gravity * alpha;
			node.vy -= node.y * physic.gravity * alpha;
			if (node.hold) {
				// held: a stiff spring toward the pointer (so it lags a hair, and swings its neighbors)
				node.vx += (node.hold.x - node.x) * physic.holdStrength;
				node.vy += (node.hold.y - node.y) * physic.holdStrength;
			}
			node.vx *= physic.retain;
			node.vy *= physic.retain;
			node.x += node.vx;
			node.y += node.vy;
		}
		this.alpha += (this.alphaTarget - this.alpha) * physic.alphaDecay;
	}

	/** Eases the view and every dot's fade; true while something still moves. */
	private animate(): boolean {
		let moving = false;
		const view = this.view;
		const target = this.viewTarget;
		const step = this.reduceMotion ? 1 : 0.2;
		if (Math.abs(target.scale - view.scale) > 0.0005 || Math.abs(target.x - view.x) > 0.3 || Math.abs(target.y - view.y) > 0.3) {
			view.scale += (target.scale - view.scale) * step;
			view.x += (target.x - view.x) * step;
			view.y += (target.y - view.y) * step;
			moving = true;
		} else {
			view.scale = target.scale;
			view.x = target.x;
			view.y = target.y;
		}
		const focus = this.hover ?? this.drag?.node;
		const neighbor = focus ? (this.neighborMap.get(focus.id) ?? new Set<string>()) : undefined;
		const amount = this.reduceMotion ? 1 : ease;
		for (const node of this.nodeList) {
			const lit = focus ? node === focus || neighbor!.has(node.id) : this.filter === '' || node.match;
			const lightTarget = lit ? 1 : 0.14;
			const growTarget = node === focus ? 1 : 0;
			if (Math.abs(node.light - lightTarget) > 0.005 || Math.abs(node.grow - growTarget) > 0.005 || node.appear < 0.995) {
				node.light += (lightTarget - node.light) * amount;
				node.grow += (growTarget - node.grow) * amount;
				node.appear += (1 - node.appear) * 0.08;
				moving = true;
			} else {
				node.light = lightTarget;
				node.grow = growTarget;
				node.appear = 1;
			}
		}
		return moving;
	}

	private radius(node: SimNode): number {
		return 2.6 + Math.sqrt(node.degree) * 1.15;
	}

	private toScreen(node: { x: number; y: number }, rect: DOMRect): { x: number; y: number } {
		return { x: rect.width / 2 + this.view.x + node.x * this.view.scale, y: rect.height / 2 + this.view.y + node.y * this.view.scale };
	}

	private toWorld(clientX: number, clientY: number, view = this.view): { x: number; y: number } {
		const rect = this.canvas.getBoundingClientRect();
		return { x: (clientX - rect.left - rect.width / 2 - view.x) / view.scale, y: (clientY - rect.top - rect.height / 2 - view.y) / view.scale };
	}

	private nodeAt(clientX: number, clientY: number): SimNode | undefined {
		const point = this.toWorld(clientX, clientY);
		let best: SimNode | undefined;
		let bestDistance = Infinity;
		for (const node of this.nodeList) {
			const distance = Math.hypot(node.x - point.x, node.y - point.y);
			if (distance < (this.radius(node) + 6) / Math.min(this.view.scale, 1.4) && distance < bestDistance) {
				best = node;
				bestDistance = distance;
			}
		}
		return best;
	}

	/** Zooms so every dot shows; glides there unless `now`. */
	fit(now = false): void {
		const rect = this.canvas.getBoundingClientRect();
		if (this.nodeList.length === 0 || rect.width === 0) {
			this.viewTarget = { x: 0, y: 0, scale: 1 };
			if (now) this.view = { ...this.viewTarget };
			this.start();
			return;
		}
		// where the layout will settle: run a copy of the simulation ahead
		const saved = this.nodeList.map((node) => ({ x: node.x, y: node.y, vx: node.vx, vy: node.vy }));
		const alpha = this.alpha;
		for (let step = 0; step < 160 && this.alpha > 0.03; step++) this.tick();
		const xs = this.nodeList.map((node) => node.x);
		const ys = this.nodeList.map((node) => node.y);
		this.nodeList.forEach((node, index) => Object.assign(node, saved[index]));
		this.alpha = alpha;
		const width = Math.max(...xs) - Math.min(...xs) + 90;
		const height = Math.max(...ys) - Math.min(...ys) + 90;
		// the toolbar floats over the top: fit below it
		const tool = this.element.querySelector('.graph-tool')?.getBoundingClientRect();
		const top = tool ? Math.max(0, tool.bottom - rect.top) : 0;
		const scale = Math.max(0.25, Math.min(1.8, Math.min(rect.width / width, (rect.height - top) / height)));
		this.viewTarget = { scale, x: -((Math.max(...xs) + Math.min(...xs)) / 2) * scale, y: top / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * scale };
		if (now) this.view = { ...this.viewTarget };
		this.start();
	}

	private draw(): void {
		const canvas = this.canvas;
		const rect = canvas.getBoundingClientRect();
		const ratio = window.devicePixelRatio || 1;
		if (canvas.width !== Math.round(rect.width * ratio) || canvas.height !== Math.round(rect.height * ratio)) {
			canvas.width = Math.round(rect.width * ratio);
			canvas.height = Math.round(rect.height * ratio);
		}
		const context = canvas.getContext('2d');
		if (!context) return;
		const style = getComputedStyle(this.element);
		const color = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
		const text = color('--oi-color-text', '#1f2328');
		const muted = color('--oi-color-text-muted', '#656d76');
		const accent = color('--oi-color-accent', '#8a6a1c');
		const border = color('--oi-color-border', '#d0d7de');
		const success = color('--oi-color-success', '#1a7f37');
		const background = color('--oi-color-background', '#ffffff');
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		context.clearRect(0, 0, rect.width, rect.height);
		const current = this.option.currentPath();
		const focus = this.hover ?? this.drag?.node;
		const scale = this.view.scale;
		// links: hairlines, lit toward the dot in focus
		context.lineCap = 'round';
		for (const { from, to } of this.edgeList) {
			const a = this.toScreen(from, rect);
			const b = this.toScreen(to, rect);
			const lit = focus !== undefined && (from === focus || to === focus);
			const light = Math.min(from.light, to.light) * Math.min(from.appear, to.appear);
			context.strokeStyle = lit ? accent : border;
			context.lineWidth = lit ? 1.2 : 0.8;
			context.globalAlpha = lit ? 0.85 : 0.2 + 0.45 * light;
			context.beginPath();
			context.moveTo(a.x, a.y);
			context.lineTo(b.x, b.y);
			context.stroke();
		}
		const nodeScale = Math.min(Math.max(scale, 0.6), 1.5);
		// labels fade in as you zoom (all of them in a small vault), and always show around the dot in focus
		const labelFade = this.nodeList.length < 30 ? 1 : smoothstep(0.55, 0.95, scale);
		const fontSize = Math.round(11 * Math.min(Math.max(scale, 0.9), 1.25));
		context.font = `${fontSize}px ${color('--oi-font-ui', color('--oi-font-body', 'system-ui'))}`;
		context.textAlign = 'center';
		context.textBaseline = 'top';
		for (const node of this.nodeList) {
			const at = this.toScreen(node, rect);
			if (at.x < -40 || at.y < -40 || at.x > rect.width + 40 || at.y > rect.height + 40) continue;
			const radius = this.radius(node) * nodeScale * (1 + 0.45 * node.grow) * (0.4 + 0.6 * node.appear);
			const own = node.kind === 'Tag' ? (this.option.tagColor?.(node.label.replace(/^#/, '')) ?? success) : node.kind === 'Note' ? this.option.noteColor?.(node.id) : undefined;
			const fill = node.id === current || node === focus || node.match ? accent : (own ?? (node.kind === 'Unresolved' ? border : muted));
			const alpha = (0.12 + 0.88 * node.light) * node.appear;
			// a soft halo grows around the dot under the pointer
			if (node.grow > 0.02) {
				context.globalAlpha = 0.16 * node.grow;
				context.fillStyle = accent;
				context.beginPath();
				context.arc(at.x, at.y, radius + 5 * node.grow, 0, Math.PI * 2);
				context.fill();
			}
			context.globalAlpha = alpha;
			context.fillStyle = fill;
			context.beginPath();
			context.arc(at.x, at.y, radius, 0, Math.PI * 2);
			context.fill();
			if (node.id === current) {
				context.strokeStyle = background;
				context.lineWidth = 1.5;
				context.stroke();
			}
			const near = node === focus || (focus !== undefined && this.neighborMap.get(focus.id)?.has(node.id)) || node.match || node.id === current;
			const labelAlpha = (near ? 1 : labelFade) * alpha;
			if (labelAlpha > 0.03) {
				context.globalAlpha = labelAlpha;
				context.fillStyle = node.kind === 'Unresolved' ? muted : near && node === focus ? text : node.light > 0.5 ? text : muted;
				context.fillText(node.label, at.x, at.y + radius + 3);
			}
		}
		context.globalAlpha = 1;
	}

	/** Zooms by `factor` around a point on screen (glides there). */
	private zoomAt(clientX: number, clientY: number, factor: number): void {
		const target = this.viewTarget;
		const before = this.toWorld(clientX, clientY, target);
		target.scale = Math.max(0.15, Math.min(4, target.scale * factor));
		const after = this.toWorld(clientX, clientY, target);
		target.x += (after.x - before.x) * target.scale;
		target.y += (after.y - before.y) * target.scale;
		this.start();
	}

	private bindPointer(): void {
		const canvas = this.canvas;
		canvas.addEventListener('pointerdown', (event) => {
			this.pointerMap.set(event.pointerId, { x: event.clientX, y: event.clientY });
			canvas.setPointerCapture(event.pointerId);
			if (this.pointerMap.size === 2) {
				// a second finger: pinch to zoom instead of dragging
				if (this.drag?.node) this.drag.node.hold = undefined;
				this.drag = undefined;
				this.alphaTarget = 0;
				const [a, b] = [...this.pointerMap.values()];
				this.pinch = { distance: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, scale: this.viewTarget.scale };
				return;
			}
			const node = this.nodeAt(event.clientX, event.clientY);
			this.drag = { node, start: { x: event.clientX, y: event.clientY }, view: { x: this.viewTarget.x, y: this.viewTarget.y }, moved: false, pointerId: event.pointerId };
			if (node) {
				node.hold = { x: node.x, y: node.y };
				canvas.style.cursor = 'grabbing';
			}
		});
		canvas.addEventListener('pointermove', (event) => {
			if (this.pointerMap.has(event.pointerId)) this.pointerMap.set(event.pointerId, { x: event.clientX, y: event.clientY });
			if (this.pinch && this.pointerMap.size === 2) {
				const [a, b] = [...this.pointerMap.values()];
				const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1;
				const wanted = Math.max(0.15, Math.min(4, (this.pinch.scale * distance) / this.pinch.distance));
				this.zoomAt((a!.x + b!.x) / 2, (a!.y + b!.y) / 2, wanted / this.viewTarget.scale);
				return;
			}
			const drag = this.drag;
			if (!drag) {
				const node = this.nodeAt(event.clientX, event.clientY);
				if (node !== this.hover) {
					this.hover = node;
					canvas.style.cursor = node ? 'pointer' : 'grab';
					this.start();
				}
				return;
			}
			if (Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) > 4) drag.moved = true;
			if (drag.node) {
				if (!drag.moved) return;
				drag.node.hold = this.toWorld(event.clientX, event.clientY);
				// keep the layout warm while dragging, so neighbors follow with a bounce
				this.alphaTarget = 0.3;
				this.alpha = Math.max(this.alpha, 0.3);
				this.start();
			} else {
				this.viewTarget.x = this.view.x = drag.view.x + event.clientX - drag.start.x;
				this.viewTarget.y = this.view.y = drag.view.y + event.clientY - drag.start.y;
				this.start();
			}
		});
		const finish = (event: PointerEvent): void => {
			this.pointerMap.delete(event.pointerId);
			if (this.pinch) {
				if (this.pointerMap.size < 2) this.pinch = undefined;
				return;
			}
			const drag = this.drag;
			this.drag = undefined;
			if (!drag) return;
			// let go: the dot keeps the speed it was thrown with, and the layout cools down
			if (drag.node) drag.node.hold = undefined;
			this.alphaTarget = 0;
			canvas.style.cursor = this.hover ? 'pointer' : 'grab';
			if (!drag.moved && drag.node && event.type === 'pointerup') {
				if (drag.node.kind === 'Note') this.option.openNote(drag.node.id);
				else if (drag.node.kind === 'Tag') this.option.searchTag(drag.node.label.replace(/^#/, ''));
			}
			this.start();
		};
		canvas.addEventListener('pointerup', finish);
		canvas.addEventListener('pointercancel', finish);
		canvas.addEventListener('pointerleave', () => {
			if (this.drag || !this.hover) return;
			this.hover = undefined;
			this.start();
		});
		canvas.addEventListener('contextmenu', (event) => {
			const node = this.nodeAt(event.clientX, event.clientY);
			if (node?.kind !== 'Tag' || !this.option.tagMenu) return;
			event.preventDefault();
			this.option.tagMenu(node.label.replace(/^#/, ''), event.clientX, event.clientY);
		});
		canvas.addEventListener(
			'wheel',
			(event) => {
				event.preventDefault();
				// a trackpad sends many small steps, a mouse wheel few big ones: both glide
				const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
				this.zoomAt(event.clientX, event.clientY, Math.exp(-Math.max(-120, Math.min(120, delta)) * (event.ctrlKey ? 0.01 : 0.0022)));
			},
			{ passive: false },
		);
	}
}
