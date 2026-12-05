import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Square, VolumeX, X } from 'lucide-react';
import type { AppSettings, OrbState } from '../../types/chat';
import { HawxOrb } from '../orb/HawxOrb';
import { speakText, stopSpeaking } from '../../services/ttsService';
import { getSpeechCodeForLanguage } from '../../utils/languages';
import './VoiceModeOverlay.css';

interface VoiceModeOverlayProps {
  isOpen: boolean;
  settings: AppSettings;
  onSendVoiceTurn: (transcript: string, signal: AbortSignal) => Promise<string>;
  onExit: () => void;
}

type VoicePhase = 'listening' | 'thinking' | 'speaking' | 'muted' | 'ended' | 'error';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionInstance) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const VoiceModeOverlay: React.FC<VoiceModeOverlayProps> = ({
  isOpen,
  settings,
  onSendVoiceTurn,
  onExit,
}) => {
  const [phase, setPhase] = useState<VoicePhase>('listening');
  const [isMuted, setIsMuted] = useState(false);
  const [userTranscript, setUserTranscript] = useState('');
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const isActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const phaseRef = useRef<VoicePhase>('listening');
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const updatePhase = useCallback((next: VoicePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const cleanupAll = useCallback(() => {
    isActiveRef.current = false;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    stopSpeaking();
    stopAudioMeter();
  }, [stopAudioMeter]);

  const startListeningLoop = useCallback(() => {
    if (!isActiveRef.current || isMutedRef.current) return;

    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setErrorMessage(
        'Continuous Voice Mode requires the Web SpeechRecognition API, which is supported in Chrome, Edge, and Safari.'
      );
      updatePhase('error');
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }

    const rec = new SpeechRec();
    rec.lang = getSpeechCodeForLanguage(settings.language, settings.speechLang);
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalTranscript = '';
    let handledResult = false;

    rec.onstart = () => {
      if (!isActiveRef.current) return;
      setErrorMessage(null);
      updatePhase('listening');
    };

    rec.onresult = (event: any) => {
      if (!isActiveRef.current) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscript += `${text} `;
        } else {
          interim += text;
        }
      }
      const combined = (finalTranscript + interim).trim();
      setUserTranscript(combined);
    };

    rec.onerror = (event: any) => {
      if (!isActiveRef.current) return;
      const err = event?.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        setErrorMessage(
          'Microphone permission was denied. Please allow microphone access in your browser and try again.'
        );
        updatePhase('error');
        return;
      }
      if (err === 'no-speech' || err === 'aborted') {
        return; // onend will restart if still active
      }
      setErrorMessage(`Voice recognition issue: ${err}`);
    };

    rec.onend = async () => {
      if (!isActiveRef.current || isMutedRef.current) return;
      const spoken = finalTranscript.trim();
      if (!spoken) {
        // Nobody spoke yet; gently resume listening
        if (phaseRef.current === 'listening') {
          setTimeout(() => {
            if (isActiveRef.current && !isMutedRef.current && phaseRef.current === 'listening') {
              startListeningLoop();
            }
          }, 220);
        }
        return;
      }

      if (handledResult) return;
      handledResult = true;

      setUserTranscript(spoken);
      setAssistantTranscript('');
      updatePhase('thinking');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const reply = await onSendVoiceTurn(spoken, controller.signal);
        if (!isActiveRef.current || controller.signal.aborted) return;

        setAssistantTranscript(reply);
        updatePhase('speaking');

        speakText({
          text: reply,
          lang: getSpeechCodeForLanguage(settings.language, settings.speechLang),
          voiceURI: settings.ttsVoiceURI,
          rate: settings.ttsRate,
          onEnd: () => {
            if (!isActiveRef.current) return;
            if (isMutedRef.current) {
              updatePhase('muted');
            } else {
              startListeningLoop();
            }
          },
          onError: () => {
            if (!isActiveRef.current) return;
            if (!isMutedRef.current) startListeningLoop();
          },
        });
      } catch (err) {
        if (!isActiveRef.current || controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Failed to get a response from HAWX.';
        setErrorMessage(msg);
        updatePhase('error');
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      setTimeout(() => {
        if (isActiveRef.current && !isMutedRef.current) startListeningLoop();
      }, 400);
    }
  }, [onSendVoiceTurn, settings.language, settings.speechLang, settings.ttsRate, settings.ttsVoiceURI, updatePhase]);

  // Initialize voice mode when opened
  useEffect(() => {
    if (!isOpen) {
      cleanupAll();
      return;
    }

    isActiveRef.current = true;
    isMutedRef.current = false;
    setIsMuted(false);
    setUserTranscript('');
    setAssistantTranscript('');
    setErrorMessage(null);

    const initMicAndStart = async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!isActiveRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          micStreamRef.current = stream;

          // Subtle live audio level meter for listening reactivity
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);

            const tick = () => {
              if (!isActiveRef.current) return;
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) sum += data[i];
              const avg = sum / data.length / 128;
              setAudioLevel(Math.min(1, avg));
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          }
        }
        startListeningLoop();
      } catch {
        setErrorMessage(
          'Microphone permission was denied or no microphone was found. Please grant permission to use Voice Mode.'
        );
        updatePhase('error');
      }
    };

    initMicAndStart();

    return () => {
      cleanupAll();
    };
  }, [isOpen, cleanupAll, startListeningLoop, updatePhase]);

  if (!isOpen) return null;

  const orbState: OrbState =
    phase === 'listening'
      ? 'listening'
      : phase === 'thinking'
        ? 'thinking'
        : phase === 'speaking'
          ? 'speaking'
          : 'idle';

  const statusText =
    phase === 'listening'
      ? 'Listening...'
      : phase === 'thinking'
        ? 'Thinking...'
        : phase === 'speaking'
          ? 'Speaking...'
          : phase === 'muted'
            ? 'Microphone Muted'
            : phase === 'ended'
              ? 'Conversation Ended'
              : 'Voice Attention Needed';

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (phase === 'listening') updatePhase('muted');
    } else {
      if (phase === 'muted' || phase === 'ended' || phase === 'error') {
        startListeningLoop();
      }
    }
  };

  const handleInterruptAndSpeak = () => {
    // Interruption / Barge-in: stop HAWX speaking or thinking immediately and listen
    abortControllerRef.current?.abort();
    stopSpeaking();
    isMutedRef.current = false;
    setIsMuted(false);
    startListeningLoop();
  };

  const handleEndConversation = () => {
    cleanupAll();
    updatePhase('ended');
  };

  const handleExit = () => {
    cleanupAll();
    onExit();
  };

  return (
    <div className="hawx-voice-overlay" role="dialog" aria-modal="true" aria-label="HAWX Voice Mode">
      <div className="hawx-voice-topbar">
        <div className="hawx-voice-brand">
          <span className="hawx-brand-dot" />
          <span>HAWX VOICE CONVERSATION</span>
        </div>
        <button
          type="button"
          className="hawx-voice-exit-x"
          onClick={handleExit}
          title="Exit voice mode"
          aria-label="Exit voice mode"
        >
          <X size={20} />
        </button>
      </div>

      <div className="hawx-voice-center">
        <div
          className="hawx-voice-orb-stage"
          onClick={() => {
            if (phase === 'speaking') handleInterruptAndSpeak();
          }}
          title={phase === 'speaking' ? 'Click to interrupt HAWX and speak' : undefined}
        >
          <HawxOrb
            state={orbState}
            size="xl"
            theme={settings.theme}
            audioLevel={audioLevel}
          />
        </div>

        <div className={`hawx-voice-status-badge phase-${phase}`}>
          <span className="hawx-voice-status-dot" />
          <span>{statusText}</span>
        </div>

        {errorMessage && <div className="hawx-voice-error-box">{errorMessage}</div>}

        <div className="hawx-voice-transcripts">
          {userTranscript && (
            <div className="hawx-voice-line user">
              <span className="label">You:</span> {userTranscript}
            </div>
          )}
          {assistantTranscript && (
            <div className="hawx-voice-line assistant">
              <span className="label">HAWX:</span> {assistantTranscript}
            </div>
          )}
        </div>
      </div>

      <div className="hawx-voice-controls-wrap">
        <div className="hawx-voice-controls">
          <button
            type="button"
            className={`hawx-voice-ctrl-btn ${isMuted ? 'warn' : ''}`}
            onClick={handleToggleMute}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
            <span>{isMuted ? 'Unmute' : 'Mute'}</span>
          </button>

          {phase === 'speaking' && (
            <button
              type="button"
              className="hawx-voice-ctrl-btn interrupt"
              onClick={handleInterruptAndSpeak}
              title="Interrupt HAWX and speak now"
            >
              <VolumeX size={20} />
              <span>Stop &amp; Speak</span>
            </button>
          )}

          {phase === 'ended' || phase === 'error' ? (
            <button
              type="button"
              className="hawx-voice-ctrl-btn primary"
              onClick={() => {
                isActiveRef.current = true;
                isMutedRef.current = false;
                setIsMuted(false);
                setErrorMessage(null);
                startListeningLoop();
              }}
            >
              <Mic size={20} />
              <span>Resume</span>
            </button>
          ) : (
            <button
              type="button"
              className="hawx-voice-ctrl-btn danger"
              onClick={handleEndConversation}
              title="End voice conversation"
            >
              <Square size={18} />
              <span>End</span>
            </button>
          )}

          <button
            type="button"
            className="hawx-voice-ctrl-btn exit"
            onClick={handleExit}
            title="Return to text chat"
          >
            <PhoneOff size={20} />
            <span>Exit Voice</span>
          </button>
        </div>

        <p className="hawx-voice-tech-note">
          Continuous speech loop using browser SpeechRecognition, Gemini streaming responses, and
          natural SpeechSynthesis. Tap &ldquo;Stop &amp; Speak&rdquo; anytime to interrupt.
        </p>
      </div>
    </div>
  );
};
