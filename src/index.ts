import { z } from "zod";
import { isJsonSerializableValue, RESERVED_OBJECT_KEYS } from "./json.js";
import { CURRENT_CONNECTOR_CONTRACT_VERSION } from "./runtime.js";

export {
  createDataSourceAuthBuilders,
  CURRENT_CONNECTOR_CONTRACT_VERSION,
  connectorError,
  connectorField,
  connectorSuccess,
  type DataSourceAuthBuilders,
  type ConnectorFieldOptions,
} from "./runtime.js";

const nonEmpty = z.string().min(1);
const nonEmptyList = z.array(nonEmpty).min(1);
const positiveInt = z.number().int().positive();
const recordSchema = z.record(z.string(), z.unknown());

/** Supported field value types for connector auth, action, and persisted configuration schemas. */
export const desktopConnectorFieldTypeSchema = z.enum([
  "string",
  "number",
  "boolean",
  "json",
  "string_array",
]);

/** Union of supported connector field value types. */
export type DesktopConnectorFieldType = z.infer<
  typeof desktopConnectorFieldTypeSchema
>;

function isDefaultValueValid(
  type: DesktopConnectorFieldType,
  value: unknown,
): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "string_array":
      return (
        Array.isArray(value) && value.every((item) => typeof item === "string")
      );
    case "json":
      return isJsonSerializableValue(value);
  }
}

