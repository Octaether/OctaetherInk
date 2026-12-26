// Render host: one frame per block, keyed by runtime key. A frame's content re-renders only
// when its render key (type, own text, properties, module switch) changes. Any text or
// container block gets a child area; containers place it through their layout protocol.
//
//   <div class="oi-frame" data-oi-key data-oi-type>
//     <div class="oi-content">…module output…</div>
//     <div class="oi-child">…child frames…</div>
//   </div>

import { type BlockNode, type PropertyMap, type PropertyValue, blankSpaceOf, isBound, parseFlowMapText, repairPropertyText, serializeNode, walkNode } from '@octaether/core-format';
import type { Change, NoteModel } from '@octaether/core-model';
import { type BlockTypeDefinition, type ChildFrame, type DragOut, type InlineContext, type RenderContext, type RenderHandle, type ResolvedBlock, type TextField, type TextFieldOption, type ThemeDefinition, escapeHtml, layoutResetEvent, loadAssetImage, t } from '@octaether/core-sdk';
import type { Registry } from './registry';
import { envelopeStyle, kebab, resolveLength } from './style';
import { type ThemeRegistry, applyThemeVariable, resolveColor, themeContext } from './theme';

interface FrameRecord {
	key: string;
	element: HTMLElement;
	content: HTMLElement;
	childArea: HTMLElement | undefined;
	type: string;
	renderKey: string;
	handle: RenderHandle | undefined;
	definition: BlockTypeDefinition | undefined;
}

/** A note drawn before and put aside (another tab in front): its frames and the root's marks, kept as drawn. */
interface ParkedNote {
	recordMap: Map<string, FrameRecord>;
	nodeList: Node[];
	rootAttribute: [string, string][];
	rootLayoutText: string;
	readOnly: boolean;
	registryRevision: number;
	themeRevision: number;
}

export { escapeHtml };

/** Lines with the indentation they all share taken off. */
function stripIndentList(lineList: readonly string[]): string[] {
	const least = Math.min(...lineList.filter((line) => line.trim() !== '').map((line) => /^\t*/.exec(line)![0].length));
	return lineList.map((line) => line.slice(Number.isFinite(least) ? least : 0));
}

function stableText(value: PropertyValue): string {
	if (value instanceof Map) return `{${[...value].map(([key, item]) => `${JSON.stringify(key)}:${stableText(item)}`).join(',')}}`;
	if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
	return JSON.stringify(value);
}

/** The note's root container from its `Layout:` header, written like a block header: `Board {Arrange: Free}`. */
export function readLayout(value: PropertyValue | undefined): { type: string; property: PropertyMap } {
	const match = typeof value === 'string' ? /^\s*([A-Z][A-Za-z0-9]*)\s*(\{.*\})?\s*$/.exec(value) : null;
	if (!match) return { type: 'Flow', property: new Map() };
	return { type: match[1]!, property: match[2] ? parseFlowMapText(match[2]).value : new Map() };
}

export function resolveBlock(node: BlockNode): ResolvedBlock {
	return { key: node.key, id: node.id, type: node.type, version: node.version, body: node.body, property: node.property, node };
}

/** A property's value as a marker: words, numbers, True/False; a list as words apart (so `~=` finds one). */
function markerValue(value: PropertyValue | undefined): string | undefined {
	if (typeof value === 'string') return value.length <= 80 && !value.includes('\n') ? value : undefined;
	if (typeof value === 'number') return String(value);
	if (typeof value === 'boolean') return value ? 'True' : 'False';
	if (Array.isArray(value) && value.every((item) => typeof item === 'string' || typeof item === 'number')) {
		const text = value.map((item) => String(item).replace(/\s+/g, '-')).join(' ');
		return text.length <= 160 ? text : undefined;
	}
	return undefined;
}

/**
 * A block's simple properties as markers for a theme's CSS: `Plot {Kind: Pie}` →
 * `data-oi-property-kind="Pie"`. Property names are part of the file format already, so these are as
 * steady as the notes; maps and long text are left out.
 */
export function markProperty(element: HTMLElement, property: PropertyMap): void {
	for (const name of element.getAttributeNames()) if (name.startsWith('data-oi-property-')) element.removeAttribute(name);
	for (const [key, value] of property) {
		const text = markerValue(value as PropertyValue);
		if (text !== undefined && /^[A-Z][A-Za-z0-9]*$/.test(key)) element.setAttribute(`data-oi-property-${kebab(key)}`, text);
	}
}

