// Setting → Hotkey. Every command with its keys: click + and press the keys you want (like the
// controls screen of a game), × removes a key, ↺ puts the default back. Keys used twice turn red.
// Macros are your own commands: a list of steps (any command, e.g. "toggle a setting"), with
// hotkeys of their own. Everything is saved in the browser and in the vault's .oi/Hotkey.oi.

import { t, tr } from '@octaether/core-sdk';
import { type CommandRegistry, eventChord, isApplePlatform, mouseChord, parseHotkey } from '@octaether/core-edit';
import type { SettingDefinition } from '@octaether/core-sdk';
import { icon, markIcon } from './icon';
import { linkCommandOpen } from './note-open';
import type { Macro, MacroStep, SettingStore } from './setting-store';
import { confirmDialog, escapeHtml, openModal } from './ui';

export interface HotkeyEditorOption {
	setting: SettingStore;
	commandRegistry: CommandRegistry;
	/** Keys or macros changed: bindings and macro commands are rebuilt. */
	onChange(): void;
	themeList(): string[];
	settingList(): SettingDefinition[];
	keyText(key: string): string;
}

/** Arguments some commands take, as a list to pick from. */
function argumentChoiceList(command: string, option: HotkeyEditorOption): { value: string; label: string }[] | undefined {
	if (command === 'Setting.Toggle') {
		return option
			.settingList()
			.filter((setting) => setting.type === 'Toggle' || setting.type === 'Choice')
			.map((setting) => ({ value: setting.id, label: `${setting.title} (${setting.id})` }));
	}
	if (command === 'Theme.Switch') return ['System', ...option.themeList()].map((name) => ({ value: name, label: name }));
	if (command === 'View.Set') return ['Source', 'Edit', 'Read'].map((name) => ({ value: name, label: name }));
	return undefined;
}

/** Commands a click can be a key of (`Mod+LeftClick`, `MiddleClick`): the ones that open the link clicked. */
const takesClick = (command: string): boolean => command in linkCommandOpen;

/**
 * Keys as one writes them in the search: Ctrl, Cmd, ⌘, and Mod alike, Option and ⌥ as Alt, ⇧ as Shift, no spaces
 * (`ctrl+shift+c`, `⌘⇧C`, and `Mod+Shift+C` all read `mod+shift+c`).
 */
function plainKey(text: string): string {
	return text
		.toLowerCase()
		.replace(/\s+/g, '')
		.replace(/⌘|command|cmd|control|ctrl|meta/g, 'mod+')
		.replace(/⌥|option|opt/g, 'alt+')
		.replace(/⇧/g, 'shift+')
		// a left click is a click; Middle-click and middleclick alike
		.replace(/-/g, '')
		.replace(/leftclick/g, 'click')
		.replace(/\++/g, '+')
		.replace(/^\+|\+$/g, '');
}

/** Keys a typed key may name, as a chord writes them (case aside), with the other names people use for them. */
const namedKeyMap: Readonly<Record<string, string>> = {
	enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape', tab: 'Tab', backspace: 'Backspace', delete: 'Delete', del: 'Delete', insert: 'Insert',
	home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', space: ' ', plus: '+',
	arrowup: 'ArrowUp', up: 'ArrowUp', arrowdown: 'ArrowDown', down: 'ArrowDown', arrowleft: 'ArrowLeft', left: 'ArrowLeft', arrowright: 'ArrowRight', right: 'ArrowRight',
};
const clickKeyMap: Readonly<Record<string, string>> = { click: 'LeftClick', leftclick: 'LeftClick', middleclick: 'MiddleClick', rightclick: 'RightClick' };

/**
 * A key typed as text (`ctrl+shift+k`, `Cmd+K`, `Ctrl+K Ctrl+C`, `middle-click`) read as a binding writes it, or why
 * it can't be: Ctrl (on a Mac, Cmd) is the primary key, `Mod`, so it works as the same key pressed would; a click
 * only for a command that takes one.
 */
