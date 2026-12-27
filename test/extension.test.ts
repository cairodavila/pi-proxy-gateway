import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({ port: 0, host: "127.0.0.1" }));
vi.mock("../src/config.js", async (original) => ({ ...(await original<object>()), loadConfig: () => config }));

import extension from "../src/extension.js";

const realSetTimeout = setTimeout;
const networkSettles = () => new Promise((resolve) => realSetTimeout(resolve, 50));
const nextCheck = async () => {
	vi.advanceTimersByTime(15_000);
	await networkSettles();
};

const isGatewayUp = () => fetch(`http://127.0.0.1:${config.port}/health`).then(async (res) => (await res.text()) !== "owner", () => false);

async function startOwner(): Promise<Server> {
	const owner = createServer((_req, res) => res.end("owner"));
	await new Promise<void>((resolve) => owner.listen(config.port, config.host, resolve));
	config.port = (owner.address() as AddressInfo).port;
	return owner;
}
const stop = (server: Server) => new Promise<void>((resolve) => {
	server.close(() => resolve());
	server.closeAllConnections();
});

let shutdown: () => Promise<void>;

beforeEach(() => {
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(async () => {
	await shutdown();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it("a standby leaves the port to an owner that is reloading, and takes it once the owner is gone", async () => {
	let owner = await startOwner();
	extension({ on: (event: string, handler: any) => { if (event === "session_shutdown") shutdown = handler; }, registerCommand: () => {} } as any);
	await networkSettles();

	await stop(owner);
	await nextCheck();
	expect(await isGatewayUp()).toBe(false);
	owner = await startOwner();
	await nextCheck();

	await stop(owner);
	await nextCheck();
	expect(await isGatewayUp()).toBe(false);
	await nextCheck();
	expect(await isGatewayUp()).toBe(true);
});
