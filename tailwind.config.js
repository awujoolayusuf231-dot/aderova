/** Aderova Pulse design tokens (brand spec + Stitch structure). */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#101B35', 700: '#1A2850', 800: '#14214A' },
        cobalt: { DEFAULT: '#3158D5', hover: '#2545B8', subtle: '#EFF4FF', ring: '#B7C4FF' },
        cloud: '#F5F7FB',
        line: { DEFAULT: '#E5E9F0', strong: '#CBD5E1' },
        ink: '#182230',
        muted: '#667085',
        success: { DEFAULT: '#16A36A', subtle: '#ECFDF5' },
        teal: { DEFAULT: '#14A6A0', subtle: '#F0FDFA' },
        warning: { DEFAULT: '#D97706', subtle: '#FFFBEB' },
        danger: { DEFAULT: '#DC2626', subtle: '#FEF2F2' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { xl: '12px', '2xl': '16px' },
      boxShadow: {
        card: '0 1px 2px 0 rgba(16,27,53,0.05)',
        raised: '0 4px 6px -1px rgba(16,27,53,0.07), 0 2px 4px -2px rgba(16,27,53,0.05)',
        modal: '0 20px 25px -5px rgba(16,27,53,0.12), 0 8px 10px -6px rgba(16,27,53,0.06)',
      },
    },
  },
  plugins: [],
};
