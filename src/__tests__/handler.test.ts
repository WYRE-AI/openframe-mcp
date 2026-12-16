import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { callTool, listEnabledTools } from "../domains/index.js";
import { openframeSpecs } from "../domains/openframe.js";
import { TOOL_TIERS } from "../tool-tiers.js";
import { getEnabledTiers } from "../tiers.js";

const ORIGINAL = { ...process.env };

beforeEach(() => {
  process.env = { ...ORIGINAL };
  delete process.env.OPENFRAME_TOOL_TIERS;
  delete process.env.AUTH_MODE;
  process.env.OPENFRAME_API_KEY = "openframe-test-key";
});

afterEach(() => {
  process.env = { ...ORIGINAL };
  vi.unstubAllGlobals();
});

describe("OpenFrame MCP tools", () => {
  it("lists read, write, and admin tools according to the enabled tiers", () => {
    const read = listEnabledTools();
    expect(read.length).toBeGreaterThan(0);
    expect(read.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);

    process.env.OPENFRAME_TOOL_TIERS = "read,write,admin";
    const all = listEnabledTools();
    expect(all.length).toBeGreaterThanOrEqual(50);
    expect(new Set(all.map((tool) => tool.name)).size).toBe(all.length);

    process.env.OPENFRAME_TOOL_TIERS = "invalid";
    expect(() => getEnabledTiers()).toThrow();
  });

  it("executes one mocked read tool end to end", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ filters: [] }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await callTool("openframe_tool_filters", {});
    expect(result.isError).toBe(false);
    const content = result.content as Array<{ type: string; text: string }>;
    expect(content[0]?.type).toBe("text");
    expect(JSON.parse(content[0]?.text ?? "{}")).toEqual({ filters: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forwards write arguments as the body, excluding path params", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "n1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    process.env.OPENFRAME_TOOL_TIERS = "read,write";
    const result = await callTool("openframe_ticket_note_add", { id: "t1", content: "hello" });
    expect(result.isError).toBe(false);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toMatch(/\/external-api\/tickets\/t1\/notes$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ content: "hello" });
  });

  it("keeps tool metadata, tier gates, and the operation schema in sync", () => {
    expect(Object.keys(TOOL_TIERS)).toHaveLength(openframeSpecs.length);
    for (const { tool } of openframeSpecs) {
      const tier = tool.annotations?.readOnlyHint === true ? "read"
        : tool.description?.startsWith("[write]") ? "write"
        : tool.description?.startsWith("⚠ HIGH-IMPACT [admin]") ? "admin"
        : "unrecognized";
      expect(TOOL_TIERS[tool.name].tier, tool.name).toBe(tier);
    }
    const schema = JSON.parse(readFileSync(new URL("../../schema/tiers.json", import.meta.url), "utf8"));
    expect(schema).toEqual(Object.fromEntries(Object.values(TOOL_TIERS).map((info) => [info.operation, info])));
  });

  it.each([
    { name: "openframe_device_update_status", args: { machineId: "m1", status: "DELETED" } },
    { name: "openframe_customer_status", args: { id: "c1", status: "ARCHIVED" } },
  ])("requires admin to list and call $name", async ({ name, args }) => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    process.env.OPENFRAME_TOOL_TIERS = "read,write";
    expect(listEnabledTools().some((tool) => tool.name === name)).toBe(false);
    const denied = await callTool(name, args);
    expect(denied.isError).toBe(true);
    expect(denied.content[0]).toMatchObject({ text: expect.stringContaining('requires the "admin" tier') });
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.OPENFRAME_TOOL_TIERS = "admin";
    expect(listEnabledTools().some((tool) => tool.name === name)).toBe(true);
    expect((await callTool(name, args)).isError).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("allows only declared customer update fields and excludes the path id from the body", async () => {
    process.env.OPENFRAME_TOOL_TIERS = "read,write";
    const name = "openframe_customer_update";
    const tool = listEnabledTools().find((tool) => tool.name === name);
    expect(tool?.inputSchema.properties).not.toHaveProperty("status");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const denied = await callTool(name, { id: "c1", status: "ARCHIVED" });
    expect(denied.isError).toBe(true);
    expect(denied.content[0]).toMatchObject({ text: expect.stringContaining(`Unknown argument(s) for ${name}: status.`) });
    expect((await callTool(name, { id: "c1", constructor: "x" })).isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    expect((await callTool(name, { id: "c1", name: "Acme" })).isError).toBe(false);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ name: "Acme" });
  });

  it.each(["..", ".", " .. ", " . ", "", " ", [".."], ["."], 42, {}].map((noteId) => ({ noteId })))(
    "rejects invalid noteId $noteId before calling the API", async ({ noteId }) => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      process.env.OPENFRAME_TOOL_TIERS = "read,write";
      const result = await callTool("openframe_ticket_note_update", { id: "t1", noteId, content: "x" });
      expect(result.isError).toBe(true);
      expect(result.content[0]).toMatchObject({ text: "Invalid value for path argument(s) of openframe_ticket_note_update: noteId." });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
