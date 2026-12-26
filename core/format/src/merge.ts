// A three-way merge of a note's text, line by line: what it was when last saved (base), what is on
// screen (yours), and what another app wrote to the file (theirs). A note's text is written the same way
// every time (one block per line group, IDs on their lines), so lines that changed are the blocks that
// changed. Changes on different lines all go in; where both sides changed the same lines, yours stay.

/** A stretch of base lines [baseStart, baseEnd) that one side wrote as its lines [sideStart, sideEnd). */
interface Hunk {
	baseStart: number;
	baseEnd: number;
	sideStart: number;
	sideEnd: number;
}

/**
 * The lines two lists share, in order (Myers' O(ND) diff), as pairs [index in a, index in b]. Lines common
 * at both ends are matched first, so a small change in a long note costs little.
 */
function commonLineList(a: readonly string[], b: readonly string[]): [number, number][] {
	let head = 0;
	while (head < a.length && head < b.length && a[head] === b[head]) head++;
	let tail = 0;
	while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	const pairList: [number, number][] = [];
	for (let index = 0; index < head; index++) pairList.push([index, index]);
	const midA = a.slice(head, a.length - tail);
	const midB = b.slice(head, b.length - tail);
	for (const [x, y] of myers(midA, midB)) pairList.push([x + head, y + head]);
	for (let index = tail; index > 0; index--) pairList.push([a.length - index, b.length - index]);
	return pairList;
}

function myers(a: readonly string[], b: readonly string[]): [number, number][] {
	const n = a.length;
	const m = b.length;
	if (n === 0 || m === 0) return [];
	const max = n + m;
	const offset = max;
	let v: Int32Array = new Int32Array(2 * max + 2);
	const traceList: Int32Array[] = [];
	let found = false;
	for (let d = 0; d <= max && !found; d++) {
		traceList.push(v.slice());
		for (let k = -d; k <= d; k += 2) {
			let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
			let y = x - k;
			while (x < n && y < m && a[x] === b[y]) {
				x++;
				y++;
			}
			v[offset + k] = x;
			if (x >= n && y >= m) {
				found = true;
				break;
			}
		}
	}
	traceList.push(v);
	// walk back through the saved rows: each diagonal run is a stretch of shared lines
	const pairList: [number, number][] = [];
	let x = n;
	let y = m;
	for (let d = traceList.length - 2; d >= 0 && (x > 0 || y > 0); d--) {
		v = traceList[d]!;
		const k = x - y;
		const previousK = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? k + 1 : k - 1;
		const previousX = d === 0 ? 0 : v[offset + previousK]!;
		const previousY = previousX - previousK;
		while (x > previousX && y > previousY) {
			x--;
			y--;
			pairList.push([x, y]);
		}
		if (d === 0) break;
		x = previousX;
		y = previousY;
	}
	return pairList.reverse();
}

/** Where a side differs from base, as hunks in base order. */
function hunkList(base: readonly string[], side: readonly string[]): Hunk[] {
	const list: Hunk[] = [];
	let baseAt = 0;
	let sideAt = 0;
	for (const [x, y] of [...commonLineList(base, side), [base.length, side.length] as [number, number]]) {
		if (x > baseAt || y > sideAt) list.push({ baseStart: baseAt, baseEnd: x, sideStart: sideAt, sideEnd: y });
		baseAt = x + 1;
		sideAt = y + 1;
	}
	return list;
}

export interface MergeResult {
	text: string;
	/** Both sides changed the same lines somewhere (yours were kept there). */
	conflict: boolean;
}

/** Merges `theirs` into `yours`, both changed from `base` (see above). */
export function mergeText(base: string, yours: string, theirs: string): MergeResult {
	if (yours === theirs || theirs === base) return { text: yours, conflict: false };
	if (yours === base) return { text: theirs, conflict: false };
	const baseLine = base.split('\n');
	const yourLine = yours.split('\n');
	const theirLine = theirs.split('\n');
	const tagged = [...hunkList(baseLine, yourLine).map((hunk) => ({ hunk, side: 0 as const })), ...hunkList(baseLine, theirLine).map((hunk) => ({ hunk, side: 1 as const }))].sort((left, right) => left.hunk.baseStart - right.hunk.baseStart || left.hunk.baseEnd - right.hunk.baseEnd);
	// hunks that share base lines (or add lines at the same place) are one group
	const groupList: (typeof tagged)[] = [];
	let groupEnd = -1;
	let groupStart = -1;
	for (const item of tagged) {
		const last = groupList.at(-1);
		const touch = last !== undefined && (item.hunk.baseStart < groupEnd || (item.hunk.baseStart === groupStart && item.hunk.baseStart === groupEnd) || (item.hunk.baseStart === item.hunk.baseEnd && item.hunk.baseStart === groupEnd && last.some((other) => other.hunk.baseStart === other.hunk.baseEnd && other.hunk.baseStart === groupEnd)));
		if (touch) {
			last.push(item);
			groupEnd = Math.max(groupEnd, item.hunk.baseEnd);
		} else {
			groupList.push([item]);
			groupStart = item.hunk.baseStart;
			groupEnd = item.hunk.baseEnd;
		}
	}
	const sideLine = [yourLine, theirLine] as const;
	const sideHunk = [tagged.filter((item) => item.side === 0).map((item) => item.hunk), tagged.filter((item) => item.side === 1).map((item) => item.hunk)] as const;
	/** A side's lines for base lines [start, end), the group's own hunks included. */
	const sideSlice = (side: 0 | 1, start: number, end: number, own: readonly Hunk[]): string[] => {
		let from = start;
		let to = end;
		for (const hunk of sideHunk[side]) {
			const delta = hunk.sideEnd - hunk.sideStart - (hunk.baseEnd - hunk.baseStart);
			if (!own.includes(hunk) && hunk.baseEnd <= start) from += delta;
			if (hunk.baseEnd <= end && (own.includes(hunk) || hunk.baseEnd <= start)) to += delta;
		}
		return sideLine[side].slice(from, to);
	};
	const out: string[] = [];
	let conflict = false;
	let at = 0;
	for (const group of groupList) {
		const start = Math.min(...group.map((item) => item.hunk.baseStart));
		const end = Math.max(...group.map((item) => item.hunk.baseEnd));
		out.push(...baseLine.slice(at, start));
		const own = group.map((item) => item.hunk);
		const sideSet = new Set(group.map((item) => item.side));
		if (sideSet.size === 1) out.push(...sideSlice(group[0]!.side, start, end, own));
		else {
			const mine = sideSlice(0, start, end, own);
			const their = sideSlice(1, start, end, own);
			if (mine.join('\n') !== their.join('\n')) conflict = true;
			out.push(...mine);
		}
		at = end;
	}
	out.push(...baseLine.slice(at));
	return { text: out.join('\n'), conflict };
}