export class RenderHost {
	private model: NoteModel | undefined;
	private readOnly = false;
	private unsubscribeModel: (() => void) | undefined;
	private readonly recordMap = new Map<string, FrameRecord>();
	private readonly styleElementMap = new Map<string, HTMLStyleElement>();
	private readonly disposeList: (() => void)[] = [];
	/** The `Layout:` the root was laid out with, so a change starts it clean. */
	private rootLayoutText = '';
	private rootLayoutValue: PropertyValue | undefined;
	/** The note's own theme (`Theme:` in its header), when it names one there is. */
	private noteThemeName = '';
	private readonly themeListenerSet = new Set<() => void>();
	/** Notes drawn before, kept to come back to at once (switching tabs), the last left at the end. */
	private readonly parkedMap = new Map<NoteModel, ParkedNote>();
	/** How many notes are kept drawn when put aside (setKeep); 0 = none, each mount draws afresh. */
	private keep = 0;
	/** Counts module and theme changes, so a note kept aside knows what to redraw. */
	private registryRevision = 0;
	private themeRevision = 0;

	constructor(
		readonly root: HTMLElement,
		readonly registry: Registry,
		readonly themeRegistry: ThemeRegistry,
	) {
		root.classList.add('oi-note');
		this.disposeList.push(
			registry.subscribe(() => {
				this.registryRevision++;
				this.installModuleStyle();
				this.applyTheme();
				this.refresh();
			}),
			themeRegistry.subscribe(() => {
				this.themeRevision++;
				this.applyTheme(true);
			}),
		);
		this.installModuleStyle();
		this.applyTheme();
	}

	/**
	 * Blocks far off screen may wait to be drawn (`data-oi-lazy` on the root; a plot draws as it comes
	 * near). For the app's own notes; a note drawn off screen for a picture draws everything.
	 */
	setLazy(lazy: boolean): void {
		this.lazy = lazy;
		if (lazy) this.root.dataset.oiLazy = '';
		else delete this.root.dataset.oiLazy;
	}

	private lazy = false;

	/** Where a drag that leaves a block goes on (`RenderContext.dragOut`): the app's block mover; none, no drag out. */
	setDragOut(handler: ((drag: DragOut) => boolean) | undefined): void {
		this.dragOutHandler = handler;
	}

	private dragOutHandler: ((drag: DragOut) => boolean) | undefined;

	/** Where blocks get text fields (`RenderContext.textField`): the app's engines (the live one once loaded). */
	setTextField(factory: ((option: TextFieldOption) => TextField) | undefined): void {
		this.textFieldFactory = factory;
	}

	private textFieldFactory: ((option: TextFieldOption) => TextField) | undefined;

	/**
	 * Keeps up to `count` notes drawn when another is shown (or none is), so coming back to one only
	 * redraws the blocks that changed meanwhile. A kept note holds its blocks' resources (canvases, 3D
	 * views), so the count stays small; the least recent goes first.
	 */
	setKeep(count: number): void {
		this.keep = Math.max(0, count);
		this.trimParked();
	}

	/** Lets go of notes kept aside that `wanted` says no to (their tab closed). */
	release(wanted: (model: NoteModel) => boolean): void {
		for (const [model, parked] of this.parkedMap) {
			if (wanted(model)) continue;
			this.dropParked(parked);
			this.parkedMap.delete(model);
		}
	}

	mount(model: NoteModel): void {
		this.unmount();
		this.model = model;
		this.unsubscribeModel = model.subscribe((change) => this.onChange(change));
		const parked = this.parkedMap.get(model);
		if (parked) {
			this.parkedMap.delete(model);
			this.restore(parked);
			return;
		}
		this.resetRoot();
		this.reconcile();
	}

	unmount(): void {
		this.unsubscribeModel?.();
		this.unsubscribeModel = undefined;
		this.leaveLayout();
		if (this.model && this.keep > 0) this.park(this.model);
		else for (const record of this.recordMap.values()) this.destroyHandle(record);
		this.recordMap.clear();
		this.root.replaceChildren();
		this.model = undefined;
		if (this.noteThemeName) {
			this.noteThemeName = '';
			this.applyTheme(true);
		}
	}

