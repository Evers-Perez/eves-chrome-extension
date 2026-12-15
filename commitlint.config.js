// Conventional Commits, with the scopes this repository uses.
// See CONTRIBUTING.md for what each scope covers.
export default {
  extends: ['@commitlint/config-conventional'],
  // Dependabot's bodies carry long release-note lines; its headers still
  // follow the rules through the prefixes in .github/dependabot.yml.
  ignores: [(message) => message.includes('Signed-off-by: dependabot[bot]')],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'test', 'refactor', 'perf', 'build', 'ci', 'chore', 'revert'],
    ],
    'scope-enum': [
      2,
      'always',
      [
        'panel',
        'options',
        'background',
        'content',
        'agent',
        'tools',
        'providers',
        'permissions',
        'storage',
        'mcp',
        'deps',
        'release',
      ],
    ],
  },
};
