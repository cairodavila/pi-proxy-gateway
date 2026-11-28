import { describe, it, expect } from "vitest";
import { priorTurnCacheHook } from "../src/convert/cache.js";

const anthropic = { api: "anthropic-messages" };
const cc = { type: "ephemeral", ttl: "5m" };
const marked = (payload: any) =>
	payload.messages.flatMap((m: any, i: number) =>
		(Array.isArray(m.content) ? m.content : []).filter((b: any) => b.cache_control).map((b: any) => `${i}:${b.type}`));

describe("priorTurnCacheHook", () => {
	it("marks the reply before the latest user message", () => {
		const payload = {
			system: [{ type: "text", text: "sys", cache_control: cc }],
			messages: [
				{ role: "user", content: "hi" },
				{ role: "assistant", content: [{ type: "thinking", thinking: "hm" }, { type: "text", text: "hello" }] },
				{ role: "user", content: [{ type: "text", text: "next + <memory>", cache_control: cc }] },
			],
		};
		priorTurnCacheHook(payload, anthropic);
		expect(marked(payload)).toEqual(["1:text", "2:text"]);
		expect(payload.messages[1].content[1]).toMatchObject({ cache_control: cc });
	});

	it("still works when pi appends an empty system message after the user turn", () => {
		const payload = {
			messages: [
				{ role: "user", content: "a" },
				{ role: "assistant", content: [{ type: "text", text: "answer" }] },
				{ role: "user", content: [{ type: "text", text: "b + <memory>", cache_control: cc }] },
				{ role: "system", content: [] },
			],
		};
		priorTurnCacheHook(payload, anthropic);
		expect(marked(payload)).toEqual(["1:text", "2:text"]);
	});

	it("in a tool loop marks the reply before the user turn, not the tool call", () => {
		const payload = {
			messages: [
				{ role: "user", content: "a" },
				{ role: "assistant", content: "answer a" },
				{ role: "user", content: "b + <memory>" },
				{ role: "assistant", content: [{ type: "tool_use", id: "t1", name: "x", input: {} }] },
				{ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok", cache_control: cc }] },
			],
		};
		priorTurnCacheHook(payload, anthropic);
		expect(marked(payload)).toEqual(["1:text", "4:tool_result"]);
	});

	it("frees the redundant OAuth identity breakpoint when all four are in use", () => {
		const payload = {
			tools: [{ name: "x", cache_control: cc }],
			system: [{ type: "text", text: "You are Claude Code", cache_control: cc }, { type: "text", text: "sys", cache_control: cc }],
			messages: [
				{ role: "user", content: "a" },
				{ role: "assistant", content: [{ type: "text", text: "answer" }] },
				{ role: "user", content: [{ type: "text", text: "b", cache_control: cc }] },
			],
		};
		priorTurnCacheHook(payload, anthropic);
		expect(payload.system[0]).not.toHaveProperty("cache_control");
		expect(payload.system[1]).toHaveProperty("cache_control");
		expect(marked(payload)).toEqual(["1:text", "2:text"]);
	});

	it("leaves non-Anthropic payloads and first turns alone", () => {
		const openai = { messages: [{ role: "assistant", content: "x" }, { role: "user", content: [{ type: "text", text: "y", cache_control: cc }] }] };
		priorTurnCacheHook(openai, { api: "openai-completions" });
		expect(openai.messages[0].content).toBe("x");
		const first = { messages: [{ role: "user", content: [{ type: "text", text: "y", cache_control: cc }] }] };
		priorTurnCacheHook(first, anthropic);
		expect(marked(first)).toEqual(["0:text"]);
	});
});
