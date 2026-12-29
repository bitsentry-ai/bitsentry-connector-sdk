import { z } from "zod";
import type {
  DesktopCodeConnector,
  DesktopConnectorDescriptor,
  DesktopConnectorFieldDefinition,
  DesktopConnectorPersistence,
} from "./index.js";
import { isPlainObject, validateJsonValue } from "./json.js";

/** Availability states for a persisted connector connection. */
export const connectionAvailabilitySchema = z.enum([
  "available",
  "connector_missing",
  "upgrade_required",
  "invalid_configuration",
]);

/** Union of availability states for a persisted connector connection. */
export type ConnectionAvailability = z.infer<
  typeof connectionAvailabilitySchema
>;

/** Stable errors never contain connector exceptions or configuration values. */
export class ConnectorPersistenceError extends Error {
  constructor(readonly code: Exclude<ConnectionAvailability, "available">) {
    super(code);
    this.name = "ConnectorPersistenceError";
  }
}

function invalid(): never {
  throw new ConnectorPersistenceError("invalid_configuration");
}

/** Legacy connectors remain loadable; opt-in contracts must be complete. */
export function assertConnectorPersistenceContract(
  connector: DesktopCodeConnector,
): void {
  if (
    connector.metadata?.persistence === undefined &&
    connector.persistence === undefined
  ) {
    return;
  }
  requireConnectorPersistence(connector);
  if (connector.persistence === undefined) {
    invalid();
  }
}

/** Returns a connector descriptor's validated persistence contract or throws. */
export function requireConnectorPersistence(
  descriptor: DesktopConnectorDescriptor,
): DesktopConnectorPersistence {
  const contract = descriptor.metadata?.persistence;
  if (contract === undefined) {
    throw new ConnectorPersistenceError("upgrade_required");
  }
  const authKeys = credentialKeysOf(descriptor);
  if (contract.configFields.some((field) => authKeys.has(field.key))) {
    invalid();
  }
  const actions = new Map(
    descriptor.actions.map((action) => [action.id, action]),
  );
  if (actions.size !== descriptor.actions.length) {
    invalid();
  }
  for (const resource of contract.resources) {
    if (actions.get(resource.readActionId)?.riskLevel !== "read") {
      invalid();
    }
  }
  return contract;
}

function matchesField(
  field: DesktopConnectorFieldDefinition,
  value: unknown,
): boolean {
  switch (field.type) {
    case "string":
      return (
        typeof value === "string" &&
        (field.enumValues === undefined || field.enumValues.includes(value))
      );
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "string_array":
      return (
        Array.isArray(value) && value.every((item) => typeof item === "string")
      );
    case "json":
      return true;
  }
}

function credentialKeysOf(
  descriptor: DesktopConnectorDescriptor,
): ReadonlySet<string> {
  return new Set(descriptor.auth.fields.map(({ key }) => key));
}

function cloneJsonSnapshot(
  forbiddenKeys: ReadonlySet<string>,
  value: unknown,
): unknown {
  const snapshot: unknown = structuredClone(value);
  if (!validateJsonValue(snapshot, { forbiddenKeys }).ok) {
    invalid();
  }
  return snapshot;
}

function assertFieldsMatch(
  contract: DesktopConnectorPersistence,
  record: Record<string, unknown>,
): void {
  const allowedKeys = new Set(contract.configFields.map((field) => field.key));
  if (Object.keys(record).some((key) => !allowedKeys.has(key))) {
    invalid();
  }
  for (const field of contract.configFields) {
    if (!Object.hasOwn(record, field.key)) {
      if (field.required) {
        invalid();
      }
    } else if (!matchesField(field, record[field.key])) {
      invalid();
    }
  }
  const destination = record[contract.destinationField];
  if (typeof destination !== "string" || !destination.trim()) {
    invalid();
  }
}