/** Schema for a single declared connector field definition. */
export const desktopConnectorFieldDefinitionSchema = z
  .strictObject({
    key: nonEmpty,
    label: nonEmpty,
    description: z.string().optional(),
    placeholder: nonEmpty.optional(),
    type: desktopConnectorFieldTypeSchema,
    required: z.boolean().default(false),
    secret: z.boolean().optional(),
    defaultValue: z.unknown().optional(),
    enumValues: nonEmptyList.optional(),
  })
  .superRefine((field, context) => {
    const addIssue = (path: string[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    if (field.enumValues !== undefined && field.type !== "string") {
      addIssue(
        ["enumValues"],
        "enumValues are only supported for string fields.",
      );
    }
    if (field.defaultValue === undefined) {
      return;
    }
    if (!isDefaultValueValid(field.type, field.defaultValue)) {
      addIssue(
        ["defaultValue"],
        `defaultValue must match the "${field.type}" field type.`,
      );
    }
    if (
      field.type === "string" &&
      field.enumValues !== undefined &&
      typeof field.defaultValue === "string" &&
      !field.enumValues.includes(field.defaultValue)
    ) {
      addIssue(
        ["defaultValue"],
        "defaultValue must be one of the declared enumValues.",
      );
    }
  });

/** Declared field definition for connector auth, action inputs, or persisted config. */
export type DesktopConnectorFieldDefinition = z.infer<
  typeof desktopConnectorFieldDefinitionSchema
>;

/** Risk classification for a connector action ("read" or "write"). */
export const desktopConnectorActionRiskLevelSchema = z.enum(["read", "write"]);

/** Union of connector action risk levels. */
export type DesktopConnectorActionRiskLevel = z.infer<
  typeof desktopConnectorActionRiskLevelSchema
>;

/** Strict schema for a declarative connector action definition. */
export const desktopConnectorActionDefinitionSchema = z.strictObject({
  id: nonEmpty,
  title: nonEmpty,
  description: nonEmpty,
  riskLevel: desktopConnectorActionRiskLevelSchema,
  fields: z.array(desktopConnectorFieldDefinitionSchema),
  referencePath: nonEmpty.optional(),
});

/** Declarative connector action definition without executable handler. */
export type DesktopConnectorActionDefinition = z.infer<
  typeof desktopConnectorActionDefinitionSchema
>;

/** Strict schema for a connector's authentication field declarations and required sets. */
export const desktopConnectorAuthSchema = z
  .strictObject({
    fields: z.array(desktopConnectorFieldDefinitionSchema),
    requiredSets: z.array(nonEmptyList).min(1).optional(),
  })
  .superRefine((auth, context) => {
    const keys = new Set(auth.fields.map((field) => field.key));
    if (auth.requiredSets?.some((set) => set.some((key) => !keys.has(key)))) {
      context.addIssue({
        code: "custom",
        message: "Credential requirements must name declared auth fields",
      });
    }
  });

/** Declarative connector authentication schema. */
export type DesktopConnectorAuth = z.infer<typeof desktopConnectorAuthSchema>;

/** Identifier schema for a connector data source type. */
export const desktopConnectorDataSourceTypeSchema = z.string().trim().min(1);

/** Data source type identifier string. */
export type DesktopConnectorDataSourceType = z.infer<
  typeof desktopConnectorDataSourceTypeSchema
>;

/** UI control types for connector data-source setup fields. */
export const desktopConnectorDataSourceSetupFieldControlSchema = z.enum([
  "text",
  "password",
  "multiline_list",
  "select",
]);

/** Union of UI control types for data-source setup fields. */
export type DesktopConnectorDataSourceSetupFieldControl = z.infer<
  typeof desktopConnectorDataSourceSetupFieldControlSchema
>;

/** Strict schema for a data-source setup field definition. */
export const desktopConnectorDataSourceSetupFieldSchema = z.strictObject({
  key: nonEmpty,
  label: nonEmpty,
  placeholder: nonEmpty.optional(),
  description: nonEmpty.optional(),
  required: z.boolean().default(false),
  control: desktopConnectorDataSourceSetupFieldControlSchema.default("text"),
  defaultValue: nonEmpty.optional(),
  options: z
    .array(z.strictObject({ label: nonEmpty, value: nonEmpty }))
    .min(1)
    .optional(),
});

/** Data-source setup field definition. */
export type DesktopConnectorDataSourceSetupField = z.infer<
  typeof desktopConnectorDataSourceSetupFieldSchema
>;

/** Strict schema for optional data-source OAuth metadata. */
export const desktopConnectorDataSourceOauthSchema = z.strictObject({
  envClientIdName: nonEmpty.optional(),
  envClientSecretName: nonEmpty.optional(),
  envRedirectUriName: nonEmpty.optional(),
  defaultRedirectUri: nonEmpty.optional(),
  scopes: nonEmptyList.optional(),
  publicClient: z.boolean().optional(),
});

/** Data-source OAuth configuration metadata. */
export type DesktopConnectorDataSourceOauth = z.infer<
  typeof desktopConnectorDataSourceOauthSchema
>;

/** Connector category enum; data_source is currently the sole supported category. */
export const desktopConnectorTypeSchema = z.enum(["data_source"]);

/** Connector category type. */
export type DesktopConnectorType = z.infer<typeof desktopConnectorTypeSchema>;

/** Default connector category applied when omitted from a descriptor. */
export const DEFAULT_DESKTOP_CONNECTOR_TYPE: DesktopConnectorType =
  "data_source";

/** Serializable connector-owned persistence vocabulary. No provider IDs live here. */
export const desktopConnectorPersistenceSchema = z
  .strictObject({
    configVersion: positiveInt,
    configFields: z.array(desktopConnectorFieldDefinitionSchema),
    destinationField: nonEmpty,
    resources: z.array(
      z.strictObject({
        type: nonEmpty,
        stateVersion: positiveInt,
        readActionId: nonEmpty,
      }),
    ),
    eventChannels: z.array(nonEmpty),
  })
  .superRefine((contract, context) => {
    const check = (invalid: boolean, message: string): void => {
      if (invalid) {
        context.addIssue({ code: "custom", message });
      }
    };
    const keys = contract.configFields.map((field) => field.key);
    check(
      keys.some((key) => RESERVED_OBJECT_KEYS.has(key)),
      "Configuration field keys cannot be reserved object keys.",
    );
    check(
      new Set(keys).size !== keys.length,
      "Configuration field keys must be unique.",
    );
    const destination = contract.configFields.find(
      (field) => field.key === contract.destinationField,
    );
    check(
      destination?.type !== "string" || !destination.required,
      "Destination must be a required string configuration field.",
    );
    check(
      contract.configFields.some((field) => field.secret === true),
      "Secrets belong in auth fields, never persisted configuration.",
    );
    check(
      new Set(contract.resources.map((resource) => resource.type)).size !==
        contract.resources.length ||
        new Set(contract.eventChannels).size !== contract.eventChannels.length,
      "Resource types and event channels must be unique.",
    );
  });

/** Serializable connector-owned persistence metadata. */
export type DesktopConnectorPersistence = z.infer<
  typeof desktopConnectorPersistenceSchema
>;

/** Strict schema for connector descriptor metadata (contract version, persistence, dataSource). */
export const desktopConnectorDescriptorMetadataSchema = z.strictObject({
  contractVersion: positiveInt.optional(),
  persistence: desktopConnectorPersistenceSchema.optional(),
  dataSource: z
    .strictObject({
      sourceType: desktopConnectorDataSourceTypeSchema,
      setupFields: z
        .array(desktopConnectorDataSourceSetupFieldSchema)
        .default([]),
      oauth: desktopConnectorDataSourceOauthSchema.optional(),
    })
    .optional(),
});

/** Connector descriptor metadata. */
export type DesktopConnectorDescriptorMetadata = z.infer<
  typeof desktopConnectorDescriptorMetadataSchema
>;

/** Strict schema for a serializable desktop connector descriptor. */
export const desktopConnectorDescriptorSchema = z.strictObject({
  id: nonEmpty,
  name: nonEmpty,
  version: nonEmpty,
  description: nonEmpty,
  type: desktopConnectorTypeSchema.default(DEFAULT_DESKTOP_CONNECTOR_TYPE),
  referenceRepositoryPath: nonEmpty.optional(),
  metadata: desktopConnectorDescriptorMetadataSchema.optional(),
  auth: desktopConnectorAuthSchema,
  actions: z.array(desktopConnectorActionDefinitionSchema),
});

/** Serializable desktop connector descriptor. */
export type DesktopConnectorDescriptor = z.infer<
  typeof desktopConnectorDescriptorSchema
>;

/** Schema for installing a desktop connector from a base64 artifact. */
export const desktopConnectorInstallFromArtifactRequestSchema = z.object({
  artifactBase64: nonEmpty,
  installRoot: nonEmpty.optional(),
});

/** Request payload for installing a connector from an artifact. */
export type DesktopConnectorInstallFromArtifactRequest = z.infer<
  typeof desktopConnectorInstallFromArtifactRequestSchema
>;

/** Schema for the result of installing a desktop connector from an artifact. */
export const desktopConnectorInstallFromArtifactResultSchema = z.object({
  connectorId: nonEmpty,
  installedPath: nonEmpty,
  extractedEntryPath: nonEmpty,
  descriptor: desktopConnectorDescriptorSchema,
});

/** Result payload for installing a connector from an artifact. */
export type DesktopConnectorInstallFromArtifactResult = z.infer<
  typeof desktopConnectorInstallFromArtifactResultSchema
>;

/** Schema for a connector action execution request (connectionConfig remains strict). */
export const desktopConnectorExecutionRequestSchema = z.object({
  connectionConfig: z
    .strictObject({ version: positiveInt, value: recordSchema })
    .optional(),
  connectorId: nonEmpty,
  actionId: nonEmpty,
  auth: recordSchema.optional().default({}),
  input: recordSchema.optional().default({}),
});

/** Connector action execution request payload. */
export type DesktopConnectorExecutionRequest = z.infer<
  typeof desktopConnectorExecutionRequestSchema
>;

/** Schema for a normalized connector action execution result. */
export const desktopConnectorExecutionResultSchema = z.object({
  connectorId: nonEmpty,
  actionId: nonEmpty,
  ok: z.boolean(),
  status: z.number().int().nonnegative(),
  summary: nonEmpty,
  data: z.unknown().optional(),
});

/** Normalized connector action execution result returned by the host. */
export type DesktopConnectorExecutionResult = z.infer<
  typeof desktopConnectorExecutionResultSchema
>;

/** Metadata describing where a connector was installed on disk. */
export type DesktopConnectorInstallResult = {
  connectorId: string;
  installedPath: string;
  extractedEntryPath: string;
};

/** Host context passed to connector code handlers at runtime. */
export type DesktopConnectorCodeHostContext = {
  connectorRoot: string;
  entryPath: string;
  localConnectorDirectories: string[];
  reloadConnectors(): Promise<void>;
};

/**
 * Non-serializable execution metadata supplied by the desktop host while an
 * action is running. All fields are optional so connectors compiled against
 * earlier SDK versions remain compatible with hosts that do not provide an
 * operation context.
 */
export type DesktopConnectorOperationContext = {
  /** Aborts when the parent runbook, agent, or host operation is cancelled. */
  signal?: AbortSignal;
  /** Absolute Unix timestamp in milliseconds at which the host will time out. */
  deadlineAt?: number;
  /** Correlates connector-side diagnostics with the parent execution. */
  executionId?: string;
};

/** Runtime context passed to a connector action execute handler. */
export type DesktopConnectorCodeActionContext = {
  /** Host-validated non-secret configuration of the selected connection. */
  config?: Record<string, unknown>;
  connectorId: string;
  actionId: string;
  auth: Record<string, unknown>;
  input: Record<string, unknown>;
  host: DesktopConnectorCodeHostContext;
  operation?: DesktopConnectorOperationContext;
};

/** Result returned by a connector action handler. Requires explicit ok so errors never default to success. */
export type DesktopConnectorCodeActionHandlerResult = {
  ok: boolean;
  status: number;
  summary: string;
  data?: unknown;
};

/** Alias for DesktopConnectorCodeActionHandlerResult. */
export type DesktopConnectorCodeActionResult =
  DesktopConnectorCodeActionHandlerResult;

/** Executable handler signature for a desktop code connector action. */
export type DesktopConnectorCodeActionHandler = (
  context: DesktopConnectorCodeActionContext,
) =>
  | DesktopConnectorCodeActionHandlerResult
  | Promise<DesktopConnectorCodeActionHandlerResult>;

/** Schema for persisted data-source setup produced by a connector's resolveSetup hook. */
export const desktopConnectorPersistedDataSourceSetupSchema = z.object({
  accessTokenRef: z.string().optional(),
  refreshTokenRef: z.string().optional(),
  expiresAt: z.string().nullable().optional(),
  grantedScopes: z.array(z.string()).optional(),
  configuration: recordSchema.default({}),
});

/** Persisted data-source setup record. */
export type DesktopConnectorPersistedDataSourceSetup = z.infer<
  typeof desktopConnectorPersistedDataSourceSetupSchema
>;

/** Schema for a stored data-source record supplied to buildAuth hooks. */
export const desktopConnectorDataSourceRecordSchema = z.object({
  id: z.string().optional(),
  sourceType: nonEmpty,
  name: z.string().optional(),
  accessTokenRef: z.string().nullable().optional(),
  refreshTokenRef: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  grantedScopes: z.array(z.string()).optional(),
  configuration: recordSchema.default({}),
});

/** Stored data-source record supplied to buildAuth hooks. */
export type DesktopConnectorDataSourceRecord = z.infer<
  typeof desktopConnectorDataSourceRecordSchema
>;

/** Context passed to a connector's dataSource.resolveSetup hook. */
export type DesktopConnectorResolveDataSourceSetupContext = {
  connectorId: string;
  setupValues: Record<string, unknown>;
  host: DesktopConnectorCodeHostContext;
};

/** Context passed to a connector's dataSource.buildAuth hook. */
export type DesktopConnectorBuildDataSourceAuthContext = {
  connectorId: string;
  source: DesktopConnectorDataSourceRecord;
  host: DesktopConnectorCodeHostContext;
};

/** Context passed to a connector's dataSource.buildProbeAuth hook. */
export type DesktopConnectorBuildDataSourceProbeAuthContext = {
  connectorId: string;
  persistedSetup: DesktopConnectorPersistedDataSourceSetup;
  host: DesktopConnectorCodeHostContext;
};

/** Handler that normalizes setup form values into a persisted data-source setup. */
export type DesktopConnectorResolveDataSourceSetupHandler = (
  context: DesktopConnectorResolveDataSourceSetupContext,
) =>
  | DesktopConnectorPersistedDataSourceSetup
  | Promise<DesktopConnectorPersistedDataSourceSetup>;

/** Handler that maps a stored data-source record into action auth fields. */
export type DesktopConnectorBuildDataSourceAuthHandler = (
  context: DesktopConnectorBuildDataSourceAuthContext,
) => Record<string, unknown> | Promise<Record<string, unknown>>;

/** Handler that maps a persisted setup into probe auth fields before saving. */
export type DesktopConnectorBuildDataSourceProbeAuthHandler = (
  context: DesktopConnectorBuildDataSourceProbeAuthContext,
) => Record<string, unknown> | Promise<Record<string, unknown>>;

function fn<T>(name: string): z.ZodCustom<T, T> {
  return z.custom<T>(
    (value) => typeof value === "function",
    `${name} must be a function.`,
  );
}

/** Strict schema for executable data-source hooks on a desktop code connector. */
export const desktopCodeConnectorDataSourceSchema = z.strictObject({
  resolveSetup:
    fn<DesktopConnectorResolveDataSourceSetupHandler>(
      "resolveSetup",
    ).optional(),
  buildAuth:
    fn<DesktopConnectorBuildDataSourceAuthHandler>("buildAuth").optional(),
  buildProbeAuth:
    fn<DesktopConnectorBuildDataSourceProbeAuthHandler>(
      "buildProbeAuth",
    ).optional(),
  probeProjectIdentity: z.enum(["id", "slug"]).optional(),
});

/** Executable data-source hook definitions on a desktop code connector. */
export type DesktopCodeConnectorDataSource = z.infer<
  typeof desktopCodeConnectorDataSourceSchema
>;

/** Strict schema for an executable action on a desktop code connector. */
export const desktopCodeConnectorActionSchema = z.strictObject({
  ...desktopConnectorActionDefinitionSchema.shape,
  execute: fn<DesktopConnectorCodeActionHandler>("execute"),
});

/** Executable action on a desktop code connector. */
export type DesktopCodeConnectorAction = z.infer<
  typeof desktopCodeConnectorActionSchema
>;

/** Pure validation/upgrades run inside the connector runtime, without database access. */
export interface DesktopConnectorPersistenceHandlers {
  validateConfig: (config: Record<string, unknown>) => Record<string, unknown>;
  upgradeConfig?: (input: {
    version: number;
    config: Record<string, unknown>;
  }) => {
    version: number;
    config: Record<string, unknown>;
  };
  validateResourceState: (input: {
    resourceType: string;
    version: number;
    state: unknown;
  }) => unknown;
}

/** Strict schema for executable persistence handlers on a desktop code connector. */
export const desktopCodeConnectorPersistenceSchema = z.strictObject({
  validateConfig:
    fn<DesktopConnectorPersistenceHandlers["validateConfig"]>("validateConfig"),
  upgradeConfig:
    fn<NonNullable<DesktopConnectorPersistenceHandlers["upgradeConfig"]>>(
      "upgradeConfig",
    ).optional(),
  validateResourceState: fn<
    DesktopConnectorPersistenceHandlers["validateResourceState"]
  >("validateResourceState"),
});

/** Strict schema for a complete executable desktop code connector module. */
export const desktopCodeConnectorSchema = z.strictObject({
  ...desktopConnectorDescriptorSchema.omit({ actions: true }).shape,
  actions: z.array(desktopCodeConnectorActionSchema),
  dataSource: desktopCodeConnectorDataSourceSchema.optional(),
  persistence: desktopCodeConnectorPersistenceSchema.optional(),
});

/** Complete executable desktop code connector definition. */
export type DesktopCodeConnector = z.infer<typeof desktopCodeConnectorSchema>;

/** Strips executable handlers from a DesktopCodeConnector and returns a validated serializable descriptor. */
export function toConnectorDescriptor(
  connector: DesktopCodeConnector,
): DesktopConnectorDescriptor {
  return desktopConnectorDescriptorSchema.parse({
    id: connector.id,
    name: connector.name,
    version: connector.version,
    description: connector.description,
    type: connector.type,
    referenceRepositoryPath: connector.referenceRepositoryPath,
    metadata: connector.metadata,
    auth: connector.auth,
    actions: connector.actions.map(
      ({ execute: _execute, ...action }) => action,
    ),
  });
}

/**
 * Verifies that a connector descriptor's optional metadata.contractVersion does
 * not exceed the host's supported contract version.
 */
export function assertSupportedConnectorContractVersion(
  descriptor: DesktopConnectorDescriptor,
  maxSupportedVersion = CURRENT_CONNECTOR_CONTRACT_VERSION,
): void {
  const declared = descriptor.metadata?.contractVersion;
  if (declared !== undefined && declared > maxSupportedVersion) {
    throw new Error(
      `Connector "${descriptor.id}" requires contract version ${String(declared)}, but this host supports up to ${String(maxSupportedVersion)}. Update BitSentry Desktop.`,
    );
  }
}

/** Options controlling connector input schema strictness. */
export type BuildConnectorInputSchemaOptions = {
  /** When true, rejects unknown keys (matching host write validation). Defaults to false (looseObject). */
  strict?: boolean;
};

function buildSingleFieldSchema(
  field: DesktopConnectorFieldDefinition,
): z.ZodType {
  let schema: z.ZodType;
  switch (field.type) {
    case "number":
      schema = z.number().refine(Number.isFinite, "Must be a finite number.");
      break;
    case "boolean":
      schema = z.boolean();
      break;
    case "json":
      schema = z
        .unknown()
        .refine(
          (value) => isJsonSerializableValue(value),
          "Must be a JSON-serializable value.",
        );
      break;
    case "string_array":
      schema = z.array(z.string());
      break;
    case "string":
      if (field.enumValues !== undefined && field.enumValues.length > 0) {
        const enumValues = field.enumValues;
        schema = z.enum(enumValues, {
          error: () =>
            `${field.label} must be one of: ${enumValues.join(", ")}.`,
        });
      } else {
        schema = z.string();
      }
      break;
  }

  if (field.defaultValue !== undefined) {
    const defaultValue = field.defaultValue;
    return schema.default(() => structuredClone(defaultValue));
  }
  return field.required ? schema : schema.optional();
}

/**
 * Builds a Zod object schema for a connector action's fields, matching host input
 * validation semantics (looseObject by default, or strictObject when strict is
 * true), with fresh cloned defaults per parse and reserved-key rejection.
 */
export function buildConnectorInputSchema(
  fields: readonly DesktopConnectorFieldDefinition[],
  options?: BuildConnectorInputSchemaOptions,
): z.ZodType<Record<string, unknown>> {
  const shape: Record<string, z.ZodType> = {};
  const seenKeys = new Set<string>();
  for (const field of fields) {
    if (RESERVED_OBJECT_KEYS.has(field.key)) {
      throw new Error(
        `Field key "${field.key}" is a reserved object key and cannot be used.`,
      );
    }
    if (seenKeys.has(field.key)) {
      throw new Error(`Duplicate field key "${field.key}".`);
    }
    seenKeys.add(field.key);
    shape[field.key] = buildSingleFieldSchema(field);
  }
  if (options?.strict === true) {
    return z.strictObject(shape);
  }
  return z.looseObject(shape).superRefine((value, context) => {
    for (const key of Object.keys(value)) {
      if (RESERVED_OBJECT_KEYS.has(key)) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: `Reserved object key "${key}" is not allowed in connector input.`,
        });
      }
    }
  });
}

