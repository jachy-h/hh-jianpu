import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

const sharedControls = new Map([
  ['button', 'Button'], ['input', 'Input'], ['textarea', 'Textarea'],
  ['select', 'Select'], ['dialog', 'Modal'],
]);
const nativeInputs = new Set(['file', 'color', 'range', 'hidden', 'checkbox', 'radio']);

const reuseUi = {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: { reuse: '请用共享组件 {{component}} 替代 <{{tag}}>，详见 docs/ui-design-system.md。' },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const tag = node.name.name;
        const component = sharedControls.get(tag);
        if (!component) return;
        if (tag === 'input') {
          const type = node.attributes.find(attr => attr.name?.name === 'type')?.value;
          const literal = type?.type === 'JSXExpressionContainer' ? type.expression : type;
          if (nativeInputs.has(literal?.value)) return;
        }
        context.report({ node: node.name, messageId: 'reuse', data: { component, tag } });
      },
    };
  },
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/src/**/*.{tsx,jsx}'],
    ignores: [
      'apps/web/src/components/ui/**',
      'apps/web/src/m/ui/**',
      '**/*.{test,spec}.{tsx,jsx}',
      '**/__tests__/**',
    ],
    plugins: { hh: { rules: { 'reuse-ui': reuseUi } } },
    rules: { 'hh/reuse-ui': 'error' },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/score-view/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
);
