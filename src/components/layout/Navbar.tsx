import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogOut, LayoutDashboard, MessageSquarePlus, Package, Sun, Moon } from 'lucide-react';
import { auth, signOut } from '../../lib/firebase';

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [isDark, setIsDark] = useState(
    document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'class') {
          setIsDark(document.documentElement.classList.contains('dark'));
        }
      });
    });
    observer.observe(document.documentElement, { attributes: true });
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark');
      localStorage.theme = 'light';
    } else {
      document.documentElement.classList.add('dark');
      localStorage.theme = 'dark';
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  if (!auth.currentUser) return null;

  return (
    <header className="flex justify-between items-center mb-6">
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Package className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-800 dark:text-white hidden sm:block">Cohitech Codis OUI</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">Sol.licitud d'alta Codis</p>
          </div>
        </div>
        
        <div className="flex space-x-2">
          <Link 
            to="/" 
            className="inline-flex items-center space-x-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-3 py-2 text-sm font-medium transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LayoutDashboard className="w-4 h-4" />
            <span className="hidden sm:inline-block">Tauler</span>
          </Link>
          <button 
            onClick={() => {
              if (location.pathname === '/new-request') {
                window.dispatchEvent(new CustomEvent('request-new-solicitud'));
              } else {
                navigate('/new-request');
              }
            }}
            className="inline-flex items-center space-x-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-3 py-2 text-sm font-medium transition-colors rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span className="hidden sm:inline-block">Nova Sol·licitud</span>
          </button>
        </div>
      </div>
      
      <div className="flex items-center gap-4">
        <div className="hidden md:flex bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> API Gemini: Online</span>
        </div>
        
        <button
          onClick={toggleTheme}
          className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
          title="Toggle Theme"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="flex bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full pl-3 pr-1 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 items-center gap-3">
          <span className="hidden sm:block truncate max-w-[150px]">{auth.currentUser.email}</span>
          <button 
            onClick={handleSignOut}
            className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
            title="Tancar sessió"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
