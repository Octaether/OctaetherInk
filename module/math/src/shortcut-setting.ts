// Setting → Math → Shortcut: every shortcut in its group, to search, turn on or off, change, add to,
// export as a CSV file, and import (with a look at what changes first). The groups are yours too: make
// one, rename it, drag it up or down, delete it; drag a row (⋮⋮) into another group; a built-in row can
// be removed (Removed, at the end, puts it back). Loaded when the page opens.

import { type HostContext, escapeHtml, t, tr } from '@octaether/core-sdk';
import { shortcutPreviewHtml } from './preview';
import {
	type ShortcutRow,
	type ShortcutWhen,
	builtInShortcutList,
	ownGroupList,
	ownShortcutList,
	ownShortcutValue,
	previewOf,
	readShortcutCsv,
	readTriggerText,
	removedShortcutList,
	shortcutCsv,
	shortcutGroupList,
	shortcutRowList,
	triggerText,
} from './shortcut';

/** What stays as the page is drawn again (after each change): the search, the groups open, a group being renamed. */
const shown = { query: '', openSet: new Set<string>(), pending: undefined as ShortcutRow[] | undefined, fresh: undefined as string | undefined, renaming: undefined as string | undefined };

const whenList: readonly { value: ShortcutWhen; title: string }[] = [
	{ value: 'Typed', title: 'As typed' },
	{ value: 'Tab', title: 'With Tab' },
	{ value: 'Off', title: 'Off' },
];

/** Six dots, as the note's block handle draws them. */
const gripMark = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
const grip = (title: string, attribute: string): string => `<span class="oi-shortcut-grip" ${attribute} title="${escapeHtml(t(title))}" aria-hidden="true">${gripMark}</span>`;

/** A row's preview as words a search finds: its character, or its TeX. */
function previewText(row: ShortcutRow): string {
	const preview = previewOf(row);
	return 'character' in preview ? preview.character : preview.tex;
}

