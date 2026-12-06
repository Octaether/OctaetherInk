// Text selected on the drawn page, as the note's own text, for Copy and Cut (main.ts asks on each). Loaded when the
// app is idle, so the first start stays small; until then the browser copies what is drawn.

import { type EditSession, sourceOffset } from '@octaether/core-edit';
import { type BlockNode, isBound, serializeNode, stripIndent, walkNode } from '@octaether/core-format';
import type { NoteModel } from '@octaether/core-model';
import { textFieldOf } from '@octaether/core-sdk';

/** A block with the blocks inside it, as its lines in the note (its own indentation taken off). */
function treeText(node: BlockNode, model: NoteModel): string {
	return serializeNode(node, model.option)
		.map((line) => stripIndent(line, node.level))
		.join('\n');
}

/**
 * The note's own text for what is selected on the page (not in an editor), for Copy and Cut: inside one block,
 * the piece of its source (part of an equation copies as its TeX); across blocks, each block's whole text with
 * the paragraphs at either end cut where the selection starts and ends. `cut` takes it out as one undo step; `cutText` is
 * what Cut copies: the same, and what is drawn over the blocks taken whole (their ink), which goes with them and comes
 * back with a paste.
 */
export function selectionSource(session: EditSession): { text: string; cutText: string; cut(): void } | undefined {
	const model = session.model();
	const selection = document.getSelection();
	if (!model || !selection || selection.rangeCount === 0 || selection.isCollapsed) return undefined;
	const range = selection.getRangeAt(0);
	if (!session.host.root.contains(range.commonAncestorContainer) || textFieldOf(range.commonAncestorContainer.parentElement)) return undefined;
	/** What is drawn over these blocks and what is in them (bound to one of their IDs), as text. */
	const boundOf = (keyList: readonly string[]): string[] => {
		const idSet = new Set<string>();
		for (const key of keyList) walkNode([model.get(key)!], (node) => void (node.id && idSet.add(node.id)));
		return model.document.itemList.filter((node) => isBound(node) && idSet.has(String(node.property.get('On')).slice(1))).map((node) => treeText(node, model));
	};
	const single = session.textRange();
	if (single?.source === 'View' && model.get(single.key)) {
		const { key, start, end } = single;
		const body = model.bodyOf(key);
		const text = body.slice(start, end);
		// all of a block's words, with ink on it: Cut takes the block, its ink with it
		const bound = /^\s*(?:[-*+]|\d{1,9}[.)]|#{1,6}|>)?\s*(?:\[[ xX]\]\s*)?$/.test(body.slice(0, start)) && end === body.length ? boundOf([key]) : [];
		if (bound.length > 0) return { text, cutText: [treeText(model.get(key)!, model), ...bound].join('\n\n'), cut: () => model.delete(key) };
		return { text, cutText: text, cut: () => model.setBody(key, body.slice(0, start) + body.slice(end)) };
	}
	// the outermost blocks the selection touches, in reading order
	const touched = session.host.orderedKeyList().filter((key) => {
		const frame = session.host.frameOf(key);
		return frame !== undefined && model.get(key) !== undefined && range.intersectsNode(frame);
	});
	const keySet = new Set(touched);
	const keyList = touched.filter((key) => {
		for (let parent = model.parentOf(key); parent; parent = model.parentOf(parent.key)) if (keySet.has(parent.key)) return false;
		return true;
	});
	if (keyList.length === 0) return undefined;
	/** A paragraph at either end is cut where the selection is in it; any other block is taken whole. */
	const edge = (key: string, side: 'Start' | 'End'): number | undefined => {
		const node = model.get(key)!;
		const content = session.host.contentOf(key);
		if (node.type !== 'Text' || !node.implicit || node.childList.length > 0 || !content) return undefined;
		const position = side === 'Start' ? { node: range.startContainer, offset: range.startOffset } : { node: range.endContainer, offset: range.endOffset };
		return sourceOffset(content, position);
	};
	const first = keyList[0]!;
	const last = keyList.at(-1)!;
	const from = edge(first, 'Start');
	const to = keyList.length > 1 ? edge(last, 'End') : undefined;
	/** Taken whole: not a paragraph at an end cut inside its words. */
	const whole = (key: string): boolean => !(key === first && from !== undefined && from > 0) && !(key === last && to !== undefined && to < model.bodyOf(key).length);
	const partOf = (key: string, own: boolean): string => {
		const body = model.bodyOf(key);
		if (!own && key === first && from !== undefined) return body.slice(from);
		if (!own && key === last && to !== undefined) return body.slice(0, to);
		return treeText(model.get(key)!, model);
	};
	// for Cut, a block taken whole with ink on it is written with its ID (and the ink after all), so a paste has them together
	const boundList = boundOf(keyList.filter(whole));
	const text = keyList.map((key) => partOf(key, false)).join('\n\n');
	return {
		text,
		cutText: boundList.length === 0 ? text : [...keyList.map((key) => partOf(key, whole(key) && boundOf([key]).length > 0)), ...boundList].join('\n\n'),
		cut: () =>
			model.transact(() => {
				for (const key of keyList) {
					if (!model.get(key)) continue;
					const body = model.bodyOf(key);
					if (key === first && from !== undefined && from > 0) model.setBody(key, body.slice(0, from));
					else if (key === last && to !== undefined && to < body.length) model.setBody(key, body.slice(to));
					else model.delete(key);
				}
			}),
	};
}
