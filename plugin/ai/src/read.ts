// A picture read by the AI for another module: one turn with the picture and a request, no tools, the answer as OI
// text (fences taken off). Ink's Convert sends handwriting this way; the guides of the modules that are on tell the
// AI how text, math, and chemistry are written.

import { type BlockGuide, type CommandAccess, type HostContext, type PopupMenu, blockGuideExtension, commandExtension, menuExtension, t } from '@octaether/core-sdk';
import { type Block, type Turn, runAgent } from './agent';
import { currentConnection, providerOf, readConnection, updateConnection } from './connection';
import { buildGuide, stripFence } from './prompt';

/** A Blob as base64 (what the providers take for a picture). */
async function base64Of(blob: Blob): Promise<string> {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let text = '';
	for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	return btoa(text);
}

/** The models to read with: the one the chat uses, the provider's small one, and what List models gave (Setting → AI has the rest). */
export function chooseModel(context: HostContext, at: { x: number; y: number }, done: () => void): void {
	const connection = currentConnection();
	if (!connection) return;
	const now = readConnection()!.model;
	const small = providerOf(connection.provider).readModel;
	const list = [...new Set([...(small ? [small] : []), now, ...(connection.modelList ?? []).map((item) => item.id)])].filter((model) => model !== connection.model);
	const use = (model: string): void => {
		updateConnection(connection.provider, { readModel: model });
		if (readConnection()!.model !== now) done();
	};
	context.extension<PopupMenu>(menuExtension)?.open({
		...at,
		...(list.length > 10 ? { search: true } : {}),
		itemList: [
			{ title: t('The same as the chat'), hint: connection.model, checked: now === connection.model, run: () => use('') },
			...list.map((model, index) => ({ title: model, literal: true, checked: model === now, separatorBefore: index === 0, run: () => use(model) })),
			{ title: t('Setting → AI'), separatorBefore: true, run: () => context.extension<CommandAccess>(commandExtension)?.run('AI.Connect') },
		],
	});
}

export async function readPicture(context: HostContext, picture: Blob, request: string, signal?: AbortSignal): Promise<string> {
	const connection = readConnection();
	if (!connection) throw new Error(t('Connect an AI first: Setting → AI.'));
	const entryList = (await context.extension<BlockGuide>(blockGuideExtension)?.list()) ?? [];
	const turnList: Turn[] = [
		{
			role: 'user',
			content: [
				{ type: 'image', source: { type: 'base64', media_type: picture.type || 'image/png', data: await base64Of(picture) } },
				{ type: 'text', text: request },
			],
		},
	];
	const stop = await runAgent({
		connection,
		system: buildGuide(entryList),
		turnList,
		toolList: [],
		web: false,
		signal: signal ?? new AbortController().signal,
		roundLimit: 1,
		onToolCall: async () => ({ text: '' }),
	});
	if (stop === 'Refusal') throw new Error(t('The AI declined to read it.'));
	const answer = turnList
		.filter((turn) => turn.role === 'assistant')
		.flatMap((turn) => turn.content)
		.filter((block: Block) => block.type === 'text')
		.map((block) => String(block.text ?? ''))
		.join('');
	return stripFence(answer);
}
