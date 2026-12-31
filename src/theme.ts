import { defineTheme } from '@astryxdesign/core/theme';

// Tema Snack Pro: acento naranja cálido, superficies crema y texto tinta.
// Se usa en modo claro (mode="light") para conservar el lenguaje del punto de venta.
export const snackTheme = defineTheme({
  name: 'snackpro',
  color: { accent: '#C2410C', neutralStyle: 'warm', contrast: 'standard' },
  typography: {
    scale: { base: 14, ratio: 1.2 },
    body: { family: 'Segoe UI', fallbacks: 'system-ui, -apple-system, sans-serif' },
    heading: { weight: 'bold', weights: { 1: 'bold', 2: 'bold', 3: 'bold' } },
    code: { family: 'Consolas', fallbacks: '"SF Mono", ui-monospace, monospace' },
  },
  radius: { base: 4, multiplier: 1.25 },
  motion: { tempo: 0.9, character: 'crisp' },
  tokens: {
    '--color-accent': ['#C2410C', '#C2410C'],
    '--color-on-accent': ['#FFFFFF', '#FFFFFF'],
    '--color-background-body': ['#F6F3EE', '#F6F3EE'],
    '--color-background-surface': ['#FFFFFF', '#FFFFFF'],
    '--color-background-card': ['#FFFFFF', '#FFFFFF'],
    '--color-background-muted': ['#F1ECE4', '#F1ECE4'],
    '--color-background-inverted': ['#1C1917', '#1C1917'],
    '--color-on-dark': ['#FFFFFF', '#FFFFFF'],
    '--color-text-primary': ['#1C1917', '#1C1917'],
    '--color-text-secondary': ['#6B625A', '#6B625A'],
    '--color-border': ['#E8E1D7', '#E8E1D7'],
    '--color-border-control': ['#B9AFA2', '#B9AFA2'],
    '--color-accent-muted': ['#FDEBE0', '#FDEBE0'],
    '--color-tint-hover': ['#FBF5EE', '#FBF5EE'],
    '--focus-outline-color': 'var(--color-accent)',
  },
});