export function readTypedKey(text: string, option: { apple: boolean; click: boolean }): { key: string } | { problem: string } {
	const chordTextList = text.trim().split(/\s+/).filter(Boolean);
	if (chordTextList.length === 0) return { problem: t('Type a key, such as Ctrl+Shift+K') };
	if (chordTextList.length > 2) return { problem: t('At most two chords in a row') };
	const chordList: string[] = [];
	for (const chordText of chordTextList) {
		// a "+" key at the end: "Ctrl++"
		const partList = chordText.endsWith('++') ? [...chordText.slice(0, -2).split('+'), '+'] : chordText.split('+');
		const keyText = partList.pop() ?? '';
		const modifierSet = new Set<string>();
		for (const part of partList) {
			const name = part.toLowerCase().replace(/[^a-z⌘⌥⇧]/g, '');
			const modifier =
				name === 'mod' ? 'Mod'
				: ['ctrl', 'control'].includes(name) ? (option.apple ? 'Ctrl' : 'Mod')
				: ['cmd', 'command', 'meta', 'win', '⌘'].includes(name) ? (option.apple ? 'Mod' : 'Meta')
				: ['alt', 'option', 'opt', '⌥'].includes(name) ? 'Alt'
				: ['shift', '⇧'].includes(name) ? 'Shift'
				: undefined;
			if (!modifier) return { problem: tr`“${part}” isn’t Ctrl, Alt, Shift, or Cmd` };
			modifierSet.add(modifier);
		}
		const plain = keyText.toLowerCase().replace(/[-_\s]/g, '');
		let key: string | undefined;
		if (keyText.length === 1 && keyText !== ' ') key = keyText.toUpperCase();
		else if (/^f([1-9]|1\d|2[0-4])$/.test(plain)) key = plain.toUpperCase();
		else if (namedKeyMap[plain]) key = namedKeyMap[plain];
		else if (clickKeyMap[plain]) {
			if (!option.click) return { problem: t('A click is a key only for the commands that open a link') };
			if (chordTextList.length > 1) return { problem: t('A click is a key on its own, not in a row') };
			key = clickKeyMap[plain];
		}
		if (!key) return { problem: keyText === '' ? t('A key goes after the last +') : tr`No key is called “${keyText}”` };
		chordList.push([...['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'].filter((modifier) => modifierSet.has(modifier)), key].join('+'));
	}
	return { key: chordList.join(' ') };
}

function pascalId(title: string): string {
	const word = title
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.split(/\s+/)
		.filter(Boolean)
		.map((part) => part[0]!.toUpperCase() + part.slice(1))
		.join('');
	return /^[A-Z]/.test(word) ? word : `Macro${word}`;
}

