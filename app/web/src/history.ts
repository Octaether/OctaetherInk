// Which history Ctrl+Z takes back. There are two: each note's own (its text, properties, renames, and
// settings changed from a menu on it, such as a tag's color) and Setting's (a setting, a theme edited, the
// language, a theme deleted). Ctrl+Z takes back whichever step is the latest of the two; Ctrl+Shift+Z
// makes again, in the opposite order, what Ctrl+Z took back. A field holding something typed and not
// kept yet (a note's name) is put back first. Setting, while open, has only its own (setting-modal.ts).

/** One history: when its last step was made, and taking a step back or again. */
export interface HistorySource {
	/** When the step Ctrl+Z would take back was made (undefined: none). */
	undoTime(): number | undefined;
	canRedo(): boolean;
	step(kind: 'Undo' | 'Redo'): void;
}

export interface HistoryRouterOption {
	/** The note's history; undefined while no note is in front (the graph, a plugin's page). */
	note(): HistorySource | undefined;
	setting: HistorySource;
}

export type HistoryKind = 'Note' | 'Setting';

export class HistoryRouter {
	/** What each Ctrl+Z took back, so Ctrl+Shift+Z makes the same one again. */
	private readonly undoneList: HistoryKind[] = [];

	constructor(private readonly option: HistoryRouterOption) {}

	/** Takes a step back or again; which history it was in (undefined: nothing to take). */
	step(kind: 'Undo' | 'Redo'): HistoryKind | undefined {
		const note = this.option.note();
		const setting = this.option.setting;
		if (kind === 'Undo') {
			const noteTime = note?.undoTime();
			const settingTime = setting.undoTime();
			if (noteTime === undefined && settingTime === undefined) return undefined;
			const which: HistoryKind = settingTime !== undefined && (noteTime === undefined || settingTime > noteTime) ? 'Setting' : 'Note';
			(which === 'Setting' ? setting : note!).step('Undo');
			this.undoneList.push(which);
			return which;
		}
		// the one taken back last, if it can still be made again (a new step since clears it); else the other
		const can = (which: HistoryKind): boolean => (which === 'Setting' ? setting.canRedo() : note?.canRedo() === true);
		const last = this.undoneList.at(-1);
		const which: HistoryKind | undefined = last && can(last) ? last : can('Note') ? 'Note' : can('Setting') ? 'Setting' : undefined;
		if (!which) {
			this.undoneList.length = 0;
			return undefined;
		}
		const at = this.undoneList.lastIndexOf(which);
		if (at >= 0) this.undoneList.splice(at, 1);
		(which === 'Setting' ? setting : note!).step('Redo');
		return which;
	}
}

/**
 * A field typed into and not kept yet (its `data-oi-committed` holds what is kept): Ctrl+Z puts that
 * back first. True when it did.
 */
export function revertField(active: Element | null): boolean {
	if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return false;
	if (active.dataset.oiCommitted === undefined || active.value === active.dataset.oiCommitted) return false;
	active.value = active.dataset.oiCommitted;
	active.dispatchEvent(new Event('input', { bubbles: true }));
	return true;
}

/** Fields that keep their own undo: dialogs, search boxes, the Source view. */
export function ownUndoField(target: Element | null): boolean {
	if (target instanceof HTMLElement && target.closest('#sourceHost')) return true;
	const textField = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && ['text', 'search', 'email', 'url', ''].includes(target.type)) || (target instanceof HTMLElement && target.isContentEditable);
	return textField && (target as HTMLElement).dataset.oiCommitted === undefined;
}
