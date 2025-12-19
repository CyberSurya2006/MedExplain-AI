import React, { useState, useRef, useEffect } from 'react';
import { AnalysisResponse, AnalysisStatus, ReportItem, GlossaryTerm } from '../types';
import { generateAudioExplanation } from '../services/geminiService';
import { jsPDF } from "jspdf";

interface AnalysisResultProps {
  data: AnalysisResponse;
  onReset: () => void;
}

// Helper to parse numbers from strings like "14.5 mg/dL" or "< 0.5"
const parseNumber = (str: string): number | null => {
  if (!str) return null;
  // Remove commas, look for valid float patterns
  const clean = str.replace(/,/g, '').trim();
  const match = clean.match(/-?[\d.]+/);
  return match ? parseFloat(match[0]) : null;
};

// Helper to parse ranges like "3.5 - 5.0" or "< 200"
const parseRange = (str: string): { min: number, max: number } | null => {
  if (!str) return null;
  const clean = str.replace(/,/g, '').trim();

  // "10 - 20" or "10-20"
  const rangeMatch = clean.match(/([\d.]+)\s*[-–]\s*([\d.]+)/);
  if (rangeMatch) {
    return { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]) };
  }
  
  // "< 20" or "Less than 20"
  if (clean.includes('<') || clean.toLowerCase().includes('less')) {
    const match = clean.match(/[\d.]+/);
    if (match) return { min: 0, max: parseFloat(match[0]) };
  }

  // "> 20" or "Greater than 20"
  if (clean.includes('>') || clean.toLowerCase().includes('greater')) {
    const match = clean.match(/[\d.]+/);
    if (match) {
      const val = parseFloat(match[0]);
      return { min: val, max: val * 1.5 }; // Arbitrary visual upper bound
    }
  }

  return null;
};