export function renderHotkeyEditor(container: HTMLElement, option: HotkeyEditorOption): void {
	let filter = '';
	/** Keys pressed to search (the keyboard button): only commands with exactly that chord show. */
	let filterChord: string | undefined;
	/** Ends what is waiting for keys (a + recording, or the keyboard button): one at a time. */
	let stopRecording: (() => void) | undefined;
	/** A command shown for the search: its name, or one of its keys (exactly the chord pressed). */
	const matches = (title: string, id: string, keyList: readonly string[]): boolean => {
		if (filterChord !== undefined) return keyList.some((key) => (parseHotkey(key) ?? [key]).includes(filterChord!));
		if (filter === '') return true;
		const plain = plainKey(filter);
		return `${t(title)} ${title} ${id}`.toLowerCase().includes(filter) || (plain !== '' && keyList.some((key) => plainKey(key).includes(plain) || plainKey(option.keyText(key)).includes(plain)));
	};

	/** Two bindings clash when they are the same chords where the same keys work. */
	const clashKey = (key: string, when: string | undefined): string => `${(parseHotkey(key) ?? [key]).join(' ')}|${when ?? ''}`;
	const conflictMap = (): Map<string, string[]> => {
		const map = new Map<string, string[]>();
		for (const binding of option.setting.bindingList()) {
			const key = clashKey(binding.key, binding.when);
			map.set(key, [...(map.get(key) ?? []), binding.command]);
		}
		return map;
	};

	const render = (): void => {
		stopRecording?.();
		const conflict = conflictMap();
		const commandList = option.commandRegistry.list().filter((command) => matches(command.title, command.id, option.setting.keyListOf(command.id)));
		const macroList = option.setting.macroList();
		container.innerHTML =
			`<div class="hotkey-head"><input class="hotkey-search" placeholder="${escapeHtml(t('Filter by name or key (ctrl+k)'))}" aria-label="Filter hotkeys" spellcheck="false"><button type="button" class="setting-button hotkey-press${filterChord !== undefined ? ' recording' : ''}" data-action="PressKey" title="${escapeHtml(t('Press keys to find what uses them'))}" aria-label="${escapeHtml(t('Press keys to find what uses them'))}">${icon.Keyboard}</button><button type="button" class="setting-button" data-action="ResetAll">Reset all to default</button></div>` +
			'<p class="setting-explain">Click <b>+</b> and press the keys you want; <kbd>Esc</kbd> cancels. For the commands that open a link, a click is a key too: click with the button and the keys you want (<kbd>Ctrl+Left-click</kbd>, <kbd>Middle-click</kbd>, <kbd>Right-click</kbd>, or a plain left click, which then opens links instead of editing them). Two chords in a row work too (<kbd>Ctrl+K</kbd> then <kbd>Ctrl+C</kbd>). A red key is used by more than one command. A browser tab can’t use a few keys the browser keeps for itself (<kbd>Ctrl+N</kbd>, <kbd>Ctrl+T</kbd>, <kbd>Ctrl+W</kbd>).</p>' +
			`<div class="macro-section"><div class="setting-subhead"><h3>Macro</h3><button type="button" class="setting-button" data-action="NewMacro">${markIcon.Plus}<span>New macro</span></button></div>` +
			(macroList.length === 0
				? '<p class="setting-explain">A macro runs several commands in a row, or toggles a setting, from one key. It shows up below and in the command palette.</p>'
				: macroList
						.map(
							(macro) =>
								`<div class="macro-row"><div><b>${escapeHtml(macro.title)}</b><small>${escapeHtml(macro.stepList.map((step) => `${option.commandRegistry.get(step.command)?.title ?? step.command}${step.argument ? ` (${step.argument})` : ''}`).join(' → '))}</small></div><button type="button" class="setting-button" data-edit-macro="${escapeHtml(macro.id)}">Edit</button></div>`,
						)
						.join('')) +
			'</div>' +
			`<div class="hotkey-table">${commandList
				.map((command) => {
					const keyList = option.setting.keyListOf(command.id);
					const when = option.setting.defaultBindingList.find((binding) => binding.command === command.id)?.when;
					const chipList = keyList
						.map((key) => {
							const clash = (conflict.get(clashKey(key, when)) ?? []).filter((other) => other !== command.id);
							return `<span class="key-chip${clash.length ? ' conflict' : ''}"${clash.length ? ` title="Also used by: ${escapeHtml(clash.map((other) => option.commandRegistry.get(other)?.title ?? other).join(', '))}"` : ''}><kbd>${escapeHtml(option.keyText(key))}</kbd><button type="button" data-remove-key="${escapeHtml(key)}" data-command="${escapeHtml(command.id)}" aria-label="${escapeHtml(t('Remove {key}', { key: option.keyText(key) }))}">${markIcon.Cross}</button></span>`;
						})
						.join('');
					return (
						`<div class="hotkey-row"><div class="hotkey-command"><span>${escapeHtml(command.title)}</span><small>${escapeHtml(command.id)}</small></div>` +
						`<div class="hotkey-key-list">${chipList}<button type="button" class="key-add" data-record="${escapeHtml(command.id)}" title="Add a key" aria-label="${escapeHtml(t('Add a key for {command}', { command: t(command.title) }))}">${markIcon.Plus}</button></div>` +
						`${option.setting.isCustomized(command.id) ? `<button type="button" class="key-reset" data-reset="${escapeHtml(command.id)}" title="Back to the default keys" aria-label="Back to the default keys">↺</button>` : '<span class="key-reset-space"></span>'}</div>`
					);
				})
				.join('')}</div>`;
		const search = container.querySelector<HTMLInputElement>('.hotkey-search')!;
		search.value = filterChord !== undefined ? option.keyText(filterChord) : filter;
		search.addEventListener('input', () => {
			filterChord = undefined;
			filter = search.value.trim().toLowerCase();
			const position = search.selectionStart;
			render();
			const next = container.querySelector<HTMLInputElement>('.hotkey-search')!;
			next.focus();
			next.setSelectionRange(position, position);
		});
		container.querySelector('[data-action="PressKey"]')!.addEventListener('click', (event) => pressToSearch(event.currentTarget as HTMLButtonElement));
		container.querySelector('[data-action="ResetAll"]')!.addEventListener('click', () => {
			void confirmDialog(t('Put every hotkey back to its default? (Macros stay.)'), t('Reset all')).then((ok) => {
				if (!ok) return;
				option.setting.resetAllKey();
				option.onChange();
				render();
			});
		});
		container.querySelector('[data-action="NewMacro"]')!.addEventListener('click', () => openMacroEditor(option, undefined, render));
		for (const button of container.querySelectorAll<HTMLButtonElement>('[data-edit-macro]')) {
			button.addEventListener('click', () => openMacroEditor(option, option.setting.macroList().find((macro) => macro.id === button.dataset.editMacro), render));
		}
		for (const button of container.querySelectorAll<HTMLButtonElement>('[data-remove-key]')) {
			button.addEventListener('click', () => {
				const command = button.dataset.command!;
				option.setting.setKeyList(command, option.setting.keyListOf(command).filter((key) => key !== button.dataset.removeKey));
				option.onChange();
				render();
			});
		}
		for (const button of container.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
			button.addEventListener('click', () => {
				option.setting.setKeyList(button.dataset.reset!, undefined);
				option.onChange();
				render();
			});
		}
		for (const button of container.querySelectorAll<HTMLButtonElement>('[data-record]')) button.addEventListener('click', () => record(button));
	};

	/** The keyboard button: the next chord pressed shows only what uses it (again, or Esc: everything again). */
	const pressToSearch = (button: HTMLButtonElement): void => {
		stopRecording?.();
		if (filterChord !== undefined) {
			filterChord = undefined;
			filter = '';
			render();
			return;
		}
		button.classList.add('recording');
		const search = container.querySelector<HTMLInputElement>('.hotkey-search')!;
		const hint = search.placeholder;
		search.value = '';
		search.placeholder = t('Press keys');
		const onKey = (event: KeyboardEvent): void => {
			// a modifier alone is the start of a chord: wait for the rest
			if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
			event.preventDefault();
			event.stopPropagation();
			stop();
			if (event.key !== 'Escape') {
				const chord = eventChord(event, isApplePlatform());
				if (chord) {
					filterChord = chord;
					filter = '';
				}
			}
			render();
		};
		const stop = (): void => {
			window.removeEventListener('keydown', onKey, true);
			// the button and the search as they were (a + clicked meanwhile records now)
			button.classList.remove('recording');
			search.placeholder = hint;
			stopRecording = undefined;
		};
		window.addEventListener('keydown', onKey, true);
		stopRecording = stop;
	};

	/** Waits for a key (or two chords in a row) and adds it to the command. */
	const record = (button: HTMLButtonElement): void => {
		stopRecording?.();
		const command = button.dataset.record!;
		const chordList: string[] = [];
		let timer: ReturnType<typeof setTimeout> | undefined;
		const click = takesClick(command);
		button.classList.add('recording');
		button.textContent = click ? 'Press keys or click' : 'Press keys';
		// or typed as text, read as it is typed: what it reads as, or why it doesn't; Enter adds it
		const typed = document.createElement('input');
		typed.className = 'key-type';
		typed.spellcheck = false;
		typed.placeholder = t('or type: Ctrl+Shift+K');
		typed.setAttribute('aria-label', t('Type the key'));
		const note = document.createElement('span');
		note.className = 'key-type-note';
		note.setAttribute('aria-live', 'polite');
		button.after(typed, note);
		const readTyped = (): { key: string } | { problem: string } => readTypedKey(typed.value, { apple: isApplePlatform(), click });
		typed.addEventListener('input', () => {
			const read = typed.value.trim() === '' ? undefined : readTyped();
			note.textContent = !read ? '' : 'key' in read ? `→ ${read.key.split(' ').map(option.keyText).join(' then ')}` : read.problem;
			note.classList.toggle('problem', read !== undefined && 'problem' in read);
			typed.setAttribute('aria-invalid', String(read !== undefined && 'problem' in read));
		});
		typed.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter') return;
			event.preventDefault();
			const read = readTyped();
			if (!('key' in read)) return;
			chordList.length = 0;
			chordList.push(read.key);
			finish();
		});
		const finish = (): void => {
			stop();
			if (chordList.length === 0) return;
			option.setting.setKeyList(command, [...option.setting.keyListOf(command), chordList.join(' ')]);
			option.onChange();
			render();
		};
		const onKey = (event: KeyboardEvent): void => {
			// typing in the field: letters, not keys pressed (Esc there ends the recording, as anywhere)
			if (event.target === typed && event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			if (event.key === 'Escape' && chordList.length === 0) {
				stop();
				render();
				return;
			}
			const chord = eventChord(event, isApplePlatform());
			if (!chord) return;
			chordList.push(chord);
			// a chord recorded, waiting for a possible second one
			button.textContent = `${chordList.map(option.keyText).join(' then ')} then`;
			clearTimeout(timer);
			if (chordList.length >= 2) finish();
			else timer = setTimeout(finish, 900);
		};
		// a click (with its button and the keys held) is the key, at once; what that click would do otherwise (the
		// menu of a right-click, a button pressed) doesn't happen
		const swallow = (event: Event): void => {
			event.preventDefault();
			event.stopPropagation();
		};
		const onMouse = (event: MouseEvent): void => {
			const target = event.target as Element;
			// a click into the field is to type there, on the button itself to wait on
			if (target === typed || button.contains(target)) return;
			// a click on a control (another +, a button, a field), or anywhere for a command a click isn't a key of: the
			// recording ends (that click goes on to do what it does: another + starts its own)
			if (!click || target.closest('button, input, select, textarea, a, label, [data-record]')) {
				stop();
				return;
			}
			const chord = mouseChord(event, isApplePlatform());
			if (!chord) return;
			swallow(event);
			chordList.length = 0;
			chordList.push(chord);
			// what that button's press goes on to do: a left one a click, the others their menu or click
			const typeList = event.button === 0 ? ['click'] : ['auxclick', 'contextmenu'];
			for (const type of typeList) document.addEventListener(type, swallow, { capture: true, once: true });
			const release = (): void => {
				for (const type of typeList) document.removeEventListener(type, swallow, true);
			};
			// (the list drawn again under the pointer, the browser may send no click: once the button is let go, the next
			// click is a click again)
			if (event.button === 0) document.addEventListener('mouseup', () => window.setTimeout(release, 0), { capture: true, once: true });
			window.setTimeout(release, 400);
			finish();
		};
		const stop = (): void => {
			clearTimeout(timer);
			window.removeEventListener('keydown', onKey, true);
			document.removeEventListener('mousedown', onMouse, true);
			typed.remove();
			note.remove();
			// the + as it was (another one may record now)
			button.classList.remove('recording');
			button.innerHTML = markIcon.Plus;
			stopRecording = undefined;
		};
		// (on the window: it hears a key before the settings window, whose Esc would close it)
		window.addEventListener('keydown', onKey, true);
		document.addEventListener('mousedown', onMouse, true);
		stopRecording = stop;
	};

	render();
}

