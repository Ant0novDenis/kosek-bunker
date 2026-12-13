import type { ThemeInput } from '@shared/theme/palette'

export interface GalleryPalette {
  id: string
  input: ThemeInput
}

/** Готовые палитры: применяются как своя тема, дальше их можно подправить. */
export const GALLERY: GalleryPalette[] = [
  { id: 'orange', input: { bg: '#121212', accent: '#ff7a00', surface: '#1d1d1d', text: '#f2f2f2' } },
  { id: 'rust', input: { bg: '#1b1512', accent: '#d9693a', surface: '#261d18', text: '#f1e6dc' } },
  { id: 'wasteland', input: { bg: '#e9dcc3', accent: '#8a4b1f', surface: '#f6ecda', text: '#2b2116' } },
  { id: 'radiation', input: { bg: '#0f1a12', accent: '#8fe04a', surface: '#16261a', text: '#e4f2dc' } },
  { id: 'ocean', input: { bg: '#0d1b2a', accent: '#4cc3e6', surface: '#132a3e', text: '#e2eef6' } },
  { id: 'midnight', input: { bg: '#0b0d17', accent: '#8a7dff', surface: '#151829', text: '#e6e6f5' } },
  { id: 'neon', input: { bg: '#0a0a12', accent: '#ff3fa4', surface: '#151524', text: '#f2eefc' } },
  { id: 'amber', input: { bg: '#1c1608', accent: '#f0b429', surface: '#2a210d', text: '#f7ecd2' } },
  { id: 'coffee', input: { bg: '#2a1f1a', accent: '#c9905c', surface: '#352821', text: '#f1e4d6' } },
  { id: 'sakura', input: { bg: '#fff4f6', accent: '#c2185b', surface: '#ffffff', text: '#3a1f2a' } },
  { id: 'lavender', input: { bg: '#f3f0fa', accent: '#6a4fc2', surface: '#ffffff', text: '#231d33' } },
  { id: 'moss', input: { bg: '#e8eee2', accent: '#3f6b35', surface: '#f6f9f2', text: '#1e2a1b' } },
  { id: 'steel', input: { bg: '#e6e9ed', accent: '#2f5d8a', surface: '#f7f9fb', text: '#1a2230' } },
]
