import { describe, expect, it } from "vitest";
import { mediaHook } from "../src/convert/media.js";
import { convertOpenAIMessages } from "../src/convert/openai-to-piai.js";
import type { OpenAIContentPart } from "../src/types.js";

const convert = (...content: OpenAIContentPart[]) => (convertOpenAIMessages([{ role: "user", content }]).messages[0] as any).content;
const audio: OpenAIContentPart = { type: "input_audio", input_audio: { data: "AA", format: "mp3" } };
const video: OpenAIContentPart = { type: "video_url", video_url: { url: "data:video/mp4;base64,BB" } };

describe("audio and video", () => {
	it("crosses pi-ai as image blocks with the real MIME type", () => {
		expect(convert(audio, video)).toEqual([
			{ type: "image", mimeType: "audio/mpeg", data: "AA" },
			{ type: "image", mimeType: "video/mp4", data: "BB" },
		]);
	});

	it("comes back out unchanged for chat completions, next to real images", () => {
		const image = { type: "image_url", image_url: { url: "data:image/png;base64,CC" } };
		const asImage = (url: string) => ({ type: "image_url", image_url: { url } });
		const payload = { messages: [{ role: "user", content: [asImage("data:audio/mpeg;base64,AA"), asImage("data:video/mp4;base64,BB"), image] }, { role: "assistant", content: "ok" }] };
		expect(mediaHook(payload).messages[0].content).toEqual([audio, video, image]);
	});

	it("uses audio_url for Responses payloads", () => {
		const payload = { input: [{ role: "user", content: [{ type: "input_image", image_url: "data:audio/mpeg;base64,AA" }] }] };
		expect(mediaHook(payload).input[0].content).toEqual([{ type: "input_audio", audio_url: "data:audio/mpeg;base64,AA" }]);
	});

	it("refuses video links instead of dropping them", () => {
		expect(() => convert({ type: "video_url", video_url: { url: "https://example.com/a.mp4" } })).toThrow(/data: URL/);
	});
});
