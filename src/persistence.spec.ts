import { describe, expect, it } from "vitest";
import {
  assertConnectorPersistenceContract,
  connectionAvailabilitySchema,
  desktopCodeConnectorSchema,
  desktopConnectorDescriptorSchema,
  desktopConnectorExecutionRequestSchema,
  hasConnectorCredentials,
  ConnectorPersistenceError,
  connectorSuccess,
  requireConnectorPersistence,
  toConnectorDescriptor,
  upgradeConnectorConnectionConfig,
  validateConnectorConnectionConfig,
  validateConnectorConnectionShape,
  validateConnectorResourceState,
} from "./index.js";

function example() {
  return desktopCodeConnectorSchema.parse({
    id: "third-party.example",
    name: "Example",
    version: "1.0.0",
    description: "Example",
    auth: {
      fields: [
        { key: "apiKey", label: "API key", type: "string", secret: true },
      ],
    },
    actions: [
      {
        id: "read",
        title: "Read",
        description: "Read",
        riskLevel: "read",
        fields: [],
        execute: () => connectorSuccess("Read complete."),
      },
    ],
    metadata: {
      persistence: {
        configVersion: 1,
        configFields: [
          { key: "baseUrl", label: "URL", type: "string", required: true },
          { key: "mapping", label: "Mapping", type: "json" },
        ],
        destinationField: "baseUrl",
        resources: [{ type: "case", stateVersion: 1, readActionId: "read" }],
        eventChannels: ["case.changed"],
      },
    },
    persistence: {
      validateConfig: (config: Record<string, unknown>) => config,
      validateResourceState: ({ state }: { state: unknown }) => state,
    },
  });
}

describe("connector-owned persistence contract", () => {
  it("keeps configuration separate from credentials across the execution transport", () => {
    const connector = example();
    const descriptor = toConnectorDescriptor(connector);
    const config = validateConnectorConnectionShape(descriptor, 1, {
      baseUrl: "https://example.test",
    });
    const request = desktopConnectorExecutionRequestSchema.parse({
      connectorId: connector.id,
      actionId: "read",
      auth: { apiKey: "secret-value" },
      connectionConfig: { version: 1, value: config },
    });
    expect(request.connectionConfig?.value).toEqual({
      baseUrl: "https://example.test",
    });
    expect(JSON.stringify(request.connectionConfig)).not.toContain(
      "secret-value",
    );
    expect(() =>
      validateConnectorConnectionShape(descriptor, 1, {
        baseUrl: "https://example.test",
        apiKey: "secret-value",
      }),
    ).toThrow("invalid_configuration");
  });

  it("round-trips metadata without serializing handlers or adding a provider enum", () => {
    const connector = example();
    expect(() => {
      assertConnectorPersistenceContract(connector);
    }).not.toThrow();
    const descriptor = toConnectorDescriptor(connector);
    const roundTrip = desktopConnectorDescriptorSchema.parse(
      JSON.parse(JSON.stringify(descriptor)),
    );
    expect(roundTrip).toEqual(descriptor);
    expect(descriptor).not.toHaveProperty("persistence");
    expect(
      validateConnectorConnectionConfig(connector, 1, {
        baseUrl: "https://example.test",
      }),
    ).toEqual({ baseUrl: "https://example.test" });
  });

  it("rejects undeclared configuration and credentials nested in JSON fields", () => {
    const connector = example();
    for (const config of [
      { baseUrl: "https://example.test", unexpected: true },
      {
        baseUrl: "https://example.test",
        mapping: { nested: [{ apiKey: "secret" }] },
      },
      { baseUrl: "" },
    ]) {
      expect(() =>
        validateConnectorConnectionConfig(connector, 1, config),
      ).toThrow("invalid_configuration");
    }
  });

  it("does not execute missing or incompatible connectors", () => {
    expect(() => validateConnectorConnectionConfig(undefined, 1, {})).toThrow(
      "connector_missing",
    );
    expect(() => validateConnectorConnectionConfig(example(), 2, {})).toThrow(
      "upgrade_required",
    );
    expect(() =>
      validateConnectorResourceState(example(), "case", 2, {}),
    ).toThrow("upgrade_required");
  });

  it("names every connection availability state in one schema", () => {
    expect(connectionAvailabilitySchema.parse("upgrade_required")).toBe(
      "upgrade_required",
    );
    expect(connectionAvailabilitySchema.safeParse("unknown").success).toBe(
      false,
    );
  });

  it("requires recovery reads to reference a declared read action", () => {
    const connector = example();
    connector.actions[0].riskLevel = "write";
    expect(() => {
      assertConnectorPersistenceContract(connector);
    }).toThrow("invalid_configuration");
  });

  it("revalidates connector output and keeps exception values out of errors", () => {
    const connector = example();
    if (connector.persistence === undefined) {
      throw new Error("Missing fixture handlers");
    }
    connector.persistence.validateConfig = () => ({
      baseUrl: "https://example.test",
      apiKey: "secret",
    });
    expect(() =>
      validateConnectorConnectionConfig(connector, 1, {
        baseUrl: "https://example.test",
      }),
    ).toThrow("invalid_configuration");
    connector.persistence.validateResourceState = () => {
      throw new Error("secret");
    };
    expect(() =>
      validateConnectorResourceState(connector, "case", 1, {}),
    ).toThrow("invalid_configuration");
    connector.persistence.validateResourceState = () => {
      connector.auth.fields.length = 0;
      return { apiKey: "secret" };
    };
    expect(() =>
      validateConnectorResourceState(connector, "case", 1, {}),
    ).toThrow("invalid_configuration");
  });

  it("keeps legacy connectors usable but rejects partially declared persistence", () => {
    const connector = example();
    delete connector.persistence;
    expect(() => {
      assertConnectorPersistenceContract(connector);
    }).toThrow("invalid_configuration");
    if (connector.metadata === undefined) {
      throw new Error("Missing fixture metadata");
    }
    delete connector.metadata.persistence;
    expect(() => {
      assertConnectorPersistenceContract(connector);
    }).not.toThrow();
  });
});

