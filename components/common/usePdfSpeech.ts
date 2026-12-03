import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTENT_FILE_VIEWER_PDF,
  CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL,
  CONTENT_FILE_VIEWER_PDF_NATURAL_VOICE_MARKERS,
  CONTENT_FILE_VIEWER_PDF_SPEECH_API,
  CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES,
} from '@/lib/contentFileViewer.config';

export type PdfSpeechState = 'idle' | 'speaking' | 'paused';
type PdfPageTextLoader = (pageNumber: number) => Promise<string>;

const SUPPORTED_SPEECH_VOICE_LOCALES = new Set(
  CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES.map(({ code }) => code.toLowerCase())
);

export function getPdfSpeechVoiceKey(voice: SpeechSynthesisVoice): string {
  return voice.voiceURI || `${voice.name}-${voice.lang}`;
}

function isSupportedPdfSpeechVoice(voice: SpeechSynthesisVoice): boolean {
  const voiceDescription = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  return SUPPORTED_SPEECH_VOICE_LOCALES.has(voice.lang.toLowerCase()) &&
    CONTENT_FILE_VIEWER_PDF_NATURAL_VOICE_MARKERS.some((marker) => voiceDescription.includes(marker));
}

function splitPdfSpeechText(text: string, maxLength = 1800): string[] {
  const chunks: string[] = [];
  let currentChunk = '';

  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    const nextChunk = currentChunk ? `${currentChunk} ${word}` : word;
    if (nextChunk.length > maxLength && currentChunk) {
      chunks.push(currentChunk);
      currentChunk = word;
    } else {
      currentChunk = nextChunk;
    }
  }

  if (currentChunk) chunks.push(currentChunk);
  return chunks;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => resolve(), {
        timeout: CONTENT_FILE_VIEWER_PDF.audioExtractionIdleTimeoutMs,
      });
    } else {
      window.setTimeout(resolve, 16);
    }
  });
}

