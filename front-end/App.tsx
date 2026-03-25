
import React, { useState, useEffect } from 'react';
import { Layout } from './components/Layout';
import { Dashboard } from './components/Dashboard';
import { ProjectDetails } from './components/ProjectDetails';
import { CreateProject } from './components/CreateProject';
import { Project } from './types';
import { MOCK_PROJECTS } from './constants';
import { SubtitleTemplateCreator } from './components/SubtitleTool/SubtitleTemplateCreator';

function App() {
  const [currentView, setCurrentView] = useState<'dashboard' | 'create' | 'details' | 'settings' | 'subtitle-tool'>('dashboard');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Project[]>(() => {
    // Attempt to load from localStorage or fallback to empty
    const saved = localStorage.getItem('novaedit_projects');
    const initial = saved ? JSON.parse(saved) : MOCK_PROJECTS;
    // Filter out old mock projects if they persist in localStorage
    return initial.filter((p: Project) => !['1', '2', '3'].includes(p.id));
  });
  
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('novaedit_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('novaedit_projects', JSON.stringify(projects));
  }, [projects]);

  useEffect(() => {
    localStorage.setItem('novaedit_theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const navigateToDashboard = () => setCurrentView('dashboard');
  const navigateToCreate = () => setCurrentView('create');
  const navigateToSettings = () => setCurrentView('settings');
  
  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

  const handleViewProject = (project: Project) => {
    setSelectedProject(project);
    setCurrentView('details');
  };

  const handleCreateProject = (newProject: Project) => {
    setProjects(prev => [newProject, ...prev]);
    navigateToDashboard();
  };

  const updateProjectStatus = (projectId: string, status: Project['status']) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, status } : p));
    if (selectedProject?.id === projectId) {
      setSelectedProject(prev => prev ? { ...prev, status } : null);
    }
  };

  // Background polling for processing projects
  useEffect(() => {
    const processingProjects = projects.filter(p => p.status === 'processing');
    if (processingProjects.length === 0) return;

    const interval = setInterval(() => {
      processingProjects.forEach(project => {
        fetch(`http://localhost:5000/project-status/${project.name}`)
          .then(res => res.json())
          .then(data => {
            if (data?.steps?.edited === 'done') {
              updateProjectStatus(project.id, 'completed');
            }
          })
          .catch(err => console.error(`Poll error for ${project.name}:`, err));
      });
    }, 4000);

    return () => clearInterval(interval);
  }, [projects, selectedProject]);

  return (
    <Layout 
      currentView={currentView} 
      onNavigate={navigateToDashboard}
      onNavigateSubtitleTool={() => setCurrentView('subtitle-tool')}
      onToggleTheme={toggleTheme}
      theme={theme}
      onNavigateSettings={() => setCurrentView('settings')}
    >
      {currentView === 'dashboard' && (
        <Dashboard 
          projects={projects}
          onNewProject={navigateToCreate} 
          onViewProject={handleViewProject} 
        />
      )}
      {currentView === 'create' && (
        <CreateProject 
          onComplete={handleCreateProject} 
          onCancel={navigateToDashboard} 
        />
      )}
      {currentView === 'details' && selectedProject && (
        <ProjectDetails 
          project={selectedProject} 
          onBack={navigateToDashboard} 
          onStatusChange={(newStatus) => updateProjectStatus(selectedProject.id, newStatus)}
        />
      )}
      {currentView === 'subtitle-tool' && (
        <SubtitleTemplateCreator />
      )}
      {currentView === 'settings' && (
        <div className="max-w-2xl mx-auto py-12 space-y-8 animate-in fade-in slide-in-from-bottom-4">
          <header>
            <h1 className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 font-inter">Settings</h1>
            <p className="text-zinc-500 mt-2">Manage your account preferences and application theme.</p>
          </header>
          
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
            <h3 className="text-lg font-semibold mb-6 text-zinc-900 dark:text-zinc-100">Appearance</h3>
            <div className="flex items-center justify-between p-4 bg-zinc-50 dark:bg-zinc-950/50 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <div>
                <p className="font-medium text-zinc-900 dark:text-zinc-100">Theme Mode</p>
                <p className="text-sm text-zinc-500">Switch between light and dark themes</p>
              </div>
              <button 
                onClick={toggleTheme}
                className="relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none bg-zinc-200 dark:bg-indigo-600"
              >
                <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${theme === 'dark' ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
            <h3 className="text-lg font-semibold mb-6 text-zinc-900 dark:text-zinc-100">Account</h3>
            <div className="space-y-4">
               <div className="flex items-center gap-4">
                 <div className="w-12 h-12 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden ring-2 ring-indigo-500/20">
                   <img src="https://picsum.photos/seed/user/100" alt="Avatar" className="w-full h-full object-cover" />
                 </div>
                 <div>
                   <p className="font-semibold text-zinc-900 dark:text-zinc-100">Alex Rivers</p>
                   <p className="text-sm text-zinc-500">alex.rivers@novaedit.ai</p>
                 </div>
               </div>
               <button className="text-sm text-indigo-600 dark:text-indigo-400 font-medium hover:underline">Edit profile</button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

export default App;
