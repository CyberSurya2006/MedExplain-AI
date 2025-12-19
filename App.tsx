import React, { useState, useEffect } from 'react';
import { FileUpload } from './components/FileUpload';
import { AnalysisResult } from './components/AnalysisResult';
import { HistoryList } from './components/HistoryList';
import { analyzeReport } from './services/geminiService';
import { saveAnalysisToHistory } from './services/storageService';
import { AnalysisResponse, AppState } from './types';

function App() {
  const [state, setState] = useState<AppState>({
    file: null,
    fileData: null,
    fileType: '',
    isAnalyzing: false,
    analysis: null,
    error: null,
  });

  const [showHistory, setShowHistory] = useState(false);

  // Initialize dark mode from localStorage or system preference
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme) {
        return savedTheme === 'dark';
      }
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Apply dark mode class to html element
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  const handleFileSelect = async (file: File) => {
    setState(prev => ({ 
      ...prev, 
      file, 
      isAnalyzing: true, 
      error: null 
    }));
    setShowHistory(false);

    try {
      const result: AnalysisResponse = await analyzeReport(file);
      saveAnalysisToHistory(result); // Automatically save to history
      setState(prev => ({
        ...prev,
        isAnalyzing: false,
        analysis: result,
      }));
    } catch (error: any) {
      console.error(error);
      let errorMessage = "Failed to analyze the report. Please try again.";
      if (error.message.includes("API Key")) {
        errorMessage = "API Key missing. Please configure the environment.";
      } else if (error.message.includes("safety")) {
        errorMessage = "The content could not be processed due to safety guidelines.";
      }
      setState(prev => ({
        ...prev,
        isAnalyzing: false,
        error: errorMessage,
        file: null // Reset file on error to allow retry
      }));
    }
  };

  const handleReset = () => {
    setState({
      file: null,
      fileData: null,
      fileType: '',
      isAnalyzing: false,
      analysis: null,
      error: null,
    });
    setShowHistory(false);
  };

  const handleHistorySelect = (data: AnalysisResponse) => {
    setState(prev => ({
      ...prev,
      analysis: data,
      error: null
    }));
    setShowHistory(false);
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300">
      {/* Navbar */}
      <header className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-50 transition-colors duration-300">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={handleReset}>
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white shadow-md">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                <path fillRule="evenodd" d="M11.484 2.17a.75.75 0 011.032 0 11.209 11.209 0 007.877 3.08.75.75 0 01.722.515 12.74 12.74 0 01.635 3.985c0 5.942-4.064 10.933-9.563 12.348a.749.749 0 01-.374 0C6.314 20.683 2.25 15.692 2.25 9.75c0-1.39.223-2.73.635-3.985a.75.75 0 01.722-.516 11.208 11.208 0 007.877-3.08zM12 6.972a.75.75 0 01.75.75v2.06h2.06a.75.75 0 010 1.5h-2.06v2.06a.75.75 0 01-1.5 0v-2.06h-2.06a.75.75 0 010-1.5h2.06v-2.06a.75.75 0 01.75-.75z" clipRule="evenodd" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">MedExplain AI</h1>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-4">
            <button 
              onClick={() => setShowHistory(!showHistory)}
              className={`p-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5
                ${showHistory 
                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' 
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <span className="hidden sm:inline">History</span>
            </button>

            <button 
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700 transition-colors"
              aria-label="Toggle dark mode"
            >
              {darkMode ? (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow flex flex-col items-center justify-start p-6 max-w-5xl mx-auto w-full">
        
        {/* Error Notification */}
        {state.error && (
          <div className="w-full max-w-2xl mb-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-xl flex items-center gap-3 fade-in">
            <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <p>{state.error}</p>
          </div>
        )}

        {/* Dynamic View Switching */}
        {showHistory ? (
          <HistoryList 
            onSelect={handleHistorySelect} 
            onClose={() => setShowHistory(false)} 
          />
        ) : !state.analysis ? (
          <div className="w-full flex flex-col items-center mt-10 md:mt-20 fade-in">
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white text-center mb-4 leading-tight">
              Understand Your <br className="hidden md:block" />
              <span className="text-blue-600 dark:text-blue-400">Medical Reports</span> Instantly
            </h2>
            <p className="text-slate-500 dark:text-slate-400 text-center max-w-lg mb-8 text-lg">
              Upload your lab results or medical documents. Our AI interprets complex medical jargon into simple, clear explanations.
            </p>
            
            <FileUpload 
              onFileSelect={handleFileSelect} 
              isLoading={state.isAnalyzing}
            />

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6 text-center w-full max-w-3xl">
              <FeatureCard 
                icon="🔍" 
                title="Simple Explanations" 
                desc="Converts complex medical terms into plain English." 
              />
              <FeatureCard 
                icon="📊" 
                title="Result Analysis" 
                desc="Identifies normal vs. abnormal ranges instantly." 
              />
              <FeatureCard 
                icon="🛡️" 
                title="Private & Secure" 
                desc="Your health data is processed securely." 
              />
            </div>
          </div>
        ) : (
          <AnalysisResult data={state.analysis} onReset={handleReset} />
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 py-8 mt-auto transition-colors duration-300">
        <div className="max-w-5xl mx-auto px-4 text-center">
          <p className="text-slate-400 dark:text-slate-500 text-sm">
            &copy; {new Date().getFullYear()} MedExplain AI. For informational purposes only.
          </p>
        </div>
      </footer>
    </div>
  );
}

const FeatureCard = ({ icon, title, desc }: { icon: string, title: string, desc: string }) => (
  <div className="bg-white dark:bg-slate-800 p-5 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700 transition-colors duration-300">
    <div className="text-3xl mb-3">{icon}</div>
    <h3 className="font-semibold text-slate-800 dark:text-white mb-1">{title}</h3>
    <p className="text-sm text-slate-500 dark:text-slate-400">{desc}</p>
  </div>
);

export default App;