	/** Tells what laid the note out that it doesn't any more: what it put around the blocks (pages, a canvas's window) goes. */
	private leaveLayout(): void {
		this.root.dispatchEvent(new CustomEvent(layoutResetEvent));
	}

	/** Puts the note shown aside as drawn: its frames leave the page, its blocks keep their state. */
	private park(model: NoteModel): void {
		const rootAttribute: [string, string][] = [];
		for (const name of this.root.getAttributeNames()) rootAttribute.push([name, this.root.getAttribute(name) ?? '']);
		this.parkedMap.set(model, {
			recordMap: new Map(this.recordMap),
			nodeList: [...this.root.childNodes],
			rootAttribute,
			rootLayoutText: this.rootLayoutText,
			readOnly: this.readOnly,
			registryRevision: this.registryRevision,
			themeRevision: this.themeRevision,
		});
		this.trimParked();
	}

	/** Shows a note kept aside again; only what changed since (its text, modules, theme, Read view) draws again. */
	private restore(parked: ParkedNote): void {
		const model = this.model!;
		for (const name of this.root.getAttributeNames()) this.root.removeAttribute(name);
		for (const [name, value] of parked.rootAttribute) this.root.setAttribute(name, value);
		this.root.classList.toggle('oi-read-only', this.readOnly);
		this.root.replaceChildren(...parked.nodeList);
		this.readNoteTheme();
		for (const [key, record] of parked.recordMap) this.recordMap.set(key, record);
		const stale = parked.readOnly !== this.readOnly || parked.registryRevision !== this.registryRevision;
		if (stale) for (const record of this.recordMap.values()) record.renderKey = '';
		if (stableText(model.noteProperty('Layout') ?? null) !== parked.rootLayoutText) {
			this.resetRoot();
			for (const record of this.recordMap.values()) record.renderKey = '';
		} else {
			this.rootLayoutText = parked.rootLayoutText;
			this.rootLayoutValue = model.noteProperty('Layout');
		}
		// blocks drawn in the theme before a theme change paint again
		if (!stale && parked.themeRevision !== this.themeRevision) this.applyTheme();
		this.reconcile();
	}

	private trimParked(): void {
		while (this.parkedMap.size > this.keep) {
			const [model, parked] = this.parkedMap.entries().next().value!;
			this.dropParked(parked);
			this.parkedMap.delete(model);
		}
	}

	private dropParked(parked: ParkedNote): void {
		for (const record of parked.recordMap.values()) this.destroyHandle(record);
	}

	destroy(): void {
		this.keep = 0;
		this.unmount();
		this.trimParked();
		for (const dispose of this.disposeList) dispose();
		for (const element of this.styleElementMap.values()) element.remove();
		this.styleElementMap.clear();
	}

	/** The Read view: modules hide editing affordances (`context.readOnly()`, `.oi-read-only`). */
	setReadOnly(readOnly: boolean): void {
		if (this.readOnly === readOnly) return;
		this.readOnly = readOnly;
		this.root.classList.toggle('oi-read-only', readOnly);
		this.refresh();
	}

	isReadOnly(): boolean {
		return this.readOnly;
	}

	/** Re-renders everything (after modules were switched on or off). */
	refresh(): void {
		for (const record of this.recordMap.values()) record.renderKey = '';
		this.reconcile();
	}

	frameOf(key: string): HTMLElement | undefined {
		return this.recordMap.get(key)?.element;
	}

	contentOf(key: string): HTMLElement | undefined {
		return this.recordMap.get(key)?.content;
	}

	/** The key of the innermost block around an element. */
	keyAt(element: Element | null): string | undefined {
		return element?.closest<HTMLElement>('.oi-frame')?.dataset.oiKey;
	}

	/** Blocks in reading order (depth first), for keyboard navigation. */
	orderedKeyList(): string[] {
		return [...this.root.querySelectorAll<HTMLElement>('.oi-frame')].map((element) => element.dataset.oiKey!).filter(Boolean);
	}

	inlineContext(): InlineContext {
		const context: InlineContext = {
			theme: themeContext(this.theme()),
			resolveColor: (value) => resolveColor(value, (token) => this.isKnownToken(token)),
			renderInline: (type, content, property, offset) => {
				const inline = this.registry.inlineRenderer(type);
				if (!inline) return undefined;
				try {
					return inline.render(content, property, context, offset);
				} catch {
					return undefined;
				}
			},
			setting: (id) => this.registry.setting(id),
			renderInlineText: (text, offset = 0) => {
				const markup = this.registry.blockType('Text')?.inlineMarkup;
				try {
					return markup ? markup(text, context, offset) : escapeHtml(text);
				} catch {
					return escapeHtml(text);
				}
			},
		};
		return context;
	}

