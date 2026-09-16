import { describe, expect, it } from "vitest";
import { checkPublicHttps, isPrivateAddress } from "../bots/tools";
import { DEFAULT_TOOLS, SANDBOX_TOOLS, TOOLS, isGuarded } from "../bots/catalog";

describe("what counts as guarded", () => {
  it("guards everything that changes the room, runs code, or leaves the building", () => {
    // Spelled out on purpose: adding a tool to this list should be a decision
    // someone made, not something that happened.
    expect(TOOLS.filter((t) => t.guarded).map((t) => t.id)).toEqual([
      "pin_note",
      "post_message",
      "shell",
      "read_file",
      "write_file",
      "list_files",
      "http_fetch",
    ]);
  });

  it("never hands a new bot a shell by default", () => {
    expect(DEFAULT_TOOLS.some((id) => SANDBOX_TOOLS.includes(id))).toBe(false);
  });

  it("gives a new bot only tools that read, plus review-gated proposals", () => {
    expect(DEFAULT_TOOLS.every((id) => !isGuarded(id))).toBe(true);
  });

  it("treats an unknown tool as guarded rather than safe", () => {
    // A tool added to the runner but not the catalog must not slip the gate.
    expect(isGuarded("not_a_tool" as never)).toBe(true);
  });
});

describe("the fetch tool's address guard", () => {
  it("names the private ranges an SSRF probe would aim at", () => {
    for (const addr of ["127.0.0.1", "10.0.0.5", "172.16.3.1", "192.168.1.1", "169.254.169.254", "::1", "fd00::1"]) {
      expect(isPrivateAddress(addr), addr).toBe(true);
    }
  });

  it("lets ordinary public addresses through", () => {
    for (const addr of ["93.184.216.34", "8.8.8.8", "2606:2800:220:1:248:1893:25c8:1946"]) {
      expect(isPrivateAddress(addr), addr).toBe(false);
    }
  });

  it("sees through an IPv4-mapped IPv6 address", () => {
    expect(isPrivateAddress("::ffff:169.254.169.254")).toBe(true);
  });

  it("refuses anything that is not public https, without a lookup", async () => {
    expect(await checkPublicHttps("not a url")).toContain("not a URL");
    expect(await checkPublicHttps("http://example.com")).toContain("https");
    expect(await checkPublicHttps("https://127.0.0.1/admin")).toContain("private");
    expect(await checkPublicHttps("https://[::1]/admin")).toContain("private");
  });
});
