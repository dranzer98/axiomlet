import { describe, expect, it } from "vitest";
import {
  extractPluginExport,
  PLUGIN_API_VERSION,
  validatePluginShape,
} from "../../src/plugins/index.js";

describe("validatePluginShape", () => {
  it("accepts a minimal rule plugin", () => {
    const plugin = validatePluginShape(
      {
        pluginApiVersion: PLUGIN_API_VERSION,
        rules: [
          {
            id: "example/ok",
            description: "ok",
            defaultSeverity: "warning",
            validateOptions: () => ({}),
            evaluate: () => [],
          },
        ],
      },
      "test",
    );
    expect(plugin.rules).toHaveLength(1);
    expect(plugin.analyzers).toBeUndefined();
  });

  it("rejects unsupported api versions", () => {
    expect(() => validatePluginShape({ pluginApiVersion: 99, rules: [] }, "test")).toThrow(
      /unsupported pluginApiVersion/,
    );
  });

  it("rejects empty plugins", () => {
    expect(() => validatePluginShape({ pluginApiVersion: PLUGIN_API_VERSION }, "test")).toThrow(
      /at least one rule or analyzer/,
    );
  });

  it("rejects invalid rule members", () => {
    expect(() =>
      validatePluginShape(
        {
          pluginApiVersion: PLUGIN_API_VERSION,
          rules: [{ id: "x", description: "d", defaultSeverity: "error" }],
        },
        "test",
      ),
    ).toThrow(/validateOptions must be a function/);
  });
});

describe("extractPluginExport", () => {
  it("prefers axiomletPlugin over default", () => {
    const plugin = extractPluginExport(
      {
        axiomletPlugin: {
          pluginApiVersion: PLUGIN_API_VERSION,
          rules: [
            {
              id: "named",
              description: "n",
              defaultSeverity: "info",
              validateOptions: () => ({}),
              evaluate: () => [],
            },
          ],
        },
        default: {
          pluginApiVersion: PLUGIN_API_VERSION,
          rules: [
            {
              id: "default",
              description: "d",
              defaultSeverity: "info",
              validateOptions: () => ({}),
              evaluate: () => [],
            },
          ],
        },
      },
      "mod",
    );
    expect(plugin.rules?.[0]?.id).toBe("named");
  });
});