	context(key: string): RenderContext {
		const model = this.model!;
		return {
			...this.inlineContext(),
			note: model,
			extension: (name) => this.registry.extension(name),
			setProperty: (name, value) => {
				if (model.get(key)) model.setProperty(key, name, value);
			},
			setBody: (body) => {
				if (model.get(key)) model.setBody(key, body);
			},
			replaceWith: (source) => {
				if (!model.get(key)) return;
				const { parentKey } = model.placeOf(key);
				const nodeList = model.parseFragment(source);
				model.transact(() => {
					let after = key;
					for (const node of nodeList) after = model.insert(parentKey, after, node);
					model.delete(key);
				});
			},
			readOnly: () => this.readOnly,
			feature: (id) => this.registry.isFeatureActive(id),
			// asked for when the drag leaves, so a mover set up after the block drew still takes it
			dragOut: (drag) => {
				if (!this.dragOutHandler || this.readOnly || !model.get(key)) return false;
				return this.dragOutHandler(drag);
			},
			...(this.textFieldFactory
				? {
						textField: (option: TextFieldOption): TextField => {
							// a Markdown preview draws inline blocks and pictures as this block's text draws them
							const inline = this.inlineContext();
							const draw = (piece: string, into: HTMLElement): void => {
								into.innerHTML = inline.renderInlineText?.(piece) ?? '';
								loadAssetImage(into, this.context(key));
							};
							return this.textFieldFactory!({ ...(option.preview ? { drawInline: draw, resolveColor: inline.resolveColor } : {}), ...option });
						},
					}
				: {}),
		};
	}

	// ------------------------------------------------------------ internals

	private isKnownToken(token: string): boolean {
		if (token in this.themeRegistry.current().token) return true;
		return this.registry.moduleTokenList().some((moduleToken) => token in moduleToken);
	}

	/** Clears what a root layout left on the note (a Board's classes and size), for the next one. */
	private resetRoot(): void {
		this.leaveLayout();
		const keep = ['oi-note', 'oi-read-only', 'oi-empty'];
		for (const name of [...this.root.classList]) if (!keep.includes(name)) this.root.classList.remove(name);
		this.root.removeAttribute('style');
		for (const name of Object.keys(this.root.dataset)) delete this.root.dataset[name];
		if (this.lazy) this.root.dataset.oiLazy = '';
		this.rootLayoutValue = this.model?.noteProperty('Layout');
		this.rootLayoutText = stableText(this.rootLayoutValue ?? null);
		this.readNoteTheme();
	}

	/** Reads the note's `Theme:` and themes the note with it (or the app's theme); true when it changed. */
	private readNoteTheme(): boolean {
		const value = this.model?.noteProperty('Theme');
		const name = typeof value === 'string' && value !== 'System' && this.themeRegistry.get(value) ? value : '';
		const changed = name !== this.noteThemeName;
		this.noteThemeName = name;
		this.applyTheme(changed);
		return changed;
	}

	/** The note's own theme, resolved for the mode in use; undefined when it follows the app. */
	noteTheme(): ThemeDefinition | undefined {
		return this.noteThemeName ? this.themeRegistry.resolveWithOverride(this.noteThemeName) : undefined;
	}

	/** The theme this note is drawn in: its own, or the app's. */
	theme(): ThemeDefinition {
		return this.noteTheme() ?? this.themeRegistry.current();
	}

	/** Called when the note's theme changes (its `Theme:`, or the theme or mode it follows). */
	onTheme(listener: () => void): () => void {
		this.themeListenerSet.add(listener);
		return () => this.themeListenerSet.delete(listener);
	}

