import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL,
  CONTENT_FILE_VIEWER_PDF_SPEECH_API,
  CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES,
} from '@/lib/contentFileViewer.config';

type PdfSpeechState = 'idle' | 'speaking' | 'paused';
type PdfSpeechPages = string[][];

const SUPPORTED_SPEECH_VOICE_LOCALES = new Set(
  CONTENT_FILE_VIEWER_PDF_VOICE_LANGUAGES.map((language) => language.code.toLowerCase())
);

export function getPdfSpeechVoiceKey(voice: SpeechSynthesisVoice): string {
  return voice.voiceURI || `${voice.name}-${voice.lang}`;
}

function isSupportedPdfSpeechVoice(voice: SpeechSynthesisVoice): boolean {
  return SUPPORTED_SPEECH_VOICE_LOCALES.has(voice.lang.toLowerCase());
}

export function splitPdfSpeechText(text: string, maxLength = 1800): string[] {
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

function getSpeechChunksFromPage(pages: PdfSpeechPages, startPage: number): string[] {
  const chunks: string[] = [];
  for (let pageIndex = startPage - 1; pageIndex < pages.length; pageIndex += 1) {
    chunks.push(...pages[pageIndex]);
  }
  return chunks;
}

export function usePdfSpeech() {
  const speechChunksRef = useRef<string[]>([]);
  const speechChunksByPageRef = useRef<PdfSpeechPages>([]);
  const speechIndexRef = useRef(0);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const selectedVoiceRef = useRef('');
  const speechRateRef = useRef(1);

  const [hasPdfText, setHasPdfText] = useState(false);
  const [speechState, setSpeechState] = useState<PdfSpeechState>('idle');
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

  const speakNextChunk = useCallback(() => {
    if (speechIndexRef.current >= speechChunksRef.current.length) {
      setSpeechState('idle');
      return;
    }

    const utterance = new window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.UTTERANCE_PROPERTY](
      speechChunksRef.current[speechIndexRef.current]
    );
    utterance.rate = speechRateRef.current;
    utterance.voice =
      voicesRef.current.find((voice) => getPdfSpeechVoiceKey(voice) === selectedVoiceRef.current) ??
      voicesRef.current.find((voice) => voice.default) ??
      null;
    utterance.onend = () => {
      speechIndexRef.current += 1;
      speakNextChunk();
    };
    utterance.onerror = (event) => {
      if (speechChunksRef.current.length === 0 || event.error === 'canceled' || event.error === 'interrupted') return;
      setSpeechError('Audio playback stopped. Please try again.');
      setSpeechState('idle');
    };
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].speak(utterance);
  }, []);

  const restartCurrentSpeechChunk = useCallback((resume: boolean) => {
    if (speechChunksRef.current.length === 0) return;
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    speakNextChunk();
    if (!resume) {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].pause();
      setSpeechState('paused');
    }
  }, [speakNextChunk]);

  useEffect(() => {
    const speechApi = CONTENT_FILE_VIEWER_PDF_SPEECH_API;
    setSpeechAvailable(
      speechApi.SYNTHESIS_PROPERTY in window &&
      speechApi.UTTERANCE_PROPERTY in window
    );
    if (!(speechApi.SYNTHESIS_PROPERTY in window)) return;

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

  const setPdfSpeechPages = useCallback((pages: PdfSpeechPages) => {
    speechChunksByPageRef.current = pages;
    const hasReadableText = pages.some((pageChunks) => pageChunks.length > 0);
    setHasPdfText(hasReadableText);
    setSpeechError(
      hasReadableText ? null : 'This PDF does not contain readable text to play as audio.'
    );
  }, []);

  const resetPdfSpeech = useCallback(() => {
    speechChunksRef.current = [];
    speechChunksByPageRef.current = [];
    speechIndexRef.current = 0;
    if (CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY in window) {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    }
    setHasPdfText(false);
    setSpeechState('idle');
    setSpeechError(null);
  }, []);

  const togglePdfSpeech = useCallback((startPage: number) => {
    if (!speechAvailable) {
      setSpeechError('Audio playback is not supported by this browser.');
      return;
    }
    if (availableVoices.length === 0) {
      setSpeechError(CONTENT_FILE_VIEWER_PDF_NO_VOICES_LABEL);
      return;
    }
    if (speechState === 'speaking') {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].pause();
      setSpeechState('paused');
      return;
    }
    if (speechState === 'paused') {
      window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].resume();
      setSpeechState('speaking');
      return;
    }
    if (!hasPdfText) {
      setSpeechError('No readable text was found in this PDF.');
      return;
    }

    const chunks = getSpeechChunksFromPage(speechChunksByPageRef.current, startPage);
    if (chunks.length === 0) {
      setSpeechError('No readable text is available on this or following pages.');
      return;
    }
    speechChunksRef.current = chunks;
    speechIndexRef.current = 0;
    setSpeechError(null);
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    setSpeechState('speaking');
    speakNextChunk();
  }, [availableVoices.length, hasPdfText, speakNextChunk, speechAvailable, speechState]);

  const stopPdfSpeech = useCallback(() => {
    speechChunksRef.current = [];
    speechIndexRef.current = 0;
    window[CONTENT_FILE_VIEWER_PDF_SPEECH_API.SYNTHESIS_PROPERTY].cancel();
    setSpeechState('idle');
  }, []);

  const changePdfSpeechVoice = useCallback((voiceKey: string) => {
    selectedVoiceRef.current = voiceKey;
    setSelectedVoice(voiceKey);
    if (speechState !== 'idle') restartCurrentSpeechChunk(speechState === 'speaking');
  }, [restartCurrentSpeechChunk, speechState]);

  const changePdfSpeechRate = useCallback((rate: number) => {
    speechRateRef.current = rate;
    setSpeechRate(rate);
    if (speechState !== 'idle') restartCurrentSpeechChunk(speechState === 'speaking');
  }, [restartCurrentSpeechChunk, speechState]);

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
    changePdfSpeechRate,
    changePdfSpeechVoice,
    hasPdfText,
    selectedVoice,
    resetPdfSpeech,
    setPdfSpeechPages,
    speechAvailable,
    speechError,
    speechRate,
    speechState,
    stopPdfSpeech,
    togglePdfSpeech,
  };
}
