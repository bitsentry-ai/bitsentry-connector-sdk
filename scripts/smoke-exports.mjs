import { spawnSync } from "node:child_process";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");

const cjsScript = `
const root = require("@bitsentry/connector-sdk");
const runtime = require("@bitsentry/connector-sdk/runtime");
const http = require("@bitsentry/connector-sdk/http");
const oauth = require("@bitsentry/connector-sdk/oauth");
const parsers = require("@bitsentry/connector-sdk/parsers");
const testing = require("@bitsentry/connector-sdk/testing");
const eslintMod = require("@bitsentry/connector-sdk/eslint");
const tsconfig = require("@bitsentry/connector-sdk/tsconfig.base.json");

const checks = [
  typeof root.CURRENT_CONNECTOR_CONTRACT_VERSION === "number",
  typeof root.connectorSuccess === "function",
  typeof root.connectorError === "function",
  typeof root.buildConnectorInputSchema === "function",
  typeof root.validateConnectorManifestSafety === "function",
  typeof runtime.CURRENT_CONNECTOR_CONTRACT_VERSION === "number",
  typeof runtime.connectorSuccess === "function",
  typeof runtime.connectorError === "function",
  typeof runtime.connectorField === "function",
  typeof runtime.createDataSourceAuthBuilders === "function",
  typeof http.fetchJson === "function",
  typeof http.deadlineSignal === "function",
  typeof http.validateBaseUrl === "function",
  typeof http.redactText === "function",
  typeof http.resolveAllowedBaseUrl === "function",
  typeof http.parseLinkHeader === "function",
  typeof http.resolveSameOriginUrl === "function",
  typeof oauth.createPkceOAuthActions === "function",
  typeof parsers.expandDottedKeysSafe === "function",
  typeof parsers.parseIsoDate === "function",
  typeof parsers.readScalarString === "function",
  typeof parsers.requireSafeInt === "function",
  typeof parsers.requireRecordArray === "function",
  typeof testing.createStubFetch === "function",
  typeof testing.createTestOperationContext === "function",
  typeof eslintMod.createConnectorEslintConfig === "function",
  typeof eslintMod.checkLintEscapes === "function",
  tsconfig.compilerOptions?.strict === true,
];
if (!checks.every(Boolean)) {
  throw new Error("CJS smoke check failed: missing expected exports.");
}
`;

const esmScript = `
import * as root from "@bitsentry/connector-sdk";
import * as runtime from "@bitsentry/connector-sdk/runtime";
import * as http from "@bitsentry/connector-sdk/http";
import * as oauth from "@bitsentry/connector-sdk/oauth";
import * as parsers from "@bitsentry/connector-sdk/parsers";
import * as testing from "@bitsentry/connector-sdk/testing";
import * as eslintMod from "@bitsentry/connector-sdk/eslint";

const checks = [
  typeof root.CURRENT_CONNECTOR_CONTRACT_VERSION === "number",
  typeof root.connectorSuccess === "function",
  typeof root.connectorError === "function",
  typeof root.buildConnectorInputSchema === "function",
  typeof root.validateConnectorManifestSafety === "function",
  typeof runtime.CURRENT_CONNECTOR_CONTRACT_VERSION === "number",
  typeof runtime.connectorSuccess === "function",
  typeof runtime.connectorError === "function",
  typeof runtime.connectorField === "function",
  typeof runtime.createDataSourceAuthBuilders === "function",
  typeof http.fetchJson === "function",
  typeof http.deadlineSignal === "function",
  typeof http.validateBaseUrl === "function",
  typeof http.redactText === "function",
  typeof http.resolveAllowedBaseUrl === "function",
  typeof http.parseLinkHeader === "function",
  typeof http.resolveSameOriginUrl === "function",
  typeof oauth.createPkceOAuthActions === "function",
  typeof parsers.expandDottedKeysSafe === "function",
  typeof parsers.parseIsoDate === "function",
  typeof parsers.readScalarString === "function",
  typeof parsers.requireSafeInt === "function",
  typeof parsers.requireRecordArray === "function",
  typeof testing.createStubFetch === "function",
  typeof testing.createTestOperationContext === "function",
  typeof eslintMod.createConnectorEslintConfig === "function",
  typeof eslintMod.checkLintEscapes === "function",
];
if (!checks.every(Boolean)) {
  throw new Error("ESM smoke check failed: missing expected exports.");
}
`;

function runStrict(label, args) {
  const result = spawnSync(process.execPath, args, {
    cwd: rootDir,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `${label} failed (exit ${String(result.status)}):\n${result.stderr}\n${result.stdout}`,
    );
  }
  if (result.stderr.trim().length > 0) {
    throw new Error(`${label} emitted warnings on stderr:\n${result.stderr}`);
  }
}

const zodFreeSubpaths = [
  "@bitsentry/connector-sdk/runtime",
  "@bitsentry/connector-sdk/http",
  "@bitsentry/connector-sdk/oauth",
  "@bitsentry/connector-sdk/parsers",
];

const zodFreeScript = `
for (const subpath of ${JSON.stringify(zodFreeSubpaths)}) {
  require(subpath);
}
const loaded = Object.keys(require.cache);
const forbidden = loaded.filter(
  (file) =>
    file.includes("/zod/") ||
    file.includes("\\\\zod\\\\") ||
    file.endsWith("/dist/index.js") ||
    file.endsWith("\\\\dist\\\\index.js"),
);
if (forbidden.length > 0) {
  throw new Error("Zero-zod subpaths unexpectedly loaded: " + forbidden.join(", "));
}
`;

runStrict("CJS zod-free subpath smoke", ["-e", zodFreeScript]);
runStrict("CJS export smoke", ["-e", cjsScript]);
runStrict("ESM export smoke", ["--input-type=module", "-e", esmScript]);
runStrict("CLI bin smoke", [
  path.join(rootDir, "dist", "bin", "check-lint-escapes.js"),
  rootDir,
]);

console.log("CJS, ESM, and CLI smoke checks passed with zero warnings.");
