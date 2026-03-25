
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
  isCustom?: boolean;
}

export interface SubtitleSettings {
  enabled: boolean;
  styleId: string;
  customStyle?: SubtitleStyle;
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
