import { crc32, deflateSync } from "node:zlib";
import type { ImageContent, Message } from "@earendil-works/pi-ai";
import { getImageDimensions } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import { shrinkImages } from "../src/convert/images.js";

function pngChunk(type: string, data: Buffer): Buffer {
	const body = Buffer.concat([Buffer.from(type), data]);
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, checksum]);
}

function png(width: number, height: number): ImageContent {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8; // 8-bit grayscale
	const pixels = Buffer.alloc((width + 1) * height);
	const file = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(pixels)), pngChunk("IEND", Buffer.alloc(0))]);
	return { type: "image", mimeType: "image/png", data: file.toString("base64") };
}

async function shrink(...content: ImageContent[]): Promise<ImageContent[]> {
	const messages: Message[] = [{ role: "user", content, timestamp: 0 }];
	await shrinkImages(messages);
	return messages[0].content as ImageContent[];
}

describe("shrinkImages", () => {
	it("caps the longest side at 2576 px and keeps the aspect ratio", async () => {
		const [tall, wide] = await shrink(png(200, 5152), png(5152, 200));
		expect(getImageDimensions(tall.data, tall.mimeType)).toEqual({ widthPx: 100, heightPx: 2576 });
		expect(getImageDimensions(wide.data, wide.mimeType)).toEqual({ widthPx: 2576, heightPx: 100 });
	});

	it("resizes an image once, however often the client resends it", async () => {
		const [first] = await shrink(png(3000, 10));
		const [again] = await shrink(png(3000, 10));
		expect(again).toBe(first);
	});

	it("leaves images within the limit, unreadable ones and audio blocks alone", async () => {
		const parts: ImageContent[] = [png(2576, 10), { type: "image", mimeType: "image/png", data: "abc123" }, { type: "image", mimeType: "audio/mpeg", data: "AA" }];
		const result = await shrink(...parts);
		parts.forEach((part, index) => expect(result[index]).toBe(part));
	});
});
