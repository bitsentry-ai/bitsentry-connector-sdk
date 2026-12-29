# @bitsentry/connector-sdk

SDK contracts, validation schemas, zero-bloat runtime helpers, and shared lint/TypeScript guardrails for BitSentry desktop connectors.

This package keeps runtime dependencies minimal (`zod` only) while defining the stable connector boundary that first-party and third-party connectors compile against.

## Installation

Requires Node.js 22.12 or newer.

```sh
npm install @bitsentry/connector-sdk
```

## Subpath Exports

- `@bitsentry/connector-sdk`: strict Zod schemas, TypeScript types, `CURRENT_CONNECTOR_CONTRACT_VERSION`, `assertSupportedConnectorContractVersion`, `connectorSuccess`, `connectorError`, `toConnectorDescriptor`, `buildConnectorInputSchema`, `validateConnectorManifestSafety`, `assertConnectorManifestSafety`, unified JSON validators, and persistence contract helpers.
- `@bitsentry/connector-sdk/runtime`: zero-`zod` connector runtime helpers (`CURRENT_CONNECTOR_CONTRACT_VERSION`, `connectorSuccess`, `connectorError`, `connectorField`, `createDataSourceAuthBuilders`, `RESERVED_OBJECT_KEYS`). Prefer `import type` from the root package and runtime imports from subpath exports so standalone connector bundles stay lean.
- `@bitsentry/connector-sdk/http`: pure Node 22 Web API HTTP helpers (`deadlineSignal`, `checkOperationDeadline`, `parseAllowedBaseUrls`, `validateBaseUrl`, `formatNormalizedBaseUrl`, `resolveAllowedBaseUrl`, `parseLinkHeader`, `resolveSameOriginUrl`, `readBoundedText`, `parseJsonSafely`, `parseRetryAfterMs`, `collectSecrets`, `redactText`, `formatRedactedHttpError`, `extractJsonErrorField`, `ConnectorHttpError`, `toAbortError`, `fetchJson`).
- `@bitsentry/connector-sdk/oauth`: zero-`zod` PKCE S256 OAuth 2.0 action builder (`createPkceOAuthActions`).
- `@bitsentry/connector-sdk/parsers`: safe unknown-input parsers (`isPlainRecord`, `readRecord`, `readOptionalRecord`, `readString`, `readOptionalString`, `requireString`, `readStringArray`, `readScalarString`, `pickFirstString`, `readOptionalNumber`, `readOptionalBoolean`, `readDelimitedStringArray`, `requireSafeInt`, `requireRecord`, `requireRecordArray`, `readRecordArray`, `readNestedValue`, `boundedInteger`, `parseIsoDate`, `expandDottedKeysSafe`).
- `@bitsentry/connector-sdk/testing`: behavioral test helpers (`createTestOperationContext`, `createTestHostContext`, `createTestActionContext`, `createJsonResponse`, `createTextResponse`, `createStubFetch`).
- `@bitsentry/connector-sdk/eslint`: shared flat ESLint config factory (`createConnectorEslintConfig`), custom BitSentry rules, and `checkLintEscapes` (all ESLint plugins are optional peer dependencies so runtime connector bundles stay lean).
- `@bitsentry/connector-sdk/tsconfig.base.json`: shared strict Node16/ES2022 TypeScript base configuration.
- CLI binary `bitsentry-check-lint-escapes`: rejects inline ESLint directives, suppression files, suppression flags, and relaxed rule overrides in `eslint.config.*`.

## Usage

```ts
import type { DesktopCodeConnector } from "@bitsentry/connector-sdk";
import {
  CURRENT_CONNECTOR_CONTRACT_VERSION,
  connectorSuccess,
} from "@bitsentry/connector-sdk/runtime";

export const connector: DesktopCodeConnector = {
  id: "example",
  name: "Example",
  version: "0.4.0",
  description: "Example BitSentry desktop connector.",
  type: "data_source",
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
      execute() {
        return connectorSuccess("Connector executed successfully.", {
          pong: true,
        });
      },
    },
  ],
};

export default connector;
```

## Versioning

`0.x` releases may evolve while the connector system stabilizes. After `1.0.0`, breaking contract changes will require a major version bump.

## Renamed from the Plugin SDK

Version `0.4.0` is the first release under this name. It replaces `@bitsentry/plugin-sdk`: every `Plugin` name is now `Connector`, `pluginId` is `connectorId`, and the module exports `connector` instead of `plugin`.

## License

Apache-2.0
