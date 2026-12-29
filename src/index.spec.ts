import { describe, expect, it } from "vitest";
import {
  assertConnectorManifestSafety,
  assertSupportedConnectorContractVersion,
  buildConnectorInputSchema,
  CURRENT_CONNECTOR_CONTRACT_VERSION,
  type DesktopConnectorCodeActionHandler,
  type DesktopConnectorCodeActionResult,
  desktopCodeConnectorSchema,
  desktopConnectorDescriptorSchema,
  desktopConnectorFieldDefinitionSchema,
  isJsonSerializableValue,
  connectorError,
  connectorSuccess,
  toConnectorDescriptor,
  validateJsonValue,
  validateConnectorManifestSafety,
} from "./index.js";

describe("@bitsentry/connector-sdk contracts", () => {
  it("validates a desktop connector descriptor and defaults type to data_source", () => {
    const descriptor = desktopConnectorDescriptorSchema.parse({
      id: "example",
      name: "Example",
      version: "0.2.0",
      description: "Example connector.",
      metadata: {
        contractVersion: CURRENT_CONNECTOR_CONTRACT_VERSION,
      },
      auth: {
        fields: [],
      },
      actions: [
        {
          id: "ping",
          title: "Ping",
          description: "Return a test response.",
          riskLevel: "read",
          fields: [],
        },
      ],
    });

    expect(descriptor.type).toBe("data_source");
    expect(descriptor.metadata?.contractVersion).toBe(
      CURRENT_CONNECTOR_CONTRACT_VERSION,
    );
  });

  it("keeps legacy descriptors without contractVersion valid", () => {
    const descriptor = desktopConnectorDescriptorSchema.parse({
      id: "legacy",
      name: "Legacy",
      version: "0.1.0",
      description: "Legacy descriptor.",
      auth: { fields: [] },
      actions: [],
    });

    expect(descriptor.metadata).toBeUndefined();
  });

  it("rejects unknown or misspelled keys on strict descriptor and connector schemas", () => {
    expect(() =>
      desktopConnectorDescriptorSchema.parse({
        id: "example",
        name: "Example",
        version: "0.2.0",
        description: "Example connector.",
        typoField: true,
        auth: { fields: [] },
        actions: [],
      }),
    ).toThrow();

    expect(() =>
      desktopConnectorDescriptorSchema.parse({
        id: "example",
        name: "Example",
        version: "0.2.0",
        description: "Example connector.",
        metadata: { contractVersoin: 2 },
        auth: { fields: [] },
        actions: [],
      }),
    ).toThrow();

    expect(() =>
      desktopConnectorFieldDefinitionSchema.parse({
        key: "limit",
        label: "Limit",
        type: "number",
        requried: true,
      }),
    ).toThrow();
  });

  it("validates a code connector action handler and strips handlers with toConnectorDescriptor", () => {
    const connector = desktopCodeConnectorSchema.parse({
      id: "example",
      name: "Example",
      version: "0.2.0",
      description: "Example connector.",
      auth: {
        fields: [],
      },
      actions: [
        {
          id: "ping",
          title: "Ping",
          description: "Return a test response.",
          riskLevel: "read",
          fields: [],
          execute: () => connectorSuccess("Connector executed successfully."),
        },
      ],
    });

    const descriptor = toConnectorDescriptor(connector);
    expect(descriptor.actions[0]?.id).toBe("ping");
    expect(descriptor.actions[0]).not.toHaveProperty("execute");
  });

  it("builds explicit ok results via connectorSuccess and connectorError", () => {
    const okResult: DesktopConnectorCodeActionResult = connectorSuccess(
      "Created item",
      { id: "1" },
      201,
    );
    expect(okResult).toEqual({
      ok: true,
      status: 201,
      summary: "Created item",
      data: { id: "1" },
    });

    const okNoData = connectorSuccess("Done");
    expect(okNoData).toEqual({ ok: true, status: 200, summary: "Done" });
    expect(okNoData).not.toHaveProperty("data");

    const errResult = connectorError(404, "Not found", { id: "missing" });
    expect(errResult).toEqual({
      ok: false,
      status: 404,
      summary: "Not found",
      data: { id: "missing" },
    });

    const errNoData = connectorError(502, "Bad gateway");
    expect(errNoData).toEqual({
      ok: false,
      status: 502,
      summary: "Bad gateway",
    });
    expect(errNoData).not.toHaveProperty("data");
  });

  it("keeps operation and config metadata optional on action contexts", () => {
    const handler: DesktopConnectorCodeActionHandler = (context) => {
      const aborted = context.operation?.signal?.aborted === true;
      if (aborted) {
        return connectorError(
          499,
          context.operation?.executionId ?? "cancelled",
        );
      }
      return connectorSuccess(
        context.operation?.executionId ?? "no execution context",
        { hasConfig: context.config !== undefined },
      );
    };

    expect(
      handler({
        connectorId: "example",
        actionId: "ping",
        auth: {},
        input: {},
        host: {
          connectorRoot: "/tmp/example",
          entryPath: "/tmp/example/connector.js",
          localConnectorDirectories: [],
          reloadConnectors: () => Promise.resolve(),
        },
      }),
    ).toEqual({
      ok: true,
      status: 200,
      summary: "no execution context",
      data: { hasConfig: false },
    });
  });

  it("validates JSON serializability with cycle and prototype safety", () => {
    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    expect(isJsonSerializableValue(cyclic)).toBe(false);
    expect(validateJsonValue(cyclic).ok).toBe(false);

    const shared = { ok: true };
    expect(isJsonSerializableValue({ left: shared, right: shared })).toBe(true);

    const polluted: Record<string, unknown> = {};
    Object.defineProperty(polluted, "__proto__", {
      value: { admin: true },
      enumerable: true,
    });
    expect(isJsonSerializableValue(polluted)).toBe(false);
    expect(isJsonSerializableValue({ constructor: "x" })).toBe(false);
    expect(isJsonSerializableValue(new Date())).toBe(false);
    expect(isJsonSerializableValue(Number.NaN)).toBe(false);
    expect(isJsonSerializableValue(Number.POSITIVE_INFINITY)).toBe(false);
    expect(
      isJsonSerializableValue(
        { token: "secret" },
        { forbiddenKeys: new Set(["token"]) },
      ),
    ).toBe(false);

    const nullProtoParent = { toJSON: () => ({ evil: 1 }) };
    Object.setPrototypeOf(nullProtoParent, null);
    const forgedNullProto: unknown = Object.create(nullProtoParent);
    expect(isJsonSerializableValue(forgedNullProto)).toBe(false);

    const mutatingGetter: Record<string, unknown> = {
      get a() {
        delete mutatingGetter.b;
        return 1;
      },
      b: 2,
    };
    Object.defineProperty(mutatingGetter, "__proto__", {
      value: { admin: true },
      enumerable: true,
    });
    expect(validateJsonValue(mutatingGetter)).toEqual({
      ok: false,
      reason: 'Reserved object key "__proto__" is not allowed.',
    });

    const sparse: unknown[] = [];
    sparse[1] = 1;
    expect(isJsonSerializableValue(sparse)).toBe(false);

    const growing: unknown[] = [];
    Object.defineProperty(growing, 0, {
      get() {
        growing.push(Number.NaN);
        return 1;
      },
      enumerable: true,
    });
    expect(isJsonSerializableValue(growing)).toBe(false);

    const shrinking: unknown[] = [0, 1];
    Object.defineProperty(shrinking, 0, {
      get() {
        shrinking.length = 1;
        return 1;
      },
      enumerable: true,
    });
    expect(isJsonSerializableValue(shrinking)).toBe(true);

    expect(validateJsonValue({ a: 1 }, { maxDepth: Number.NaN }).ok).toBe(
      false,
    );

    let dag: unknown = { leaf: 1 };
    for (let level = 0; level < 30; level += 1) {
      dag = [dag, dag];
    }
    expect(isJsonSerializableValue(dag)).toBe(true);
  });

  it("checks supported contractVersion and clones mutable input schema defaults per parse", () => {
    const futureDescriptor = desktopConnectorDescriptorSchema.parse({
      id: "future",
      name: "Future",
      version: "1.0.0",
      description: "Future connector.",
      metadata: { contractVersion: CURRENT_CONNECTOR_CONTRACT_VERSION + 1 },
      auth: { fields: [] },
      actions: [],
    });
    expect(() => {
      assertSupportedConnectorContractVersion(futureDescriptor);
    }).toThrow("Update BitSentry Desktop");

    const schema = buildConnectorInputSchema([
      desktopConnectorFieldDefinitionSchema.parse({
        key: "cfg",
        label: "Config",
        type: "json",
        defaultValue: { items: [] },
      }),
    ]);
    const first = schema.parse({});
    const cfg = first.cfg;
    if (
      typeof cfg === "object" &&
      cfg !== null &&
      "items" in cfg &&
      Array.isArray(cfg.items)
    ) {
      cfg.items.push("mutated");
    }
    expect(schema.parse({})).toEqual({ cfg: { items: [] } });
    expect(() => schema.parse({ constructor: { x: 1 } })).toThrow(
      "is not allowed in connector input.",
    );
  });

  it("builds input schemas matching host loose and strict semantics", () => {
    const fields = [
      desktopConnectorFieldDefinitionSchema.parse({
        key: "state",
        label: "State",
        type: "string",
        enumValues: ["open", "closed"],
        defaultValue: "open",
      }),
      desktopConnectorFieldDefinitionSchema.parse({
        key: "limit",
        label: "Limit",
        type: "number",
        required: true,
      }),
      desktopConnectorFieldDefinitionSchema.parse({
        key: "tags",
        label: "Tags",
        type: "string_array",
      }),
      desktopConnectorFieldDefinitionSchema.parse({
        key: "payload",
        label: "Payload",
        type: "json",
      }),
    ];

    const loose = buildConnectorInputSchema(fields);
    expect(loose.parse({ limit: 10, extra: "kept" })).toEqual({
      state: "open",
      limit: 10,
      extra: "kept",
    });

    const strict = buildConnectorInputSchema(fields, { strict: true });
    expect(() => strict.parse({ limit: 10, extra: "rejected" })).toThrow();
    expect(() => strict.parse({ limit: 10, state: "invalid" })).toThrow(
      "State must be one of: open, closed.",
    );
    expect(() => strict.parse({ limit: 10, payload: new Date() })).toThrow();
  });

  it("enforces manifest safety invariants for CRUD mutations and destructive actions", () => {
    const safeDescriptor = desktopConnectorDescriptorSchema.parse({
      id: "safe",
      name: "Safe",
      version: "0.2.0",
      description: "Safe connector.",
      auth: {
        fields: [
          { key: "token", label: "Token", type: "string", secret: true },
        ],
      },
      actions: [
        {
          id: "list_deleted_items",
          title: "List deleted items",
          description: "List archived or deleted items.",
          riskLevel: "read",
          fields: [],
        },
        {
          id: "delete_item",
          title: "Delete item",
          description: "Permanently delete the specified item by ID.",
          riskLevel: "write",
          fields: [{ key: "id", label: "ID", type: "string", required: true }],
        },
      ],
    });

    expect(validateConnectorManifestSafety(safeDescriptor)).toEqual({
      ok: true,
      issues: [],
    });
    expect(() => {
      assertConnectorManifestSafety(safeDescriptor);
    }).not.toThrow();

    const unsafeDescriptor = desktopConnectorDescriptorSchema.parse({
      id: "unsafe",
      name: "Unsafe",
      version: "0.2.0",
      description: "Unsafe connector.",
      auth: {
        fields: [
          { key: "token", label: "Token", type: "string", secret: true },
          { key: "token", label: "Dup", type: "string", secret: true },
        ],
      },
      actions: [
        {
          id: "create_issue",
          title: "Create issue",
          description: "Create a new issue.",
          riskLevel: "read",
          fields: [],
        },
        {
          id: "delete_issue",
          title: "Delete",
          description: "Delete.",
          riskLevel: "write",
          fields: [],
        },
        {
          id: "bulkDelete",
          title: "Bulk delete",
          description: "Delete many records at once.",
          riskLevel: "read",
          fields: [],
        },
        {
          id: "getOrCreate",
          title: "Get or create",
          description: "Look up or create a record.",
          riskLevel: "read",
          fields: [],
        },
        {
          id: "documents.delete",
          title: "Delete document",
          description: "Delete a document by identifier.",
          riskLevel: "read",
          fields: [],
        },
        {
          id: "reboot_host",
          title: "Reboot host",
          description: "Reboot.",
          riskLevel: "read",
          fields: [],
        },
      ],
    });

    const result = validateConnectorManifestSafety(unsafeDescriptor);
    expect(result.ok).toBe(false);
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain("duplicate_field_key");
    expect(codes).toContain("mutating_action_marked_read");
    expect(codes).toContain("missing_write_description");
    const flaggedReadIds = result.issues
      .filter((issue) => issue.code === "mutating_action_marked_read")
      .map((issue) => issue.path);
    expect(flaggedReadIds.some((p) => p.includes("bulkDelete"))).toBe(true);
    expect(flaggedReadIds.some((p) => p.includes("getOrCreate"))).toBe(true);
    expect(flaggedReadIds.some((p) => p.includes("documents.delete"))).toBe(
      true,
    );
    expect(flaggedReadIds.some((p) => p.includes("reboot_host"))).toBe(true);
    expect(() => {
      assertConnectorManifestSafety(unsafeDescriptor);
    }).toThrow("Connector manifest safety check failed");
  });
});
