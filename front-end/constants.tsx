
import React from 'react';
import { SubtitleStyle } from './types';

export const VIDEO_TYPES = [
  { value: 'talking_head', label: 'Talking Head', desc: 'Direct to camera, educational or vlog style' },
  { value: 'skit', label: 'Skit / Story', desc: 'Narrative driven with multiple characters or scenes' },
];

export const PACES = [
  { value: 'slow', label: 'Slow', desc: 'Relaxed, thoughtful transitions' },
  { value: 'medium', label: 'Medium', desc: 'Standard narrative flow' },
  { value: 'fast', label: 'Fast', desc: 'High energy, punchy cuts' },
];

export const TONES = [
  { value: 'energetic', label: 'Energetic', desc: 'High energy, vibrant cuts' },
  { value: 'minimalist', label: 'Minimalist', desc: 'Clean, simple, elegant' },
  { value: 'dramatic', label: 'Dramatic', desc: 'Emotional, heavy grading' },
  { value: 'professional', label: 'Professional', desc: 'Clean, corporate, steady' },
  { value: 'cinematic', label: 'Cinematic', desc: 'Movie-like storytelling' },
];

export const SUBTITLE_ANIMATIONS = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'pop', label: 'Pop' },
  { value: 'slide_up', label: 'Slide Up' },
  { value: 'typewriter', label: 'Typewriter' },
];

export const FONTS = [
  { value: 'Inter', label: 'Inter' },
  { value: 'Impact', label: 'Impact' },
  { value: 'Roboto', label: 'Roboto' },
  { value: 'Arial', label: 'Arial' },
  { value: 'Georgia', label: 'Georgia' },
];

export const PREMADE_SUBTITLE_STYLES: SubtitleStyle[] = [];

export const MOCK_PROJECTS: any[] = [];
