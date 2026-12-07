import { MedicalRecord } from './geminiService';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { db as firestoreDb, isFirebaseConfigured } from './firebaseConfig';

export interface SavedConsultation {
  id: string;
  patientName: string;
  createdAt: number;
  updatedAt: number;
  durationSeconds?: number;
  audioBlob?: Blob;
  audioFileName?: string;
  audioMimeType?: string;
  transcription?: string;
  medicalRecord?: MedicalRecord;
  patientNotes?: string;
  previousAnamnesis?: string;
}

export interface ConsultationSummary {
  id: string;
  patientName: string;
  createdAt: number;
  updatedAt: number;
  hasAudio: boolean;
  audioFileName?: string;
  audioSizeBytes?: number;
  hasTranscription: boolean;
  hasRecord: boolean;
  hasNotes?: boolean;
  hasPreviousAnamnesis?: boolean;
  recordPreview?: string;
}

const DB_NAME = 'MedScribeDB';
const DB_VERSION = 1;
const STORE_NAME = 'consultations';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB não suportado neste navegador.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('patientName', 'patientName', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Salva ou atualiza uma consulta no IndexedDB e sincroniza metadados/prontuário com o Firestore
 */
export async function saveConsultation(consultation: SavedConsultation): Promise<string> {
  const db = await openDB();
  const updatedAt = Date.now();
  const recordToSave = {
    ...consultation,
    updatedAt,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(recordToSave);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

  if (isFirebaseConfigured && firestoreDb) {
    try {
      // Firestore não armazena Blobs binários de áudio; salvamos os dados clínicos e metadados
      const { audioBlob: _ignoredBlob, ...cloudPayload } = recordToSave;
      const sanitizedPayload = JSON.parse(JSON.stringify(cloudPayload));
      await setDoc(doc(firestoreDb, 'consultations', consultation.id), sanitizedPayload, {
        merge: true,
      });
    } catch (error) {
      console.warn('Erro ao sincronizar consulta com o Firestore:', error);
    }
  }

  return consultation.id;
}

/**
 * Busca uma consulta completa por ID (incluindo o Blob de áudio local, ou buscando da nuvem se não estiver local)
 */
export async function getConsultation(id: string): Promise<SavedConsultation | null> {
  const db = await openDB();
  const localRecord = await new Promise<SavedConsultation | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(id);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });

  if (localRecord) return localRecord;

  if (isFirebaseConfigured && firestoreDb) {
    try {
      const snap = await getDoc(doc(firestoreDb, 'consultations', id));
      if (snap.exists()) {
        return snap.data() as SavedConsultation;
      }
    } catch (error) {
      console.warn('Erro ao buscar consulta no Firestore:', error);
    }
  }

  return null;
}

/**
 * Lista sumários leves de consultas ordenadas pelas mais recentes (sem carregar os Blobs pesados em memória)
 */
export async function listConsultationSummaries(): Promise<ConsultationSummary[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('createdAt');
    const request = index.openCursor(null, 'prev'); // decrescente (mais recente primeiro)

    const summaries: ConsultationSummary[] = [];

    request.onsuccess = async (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
      if (cursor) {
        const val = cursor.value as SavedConsultation;
        summaries.push({
          id: val.id,
          patientName: val.patientName || 'Paciente não identificado',
          createdAt: val.createdAt,
          updatedAt: val.updatedAt || val.createdAt,
          hasAudio: !!val.audioBlob,
          audioFileName: val.audioFileName,
          audioSizeBytes: val.audioBlob ? val.audioBlob.size : undefined,
          hasTranscription: !!val.transcription && val.transcription.trim().length > 0,
          hasRecord: !!val.medicalRecord,
          hasNotes: !!val.patientNotes && val.patientNotes.trim().length > 0,
          hasPreviousAnamnesis: !!val.previousAnamnesis && val.previousAnamnesis.trim().length > 0,
          recordPreview: val.medicalRecord?.hpma ? val.medicalRecord.hpma.slice(0, 120) + '...' : undefined,
        });
        cursor.continue();
      } else {
        if (isFirebaseConfigured && firestoreDb) {
          try {
            const q = query(collection(firestoreDb, 'consultations'), orderBy('createdAt', 'desc'));
            const snapshot = await getDocs(q);
            const localIds = new Set(summaries.map((s) => s.id));
            snapshot.forEach((docSnap) => {
              if (!localIds.has(docSnap.id)) {
                const val = docSnap.data() as SavedConsultation;
                summaries.push({
                  id: val.id || docSnap.id,
                  patientName: val.patientName || 'Paciente não identificado',
                  createdAt: val.createdAt,
                  updatedAt: val.updatedAt || val.createdAt,
                  hasAudio: false,
                  audioFileName: val.audioFileName,
                  hasTranscription: !!val.transcription && val.transcription.trim().length > 0,
                  hasRecord: !!val.medicalRecord,
                  hasNotes: !!val.patientNotes && val.patientNotes.trim().length > 0,
                  hasPreviousAnamnesis: !!val.previousAnamnesis && val.previousAnamnesis.trim().length > 0,
                  recordPreview: val.medicalRecord?.hpma ? val.medicalRecord.hpma.slice(0, 120) + '...' : undefined,
                });
              }
            });
            summaries.sort((a, b) => b.createdAt - a.createdAt);
          } catch (error) {
            console.warn('Erro ao listar consultas do Firestore:', error);
          }
        }
        resolve(summaries);
      }
    };

    request.onerror = () => reject(request.error);
  });
}

/**
 * Deleta uma consulta por ID (local e Firestore)
 */
export async function deleteConsultation(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });

  if (isFirebaseConfigured && firestoreDb) {
    try {
      await deleteDoc(doc(firestoreDb, 'consultations', id));
    } catch (error) {
      console.warn('Erro ao deletar consulta do Firestore:', error);
    }
  }
}

/**
 * Limpa todo o histórico
 */
export async function clearAllConsultations(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Salva características/humor memorizados de um paciente específico (local + Firestore)
 */
export function savePatientProfileMemory(patientName: string, notes: string): void {
  if (!patientName || !patientName.trim()) return;
  const normalizedName = patientName.trim().toLowerCase();
  const key = `patient_profile_${normalizedName}`;
  try {
    if (notes && notes.trim()) {
      localStorage.setItem(key, notes.trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn('Erro ao salvar perfil do paciente:', e);
  }

  if (isFirebaseConfigured && firestoreDb) {
    const docId = normalizedName.replace(/[^a-z0-9_-]/g, '_');
    if (notes && notes.trim()) {
      setDoc(
        doc(firestoreDb, 'patient_profiles', docId),
        { patientName: patientName.trim(), notes: notes.trim(), updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => console.warn('Erro ao sincronizar perfil no Firestore:', err));
    } else {
      deleteDoc(doc(firestoreDb, 'patient_profiles', docId)).catch((err) =>
        console.warn('Erro ao remover perfil no Firestore:', err)
      );
    }
  }
}

/**
 * Recupera características/humor memorizados de um paciente
 */
export function getPatientProfileMemory(patientName: string): string | null {
  if (!patientName || !patientName.trim()) return null;
  const key = `patient_profile_${patientName.trim().toLowerCase()}`;
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

