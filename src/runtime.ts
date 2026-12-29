import type {
  DesktopConnectorBuildDataSourceAuthContext,
  DesktopConnectorBuildDataSourceProbeAuthContext,
  DesktopConnectorCodeActionHandlerResult,
  DesktopConnectorFieldDefinition,
  DesktopConnectorFieldType,
} from "./index.js";
export { RESERVED_OBJECT_KEYS } from "./json.js";

/** Contract schema revision for @bitsentry/connector-sdk 0.2.x to 0.4.x (omitted on descriptors means revision 1). */
export const CURRENT_CONNECTOR_CONTRACT_VERSION = 2;

function actionResult(
  ok: boolean,
  status: number,
  summary: string,
  data: unknown,
): DesktopConnectorCodeActionHandlerResult {
  if (data === undefined) {
    return { ok, status, summary };
  }
  return { ok, status, summary, data };
}

/** Builds a successful connector action handler result with ok: true. */
export function connectorSuccess(
  summary: string,
  data?: unknown,
  status = 200,
): DesktopConnectorCodeActionHandlerResult {
  return actionResult(true, status, summary, data);
}

/** Builds a failed connector action handler result with ok: false. */
export function connectorError(
  status: number,
  summary: string,
  data?: unknown,
): DesktopConnectorCodeActionHandlerResult {
  return actionResult(false, status, summary, data);
}

/** Optional properties for connectorField beyond key and label. */
export type ConnectorFieldOptions = {
  type?: DesktopConnectorFieldType;
  required?: boolean;
  description?: string;
  placeholder?: string;
  secret?: boolean;
  defaultValue?: unknown;
  enumValues?: string[];
};

/** Builds a DesktopConnectorFieldDefinition with defaults type: "string" and required: false. */
export function connectorField(
  key: string,
  label: string,
  options?: ConnectorFieldOptions,
): DesktopConnectorFieldDefinition {
  const field: DesktopConnectorFieldDefinition = {
    key,
    label,
    type: options?.type ?? "string",
    required: options?.required ?? false,
  };
  if (options?.description !== undefined) {
    field.description = options.description;
  }
  if (options?.placeholder !== undefined) {
    field.placeholder = options.placeholder;
  }
  if (options?.secret !== undefined) {
    field.secret = options.secret;
  }
  if (options?.defaultValue !== undefined) {
    field.defaultValue = options.defaultValue;
  }
  if (options?.enumValues !== undefined) {
    field.enumValues = options.enumValues;
  }
  return field;
}

/** Pair of dataSource.buildAuth and dataSource.buildProbeAuth hooks built from one shared mapper. */
export type DataSourceAuthBuilders = {
  buildAuth: (
    context: DesktopConnectorBuildDataSourceAuthContext,
  ) => Record<string, unknown>;
  buildProbeAuth: (
    context: DesktopConnectorBuildDataSourceProbeAuthContext,
  ) => Record<string, unknown>;
};

/**
 * Builds both dataSource.buildAuth and dataSource.buildProbeAuth handlers from a
 * single function mapping (accessTokenRef, configuration) into action auth fields.
 */
export function createDataSourceAuthBuilders(
  buildFromParts: (
    accessTokenRef: unknown,
    configuration: unknown,
  ) => Record<string, unknown>,
): DataSourceAuthBuilders {
  return {
    buildAuth: (context) =>
      buildFromParts(
        context.source.accessTokenRef,
        context.source.configuration,
      ),
    buildProbeAuth: (context) =>
      buildFromParts(
        context.persistedSetup.accessTokenRef,
        context.persistedSetup.configuration,
      ),
  };
}
