/**
 * Anthropic prompt caching: an extra breakpoint before the latest user turn.
 *
 * pi-ai marks the end of the last user message, so each turn's cache entry ends with that
 * message as the client sent it. Clients that add per-turn context to it (Open WebUI memory and
 * time filters) send it back without that context on the next turn, so the entry never matches
 * and the whole conversation is written again every turn, read back only up to the system
 * prompt. Marking the block just before the latest user turn writes an entry from history the
 * client will send unchanged, and the next turn reads it.
 */

interface Block {
	type?: string;
	text?: string;
	cache_control?: object;
}
interface Message {
	role?: string;
	content?: string | Block[];
}

const MAX_BREAKPOINTS = 4;
const UNCACHEABLE = new Set(["thinking", "redacted_thinking"]);

const blocks = (content: unknown): Block[] => (Array.isArray(content) ? content : []);
const isUserTurn = (m: Message) =>
	m?.role === "user" && (typeof m.content === "string" || blocks(m.content).some(b => b.type !== "tool_result"));

function countBreakpoints(payload: { tools?: unknown; system?: unknown; messages: Message[] }): number {
	const all = [...blocks(payload.tools), ...blocks(payload.system), ...payload.messages.flatMap(m => blocks(m.content))];
	return all.filter(b => b?.cache_control).length;
}

export function priorTurnCacheHook(payload: any, model?: any) {
	if (model?.api !== "anthropic-messages" || !Array.isArray(payload?.messages)) return payload;
	const msgs: Message[] = payload.messages;
	// Not necessarily on the last message: pi can append an empty system message after it.
	const cacheControl = msgs.flatMap(m => blocks(m.content)).findLast(b => b.cache_control)?.cache_control;
	if (!cacheControl) return payload;

	const turn = msgs.findLastIndex(isUserTurn);
	const prev = msgs[turn - 1];
	if (!prev) return payload;
	if (typeof prev.content === "string") prev.content = [{ type: "text", text: prev.content }];
	const target = blocks(prev.content).findLast(b => !UNCACHEABLE.has(b.type ?? "") && !(b.type === "text" && !b.text));
	if (!target || target.cache_control) return payload;

	if (countBreakpoints(payload) >= MAX_BREAKPOINTS) {
		// OAuth requests mark both system blocks; the earlier one only caches a prefix of the later.
		const marked = blocks(payload.system).filter(b => b.cache_control);
		for (const b of marked.slice(0, -1)) delete b.cache_control;
		if (countBreakpoints(payload) >= MAX_BREAKPOINTS) return payload;
	}
	target.cache_control = { ...cacheControl };
	return payload;
}
