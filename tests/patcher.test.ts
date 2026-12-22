import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyPatchToText } from "../src/core/patcher.js";

describe("patcher", () => {
  it("applies exact unique Search/Replace block while preserving CRLF", () => {
    const original = "# Auth\r\n- TTL: 24h\r\n- Refresh: disabled\r\n";
    const result = applyPatchToText(original, {
      searchBlock: "- TTL: 24h\n- Refresh: disabled",
      replaceBlock: "- TTL: 7d\n- Refresh: enabled",
    });
    assert.equal(result.ok, true);
    assert.equal(result.content, "# Auth\r\n- TTL: 7d\r\n- Refresh: enabled\r\n");
  });

  it("rejects missing searchBlock", () => {
    const result = applyPatchToText("# Auth\n- TTL: 24h\n", {
      searchBlock: "- TTL: 99h",
      replaceBlock: "- TTL: 7d",
    });
    assert.equal(result.ok, false);
    assert.match(result.reason ?? "", /not found/i);
  });

  it("rejects ambiguous duplicate searchBlock", () => {
    const result = applyPatchToText("item\nmiddle\nitem\n", {
      searchBlock: "item",
      replaceBlock: "updated",
    });
    assert.equal(result.ok, false);
    assert.match(result.reason ?? "", /multiple/i);
  });
});