	private onChange(change: Change): void {
		if (change.notePropertyChanged) this.readNoteTheme();
		if (change.notePropertyChanged && this.model && stableText(this.model.noteProperty('Layout') ?? null) !== this.rootLayoutText) {
			const before = readLayout(this.rootLayoutValue);
			const after = readLayout(this.model.noteProperty('Layout'));
			if (before.type === after.type && this.registry.blockType(after.type)?.layout?.sameRoot?.(before.property, after.property) === true) {
				this.rootLayoutValue = this.model.noteProperty('Layout');
				this.rootLayoutText = stableText(this.rootLayoutValue ?? null);
				this.reconcile();
				return;
			}
			// another page layout: the root starts clean, and its blocks render again (their place depends on it)
			this.resetRoot();
			for (const node of this.model.document.itemList) {
				const record = this.recordMap.get(node.key);
				if (record) record.renderKey = '';
			}
			this.reconcile();
			return;
		}
		if (change.structure || !this.model) {
			this.reconcile();
			return;
		}
		const parentSet = new Set<string | null>();
		for (const key of change.changedKeySet) {
			const record = this.recordMap.get(key);
			const node = this.model.get(key);
			if (!record || !node) continue;
			this.renderRecord(record, node, this.coordinateOf(this.model.parentOf(key)?.key ?? null));
			// every container around it arranges again, innermost first: a Board redraws when text inside one of its arrows changes
			for (let parent = this.model.parentOf(key); ; parent = this.model.parentOf(parent.key)) {
				parentSet.add(parent?.key ?? null);
				if (!parent) break;
			}
		}
		for (const parentKey of parentSet) this.arrange(parentKey);
	}

	private reconcile(): void {
		const model = this.model;
		if (!model) return;
		this.root.classList.toggle('oi-empty', model.document.itemList.length === 0);
		this.renderList(this.root, this.shownOrder(model.document.itemList), null);
		this.arrange(null);
		for (const [key, record] of this.recordMap) {
			if (!model.get(key)) {
				this.destroyHandle(record);
				record.element.remove();
				this.recordMap.delete(key);
			}
		}
	}

	private renderList(area: HTMLElement, nodeList: readonly BlockNode[], parentKey: string | null): void {
		const coordinate = this.coordinateOf(parentKey);
		const seen = new Set<string>();
		const keySet = new Set(nodeList.map((node) => node.key));
		/** A frame of a block no longer here (removed below): stepped over, so the frames after it aren't moved (moving the one being typed in loses its focus). */
		const stale = (element: Element | null): boolean => element instanceof HTMLElement && element.classList.contains('oi-frame') && element.dataset.oiKey !== undefined && !keySet.has(element.dataset.oiKey);
		let cursor = area.firstElementChild;
		for (const node of nodeList) {
			seen.add(node.key);
			while (stale(cursor)) cursor = cursor!.nextElementSibling;
			let record = this.recordMap.get(node.key);
			if (!record) {
				record = this.createRecord(node.key);
				this.recordMap.set(node.key, record);
			}
			if (record.element === cursor) cursor = cursor.nextElementSibling;
			else area.insertBefore(record.element, cursor);
			this.renderRecord(record, node, coordinate);
			// the frame after it went into this one (blocks put in a column where they were)
			if (cursor && cursor.parentElement !== area) cursor = record.element.nextElementSibling;
		}
		for (const child of [...area.children]) {
			const key = (child as HTMLElement).dataset.oiKey;
			if (child.classList.contains('oi-frame') && key !== undefined && !seen.has(key)) child.remove();
		}
	}

	/**
	 * The note's blocks in the order they show: what is bound to a block and drawn over it is after all the others, unless its
	 * module is off: then its text is right under that block, as it is in the file, so it is seen where it belongs.
	 */
	private shownOrder(itemList: readonly BlockNode[]): readonly BlockNode[] {
		const offList = itemList.filter((node) => isBound(node) && !this.registry.blockType(node.type));
		if (offList.length === 0) return itemList;
		const holderMap = new Map<string, BlockNode>();
		for (const item of itemList) if (!isBound(item)) walkNode([item], (node) => void (node.id && holderMap.set(node.id, item)));
		const holderOf = (node: BlockNode): BlockNode | undefined => holderMap.get(String(node.property.get('On')).slice(1));
		return [...itemList.filter((node) => !offList.includes(node)).flatMap((item) => [item, ...offList.filter((node) => holderOf(node) === item)]), ...offList.filter((node) => !holderOf(node))];
	}

	private createRecord(key: string): FrameRecord {
		const element = document.createElement('div');
		const content = document.createElement('div');
		content.className = 'oi-content';
		element.append(content);
		return { key, element, content, childArea: undefined, type: '', renderKey: '', handle: undefined, definition: undefined };
	}