function wordSet(words: string): ReadonlySet<string> {
  return new Set(words.trim().split(/\s+/));
}

const READ_LEADING_VERBS = wordSet(`
  check count describe diff download export fetch find get health inspect list
  lookup ping preview probe query read search show status test validate verify
  view whoami
`);

const MUTATING_VERBS = wordSet(`
  ack acknowledge add apply approve archive assign attach block cancel clear
  clone close comment copy create delete deploy destroy detach disable drop
  edit enable escalate exchange exec execute flush grant import insert install
  invite invoke kill label link lock merge migrate modify move mute patch
  pause post publish purge put reboot refresh reject remediate remove rename
  reopen replace reply reset resolve restart restore resume revert revoke
  rollback rotate run save scale send set shutdown silence start stop submit
  sync tag terminate transition trigger truncate unarchive uninstall unlabel
  unlink unmute unpublish untag update upgrade upload upsert wipe write
`);

const DESTRUCTIVE_VERBS = wordSet(`
  delete destroy drop kill purge reboot remove reset revoke rollback shutdown
  terminate truncate uninstall wipe
`);

const MIN_DESTRUCTIVE_DESCRIPTION_LENGTH = 10;

/** Single safety violation found in a connector manifest/descriptor. */
export type ConnectorManifestSafetyIssue = {
  code: string;
  path: string;
  message: string;
};

