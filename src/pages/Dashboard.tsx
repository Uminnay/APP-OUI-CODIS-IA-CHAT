import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { PackagingRequest, RequestStatus } from '../types';
import { LayoutList, Kanban, Clock, Loader2, CheckCircle2, MoreVertical, Edit2 } from 'lucide-react';
import { format } from 'date-fns';
import { ca } from 'date-fns/locale';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import Markdown from 'react-markdown';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const statusColors = {
  'Pendiente': 'bg-rose-100 text-rose-700 ring-rose-600/20',
  'En curso': 'bg-amber-100 text-amber-700 ring-amber-600/20',
  'Finalizado': 'bg-emerald-100 text-emerald-700 ring-emerald-600/20',
};

const statusIcons = {
  'Pendiente': <Clock className="w-4 h-4" />,
  'En curso': <Loader2 className="w-4 h-4 animate-spin-slow" />,
  'Finalizado': <CheckCircle2 className="w-4 h-4" />,
};

export default function Dashboard() {
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('kanban');
  const [requests, setRequests] = useState<PackagingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modal Edit State
  const [editingRequest, setEditingRequest] = useState<PackagingRequest | null>(null);
  const [editClient, setEditClient] = useState('');
  const [editSummary, setEditSummary] = useState('');
  
  // Drag and Drop State
  const [draggedRequestId, setDraggedRequestId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'requests'), orderBy('createdAt', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: PackagingRequest[] = [];
      snapshot.forEach((doc) => {
        const d = doc.data();
        data.push({
          id: doc.id,
          status: d.status,
          summary: d.summary,
          client: d.client,
          userId: d.userId,
          createdAt: d.createdAt?.toMillis() || Date.now(),
          updatedAt: d.updatedAt?.toMillis() || Date.now(),
        });
      });
      setRequests(data);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'requests');
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const changeStatus = async (id: string, newStatus: RequestStatus) => {
    try {
      const docRef = doc(db, 'requests', id);
      await updateDoc(docRef, { status: newStatus, updatedAt: serverTimestamp() });
    } catch (error) {
       handleFirestoreError(error, OperationType.UPDATE, `requests/${id}`);
    }
  };

  const handleEditOpen = (req: PackagingRequest) => {
     setEditingRequest(req);
     setEditClient(req.client || '');
     setEditSummary(req.summary);
  };

  const handleEditSave = async () => {
      if (!editingRequest) return;
      try {
        const docRef = doc(db, 'requests', editingRequest.id);
        await updateDoc(docRef, {
            client: editClient,
            summary: editSummary,
            updatedAt: serverTimestamp()
        });
        setEditingRequest(null);
      } catch (error) {
         handleFirestoreError(error, OperationType.UPDATE, `requests/${editingRequest.id}`);
      }
  };

  const STATUSES: RequestStatus[] = ['Pendiente', 'En curso', 'Finalizado'];
  const STATUS_LABELS: Record<RequestStatus, string> = {
    'Pendiente': 'Pendent',
    'En curso': 'En curs',
    'Finalizado': 'Finalitzat'
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedRequestId(id);
    e.dataTransfer.effectAllowed = 'move';
    // Small delay to allow the drag image to generate before adding opacity
    setTimeout(() => {
      const el = document.getElementById(`kanban-card-${id}`);
      if (el) el.classList.add('opacity-50');
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent, id: string) => {
    setDraggedRequestId(null);
    const el = document.getElementById(`kanban-card-${id}`);
    if (el) el.classList.remove('opacity-50');
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e: React.DragEvent, newStatus: RequestStatus) => {
    e.preventDefault();
    if (draggedRequestId) {
       await changeStatus(draggedRequestId, newStatus);
    }
  };

  if (loading) {
     return <div className="h-full flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-slate-400 dark:text-slate-500" /></div>;
  }

  return (
    <div className="h-full flex flex-col max-w-7xl mx-auto w-full">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col h-full overflow-hidden shadow-sm transition-colors">
        <div className="flex justify-between items-center mb-4 shrink-0">
          <div className="flex items-center gap-4 sm:gap-6">
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <LayoutList className="w-4 h-4 text-indigo-500" />
              Tauler de Sol·licituds
            </h3>
            <div className="flex bg-slate-100 dark:bg-slate-950 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setViewMode('kanban')}
                className={cn(
                  "px-3 py-1 text-[10px] font-bold rounded-md transition-colors",
                  viewMode === 'kanban' ? "bg-white text-slate-800 dark:bg-slate-800 dark:text-white shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                )}
              >
                KANBAN
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={cn(
                  "px-3 py-1 text-[10px] font-bold rounded-md transition-colors",
                  viewMode === 'list' ? "bg-white text-slate-800 dark:bg-slate-800 dark:text-white shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                )}
              >
                LLISTA
              </button>
            </div>
          </div>
          <div className="flex gap-4">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500 cursor-help" title={`Pendents: ${requests.filter(r => r.status === 'Pendiente').length}`}></span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 hidden sm:block">
                {requests.filter(r => r.status === 'Pendiente').length} Pendents
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500 cursor-help" title={`En curs: ${requests.filter(r => r.status === 'En curso').length}`}></span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 hidden sm:block">
                {requests.filter(r => r.status === 'En curso').length} En curs
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto pr-2">

      {viewMode === 'list' && (
        <div className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800/50 rounded-xl overflow-hidden h-full overflow-y-auto">
           <ul className="divide-y divide-slate-200 dark:divide-slate-800/50">
             {requests.length === 0 && <li className="px-6 py-12 text-center text-slate-500 text-sm">Encara no hi ha sol·licituds.</li>}
             {requests.map(req => (
               <li key={req.id} className="p-4 bg-white dark:bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group">
                 <div className="flex items-start justify-between">
                   <div className="flex-1 min-w-0 pr-4">
                      <div className="flex items-center space-x-3 mb-2">
                         <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {req.client ? `${req.client}` : 'Sense client'}
                         </h3>
                         <span className={cn(
                           "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium border space-x-1 uppercase tracking-wider", 
                           req.status === 'Pendiente' ? 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700/30' :
                           req.status === 'En curso' ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-700/30' :
                           'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700/30'
                         )}>
                           <span>{STATUS_LABELS[req.status]}</span>
                         </span>
                         <span className="text-[10px] text-slate-500">
                            {format(new Date(req.createdAt), "d MMM, yyyy HH:mm", { locale: ca })}
                         </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 bg-slate-50 dark:bg-slate-900/50 p-2 rounded border border-slate-200 dark:border-slate-800 font-mono mt-2 overflow-hidden prose prose-sm dark:prose-invert max-w-none">
                         <Markdown>{req.summary}</Markdown>
                      </div>
                   </div>
                   <div className="flex flex-col space-y-2 items-end">
                      <button onClick={() => handleEditOpen(req)} className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-white p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <div className="flex space-x-1 mt-2">
                        {req.status !== 'Pendiente' && (
                          <button onClick={() => changeStatus(req.id, STATUSES[STATUSES.indexOf(req.status)-1])} className="text-[10px] px-2 py-1 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">← Enrere</button>
                        )}
                        {req.status !== 'Finalizado' && (
                           <button onClick={() => changeStatus(req.id, STATUSES[STATUSES.indexOf(req.status)+1])} className="text-[10px] px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-300 dark:hover:bg-indigo-800/80 rounded dark:border-indigo-700/50 shadow-sm transition-colors">Avançar →</button>
                        )}
                      </div>
                   </div>
                 </div>
               </li>
             ))}
           </ul>
        </div>
      )}

      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 h-full overflow-y-auto pb-4">
           {STATUSES.map(status => {
             const columnRequests = requests.filter(r => r.status === status);
             return (
               <div 
                 key={status} 
                 className="bg-slate-50 dark:bg-slate-950/50 rounded-xl p-3 border border-slate-200 dark:border-slate-800/50 flex flex-col min-h-[300px]"
                 onDragOver={handleDragOver}
                 onDrop={(e) => handleDrop(e, status)}
               >
                 <div className="text-[10px] font-bold text-slate-500 uppercase mb-3 px-1 flex justify-between">
                   <span>{STATUS_LABELS[status]}</span>
                   <span className="bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-1.5 rounded-full">{columnRequests.length}</span>
                 </div>
                 
                 <div className="space-y-2 flex-1">
                   {columnRequests.length === 0 && (
                     <div className="bg-white/50 dark:bg-slate-800/30 border border-slate-300 dark:border-slate-800 border-dashed rounded-xl h-24 flex items-center justify-center">
                        <span className="text-[10px] text-slate-400 dark:text-slate-600">Arrossega cap aquí</span>
                     </div>
                   )}
                   {columnRequests.map(req => (
                     <div 
                       key={req.id} 
                       id={`kanban-card-${req.id}`}
                       draggable
                       onDragStart={(e) => handleDragStart(e, req.id)}
                       onDragEnd={(e) => handleDragEnd(e, req.id)}
                       className={cn(
                         "bg-white dark:bg-slate-800 p-3 rounded-lg border flex flex-col relative group transition-all duration-200 shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md",
                         status === 'En curso' ? "border-l-2 border-l-indigo-500 border-slate-200 dark:border-slate-700/50 dark:shadow-md dark:shadow-indigo-500/5" : "border-slate-200 dark:border-slate-700/50"
                       )}
                     >
                        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => handleEditOpen(req)} className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-white bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-1 shadow-sm transition-colors">
                               <Edit2 className="w-3 h-3" />
                            </button>
                        </div>
                        <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1 pr-6 truncate">
                           {req.client || 'Sense client'}
                        </h4>
                        <p className="text-[10px] text-slate-500 mb-2">{format(new Date(req.createdAt), "d MMM yyyy", { locale: ca })}</p>
                        
                        <div className="text-[10px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50 p-2 rounded max-h-32 overflow-y-auto mb-3 border border-slate-100 dark:border-slate-800 font-mono prose prose-sm dark:prose-invert max-w-none prose-p:leading-tight prose-headings:text-[11px] prose-p:text-[10px] prose-li:text-[10px]">
                           <Markdown>{req.summary}</Markdown>
                        </div>
                        
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-700/50">
                           {status !== 'Pendiente' ? (
                             <button onClick={() => changeStatus(req.id, STATUSES[STATUSES.indexOf(status)-1])} className="text-[10px] font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
                               ← Enrere
                             </button>
                           ) : <span />}
                           
                           {status !== 'Finalizado' && (
                             <button onClick={() => changeStatus(req.id, STATUSES[STATUSES.indexOf(status)+1])} className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex justify-end">
                               Avançar →
                             </button>
                           )}
                        </div>
                     </div>
                   ))}
                 </div>
               </div>
             )
           })}
        </div>
      )}
      </div>
      </div>

      {/* Edit Modal */}
      {editingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm transition-opacity" aria-hidden="true" onClick={() => setEditingRequest(null)}></div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl z-10 w-full max-w-lg">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Modificar Sol·licitud</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-slate-500 mb-1">Client</label>
                <input 
                  type="text" 
                  value={editClient}
                  onChange={(e) => setEditClient(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl py-2 px-3 text-sm text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-widest text-slate-500 mb-1">Resum / Dades Tècniques</label>
                <textarea 
                  rows={6}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl py-2 px-3 text-sm text-slate-800 dark:text-slate-200 font-mono outline-none focus:border-indigo-500 resize-none transition-colors"
                />
              </div>
            </div>
            <div className="mt-6 flex flex-row-reverse gap-3">
              <button
                onClick={handleEditSave}
                className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                Desar
              </button>
              <button
                onClick={() => setEditingRequest(null)}
                className="bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                Cancel·lar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