	/** Coordinate space of a container (null = the note root). */
	coordinateOf(containerKey: string | null): 'Flow' | 'Fixed' {
		if (containerKey === null) return this.registry.blockType(readLayout(this.model?.noteProperty('Layout')).type)?.layout?.coordinate ?? 'Flow';
		return this.recordMap.get(containerKey)?.definition?.layout?.coordinate ?? 'Flow';
	}

	private renderRecord(record: FrameRecord, node: BlockNode, coordinate: 'Flow' | 'Fixed'): void {
		const block = resolveBlock(node);
		const definition = this.registry.blockType(block.type);
		// (a block whose module is off shows its whole text, what is in it too)
		const renderKey = [block.type, block.version, definition ? 'On' : serializeNode(node, this.registry.formatOption()).join('\n'), this.registry.revision, stableText(block.property), block.body].join('|');
		if (record.renderKey !== renderKey) {
			this.applyEnvelope(record, block, definition, coordinate);
			const sameType = record.type === block.type && record.definition === definition;
			record.type = block.type;
			record.definition = definition;
			this.renderContent(record, block, sameType);
			this.markBroken(record);
			record.renderKey = renderKey;
		}
		// blank lines before it in the file (more than the one between blocks): that much space, as empty paragraphs
		// written there are when the note is read again (two blank lines a paragraph, with the one between)
		const space = coordinate === 'Flow' ? blankSpaceOf(node) : 0;
		if (space > 0) {
			record.element.dataset.oiSpace = String(space);
			record.element.style.setProperty('--oi-space-count', String(space));
		} else if (record.element.dataset.oiSpace !== undefined) {
			delete record.element.dataset.oiSpace;
			record.element.style.removeProperty('--oi-space-count');
		}
		const named = definition?.emptyName && (coordinate === 'Fixed' || definition.emptyName === true) && node.body.trim() === '' && node.childList.length === 0 && node.propertyText === undefined;
		if (named) record.element.dataset.oiEmpty = `${node.type}:`;
		else delete record.element.dataset.oiEmpty;
		// an empty container has no child area, unless its layout keeps one (a writing area keeps its size)
		if (node.content === 'Item' && definition && (node.childList.length > 0 || definition.layout?.emptyArea?.(block.property) === true)) {
			if (!record.childArea) {
				record.childArea = document.createElement('div');
				record.element.append(record.childArea);
			}
			record.childArea.className = 'oi-child';
			this.renderList(record.childArea, node.childList, record.key);
			this.arrange(record.key);
		} else if (record.childArea) {
			record.childArea.remove();
			record.childArea = undefined;
		}
	}

	private applyEnvelope(record: FrameRecord, block: ResolvedBlock, definition: BlockTypeDefinition | undefined, coordinate: 'Flow' | 'Fixed'): void {
		const { element, content } = record;
		const fallback = definition?.defaultProperty?.((id) => this.registry.setting(id));
		let property: PropertyMap = fallback && fallback.size > 0 ? new Map([...fallback, ...block.property]) : block.property;
		if (definition?.ownHeight && property.has('Height')) {
			property = new Map(property);
			property.delete('Height');
		}
		const style = envelopeStyle(property, {
			parentCoordinate: coordinate,
			fontRole: definition?.fontRole,
			resolveColor: (value) => resolveColor(value, (token) => this.isKnownToken(token)),
		});
		const editing = element.hasAttribute('data-oi-editing');
		element.removeAttribute('style');
		content.removeAttribute('style');
		let extraClassList: string[] = [];
		try {
			extraClassList = definition?.frameClassList?.(block) ?? [];
		} catch {
			extraClassList = [];
		}
		// Wide: True makes a block wider than the text around it (the app's page decides how wide)
		element.className = ['oi-frame', block.node.content === 'Item' ? 'oi-item' : 'oi-raw', block.property.get('Wide') === true ? 'oi-wide' : '', ...extraClassList, ...style.presetList.map((preset) => `oi-preset-${kebab(preset)}`)]
			.filter(Boolean)
			.join(' ');
		element.dataset.oiKey = block.key;
		element.dataset.oiType = block.type;
		markProperty(element, block.property);
		this.showPropertyProblem(element, block);
		if (editing) element.setAttribute('data-oi-editing', '');
		const themeName = block.property.get('Theme');
		const blockTheme = typeof themeName === 'string' ? this.themeRegistry.resolveWithOverride(themeName) : undefined;
		if (blockTheme) {
			applyThemeVariable(element, blockTheme, this.registry.moduleTokenList());
			element.style.color = 'var(--oi-color-text)';
			element.style.background = 'var(--oi-color-background)';
		} else {
			delete element.dataset.oiTheme;
			delete element.dataset.oiMode;
		}
		for (const [name, value] of style.frame) element.style.setProperty(name, value);
		for (const [name, value] of style.content) content.style.setProperty(name, value);
	}