/** Result returned by validateConnectorManifestSafety. */
export type ConnectorManifestSafetyResult = {
  ok: boolean;
  issues: ConnectorManifestSafetyIssue[];
};

function tokenizeActionId(actionId: string): string[] {
  const splitCamel = actionId
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
  return splitCamel.split(/[_.\-/:]+/).filter((token) => token.length > 0);
}

function findMutatingVerb(tokens: readonly string[]): string | undefined {
  const first = tokens.at(0);
  if (first === undefined) {
    return undefined;
  }
  if (MUTATING_VERBS.has(first)) {
    return first;
  }
  const startsWithReadVerb = READ_LEADING_VERBS.has(first);
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!MUTATING_VERBS.has(token)) {
      continue;
    }
    if (!startsWithReadVerb) {
      return token;
    }
    const previous = tokens[index - 1];
    if (previous === "and" || previous === "or") {
      return token;
    }
  }
  return undefined;
}

function hasDestructiveVerb(tokens: readonly string[]): boolean {
  const first = tokens.at(0);
  return (
    first !== undefined &&
    !READ_LEADING_VERBS.has(first) &&
    tokens.some((token) => DESTRUCTIVE_VERBS.has(token))
  );
}

type ReportIssue = (code: string, path: string, message: string) => void;

function checkFieldKeys(
  fields: readonly DesktopConnectorFieldDefinition[],
  basePath: string,
  report: ReportIssue,
): void {
  const seen = new Set<string>();
  for (const field of fields) {
    if (RESERVED_OBJECT_KEYS.has(field.key)) {
      report(
        "reserved_field_key",
        `${basePath}.${field.key}`,
        `Field key "${field.key}" is a reserved object key.`,
      );
    }
    if (seen.has(field.key)) {
      report(
        "duplicate_field_key",
        `${basePath}.${field.key}`,
        `Duplicate field key "${field.key}".`,
      );
    }
    seen.add(field.key);
  }
}