function openMacroEditor(option: HotkeyEditorOption, macro: Macro | undefined, after: () => void): void {
	const commandList = option.commandRegistry.list().filter((command) => !command.id.startsWith('Macro.'));
	let stepList: MacroStep[] = macro ? macro.stepList.map((step) => ({ ...step })) : [{ command: 'Setting.Toggle', argument: 'Code.LineNumber' }];
	openModal('macro-modal', (modal, close) => {
		const render = (): void => {
			modal.innerHTML =
				`<h2>${macro ? 'Edit macro' : 'New macro'}</h2>` +
				`<label class="macro-field">Name<input class="macro-title" value="${escapeHtml(macro?.title ?? '')}" placeholder="e.g. Lecture setup" spellcheck="false"></label>` +
				'<div class="macro-step-list">' +
				stepList
					.map((step, index) => {
						const choiceList = argumentChoiceList(step.command, option);
						const argument = choiceList
							? `<select data-argument="${index}" aria-label="What">${choiceList.map((choice) => `<option value="${escapeHtml(choice.value)}"${choice.value === step.argument ? ' selected' : ''}>${escapeHtml(choice.label)}</option>`).join('')}</select>`
							: `<input data-argument="${index}" value="${escapeHtml(step.argument ?? '')}" placeholder="(no value)" aria-label="Value" spellcheck="false">`;
						return `<div class="macro-step"><span class="macro-number">${index + 1}</span><select data-command="${index}" aria-label="Command">${commandList.map((command) => `<option value="${escapeHtml(command.id)}"${command.id === step.command ? ' selected' : ''}>${escapeHtml(command.title)}</option>`).join('')}</select>${argument}<button type="button" data-remove-step="${index}" aria-label="Remove step">${markIcon.CrossLarge}</button></div>`;
					})
					.join('') +
				`</div><button type="button" class="setting-button" data-action="AddStep">${markIcon.Plus}<span>Add step</span></button>` +
				`<div class="dialog-row">${macro ? '<button type="button" class="dialog-button danger" data-action="Delete">Delete</button><span class="dialog-space"></span>' : ''}<button type="button" class="dialog-button" data-action="Cancel">Cancel</button><button type="button" class="dialog-button primary" data-action="Save">Save</button></div>`;
			const title = modal.querySelector<HTMLInputElement>('.macro-title')!;
			for (const select of modal.querySelectorAll<HTMLSelectElement>('[data-command]')) {
				select.addEventListener('change', () => {
					const index = Number(select.dataset.command);
					const choiceList = argumentChoiceList(select.value, option);
					stepList[index] = { command: select.value, ...(choiceList?.[0] ? { argument: choiceList[0].value } : {}) };
					const keep = title.value;
					render();
					modal.querySelector<HTMLInputElement>('.macro-title')!.value = keep;
				});
			}
			for (const field of modal.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-argument]')) {
				field.addEventListener('change', () => {
					const index = Number(field.dataset.argument);
					stepList[index] = { ...stepList[index]!, ...(field.value.trim() ? { argument: field.value.trim() } : { argument: undefined }) };
				});
			}
			for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-remove-step]')) {
				button.addEventListener('click', () => {
					const keep = title.value;
					stepList = stepList.filter((_, index) => index !== Number(button.dataset.removeStep));
					render();
					modal.querySelector<HTMLInputElement>('.macro-title')!.value = keep;
				});
			}
			modal.querySelector('[data-action="AddStep"]')!.addEventListener('click', () => {
				const keep = title.value;
				stepList.push({ command: commandList[0]?.id ?? 'Command.Palette' });
				render();
				modal.querySelector<HTMLInputElement>('.macro-title')!.value = keep;
			});
			modal.querySelector('[data-action="Cancel"]')!.addEventListener('click', close);
			modal.querySelector('[data-action="Delete"]')?.addEventListener('click', () => {
				if (!macro) return;
				option.setting.removeMacro(macro.id);
				option.onChange();
				close();
				after();
			});
			modal.querySelector('[data-action="Save"]')!.addEventListener('click', () => {
				const name = title.value.trim();
				if (name === '' || stepList.length === 0) {
					title.focus();
					return;
				}
				// argument fields may not have fired change yet
				for (const field of modal.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-argument]')) {
					const index = Number(field.dataset.argument);
					stepList[index] = { ...stepList[index]!, ...(field.value.trim() ? { argument: field.value.trim() } : {}) };
				}
				let id = macro?.id ?? `Macro.${pascalId(name)}`;
				if (!macro) for (let count = 2; option.commandRegistry.get(id) || option.setting.macroList().some((item) => item.id === id); count++) id = `Macro.${pascalId(name)}${count}`;
				option.setting.saveMacro({ id, title: name, stepList: stepList.map((step) => ({ command: step.command, ...(step.argument ? { argument: step.argument } : {}) })) });
				option.onChange();
				close();
				after();
			});
		};
		render();
		modal.querySelector<HTMLInputElement>('.macro-title')?.focus();
	});
}
