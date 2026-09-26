export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [
      2,
      "always",
      ["feat", "fix", "docs", "refactor", "test", "chore", "ci", "build", "perf", "revert"],
    ],
    "scope-enum": [2, "always", ["contracts", "backend", "web", "shared", "infra", "deps"]],
    "header-max-length": [2, "always", 72],
  },
};