function checkActionSafety(
  action: DesktopConnectorActionDefinition,
  index: number,
  report: ReportIssue,
): void {
  const actionPath = `actions[${String(index)}](${action.id})`;
  checkFieldKeys(action.fields, `${actionPath}.fields`, report);
  const tokens = tokenizeActionId(action.id);
  const mutatingVerb = findMutatingVerb(tokens);
  if (action.riskLevel === "read" && mutatingVerb !== undefined) {
    report(
      "mutating_action_marked_read",
      `${actionPath}.riskLevel`,
      `Action "${action.id}" uses mutating verb "${mutatingVerb}" and must declare riskLevel "write".`,
    );
  }
  if (
    action.riskLevel === "write" &&
    hasDestructiveVerb(tokens) &&
    action.description.trim().length < MIN_DESTRUCTIVE_DESCRIPTION_LENGTH
  ) {
    report(
      "missing_write_description",
      `${actionPath}.description`,
      `Destructive write action "${action.id}" must provide a clear description for engineer approval.`,
    );
  }
}

function checkPersistenceSafety(
  descriptor: DesktopConnectorDescriptor,
  authKeys: ReadonlySet<string>,
  actionsById: ReadonlyMap<string, DesktopConnectorActionDefinition>,
  report: ReportIssue,
): void {
  const persistence = descriptor.metadata?.persistence;
  if (persistence === undefined) {
    return;
  }
  checkFieldKeys(
    persistence.configFields,
    "metadata.persistence.configFields",
    report,
  );
  for (const field of persistence.configFields) {
    const fieldPath = `metadata.persistence.configFields.${field.key}`;
    if (authKeys.has(field.key)) {
      report(
        "config_auth_key_collision",
        fieldPath,
        `Persisted config field "${field.key}" collides with an auth credential key.`,
      );
    }
    if (field.secret === true) {
      report(
        "secret_in_config",
        fieldPath,
        `Persisted config field "${field.key}" cannot be marked secret.`,
      );
    }
  }
  for (const resource of persistence.resources) {
    if (actionsById.get(resource.readActionId)?.riskLevel !== "read") {
      report(
        "invalid_resource_read_action",
        `metadata.persistence.resources.${resource.type}.readActionId`,
        `Resource "${resource.type}" readActionId "${resource.readActionId}" must reference a declared read action.`,
      );
    }
  }
}