/** Descriptor-only validation for API/UI admission; execution also runs the connector validator. */
export function validateConnectorConnectionShape(
  descriptor: DesktopConnectorDescriptor,
  version: number,
  input: unknown,
): Record<string, unknown> {
  const contract = requireConnectorPersistence(descriptor);
  if (version !== contract.configVersion) {
    throw new ConnectorPersistenceError("upgrade_required");
  }
  try {
    const value = cloneJsonSnapshot(credentialKeysOf(descriptor), input);
    if (!isPlainObject(value)) {
      invalid();
    }
    assertFieldsMatch(contract, value);
    return value;
  } catch {
    return invalid();
  }
}

/** Use on persistence writes and again before connection execution. */
export function validateConnectorConnectionConfig(
  connector: DesktopCodeConnector | undefined,
  version: number,
  input: unknown,
): Record<string, unknown> {
  if (connector === undefined) {
    throw new ConnectorPersistenceError("connector_missing");
  }
  const config = validateConnectorConnectionShape(connector, version, input);
  if (connector.persistence === undefined) {
    invalid();
  }
  try {
    return validateConnectorConnectionShape(
      connector,
      version,
      connector.persistence.validateConfig(config),
    );
  } catch {
    return invalid();
  }
}

/** Connector state is a cache, never an authorization or approval source. */
export function validateConnectorResourceState(
  connector: DesktopCodeConnector | undefined,
  resourceType: string,
  version: number,
  state: unknown,
): unknown {
  if (connector === undefined) {
    throw new ConnectorPersistenceError("connector_missing");
  }
  const resource = requireConnectorPersistence(connector).resources.find(
    (candidate) => candidate.type === resourceType,
  );
  if (resource === undefined) {
    invalid();
  }
  if (resource.stateVersion !== version) {
    throw new ConnectorPersistenceError("upgrade_required");
  }
  if (connector.persistence === undefined) {
    invalid();
  }
  try {
    const credentialKeys = credentialKeysOf(connector);
    const snapshot = cloneJsonSnapshot(credentialKeys, state);
    return cloneJsonSnapshot(
      credentialKeys,
      connector.persistence.validateResourceState({
        resourceType,
        version,
        state: snapshot,
      }),
    );
  } catch {
    return invalid();
  }
}

/** Explicit upgrade proposal. Ordinary reads/validation never migrate storage. */
export function upgradeConnectorConnectionConfig(
  connector: DesktopCodeConnector | undefined,
  version: number,
  input: unknown,
  expectedTarget: string,
): { version: number; config: Record<string, unknown> } {
  if (connector === undefined) {
    throw new ConnectorPersistenceError("connector_missing");
  }
  const contract = requireConnectorPersistence(connector);
  if (
    !Number.isInteger(version) ||
    version < 1 ||
    version >= contract.configVersion ||
    connector.persistence?.upgradeConfig === undefined
  ) {
    throw new ConnectorPersistenceError("upgrade_required");
  }
  try {
    const snapshot = cloneJsonSnapshot(credentialKeysOf(connector), input);
    if (!isPlainObject(snapshot)) {
      invalid();
    }
    const upgraded = structuredClone(
      connector.persistence.upgradeConfig({
        version,
        config: snapshot,
      }),
    );
    if (upgraded.version !== contract.configVersion) {
      invalid();
    }
    const config = validateConnectorConnectionConfig(
      connector,
      upgraded.version,
      upgraded.config,
    );
    if (config[contract.destinationField] !== expectedTarget) {
      invalid();
    }
    return { version: contract.configVersion, config };
  } catch {
    return invalid();
  }
}

function hasCredentialValue(
  values: Record<string, unknown>,
  key: string,
): boolean {
  if (!Object.hasOwn(values, key)) {
    return false;
  }
  const value = values[key];
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  return value !== undefined && value !== null;
}

/** Alternative credential sets are connector vocabulary, never provider switches. */
export function hasConnectorCredentials(
  descriptor: DesktopConnectorDescriptor,
  values: Record<string, unknown>,
): boolean {
  const present = (key: string): boolean => hasCredentialValue(values, key);
  return (
    descriptor.auth.fields.every(
      (field) => !field.required || present(field.key),
    ) &&
    (descriptor.auth.requiredSets === undefined ||
      descriptor.auth.requiredSets.some((set) => set.every(present)))
  );
}
