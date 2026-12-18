/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}', '../packages/shared-ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        deep: 'var(--deep)',
        pane: 'var(--pane-solid)',
        hair: 'var(--hair)',
        ink: 'var(--ink)',
        brand: {
          DEFAULT: 'var(--brand)',
          2: 'var(--brand-2)',
          hover: 'var(--brand-hover)',
        },
        amber: {
          signal: 'var(--amber)',
        },
        emerald: {
          signal: 'var(--emerald)',
        },
        cyan: {
          signal: 'var(--cyan)',
        },
        rose: {
          signal: 'var(--rose)',
        },
        surface: {
          1: 'var(--surface-1)',
          2: 'var(--surface-2)',
          3: 'var(--surface-3)',
        },
        border: 'var(--border)',
        text: {
          DEFAULT: 'var(--text)',
          muted: 'var(--text-muted)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          600: 'var(--primary)',
          700: 'var(--primary-hover)',
        },
        action: 'var(--action)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        error: 'var(--error)',
        muted: 'var(--muted)',
      },
      fontFamily: {
        sans: ['"Geist"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: { DEFAULT: '6px', lg: '6px', xl: '8px' },
      boxShadow: {
        card: 'none',
        glow: '0 0 0 1px var(--focus-ring)',
      },
    },
  },
  plugins: [],
};
