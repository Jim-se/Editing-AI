
export type ProjectStatus = 'draft' | 'processing' | 'completed' | 'failed';

export interface VideoClip {
  id: string;
  name: string;
  size: number;
  type: string;
  previewUrl: string;
}

export interface SubtitleStyle {
  id: string;
  name: string;
  font: string;
  inAnimation: string;
  outAnimation: string;
  color: string;
  stroke: string;
  shadow: string;
  wordsPerLine: number;
  fontSize?: number;
  widthLimit?: number;
  lines?: number;
  glow?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowX?: number;
  shadowY?: number;
  shadowBlur?: number;
  glowColor?: string;
  glowBlur?: number;
  font_size?: number;
  word_limit?: number;
  width_limit?: number;
  text_color?: string;
  active_word_color?: string;
  start_animation?: string;
  end_animation?: string;
  yPosition?: number;
  casing?: string;
  isCustom?: boolean;
  language?: 'en' | 'el' | 'auto';
}

export interface SubtitleSettings {
  enabled: boolean;
  styleId: string;
  customStyle?: SubtitleStyle;
}

export interface PipelineSteps {
  transcribe: boolean;
  classify: boolean;
  autoEdit: boolean;
  addSubtitles: boolean;
}

export interface VideoTaskSettings {
  videoType: 'talking_head' | 'skit';
  pace: 'slow' | 'medium' | 'fast';
  bRoll: boolean;
  humorLevel: number;
  instructions: string;
  script: string;
  tone: string; // Kept for legacy compatibility
  subtitles: SubtitleSettings;
  pipelineSteps: PipelineSteps;
  language: 'en' | 'el' | 'auto';
}

export interface VideoTask {
  id: string;
  clips: VideoClip[];
  settings: VideoTaskSettings;
  status: ProjectStatus;
  progress: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  tasks: VideoTask[];
  thumbnail: string;
  status: ProjectStatus;
}
