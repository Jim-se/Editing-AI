
import React, { useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { VideoTask, VideoClip, VideoTaskSettings, Project, SubtitleStyle, PipelineSteps } from '../types';
import { VIDEO_TYPES, PACES, PREMADE_SUBTITLE_STYLES, SUBTITLE_ANIMATIONS, FONTS } from '../constants';

interface CreateProjectProps {
  onComplete: (project: Project) => void;
  onCancel: () => void;
}

const DEFAULT_SUBTITLE_Y_POSITION = 0.85;
const MIN_SUBTITLE_Y_POSITION = 0.35;
const MAX_SUBTITLE_Y_POSITION = 0.95;
const DEFAULT_SHADOW_COLOR = '#000000';
const DEFAULT_GLOW_COLOR = '#FFFFFF';
const MAX_SHADOW_OFFSET = 6;
const MAX_SHADOW_BLUR = 20;
const MAX_GLOW_BLUR = 24;
const MIN_SUBTITLE_PREVIEW_CHUNK_MS = 420;
const MAX_SUBTITLE_PREVIEW_CHUNK_MS = 780;

const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  id: 'default_subtitle_style',
  name: 'Modern Clean',
  font: 'Impact',
  inAnimation: 'pop_in',
  outAnimation: 'none',
  color: '#FFFFFF',
  stroke: '3px #000000',
  shadow: '2px 2px 6px rgba(0,0,0,0.8)',
  wordsPerLine: 3,
  fontSize: 42,
  widthLimit: 0.85,
  lines: 2,
  glow: 'none',
  shadowColor: DEFAULT_SHADOW_COLOR,
  shadowX: 2,
  shadowY: 2,
  shadowBlur: 6,
  glowColor: DEFAULT_GLOW_COLOR,
  glowBlur: 0,
  font_size: 42,
  word_limit: 3,
  width_limit: 0.85,
  text_color: '#FFFFFF',
  active_word_color: '#FFFFFF',
  start_animation: 'pop_in',
  end_animation: 'none',
  yPosition: DEFAULT_SUBTITLE_Y_POSITION,
};

const SUPPORTED_SUBTITLE_FONT_VALUES = new Set(FONTS.map(font => font.value));

const resolveSupportedSubtitleFont = (value: string | undefined) => (
  value && SUPPORTED_SUBTITLE_FONT_VALUES.has(value)
    ? value
    : DEFAULT_SUBTITLE_STYLE.font
);

const getSubtitlePreviewChunkDuration = (durationMs: number, wordCount: number) => {
  const baseDuration = Number.isFinite(durationMs) && durationMs > 0
    ? durationMs * 0.5
    : wordCount * 220;

  return Math.max(
    MIN_SUBTITLE_PREVIEW_CHUNK_MS,
    Math.min(MAX_SUBTITLE_PREVIEW_CHUNK_MS, Math.round(baseDuration))
  );
};

const clampSubtitleYPosition = (value: number) => {
  if (!Number.isFinite(value)) {
    return DEFAULT_SUBTITLE_Y_POSITION;
  }

  return Math.min(MAX_SUBTITLE_Y_POSITION, Math.max(MIN_SUBTITLE_Y_POSITION, value));
};

const clampEffectStrength = (value: number) => {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round(value)));
};

const normalizeHexColor = (value: string | undefined, fallback: string) => {
  if (!value) {
    return fallback;
  }

  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }

  if (/^#[0-9a-f]{8}$/i.test(trimmed)) {
    return trimmed.slice(0, 7).toUpperCase();
  }

  if (/^#[0-9a-f]{4}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }

  return fallback;
};

const colorToHex = (value: string | undefined, fallback: string) => {
  if (!value) {
    return fallback;
  }

  const trimmed = value.trim();
  const normalizedHex = normalizeHexColor(trimmed, '');
  if (normalizedHex) {
    return normalizedHex;
  }

  const rgbMatch = trimmed.match(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+\s*)?\)/i);
  if (rgbMatch) {
    const [, r, g, b] = rgbMatch;
    const channels = [r, g, b].map(channel => {
      const numeric = Math.max(0, Math.min(255, parseInt(channel, 10)));
      return numeric.toString(16).padStart(2, '0');
    });
    return `#${channels.join('')}`.toUpperCase();
  }

  const namedColors: Record<string, string> = {
    black: '#000000',
    white: '#FFFFFF',
    red: '#FF0000',
    green: '#008000',
    blue: '#0000FF',
    yellow: '#FFFF00',
    orange: '#FFA500',
    purple: '#800080',
    gray: '#808080',
    grey: '#808080',
  };

  return namedColors[trimmed.toLowerCase()] ?? fallback;
};

const hexToRgb = (hex: string) => {
  const normalized = normalizeHexColor(hex, '');
  if (!normalized) {
    return null;
  }

  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
};

