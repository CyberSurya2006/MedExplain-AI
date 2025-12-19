export enum AnalysisStatus {
  NORMAL = "Normal",
  ABNORMAL = "Abnormal",
  CRITICAL = "Critical",
  UNKNOWN = "Unknown"
}

export interface ReportItem {
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: AnalysisStatus;
  explanation: string;
  recommendation?: string;
}

export interface GlossaryTerm {
  term: string;
  definition: string;
}

export interface AnalysisResponse {
  patientName?: string;
  reportDate?: string;
  summary: string;
  items: ReportItem[];
  generalRemarks: string;
  disclaimer: string;
  glossary?: GlossaryTerm[];
}

export interface AppState {
  file: File | null;
  fileData: string | null; // Base64
  fileType: string;
  isAnalyzing: boolean;
  analysis: AnalysisResponse | null;
  error: string | null;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  data: AnalysisResponse;
}