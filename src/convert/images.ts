/** Caps image dimensions, which pi does for its own tools but not for images that arrive over HTTP. */
import { createHash } from "node:crypto";
import type { ImageContent, Message } from "@earendil-works/pi-ai";
import { resizeImage } from "@earendil-works/pi-coding-agent";
import { getImageDimensions } from "@earendil-works/pi-tui";

/** The longest side Claude reads; it scales anything larger down itself, but rejects sides over 3000 px once a request has more than 20 images. */
const MAX_SIDE = 2576;
/** Clients resend the whole history every turn and one resize takes seconds, so results are kept, about 1 MB each. */
const MAX_CACHED = 100;
const shrunk = new Map<string, Promise<ImageContent>>();

export async function shrinkImages(messages: Message[]): Promise<void> {
	for (const message of messages) {
		if (message.role !== "user" || typeof message.content === "string") continue;
		message.content = await Promise.all(message.content.map((part) => part.type === "image" ? shrinkImage(part) : part));
	}
}

function shrinkImage(image: ImageContent): ImageContent | Promise<ImageContent> {
	const size = getImageDimensions(image.data, image.mimeType);
	if (!size || Math.max(size.widthPx, size.heightPx) <= MAX_SIDE) return image;

	const key = createHash("sha256").update(image.data).digest("hex");
	let result = shrunk.get(key);
	if (!result) {
		result = resize(image);
		shrunk.set(key, result);
		if (shrunk.size > MAX_CACHED) shrunk.delete(shrunk.keys().next().value!);
	}
	return result;
}

async function resize(image: ImageContent): Promise<ImageContent> {
	const resized = await resizeImage(Buffer.from(image.data, "base64"), image.mimeType, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
	return resized ? { type: "image", mimeType: resized.mimeType, data: resized.data } : image;
}
