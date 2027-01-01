import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

/**
 * Flat ESLint configuration.
 *
 * Replaces the deprecated `next lint` command: `next lint` is removed in Next 16 and
 * otherwise prompts interactively when no config exists, which breaks CI.
 *
 * Run with `npm run lint` after `npm i -D eslint eslint-config-next @eslint/eslintrc`.
 */
const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "src/prisma/generated/**",
      "coverage/**",
      "next-env.d.ts",
    ],
  },
  {
    rules: {
      // The clinical PDF and CSV builders intentionally assemble plain strings.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];

export default eslintConfig;