/**
 * Validates manifest-level safety invariants: unique IDs/keys, no reserved keys,
 * CRUD/mutation riskLevel enforcement, destructive write descriptions, and
 * persistence-to-auth isolation.
 */
export function validateConnectorManifestSafety(
  descriptor: DesktopConnectorDescriptor,
): ConnectorManifestSafetyResult {
  const issues: ConnectorManifestSafetyIssue[] = [];
  const report: ReportIssue = (code, path, message) => {
    issues.push({ code, path, message });
  };
  checkFieldKeys(descriptor.auth.fields, "auth.fields", report);

  const authKeys = new Set(descriptor.auth.fields.map((field) => field.key));
  for (const [setIndex, set] of (
    descriptor.auth.requiredSets ?? []
  ).entries()) {
    for (const key of set) {
      if (!authKeys.has(key)) {
        report(
          "unknown_auth_required_set_key",
          `auth.requiredSets[${String(setIndex)}]`,
          `Auth requiredSets references undeclared field "${key}".`,
        );
      }
    }
  }

  const actionsById = new Map<string, DesktopConnectorActionDefinition>();
  for (const [index, action] of descriptor.actions.entries()) {
    if (actionsById.has(action.id)) {
      report(
        "duplicate_action_id",
        `actions[${String(index)}].id`,
        `Duplicate action id "${action.id}".`,
      );
    } else {
      actionsById.set(action.id, action);
    }
    checkActionSafety(action, index, report);
  }

  checkPersistenceSafety(descriptor, authKeys, actionsById, report);
  return { ok: issues.length === 0, issues };
}

/**
 * Throws an Error summarizing every manifest safety violation when
 * validateConnectorManifestSafety fails.
 */
export function assertConnectorManifestSafety(
  descriptor: DesktopConnectorDescriptor,
): void {
  const result = validateConnectorManifestSafety(descriptor);
  if (!result.ok) {
    const summary = result.issues
      .map((issue) => `[${issue.code}] ${issue.path}: ${issue.message}`)
      .join("; ");
    throw new Error(`Connector manifest safety check failed: ${summary}`);
  }
}

export * from "./json.js";
export * from "./persistence.js";
