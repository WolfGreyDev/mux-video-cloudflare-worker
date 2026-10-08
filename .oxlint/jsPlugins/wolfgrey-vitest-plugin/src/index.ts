import { eslintCompatPlugin } from "@oxlint/plugins";

import { globalMockCleanupRule } from "./rules/global-mock-cleanup.js";
import { noEmptyDescribeRule } from "./rules/no-empty-describe.js";
import { noInternalViMockRule } from "./rules/no-internal-vi-mock.js";
import { noRootLevelTestsRule } from "./rules/no-root-level-tests.js";
import { requireDescribePerFunctionRule } from "./rules/require-describe-per-function.js";
import { requireFunctionForDescribeRule } from "./rules/require-function-for-describe.js";
import { requireGellySourceFileRule } from "./rules/require-gelly-source-file.js";
import { requireRootDescribeMatchFileRule } from "./rules/require-root-describe-match-file.js";
import { requireSourceFileRule } from "./rules/require-source-file.js";
import { requireTestFileRule } from "./rules/require-test-file.js";

const plugin = eslintCompatPlugin({
  meta: {
    name: "strict-testing-plugin",
  },
  rules: {
    "require-test-file": requireTestFileRule,
    "require-describe-per-function": requireDescribePerFunctionRule,
    "require-describe-per-export": requireDescribePerFunctionRule,
    "require-source-file": requireSourceFileRule,
    "require-gelly-source-file": requireGellySourceFileRule,
    "require-root-describe-match-file": requireRootDescribeMatchFileRule,
    "no-root-level-tests": noRootLevelTestsRule,
    "no-empty-describe": noEmptyDescribeRule,
    "require-function-for-describe": requireFunctionForDescribeRule,
    "require-export-for-describe": requireFunctionForDescribeRule,
    "no-internal-vi-mock": noInternalViMockRule,
    "global-mock-cleanup": globalMockCleanupRule,
  },
});

export default plugin;
