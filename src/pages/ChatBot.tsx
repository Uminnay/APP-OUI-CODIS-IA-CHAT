import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendMessageToAgent, initChat } from '../services/geminiService';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { jsPDF } from 'jspdf';
import { Send, Bot, CheckCircle, Copy, Mail, FileDown, ArrowRight, ClipboardList, Box, Package, PenTool, ChevronRight, ArrowLeft } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import Markdown from 'react-markdown';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type WizardStep = 'type' | 'metadata' | 'category' | 'chat';
type RequestType = 'materiales' | 'producto' | 'cliches' | '';
type Category = 'Compresas' | 'Protege slip' | 'Tampones' | 'Textiles' | 'Copas' | '';
type Priority = 'Baixa' | 'Mitjana' | 'Alta';

interface InitialMetadata {
  solicitante: string;
  cliente: string;
  numCliente: string;
  marca: string;
  prioridad: Priority;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  rawText: string;
  isHidden?: boolean;
}

export default function ChatBot() {
  const [wizardStep, setWizardStep] = useState<WizardStep>('type');
  const [requestType, setRequestType] = useState<RequestType>('');
  const [metadata, setMetadata] = useState<InitialMetadata>({
    solicitante: '',
    cliente: '',
    numCliente: '',
    marca: '',
    prioridad: 'Mitjana'
  });
  const [category, setCategory] = useState<Category>('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [summaryData, setSummaryData] = useState<{client: string, summary: string} | null>(null);
  const [extractedData, setExtractedData] = useState<{client: string, data: Record<string, string>} | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [showDraftModal, setShowDraftModal] = useState(false);

  useEffect(() => {
    const handleNewRequest = () => {
      // If we're already on 'type' step and empty, do nothing
      if (wizardStep === 'type' && !requestType && metadata.cliente === '') {
         // actually do nothing
      } else if (messages.length > 0 && !isComplete && requestId === null) {
         // user is in the middle of a request but not complete yet
         setShowDraftModal(true);
      } else {
         // Reset totally
         resetRequest();
      }
    };

    window.addEventListener('request-new-solicitud', handleNewRequest);
    return () => window.removeEventListener('request-new-solicitud', handleNewRequest);
  }, [wizardStep, messages, isComplete, requestType, metadata, requestId]);

  const resetRequest = () => {
     setMessages([]);
     setIsComplete(false);
     setSummaryData(null);
     setExtractedData(null);
     setRequestId(null);
     setWizardStep('type');
     setRequestType('');
     setCategory('');
     setMetadata({
        solicitante: '',
        cliente: '',
        numCliente: '',
        marca: '',
        prioridad: 'Mitjana'
     });
     setShowDraftModal(false);
  };

  const updateExtractedDataField = (key: string, value: string) => {
    if (!extractedData) return;
    if (key === 'client') {
      setExtractedData({ ...extractedData, client: value });
    } else {
      setExtractedData({
        ...extractedData,
        data: {
          ...extractedData.data,
          [key]: value
        }
      });
    }
  };
  
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const startChat = async () => {
    const initialPrompt = `(Contexto del usuario oculto)
    Nueva solicitud iniciada con los siguientes datos:
    - Tipo de Solicitud: ${requestType}
    - Nombre del Solicitante: ${metadata.solicitante}
    - Nombre del Cliente: ${metadata.cliente}
    - Número de Cliente: ${metadata.numCliente}
    - Marca: ${metadata.marca}
    - Prioridad: ${metadata.prioridad}
    - Categoría: ${category}
    
    Por favor inicia la conversación saludando al usuario y confirmando que has recibido estos datos.
    Luego, DEBES animarle a que detalle la petición dándole un ejemplo. Tu mensaje de bienvenida debe incluir (o adaptar ligeramente) la siguiente frase:
    "¿Podrías indicarme qué necesitas de la manera más completa posible? Te pongo un ejemplo de referencia: **"Compresas Ultrafinas de Algodón Orgánico Dia 240mm DryWings Marca 10u – ensobradas individualmente – 10u siliconado personalizado y film estándar biodegradable - sin etiqueta film"** y la logística: **"Logística estándar (palet europeo 220cm) & Master cartón estándar"**."
    
    Devuelve tu respuesta junto con el JSON inicial (con la información previa ya incluida y complete=false).`;
    
    const initMessage: ChatMessage = {
        id: Date.now().toString(),
        role: 'user',
        text: '',
        rawText: initialPrompt,
        isHidden: true,
    };
    
    setMessages([initMessage]);
    setIsLoading(true);
    setWizardStep('chat');
    
    // Set initial layout data
    setExtractedData({
      client: metadata.cliente,
      data: {
        "Solicitante": metadata.solicitante,
        "Nº Cliente": metadata.numCliente,
        "Marca": metadata.marca,
        "Prioridad": metadata.prioridad,
        "Tipo": requestType,
        "Categoría": category
      }
    });

    try {
      const response = await sendMessageToAgent([initMessage].map(m => ({role: m.role, text: m.rawText})));
      const cleanedResponse = response.replace(/^```json/gm, '').replace(/```$/gm, '').trim();

      try {
        const jsonMatch = cleanedResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const data = JSON.parse(jsonMatch[0]);
            const textToShow = response.replace(/```json[\s\S]*?```/g, '').trim();
            setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: textToShow, rawText: response }]);
        } else {
            setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: response, rawText: response }]);
        }
      } catch (parseError) {
          setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: response, rawText: response }]);
      }
    } catch (error) {
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: "Error de conexión con el asistente.", rawText: "Error de conexión con el asistente." }]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userText = input.trim();
    const newUserMsg: ChatMessage = { id: Date.now().toString(), role: 'user', text: userText, rawText: userText };
    const historyWithNewMsg = [...messages, newUserMsg];
    
    setMessages(historyWithNewMsg);
    setInput('');
    setIsLoading(true);

    try {
      const apiHistory = historyWithNewMsg.map(m => ({ role: m.role, text: m.rawText }));
      const response = await sendMessageToAgent(apiHistory);
      const cleanedResponse = response.replace(/^```json/gm, '').replace(/```$/gm, '').trim();

      try {
        const jsonMatch = cleanedResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const data = JSON.parse(jsonMatch[0]);
            
            // Update extracted live data
            if (data.data || data.client) {
              setExtractedData({
                client: data.client || '',
                data: data.data || {}
              });
            }

            // Remove JSON from text to show user
            const textToShow = response.replace(/```json[\s\S]*?```/g, '').trim();

            if (data.complete) {
                setSummaryData({
                    client: data.client || '',
                    summary: data.summary || ''
                });
                setIsComplete(true);
                await saveRequestToFirebase(data.client, data.summary);
                setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: textToShow || "¡Perfecto! Ya tienes el resumen completo guardado.", rawText: response }]);
            } else {
               setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: textToShow, rawText: response }]);
            }
        } else {
            setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: response, rawText: response }]);
        }
      } catch (parseError) {
          // If not json, just text
          setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: response, rawText: response }]);
      }
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'bot', text: "Ho sento, hi ha hagut un error en processar la teva sol·licitud.", rawText: "Error" }]);
    } finally {
      setIsLoading(false);
    }
  };

  const saveRequestToFirebase = async (client: string, summary: string) => {
    if (!auth.currentUser) return;
    try {
      const docRef = await addDoc(collection(db, 'requests'), {
        status: 'Pendiente',
        summary: summary,
        client: client,
        userId: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRequestId(docRef.id);
    } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'requests');
    }
  };

  const handleCopy = () => {
    if (summaryData) {
      navigator.clipboard.writeText(summaryData.summary);
      alert('Resum copiat al porta-retalls');
    }
  };

  const handleEmail = () => {
    if (summaryData) {
      const subject = encodeURIComponent(`Nova Sol·licitud Codi: ${summaryData.client || 'Sense client'}`);
      const body = encodeURIComponent(summaryData.summary);
      const cc = encodeURIComponent(auth.currentUser?.email || '');
      window.location.href = `mailto:PM@cotec.net?cc=${cc}&subject=${subject}&body=${body}`;
    }
  };

  const handleDownloadPDF = () => {
    if (summaryData) {
      const doc = new jsPDF();
      doc.setFontSize(20);
      doc.text("Sol·licitud d'Alta Codi", 20, 20);
      doc.setFontSize(12);
      
      const splitText = doc.splitTextToSize(summaryData.summary, 170);
      doc.text(splitText, 20, 40);
      
      doc.save(`Sollicitud_${summaryData.client || 'General'}.pdf`);
    }
  };

  return (
    <div className="h-full flex flex-col md:flex-row gap-6 max-w-6xl mx-auto w-full pb-4">
      {wizardStep !== 'chat' ? (
        <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl flex flex-col p-6 sm:p-10 transition-colors animate-in fade-in slide-in-from-bottom-4 justify-center items-center">
            
            <div className="w-full max-w-lg">
                <div className="mb-8 text-center space-y-2">
                    <div className="flex justify-center mb-4">
                        <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center border border-indigo-200 dark:border-indigo-500/50 shadow-sm">
                            <Bot className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                        </div>
                    </div>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Nova Sol·licitud</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        {wizardStep === 'type' && "Quin tipus de petició vols realitzar?"}
                        {wizardStep === 'metadata' && "Dades generals de la sol·licitud"}
                        {wizardStep === 'category' && "Selecciona la categoria del producte"}
                    </p>

                    <div className="flex items-center justify-center gap-2 mt-4">
                        <div className={cn("w-2 h-2 rounded-full", wizardStep === 'type' ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700")} />
                        <div className={cn("w-2 h-2 rounded-full", wizardStep === 'metadata' ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700")} />
                        <div className={cn("w-2 h-2 rounded-full", wizardStep === 'category' ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700")} />
                    </div>
                </div>

                {wizardStep === 'type' && (
                    <div className="grid gap-4 animate-in fade-in zoom-in duration-300">
                        <button onClick={() => { setRequestType('materiales'); setWizardStep('metadata'); }} className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-500/50 rounded-xl transition-all group text-left shadow-sm hover:shadow">
                            <div className="w-10 h-10 bg-white dark:bg-slate-900 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 shadow-sm mr-4 group-hover:scale-105 transition-transform"><Box className="w-5 h-5 text-indigo-500" /></div>
                            <div className="flex-1">
                                <h3 className="font-semibold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">Creació de materials</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Petició de codis només de materials</p>
                            </div>
                            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                        </button>
                        <button onClick={() => { setRequestType('producto'); setWizardStep('metadata'); }} className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/50 rounded-xl transition-all group text-left shadow-sm hover:shadow">
                            <div className="w-10 h-10 bg-white dark:bg-slate-900 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 shadow-sm mr-4 group-hover:scale-105 transition-transform"><Package className="w-5 h-5 text-emerald-500" /></div>
                            <div className="flex-1">
                                <h3 className="font-semibold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">Producte acabat</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Creació de producte acabat amb/sense materials</p>
                            </div>
                            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-emerald-500 transition-colors" />
                        </button>
                        <button onClick={() => { setRequestType('cliches'); setWizardStep('metadata'); }} className="flex items-center p-4 bg-slate-50 dark:bg-slate-800/50 hover:bg-amber-50 dark:hover:bg-amber-900/20 border border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-500/50 rounded-xl transition-all group text-left shadow-sm hover:shadow">
                            <div className="w-10 h-10 bg-white dark:bg-slate-900 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 shadow-sm mr-4 group-hover:scale-105 transition-transform"><PenTool className="w-5 h-5 text-amber-500" /></div>
                            <div className="flex-1">
                                <h3 className="font-semibold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">Clixés i troquels</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Petició de codis de clixés i troquels</p>
                            </div>
                            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-amber-500 transition-colors" />
                        </button>
                    </div>
                )}

                {wizardStep === 'metadata' && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Nom Sol·licitant</label>
                                <input type="text" value={metadata.solicitante} onChange={e => setMetadata({...metadata, solicitante: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 transition-colors" placeholder="Ex: Joan Pérez" />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Prioritat</label>
                                <select value={metadata.prioridad} onChange={e => setMetadata({...metadata, prioridad: e.target.value as Priority})} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 transition-colors">
                                    <option value="Baixa">Baixa</option>
                                    <option value="Mitjana">Mitjana</option>
                                    <option value="Alta">Alta</option>
                                </select>
                            </div>
                        </div>
                        <div className="space-y-1">
                            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Nom Client (Obligatori)</label>
                            <input type="text" value={metadata.cliente} onChange={e => setMetadata({...metadata, cliente: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 transition-colors" placeholder="Ex: Mercadona" />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Nº de Client</label>
                                <input type="text" value={metadata.numCliente} onChange={e => setMetadata({...metadata, numCliente: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 transition-colors" placeholder="10045" />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Marca</label>
                                <input type="text" value={metadata.marca} onChange={e => setMetadata({...metadata, marca: e.target.value})} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 transition-colors" placeholder="Deliplus" />
                            </div>
                        </div>

                        <div className="flex justify-between pt-4">
                            <button onClick={() => setWizardStep('type')} className="px-4 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1"><ArrowLeft className="w-4 h-4"/> Enrere</button>
                            <button 
                                onClick={() => metadata.cliente ? setWizardStep('category') : alert('El nom de client és obligatori')} 
                                className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
                            >
                                Següent pas
                            </button>
                        </div>
                    </div>
                )}

                {wizardStep === 'category' && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {(['Compresas', 'Protege slip', 'Tampones', 'Textiles', 'Copas'] as Category[]).map(cat => (
                                <button
                                    key={cat}
                                    onClick={() => setCategory(cat)}
                                    className={cn(
                                        "p-4 border rounded-xl flex flex-col items-center justify-center text-center transition-all bg-slate-50 dark:bg-slate-900",
                                        category === cat 
                                            ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50 dark:bg-indigo-900/20 shadow-sm" 
                                            : "border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    )}
                                >
                                    <span className={cn("text-sm font-semibold", category === cat ? "text-indigo-700 dark:text-indigo-300" : "text-slate-700 dark:text-slate-300")}>{cat}</span>
                                </button>
                            ))}
                        </div>

                        <div className="flex justify-between pt-6">
                            <button onClick={() => setWizardStep('metadata')} className="px-4 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1"><ArrowLeft className="w-4 h-4"/> Enrere</button>
                            <button 
                                onClick={() => {
                                    if(category) {
                                        startChat();
                                    } else {
                                        alert('Selecciona una categoria per continuar');
                                    }
                                }} 
                                disabled={!category}
                                className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-sm rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
                            >
                                Començar Petició <ChevronRight className="w-4 h-4"/>
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
      ) : (
      <>
        <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl flex flex-col overflow-hidden max-h-full transition-colors animate-in fade-in duration-500">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 rounded-t-2xl flex justify-between items-center shrink-0">
            <span className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <Bot className="w-5 h-5 text-indigo-500" />
              Chatbot Codis Oui - <span className="text-slate-500">{category}</span>
            </span>
            {requestId && (
              <span className="text-[10px] uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-100 dark:bg-emerald-900/30 px-2 py-1 rounded">
                Desat: {requestId.substring(0, 8)}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {messages.filter(m => !m.isHidden).map((m, idx) => (
            <div key={m.id} className={cn("flex gap-3 max-w-[85%] group", m.role === 'user' ? "flex-row-reverse ml-auto" : "")}>
              <div className={cn("w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-medium shadow-sm border", 
                  m.role === 'bot' ? "bg-indigo-50 dark:bg-indigo-900/50 border-indigo-200 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300" : "bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300"
              )}>
                {m.role === 'bot' ? 'IA' : 'TU'}
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className={cn(
                    "rounded-2xl p-4 text-sm leading-relaxed shadow-sm flex relative",
                    m.role === 'bot' ? "bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-tl-none border border-slate-100 dark:border-slate-700" : "bg-indigo-600 text-white rounded-tr-none"
                )}>
                  {m.role === 'bot' ? (
                    <div className="prose prose-sm dark:prose-invert prose-p:leading-relaxed prose-pre:bg-slate-900 prose-pre:text-white max-w-none">
                      <Markdown>{m.text}</Markdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{m.text}</p>
                  )}
                </div>
                {m.role === 'user' && !isComplete && !isLoading && (
                  <button
                    onClick={() => {
                        const index = messages.findIndex(msg => msg.id === m.id);
                        if (index !== -1) {
                            setMessages(messages.slice(0, index));
                            setInput(m.text);
                        }
                    }}
                    className="text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 text-[10px] px-2 py-1 mt-1 flex items-center gap-1 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 uppercase tracking-wider font-semibold"
                    title="Editar mensaje"
                  >
                    <PenTool className="w-3 h-3" />
                    Editar anterior
                  </button>
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex gap-3 max-w-[80%]">
                <div className="w-8 h-8 rounded-full bg-indigo-50 dark:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-500 flex-shrink-0 flex items-center justify-center text-xs text-indigo-700 dark:text-indigo-300">
                  IA
                </div>
                <div className="bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-2xl rounded-tl-none p-4 text-sm text-slate-500 dark:text-slate-400 flex items-center space-x-2 shadow-sm">
                  <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce"></span>
                  <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{animationDelay: '150ms'}}></span>
                  <span className="w-1.5 h-1.5 bg-slate-400 dark:bg-slate-500 rounded-full animate-bounce" style={{animationDelay: '300ms'}}></span>
                </div>
            </div>
          )}
          {isComplete && (
            <div className="flex flex-col items-center justify-center py-6 text-center animate-in fade-in zoom-in duration-300">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-full flex items-center justify-center mb-4">
                  <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 dark:text-white tracking-tight mb-2">¡Sol·licitud Completada!</h2>
              <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-6 text-sm">
                Hem recopilat tota la informació. La sol·licitud ja està desada al tauler.
              </p>
              
              <div className="flex gap-3 w-full max-w-sm">
                <button 
                  onClick={resetRequest}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  Nova Sol·licitud
                </button>
                <button 
                  onClick={() => navigate('/')} 
                  className="flex-1 flex justify-center items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                >
                  Veure al Tauler
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        <form onSubmit={handleSend} className="p-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 rounded-b-2xl shrink-0">
            <div className="flex gap-3 items-center bg-white dark:bg-slate-950 p-2 sm:p-3 rounded-xl border border-slate-300 dark:border-slate-800 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/50 transition-all">
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                disabled={isLoading || isComplete}
                placeholder="Escriu la teva resposta aquí..."
                className="bg-transparent flex-1 outline-none text-sm px-2 text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:opacity-50"
              />
              {messages.length > 1 && !isLoading && !isComplete && (
                <button
                  type="button"
                  onClick={() => {
                     // remove last bot and last user message (or just go to the last bot message before user replied)
                     const newMsgs = [...messages];
                     if (newMsgs[newMsgs.length - 1].role === 'bot') {
                         newMsgs.pop();
                         if (newMsgs.length > 0 && newMsgs[newMsgs.length - 1].role === 'user') {
                             const userMsg = newMsgs.pop();
                             if (userMsg) setInput(userMsg.text);
                         }
                     }
                     setMessages(newMsgs);
                  }}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm border border-slate-200 dark:border-slate-700"
                  title="Desfer darrera pregunta"
                >
                  <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">Desfer</span>
                </button>
              )}
              <button
                type="submit"
                disabled={isLoading || !input.trim() || isComplete}
                className="bg-indigo-600 hover:bg-indigo-500 px-4 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:hover:bg-indigo-600 flex items-center gap-2 text-white shadow-sm"
              >
                <Send className="w-4 h-4 hidden sm:block" /> Enviar
              </button>
            </div>
        </form>
      </div>

      {/* Right Column: Live Data Extraction / Actions Menu */}
      <div className="w-full md:w-80 flex flex-col gap-4 max-h-full">
        {/* Actions panel when complete */}
        {isComplete && summaryData && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 animate-in fade-in slide-in-from-right-4 transition-colors">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-500" /> Accions Externa
            </h3>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <button 
                onClick={handleCopy}
                className="flex flex-col items-center justify-center p-3 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-[10px] text-slate-700 dark:text-slate-300 transition-colors border border-slate-200 dark:border-slate-700 font-bold tracking-widest gap-2"
              >
                <Copy className="w-5 h-5" />
                COPIAR
              </button>
              <button 
                onClick={handleDownloadPDF}
                className="flex flex-col items-center justify-center p-3 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-[10px] text-slate-700 dark:text-slate-300 transition-colors border border-slate-200 dark:border-slate-700 font-bold tracking-widest gap-2"
              >
                <FileDown className="w-5 h-5" />
                PDF
              </button>
            </div>
            <button 
              onClick={handleEmail}
              className="w-full flex items-center justify-center p-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-[10px] text-white transition-colors font-bold tracking-widest gap-2 shadow-sm"
            >
              <Mail className="w-5 h-5" />
              ENVIAR PER EMAIL
            </button>
          </div>
        )}

        {/* Live Data Panel */}
        <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 overflow-y-auto transition-colors">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <ClipboardList className="w-4 h-4 text-slate-400 dark:text-slate-500" /> Extracció de Dades
          </h3>
          
          <div className="space-y-4">
            <div>
              <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-500 uppercase tracking-widest mb-1">Client (Obligatori)</span>
              <input 
                type="text"
                value={extractedData?.client || ''}
                onChange={(e) => updateExtractedDataField('client', e.target.value)}
                placeholder="Sense detallar"
                className={cn(
                  "w-full px-3 py-2 rounded-lg text-sm border font-medium transition-colors outline-none focus:ring-2 focus:ring-indigo-500/30",
                  extractedData?.client 
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-900/20 dark:border-emerald-800/50 dark:text-emerald-400" 
                    : "bg-slate-50 border-slate-200 text-slate-400 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-600 border-dashed"
                )}
              />
            </div>

            {extractedData?.data && Object.keys(extractedData.data).length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/50">
                <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">Detalls Tècnics</span>
                <div className="space-y-3">
                  {Object.entries(extractedData.data).map(([key, value]) => {
                    const isPending = typeof value === 'string' ? (value.toLowerCase().includes('pendiente') || !value) : false;
                    return (
                      <div key={key}>
                        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-400 mb-1">{key}</span>
                        <input
                          type="text"
                          value={isPending ? '' : value}
                          onChange={(e) => updateExtractedDataField(key, e.target.value)}
                          placeholder={isPending ? 'Pendent...' : ''}
                          className={cn(
                            "w-full px-3 py-2 rounded-lg text-xs border transition-colors font-mono outline-none focus:border-indigo-500",
                            isPending 
                              ? "bg-slate-50 border-slate-200 text-slate-400 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-600 border-dashed" 
                              : "bg-slate-100 border-slate-200 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300"
                          )}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!extractedData && (
              <div className="mt-8 text-center text-slate-400 dark:text-slate-600 text-xs">
                Inicia una conversa per començar a extreure les dades tècniques.
              </div>
            )}
          </div>
        </div>

    </div>
      </>
      )}

      {showDraftModal && (
         <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800">
               <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Sol·licitud en curs</h3>
               <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
                  Tens una sol·licitud en curs que no s'ha finalitzat. Què vols fer amb ella abans de crear-ne una de nova?
               </p>
               <div className="flex flex-col gap-3">
                  <button 
                     onClick={() => {
                        setShowDraftModal(false);
                     }}
                     className="w-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium py-2 rounded-lg transition-colors"
                  >
                     Cancel·lar (Continuar editant)
                  </button>
                  <button 
                     onClick={() => {
                        // User wants to discard draft - reset completely
                        resetRequest();
                     }}
                     className="w-full bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 font-medium py-2 rounded-lg border border-red-200 dark:border-red-900/50 transition-colors"
                  >
                     Descartar sol·licitud actual
                  </button>
                  <button 
                     onClick={async () => {
                        // User wants to save draft
                        if (auth.currentUser) {
                           try {
                              await addDoc(collection(db, 'requests'), {
                                 status: 'Pendent',
                                 summary: extractedData ? JSON.stringify(extractedData, null, 2) : "Sol·licitud sense finalitzar (Esborrany)",
                                 client: metadata.cliente || 'Borrador',
                                 userId: auth.currentUser.uid,
                                 createdAt: serverTimestamp(),
                                 updatedAt: serverTimestamp(),
                              });
                           } catch (err) {
                              console.error(err);
                           }
                        }
                        resetRequest();
                     }}
                     className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 rounded-lg transition-colors"
                  >
                     Guardar com a borrador i començar
                  </button>
               </div>
            </div>
         </div>
      )}
    </div>
  );
}
