import { createConnectorEslintConfig } from "./dist/esm/eslint/index.js";

export default createConnectorEslintConfig({
  tsconfigRootDir: import.meta.dirname,
});
