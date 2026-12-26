/** pi-ai only has image blocks, so audio and video cross it as image blocks with their real MIME type. */
import type { ImageContent } from "@earendil-works/pi-ai";
import type { OpenAIContentPart } from "../types.js";
import { UnsupportedParamError } from "./passthrough.js";

export function convertMediaPart(part: OpenAIContentPart): ImageContent | undefined {
	if (part.type === "input_audio" && part.input_audio?.data) {
		const { data, format } = part.input_audio;
		return { type: "image", mimeType: `audio/${format === "mp3" ? "mpeg" : format || "wav"}`, data };
	}
	if (part.type === "video_url") {
		const match = part.video_url?.url?.match(/^data:(video\/[^;]+);base64,(.+)$/);
		if (!match) throw new UnsupportedParamError("video_url", "video_url must be a base64 data: URL with a video/* type; the gateway doesn't fetch links");
		return { type: "image", mimeType: match[1], data: match[2] };
	}
	return undefined;
}

/** onPayload hook: turns those blocks into the audio and video parts of OpenAI-style APIs. */
export function mediaHook(payload: any): any {
	for (const message of payload?.messages ?? payload?.input ?? []) {
		if (Array.isArray(message?.content)) message.content = message.content.map(restorePart);
	}
	return payload;
}

function restorePart(part: any): any {
	const url = part?.type === "image_url" ? part.image_url?.url : part?.type === "input_image" ? part.image_url : undefined;
	const match = typeof url === "string" ? url.match(/^data:(audio|video)\/([^;]+);base64,/) : null;
	if (!match) return part;
	const [prefix, kind, subtype] = match;
	if (kind === "video") return part.type === "image_url" ? { type: "video_url", video_url: { url } } : part;
	return part.type === "input_image"
		? { type: "input_audio", audio_url: url }
		: { type: "input_audio", input_audio: { data: url.slice(prefix.length), format: subtype === "mpeg" ? "mp3" : subtype } };
}
