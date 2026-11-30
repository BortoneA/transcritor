import React, { useState, useEffect, useRef } from 'react';
import { User, Smile, FileText, ChevronDown, ChevronUp, Upload, Trash2, Paperclip, Sparkles, Check, HeartHandshake } from 'lucide-react';
import { savePatientProfileMemory, getPatientProfileMemory } from '../services/storageService';

interface PatientContextCardProps {
  patientName: string;
  onPatientNameChange: (name: string) => void;
  patientNotes: string;
  onPatientNotesChange: (notes: string) => void;
  previousAnamnesis: string;
  onPreviousAnamnesisChange: (anamnesis: string) => void;
  disabled?: boolean;
}

const COMMON_TRAITS = [
  'Calmo / Eutímico',
  'Ansioso',
  'Deprimido / Desanimado',
  'Detalhista',
  'Fobia de Agulhas',
  'Preocupado com Efeitos Colaterais',
  'Excelente Adesão',
  'Baixa Adesão / Esquecimento',
  'Mora Sozinho',
  'Gosta de Explicações Longas',
];

export const PatientContextCard: React.FC<PatientContextCardProps> = ({
  patientName,
  onPatientNameChange,
  patientNotes,
  onPatientNotesChange,
  previousAnamnesis,
  onPreviousAnamnesisChange,
  disabled = false,
}) => {
  const [isAnamnesisExpanded, setIsAnamnesisExpanded] = useState(false);
  const [memoryLoadedToast, setMemoryLoadedToast] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Quando o nome do paciente muda, busca se já existem notas/humor lembrados para ele
  useEffect(() => {
    if (patientName && patientName.trim().length >= 3) {
      const savedNotes = getPatientProfileMemory(patientName);
      if (savedNotes && savedNotes !== patientNotes && !patientNotes) {
        onPatientNotesChange(savedNotes);
        setMemoryLoadedToast(true);
        const timer = setTimeout(() => setMemoryLoadedToast(false), 3000);
        return () => clearTimeout(timer);
      }
    }
  }, [patientName]);

  // Salva no perfil do paciente quando o médico digita notas
  const handleNotesChange = (val: string) => {
    onPatientNotesChange(val);
    if (patientName && patientName.trim().length >= 3) {
      savePatientProfileMemory(patientName, val);
    }
  };

  const handleToggleTrait = (trait: string) => {
    if (disabled) return;
    const current = patientNotes || '';
    if (current.includes(trait)) {
      // Remove o trait
      const updated = current
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== `• ${trait}` && line !== trait)
        .join('\n');
      handleNotesChange(updated);
    } else {
      // Adiciona o trait
      const prefix = current.trim() ? `${current.trim()}\n` : '';
      handleNotesChange(`${prefix}• ${trait}`);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        onPreviousAnamnesisChange(content);
        setIsAnamnesisExpanded(true);
      }
    };
    reader.readAsText(file);
    // Limpa o input para permitir reenvio se necessário
    e.target.value = '';
  };

  const hasAnamnesis = previousAnamnesis && previousAnamnesis.trim().length > 0;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col gap-5">
      {/* 1. Nome do Paciente */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="flex items-center text-sm font-bold text-slate-800">
            <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg mr-2">
              <User size={16} />
            </div>
            Paciente
          </label>
          {memoryLoadedToast && (
            <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100 animate-in fade-in flex items-center gap-1">
              <Sparkles size={11} /> Perfil memorizado carregado
            </span>
          )}
        </div>
        <input
          type="text"
          value={patientName}
          onChange={(e) => onPatientNameChange(e.target.value)}
          disabled={disabled}
          placeholder="Nome completo do paciente (Opcional)"
          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all disabled:opacity-60"
        />
      </div>

      {/* 2. Caixa de Humor e Características a Serem Lembradas do Paciente */}
      <div className="bg-gradient-to-br from-amber-50/40 to-orange-50/20 border border-amber-200/70 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center space-x-2">
            <div className="p-1 bg-amber-100 text-amber-700 rounded-lg">
              <Smile size={16} />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Humor & Características a Lembrar
              </h3>
              <p className="text-[11px] text-slate-500">
                Temperamento, perfil, manias, vínculo e pontos para lembrar sempre
              </p>
            </div>
          </div>
        </div>

        {/* Pílulas rápidas de temperamento/humor com 1 clique */}
        <div className="flex flex-wrap gap-1.5 mb-2.5 mt-2">
          {COMMON_TRAITS.map((trait) => {
            const isSelected = (patientNotes || '').includes(trait);
            return (
              <button
                key={trait}
                type="button"
                onClick={() => handleToggleTrait(trait)}
                disabled={disabled}
                className={`text-[11px] px-2.5 py-1 rounded-full font-medium transition-all ${
                  isSelected
                    ? 'bg-amber-500 text-white font-bold shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-amber-100/60 border border-slate-200/80'
                } ${disabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'}`}
              >
                {isSelected ? `✓ ${trait}` : `+ ${trait}`}
              </button>
            );
          })}
        </div>

        {/* Campo de Texto de Notas do Paciente */}
        <textarea
          rows={3}
          value={patientNotes}
          onChange={(e) => handleNotesChange(e.target.value)}
          disabled={disabled}
          placeholder="Ex: Paciente muito ansioso com exames; aposentado, mora com a filha; tem fobia de agulhas e prefere remédios em gotas..."
          className="w-full px-3.5 py-2.5 bg-white border border-amber-200/80 rounded-xl text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-400 transition-all resize-y custom-scrollbar"
        />
        <div className="flex justify-between items-center mt-1 text-[10px] text-slate-400">
          <span>* Estas características ficam memorizadas para este paciente e contextualizam a IA.</span>
          {patientName && (
            <span className="text-amber-700 font-semibold flex items-center gap-1">
              <Check size={11} /> Salvo para {patientName.split(' ')[0]}
            </span>
          )}
        </div>
      </div>

      {/* 3. Anexar Anamnese Prévia (SOMENTE SE NECESSÁRIO PELO USUÁRIO) */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
        <button
          type="button"
          onClick={() => setIsAnamnesisExpanded(!isAnamnesisExpanded)}
          className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 transition-colors flex items-center justify-between text-left"
        >
          <div className="flex items-center space-x-2">
            <Paperclip size={16} className={hasAnamnesis ? 'text-blue-600' : 'text-slate-400'} />
            <span className="text-xs font-bold text-slate-700">
              Anamnese Prévia / Histórico Anterior
            </span>
            <span className="text-[10px] font-semibold text-slate-400 bg-slate-200/70 px-2 py-0.5 rounded-full">
              Opcional
            </span>
          </div>

          <div className="flex items-center space-x-2">
            {hasAnamnesis && (
              <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                Anexada
              </span>
            )}
            {isAnamnesisExpanded ? (
              <ChevronUp size={16} className="text-slate-400" />
            ) : (
              <ChevronDown size={16} className="text-slate-400" />
            )}
          </div>
        </button>

        {isAnamnesisExpanded && (
          <div className="p-4 border-t border-slate-100 bg-slate-50/40 flex flex-col gap-3 animate-in fade-in duration-200">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Cole abaixo ou anexe a anamnese de consultas anteriores. A IA usará esses dados <strong className="text-slate-700">somente se preenchidos</strong> para enriquecer a história clínica e antecedentes na HPMA.
            </p>

            <textarea
              rows={4}
              value={previousAnamnesis}
              onChange={(e) => onPreviousAnamnesisChange(e.target.value)}
              disabled={disabled}
              placeholder="Cole aqui a anamnese prévia, prontuário anterior ou histórico relevante do paciente..."
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all resize-y custom-scrollbar"
            />

            <div className="flex items-center justify-between pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.text"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
                className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 bg-white border border-slate-200 hover:border-blue-200 rounded-lg transition-all shadow-xs active:scale-95"
              >
                <Upload size={13} />
                <span>Carregar arquivo (.txt, .md)</span>
              </button>

              {hasAnamnesis && (
                <button
                  type="button"
                  onClick={() => onPreviousAnamnesisChange('')}
                  disabled={disabled}
                  className="flex items-center space-x-1 text-xs font-semibold text-red-500 hover:text-red-700 transition-colors"
                >
                  <Trash2 size={13} />
                  <span>Limpar anamnese prévia</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
