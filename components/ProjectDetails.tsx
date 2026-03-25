
import React from 'react';
import { Project } from '../types';

interface ProjectDetailsProps {
  project: Project;
  onBack: () => void;
}

export const ProjectDetails: React.FC<ProjectDetailsProps> = ({ project, onBack }) => {
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-left-4 duration-500 pb-20">
      <header className="flex items-center gap-6">
        <button onClick={onBack} className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-all shadow-sm">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div>
          <h1 className="text-3xl font-black text-zinc-900 dark:text-zinc-100">{project.name}</h1>
          <p className="text-zinc-500 font-medium mt-1">Batch ID: {project.id} • Started {new Date(project.createdAt).toLocaleDateString()}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <div className="aspect-video bg-zinc-200 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] overflow-hidden flex items-center justify-center group relative shadow-2xl">
            <img src={project.thumbnail} alt="Preview" className="w-full h-full object-cover opacity-60 dark:opacity-40" />
            <div className="absolute inset-0 bg-black/20 group-hover:bg-black/0 transition-colors" />
            <button className="absolute inset-0 flex items-center justify-center">
              <div className="w-20 h-20 bg-white text-indigo-600 rounded-full flex items-center justify-center pl-1.5 hover:scale-110 transition-transform shadow-2xl">
                <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </div>
            </button>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 shadow-sm">
            <h3 className="text-xl font-bold mb-6 text-zinc-900 dark:text-zinc-100">Batch Processing Units</h3>
            <div className="space-y-4">
              {project.tasks?.map((task, i) => (
                <div key={task.id} className="flex items-center justify-between p-5 bg-zinc-50 dark:bg-zinc-950/50 rounded-2xl border border-zinc-100 dark:border-zinc-800/50">
                  <div className="flex items-center gap-5">
                    <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center font-black">
                      {i + 1}
                    </div>
                    <div>
                      <p className="font-bold text-zinc-900 dark:text-zinc-200">Segment {i + 1}</p>
                      <p className="text-xs text-zinc-500 font-medium">
                        {task.clips?.length || 0} clips • Tone: {task.settings?.tone} • 
                        Subtitles: {task.settings?.subtitles?.enabled ? 'On' : 'Off'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-500/10 px-2 py-1 rounded-lg">LIVE</span>
                    <button className="text-zinc-400 hover:text-indigo-600 dark:hover:text-white p-2 transition-colors">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4-4m0 0L8 8m4-4v12" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-8 shadow-sm">
            <h3 className="text-xl font-bold mb-6 text-zinc-900 dark:text-zinc-100">Batch Context</h3>
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-[10px] uppercase font-black text-zinc-400 tracking-widest">Global Pacing</p>
                <div className="flex items-center gap-2">
                   <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                   <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Dynamic AI Adaptation</p>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-[10px] uppercase font-black text-zinc-400 tracking-widest">Storage Footprint</p>
                <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">1.8 GB / 10 GB limit</p>
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-indigo-600 h-full w-[18%]" />
                </div>
              </div>
              <div className="pt-6 border-t border-zinc-100 dark:border-zinc-800">
                <button className="w-full py-3.5 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-2xl font-black transition-all text-sm shadow-xl hover:scale-[1.02] active:scale-95">
                  Request Rerender
                </button>
              </div>
            </div>
          </div>

          <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-[32px] p-8 text-white shadow-xl shadow-indigo-600/20">
            <div className="flex items-center gap-3 mb-4">
               <svg className="w-5 h-5 text-indigo-200" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
               </svg>
               <h3 className="text-sm font-black uppercase tracking-widest text-indigo-100">Nova Insights</h3>
            </div>
            <p className="text-sm text-indigo-50 leading-relaxed font-medium">
              "We've detected a thematic consistency across all clips. Suggesting a cross-dissolve transition for Segment 2 to maintain the 'Cinematic' flow."
            </p>
            <button className="mt-6 text-xs font-black uppercase tracking-widest bg-white/20 hover:bg-white/30 px-4 py-2 rounded-xl transition-colors">
              Apply Suggestion
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
