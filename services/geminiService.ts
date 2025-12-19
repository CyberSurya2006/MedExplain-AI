import { GoogleGenAI, Type, Schema, Modality } from "@google/genai";
import { AnalysisResponse } from "../types";

// Helper to convert File to Base64
export const fileToGenerativePart = async (file: File): Promise<{ inlineData: { data: string; mimeType: string } }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      // Remove the data URL prefix (e.g., "data:image/jpeg;base64,")
      const base64Data = base64String.split(',')[1];
      resolve({
        inlineData: {
          data: base64Data,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

const analysisSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    patientName: { type: Type.STRING, description: "Name of the patient if found" },
    reportDate: { type: Type.STRING, description: "Date of the report if found" },
    summary: { type: Type.STRING, description: "A simple, calming summary of the overall report in plain English." },
    items: {
      type: Type.ARRAY,
      description: "List of individual test results found in the report.",
      items: {
        type: Type.OBJECT,
        properties: {
          testName: { type: Type.STRING, description: "Name of the medical test or parameter" },
          value: { type: Type.STRING, description: "The result value obtained" },
          unit: { type: Type.STRING, description: "The unit of measurement (e.g., mg/dL)" },
          referenceRange: { type: Type.STRING, description: "The normal reference range indicated" },
          status: { 
            type: Type.STRING, 
            description: "Evaluation of the result. Must be one of: Normal, Abnormal, Critical, Unknown" 
          },
          explanation: { type: Type.STRING, description: "A simplified explanation of what this test measures and what the result implies." },
          recommendation: { type: Type.STRING, description: "Specific lifestyle or medical recommendation based on this specific result (optional)." },
        },
        required: ["testName", "value", "status", "explanation"],
      },
    },
    generalRemarks: { type: Type.STRING, description: "Overall remarks regarding health status based on the report." },
    disclaimer: { type: Type.STRING, description: "A mandatory disclaimer stating this is AI generated and not medical advice." },
    glossary: {
      type: Type.ARRAY,
      description: "A list of 5-10 difficult medical terms, abbreviations (e.g. HDL, TSH), or concepts found in the report, with simple beginner-friendly definitions.",
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING, description: "The medical term or abbreviation." },
          definition: { type: Type.STRING, description: "A simple definition." },
        },
        required: ["term", "definition"],
      },
    },
  },
  required: ["summary", "items", "generalRemarks", "disclaimer"],
};

export const analyzeReport = async (file: File): Promise<AnalysisResponse> => {
  try {
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
      throw new Error("API Key is missing. Please check your environment configuration.");
    }

    const ai = new GoogleGenAI({ apiKey });
    
    // Using gemini-3-flash-preview as it balances speed and multimodal capabilities well 
    // for document analysis compared to the more expensive Pro models, 
    // though Pro is better for complex medical reasoning.
    // Given the prompt guidelines, we use the specific model name.
    const modelId = "gemini-3-flash-preview"; 

    const filePart = await fileToGenerativePart(file);

    const prompt = `
      You are an empathetic and knowledgeable medical assistant AI. 
      Your task is to analyze the attached medical report image or PDF.
      
      1. Extract all test names, values, units, and reference ranges.
      2. Analyze each result to determine if it is Normal, Abnormal, or Critical based on the report's ranges or standard medical knowledge.
      3. Explain each item in very simple, non-medical terms that a layperson can understand.
      4. Provide a reassuring summary. If results are normal, emphasize health. If abnormal, suggest consulting a doctor calmly without causing panic.
      5. Identify the patient name and date if visible.
      6. Create a glossary of difficult terms found in the report.
      7. Output strict JSON format.
      
      CRITICAL: If you see urgent or critical values, flag them clearly but remain calm in your explanation. 
      ALWAYS include a disclaimer that you are an AI and this is not a substitute for professional medical advice.
    `;

    const response = await ai.models.generateContent({
      model: modelId,
      contents: {
        parts: [filePart, { text: prompt }],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: analysisSchema,
        temperature: 0.2, // Low temperature for factual accuracy
      },
    });

    const text = response.text;
    if (!text) throw new Error("No response generated from AI");

    return JSON.parse(text) as AnalysisResponse;

  } catch (error) {
    console.error("Analysis Error:", error);
    throw error;
  }
};

export const generateAudioExplanation = async (text: string): Promise<string> => {
  try {
    const apiKey = process.env.API_KEY;
    if (!apiKey) throw new Error("API Key is missing.");

    const ai = new GoogleGenAI({ apiKey });
    
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: {
        parts: [{ text }],
      },
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioData) throw new Error("No audio generated");
    
    return audioData;
  } catch (error) {
    console.error("Audio Generation Error:", error);
    throw error;
  }
};