	private renderContent(record: FrameRecord, block: ResolvedBlock, sameType: boolean): void {
		const context = this.context(record.key);
		if (sameType && record.handle?.update) {
			try {
				if (record.handle.update(block, context) === 'Done') return;
			} catch (error) {
				this.showError(record, block, error);
				return;
			}
		}
		this.destroyHandle(record);
		record.content.replaceChildren();
		record.content.className = 'oi-content';
		delete record.element.dataset.oiModuleOff;
		if (!record.definition) {
			this.showPlaceholder(record, block);
			return;
		}
		try {
			record.handle = record.definition.render.mount(record.content, block, context) ?? undefined;
		} catch (error) {
			this.showError(record, block, error);
		}
	}

	private arrange(containerKey: string | null): void {
		const model = this.model;
		if (!model) return;
		const rootLayout = readLayout(model.noteProperty('Layout'));
		const record = containerKey === null ? undefined : this.recordMap.get(containerKey);
		const definition = containerKey === null ? this.registry.blockType(rootLayout.type) : record?.definition;
		const area = containerKey === null ? this.root : record?.childArea;
		const layout = definition?.layout;
		// (what would place the blocks is off: they are one under another, as in any note)
		if (!layout && containerKey === null) this.root.classList.add('oi-flow');
		if (!layout || !area) return;
		const nodeList = containerKey === null ? model.document.itemList : (model.get(containerKey)?.childList ?? []);
		const childList: ChildFrame[] = [];
		for (const node of nodeList) {
			const child = this.recordMap.get(node.key);
			if (!child) continue;
			childList.push({
				key: child.key,
				element: child.element,
				property: node.property as PropertyMap,
				type: node.type,
				id: node.id,
				anchor: (name, toward) => {
					try {
						return child.handle?.anchor?.(name, toward);
					} catch {
						return undefined;
					}
				},
			});
		}
		const container: ResolvedBlock =
			containerKey === null
				? { key: '', id: undefined, type: definition.name, version: 1, body: '', property: rootLayout.property, node: { ...model.document.itemList[0]!, childList: model.document.itemList } }
				: resolveBlock(model.get(containerKey)!);
		try {
			layout.arrange(area, container, childList, {
				theme: themeContext(this.theme()),
				resolveLength,
				resolveColor: (value) => resolveColor(value, (token) => this.isKnownToken(token)),
				setting: (id) => this.registry.setting(id),
				note: model,
				readOnly: this.readOnly,
			});
		} catch (error) {
			area.dataset.oiProblem = error instanceof Error ? error.message : String(error);
		}
	}

	/**
	 * A block whose `{…}` doesn't read as properties: its text is kept as typed (the format keeps it), and a
	 * note above the block says so, with the usual slip mended in one click.
	 */
	private showPropertyProblem(element: HTMLElement, block: ResolvedBlock): void {
		const text = block.node.propertyText;
		let note = element.querySelector<HTMLElement>(':scope > .oi-property-problem');
		if (text === undefined) {
			note?.remove();
			return;
		}
		if (!note) {
			note = document.createElement('div');
			note.className = 'oi-property-problem';
			note.setAttribute('data-oi-problem', '');
			note.setAttribute('data-oi-interactive', '');
			element.prepend(note);
		}
		const repaired = repairPropertyText(text);
		note.innerHTML =
			`<span>${escapeHtml(t('The properties after {type} don’t read, so they do nothing yet:', { type: block.type }))} <code>${escapeHtml(text)}</code></span>` +
			(repaired ? `<button type="button" class="oi-property-mend" title="${escapeHtml(repaired)}">${escapeHtml(t('Make it a list'))}</button>` : '');
		note.querySelector('button')?.addEventListener('click', (event) => {
			event.stopPropagation();
			const model = this.model;
			if (!model?.get(block.key) || !repaired) return;
			const source = model.sourceOf(block.key);
			if (source.includes(text)) model.setSource(block.key, source.replace(text, repaired));
		});
	}

