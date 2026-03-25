
import React, { useState, useEffect, useCallback } from 'react';
import { FONTS } from '../../constants';

// ── Types matching the backend subtitle_template.json schema ──────────────────
interface SubtitleTemplate {
  id: string;
  name: string;
  font: string;
  font_size: number;
  word_limit: number;
  width_limit: number;  // 0.0–1.0 ratio
  lines: number;
  stroke: string;       // "none" | "Npx #RRGGBB"
  shadow: string;       // "none" | CSS shadow string
  glow: string;         // "none" | CSS shadow string
  text_color: string;         // base word color e.g. "#FFFFFF"
  active_word_color: string;  // currently-spoken word color e.g. "#FFD400"
  start_animation: 'none' | 'pop_in' | 'fade_in' | 'zoom_in' | 'slide_left' | 'slide_right';
  end_animation: 'none' | 'fade_out' | 'zoom_out';
}

const SERVER = 'http://localhost:5000';
const MIN_SUBTITLE_PREVIEW_CHUNK_MS = 420;
const MAX_SUBTITLE_PREVIEW_CHUNK_MS = 780;

const SUPPORTED_FONT_VALUES = new Set(FONTS.map(font => font.value));

const sanitizeFont = (font: string | undefined) => (
  font && SUPPORTED_FONT_VALUES.has(font)
    ? font
    : DEFAULT_TEMPLATE.font
);

const getSubtitlePreviewChunkDuration = (wordCount: number) => Math.max(
  MIN_SUBTITLE_PREVIEW_CHUNK_MS,
  Math.min(MAX_SUBTITLE_PREVIEW_CHUNK_MS, wordCount * 220)
);

