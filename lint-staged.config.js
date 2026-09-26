export default {
  // ESLint for each config.
  "apps/web/**/*.{ts,tsx}": [
    "prettier --write",
    "pnpm --filter @dfund/web exec eslint --fix --no-warn-ignored",
  ],
  "{apps/backend,packages}/**/*.ts": ["prettier --write", "eslint --fix --no-warn-ignored"],
  "*.{js,json,css,html,yml,yaml}": "prettier --write --ignore-unknown",
  ".github/**/*.md": "prettier --write",
  "contracts/{src,test,script}/**/*.sol": () => "pnpm fmt:contracts",
};