const RangeVisualizer: React.FC<{ valueStr: string; rangeStr: string; status: AnalysisStatus }> = ({ valueStr, rangeStr, status }) => {
  const value = parseNumber(valueStr);
  const range = parseRange(rangeStr);

  if (value === null || range === null) return null;

  // Calculate view boundaries
  // We want to show a bit outside the min/max reference range to give context
  let rangeSpan = range.max - range.min;
  if (rangeSpan === 0) rangeSpan = range.max || 10; // Fallback to avoid div by zero

  const padding = rangeSpan * 0.5; // 50% padding on sides
  let viewMin = Math.max(0, range.min - padding); // Assume lab values generally >= 0
  let viewMax = range.max + padding;

  // Ensure user value is within view
  if (value < viewMin) viewMin = Math.max(0, value - (rangeSpan * 0.2));
  if (value > viewMax) viewMax = value + (rangeSpan * 0.2);

  const totalSpan = viewMax - viewMin;
  if (totalSpan <= 0) return null;

  // Percentages for CSS
  const toPercent = (val: number) => Math.min(100, Math.max(0, ((val - viewMin) / totalSpan) * 100));
  
  const normalStart = toPercent(range.min);
  const normalWidth = toPercent(range.max) - normalStart;
  const valuePos = toPercent(value);

  // Marker Color
  let markerColor = 'bg-slate-800 dark:bg-slate-200';
  if (status === AnalysisStatus.ABNORMAL) markerColor = 'bg-amber-500';
  if (status === AnalysisStatus.CRITICAL) markerColor = 'bg-red-600';
  if (status === AnalysisStatus.NORMAL) markerColor = 'bg-green-600 dark:bg-green-400';

  return (
    <div className="mt-3 w-full">
      <div className="relative h-2 bg-slate-200 dark:bg-slate-600 rounded-full w-full print:bg-slate-200">
        {/* Reference Range Zone (Green) */}
        <div 
          className="absolute h-full bg-green-300/60 dark:bg-green-500/40 print:bg-green-200 rounded-sm"
          style={{ left: `${normalStart}%`, width: `${normalWidth}%` }}
          title={`Normal Range: ${range.min} - ${range.max}`}
        ></div>

        {/* Value Marker */}
        <div 
          className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white dark:border-slate-800 print:border-white shadow-sm ${markerColor} transition-all duration-500`}
          style={{ left: `calc(${valuePos}% - 6px)` }}
          title={`Your Value: ${value}`}
        ></div>
      </div>
      <div className="flex justify-between text-[10px] text-slate-400 dark:text-slate-500 print:text-slate-600 mt-1 font-mono">
        <span>{viewMin.toFixed(1)}</span>
        <span>{viewMax.toFixed(1)}</span>
      </div>
    </div>
  );
};

export const AnalysisResult: React.FC<AnalysisResultProps> = ({ data, onReset }) => {
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  
  // Audio Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch (e) {
        // Ignore errors if already stopped
      }
      audioSourceRef.current = null;
    }
    setIsPlayingAudio(false);
  };

  const decodeBase64 = (base64: string) => {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  };

  const handleAudioExplanation = async () => {
    if (isPlayingAudio) {
      stopAudio();
      return;
    }

    setIsGeneratingAudio(true);
    try {
      // Construct a script to read
      const script = `
        Here is your medical analysis summary. 
        ${data.summary}
        
        Key findings:
        ${data.items.filter(i => i.status !== AnalysisStatus.NORMAL).length > 0 
          ? "There are some items that require attention. " 
          : "All checked items appear to be within normal ranges. "
        }
        ${data.items.map(item => `${item.testName} is ${item.status}`).join('. ')}.
        
        ${data.generalRemarks}
        
        Please remember, I am an AI assistant. Consult your doctor for professional advice.
      `;

      const audioBase64 = await generateAudioExplanation(script);
      
      // Initialize AudioContext if needed
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }

      // Resume context if suspended (browser policy)
      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      const audioBytes = decodeBase64(audioBase64);
      
      // Decode PCM data manually since it's raw PCM 24000Hz 1 channel (16-bit little endian usually, but Gemini might return float or 16-bit)
      // Actually, per docs: "The audio bytes returned by the API is raw PCM data."
      // The provided `decodeAudioData` helper in the prompt decodes 16-bit PCM.
      const buffer = await decodePCMData(audioBytes, audioContextRef.current);
      
      const source = audioContextRef.current.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContextRef.current.destination);
      source.onended = () => setIsPlayingAudio(false);
      
      audioSourceRef.current = source;
      source.start(0);
      setIsPlayingAudio(true);

    } catch (error) {
      console.error("Failed to play audio explanation", error);
      alert("Could not generate audio explanation.");
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  // Helper from the prompt guidelines adjusted for TS
  const decodePCMData = async (
    data: Uint8Array,
    ctx: AudioContext,
    sampleRate: number = 24000,
    numChannels: number = 1
  ): Promise<AudioBuffer> => {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

    for (let channel = 0; channel < numChannels; channel++) {
      const channelData = buffer.getChannelData(channel);
      for (let i = 0; i < frameCount; i++) {
        // Convert Int16 to Float32 [-1.0, 1.0]
        channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
      }
    }
    return buffer;
  };

  const getStatusColor = (status: AnalysisStatus) => {
    switch (status) {
      case AnalysisStatus.NORMAL: 
        return 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800 print:bg-green-50 print:text-green-900 print:border-green-200';
      case AnalysisStatus.ABNORMAL: 
        return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800 print:bg-amber-50 print:text-amber-900 print:border-amber-200';
      case AnalysisStatus.CRITICAL: 
        return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800 print:bg-red-50 print:text-red-900 print:border-red-200';
      default: 
        return 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600 print:bg-slate-50 print:text-slate-900 print:border-slate-200';
    }
  };

  const getStatusIcon = (status: AnalysisStatus) => {
    switch (status) {
      case AnalysisStatus.NORMAL: 
        return <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>;
      case AnalysisStatus.ABNORMAL: 
      case AnalysisStatus.CRITICAL:
        return <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>;
      default: return null;
    }
  };

  const handleDownloadPdf = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxLineWidth = pageWidth - margin * 2;
    let y = 20;

    const checkPageBreak = (heightNeeded: number) => {
      if (y + heightNeeded > pageHeight - margin) {
        doc.addPage();
        y = 20;
      }
    };

    // Title
    doc.setFontSize(22);
    doc.setTextColor(30, 41, 59); // Slate 800
    doc.text("Medical Analysis Report", margin, y);
    y += 10;
    
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139); // Slate 500
    doc.text("Generated by MedExplain AI", margin, y);
    y += 10;
    
    doc.setDrawColor(203, 213, 225); // Slate 300
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);
    y += 15;

    // Meta
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42); // Slate 900
    doc.text(`Patient: ${data.patientName || 'Not specified'}`, margin, y);
    doc.text(`Date: ${data.reportDate || 'Not specified'}`, pageWidth / 2, y);
    y += 15;

    // Summary
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text("Summary", margin, y);
    y += 8;
    
    doc.setFontSize(11);
    doc.setTextColor(51, 65, 85); // Slate 700
    const summaryLines = doc.splitTextToSize(data.summary, maxLineWidth);
    checkPageBreak(summaryLines.length * 5 + 10);
    doc.text(summaryLines, margin, y);
    y += summaryLines.length * 5 + 15;

    // Findings
    checkPageBreak(20);
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text("Detailed Findings", margin, y);
    y += 10;

    data.items.forEach(item => {
        const explanationLines = doc.splitTextToSize(item.explanation, maxLineWidth);
        const itemHeight = 15 + (explanationLines.length * 5) + 10;
        checkPageBreak(itemHeight);

        // Test Name
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(item.testName, margin, y);
        
        // Status
        let statusColor = [100, 116, 139]; // Gray
        if (item.status === "Abnormal") statusColor = [245, 158, 11]; // Amber
        if (item.status === "Critical") statusColor = [220, 38, 38]; // Red
        if (item.status === "Normal") statusColor = [22, 163, 74]; // Green
        
        doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
        doc.setFont("helvetica", "bold");
        const statusText = item.status.toUpperCase();
        const statusWidth = doc.getTextWidth(statusText);
        doc.text(statusText, pageWidth - margin - statusWidth, y);
        
        y += 6;

        // Result
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(30, 41, 59);
        const resultText = `Result: ${item.value} ${item.unit}   |   Reference: ${item.referenceRange}`;
        doc.text(resultText, margin, y);
        y += 6;

        // Explanation
        doc.setTextColor(71, 85, 105); // Slate 600
        doc.text(explanationLines, margin, y);
        y += explanationLines.length * 5 + 8;
    });

    y += 5;

    // Remarks
    if (data.generalRemarks) {
        checkPageBreak(30);
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(30, 41, 59);
        doc.text("General Remarks", margin, y);
        y += 8;
        
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.setTextColor(51, 65, 85);
        const remarkLines = doc.splitTextToSize(data.generalRemarks, maxLineWidth);
        checkPageBreak(remarkLines.length * 5 + 10);
        doc.text(remarkLines, margin, y);
        y += remarkLines.length * 5 + 15;
    }

    // Glossary
    if (data.glossary && data.glossary.length > 0) {
        checkPageBreak(30);
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(30, 41, 59);
        doc.text("Glossary", margin, y);
        y += 8;

        data.glossary.forEach(g => {
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(15, 23, 42);
            
            const term = `${g.term}:`;
            const termWidth = doc.getTextWidth(term);
            const defPrefixIndent = margin + termWidth + 2;
            const defMaxWidth = pageWidth - defPrefixIndent - margin;
            
            const defLines = doc.splitTextToSize(g.definition, defMaxWidth);
            checkPageBreak(defLines.length * 5 + 5);

            doc.text(term, margin, y);
            
            doc.setFont("helvetica", "normal");
            doc.setTextColor(71, 85, 105);
            doc.text(defLines, defPrefixIndent, y);
            
            y += Math.max(1, defLines.length) * 5 + 3;
        });
        y += 10;
    }

    // Disclaimer
    checkPageBreak(30);
    doc.setDrawColor(249, 115, 22); // Orange
    doc.setLineWidth(1);
    doc.line(margin, y, margin, y + 20);
    
    doc.setFontSize(9);
    doc.setTextColor(194, 65, 12); // Orange 800
    doc.setFont("helvetica", "bold");
    doc.text("IMPORTANT DISCLAIMER", margin + 3, y + 4);
    
    doc.setFont("helvetica", "normal");
    const disclaimerLines = doc.splitTextToSize(data.disclaimer, maxLineWidth - 5);
    doc.text(disclaimerLines, margin + 3, y + 9);

    doc.save(`MedExplain_Report_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const handleDownloadTxt = () => {
    const { patientName, reportDate, summary, items, generalRemarks, disclaimer, glossary } = data;
    
    let glossaryText = "";
    if (glossary && glossary.length > 0) {
      glossaryText = "\nGLOSSARY\n--------\n" + glossary.map(g => `${g.term}: ${g.definition}`).join('\n') + "\n";
    }

    const lines = [
      "MEDEXPLAIN AI - MEDICAL REPORT ANALYSIS",
      "=======================================",
      `Patient: ${patientName || 'Not specified'}`,
      `Date: ${reportDate || 'Not specified'}`,
      "",
      "SUMMARY",
      "-------",
      summary,
      "",
      "DETAILED FINDINGS",
      "-----------------",
      ...items.map(item => (
        `Test: ${item.testName}\nResult: ${item.value} ${item.unit} [${item.status}]\nReference: ${item.referenceRange}\nExplanation: ${item.explanation}\n`
      )),
      "",
      "GENERAL REMARKS",
      "---------------",
      generalRemarks,
      glossaryText,
      "",
      "DISCLAIMER",
      "----------",
      disclaimer
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MedExplain_Report_${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="w-full max-w-4xl mx-auto pb-20 fade-in print:pb-0 print:max-w-none">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4 no-print">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">Analysis Report</h2>
        <div className="flex flex-wrap items-center gap-2">
          
          {/* Audio Listen */}
          <button 
            onClick={handleAudioExplanation}
            disabled={isGeneratingAudio}
            className={`text-sm px-3 py-2 rounded-lg transition-all flex items-center gap-2
              ${isPlayingAudio 
                ? 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-300 dark:border-red-800' 
                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-300 dark:border-indigo-800'
              }
              ${isGeneratingAudio ? 'opacity-70 cursor-wait' : ''}
            `}
            title="Listen to Explanation"
          >
            {isGeneratingAudio ? (
              <>
                <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                <span className="hidden sm:inline">Generating...</span>
              </>
            ) : isPlayingAudio ? (
              <>
                <svg className="w-4 h-4 animate-pulse" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
                <span className="hidden sm:inline">Stop Audio</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                <span className="hidden sm:inline">Listen</span>
              </>
            )}
          </button>

          {/* Download PDF */}
          <button 
            onClick={handleDownloadPdf}
            className="text-sm px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg transition-colors flex items-center gap-2"
            title="Download Full Report as PDF"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
            <span className="hidden sm:inline">Save PDF</span>
          </button>

          {/* Download Text */}
          <button 
            onClick={handleDownloadTxt}
            className="text-sm px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg transition-colors flex items-center gap-2"
            title="Download Summary as Text File"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            <span className="hidden sm:inline">Save Text</span>
          </button>

          {/* Print */}
          <button 
            onClick={handlePrint}
            className="text-sm px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg transition-colors flex items-center gap-2"
            title="Print or Save as PDF"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
            <span className="hidden sm:inline">Print</span>
          </button>

          <div className="h-6 w-px bg-slate-300 dark:bg-slate-600 mx-1"></div>

          {/* Upload New */}
          <button 
            onClick={onReset}
            className="text-sm px-3 py-2 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 rounded-lg transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
            <span className="hidden sm:inline">Upload New</span>
            <span className="sm:hidden">New</span>
          </button>
        </div>
      </div>

      {/* Printable Header */}
      <div className="hidden print:block mb-8 border-b-2 border-slate-800 pb-4">
        <h1 className="text-3xl font-bold text-slate-900">Medical Analysis Report</h1>
        <p className="text-slate-600 mt-1">Generated by MedExplain AI</p>
      </div>

      {/* Summary Card */}
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-6 mb-8 relative overflow-hidden transition-colors duration-300 print:shadow-none print:border print:border-slate-300">
        <div className="absolute top-0 left-0 w-2 h-full bg-blue-500 print:bg-slate-800"></div>
        <h3 className="text-lg font-semibold text-slate-800 dark:text-white mb-3 flex items-center gap-2 print:text-black">
          <svg className="w-5 h-5 text-blue-500 print:text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          Summary
        </h3>
        <p className="text-slate-600 dark:text-slate-300 print:text-black leading-relaxed text-lg">{data.summary}</p>
        
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 print:border-slate-300 flex flex-wrap gap-4 text-sm text-slate-500 dark:text-slate-400 print:text-slate-600">
          {data.patientName && <span><strong>Patient:</strong> {data.patientName}</span>}
          {data.reportDate && <span><strong>Date:</strong> {data.reportDate}</span>}
        </div>
      </div>

      {/* Key Findings List */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-slate-800 dark:text-white mb-2 pl-1 print:text-black">Detailed Findings</h3>
        {data.items.map((item: ReportItem, index: number) => (
          <div key={index} className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-5 transition-all hover:shadow-md duration-300 print:shadow-none print:border-slate-300 print:break-inside-avoid">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              
              {/* Left: Test Info */}
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h4 className="font-bold text-slate-800 dark:text-white text-lg print:text-black">{item.testName}</h4>
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(item.status)}`}>
                    {getStatusIcon(item.status)}
                    {item.status}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 text-sm mb-2 print:text-black">{item.explanation}</p>
                {item.recommendation && (
                  <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 mt-2 print:bg-slate-100">
                    <p className="text-blue-800 dark:text-blue-300 text-xs font-medium flex items-start gap-2 print:text-black">
                      <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" /></svg>
                      Tip: {item.recommendation}
                    </p>
                  </div>
                )}
              </div>

              {/* Right: Values & Visualization */}
              <div className="w-full md:w-auto md:text-right shrink-0 bg-slate-50 dark:bg-slate-700/50 p-4 rounded-lg md:min-w-[220px] flex flex-col justify-center items-end print:bg-slate-50 print:border print:border-slate-200">
                <div className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1 w-full text-right print:text-black">Result</div>
                
                <div className="text-xl font-bold text-slate-900 dark:text-white w-full text-right print:text-black">
                  {item.value} <span className="text-sm font-normal text-slate-500 dark:text-slate-400 print:text-slate-600">{item.unit}</span>
                </div>
                
                {item.referenceRange && (
                  <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-2 w-full text-right print:text-slate-600">
                    Ref: {item.referenceRange}
                  </div>
                )}

                {/* Range Visualization */}
                <RangeVisualizer 
                  valueStr={item.value} 
                  rangeStr={item.referenceRange} 
                  status={item.status} 
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Remarks */}
      {data.generalRemarks && (
        <div className="mt-8 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/30 rounded-xl p-6 print:bg-white print:border-slate-300 print:break-inside-avoid">
          <h3 className="font-semibold text-indigo-900 dark:text-indigo-200 mb-2 print:text-black">General Remarks</h3>
          <p className="text-indigo-800 dark:text-indigo-300 text-sm print:text-black">{data.generalRemarks}</p>
        </div>
      )}

      {/* Glossary Section */}
      {data.glossary && data.glossary.length > 0 && (
        <div className="mt-8 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-6 print:bg-white print:border-slate-300 print:break-inside-avoid">
          <h3 className="font-semibold text-slate-800 dark:text-white mb-4 flex items-center gap-2 print:text-black">
            <svg className="w-5 h-5 text-teal-600 dark:text-teal-400 print:text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
            Medical Glossary
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {data.glossary.map((term, idx) => (
              <div key={idx} className="text-sm">
                <span className="font-bold text-slate-700 dark:text-slate-200 print:text-black">{term.term}: </span>
                <span className="text-slate-600 dark:text-slate-400 print:text-slate-700">{term.definition}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Disclaimer - Sticky/Prominent */}
      <div className="mt-10 p-4 bg-orange-50 dark:bg-orange-900/20 border-l-4 border-orange-400 dark:border-orange-600 text-orange-800 dark:text-orange-200 text-sm rounded-r-lg print:bg-white print:border-slate-400 print:text-slate-600 print:break-inside-avoid">
        <p className="font-bold mb-1 flex items-center gap-2">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          Important Disclaimer
        </p>
        <p>{data.disclaimer}</p>
        <p className="mt-2 text-xs opacity-80">
          This analysis is generated by AI (Gemini) and may contain errors. Always consult a qualified healthcare professional for official diagnosis and treatment.
        </p>
      </div>
    </div>
  );
};