export function mountShortcutSetting(element: HTMLElement, context: HostContext): () => void {
	const value = (): unknown => context.setting('Math.Shortcut');
	const own = (): ShortcutRow[] => ownShortcutList(value());
	/** The groups in order, as the page shows them. */
	const groupList = (rowList = shortcutRowList(own())): string[] => shortcutGroupList(rowList, ownGroupList(value()));
	/** Your rows (and, when given, your order of the groups) in one step of Ctrl+Z. */
	const save = (list: readonly ShortcutRow[], order: readonly string[] = ownGroupList(value())): void => {
		const next = ownShortcutValue(list, order);
		context.setSetting?.('Math.Shortcut', next.length ? next : undefined);
	};
	/** A row as you have it now: yours where you changed it, the built-in one otherwise. */
	const builtIn = (trigger: string): ShortcutRow | undefined => builtInShortcutList.find((row) => row.trigger === trigger);
	const same = (left: ShortcutRow | undefined, right: ShortcutRow): boolean => left !== undefined && left.becomes === right.becomes && left.category === right.category && left.when === right.when && (left.also ?? []).join(' ') === (right.also ?? []).join(' ');
	/** Yours with rows put in place of the ones under their triggers (dropped where they are the built-in ones again; undefined: gone). */
	const withRow = (list: ShortcutRow[], trigger: string, row: ShortcutRow | undefined): ShortcutRow[] => {
		const next = list.filter((item) => item.trigger !== trigger && item.trigger !== row?.trigger);
		if (row && !same(builtIn(row.trigger), row)) next.push(row);
		return next;
	};
	const change = (trigger: string, row: ShortcutRow | undefined): void => {
		save(withRow(own(), trigger, row));
		draw();
	};
	/** A row out of the list: a built-in one goes to Removed, one of yours goes. */
	const remove = (row: ShortcutRow): ShortcutRow | undefined => (builtIn(row.trigger) ? { ...row, when: 'Removed' } : undefined);

	const rowHtml = (row: ShortcutRow, ownTrigger: Set<string>, group: readonly string[], fresh = false): string => {
		const isOwn = ownTrigger.has(row.trigger);
		const isBuiltIn = builtIn(row.trigger) !== undefined;
		return (
			`<div class="oi-shortcut-row${row.when === 'Off' ? ' off' : ''}" data-trigger="${escapeHtml(row.trigger)}"${isOwn ? ' data-own' : ''}>` +
			grip('Drag to another group', 'data-row-grip') +
			`<input type="checkbox" class="oi-shortcut-on" aria-label="${escapeHtml(t('On'))}"${row.when === 'Off' ? '' : ' checked'}>` +
			`<input class="oi-shortcut-trigger" value="${escapeHtml(triggerText(row))}" spellcheck="false" aria-label="${escapeHtml(t('What you type'))}" title="${escapeHtml(t('What you type; more than one with spaces between: \\varepsilon :e'))}">` +
			'<span class="oi-shortcut-arrow">→</span>' +
			`<input class="oi-shortcut-becomes" value="${escapeHtml(row.becomes)}" spellcheck="false" aria-label="${escapeHtml(t('What it becomes'))}">` +
			`<span class="oi-shortcut-preview" data-oi-literal>${shortcutPreviewHtml(row)}</span>` +
			(fresh ? `<select class="oi-shortcut-category" aria-label="${escapeHtml(t('Group'))}">${group.map((category) => `<option value="${escapeHtml(category)}"${category === row.category ? ' selected' : ''}>${escapeHtml(t(category))}</option>`).join('')}</select>` : '') +
			`<select class="oi-shortcut-when" aria-label="${escapeHtml(t('When'))}">${whenList.map((item) => `<option value="${item.value}"${item.value === row.when ? ' selected' : ''}>${escapeHtml(t(item.title))}</option>`).join('')}</select>` +
			(isOwn && isBuiltIn ? `<button type="button" class="oi-shortcut-reset" title="${escapeHtml(t('Back to how the app has it'))}">${escapeHtml(t('Reset'))}</button>` : '<span></span>') +
			`<button type="button" class="oi-shortcut-remove" aria-label="${escapeHtml(t('Remove'))}" title="${escapeHtml(t(isBuiltIn ? 'Remove (Removed, at the end, puts it back)' : 'Remove'))}">×</button>` +
			'</div>'
		);
	};

	const groupHtml = (category: string, list: readonly ShortcutRow[], ownTrigger: Set<string>, group: readonly string[], open: boolean): string => {
		const name =
			shown.renaming === category
				? `<input class="oi-shortcut-group-rename" value="${escapeHtml(t(category))}" spellcheck="false" aria-label="${escapeHtml(t('Group'))}">`
				: `<span class="oi-shortcut-group-name">${escapeHtml(t(category))}</span> <small>${list.length}</small>`;
		return (
			`<details class="oi-shortcut-group" data-category="${escapeHtml(category)}"${open ? ' open' : ''}>` +
			`<summary>${grip('Drag to move the group', 'data-group-grip')}${name}` +
			`<span class="oi-shortcut-group-tool"><button type="button" data-rename title="${escapeHtml(t('Rename the group'))}">${escapeHtml(t('Rename'))}</button><button type="button" data-delete-group title="${escapeHtml(t('Delete the group and its shortcuts (Ctrl+Z brings them back)'))}" aria-label="${escapeHtml(t('Delete the group'))}">×</button></span></summary>` +
			(list.map((row) => rowHtml(row, ownTrigger, group)).join('') || `<p class="oi-shortcut-empty">${escapeHtml(t('None yet. Add one: pi → π, or a word of your own.'))}</p>`) +
			`<button type="button" class="oi-shortcut-add" data-add="${escapeHtml(category)}">+ ${escapeHtml(t('Add'))}</button></details>`
		);
	};

	const draw = (): void => {
		const ownList = own();
		const ownTrigger = new Set(ownList.map((row) => row.trigger));
		const query = shown.query.trim().toLowerCase();
		const match = (row: ShortcutRow): boolean => !query || triggerText(row).toLowerCase().includes(query) || row.becomes.toLowerCase().includes(query) || previewText(row).includes(query) || t(row.category).toLowerCase().includes(query);
		const allRow = shortcutRowList(ownList);
		const group = groupList(allRow);
		const ownGroup = new Set(ownGroupList(value()));
		const rowList = allRow.filter(match);
		const removedList = removedShortcutList(ownList).filter(match);
		// the row just added sits under the bar, where Add was pressed, until another is added or the page opens again
		const freshRow = shown.fresh ? rowList.find((row) => row.trigger === shown.fresh) : undefined;
		const pending = shown.pending;
		element.innerHTML =
			'<div class="oi-shortcut">' +
			'<div class="oi-shortcut-bar">' +
			`<input type="search" class="oi-shortcut-search" placeholder="${escapeHtml(t('Search shortcuts'))}" value="${escapeHtml(shown.query)}" aria-label="${escapeHtml(t('Search shortcuts'))}">` +
			`<button type="button" data-action="Add">${escapeHtml(t('Add'))}</button>` +
			`<button type="button" data-action="NewGroup">${escapeHtml(t('New group'))}</button>` +
			`<button type="button" data-action="Export">${escapeHtml(t('Export'))}</button>` +
			`<button type="button" data-action="Import">${escapeHtml(t('Import'))}</button>` +
			(ownList.length || ownGroup.size ? `<button type="button" data-action="ResetAll">${escapeHtml(t('Reset all'))}</button>` : '') +
			'<input type="file" accept=".csv,text/csv" hidden>' +
			'</div>' +
			(pending
				? `<div class="oi-shortcut-import"><span>${escapeHtml(importSummary(pending, ownList))}</span><button type="button" data-action="Apply">${escapeHtml(t('Apply'))}</button><button type="button" data-action="Cancel">${escapeHtml(t('Cancel'))}</button></div>`
				: '') +
			(freshRow ? `<div class="oi-shortcut-fresh">${rowHtml(freshRow, ownTrigger, group, true)}</div>` : '') +
			'<ul class="oi-shortcut-explain">' +
			`<li>${escapeHtml(t('A word becomes math as you finish it: a space, Tab, or any other character after it. \\ and a name gives a symbol or a structure.'))}</li>` +
			`<li>${escapeHtml(t('A row can have more than one trigger, with spaces between: \\varepsilon :e. One that starts with a sign (:e, @a, ;;) becomes math the moment it is typed, with nothing after it.'))}</li>` +
			`<li>${escapeHtml(t('{letter} stands for any one letter, {number} for a number; in what it becomes, {} and # are places Tab goes to.'))}</li>` +
			`<li>${escapeHtml(t('Drag ⋮⋮ to move a row into another group, or a group up or down.'))}</li>` +
			'</ul>' +
			group
				.map((category) => {
					const list = rowList.filter((row) => row.category === category && row !== freshRow);
					// a group with nothing in it shows while you look at all of them, if it is one you made
					if (list.length === 0 && (query !== '' || !ownGroup.has(category))) return '';
					return groupHtml(category, list, ownTrigger, group, query !== '' || shown.openSet.has(category) || shown.renaming === category);
				})
				.join('') +
			(removedList.length
				? `<details class="oi-shortcut-group oi-shortcut-removed" data-removed${query ? ' open' : ''}><summary><span class="oi-shortcut-group-name">${escapeHtml(t('Removed'))}</span> <small>${removedList.length}</small></summary>${removedList
						.map(
							(row) =>
								`<div class="oi-shortcut-row oi-shortcut-row-removed" data-trigger="${escapeHtml(row.trigger)}"><code>${escapeHtml(row.trigger)}</code><span class="oi-shortcut-arrow">→</span><span class="oi-shortcut-preview" data-oi-literal>${shortcutPreviewHtml(row)}</span><button type="button" class="oi-shortcut-reset" data-put-back>${escapeHtml(t('Put back'))}</button></div>`,
						)
						.join('')}</details>`
				: '') +
			'</div>';
		bind();
		const rename = element.querySelector<HTMLInputElement>('.oi-shortcut-group-rename');
		if (rename) {
			rename.focus();
			rename.select();
		}
	};

	const importSummary = (list: readonly ShortcutRow[], ownList: readonly ShortcutRow[]): string => {
		const current = shortcutRowList(ownList);
		let added = 0;
		let changed = 0;
		for (const row of list) {
			const now = current.find((item) => item.trigger === row.trigger);
			if (!now) added++;
			else if (!same(now, row)) changed++;
		}
		return tr`${list.length} shortcuts in the file: ${added} new, ${changed} changed.`;
	};

	// ---- groups: made, renamed, deleted, moved; each one step of Ctrl+Z

	const newGroup = (): void => {
		const order = groupList();
		let name = t('New group');
		for (let count = 2; order.includes(name); count++) name = `${t('New group')} ${count}`;
		shown.renaming = name;
		shown.openSet.add(name);
		save(own(), [name, ...order]);
		draw();
	};

	const renameGroup = (from: string, to: string): void => {
		shown.renaming = undefined;
		const order = groupList();
		if (!to || to === from || to === t(from) || order.includes(to)) {
			draw();
			return;
		}
		let list = own();
		for (const row of [...shortcutRowList(list), ...removedShortcutList(list)]) if (row.category === from) list = withRow(list, row.trigger, { ...row, category: to });
		if (shown.openSet.delete(from)) shown.openSet.add(to);
		save(
			list,
			order.map((name) => (name === from ? to : name)),
		);
		draw();
	};

	const deleteGroup = (category: string): void => {
		let list = own();
		for (const row of shortcutRowList(list)) if (row.category === category) list = withRow(list, row.trigger, remove(row));
		save(
			list,
			groupList().filter((name) => name !== category),
		);
		draw();
	};

	const moveGroup = (category: string, before: string | undefined): void => {
		const order = groupList().filter((name) => name !== category);
		const at = before === undefined ? order.length : order.indexOf(before);
		order.splice(at < 0 ? order.length : at, 0, category);
		save(own(), order);
		draw();
	};

	/**
	 * A press on a grip that becomes a drag after 4 px: a copy of `source` (the row, or the group's heading) follows
	 * the pointer, `move` runs while it goes, `drop` where it is let go.
	 */
	const dragFrom = (handle: HTMLElement, source: HTMLElement, move: (event: PointerEvent) => void, drop: (event: PointerEvent) => void, end: () => void): void => {
		handle.addEventListener('pointerdown', (down) => {
			if (down.button !== 0) return;
			down.preventDefault();
			let started = false;
			let ghost: HTMLElement | undefined;
			const onMove = (event: PointerEvent): void => {
				if (!started && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 4) return;
				if (!started) {
					ghost = document.createElement('div');
					ghost.className = 'oi-shortcut oi-shortcut-ghost';
					ghost.setAttribute('aria-hidden', 'true');
					ghost.style.width = `${Math.min(source.getBoundingClientRect().width, 520)}px`;
					let copy = source.cloneNode(true) as HTMLElement;
					copy.classList.remove('dragging');
					// a group's heading keeps its look inside a group of its own
					if (source.tagName === 'SUMMARY') {
						const group = document.createElement('details');
						group.className = 'oi-shortcut-group';
						group.append(copy);
						copy = group;
					}
					ghost.append(copy);
					document.body.append(ghost);
				}
				started = true;
				event.preventDefault();
				if (ghost) ghost.style.transform = `translate(${event.clientX + 14}px, ${event.clientY + 10}px)`;
				move(event);
			};
			const onUp = (event: PointerEvent): void => {
				document.removeEventListener('pointermove', onMove);
				document.removeEventListener('pointerup', onUp);
				document.removeEventListener('pointercancel', onUp);
				ghost?.remove();
				end();
				if (started && event.type === 'pointerup') drop(event);
			};
			document.addEventListener('pointermove', onMove);
			document.addEventListener('pointerup', onUp);
			document.addEventListener('pointercancel', onUp);
		});
		// the grip is in a group's heading: a click on it opens or closes nothing
		handle.addEventListener('click', (event) => event.preventDefault());
	};

	const bind = (): void => {
		const search = element.querySelector<HTMLInputElement>('.oi-shortcut-search')!;
		search.addEventListener('input', () => {
			shown.query = search.value;
			draw();
			const next = element.querySelector<HTMLInputElement>('.oi-shortcut-search')!;
			next.focus();
			next.setSelectionRange(next.value.length, next.value.length);
		});
		const groupElementList = [...element.querySelectorAll<HTMLDetailsElement>('.oi-shortcut-group:not([data-removed])')];
		for (const group of element.querySelectorAll<HTMLDetailsElement>('.oi-shortcut-group')) {
			group.addEventListener('toggle', () => {
				if (shown.query || group.dataset.category === undefined) return;
				if (group.open) shown.openSet.add(group.dataset.category);
				else shown.openSet.delete(group.dataset.category);
			});
		}
		const container = element.querySelector<HTMLElement>('.oi-shortcut')!;
		const marker = document.createElement('div');
		marker.className = 'oi-shortcut-drop-line';
		for (const group of groupElementList) {
			const category = group.dataset.category!;
			const summary = group.querySelector('summary')!;
			// a group dragged up or down: it goes before the group whose heading's middle is under the pointer
			let before: string | undefined;
			dragFrom(
				summary.querySelector<HTMLElement>('[data-group-grip]')!,
				summary,
				(event) => {
					group.classList.add('dragging');
					before = undefined;
					let top = container.scrollHeight;
					for (const other of groupElementList) {
						const rect = other.getBoundingClientRect();
						if (event.clientY < rect.top + Math.min(rect.height, 28) / 2) {
							before = other.dataset.category;
							top = other.offsetTop;
							break;
						}
						top = other.offsetTop + other.offsetHeight;
					}
					marker.style.top = `${top - 1}px`;
					container.append(marker);
				},
				() => {
					if (before !== category) moveGroup(category, before);
				},
				() => {
					group.classList.remove('dragging');
					marker.remove();
				},
			);
			summary.querySelector('[data-rename]')?.addEventListener('click', (event) => {
				event.preventDefault();
				shown.renaming = category;
				draw();
			});
			summary.querySelector('[data-delete-group]')?.addEventListener('click', (event) => {
				event.preventDefault();
				deleteGroup(category);
			});
			const rename = summary.querySelector<HTMLInputElement>('.oi-shortcut-group-rename');
			if (rename) {
				let done = false;
				const finish = (keep: boolean): void => {
					if (done) return;
					done = true;
					if (keep) renameGroup(category, rename.value.trim());
					else {
						shown.renaming = undefined;
						draw();
					}
				};
				// typing a space in a heading would open or close the group
				rename.addEventListener('keyup', (event) => event.preventDefault());
				rename.addEventListener('click', (event) => event.preventDefault());
				rename.addEventListener('keydown', (event) => {
					event.stopPropagation();
					if (event.key === 'Enter') finish(true);
					else if (event.key === 'Escape') finish(false);
				});
				rename.addEventListener('blur', () => finish(true));
			}
		}
		const file = element.querySelector<HTMLInputElement>('input[type="file"]')!;
		file.addEventListener('change', async () => {
			const chosen = file.files?.[0];
			if (!chosen) return;
			const { rowList } = readShortcutCsv(await chosen.text());
			shown.pending = rowList;
			draw();
		});
		/** A new row in a group: under the bar (Add there), or at the group's end (its own +); its trigger picked to type over. */
		const add = (category: string, fresh: boolean): void => {
			let trigger = 'new';
			for (let count = 2; [...shortcutRowList(own()), ...removedShortcutList(own())].some((row) => row.trigger === trigger); count++) trigger = `new${count}`;
			shown.fresh = fresh ? trigger : undefined;
			shown.openSet.add(category);
			change(trigger, { trigger, becomes: '', category, when: 'Typed' });
			const field = element.querySelector<HTMLInputElement>(`.oi-shortcut-row[data-trigger="${trigger}"] .oi-shortcut-trigger`);
			field?.scrollIntoView({ block: 'nearest' });
			field?.focus();
			field?.select();
		};
		for (const button of element.querySelectorAll<HTMLButtonElement>('[data-add]')) button.addEventListener('click', () => add(button.dataset.add!, false));
		const action: Readonly<Record<string, () => void>> = {
			Add: () => add(groupList()[0]!, true),
			NewGroup: newGroup,
			Export: () => {
				const url = URL.createObjectURL(new Blob([shortcutCsv(shortcutRowList(own()))], { type: 'text/csv' }));
				const link = document.createElement('a');
				link.href = url;
				link.download = 'Math shortcut.csv';
				link.click();
				setTimeout(() => URL.revokeObjectURL(url), 1000);
			},
			Import: () => file.click(),
			ResetAll: () => {
				save([], []);
				draw();
			},
			Apply: () => {
				const list = shown.pending ?? [];
				shown.pending = undefined;
				let merged = own();
				for (const row of list) merged = withRow(merged, row.trigger, row);
				save(merged);
				draw();
			},
			Cancel: () => {
				shown.pending = undefined;
				draw();
			},
		};
		for (const button of element.querySelectorAll<HTMLButtonElement>('[data-action]')) button.addEventListener('click', () => action[button.dataset.action!]?.());
		for (const rowElement of element.querySelectorAll<HTMLElement>('.oi-shortcut-row-removed')) {
			const trigger = rowElement.dataset.trigger!;
			rowElement.querySelector('[data-put-back]')?.addEventListener('click', () => change(trigger, builtIn(trigger)));
		}
		for (const rowElement of element.querySelectorAll<HTMLElement>('.oi-shortcut-row:not(.oi-shortcut-row-removed)')) {
			const trigger = rowElement.dataset.trigger!;
			const current = (): ShortcutRow => shortcutRowList(own()).find((row) => row.trigger === trigger) ?? { trigger, becomes: '', category: groupList()[0]!, when: 'Typed' };
			// a row dragged into another group: the group under the pointer is lit, and takes it when let go
			let target: HTMLElement | undefined;
			dragFrom(
				rowElement.querySelector<HTMLElement>('[data-row-grip]')!,
				rowElement,
				(event) => {
					rowElement.classList.add('dragging');
					const group = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.oi-shortcut-group:not([data-removed])') ?? undefined;
					if (group === target) return;
					target?.classList.remove('oi-shortcut-drop');
					target = group;
					target?.classList.add('oi-shortcut-drop');
				},
				() => {
					const category = target?.dataset.category;
					if (category && category !== current().category) {
						shown.openSet.add(category);
						change(trigger, { ...current(), category });
					}
				},
				() => {
					rowElement.classList.remove('dragging');
					target?.classList.remove('oi-shortcut-drop');
				},
			);
			rowElement.querySelector<HTMLInputElement>('.oi-shortcut-on')!.addEventListener('change', (event) => {
				const on = (event.target as HTMLInputElement).checked;
				const base = builtIn(trigger)?.when ?? 'Typed';
				change(trigger, { ...current(), when: on ? (base === 'Off' || base === 'Removed' ? 'Typed' : base) : 'Off' });
			});
			rowElement.querySelector<HTMLSelectElement>('.oi-shortcut-when')!.addEventListener('change', (event) => change(trigger, { ...current(), when: (event.target as HTMLSelectElement).value as ShortcutWhen }));
			rowElement.querySelector<HTMLInputElement>('.oi-shortcut-becomes')!.addEventListener('change', (event) => change(trigger, { ...current(), becomes: (event.target as HTMLInputElement).value }));
			// every trigger in one field: a built-in row keeps its own first (it is how the app knows the row), the rest are others
			const triggerField = rowElement.querySelector<HTMLInputElement>('.oi-shortcut-trigger')!;
			triggerField.addEventListener('change', () => {
				const typed = readTriggerText(triggerField.value);
				const { also: _also, ...rest } = current();
				const isBuiltIn = builtIn(trigger) !== undefined;
				const first = isBuiltIn ? trigger : typed.trigger;
				if (!first) {
					draw();
					return;
				}
				const alsoList = (isBuiltIn ? [typed.trigger, ...typed.also] : typed.also).filter((item) => item && item !== first);
				const next: ShortcutRow = { ...rest, trigger: first, ...(alsoList.length ? { also: alsoList } : {}) };
				if (shown.fresh === trigger) shown.fresh = first;
				change(trigger, next);
				// on to what it becomes
				if (first !== trigger) element.querySelector<HTMLInputElement>(`.oi-shortcut-row[data-trigger="${CSS.escape(first)}"] .oi-shortcut-becomes`)?.focus();
			});
			rowElement.querySelector<HTMLSelectElement>('.oi-shortcut-category')?.addEventListener('change', (event) => change(trigger, { ...current(), category: (event.target as HTMLSelectElement).value }));
			rowElement.querySelector('.oi-shortcut-reset')?.addEventListener('click', () => change(trigger, builtIn(trigger)));
			rowElement.querySelector('.oi-shortcut-remove')?.addEventListener('click', () => change(trigger, remove(current())));
		}
	};

	shown.fresh = undefined;
	shown.renaming = undefined;
	draw();
	return () => element.replaceChildren();
}
