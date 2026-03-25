
import React, { useState, useRef } from 'react';
import { VideoTask, VideoClip, VideoTaskSettings, Project, SubtitleStyle } from '../types';
import { VIDEO_TYPES, PACES, PREMADE_SUBTITLE_STYLES, SUBTITLE_ANIMATIONS, FONTS } from '../constants';

interface CreateProjectProps {
  onComplete: (project: Project) => void;
  onCancel: () => void;
}

export const CreateProject: React.FC<CreateProjectProps> = ({ onComplete, onCancel }) => {
  const [projectName, setProjectName] = useState('');
  const [tasks, setTasks] = useState<VideoTask[]>([]);
  const [activeTaskIndex, setActiveTaskIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scriptInputRef = useRef<HTMLInputElement>(null);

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
          styleId: 'modern_clean'
        }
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

                {/* Subtitle Configuration */}
                <div className="space-y-6 pt-8 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Subtitles</h3>
                      <p className="text-sm text-zinc-500">Add automatic captions to your video</p>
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

                  {tasks[activeTaskIndex].settings.subtitles.enabled && (
                    <div className="space-y-8 animate-in fade-in slide-in-from-top-4">
                      {/* Style Selection */}
                      <div className="space-y-4">
                        <label className="text-xs font-black text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">Choose Style</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          {PREMADE_SUBTITLE_STYLES.map(style => (
                            <button
                              key={style.id}
                              onClick={() => updateTaskSettings({ 
                                subtitles: { ...tasks[activeTaskIndex].settings.subtitles, styleId: style.id } 
                              })}
                              className={`p-4 rounded-2xl border text-left transition-all ${
                                tasks[activeTaskIndex].settings.subtitles.styleId === style.id 
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-600/20' 
                                  : 'bg-zinc-50 dark:bg-zinc-950/50 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                              }`}
                            >
                              <p className="text-sm font-bold">{style.name}</p>
                              <p className={`text-[10px] mt-1 ${tasks[activeTaskIndex].settings.subtitles.styleId === style.id ? 'text-indigo-100' : 'text-zinc-500'}`}>
                                {style.font} • {style.inAnimation}
                              </p>
                            </button>
                          ))}
                          <button
                            onClick={() => {
                              const currentCustom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                              updateTaskSettings({ 
                                subtitles: { 
                                  ...tasks[activeTaskIndex].settings.subtitles, 
                                  styleId: 'custom',
                                  customStyle: { ...currentCustom, id: 'custom', name: 'Custom Style', isCustom: true }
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
                      </div>

                      {/* Custom Style Editor */}
                      {tasks[activeTaskIndex].settings.subtitles.styleId === 'custom' && (
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200 dark:border-zinc-800 rounded-[24px] space-y-6 animate-in zoom-in-95 duration-200">
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {/* Font Selection */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Font Family</label>
                              <select 
                                value={tasks[activeTaskIndex].settings.subtitles.customStyle?.font || 'Inter'}
                                onChange={(e) => {
                                  const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                  updateTaskSettings({ 
                                    subtitles: { 
                                      ...tasks[activeTaskIndex].settings.subtitles, 
                                      customStyle: { ...custom, font: e.target.value } 
                                    } 
                                  });
                                }}
                                className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              >
                                {FONTS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                              </select>
                            </div>

                            {/* Animation Selection */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Animation</label>
                              <div className="flex gap-2">
                                <select 
                                  value={tasks[activeTaskIndex].settings.subtitles.customStyle?.inAnimation || 'none'}
                                  onChange={(e) => {
                                    const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                    updateTaskSettings({ 
                                      subtitles: { 
                                        ...tasks[activeTaskIndex].settings.subtitles, 
                                        customStyle: { ...custom, inAnimation: e.target.value, outAnimation: e.target.value } 
                                      } 
                                    });
                                  }}
                                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                >
                                  {SUBTITLE_ANIMATIONS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                                </select>
                              </div>
                            </div>

                            {/* Words Per Line */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Words Per Line</label>
                              <input 
                                type="number" 
                                min="1" max="10"
                                value={tasks[activeTaskIndex].settings.subtitles.customStyle?.wordsPerLine || 3}
                                onChange={(e) => {
                                  const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                  updateTaskSettings({ 
                                    subtitles: { 
                                      ...tasks[activeTaskIndex].settings.subtitles, 
                                      customStyle: { ...custom, wordsPerLine: parseInt(e.target.value) } 
                                    } 
                                  });
                                }}
                                className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                            </div>

                            {/* Color */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Text Color</label>
                              <div className="flex items-center gap-3">
                                <input 
                                  type="color" 
                                  value={tasks[activeTaskIndex].settings.subtitles.customStyle?.color || '#FFFFFF'}
                                  onChange={(e) => {
                                    const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                    updateTaskSettings({ 
                                      subtitles: { 
                                        ...tasks[activeTaskIndex].settings.subtitles, 
                                        customStyle: { ...custom, color: e.target.value } 
                                      } 
                                    });
                                  }}
                                  className="w-10 h-10 rounded-lg border-none cursor-pointer bg-transparent"
                                />
                                <span className="text-xs font-mono text-zinc-500 uppercase">{tasks[activeTaskIndex].settings.subtitles.customStyle?.color || '#FFFFFF'}</span>
                              </div>
                            </div>

                            {/* Stroke */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Stroke</label>
                              <input 
                                type="text" 
                                placeholder="e.g. 2px #000000"
                                value={tasks[activeTaskIndex].settings.subtitles.customStyle?.stroke || 'none'}
                                onChange={(e) => {
                                  const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                  updateTaskSettings({ 
                                    subtitles: { 
                                      ...tasks[activeTaskIndex].settings.subtitles, 
                                      customStyle: { ...custom, stroke: e.target.value } 
                                    } 
                                  });
                                }}
                                className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                            </div>

                            {/* Shadow */}
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">Shadow</label>
                              <input 
                                type="text" 
                                placeholder="e.g. 0px 2px 4px rgba(0,0,0,0.5)"
                                value={tasks[activeTaskIndex].settings.subtitles.customStyle?.shadow || 'none'}
                                onChange={(e) => {
                                  const custom = tasks[activeTaskIndex].settings.subtitles.customStyle || PREMADE_SUBTITLE_STYLES[0];
                                  updateTaskSettings({ 
                                    subtitles: { 
                                      ...tasks[activeTaskIndex].settings.subtitles, 
                                      customStyle: { ...custom, shadow: e.target.value } 
                                    } 
                                  });
                                }}
                                className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                            </div>
                          </div>
                          
                          {/* Preview */}
                          <div className="mt-4 p-6 bg-zinc-900 rounded-2xl border border-zinc-800 flex items-center justify-center min-h-[100px] relative overflow-hidden">
                             <div className="absolute inset-0 opacity-20 bg-[url('https://picsum.photos/seed/preview/800/400')] bg-cover bg-center" />
                             <p 
                               style={{ 
                                 fontFamily: tasks[activeTaskIndex].settings.subtitles.customStyle?.font,
                                 color: tasks[activeTaskIndex].settings.subtitles.customStyle?.color,
                                 WebkitTextStroke: tasks[activeTaskIndex].settings.subtitles.customStyle?.stroke !== 'none' ? tasks[activeTaskIndex].settings.subtitles.customStyle?.stroke : undefined,
                                 textShadow: tasks[activeTaskIndex].settings.subtitles.customStyle?.shadow !== 'none' ? tasks[activeTaskIndex].settings.subtitles.customStyle?.shadow : undefined,
                               }}
                               className="text-2xl font-bold relative z-10 text-center"
                             >
                               Subtitle Preview Text
                             </p>
                          </div>
                        </div>
                      )}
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
    </div>
  );
};
