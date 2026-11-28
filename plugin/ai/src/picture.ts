// Pictures the AI makes. A model with image output (Gemini through OpenRouter, OpenAI's image tool,
// any server of the OpenAI shape that answers with pictures) sends them in several shapes; each one
// lands in the answer as an `oi_image` block, shown in the chat with Save to vault and Insert in note.
// Its bytes are kept like an attached picture: in .oi/AI/Attachment/<chat>/ (in the chat itself
// without a vault). A picture never goes back to the API as a picture of the assistant's (no provider
// takes one): the AI is told where it made one, in a line of text.

import type { VaultFile } from '@octaether/core-sdk';
import type { Block, Turn } from './agent';
import { attachmentFolder } from './store';

export interface Picture {
	mediaType: string;
	/** Base64. */
	data: string;
}

const pictureTypeSet = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/** `data:image/png;base64,…` → its type and bytes; undefined for anything else (a web address is not fetched). */
export function pictureOfDataUrl(url: unknown): Picture | undefined {
	if (typeof url !== 'string') return undefined;
	const match = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(url.trim());
	if (!match) return undefined;
	const mediaType = match[1]!.toLowerCase();
	return pictureTypeSet.has(mediaType) ? { mediaType, data: match[2]!.replace(/\s+/g, '') } : undefined;
}

/**
 * The pictures in a part of an OpenAI-shape answer, whatever shape it comes in: OpenRouter's
 * `images: [{type: 'image_url', image_url: {url}}]`, a content part `{type: 'image_url'}`,
 * `{type: 'output_image', image_url}`, `{type: 'image', b64_json}`, or `{b64_json}` alone.
 */
export function pictureListOf(value: unknown): Picture[] {
	const list = Array.isArray(value) ? value : value ? [value] : [];
	const out: Picture[] = [];
	for (const item of list) {
		if (!item || typeof item !== 'object') continue;
		const part = item as Record<string, any>;
		const url = typeof part.image_url === 'string' ? part.image_url : (part.image_url?.url ?? part.url);
		const fromUrl = pictureOfDataUrl(url);
		if (fromUrl) {
			out.push(fromUrl);
			continue;
		}
		const base64 = part.b64_json ?? part.data ?? part.result;
		if (typeof base64 === 'string' && /^[A-Za-z0-9+/=\s]{16,}$/.test(base64)) out.push({ mediaType: typeof part.mime_type === 'string' && pictureTypeSet.has(part.mime_type) ? part.mime_type : 'image/png', data: base64.replace(/\s+/g, '') });
	}
	return out;
}

/** The text in a content that may be a string or a list of parts (text parts joined). */
export function textOfContent(value: unknown): string {
	if (typeof value === 'string') return value;
	if (!Array.isArray(value)) return '';
	return value
		.map((part) => (part && typeof part === 'object' && (part.type === 'text' || part.type === 'output_text') && typeof part.text === 'string' ? part.text : ''))
		.join('');
}

const extensionOf = (mediaType: string): string => (mediaType === 'image/jpeg' ? 'jpg' : mediaType.slice(6).replace('+xml', ''));

/** A picture as a block of the answer (`Picture 1.png`, numbered across the chat). */
export function pictureBlock(picture: Picture, number: number): Block {
	return { type: 'oi_image', mediaType: picture.mediaType, data: picture.data, name: `Picture ${number}.${extensionOf(picture.mediaType)}` };
}

/** How many pictures the chat has made so far (the next one is numbered after them). */
export function pictureCount(turnList: readonly Turn[]): number {
	return turnList.reduce((sum, turn) => sum + turn.content.filter((block) => block.type === 'oi_image').length, 0);
}

/** What the API is told in place of a picture the assistant made. */
export function pictureStub(block: Block): Block {
	return { type: 'text', text: `(Here you made a picture, “${String(block.name ?? 'Picture')}”. save_image keeps it in the vault.)` };
}

/** Moves the bytes of the chat's new pictures into the vault, beside the chat; true when one moved. */
export async function keepPictureInVault(vault: VaultFile | undefined, chatId: string, turnList: readonly Turn[]): Promise<boolean> {
	if (!vault?.name() || !chatId) return false;
	let moved = false;
	for (const turn of turnList) {
		for (const block of turn.content) {
			if (block.type !== 'oi_image' || typeof block.data !== 'string' || block.path) continue;
			const safe = String(block.name ?? 'Picture.png').replace(/[^\p{L}\p{N}._-]+/gu, '-');
			const path = `${attachmentFolder}/${chatId}/made-${safe}.txt`;
			await vault.write(path, block.data);
			block.path = path;
			delete block.data;
			moved = true;
		}
	}
	return moved;
}

/** A picture's bytes (base64): in the block, or read back from the vault. */
export async function pictureData(block: Block, vault: VaultFile | undefined): Promise<string | undefined> {
	if (typeof block.data === 'string') return block.data;
	return typeof block.path === 'string' ? vault?.read(block.path) : undefined;
}

/** Base64 → a Blob of the picture's type. */
export function blobOf(mediaType: string, data: string): Blob {
	const binary = atob(data);
	const byteList = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) byteList[index] = binary.charCodeAt(index);
	return new Blob([byteList], { type: mediaType });
}
