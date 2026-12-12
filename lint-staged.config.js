// Runs on the files staged for each commit (see .husky/pre-commit).
export default {
  // Every staged file is scanned for keys, tokens and private keys.
  '*': ['secretlint --maskSecrets'],
  '*.{ts,tsx,js,mjs}': ['eslint --max-warnings 0', 'prettier --check'],
  '*.{json,md,yml,yaml,css,html}': ['prettier --check'],
};