const buildRgbaColor = (hex: string, alpha: number) => {
  const rgb = hexToRgb(hex) ?? hexToRgb(DEFAULT_SHADOW_COLOR);
  if (!rgb) {
    return `rgba(0,0,0,${alpha.toFixed(2)})`;
  }

  const clampedAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${clampedAlpha.toFixed(2)})`;
};

const splitEffectParts = (value: string | undefined) => {
  if (!value || value === 'none') {
    return { lengths: [] as number[], colorToken: undefined as string | undefined };
  }

  const colorMatch = value.match(/(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*$/);
  const colorToken = colorMatch?.[1];
  const lengthsPart = colorMatch ? value.slice(0, colorMatch.index).trim() : value.trim();
  const lengths = lengthsPart
    .split(/\s+/)
    .map(token => token.trim())
    .filter(Boolean)
    .map(token => {
      if (!/^-?\d*\.?\d+(px)?$/i.test(token)) {
        return null;
      }
      return parseFloat(token);
    })
    .filter((entry): entry is number => Number.isFinite(entry));

  return { lengths, colorToken };
};

const getShadowMetrics = (strength: number) => {
  const normalized = clampEffectStrength(strength) / 100;
  if (normalized === 0) {
    return { offsetX: 0, offsetY: 0, blur: 0, alpha: 0 };
  }

  return {
    offsetX: Math.round(normalized * MAX_SHADOW_OFFSET),
    offsetY: Math.round(normalized * MAX_SHADOW_OFFSET),
    blur: Math.max(1, Math.round(normalized * MAX_SHADOW_BLUR)),
    alpha: Math.min(0.95, 0.35 + normalized * 0.55),
  };
};

const getGlowMetrics = (strength: number) => {
  const normalized = clampEffectStrength(strength) / 100;
  if (normalized === 0) {
    return { blur: 0, alpha: 0 };
  }

  return {
    blur: Math.max(1, Math.round(normalized * MAX_GLOW_BLUR)),
    alpha: Math.min(0.85, 0.18 + normalized * 0.62),
  };
};

const parseShadowSettings = (value: string | undefined, fallbackColor = DEFAULT_SHADOW_COLOR) => {
  const normalizedFallback = normalizeHexColor(fallbackColor, DEFAULT_SHADOW_COLOR);
  if (!value || value === 'none') {
    return { strength: 0, color: normalizedFallback, offsetX: 0, offsetY: 0, blur: 0 };
  }

  const { lengths, colorToken } = splitEffectParts(value);
  const offsetX = lengths[0] ?? 0;
  const offsetY = lengths[1] ?? 0;
  const blur = lengths[2] ?? 0;
  const offsetStrength = Math.max(Math.abs(offsetX), Math.abs(offsetY)) / MAX_SHADOW_OFFSET * 100;
  const blurStrength = blur / MAX_SHADOW_BLUR * 100;

  return {
    strength: clampEffectStrength(Math.max(offsetStrength, blurStrength)),
    color: colorToHex(colorToken, normalizedFallback),
    offsetX,
    offsetY,
    blur,
  };
};

const parseGlowSettings = (value: string | undefined, fallbackColor = DEFAULT_GLOW_COLOR) => {
  const normalizedFallback = normalizeHexColor(fallbackColor, DEFAULT_GLOW_COLOR);
  if (!value || value === 'none') {
    return { strength: 0, color: normalizedFallback, blur: 0 };
  }

  const { lengths, colorToken } = splitEffectParts(value);
  const blur = lengths[2] ?? lengths[lengths.length - 1] ?? 0;

  return {
    strength: clampEffectStrength((blur / MAX_GLOW_BLUR) * 100),
    color: colorToHex(colorToken, normalizedFallback),
    blur,
  };
};

const buildShadowEffect = (strength: number, color: string) => {
  const clampedStrength = clampEffectStrength(strength);
  if (clampedStrength === 0) {
    return 'none';
  }

  const normalizedColor = normalizeHexColor(color, DEFAULT_SHADOW_COLOR);
  const { offsetX, offsetY, blur, alpha } = getShadowMetrics(clampedStrength);
  return `${offsetX}px ${offsetY}px ${blur}px ${buildRgbaColor(normalizedColor, alpha)}`;
};

const buildGlowEffect = (strength: number, color: string) => {
  const clampedStrength = clampEffectStrength(strength);
  if (clampedStrength === 0) {
    return 'none';
  }

  const normalizedColor = normalizeHexColor(color, DEFAULT_GLOW_COLOR);
  const { blur, alpha } = getGlowMetrics(clampedStrength);
  return `0 0 ${blur}px ${buildRgbaColor(normalizedColor, alpha)}`;
};

const normalizeSubtitleStyle = (style?: Partial<SubtitleStyle> | null): SubtitleStyle => {
  const candidate = style ?? {};
  const font = resolveSupportedSubtitleFont(
    typeof candidate.font === 'string'
      ? candidate.font
      : typeof (candidate as any).fontFamily === 'string'
        ? (candidate as any).fontFamily
        : undefined
  );
  const fontSize = candidate.fontSize ?? candidate.font_size ?? DEFAULT_SUBTITLE_STYLE.fontSize ?? 42;
  const wordsPerLine = candidate.wordsPerLine ?? candidate.word_limit ?? DEFAULT_SUBTITLE_STYLE.wordsPerLine;
  const widthLimit = candidate.widthLimit ?? candidate.width_limit ?? DEFAULT_SUBTITLE_STYLE.widthLimit ?? 0.85;
  const inAnimation = candidate.inAnimation ?? candidate.start_animation ?? DEFAULT_SUBTITLE_STYLE.inAnimation;
  const outAnimation = candidate.outAnimation ?? candidate.end_animation ?? DEFAULT_SUBTITLE_STYLE.outAnimation;
  const color = candidate.color ?? candidate.text_color ?? DEFAULT_SUBTITLE_STYLE.color;

  return {
    ...DEFAULT_SUBTITLE_STYLE,
    ...candidate,
    font,
    fontSize,
    wordsPerLine,
    widthLimit,
    color,
    inAnimation,
    outAnimation,
    font_size: candidate.font_size ?? fontSize,
    word_limit: candidate.word_limit ?? wordsPerLine,
    width_limit: candidate.width_limit ?? widthLimit,
    text_color: candidate.text_color ?? color,
    active_word_color: candidate.active_word_color ?? candidate.text_color ?? color,
    start_animation: candidate.start_animation ?? inAnimation,
    end_animation: candidate.end_animation ?? outAnimation,
    yPosition: clampSubtitleYPosition(
      candidate.yPosition ?? (candidate as any).y_position ?? DEFAULT_SUBTITLE_Y_POSITION
    ),
  };
};

export const CreateProject: React.FC<CreateProjectProps> = ({ onComplete, onCancel }) => {
  const [projectName, setProjectName] = useState('');
  const [tasks, setTasks] = useState<VideoTask[]>([]);
  const [activeTaskIndex, setActiveTaskIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scriptInputRef = useRef<HTMLInputElement>(null);
  const [savedTemplates, setSavedTemplates] = useState<SubtitleStyle[]>([]);
  const [hoveredStyle, setHoveredStyle] = useState<SubtitleStyle | null>(null);
  const [hoverPos, setHoverPos] = useState<{ top: number; left: number; side: 'right' | 'left' } | null>(null);

  React.useEffect(() => {
    fetch('http://localhost:5000/subtitle-templates')
      .then(r => r.json())
      .then((data: any[]) => {
        const mapped = data.map((t: any) => normalizeSubtitleStyle({
          id: t.id ?? t.name,
          name: t.name,
          font: t.font ?? t.fontFamily ?? 'Inter',
          fontSize: t.font_size ?? t.fontSize ?? 42,
          inAnimation: t.start_animation ?? t.inAnimation ?? 'pop_in',
          outAnimation: t.end_animation ?? t.outAnimation ?? 'none',
          color: t.text_color ?? t.color ?? '#FFFFFF',
          stroke: t.stroke ?? 'none',
          shadow: t.shadow ?? 'none',
          wordsPerLine: t.word_limit ?? t.wordsPerLine ?? 3,
          widthLimit: t.width_limit ?? t.widthLimit,
          lines: t.lines ?? 2,
          glow: t.glow ?? 'none',
          // keep raw backend fields for when we send to batch_process
          font_size: t.font_size,
          word_limit: t.word_limit,
          width_limit: t.width_limit,
          start_animation: t.start_animation,
          end_animation: t.end_animation,
          text_color: t.text_color ?? t.color ?? '#FFFFFF',
          active_word_color: t.active_word_color ?? t.text_color ?? '#FFFFFF',
          yPosition: t.y_position ?? t.yPosition ?? DEFAULT_SUBTITLE_Y_POSITION,
        }));
        setSavedTemplates(mapped);
      })
      .catch(() => {
        // Fallback to localStorage for offline dev
        const saved = localStorage.getItem('subtitle_templates');
        if (saved) {
          try {
            const templates = JSON.parse(saved).map((t: any) => normalizeSubtitleStyle({
              ...t,
              font: t.fontFamily ?? t.font,
              inAnimation: t.startAnimation ?? t.inAnimation,
              outAnimation: t.endAnimation ?? t.outAnimation,
              stroke: t.strokeWidth > 0 ? `${t.strokeWidth}px ${t.strokeColor}` : 'none',
              shadow: `${t.shadowX}px ${t.shadowY}px ${t.shadowBlur}px ${t.shadowColor}`,
              yPosition: t.yPosition ?? t.y_position ?? DEFAULT_SUBTITLE_Y_POSITION,
            }));
            setSavedTemplates(templates);
          } catch {}
        }
      });
  }, []);

  const addNewTask = () => {
    const newTask: VideoTask = {
      id: Math.random().toString(36).substr(2, 9),
      clips: [],
      settings: {
        videoType: 'talking_head',
        pace: 'medium',
        bRoll: true,
        humorLevel: 30,
        instructions: '',
        script: '',
        tone: 'professional',
        subtitles: {
          enabled: true,
          styleId: 'custom',
          customStyle: { ...DEFAULT_SUBTITLE_STYLE, id: 'custom', name: 'Custom Style', isCustom: true }
        },
        pipelineSteps: {
          transcribe: true,
          classify: true,
          autoEdit: true,
          addSubtitles: true,
        },
        language: 'en'
      },
      status: 'draft',
      progress: 0
    };
    setTasks([...tasks, newTask]);
    setActiveTaskIndex(tasks.length);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (activeTaskIndex === null || !e.target.files) return;
    
    const files = Array.from(e.target.files) as File[];
    const currentClips = tasks[activeTaskIndex].clips;
    
    const availableSlots = 10 - currentClips.length;
    if (availableSlots <= 0) return;

    const newClips: VideoClip[] = files.slice(0, availableSlots).map(file => ({
      id: Math.random().toString(36).substr(2, 9),
      name: file.name,
      size: file.size,
      type: file.type,
      previewUrl: URL.createObjectURL(file)
    }));

    const updatedTasks = [...tasks];
    updatedTasks[activeTaskIndex].clips = [...currentClips, ...newClips];
    setTasks(updatedTasks);
  };

  const handleScriptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (activeTaskIndex === null || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      updateTaskSettings({ script: content });
    };
    reader.readAsText(file);
  };

  const updateTaskSettings = (settings: Partial<VideoTaskSettings>) => {
    if (activeTaskIndex === null) return;
    const updatedTasks = [...tasks];
    updatedTasks[activeTaskIndex].settings = { ...updatedTasks[activeTaskIndex].settings, ...settings };
    setTasks(updatedTasks);
  };

  const removeClip = (clipId: string) => {
    if (activeTaskIndex === null) return;
    const updatedTasks = [...tasks];
    updatedTasks[activeTaskIndex].clips = updatedTasks[activeTaskIndex].clips.filter(c => c.id !== clipId);
    setTasks(updatedTasks);
  };

  const removeTask = (index: number) => {
    const updatedTasks = tasks.filter((_, i) => i !== index);
    setTasks(updatedTasks);
    if (activeTaskIndex === index) {
      setActiveTaskIndex(null);
    } else if (activeTaskIndex !== null && activeTaskIndex > index) {
      setActiveTaskIndex(activeTaskIndex - 1);
    }
  };

  const handleLaunch = () => {
    if (!projectName || tasks.length === 0) return;

    // Call the backend server to start processing
    fetch('http://localhost:5000/launch-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        project_name: projectName,
        tasks: tasks.map(t => ({
          id: t.id,
          settings: t.settings,
        }))
      })
    }).catch(err => console.error("Failed to launch batch on server:", err));

    const newProject: Project = {
      id: Math.random().toString(36).substr(2, 9),
      name: projectName,
      createdAt: new Date().toISOString(),
      tasks: tasks.map(t => ({ ...t, status: 'processing' })),
      thumbnail: tasks[0].clips[0]?.previewUrl || `https://picsum.photos/seed/${projectName}/400/225`,
      status: 'processing'
    };

    onComplete(newProject);
  };

  const activeTask = activeTaskIndex !== null ? tasks[activeTaskIndex] : null;
  const activeSubtitleStyle = normalizeSubtitleStyle(activeTask?.settings.subtitles.customStyle);

  return (
    <div className="space-y-8 animate-in slide-in-from-bottom-4 duration-500 pb-20">
      <header className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-6">
        <div className="flex items-center gap-4">
          <button onClick={onCancel} className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <input 
              type="text" 
              placeholder="New Batch Name..."
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="bg-transparent border-none text-2xl font-bold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-0 placeholder-zinc-300 dark:placeholder-zinc-700 w-full"
            />
            <p className="text-sm text-zinc-500">Orchestrate multiple video edits at once</p>
          </div>
        </div>
        <button 
          disabled={tasks.length === 0 || !projectName}
          onClick={handleLaunch}
          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-xl font-bold transition-all shadow-lg shadow-indigo-600/30 active:scale-95"
        >
          Launch Batch
        </button>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Task List (Left) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Videos in Batch</h2>
            <button 
              onClick={addNewTask}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 flex items-center gap-1 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add Video
            </button>
          </div>
          
          <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-2">
            {tasks.length === 0 ? (
              <div className="p-8 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl text-center bg-white dark:bg-zinc-900/30">
                <p className="text-sm text-zinc-400">Your batch is empty.</p>
              </div>
            ) : (
              tasks.map((task, idx) => (
                <div 
                  key={task.id}
                  onClick={() => setActiveTaskIndex(idx)}
                  className={`group p-4 rounded-2xl border cursor-pointer transition-all ${
                    activeTaskIndex === idx 
                      ? 'bg-white dark:bg-zinc-900 border-indigo-600 dark:border-indigo-500/50 shadow-md ring-4 ring-indigo-600/5' 
                      : 'bg-zinc-100/50 dark:bg-zinc-900/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm ${
                        activeTaskIndex === idx ? 'bg-indigo-600 text-white' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                      }`}>
                        {idx + 1}
                      </div>
                      <div>
                        <p className={`text-sm font-bold ${activeTaskIndex === idx ? 'text-zinc-900 dark:text-zinc-100' : 'text-zinc-500 dark:text-zinc-400'}`}>
                          Video {idx + 1}
                        </p>
                        <p className="text-[10px] font-medium text-zinc-400 uppercase tracking-tighter">
                          {task.clips.length} / 10 clips
                        </p>
                      </div>
                    </div>
                    <button 
                      onClick={(e) => { e.stopPropagation(); removeTask(idx); }}
                      className="opacity-0 group-hover:opacity-100 p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-all text-zinc-400 hover:text-red-600"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Task Editor (Right) */}
        <div className="lg:col-span-8">
          {activeTaskIndex !== null ? (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 lg:p-10 space-y-10 animate-in fade-in slide-in-from-right-4 shadow-sm">
              {/* Clip Upload Section */}
              <section className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Clips for Video {activeTaskIndex + 1}</h3>
                  <div className="flex items-center gap-3">
                     <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">{tasks[activeTaskIndex].clips.length} of 10</span>
                     {tasks[activeTaskIndex].clips.length < 10 && (
                        <button 
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 rounded-lg text-xs font-bold hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                        >
                          Add Files
                        </button>
                     )}
                  </div>
                </div>
                
                <input type="file" multiple accept="video/*" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />

                {tasks[activeTaskIndex].clips.length === 0 ? (
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl p-16 text-center hover:border-indigo-600/40 hover:bg-indigo-50/20 dark:hover:bg-indigo-900/10 cursor-pointer transition-all group"
                  >
                    <div className="w-16 h-16 bg-zinc-100 dark:bg-zinc-800 rounded-full flex items-center justify-center mx-auto mb-5 group-hover:scale-110 group-hover:bg-indigo-600 group-hover:text-white transition-all text-zinc-400">
                      <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                    </div>
                    <p className="text-zinc-900 dark:text-zinc-100 font-bold text-lg">Drag & Drop Raw Footage</p>
                    <p className="text-sm text-zinc-500 mt-2">Maximum 10 clips per video task.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                    {tasks[activeTaskIndex].clips.map(clip => (
                      <div key={clip.id} className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-sm">
                        <img src={clip.previewUrl} alt={clip.name} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all duration-500" />
                        <button 
                          onClick={() => removeClip(clip.id)}
                          className="absolute top-2 right-2 p-1.5 bg-black/40 backdrop-blur-md rounded-lg text-white hover:bg-red-600 transition-colors opacity-0 group-hover:opacity-100"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ))}
                    {tasks[activeTaskIndex].clips.length < 10 && (
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="aspect-square border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-zinc-400 hover:text-indigo-600 hover:border-indigo-600/40 transition-all gap-2"
                      >
                        <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                      </button>
                    )}
                  </div>
                )}
              </section>

              {/* Advanced Settings */}
              <section className="space-y-8 pt-8 border-t border-zinc-100 dark:border-zinc-800">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                  {/* Video Type Selection */}
                  <div className="space-y-4">
                    <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Video Type</label>
                    <div className="grid grid-cols-1 gap-2">
                      {VIDEO_TYPES.map(t => (
                        <button
                          key={t.value}
                          onClick={() => updateTaskSettings({ videoType: t.value as any })}
                          className={`w-full flex flex-col items-start p-4 rounded-2xl border text-left transition-all ${
                            tasks[activeTaskIndex].settings.videoType === t.value 
                              ? 'bg-indigo-600 border-indigo-600 shadow-lg shadow-indigo-600/20 text-white' 
                              : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          <span className="text-sm font-bold">{t.label}</span>
                          <span className={`text-[10px] ${tasks[activeTaskIndex].settings.videoType === t.value ? 'text-indigo-100' : 'text-zinc-500'}`}>{t.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Pace Selection */}
                  <div className="space-y-4">
                    <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Editing Pace</label>
                    <div className="grid grid-cols-1 gap-2">
                      {PACES.map(p => (
                        <button
                          key={p.value}
                          onClick={() => updateTaskSettings({ pace: p.value as any })}
                          className={`w-full flex flex-col items-start p-4 rounded-2xl border text-left transition-all ${
                            tasks[activeTaskIndex].settings.pace === p.value 
                              ? 'bg-indigo-600 border-indigo-600 shadow-lg shadow-indigo-600/20 text-white' 
                              : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          <span className="text-sm font-bold">{p.label}</span>
                          <span className={`text-[10px] ${tasks[activeTaskIndex].settings.pace === p.value ? 'text-indigo-100' : 'text-zinc-500'}`}>{p.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                  {/* B-Roll Toggle */}
                  <div className="space-y-4">
                    <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">B-Roll Footage</label>
                    <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      <div>
                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">AI B-Roll Insertion</p>
                        <p className="text-[10px] text-zinc-500">Enable automatic secondary footage overlays</p>
                      </div>
                      <button 
                        onClick={() => updateTaskSettings({ bRoll: !tasks[activeTaskIndex].settings.bRoll })}
                        className={`w-12 h-6 rounded-full transition-all relative ${tasks[activeTaskIndex].settings.bRoll ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                      >
                        <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${tasks[activeTaskIndex].settings.bRoll ? 'translate-x-7' : 'translate-x-1'}`} />
                      </button>
                    </div>
                  </div>

                  {/* Humor Slider */}
                  <div className="space-y-4">
                    <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Humor Level</label>
                    <div className="p-4 bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-zinc-500">Serious</span>
                        <span className="text-[10px] font-bold text-indigo-500">Hilarious</span>
                      </div>
                      <input 
                        type="range" 
                        min="0" max="100" 
                        value={tasks[activeTaskIndex].settings.humorLevel}
                        onChange={(e) => updateTaskSettings({ humorLevel: parseInt(e.target.value) })}
                        className="w-full h-2 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                      <p className="text-center text-[10px] font-bold text-zinc-400">{tasks[activeTaskIndex].settings.humorLevel}% Intensity</p>
                    </div>
                  </div>
                </div>

                {/* Pipeline Steps Selection */}
                <div className="space-y-6 pt-8 border-t border-zinc-100 dark:border-zinc-800">
                  <div>
                    <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Processing Steps</h3>
                    <p className="text-sm text-zinc-500">Select which automated tasks to perform for this video</p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { id: 'transcribe', label: 'Transcribe', icon: 'M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z' },
                      { id: 'classify', label: 'Classify', icon: 'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z' },
                      { id: 'autoEdit', label: 'Auto-Edit', icon: 'M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z' },
                      { id: 'addSubtitles', label: 'Subtitles', icon: 'M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z' },
                    ].map((step) => (
                      <button
                        key={step.id}
                        onClick={() => {
                          const currentSteps = tasks[activeTaskIndex].settings.pipelineSteps;
                          updateTaskSettings({
                            pipelineSteps: { ...currentSteps, [step.id]: !currentSteps[step.id as keyof PipelineSteps] }
                          });
                        }}
                        className={`flex flex-col items-center justify-center p-4 rounded-2xl border transition-all gap-3 ${
                          tasks[activeTaskIndex].settings.pipelineSteps[step.id as keyof PipelineSteps]
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg'
                            : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 text-zinc-500'
                        }`}
                      >
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={step.icon} />
                        </svg>
                        <span className="text-xs font-bold">{step.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subtitle Configuration */}
                <div className="space-y-6 pt-8 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Subtitles</h3>
                      <p className="text-sm text-zinc-500">Add automatic captions to your video</p>
                    </div>
                    <div className="flex items-center gap-4">
                      {/* Language Selection */}
                      <div className="flex items-center gap-2 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
                        {(['en', 'el', 'auto'] as const).map((lang) => (
                          <button
                            key={lang}
                            onClick={() => updateTaskSettings({ language: lang })}
                            className={`px-3 py-1 text-[10px] font-black uppercase rounded-lg transition-all ${
                              tasks[activeTaskIndex].settings.language === lang
                                ? 'bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-400 shadow-sm'
                                : 'text-zinc-400 hover:text-zinc-600'
                            }`}
                          >
                            {lang}
                          </button>
                        ))}
                      </div>
                      <button 
                        onClick={() => updateTaskSettings({ 
                          subtitles: { ...tasks[activeTaskIndex].settings.subtitles, enabled: !tasks[activeTaskIndex].settings.subtitles.enabled } 
                        })}
                        className={`w-12 h-6 rounded-full transition-all relative ${tasks[activeTaskIndex].settings.subtitles.enabled ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'}`}
                      >
                        <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${tasks[activeTaskIndex].settings.subtitles.enabled ? 'translate-x-7' : 'translate-x-1'}`} />
                      </button>
                    </div>
                  </div>

                  {tasks[activeTaskIndex].settings.subtitles.enabled && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-top-4">
                      {/* Style Selection */}
                      <div className="space-y-4">
                        <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">1. Choose Style</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {/* Style Selection - Hover Previews with Jumping Words over real video */}
                          {[...PREMADE_SUBTITLE_STYLES, ...savedTemplates].map(style => (
                            <button
                              key={style.id}
                              onMouseEnter={(e) => {
                                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                const spaceRight = window.innerWidth - rect.right;
                                setHoveredStyle(style);
                                setHoverPos({
                                  top: rect.top + rect.height / 2,
                                  left: spaceRight > 220 ? rect.right + 12 : rect.left - 12,
                                  side: spaceRight > 220 ? 'right' : 'left',
                                });
                              }}
                              onMouseLeave={() => { setHoveredStyle(null); setHoverPos(null); }}
                              onClick={() => updateTaskSettings({ 
                                subtitles: {
                                  ...tasks[activeTaskIndex].settings.subtitles,
                                  styleId: style.id,
                                  customStyle: normalizeSubtitleStyle(style)
                                }
                              })}
                              className={`p-4 rounded-2xl border text-left transition-all relative ${
                                tasks[activeTaskIndex].settings.subtitles.styleId === style.id 
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-600/20' 
                                  : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                              }`}
                            >
                              <p className="text-sm font-bold">{style.name}</p>
                              <p className={`text-[10px] mt-1 ${tasks[activeTaskIndex].settings.subtitles.styleId === style.id ? 'text-indigo-100' : 'text-zinc-500'}`}>
                                {style.font} • {style.start_animation || style.inAnimation || 'none'}
                              </p>
                            </button>
                          ))}
                          <button
                            onClick={() => {
                              const currentCustom = normalizeSubtitleStyle(tasks[activeTaskIndex].settings.subtitles.customStyle);
                              updateTaskSettings({ 
                                subtitles: { 
                                  ...tasks[activeTaskIndex].settings.subtitles, 
                                  styleId: 'custom',
                                  customStyle: normalizeSubtitleStyle({ ...currentCustom, id: 'custom', name: 'Custom Style', isCustom: true })
                                } 
                              });
                            }}
                            className={`p-4 rounded-2xl border text-left transition-all ${
                              tasks[activeTaskIndex].settings.subtitles.styleId === 'custom' 
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-600/20' 
                                : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                            }`}
                          >
                            <p className="text-sm font-bold">Custom Style</p>
                            <p className={`text-[10px] mt-1 ${tasks[activeTaskIndex].settings.subtitles.styleId === 'custom' ? 'text-indigo-100' : 'text-zinc-500'}`}>
                              Design your own
                            </p>
                          </button>
                        </div>

                        {/* Floating subtitle preview portal — escapes all overflow:hidden containers */}
                        {hoveredStyle && hoverPos && ReactDOM.createPortal(
                          <div
                            style={{
                              position: 'fixed',
                              top: hoverPos.top,
                              ...(hoverPos.side === 'right'
                                ? { left: hoverPos.left }
                                : { right: window.innerWidth - hoverPos.left }),
                              transform: 'translateY(-50%)',
                              zIndex: 9999,
                              pointerEvents: 'none',
                            }}
                            className="animate-in fade-in zoom-in-95 duration-150"
                          >
                            <div style={{ width: 130, borderRadius: 12, overflow: 'hidden', boxShadow: '0 8px 40px rgba(0,0,0,0.7)', border: '2px solid rgba(99,102,241,0.6)' }}>
                              <SubtitleJumpingPreview
                                style={hoveredStyle}
                                language={tasks[activeTaskIndex].settings.language}
                                wordsPerLine={hoveredStyle.wordsPerLine}
                                clipUrl={tasks[activeTaskIndex].clips.length > 0 ? tasks[activeTaskIndex].clips[0].previewUrl : undefined}
                                forcePortraitFrame
                              />
                            </div>
                            {/* Style name badge */}
                            <div style={{ textAlign: 'center', marginTop: 6, fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.7)', letterSpacing: 0.5 }}>
                              {hoveredStyle.name}
                            </div>
                          </div>,
                          document.body
                        )}
                      </div>

                      {/* Height Selection */}
                      <div className="space-y-4">
                        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
                          <div>
                            <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">2. Set Subtitle Height</label>
                            <p className="text-sm text-zinc-500 mt-1">
                              Click or drag the mock subtitles inside the frame to place them exactly where the final video should render them.
                            </p>
                          </div>
                          <div className="inline-flex items-center gap-2 self-start md:self-auto rounded-full bg-indigo-50 dark:bg-indigo-500/10 px-4 py-2 text-xs font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-300">
                            <span>{Math.round((activeSubtitleStyle.yPosition ?? DEFAULT_SUBTITLE_Y_POSITION) * 100)}%</span>
                            <span className="text-indigo-300 dark:text-indigo-500">height</span>
                          </div>
                        </div>

                        <SubtitleHeightSelector
                          style={activeSubtitleStyle}
                          language={tasks[activeTaskIndex].settings.language}
                          clipUrl={tasks[activeTaskIndex].clips[0]?.previewUrl}
                          value={activeSubtitleStyle.yPosition ?? DEFAULT_SUBTITLE_Y_POSITION}
                          onChange={(yPosition) => updateTaskSettings({
                            subtitles: {
                              ...tasks[activeTaskIndex].settings.subtitles,
                              customStyle: normalizeSubtitleStyle({
                                ...activeSubtitleStyle,
                                yPosition,
                              })
                            }
                          })}
                        />
                      </div>

                      {/* Custom Style Editor */}
                      {tasks[activeTaskIndex].settings.subtitles.styleId === 'custom' && (() => {
                        const cs = activeSubtitleStyle;
                        const upd = (patch: Record<string, any>) => {
                          updateTaskSettings({
                            subtitles: {
                              ...tasks[activeTaskIndex].settings.subtitles,
                              customStyle: normalizeSubtitleStyle({ ...cs, id: 'custom', name: 'Custom Style', isCustom: true, ...patch })
                            }
                          });
                        };
                        // Parse stroke
                        const strokeStr: string = cs.stroke ?? '3px #000000';
                        const strokeParts = strokeStr !== 'none' ? strokeStr.split(' ') : ['0px', '#000000'];
                        const strokeWidth = parseInt(strokeParts[0]) || 0;
                        const strokeColor = strokeParts[1] ?? '#000000';
                        const shadowSettings = parseShadowSettings(cs.shadow, cs.shadowColor ?? DEFAULT_SHADOW_COLOR);
                        const glowSettings = parseGlowSettings(cs.glow, cs.glowColor ?? DEFAULT_GLOW_COLOR);
                        const setShadowEffect = (strength: number, color: string) => {
                          const nextStrength = clampEffectStrength(strength);
                          const normalizedColor = normalizeHexColor(color, DEFAULT_SHADOW_COLOR);
                          const metrics = getShadowMetrics(nextStrength);
                          upd({
                            shadow: buildShadowEffect(nextStrength, normalizedColor),
                            shadowColor: normalizedColor,
                            shadowX: metrics.offsetX,
                            shadowY: metrics.offsetY,
                            shadowBlur: metrics.blur,
                          });
                        };
                        const setGlowEffect = (strength: number, color: string) => {
                          const nextStrength = clampEffectStrength(strength);
                          const normalizedColor = normalizeHexColor(color, DEFAULT_GLOW_COLOR);
                          const metrics = getGlowMetrics(nextStrength);
                          upd({
                            glow: buildGlowEffect(nextStrength, normalizedColor),
                            glowColor: normalizedColor,
                            glowBlur: metrics.blur,
                          });
                        };

                        return (
                          <div className="p-6 bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-[24px] space-y-6 animate-in zoom-in-95 duration-200">
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-5">

                              {/* Font */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Font</label>
                                <select value={cs.font ?? 'Impact'} onChange={e => upd({ font: e.target.value })}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600">
                                  {FONTS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}
                                </select>
                                <p className="text-[10px] text-zinc-500">Only fonts verified by the renderer are listed here.</p>
                              </div>

                              {/* Text color */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Text Color</label>
                                <div className="flex items-center gap-3">
                                  <input type="color" value={cs.text_color ?? '#FFFFFF'}
                                    onChange={e => upd({ text_color: e.target.value })}
                                    className="w-10 h-10 rounded-lg border-none cursor-pointer bg-transparent" />
                                  <span className="text-xs font-mono text-zinc-500 uppercase">{cs.text_color ?? '#FFFFFF'}</span>
                                </div>
                              </div>

                              {/* Active word highlight color */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Word Highlight</label>
                                <div className="flex items-center gap-3">
                                  <input type="color" value={cs.active_word_color ?? '#FFD400'}
                                    onChange={e => upd({ active_word_color: e.target.value })}
                                    className="w-10 h-10 rounded-lg border-none cursor-pointer bg-transparent" />
                                  <span className="text-xs font-mono text-zinc-500 uppercase">{cs.active_word_color ?? '#FFD400'}</span>
                                </div>
                              </div>

                              {/* Font size */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Font Size <span className="text-indigo-500">{cs.font_size ?? 42}px</span></label>
                                <input type="range" min={16} max={120} value={cs.font_size ?? 42}
                                  onChange={e => upd({ font_size: parseInt(e.target.value) })}
                                  className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                              </div>

                              {/* Words / chunk */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Words / Chunk</label>
                                <input type="number" min={1} max={10} value={cs.word_limit ?? 3}
                                  onChange={e => upd({ word_limit: parseInt(e.target.value) || 1 })}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600" />
                              </div>

                              {/* Max lines */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Max Lines</label>
                                <input type="number" min={1} max={4} value={cs.lines ?? 2}
                                  onChange={e => upd({ lines: parseInt(e.target.value) || 1 })}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600" />
                              </div>

                              {/* Width limit */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Width <span className="text-indigo-500">{Math.round((cs.width_limit ?? 0.85) * 100)}%</span></label>
                                <input type="range" min={40} max={100} value={Math.round((cs.width_limit ?? 0.85) * 100)}
                                  onChange={e => upd({ width_limit: parseInt(e.target.value) / 100 })}
                                  className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                              </div>

                              {/* Shadow */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Shadow <span className="text-indigo-500">{shadowSettings.strength}%</span></label>
                                <div className="flex items-center gap-3">
                                  <input type="color" value={shadowSettings.color}
                                    onChange={e => setShadowEffect(shadowSettings.strength, e.target.value)}
                                    className="w-10 h-10 rounded-lg border-none cursor-pointer bg-transparent" />
                                  <span className="text-xs font-mono text-zinc-500 uppercase">{shadowSettings.color}</span>
                                </div>
                                <input type="range" min={0} max={100} value={shadowSettings.strength}
                                  onChange={e => setShadowEffect(parseInt(e.target.value), shadowSettings.color)}
                                  className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                              </div>

                              {/* Stroke */}
                              <div className="space-y-2 col-span-2 md:col-span-1">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Stroke</label>
                                <div className="flex gap-2 items-center">
                                  <input type="color" value={strokeColor}
                                    onChange={e => upd({ stroke: strokeWidth > 0 ? `${strokeWidth}px ${e.target.value}` : 'none' })}
                                    className="w-9 h-9 rounded bg-transparent border-none cursor-pointer" />
                                  <input type="range" min={0} max={10} value={strokeWidth}
                                    onChange={e => {
                                      const w = parseInt(e.target.value);
                                      upd({ stroke: w === 0 ? 'none' : `${w}px ${strokeColor}` });
                                    }}
                                    className="flex-1 accent-indigo-600" />
                                  <span className="text-xs text-zinc-400 w-6">{strokeWidth}px</span>
                                </div>
                              </div>

                              {/* Glow */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Glow <span className="text-indigo-500">{glowSettings.strength}%</span></label>
                                <div className="flex items-center gap-3">
                                  <input type="color" value={glowSettings.color}
                                    onChange={e => setGlowEffect(glowSettings.strength, e.target.value)}
                                    className="w-10 h-10 rounded-lg border-none cursor-pointer bg-transparent" />
                                  <span className="text-xs font-mono text-zinc-500 uppercase">{glowSettings.color}</span>
                                </div>
                                <input type="range" min={0} max={100} value={glowSettings.strength}
                                  onChange={e => setGlowEffect(parseInt(e.target.value), glowSettings.color)}
                                  className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                              </div>

                              {/* Start animation */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">In Animation</label>
                                <select value={cs.start_animation ?? 'pop_in'} onChange={e => upd({ start_animation: e.target.value })}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600">
                                  {[['none','None'],['pop_in','Pop In'],['fade_in','Fade In'],['zoom_in','Zoom In'],['slide_left','Slide Left'],['slide_right','Slide Right']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                                </select>
                              </div>

                              {/* End animation */}
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Out Animation</label>
                                <select value={cs.end_animation ?? 'none'} onChange={e => upd({ end_animation: e.target.value })}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600">
                                  {[['none','None'],['fade_out','Fade Out'],['zoom_out','Zoom Out']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                                </select>
                              </div>
                            </div>

                            {/* Preview */}
                            <div className="mt-4 p-6 bg-zinc-900 rounded-2xl border border-zinc-800 flex items-center justify-center min-h-[150px] relative overflow-hidden group/preview">
                              <div className="absolute inset-0 opacity-40 group-hover/preview:opacity-60 transition-opacity"
                                style={{
                                  backgroundImage: `url(${tasks[activeTaskIndex].clips.length > 0
                                    ? tasks[activeTaskIndex].clips[0].previewUrl
                                    : 'https://picsum.photos/seed/preview/800/400'})`,
                                  backgroundSize: 'cover', backgroundPosition: 'center'
                                }} />
                              <div className="absolute inset-0 bg-black/40" />
                              <SubtitleJumpingPreview
                                style={activeSubtitleStyle}
                                language={tasks[activeTaskIndex].settings.language}
                                isLarge
                                showSubtitleBounds
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Script Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Video Script</label>
                    <button 
                      onClick={() => scriptInputRef.current?.click()}
                      className="text-[10px] font-bold text-indigo-500 hover:text-indigo-400 transition-colors flex items-center gap-1"
                    >
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                      Upload .txt / .docx
                    </button>
                    <input type="file" accept=".txt,.doc,.docx" className="hidden" ref={scriptInputRef} onChange={handleScriptUpload} />
                  </div>
                  <textarea 
                    placeholder="Paste your script here... The AI will use this to synchronize cuts and generate captions."
                    value={tasks[activeTaskIndex].settings.script}
                    onChange={(e) => updateTaskSettings({ script: e.target.value })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 text-zinc-900 dark:text-zinc-100 placeholder-zinc-300 dark:placeholder-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-all min-h-[160px] resize-none font-mono text-sm"
                  />
                </div>

                <div className="space-y-4 pt-4">
                  <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Additional Instructions</label>
                  <textarea 
                    placeholder="Describe specific moments to highlight or visual styles..."
                    value={tasks[activeTaskIndex].settings.instructions}
                    onChange={(e) => updateTaskSettings({ instructions: e.target.value })}
                    className="w-full bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 text-zinc-900 dark:text-zinc-100 placeholder-zinc-300 dark:placeholder-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 transition-all min-h-[100px] resize-none"
                  />
                </div>
              </section>
            </div>
          ) : (
            <div className="h-full min-h-[500px] bg-white dark:bg-zinc-900/20 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-[32px] flex flex-col items-center justify-center p-12 text-center transition-all">
              <div className="w-24 h-24 bg-zinc-100 dark:bg-zinc-900 rounded-full flex items-center justify-center mb-8 shadow-inner">
                <svg className="w-10 h-10 text-zinc-300 dark:text-zinc-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Select a sequence to configure</h3>
              <p className="max-w-md mt-4 text-zinc-500 font-medium">Add videos to your batch on the left, then define their creative direction.</p>
              <button 
                onClick={addNewTask}
                className="mt-10 bg-indigo-600 hover:bg-indigo-500 text-white px-8 py-3 rounded-2xl font-bold transition-all shadow-xl shadow-indigo-600/30 active:scale-95"
              >
                Add Your First Video Task
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@700&family=Roboto:wght@700&display=swap');
        
        @keyframes pop_in {
          0% { transform: scale(0.6) translateY(20px); opacity: 0; }
          70% { transform: scale(1.1) translateY(-2px); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes fade_in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes zoom_in {
          from { transform: scale(0.82); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        @keyframes slide_left {
          from { transform: translateX(50px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slide_right {
          from { transform: translateX(-50px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
};

// --- Helper Component for Timestamp-based Jumping Subtitles ---

interface SubtitleJumpingPreviewProps {
  style: SubtitleStyle | undefined;
  language: 'en' | 'el' | 'auto';
  isLarge?: boolean;
  wordsPerLine?: number;
  /** Object URL of a video clip to use as live background */
  clipUrl?: string;
  forcePortraitFrame?: boolean;
  yPosition?: number;
  showSubtitleBounds?: boolean;
}

interface SubtitleHeightSelectorProps {
  style: SubtitleStyle;
  language: 'en' | 'el' | 'auto';
  clipUrl?: string;
  value: number;
  onChange: (value: number) => void;
}

const SubtitleHeightSelector: React.FC<SubtitleHeightSelectorProps> = ({ style, language, clipUrl, value, onChange }) => {
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const updateFromClientY = React.useCallback((clientY: number) => {
    if (!frameRef.current) {
      return;
    }

    const rect = frameRef.current.getBoundingClientRect();
    const nextValue = clampSubtitleYPosition((clientY - rect.top) / rect.height);
    onChange(Number(nextValue.toFixed(3)));
  }, [onChange]);

  React.useEffect(() => {
    if (!isDragging) {
      return;
    }

    const handleMove = (event: PointerEvent) => updateFromClientY(event.clientY);
    const handleUp = () => setIsDragging(false);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);

    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [isDragging, updateFromClientY]);

  const clampedValue = clampSubtitleYPosition(value);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,280px)_1fr] gap-6 items-start">
      <div
        ref={frameRef}
        className="relative mx-auto w-full max-w-[280px]"
      >
        <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] border border-zinc-200 dark:border-zinc-800 shadow-2xl shadow-black/10 bg-zinc-950">
          <SubtitleJumpingPreview
            style={style}
            language={language}
            clipUrl={clipUrl}
            forcePortraitFrame
            yPosition={clampedValue}
            showSubtitleBounds
          />

          <button
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              setIsDragging(true);
              updateFromClientY(event.clientY);
            }}
            className={`absolute inset-0 touch-none ${isDragging ? 'cursor-grabbing' : 'cursor-ns-resize'}`}
            aria-label="Set subtitle height"
          />

          <div
            className="pointer-events-none absolute left-4 right-4 border-t border-dashed border-indigo-300/80"
            style={{ top: `${clampedValue * 100}%` }}
          />
          <div
            className="pointer-events-none absolute right-3 h-3 w-3 rounded-full border-2 border-white bg-indigo-500 shadow-lg shadow-indigo-900/50"
            style={{ top: `${clampedValue * 100}%`, transform: 'translateY(-50%)' }}
          />
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-[24px] border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Live subtitle placement</p>
            <span className="text-xs font-black uppercase tracking-widest text-indigo-500">
              {Math.round(clampedValue * 100)}% from top
            </span>
          </div>

          <p className="text-sm text-zinc-500">
            The guide line is the same anchor line used during export, so the final render follows this exact height.
          </p>

          <input
            type="range"
            min={MIN_SUBTITLE_Y_POSITION * 100}
            max={MAX_SUBTITLE_Y_POSITION * 100}
            value={Math.round(clampedValue * 100)}
            onChange={(event) => onChange(clampSubtitleYPosition(parseInt(event.target.value, 10) / 100))}
            className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-600"
          />

          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onChange(clampSubtitleYPosition(clampedValue - 0.02))}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-600 dark:text-zinc-300 transition-colors hover:border-indigo-400 hover:text-indigo-600"
            >
              Higher
            </button>
            <button
              type="button"
              onClick={() => onChange(DEFAULT_SUBTITLE_Y_POSITION)}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-600 dark:text-zinc-300 transition-colors hover:border-indigo-400 hover:text-indigo-600"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => onChange(clampSubtitleYPosition(clampedValue + 0.02))}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-600 dark:text-zinc-300 transition-colors hover:border-indigo-400 hover:text-indigo-600"
            >
              Lower
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const SubtitleJumpingPreview: React.FC<SubtitleJumpingPreviewProps> = ({ style, language, isLarge, wordsPerLine, clipUrl, forcePortraitFrame, yPosition, showSubtitleBounds }) => {
  const [currentChunkIndex, setCurrentChunkIndex] = React.useState(0);
  const [isVisible, setIsVisible] = React.useState(false);
  const [visibleWordCount, setVisibleWordCount] = React.useState<number | null>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const measureRef = React.useRef<HTMLDivElement>(null);
  const chunkAdvanceTimeoutRef = React.useRef<number | null>(null);
  const measureFrameRef = React.useRef<number | null>(null);
  const revealFrameRef = React.useRef<number | null>(null);
  const pendingRevealRef = React.useRef(true);
  const resolvedStyle = normalizeSubtitleStyle(style);
  const resolvedYPosition = clampSubtitleYPosition(yPosition ?? resolvedStyle.yPosition ?? DEFAULT_SUBTITLE_Y_POSITION);

  const mockData = {
    en: [
      { word: "The", d: 300 }, { word: "quick", d: 400 }, { word: "brown", d: 300 }, 
      { word: "fox", d: 400 }, { word: "jumps", d: 500 }, { word: "over", d: 300 }, 
      { word: "the", d: 200 }, { word: "lazy", d: 400 }, { word: "dog", d: 500 }
    ],
    el: [
      { word: "Η", d: 300 }, { word: "γρήγορη", d: 600 }, { word: "καφέ", d: 400 }, 
      { word: "αλεπού", d: 600 }, { word: "πηδάει", d: 600 }, { word: "πάνω", d: 400 }, 
      { word: "από", d: 400 }, { word: "τον", d: 300 }, { word: "τεμπέλικο", d: 700 }, { word: "σκύλο", d: 600 }
    ]
  };

  const currentLang = language === 'auto' ? 'en' : language;
  const words = mockData[currentLang as keyof typeof mockData] || mockData.en;
  const limit = wordsPerLine || resolvedStyle.word_limit || resolvedStyle.wordsPerLine || 3;

  const chunks: { text: string; duration: number }[] = [];
  for (let i = 0; i < words.length; i += limit) {
    const slice = words.slice(i, i + limit);
    chunks.push({
      text: slice.map((w: { word: string; d: number }) => w.word).join(' '),
      duration: slice.reduce((acc: number, w: { word: string; d: number }) => acc + w.d, 0)
    });
  }

  const safeChunkIndex = chunks.length === 0 ? 0 : currentChunkIndex % chunks.length;
  const activeChunk = chunks[safeChunkIndex];
  const baseFontSize = resolvedStyle.font_size ?? resolvedStyle.fontSize ?? 42;
  const previewScale = isLarge ? 0.55 : 0.34;
  const previewFontSize = Math.max(isLarge ? 18 : 10, Math.round(baseFontSize * previewScale));
  const subtitleWidth = Math.round((resolvedStyle.width_limit ?? resolvedStyle.widthLimit ?? 0.85) * 100);
  const lineLimit = Math.max(1, resolvedStyle.lines ?? 2);
  const activeWords = activeChunk?.text.split(/\s+/).filter(Boolean) ?? [];
  const visibleWords = visibleWordCount === null ? activeWords : activeWords.slice(0, visibleWordCount);
  const subtitleBlockHeight = Math.round(previewFontSize * 1.2 * lineLimit) + 8;
  const previewChunkDuration = getSubtitlePreviewChunkDuration(activeChunk?.duration ?? 0, activeWords.length);

  React.useEffect(() => {
    if (!activeChunk) {
      return;
    }

    const timer = window.setTimeout(() => {
      setIsVisible(false);
      if (chunkAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(chunkAdvanceTimeoutRef.current);
      }

      chunkAdvanceTimeoutRef.current = window.setTimeout(() => {
        pendingRevealRef.current = true;
        setCurrentChunkIndex(prev => (prev + 1) % chunks.length);
      }, 50);
    }, previewChunkDuration);

    return () => {
      window.clearTimeout(timer);
      if (chunkAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(chunkAdvanceTimeoutRef.current);
        chunkAdvanceTimeoutRef.current = null;
      }
    };
  }, [activeChunk, chunks.length, previewChunkDuration]);

  React.useEffect(() => {
    if (chunks.length > 0 && currentChunkIndex >= chunks.length) {
      pendingRevealRef.current = true;
      setIsVisible(false);
      setCurrentChunkIndex(0);
    }
  }, [chunks.length, currentChunkIndex]);

  React.useEffect(() => {
    pendingRevealRef.current = true;
    setIsVisible(false);
    setCurrentChunkIndex(0);
  }, [limit, language]);

  React.useEffect(() => {
    const container = measureRef.current;
    if (!container) {
      return;
    }

    if (measureFrameRef.current !== null) {
      window.cancelAnimationFrame(measureFrameRef.current);
    }
    if (revealFrameRef.current !== null) {
      window.cancelAnimationFrame(revealFrameRef.current);
    }

    measureFrameRef.current = window.requestAnimationFrame(() => {
      const wordNodes = Array.from(container.querySelectorAll('[data-preview-word="true"]')) as HTMLSpanElement[];
      if (wordNodes.length === 0) {
        setVisibleWordCount(0);
        return;
      }

      let allowedWordCount = wordNodes.length;
      let seenLines = 1;
      let currentTop = wordNodes[0].offsetTop;

      for (let i = 1; i < wordNodes.length; i++) {
        const wordTop = wordNodes[i].offsetTop;
        if (Math.abs(wordTop - currentTop) > 2) {
          seenLines += 1;
          currentTop = wordTop;
        }

        if (seenLines > lineLimit) {
          allowedWordCount = i;
          break;
        }
      }

      setVisibleWordCount(prev => (prev === allowedWordCount ? prev : allowedWordCount));

      if (pendingRevealRef.current) {
        pendingRevealRef.current = false;
        revealFrameRef.current = window.requestAnimationFrame(() => {
          setIsVisible(true);
        });
      }
    });

    return () => {
      if (measureFrameRef.current !== null) {
        window.cancelAnimationFrame(measureFrameRef.current);
        measureFrameRef.current = null;
      }
      if (revealFrameRef.current !== null) {
        window.cancelAnimationFrame(revealFrameRef.current);
        revealFrameRef.current = null;
      }
    };
  }, [
    activeChunk?.text,
    lineLimit,
    previewFontSize,
    subtitleWidth,
    resolvedStyle.font,
    resolvedStyle.stroke,
    resolvedStyle.strokeWidth,
    resolvedStyle.strokeColor,
    resolvedStyle.shadow,
    resolvedStyle.glow,
    isLarge,
  ]);

  // Auto-play the video when a clipUrl is provided
  React.useEffect(() => {
    if (videoRef.current && clipUrl) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
    }
  }, [clipUrl]);

  // Subtitle text element (shared between both render modes)
  const effectScale = baseFontSize > 0 ? previewFontSize / baseFontSize : 1;
  const scaleCssPxValues = (value: string | undefined, scale: number) => {
    if (!value || value === 'none') {
      return undefined;
    }

    const safeScale = Number.isFinite(scale) ? scale : 1;
    return value.replace(/(-?\d*\.?\d+)px/g, (_, num) => {
      const scaled = parseFloat(num) * safeScale;
      const normalized = Number.isFinite(scaled) ? scaled : parseFloat(num);
      const asText = normalized.toFixed(2).replace(/\.00$/, '');
      return `${asText}px`;
    });
  };

  const parseStroke = (stroke: string | undefined) => {
    if (!stroke || stroke === 'none') {
      return null;
    }

    const match = stroke.trim().match(/^(-?\d*\.?\d+)px(?:\s+(.+))?$/i);
    if (!match) {
      return null;
    }

    const width = parseFloat(match[1]);
    const color = (match[2] ?? '#000000').trim();

    if (!Number.isFinite(width)) {
      return null;
    }

    return { width, color };
  };

  const strokeFromString = parseStroke(resolvedStyle.stroke);
  const rawStrokeWidth = resolvedStyle.strokeWidth ?? strokeFromString?.width;
  const rawStrokeColor = resolvedStyle.strokeColor ?? strokeFromString?.color ?? '#000000';
  const scaledStrokeWidth = rawStrokeWidth && rawStrokeWidth > 0 ? rawStrokeWidth * effectScale : 0;

  const subtitleWordStyle: React.CSSProperties = {
    fontFamily: `"${resolvedStyle.font}", Impact, sans-serif`,
    color: resolvedStyle.text_color || resolvedStyle.color || '#FFFFFF',
    WebkitTextStroke: rawStrokeWidth === undefined
      ? (resolvedStyle.stroke !== 'none' ? resolvedStyle.stroke : undefined)
      : (scaledStrokeWidth > 0
        ? `${scaledStrokeWidth.toFixed(2).replace(/\.00$/, '')}px ${rawStrokeColor}`
        : undefined),
    paintOrder: 'stroke fill',
    textShadow: [
      scaleCssPxValues(resolvedStyle.shadow, effectScale),
      scaleCssPxValues(resolvedStyle.glow, effectScale),
    ].filter(Boolean).join(', ') || undefined,
    fontSize: `${previewFontSize}px`,
    lineHeight: 1.2,
    display: 'inline-block',
    flex: '0 0 auto',
    whiteSpace: 'nowrap',
  };

  const subtitleEl = (
    <div
      style={{
        animation: isVisible ? `${resolvedStyle.start_animation || resolvedStyle.inAnimation || 'pop_in'} 0.2s forwards` : 'none',
        opacity: isVisible ? 1 : 0,
        width: '100%',
        maxWidth: '100%',
        maxHeight: `${subtitleBlockHeight}px`,
        margin: 0,
        padding: '2px 6px',
        overflow: 'hidden',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        alignContent: 'flex-start',
        columnGap: `${Math.max(4, Math.round(previewFontSize * 0.14))}px`,
        rowGap: `${Math.max(1, Math.round(previewFontSize * 0.08))}px`,
        transformOrigin: 'center bottom',
        willChange: 'transform, opacity',
        backfaceVisibility: 'hidden',
      }}
      className="font-bold relative z-10 text-center transition-opacity duration-75"
    >
      {visibleWords.map((word, index) => (
        <span key={`${safeChunkIndex}-${word}-${index}`} style={subtitleWordStyle}>
          {word}
        </span>
      ))}
    </div>
  );

  const subtitleShell = (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: `${subtitleWidth}%`,
        maxWidth: `${subtitleWidth}%`,
        minHeight: `${subtitleBlockHeight}px`,
      }}
    >
      {showSubtitleBounds && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            border: '1px dashed rgba(165, 180, 252, 0.85)',
            borderRadius: 12,
            background: 'rgba(255,255,255,0.05)',
            boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.04)',
            pointerEvents: 'none',
          }}
        />
      )}
      <div
        ref={measureRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          maxWidth: '100%',
          padding: '2px 6px',
          overflow: 'visible',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          alignContent: 'flex-start',
          columnGap: `${Math.max(4, Math.round(previewFontSize * 0.14))}px`,
          rowGap: `${Math.max(1, Math.round(previewFontSize * 0.08))}px`,
          visibility: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {activeWords.map((word, index) => (
          <span
            key={`measure-${safeChunkIndex}-${word}-${index}`}
            data-preview-word="true"
            style={subtitleWordStyle}
          >
            {word}
          </span>
        ))}
      </div>
      {subtitleEl}
    </div>
  );

  // When we have a real clip → render a portrait (9:16) video preview
  if ((clipUrl || forcePortraitFrame) && !isLarge) {
    return (
      <div
        style={{ aspectRatio: '9/16', width: '100%', height: '100%', maxWidth: '100%', maxHeight: '100%', position: 'relative', overflow: 'hidden', borderRadius: 0 }}
        className="bg-black"
      >
        {clipUrl ? (
          <video
            ref={videoRef}
            src={clipUrl}
            muted
            loop
            playsInline
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: 'url(https://picsum.photos/seed/subtitle-height-preview/720/1280)',
              backgroundSize: 'cover',
              backgroundPosition: 'center'
            }}
          />
        )}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.68), rgba(0,0,0,0.18) 40%, rgba(0,0,0,0.08))' }} />
        <div style={{ position: 'absolute', top: `${resolvedYPosition * 100}%`, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'translateY(-100%)', padding: '0 8px' }}>
          {subtitleShell}
        </div>
        {/* Optional: tiny aspect-ratio label */}
        <div style={{ position: 'absolute', top: 4, right: 4, fontSize: 8, color: 'rgba(255,255,255,0.5)', letterSpacing: 1 }}>9:16</div>
      </div>
    );
  }

  // Default: plain dark background (no clip uploaded yet, or isLarge mode)
  return (
    <div className={`w-full h-full relative ${isLarge ? '' : 'bg-zinc-900'}`}>
      <div style={{ position: 'absolute', top: `${resolvedYPosition * 100}%`, left: 0, right: 0, display: 'flex', justifyContent: 'center', transform: 'translateY(-100%)', padding: isLarge ? '0 24px' : '0 8px' }}>
        {subtitleShell}
      </div>
    </div>
  );
};
