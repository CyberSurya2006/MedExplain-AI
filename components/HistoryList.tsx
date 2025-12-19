import React, { useEffect, useState } from 'react';
import { HistoryItem, AnalysisResponse } from '../types';
import { getHistory, clearHistory, deleteHistoryItem } from '../services/storageService';

interface HistoryListProps {
  onSelect: (data: AnalysisResponse) => void;
  onClose: () => void;
}

export const HistoryList: React.FC<HistoryListProps> = ({ onSelect, onClose }) => {
  const [items, setItems] = useState<HistoryItem[]>([]);

  useEffect(() => {
    setItems(getHistory());
  }, []);

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirm('Delete this report from history?')) {
      const updated = deleteHistoryItem(id);
      setItems(updated);
    }
  };

  const handleClear = () => {
    if (confirm('Clear all history?')) {
      clearHistory();
      setItems([]);
    }
  };

  if (items.length === 0) {
    return (
      <div className="w-full max-w-4xl mx-auto p-6 text-center fade-in">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-10">
          <div className="w-16 h-16 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <h3 className="text-lg font-medium text-slate-800 dark:text-white mb-2">No History Yet</h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6">Upload a medical report to see your history here.</p>
          <button onClick={onClose} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
            Upload Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto fade-in">
      <div className="flex justify-between items-center mb-6 px-2">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
          <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          Report History
        </h2>
        <div className="flex gap-2">
          <button onClick={handleClear} className="text-sm px-3 py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20 rounded-lg transition-colors">
            Clear History
          </button>
          <button onClick={onClose} className="text-sm px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg transition-colors">
            Close
          </button>
        </div>
      </div>

      <div className="grid gap-4">
        {items.map((item) => (
          <div 
            key={item.id} 
            onClick={() => onSelect(item.data)}
            className="group bg-white dark:bg-slate-800 p-5 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 cursor-pointer transition-all duration-200 relative"
          >
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {item.data.reportDate || new Date(item.timestamp).toLocaleDateString()}
                  </span>
                  {item.data.patientName && (
                     <span className="text-xs text-slate-400">• {item.data.patientName}</span>
                  )}
                </div>
                <h4 className="text-lg font-medium text-slate-800 dark:text-white mb-2 line-clamp-1">
                  {item.data.items.length} Tests Analyzed
                </h4>
                <p className="text-sm text-slate-500 dark:text-slate-400 line-clamp-2">
                  {item.data.summary}
                </p>
              </div>
              <button 
                onClick={(e) => handleDelete(e, item.id)}
                className="opacity-0 group-hover:opacity-100 p-2 text-slate-400 hover:text-red-500 transition-opacity"
                title="Delete"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};