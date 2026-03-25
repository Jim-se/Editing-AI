
import React from 'react';
import { Project } from '../types';

interface DashboardProps {
  projects: Project[];
  onNewProject: () => void;
  onViewProject: (project: Project) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ projects, onNewProject, onViewProject }) => {
  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100">Your Projects</h1>
          <p className="text-zinc-500 mt-1">Manage and monitor your automated video edits.</p>
        </div>
        <button 
          onClick={onNewProject}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl font-semibold transition-all shadow-lg shadow-indigo-600/30"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Project
        </button>
      </header>

      {/* Project Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {projects.map((project: Project) => (
          <div 
            key={project.id}
            onClick={() => onViewProject(project)}
            className="group cursor-pointer bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:border-indigo-500/50 hover:ring-4 hover:ring-indigo-500/5 transition-all duration-300 shadow-sm"
          >
            <div className="aspect-video relative overflow-hidden">
              <img 
                src={project.thumbnail} 
                alt={project.name} 
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
              />
              <div className="absolute top-3 right-3">
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${
                  project.status === 'completed' ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                }`}>
                  {project.status}
                </span>
              </div>
            </div>
            <div className="p-5">
              <h3 className="font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {project.name}
              </h3>
              <div className="flex items-center justify-between mt-4 text-xs text-zinc-500 font-medium">
                <div className="flex items-center gap-1.5 px-2 py-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  {project.tasks?.length || 0} Videos
                </div>
                <span>{new Date(project.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              </div>
            </div>
          </div>
        ))}

        {/* Empty State / Add New Card */}
        <button 
          onClick={onNewProject}
          className="group border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl aspect-video md:aspect-auto flex flex-col items-center justify-center gap-4 text-zinc-400 hover:text-indigo-500 hover:border-indigo-500/50 hover:bg-indigo-500/[0.02] transition-all"
        >
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-all">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </div>
          <span className="font-semibold text-sm">Create New Project</span>
        </button>
      </div>
    </div>
  );
};