describe("persistence boundary snapshots and explicit upgrades", () => {
  it("sanitizes throwing input traps and snapshots handler getters", () => {
    const connector = example();
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error("secret");
        },
      },
    );
    expect(() =>
      validateConnectorConnectionConfig(connector, 1, hostile),
    ).toThrow("invalid_configuration");
    if (connector.persistence === undefined) {
      throw new Error("Missing fixture handlers");
    }
    let mapping: Record<string, unknown> = {};
    connector.persistence.validateConfig = () => ({
      baseUrl: "https://example.test",
      get mapping() {
        return mapping;
      },
    });
    const config = validateConnectorConnectionConfig(connector, 1, {
      baseUrl: "https://example.test",
    });
    mapping = { apiKey: "secret" };
    expect(JSON.parse(JSON.stringify(config))).toEqual({
      baseUrl: "https://example.test",
      mapping: {},
    });
  });

  it("upgrades only explicitly and prevents changing a connection target", () => {
    const connector = example();
    const contract = connector.metadata?.persistence;
    if (contract === undefined || connector.persistence === undefined) {
      throw new Error("Missing fixture contract");
    }
    contract.configVersion = 2;
    connector.persistence.upgradeConfig = ({ config }) => ({
      version: 2,
      config,
    });
    const config = { baseUrl: "https://example.test" };
    expect(() =>
      validateConnectorConnectionConfig(connector, 1, config),
    ).toThrow("upgrade_required");
    expect(
      upgradeConnectorConnectionConfig(connector, 1, config, config.baseUrl),
    ).toEqual({ version: 2, config });
    expect(() =>
      upgradeConnectorConnectionConfig(
        connector,
        1,
        config,
        "https://different.test",
      ),
    ).toThrow("invalid_configuration");
  });

  it("requires one complete connector-declared credential set", () => {
    const connector = desktopConnectorDescriptorSchema.parse({
      ...toConnectorDescriptor(example()),
      auth: {
        fields: [
          { key: "token", label: "Token", type: "string" },
          { key: "user", label: "User", type: "string" },
          { key: "password", label: "Password", type: "string" },
        ],
        requiredSets: [["token"], ["user", "password"]],
      },
    });
    expect(hasConnectorCredentials(connector, {})).toBe(false);
    expect(hasConnectorCredentials(connector, { user: "engineer" })).toBe(
      false,
    );
    expect(hasConnectorCredentials(connector, { token: "private" })).toBe(true);
    expect(
      hasConnectorCredentials(connector, {
        user: "engineer",
        password: "private",
      }),
    ).toBe(true);
  });

  it("does not count inherited object properties as saved credentials", () => {
    const connector = desktopConnectorDescriptorSchema.parse({
      ...toConnectorDescriptor(example()),
      auth: {
        fields: [
          { key: "constructor", label: "Constructor", type: "string" },
          { key: "toString", label: "To string", type: "string" },
        ],
        requiredSets: [["constructor"], ["toString"]],
      },
    });
    expect(hasConnectorCredentials(connector, {})).toBe(false);
    expect(hasConnectorCredentials(connector, { constructor: "private" })).toBe(
      true,
    );
  });

  it("rejects non-array persistence resources with ConnectorPersistenceError", () => {
    const descriptor = toConnectorDescriptor(example());
    const persistence = descriptor.metadata?.persistence;
    if (persistence === undefined) {
      throw new Error("Missing fixture persistence");
    }
    Object.defineProperty(persistence, "resources", {
      value: "case",
      configurable: true,
    });
    expect(() => requireConnectorPersistence(descriptor)).toThrow(
      ConnectorPersistenceError,
    );
    expect(() => requireConnectorPersistence(descriptor)).toThrow(
      "invalid_configuration",
    );
  });
});