export function usePdfSpeech() {
  const speechChunksRef = useRef<string[]>([]);
  const speechChunksByPageRef = useRef<string[][]>([]);
  const speechIndexRef = useRef(0);
  const speechSessionRef = useRef(0);
  const sourceGenerationRef = useRef(0);
  const speechStateRef = useRef<PdfSpeechState>('idle');
  const speechUtteranceActiveRef = useRef(false);
  const speechExtractionCompleteRef = useRef(false);
  const audioPreparationReadyRef = useRef(false);
  const hasPdfTextRef = useRef(false);
  const initialAudioPreparedThroughRef = useRef(0);
  const initialAudioPreparationRef = useRef<Promise<void>>(Promise.resolve());
  const pageTextLoaderRef = useRef<PdfPageTextLoader | null>(null);
  const pageCountRef = useRef(0);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const selectedVoiceRef = useRef('');
  const speechRateRef = useRef(1);

  const [hasPdfText, setHasPdfText] = useState(false);
  const [speechPreparing, setSpeechPreparing] = useState(false);
  const [speechState, setSpeechState] = useState<PdfSpeechState>('idle');
  const [speechWaitingForText, setSpeechWaitingForText] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speechAvailable, setSpeechAvailable] = useState(true);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [speechRate, setSpeechRate] = useState(1);

  const availableVoicesByLocale = useMemo(() => {
    const voicesByLocale = new Map<string, SpeechSynthesisVoice[]>(
      CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES.map(({ code }) => [code.toLowerCase(), []])
    );
    for (const voice of availableVoices) {
      voicesByLocale.get(voice.lang.toLowerCase())?.push(voice);
    }
    return voicesByLocale;
  }, [availableVoices]);

  voicesRef.current = availableVoices;
  selectedVoiceRef.current = selectedVoice;
  speechRateRef.current = speechRate;

  const updateSpeechState = useCallback((nextState: PdfSpeechState) => {
    speechStateRef.current = nextState;
    setSpeechState(nextState);
  }, []);

  const speakNextChunk = useCallback(() => {
    if (speechIndexRef.current >= speechChunksRef.current.length) {
      speechUtteranceActiveRef.current = false;
      if (!speechExtractionCompleteRef.current) {
        setSpeechWaitingForText(true);
        return;
      }
      setSpeechWaitingForText(false);
      setSpeechPreparing(false);
      updateSpeechState('idle');
      return;
    }

    setSpeechWaitingForText(false);
    setSpeechPreparing(false);
    const utterance = new window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.UTTERANCE_PROPERTY](
      speechChunksRef.current[speechIndexRef.current]
    );
    speechUtteranceActiveRef.current = true;
    utterance.rate = speechRateRef.current;
    utterance.voice =
      voicesRef.current.find((voice) => getPdfSpeechVoiceKey(voice) === selectedVoiceRef.current) ??
      voicesRef.current.find((voice) => voice.default) ??
      null;
    utterance.onend = () => {
      speechUtteranceActiveRef.current = false;
      speechIndexRef.current += 1;
      speakNextChunk();
    };
    utterance.onerror = (event) => {
      speechUtteranceActiveRef.current = false;
      if (
        speechChunksRef.current.length === 0 ||
        event.error === 'canceled' ||
        event.error === 'interrupted'
      ) return;
      setSpeechError('Audio playback stopped. Please try again.');
      updateSpeechState('idle');
    };
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].speak(utterance);
  }, [updateSpeechState]);

  const restartCurrentSpeechChunk = useCallback((resume: boolean) => {
    if (speechChunksRef.current.length === 0) return;
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    speechUtteranceActiveRef.current = false;
    speakNextChunk();
    if (!resume) {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].pause();
      updateSpeechState('paused');
    }
  }, [speakNextChunk, updateSpeechState]);

  const cachePdfPageText = useCallback((
    pageNumber: number,
    pageText: string,
    generation = sourceGenerationRef.current
  ) => {
    if (generation !== sourceGenerationRef.current) return;
    const chunks = splitPdfSpeechText(pageText);
    speechChunksByPageRef.current[pageNumber - 1] = chunks;
    if (chunks.length > 0) {
      hasPdfTextRef.current = true;
      setHasPdfText(true);
      setSpeechError(null);
      if (audioPreparationReadyRef.current) setSpeechPreparing(false);
    }
  }, []);

  const getSpeechChunksForPage = useCallback(async (pageNumber: number): Promise<string[]> => {
    const existingChunks = speechChunksByPageRef.current[pageNumber - 1];
    if (existingChunks !== undefined) return existingChunks;
    const loadPageText = pageTextLoaderRef.current;
    if (!loadPageText) return [];

    const generation = sourceGenerationRef.current;
    const pageText = await loadPageText(pageNumber);
    if (generation !== sourceGenerationRef.current) return [];
    cachePdfPageText(pageNumber, pageText, generation);
    return speechChunksByPageRef.current[pageNumber - 1] ?? [];
  }, [cachePdfPageText]);

  const configurePdfAudio = useCallback((
    pageCount: number,
    loadPageText: PdfPageTextLoader,
    generation: number
  ) => {
    if (generation !== sourceGenerationRef.current) return;
    pageCountRef.current = pageCount;
    pageTextLoaderRef.current = loadPageText;
    audioPreparationReadyRef.current = true;
    if (hasPdfTextRef.current) setSpeechPreparing(false);

    const prepareInitialAudio = async () => {
      const initialPageLimit = Math.min(CONTENT_FILE_VIEWER_PDF.initialAudioPages, pageCount);
      for (let pageNumber = 1; pageNumber <= initialPageLimit; pageNumber += 1) {
        if (generation !== sourceGenerationRef.current) return;
        try {
          await getSpeechChunksForPage(pageNumber);
          if (generation !== sourceGenerationRef.current) return;
          initialAudioPreparedThroughRef.current = pageNumber;
        } catch (error) {
          if (generation === sourceGenerationRef.current) {
            console.error(`Failed to prepare PDF audio for page ${pageNumber}:`, error);
          }
        }
        if (generation !== sourceGenerationRef.current) return;
        await yieldToBrowser();
      }
      if (generation !== sourceGenerationRef.current) return;
      if (speechStateRef.current === 'idle') setSpeechPreparing(false);
      if (initialAudioPreparedThroughRef.current >= pageCount && !hasPdfTextRef.current) {
        setSpeechError('This PDF does not contain readable text to play as audio.');
      }
    };

    initialAudioPreparationRef.current = prepareInitialAudio();
    void initialAudioPreparationRef.current.catch((error: unknown) => {
      if (generation !== sourceGenerationRef.current) return;
      console.error('Failed to prepare initial PDF audio text:', error);
      setSpeechPreparing(false);
    });
  }, [getSpeechChunksForPage]);

  const prepareSpeechFromPage = useCallback(async (startPage: number, session: number) => {
    await initialAudioPreparationRef.current;
    if (session !== speechSessionRef.current) return;

    for (let pageNumber = startPage; pageNumber <= pageCountRef.current; pageNumber += 1) {
      if (session !== speechSessionRef.current || speechStateRef.current === 'idle') return;

      let chunks: string[];
      try {
        chunks = await getSpeechChunksForPage(pageNumber);
      } catch (error) {
        if (session !== speechSessionRef.current) return;
        console.error(`Failed to prepare PDF audio for page ${pageNumber}:`, error);
        setSpeechError('Audio could not be prepared for this page. Please try again.');
        setSpeechPreparing(false);
        updateSpeechState('idle');
        return;
      }
      if (session !== speechSessionRef.current) return;

      if (chunks.length > 0) {
        speechChunksRef.current.push(...chunks);
        if (speechStateRef.current === 'speaking' && !speechUtteranceActiveRef.current) {
          speakNextChunk();
        }
      }
      await yieldToBrowser();
    }

    if (session !== speechSessionRef.current) return;
    speechExtractionCompleteRef.current = true;
    setSpeechPreparing(false);
    if (speechChunksRef.current.length === 0) {
      setSpeechError('No readable text is available on this or following pages.');
      updateSpeechState('idle');
    } else if (speechStateRef.current === 'speaking' && !speechUtteranceActiveRef.current) {
      speakNextChunk();
    }
  }, [getSpeechChunksForPage, speakNextChunk, updateSpeechState]);

  const togglePdfSpeech = useCallback((startPage: number) => {
    const speechApi = CONTENT_FILE_VIEWER_PDF_SPEECH_API;
    if (!(speechApi.SYNTHESIS_PROPERTY in window) || !(speechApi.UTTERANCE_PROPERTY in window)) {
      setSpeechError('Audio playback is not supported by this browser.');
      return;
    }
    if (availableVoices.length === 0) {
      setSpeechError(CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL);
      return;
    }
    if (speechStateRef.current === 'speaking') {
      window[speechApi.SYNTHESIS_PROPERTY].pause();
      updateSpeechState('paused');
      return;
    }
    if (speechStateRef.current === 'paused') {
      window[speechApi.SYNTHESIS_PROPERTY].resume();
      updateSpeechState('speaking');
      if (!speechUtteranceActiveRef.current && speechIndexRef.current < speechChunksRef.current.length) {
        speakNextChunk();
      }
      return;
    }
    if (!hasPdfTextRef.current) {
      setSpeechError('No readable text was found in this PDF.');
      return;
    }

    speechSessionRef.current += 1;
    const session = speechSessionRef.current;
    speechChunksRef.current = [];
    speechIndexRef.current = 0;
    speechExtractionCompleteRef.current = false;
    setSpeechError(null);
    setSpeechWaitingForText(true);
    setSpeechPreparing(true);
    window[speechApi.SYNTHESIS_PROPERTY].cancel();
    speechUtteranceActiveRef.current = false;
    updateSpeechState('speaking');
    speakNextChunk();
    void prepareSpeechFromPage(startPage, session);
  }, [availableVoices.length, prepareSpeechFromPage, speakNextChunk, updateSpeechState]);

  const stopPdfSpeech = useCallback(() => {
    speechSessionRef.current += 1;
    speechChunksRef.current = [];
    speechIndexRef.current = 0;
    speechUtteranceActiveRef.current = false;
    setSpeechWaitingForText(false);
    setSpeechPreparing(false);
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY]?.cancel();
    updateSpeechState('idle');
  }, [updateSpeechState]);

  const resetPdfSpeech = useCallback((): number => {
    sourceGenerationRef.current += 1;
    speechSessionRef.current += 1;
    speechChunksRef.current = [];
    speechChunksByPageRef.current = [];
    speechIndexRef.current = 0;
    pageCountRef.current = 0;
    pageTextLoaderRef.current = null;
    initialAudioPreparedThroughRef.current = 0;
    speechExtractionCompleteRef.current = false;
    hasPdfTextRef.current = false;
    audioPreparationReadyRef.current = false;
    speechUtteranceActiveRef.current = false;
    initialAudioPreparationRef.current = Promise.resolve();
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY]?.cancel();
    setSpeechPreparing(true);
    setHasPdfText(false);
    setSpeechWaitingForText(false);
    setSpeechError(null);
    updateSpeechState('idle');
    return sourceGenerationRef.current;
  }, [updateSpeechState]);

  const changePdfSpeechVoice = useCallback((voiceKey: string) => {
    selectedVoiceRef.current = voiceKey;
    setSelectedVoice(voiceKey);
    if (speechStateRef.current !== 'idle') {
      restartCurrentSpeechChunk(speechStateRef.current === 'speaking');
    }
  }, [restartCurrentSpeechChunk]);

  const changePdfSpeechRate = useCallback((rate: number) => {
    speechRateRef.current = rate;
    setSpeechRate(rate);
    if (speechStateRef.current !== 'idle') {
      restartCurrentSpeechChunk(speechStateRef.current === 'speaking');
    }
  }, [restartCurrentSpeechChunk]);

  useEffect(() => {
    const speechApi = CONTENT_FILE_VIEWER_PDF_SPEECH_API;
    const isSpeechSupported =
      speechApi.SYNTHESIS_PROPERTY in window &&
      speechApi.UTTERANCE_PROPERTY in window;
    setSpeechAvailable(isSpeechSupported);
    if (!isSpeechSupported) return;

    const updateAvailableVoices = () => {
      const voices = window[speechApi.SYNTHESIS_PROPERTY]
        .getVoices()
        .filter(isSupportedPdfSpeechVoice);
      setAvailableVoices(voices);
      setSelectedVoice((currentVoiceKey) => {
        if (voices.some((voice) => getPdfSpeechVoiceKey(voice) === currentVoiceKey)) {
          return currentVoiceKey;
        }
        const preferredVoice = voices.find((voice) => voice.default) ?? voices[0];
        return preferredVoice ? getPdfSpeechVoiceKey(preferredVoice) : '';
      });
    };

    updateAvailableVoices();
    window[speechApi.SYNTHESIS_PROPERTY].addEventListener(
      speechApi.VOICES_CHANGED_EVENT,
      updateAvailableVoices
    );
    return () => {
      window[speechApi.SYNTHESIS_PROPERTY].removeEventListener(
        speechApi.VOICES_CHANGED_EVENT,
        updateAvailableVoices
      );
    };
  }, []);

  useEffect(() => () => {
    speechChunksRef.current = [];
    speechChunksByPageRef.current = [];
    if (CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY in window) {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    }
  }, []);

  return {
    availableVoices,
    availableVoicesByLocale,
    cachePdfPageText,
    changePdfSpeechRate,
    changePdfSpeechVoice,
    configurePdfAudio,
    hasPdfText,
    resetPdfSpeech,
    selectedVoice,
    setSpeechPreparing,
    speechAvailable,
    speechError,
    speechPreparing,
    speechRate,
    speechState,
    speechWaitingForText,
    stopPdfSpeech,
    togglePdfSpeech,
  };
}