const DEFAULT_TEMPLATE: Omit<SubtitleTemplate, 'id' | 'name'> = {
  font: 'Impact',
  font_size: 42,
  word_limit: 3,
  width_limit: 0.85,
  lines: 2,
  stroke: '3px #000000',
  shadow: '2px 2px 6px rgba(0,0,0,0.8)',
  glow: 'none',
  text_color: '#FFFFFF',
  active_word_color: '#FFFFFF',   // same as text_color = no highlight by default
  start_animation: 'pop_in',
  end_animation: 'none',
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function parseStrokeWidth(stroke: string): number {
  if (!stroke || stroke === 'none') return 0;
  const m = stroke.match(/^(\d+)px/);
  return m ? parseInt(m[1]) : 0;
}
function parseStrokeColor(stroke: string): string {
  if (!stroke || stroke === 'none') return '#000000';
  const parts = stroke.split(' ');
  return parts[1] ?? '#000000';
}
function buildStroke(width: number, color: string): string {
  return width === 0 ? 'none' : `${width}px ${color}`;
}

// Build a preview CSS text-shadow from a CSS shadow string
function shadowPreviewStyle(shadow: string, glow: string): string {
  const parts: string[] = [];
  if (shadow && shadow !== 'none') parts.push(shadow);
  if (glow && glow !== 'none') parts.push(glow);
  return parts.join(', ');
}

// ── Component ─────────────────────────────────────────────────────────────────
export function SubtitleTemplateCreator() {
  const [templates, setTemplates] = useState<SubtitleTemplate[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');

  // Current editor state
  const [name, setName] = useState('New Template');
  const [t, setT] = useState<Omit<SubtitleTemplate, 'id' | 'name'>>(DEFAULT_TEMPLATE);

  // Stroke controls (split from the string)
  const [strokeWidth, setStrokeWidth] = useState(parseStrokeWidth(DEFAULT_TEMPLATE.stroke));
  const [strokeColor, setStrokeColor] = useState(parseStrokeColor(DEFAULT_TEMPLATE.stroke));

  // Shadow enable toggle
  const [shadowEnabled, setShadowEnabled] = useState(DEFAULT_TEMPLATE.shadow !== 'none');
  const [glowEnabled, setGlowEnabled] = useState(DEFAULT_TEMPLATE.glow !== 'none');

  // Preview
  const [previewText] = useState('the quick brown fox jumps');
  const [chunkIdx, setChunkIdx] = useState(0);
  const [chunkVisible, setChunkVisible] = useState(true);

  const words = previewText.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += t.word_limit) {
    chunks.push(words.slice(i, i + t.word_limit).join(' '));
  }

  // Chunk animation cycle
  useEffect(() => {
    if (chunks.length === 0) return;
    const dur = getSubtitlePreviewChunkDuration(chunks[chunkIdx].split(' ').length);
    const timer = setTimeout(() => {
      setChunkVisible(false);
      setTimeout(() => {
        setChunkIdx(p => (p + 1) % chunks.length);
        setChunkVisible(true);
      }, 100);
    }, dur);
    return () => clearTimeout(timer);
  }, [chunkIdx, chunks.length, t.word_limit]);

  useEffect(() => { setChunkIdx(0); setChunkVisible(true); }, [t.word_limit]);

  // Load templates from server on mount
  useEffect(() => {
    fetch(`${SERVER}/subtitle-templates`)
      .then(r => r.json())
      .then((data: Omit<SubtitleTemplate, 'id'>[]) => {
        // Assign client IDs if missing
        const loaded = data.map((tmpl, i) => ({
          ...tmpl,
          id: (tmpl as any).id ?? String(i),
        }));
        setTemplates(loaded);
      })
      .catch(() => setTemplates([]));
  }, []);

  // Keep stroke string in sync with split controls
  useEffect(() => {
    setT(prev => ({ ...prev, stroke: buildStroke(strokeWidth, strokeColor) }));
  }, [strokeWidth, strokeColor]);

  useEffect(() => {
    setT(prev => ({ ...prev, shadow: shadowEnabled ? '2px 2px 6px rgba(0,0,0,0.8)' : 'none' }));
  }, [shadowEnabled]);

  useEffect(() => {
    setT(prev => ({ ...prev, glow: glowEnabled ? '0 0 14px rgba(255,255,255,0.6)' : 'none' }));
  }, [glowEnabled]);

  // Load a template into the editor
  const loadTemplate = (tmpl: SubtitleTemplate) => {
    setActiveId(tmpl.id);
    setName(tmpl.name);
    // Ensure new color fields fall back sensibly for old saved templates
    const loaded = {
      ...tmpl,
      font: sanitizeFont(tmpl.font),
      text_color:        (tmpl as any).text_color        ?? '#FFFFFF',
      active_word_color: (tmpl as any).active_word_color ?? (tmpl as any).text_color ?? '#FFFFFF',
    };
    setT(loaded);
    setStrokeWidth(parseStrokeWidth(tmpl.stroke));
    setStrokeColor(parseStrokeColor(tmpl.stroke));
    setShadowEnabled(tmpl.shadow !== 'none');
    setGlowEnabled(tmpl.glow !== 'none');
    setDirty(false);
  };

  const newTemplate = () => {
    setActiveId(null);
    setName('New Template');
    setT({ ...DEFAULT_TEMPLATE });
    setStrokeWidth(parseStrokeWidth(DEFAULT_TEMPLATE.stroke));
    setStrokeColor(parseStrokeColor(DEFAULT_TEMPLATE.stroke));
    setShadowEnabled(DEFAULT_TEMPLATE.shadow !== 'none');
    setGlowEnabled(DEFAULT_TEMPLATE.glow !== 'none');
    setDirty(false);
  };

  const current = (): SubtitleTemplate => ({
    ...t,
    id: activeId ?? `tmpl_${Date.now()}`,
    name,
  });

  const saveAll = useCallback(async (list: SubtitleTemplate[]) => {
    setSaving(true);
    try {
      await fetch(`${SERVER}/subtitle-templates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(list),
      });
      setSaveFeedback('Saved ✓');
    } catch {
      setSaveFeedback('Save failed ✗');
    } finally {
      setSaving(false);
      setTimeout(() => setSaveFeedback(''), 2000);
    }
  }, []);

  const handleSave = async () => {
    const tmpl = current();
    let updated: SubtitleTemplate[];
    if (activeId && templates.find(t => t.id === activeId)) {
      updated = templates.map(t => t.id === activeId ? tmpl : t);
    } else {
      updated = [...templates, tmpl];
    }
    setTemplates(updated);
    setActiveId(tmpl.id);
    setDirty(false);
    await saveAll(updated);
  };

  const handleDelete = async (id: string) => {
    const updated = templates.filter(t => t.id !== id);
    setTemplates(updated);
    if (activeId === id) newTemplate();
    await saveAll(updated);
  };

  const handleExportJSON = () => {
    const tmpl = current();
    // Strip the id key for the backend-compatible export
    const { id, ...backendTmpl } = tmpl;
    const blob = new Blob([JSON.stringify(backendTmpl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/\s+/g, '_')}_subtitle_template.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Preview style ──
  const previewCSS: React.CSSProperties = {
    fontSize: `${t.font_size}px`,
    // Match backend fallback order (impacty default if font isn't available at export time).
    fontFamily: `"${t.font}", Impact, sans-serif`,
    color: (t as any).text_color ?? '#ffffff',
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: '1.2',
    maxWidth: `${Math.round(t.width_limit * 380)}px`,
    WebkitTextStroke: strokeWidth > 0 ? `${strokeWidth}px ${strokeColor}` : undefined,
    paintOrder: strokeWidth > 0 ? 'stroke fill' : undefined,
    textShadow: shadowPreviewStyle(
      shadowEnabled ? '2px 2px 6px rgba(0,0,0,0.8)' : '',
      glowEnabled ? '0 0 14px rgba(255,255,255,0.6)' : ''
    ) || undefined,
  } as any;

  const setField = <K extends keyof typeof t>(key: K, val: typeof t[K]) => {
    setT(prev => ({ ...prev, [key]: val }));
    setDirty(true);
  };

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-zinc-950 text-zinc-100 overflow-hidden">

      {/* ── LEFT: Saved Templates List ── */}
      <div className="w-full lg:w-56 bg-zinc-900 border-r border-zinc-800 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-widest text-zinc-500">Templates</span>
          <button
            onClick={newTemplate}
            className="text-xs bg-indigo-600 hover:bg-indigo-500 px-2 py-1 rounded-lg font-semibold transition-colors"
          >
            + New
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {templates.length === 0 && (
            <p className="text-xs text-zinc-600 text-center py-6 px-3">No saved templates yet. Create one and save it.</p>
          )}
          {templates.map(tmpl => (
            <div
              key={tmpl.id}
              onClick={() => loadTemplate(tmpl)}
              className={`group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition-colors text-sm ${
                activeId === tmpl.id
                  ? 'bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/30'
                  : 'hover:bg-zinc-800 text-zinc-300'
              }`}
            >
              <div className="min-w-0">
                <p className="font-medium truncate">{tmpl.name}</p>
                <p className="text-[10px] text-zinc-500 truncate">{tmpl.font} · {tmpl.word_limit}w · {tmpl.font_size}px</p>
              </div>
              <button
                onClick={e => { e.stopPropagation(); handleDelete(tmpl.id); }}
                className="opacity-0 group-hover:opacity-100 ml-1 text-zinc-500 hover:text-red-400 transition-all text-xs px-1"
              >✕</button>
            </div>
          ))}
        </div>
      </div>

      {/* ── MIDDLE: Controls ── */}
      <div className="w-full lg:w-80 bg-zinc-900 border-r border-zinc-800 flex flex-col overflow-y-auto p-5 gap-5"
        style={{ scrollbarWidth: 'thin' }}>

        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
            Subtitle Lab
          </h2>
          <div className="flex gap-2">
            <button
              onClick={handleExportJSON}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-semibold transition-colors"
              title="Export a subtitle_template.json for use in back-end scripts"
            >
              Export
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                dirty ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-zinc-700 text-zinc-400'
              }`}
            >
              {saving ? '...' : saveFeedback || 'Save'}
            </button>
          </div>
        </div>

        {/* Template name */}
        <section>
          <label className="label">Template Name</label>
          <input
            type="text"
            value={name}
            onChange={e => { setName(e.target.value); setDirty(true); }}
            className="input"
            placeholder="My Subtitles"
          />
        </section>

        {/* Typography */}
        <section>
          <h3 className="section-title">Typography</h3>
          <div className="space-y-3">
            <div>
              <label className="label">Font</label>
              <select value={t.font} onChange={e => setField('font', e.target.value)} className="input">
                {FONTS.map(font => <option key={font.value} value={font.value}>{font.label}</option>)}
              </select>
              <p className="label">Only export-safe fonts are shown.</p>
            </div>
            <SliderRow label="Font Size" value={t.font_size} min={12} max={120} unit="px"
              onChange={v => setField('font_size', v)} />
            {/* Colors */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Text Color</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={(t as any).text_color ?? '#FFFFFF'}
                    onChange={e => { setField('text_color' as any, e.target.value); setDirty(true); }}
                    className="w-9 h-9 rounded bg-transparent border-none cursor-pointer" />
                  <span className="text-xs font-mono text-zinc-400">{(t as any).text_color ?? '#FFFFFF'}</span>
                </div>
              </div>
              <div>
                <label className="label">Highlight Color</label>
                <div className="flex items-center gap-2">
                  <input type="color" value={(t as any).active_word_color ?? '#FFD400'}
                    onChange={e => { setField('active_word_color' as any, e.target.value); setDirty(true); }}
                    className="w-9 h-9 rounded bg-transparent border-none cursor-pointer" />
                  <span className="text-xs font-mono text-zinc-400">{(t as any).active_word_color ?? '#FFD400'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Layout */}
        <section>
          <h3 className="section-title">Layout</h3>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Words / Chunk</label>
                <input type="number" min={1} max={20} value={t.word_limit}
                  onChange={e => setField('word_limit', parseInt(e.target.value) || 1)}
                  className="input" />
              </div>
              <div>
                <label className="label">Max Lines</label>
                <input type="number" min={1} max={6} value={t.lines}
                  onChange={e => setField('lines', parseInt(e.target.value) || 1)}
                  className="input" />
              </div>
            </div>
            <SliderRow label="Width Limit" value={Math.round(t.width_limit * 100)} min={40} max={100} unit="%"
              onChange={v => setField('width_limit', v / 100)} />
          </div>
        </section>

        {/* Effects */}
        <section>
          <h3 className="section-title">Effects</h3>
          <div className="space-y-4">
            {/* Stroke */}
            <div>
              <label className="label">Stroke</label>
              <div className="flex gap-2 items-center">
                <input type="color" value={strokeColor}
                  onChange={e => { setStrokeColor(e.target.value); setDirty(true); }}
                  className="w-9 h-9 rounded bg-transparent border-none cursor-pointer" />
                <input type="range" min={0} max={10} value={strokeWidth}
                  onChange={e => { setStrokeWidth(parseInt(e.target.value)); setDirty(true); }}
                  className="flex-1 accent-indigo-500" />
                <span className="text-xs text-zinc-400 w-6">{strokeWidth}px</span>
              </div>
            </div>

            {/* Shadow */}
            <div className="flex items-center justify-between">
              <label className="label mb-0">Shadow</label>
              <Toggle enabled={shadowEnabled} onChange={v => { setShadowEnabled(v); setDirty(true); }} />
            </div>

            {/* Glow */}
            <div className="flex items-center justify-between">
              <label className="label mb-0">Glow</label>
              <Toggle enabled={glowEnabled} onChange={v => { setGlowEnabled(v); setDirty(true); }} />
            </div>
          </div>
        </section>

        {/* Animation */}
        <section>
          <h3 className="section-title">Animation</h3>
          <div className="space-y-3">
            <div>
              <label className="label">In</label>
              <select value={t.start_animation}
                onChange={e => setField('start_animation', e.target.value as any)} className="input">
                <option value="none">None</option>
                <option value="pop_in">Pop In</option>
                <option value="fade_in">Fade In</option>
                <option value="zoom_in">Zoom In</option>
                <option value="slide_left">Slide Left</option>
                <option value="slide_right">Slide Right</option>
              </select>
            </div>
            <div>
              <label className="label">Out</label>
              <select value={t.end_animation}
                onChange={e => setField('end_animation', e.target.value as any)} className="input">
                <option value="none">None</option>
                <option value="fade_out">Fade Out</option>
                <option value="zoom_out">Zoom Out</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* ── RIGHT: Preview ── */}
      <div className="flex-1 bg-zinc-950 relative flex flex-col items-center justify-center p-8 overflow-hidden">
        {/* 9:16 mock video */}
        <div className="h-full aspect-[9/16] bg-zinc-900 rounded-2xl shadow-2xl relative overflow-hidden ring-1 ring-zinc-800 flex items-end justify-center pb-16">
          {/* Fake social UI */}
          <div className="absolute right-3 bottom-24 flex flex-col gap-3 opacity-15 pointer-events-none">
            {[1,2,3].map(i => <div key={i} className="w-8 h-8 rounded-full bg-white" />)}
          </div>
          <div className="absolute bottom-5 left-4 right-14 h-8 bg-white/10 rounded-lg opacity-20 pointer-events-none" />

          {/* Subtitle */}
          {chunks.length > 0 && (
            <div
              key={`${chunkIdx}`}
              style={{
                ...previewCSS,
                WebkitLineClamp: t.lines,
                animation: chunkVisible
                  ? `${t.start_animation === 'none' ? 'fadeInSub' : t.start_animation} 0.25s ease forwards`
                  : 'none',
                opacity: chunkVisible ? 1 : 0,
                position: 'absolute',
                bottom: '14%',
                left: '50%',
                transform: 'translateX(-50%)',
                transformOrigin: 'center bottom',
                willChange: 'transform, opacity',
                backfaceVisibility: 'hidden',
              } as React.CSSProperties}
            >
              {chunks[chunkIdx]}
            </div>
          )}
        </div>

        {/* Info pill */}
        <div className="mt-4 flex gap-3 text-[10px] uppercase tracking-widest text-zinc-600">
          <span>{t.font}</span>
          <span>·</span>
          <span>{t.font_size}px</span>
          <span>·</span>
          <span>{t.word_limit} words</span>
          <span>·</span>
          <span>{Math.round(t.width_limit * 100)}% width</span>
        </div>

        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@700&family=Roboto:wght@700&display=swap');
          @keyframes pop_in {
            0% { transform: translateX(-50%) scale(0.6); opacity: 0; }
            70% { transform: translateX(-50%) scale(1.08); opacity: 1; }
            100% { transform: translateX(-50%) scale(1); opacity: 1; }
          }
          @keyframes fade_in {
            from { opacity: 0; transform: translateX(-50%); }
            to { opacity: 1; transform: translateX(-50%); }
          }
          @keyframes zoom_in {
            from { transform: translateX(-50%) scale(0.82); opacity: 0; }
            to { transform: translateX(-50%) scale(1); opacity: 1; }
          }
          @keyframes slide_left {
            from { transform: translateX(calc(-50% + 40px)); opacity: 0; }
            to { transform: translateX(-50%); opacity: 1; }
          }
          @keyframes slide_right {
            from { transform: translateX(calc(-50% - 40px)); opacity: 0; }
            to { transform: translateX(-50%); opacity: 1; }
          }
          @keyframes fadeInSub {
            from { opacity: 0; transform: translateX(-50%); }
            to { opacity: 1; transform: translateX(-50%); }
          }
          .label { display:block; font-size:0.75rem; color:#a1a1aa; margin-bottom:0.35rem; }
          .section-title { font-size:0.65rem; font-weight:700; text-transform:uppercase; letter-spacing:0.1em; color:#52525b; margin-bottom:0.75rem; }
          .input {
            width:100%;
            background:#27272a;
            border:1px solid #3f3f46;
            border-radius:0.5rem;
            padding:0.4rem 0.6rem;
            font-size:0.8rem;
            color:#f4f4f5;
            outline:none;
          }
          .input:focus { border-color:#6366f1; box-shadow: 0 0 0 2px rgba(99,102,241,0.2); }
        `}</style>
      </div>
    </div>
  );
}

// ── Small reusable components ─────────────────────────────────────────────────
function SliderRow({ label, value, min, max, unit, onChange }: {
  label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between mb-1">
        <span className="label mb-0">{label}</span>
        <span className="text-xs text-indigo-400">{value}{unit}</span>
      </div>
      <input type="range" min={min} max={max} value={value}
        onChange={e => onChange(parseInt(e.target.value))}
        className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-indigo-500" />
    </div>
  );
}

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!enabled)}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
        enabled ? 'bg-indigo-600' : 'bg-zinc-700'
      }`}
    >
      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${enabled ? 'translate-x-4' : 'translate-x-0'}`} />
    </button>
  );
}