	private showPlaceholder(record: FrameRecord, block: ResolvedBlock): void {
		const owner = this.registry.ownerOf(block.type);
		record.element.dataset.oiModuleOff = '';
		const reason = owner ? `the ${owner} module is off (Setting → Module)` : 'no module is installed for this block type';
		// its whole text, what is in it too (a Board's blocks, as written), as it is in the file
		const lineList = serializeNode(block.node, this.registry.formatOption());
		const text = stripIndentList(lineList).join('\n');
		const said = `${reason}. Its text is kept as it is.`;
		// (long: on a Board it is folded to its name, and opens when pointed at, so what is around it stays in sight)
		const long = lineList.length > 3 || lineList.some((line) => line.length > 80);
		record.content.innerHTML =
			`<div class="oi-placeholder" data-reason="${owner ? 'Off' : 'Missing'}"${long ? ' data-oi-long' : ''} tabindex="0" title="${escapeHtml(`${block.type}: ${said}`)}"><div class="oi-placeholder-label">${escapeHtml(block.type)}<span>: ${escapeHtml(said)}</span></div>` +
			`<pre>${escapeHtml(text)}</pre></div>`;
	}

	/** A block that can't render as intended gets an outline in a warning color, with its text still shown. */
	private markBroken(record: FrameRecord): void {
		const { element, content } = record;
		const placeholder = content.querySelector<HTMLElement>(':scope > .oi-placeholder');
		const failed = content.querySelector(':scope > .oi-error');
		const problem = !placeholder && !failed && content.querySelector('[data-oi-problem]') !== null;
		element.classList.toggle('oi-broken', Boolean(placeholder || failed));
		element.classList.toggle('oi-has-problem', problem);
		if (placeholder || failed) element.dataset.oiBroken = placeholder ? (placeholder.dataset.reason ?? 'Missing') : 'Error';
		else delete element.dataset.oiBroken;
		// the public names a theme's CSS uses (Hook 1): a block that drew is `data-oi-block` and its module; one
		// that can't (its module off) is a `BlockOff` part instead, so a theme's rules for it never reach the stand-in
		if (placeholder || failed || element.dataset.oiModuleOff) {
			delete element.dataset.oiBlock;
			delete element.dataset.oiModule;
			element.dataset.oiPart = 'BlockOff';
		} else {
			element.dataset.oiBlock = record.type;
			const owner = this.registry.ownerOf(record.type);
			if (owner) element.dataset.oiModule = owner;
			else delete element.dataset.oiModule;
			if (element.dataset.oiPart === 'BlockOff') delete element.dataset.oiPart;
		}
	}

	private showError(record: FrameRecord, block: ResolvedBlock, error: unknown): void {
		this.destroyHandle(record);
		const message = error instanceof Error ? error.message : String(error);
		record.content.innerHTML =
			`<div class="oi-error"><div class="oi-error-label">${escapeHtml(block.type)} could not render: ${escapeHtml(message)}</div>` +
			`<pre data-oi-s="0">${escapeHtml(block.body)}</pre></div>`;
	}

	private destroyHandle(record: FrameRecord): void {
		try {
			record.handle?.destroy?.();
		} catch {
			// a failing destroy must not break the note
		}
		record.handle = undefined;
	}

	private applyTheme(tell = false): void {
		const theme = this.theme();
		applyThemeVariable(this.root, theme, this.registry.moduleTokenList());
		if (tell) for (const listener of this.themeListenerSet) listener();
		const context = themeContext(theme);
		for (const record of this.recordMap.values()) {
			try {
				record.handle?.theme?.(context);
			} catch {
				// a failed repaint keeps the previous paint
			}
		}
	}

	private installModuleStyle(): void {
		if (typeof document === 'undefined') return;
		const wanted = new Map(this.registry.styleList().map((item) => [item.name, item.style]));
		for (const [name, element] of this.styleElementMap) {
			if (!wanted.has(name)) {
				element.remove();
				this.styleElementMap.delete(name);
			}
		}
		for (const [name, style] of wanted) {
			if (this.styleElementMap.has(name)) continue;
			const element = document.createElement('style');
			element.dataset.oiModule = name;
			// in the layer of blocks' styles: theme layouts, a theme's own CSS, and snippets come after
			element.textContent = `@layer oi.module {
${style}
}`;
			document.head.append(element);
			this.styleElementMap.set(name, element);
		}
	}
}
