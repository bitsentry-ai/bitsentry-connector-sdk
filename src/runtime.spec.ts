import { describe, expect, it } from "vitest";
import {
  createDataSourceAuthBuilders,
  CURRENT_CONNECTOR_CONTRACT_VERSION,
  connectorError,
  connectorField,
  connectorSuccess,
  RESERVED_OBJECT_KEYS,
} from "./runtime.js";

describe("@bitsentry/connector-sdk/runtime", () => {
  it("builds success and error handler results with explicit ok", () => {
    expect(CURRENT_CONNECTOR_CONTRACT_VERSION).toBe(2);
    expect(RESERVED_OBJECT_KEYS.has("__proto__")).toBe(true);
    expect(connectorSuccess("ok")).toEqual({
      ok: true,
      status: 200,
      summary: "ok",
    });
    expect(connectorSuccess("created", { id: 1 }, 201)).toEqual({
      ok: true,
      status: 201,
      summary: "created",
      data: { id: 1 },
    });
    expect(connectorError(404, "missing")).toEqual({
      ok: false,
      status: 404,
      summary: "missing",
    });
    expect(connectorError(400, "bad", { field: "id" })).toEqual({
      ok: false,
      status: 400,
      summary: "bad",
      data: { field: "id" },
    });
  });

  it("builds connector field definitions with defaults and optional attributes", () => {
    expect(connectorField("orgSlug", "Organization")).toEqual({
      key: "orgSlug",
      label: "Organization",
      type: "string",
      required: false,
    });
    expect(
      connectorField("limit", "Limit", {
        type: "number",
        required: true,
        description: "Max items",
        placeholder: "50",
        defaultValue: 50,
      }),
    ).toEqual({
      key: "limit",
      label: "Limit",
      type: "number",
      required: true,
      description: "Max items",
      placeholder: "50",
      defaultValue: 50,
    });
    expect(
      connectorField("mode", "Mode", {
        secret: false,
        enumValues: ["a", "b"],
      }),
    ).toEqual({
      key: "mode",
      label: "Mode",
      type: "string",
      required: false,
      secret: false,
      enumValues: ["a", "b"],
    });
  });

  it("creates buildAuth and buildProbeAuth from one shared mapper", () => {
    const builders = createDataSourceAuthBuilders((tokenRef, config) => ({
      token: tokenRef,
      config,
    }));
    const host = {
      connectorRoot: "/tmp",
      entryPath: "/tmp/index.js",
      localConnectorDirectories: [],
      reloadConnectors: () => Promise.resolve(),
    };
    expect(
      builders.buildAuth({
        connectorId: "demo",
        host,
        source: {
          sourceType: "demo",
          accessTokenRef: "tok-1",
          configuration: { org: "acme" },
        },
      }),
    ).toEqual({ token: "tok-1", config: { org: "acme" } });
    expect(
      builders.buildProbeAuth({
        connectorId: "demo",
        host,
        persistedSetup: {
          accessTokenRef: "tok-2",
          configuration: { org: "beta" },
        },
      }),
    ).toEqual({ token: "tok-2", config: { org: "beta" } });
  });
});
