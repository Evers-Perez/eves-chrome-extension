// Conventional Commits, with the scopes this repository uses.
// See CONTRIBUTING.md for what each scope covers.
export default {
  extends: ['@commitlint/config-conventional'],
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
