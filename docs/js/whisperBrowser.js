/**
 * Now Caption — Free In-Browser Whisper AI + Real Hinglish Romanizer + Live Mic Dictation
 */

import {
  autoSegmentWords,
  buildWordsForSegment,
  detectSpeechFromPcm,
  devanagariToHinglish,
  normalizeSegment,
} from '../shared/captionEngine.js';

const cachedPipelines = new Map();

export async function decodeAudioTo16kMono(source) {
  let arrayBuffer;
  if (typeof source === 'string') {
    const resp = await fetch(source);
    if (!resp.ok) throw new Error('Unable to load audio for transcription');
    arrayBuffer = await resp.arrayBuffer();
  } else {
    arrayBuffer = await source.arrayBuffer();
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate: 16000 });
  const decoded = await ctx.decodeAudioData(arrayBuffer);
  const targetLen = Math.ceil(decoded.duration * 16000);
  const offline = new OfflineAudioContext(1, targetLen, 16000);
  const bufferSource = offline.createBufferSource();
  bufferSource.buffer = decoded;
  bufferSource.connect(offline.destination);
  bufferSource.start(0);
  const rendered = await offline.startRendering();
  await ctx.close().catch(() => {});
  return {
    samples: rendered.getChannelData(0),
    duration: decoded.duration,
  };
}

/**
 * Compute normalized 96-bar waveform directly from decoded 16kHz PCM in the browser.
 */
export function computeWaveformFromSamples(samples, bars = 96) {
  if (!samples || samples.length === 0) return Array.from({ length: bars }, () => 0.15);
  const step = Math.max(1, Math.floor(samples.length / bars));
  const peaks = [];
  let maxP = 0.001;
  for (let b = 0; b < bars; b++) {
    const start = b * step;
    const end = Math.min(samples.length, start + step);
    let sumSq = 0;
    for (let i = start; i < end; i++) sumSq += samples[i] * samples[i];
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    if (rms > maxP) maxP = rms;
    peaks.push(rms);
  }
  return peaks.map((p) => Number(Math.max(0.06, Math.min(1, p / maxP)).toFixed(3)));
}

/**
 * Run OpenAI Whisper locally inside the browser (100% Free, Zero API Key).
 * - For 'hinglish': transcribes in Hindi ('transcribe', never 'translate') and converts Devanagari -> crisp Hinglish!
 * - For 'hi-IN': transcribes in Hindi Devanagari.
 */
export async function transcribeWithLocalBrowserWhisper(
  audioSource,
  { language = 'hinglish', modelSize = 'base', wordsPerLine = 3, onProgress } = {}
) {
  const modelId = modelSize === 'tiny' ? 'Xenova/whisper-tiny' : 'Xenova/whisper-base';

  if (onProgress) onProgress(8, `Loading free ${modelSize.toUpperCase()} Whisper AI…`);

  if (!cachedPipelines.has(modelId)) {
    const { pipeline, env } = await import(
      'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js'
    );
    env.allowLocalModels = false;
    const pipe = await pipeline('automatic-speech-recognition', modelId, {
      dtype: 'q8',
      progress_callback: (info) => {
        if (info?.progress && onProgress) {
          onProgress(
            Math.min(55, Math.round(10 + info.progress * 0.45)),
            `Downloading free AI model (${Math.round(info.progress)}%)…`
          );
        }
      },
    });
    cachedPipelines.set(modelId, pipe);
  }
  const transcriber = cachedPipelines.get(modelId);

  if (onProgress) onProgress(60, 'Extracting 16kHz audio & speech waveform…');
  const { samples, duration } = await decodeAudioTo16kMono(audioSource);
  const waveform = computeWaveformFromSamples(samples, 96);
  const speechRegions = detectSpeechFromPcm(samples, 16000);

  if (onProgress) onProgress(75, 'Transcribing original speech (No translation)…');
  const langMap = {
    'hinglish': 'hindi',
    'hi-IN': 'hindi',
    'ta-IN': 'tamil',
    'te-IN': 'telugu',
    'bn-IN': 'bengali',
    'mr-IN': 'marathi',
    'gu-IN': 'gujarati',
    'kn-IN': 'kannada',
    'ml-IN': 'malayalam',
    'pa-IN': 'punjabi',
    'ur-IN': 'urdu',
    'en-IN': 'english',
  };
  const whisperLang = langMap[language] || 'hindi';

  const result = await transcriber(samples, {
    chunk_length_s: 25,
    stride_length_s: 4,
    language: whisperLang,
    task: 'transcribe',
    return_timestamps: true,
  });

  if (onProgress) onProgress(95, 'Formatting Hinglish & word timestamps…');

  const toTargetScript = (txt) => (language === 'hinglish' ? devanagariToHinglish(txt) : txt);
  const chunks = result.chunks || [];
  const words = [];

  if (chunks.length > 0) {
    for (const c of chunks) {
      const raw = (c.text || '').trim();
      const text = toTargetScript(raw).trim();
      if (!text) continue;
      const start = c.timestamp?.[0] ?? 0;
      const end = c.timestamp?.[1] ?? Math.min(duration, start + 2.5);
      words.push(...buildWordsForSegment(text, start, end));
    }
  } else if (result.text && result.text.trim()) {
    const clean = toTargetScript(result.text.trim());
    words.push(...buildWordsForSegment(clean, 0.2, Math.max(2, duration - 0.2)));
  }

  const fullText = toTargetScript(result.text || '').trim();
  const segments = words.length > 0
    ? autoSegmentWords(words, wordsPerLine)
    : [normalizeSegment({ start: 0.2, end: Math.max(2, duration - 0.2), text: fullText || 'Speech transcribed' }, 0)];

  if (onProgress) onProgress(100, 'Transcription complete!');
  return { text: fullText, segments, waveform, speechRegions, duration };
}

/**
 * Live Microphone Dictation using browser Web Speech API.
 * Uses 'hi-IN' + Hinglish romanizer when language === 'hinglish' so Hinglish works natively!
 */
export function startLiveMicDictation({ language = 'hinglish', onSegment, onError, onEnd }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    if (onError) onError(new Error('Live Speech Recognition is not supported in this browser. Try Chrome or use Auto-Caption / Script Sync.'));
    return null;
  }

  const rec = new SpeechRec();
  rec.lang = language === 'hinglish' ? 'hi-IN' : language;
  rec.continuous = true;
  rec.interimResults = false;

  const startedAt = performance.now();
  let lastEnd = 0;

  rec.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (!event.results[i].isFinal) continue;
      let text = event.results[i][0].transcript.trim();
      if (!text) continue;
      if (language === 'hinglish') text = devanagariToHinglish(text);
      const nowSec = (performance.now() - startedAt) / 1000;
      const start = Math.max(lastEnd, nowSec - Math.max(1.2, text.split(/\s+/).length * 0.35));
      const end = Math.max(start + 0.6, nowSec);
      lastEnd = end;
      if (onSegment) onSegment(normalizeSegment({ start, end, text }));
    }
  };

  rec.onerror = (e) => { if (onError) onError(new Error(e.error || 'Microphone error')); };
  rec.onend = () => { if (onEnd) onEnd(); };
  rec.start();
  return rec;
}
