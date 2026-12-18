/**
 * Now Caption — Shared Caption, Timing, Viral Hook & ASS Subtitle Engine
 * Pure ES module usable in both Node.js backend and Browser frontend.
 */

const POWER_WORDS = new Set([
  'free', 'zero', 'secret', 'secrets', 'viral', 'hack', 'hacks', 'mistake',
  'mistakes', 'stop', 'wait', 'watch', 'never', 'always', 'best', 'top',
  'money', 'crore', 'lakh', 'rupees', 'bhai', 'dost', 'yaar', 'sach',
  'kaise', 'kyun', 'kya', 'ekdum', 'abhi', 'turant', 'asli', 'jugaad',
  'shocking', 'crazy', 'insane', 'truth', 'guarantee', 'bonus', 'pro',
  'ai', '10x', '100%', 'fast', 'magic', 'boom', 'honestly', 'literally',
  'badiya', 'kamaal', 'zabardast', 'dhamaka', 'sahi', 'bilkul', 'mast',
]);

const EMOJI_MAP = [
  [/^(viral|fire|lit|dhamaka|kamaal|crazy|insane|banger)$/i, '🔥'],
  [/^(free|zero|muft|0)$/i, '🎁'],
  [/^(money|crore|lakh|rupees|paisa|income|rich|cash)$/i, '💰'],
  [/^(secret|hack|hacks|jugaad|trick|tricks|raaz)$/i, '🤫'],
  [/^(fast|10x|turant|abhi|instant|speed|rocket)$/i, '⚡'],
  [/^(stop|wait|ruko|watch|dekho|listen|suno)$/i, '👀'],
  [/^(100%|best|top|pro|perfect|sahi|bilkul|mast)$/i, '💯'],
  [/^(shocking|mind|mindblowing|wow|omg|arey)$/i, '🤯'],
  [/^(ai|magic|future|smart|tech)$/i, '✨'],
  [/^(goal|growth|grow|views|followers|subscribers)$/i, '🚀'],
];

export function pickEmojiForWord(rawWord) {
  const clean = String(rawWord || '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%]+$/gu, '');
  if (!clean) return '';
  for (const [re, emoji] of EMOJI_MAP) {
    if (re.test(clean)) return emoji;
  }
  return '';
}

const HINGLISH_LEXICON = {
  'मैं': 'main', 'मै': 'main', 'मे': 'me', 'में': 'mein', 'हूँ': 'hoon', 'हूं': 'hoon',
  'है': 'hai', 'हैं': 'hain', 'हो': 'ho', 'था': 'tha', 'थी': 'thi', 'थे': 'the',
  'नहीं': 'nahi', 'नही': 'nahi', 'ना': 'na', 'मत': 'mat',
  'क्या': 'kya', 'क्यों': 'kyun', 'क्योंकि': 'kyunki', 'कैसे': 'kaise', 'कब': 'kab', 'कहाँ': 'kahan', 'कौन': 'kaun',
  'ये': 'ye', 'यह': 'yeh', 'वो': 'wo', 'वह': 'woh', 'इस': 'is', 'उस': 'us', 'इन': 'in', 'उन': 'un',
  'भाई': 'bhai', 'यार': 'yaar', 'दोस्त': 'dost', 'लोग': 'log', 'सब': 'sab', 'सबको': 'sabko',
  'और': 'aur', 'या': 'ya', 'लेकिन': 'lekin', 'मगर': 'magar', 'पर': 'par', 'अगर': 'agar', 'तो': 'toh',
  'भी': 'bhi', 'ही': 'hi', 'तक': 'tak', 'बस': 'bas', 'सिर्फ': 'sirf', 'एकदम': 'ekdum', 'बिल्कुल': 'bilkul',
  'बहुत': 'bahut', 'ज़्यादा': 'zyada', 'ज्यादा': 'zyada', 'कम': 'kam', 'अच्छा': 'accha', 'सही': 'sahi', 'गलत': 'galat',
  'का': 'ka', 'के': 'ke', 'की': 'ki', 'को': 'ko', 'से': 'se', 'ने': 'ne', 'लिए': 'liye', 'साथ': 'saath',
  'कर': 'kar', 'करो': 'karo', 'करना': 'karna', 'करते': 'karte', 'किया': 'kiya', 'होगा': 'hoga', 'होगी': 'hogi',
  'रहा': 'raha', 'रही': 'rahi', 'रहे': 'rahe', 'जाता': 'jaata', 'जाती': 'jaati', 'मिलता': 'milta', 'मिलते': 'milte',
  'आप': 'aap', 'आपका': 'aapka', 'आपको': 'aapko', 'तुम': 'tum', 'हम': 'hum', 'मेरा': 'mera', 'मेरी': 'meri', 'मेरे': 'mere',
  'अपना': 'apna', 'अपनी': 'apni', 'अपने': 'apne', 'कुछ': 'kuch', 'कोई': 'koi', 'अभी': 'abhi', 'यहाँ': 'yahan', 'वहाँ': 'wahan',
  'फिर': 'phir', 'पहले': 'pehle', 'बाद': 'baad', 'आज': 'aaj', 'कल': 'kal', 'अब': 'ab', 'जब': 'jab', 'तब': 'tab',
  'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'chaar', 'पाँच': 'paanch', 'सच': 'sach', 'झूठ': 'jhooth',
  'काम': 'kaam', 'बात': 'baat', 'चीज़': 'cheez', 'तरीका': 'tareeka', 'वीडियो': 'video', 'रील': 'reel', 'रील्स': 'reels',
  'फ्री': 'free', 'ट्रिक': 'trick', 'वायरल': 'viral', 'कैप्शन': 'caption', 'एडिट': 'edit', 'सिंपल': 'simple',
  'बताता': 'batata', 'बताती': 'batati', 'देखो': 'dekho', 'सुनो': 'suno', 'रुको': 'ruko', 'पता': 'pata', 'होनी': 'honi', 'चाहिए': 'chahiye',
};

const DEVA_CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f', 'य़': 'y',
  'ळ': 'l',
};

const DEVA_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'अं': 'an', 'अः': 'ah',
  'ऑ': 'o', 'ॲ': 'ae',
};

const DEVA_MATRAS = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

function romanizeDevanagariWord(word) {
  if (!/[\u0900-\u097F]/.test(word)) return word;
  const match = word.match(/^([^\u0900-\u097F]*)([\u0900-\u097F]+)([^\u0900-\u097F]*)$/);
  if (!match) {
    return word.split(/([^\u0900-\u097F]+)/).map((part) => (/[\u0900-\u097F]/.test(part) ? romanizeDevanagariWord(part) : part)).join('');
  }
  const [, prefix, core, suffix] = match;
  if (HINGLISH_LEXICON[core]) {
    return `${prefix}${HINGLISH_LEXICON[core]}${suffix}`;
  }

  let out = '';
  const chars = Array.from(core);
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    // Combine nukta with previous consonant if present
    if (i + 1 < chars.length && chars[i + 1] === '़') {
      ch = ch + '़';
      i++;
    }

    if (DEVA_VOWELS[ch]) {
      out += DEVA_VOWELS[ch];
      continue;
    }

    if (DEVA_CONSONANTS[ch]) {
      out += DEVA_CONSONANTS[ch];
      const next = chars[i + 1];
      if (next === '्') {
        i++; // virama suppresses inherent 'a'
      } else if (next && DEVA_MATRAS[next]) {
        out += DEVA_MATRAS[next];
        i++;
      } else if (next && next !== 'ं' && next !== 'ँ' && next !== 'ः') {
        // Inherent schwa only inside the word, suppressed at word end
        const isLastConsonant = i === chars.length - 1;
        if (!isLastConsonant) out += 'a';
      } else if (next === 'ं' || next === 'ँ') {
        out += 'a';
      }
      continue;
    }

    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
    } else if (ch === 'ः') {
      out += 'h';
    } else if (ch === '।') {
      out += '.';
    } else if (DEVA_MATRAS[ch]) {
      out += DEVA_MATRAS[ch];
    }
  }
  return `${prefix}${out}${suffix}`;
}

/**
 * Transliterate Hindi Devanagari text into clean, natural Romanized Hinglish
 * while leaving English words, numbers, and punctuation untouched.
 */
export function devanagariToHinglish(text) {
  return String(text || '')
    .split(/(\s+)/)
    .map((tok) => (/^\s+$/.test(tok) ? tok : romanizeDevanagariWord(tok)))
    .join('')
    .replace(/।/g, '.');
}

/**
 * Detect speech regions directly from 16kHz Float32Array PCM samples in browser.
 */
export function detectSpeechFromPcm(samples, sampleRate = 16000) {
  if (!samples || samples.length === 0) return [];
  const winSize = Math.max(1, Math.floor(sampleRate * 0.05)); // 50ms windows
  const energies = [];
  let maxE = 0;
  for (let i = 0; i < samples.length; i += winSize) {
    let sum = 0;
    const end = Math.min(samples.length, i + winSize);
    for (let j = i; j < end; j++) sum += samples[j] * samples[j];
    const rms = Math.sqrt(sum / Math.max(1, end - i));
    if (rms > maxE) maxE = rms;
    energies.push(rms);
  }
  const threshold = Math.max(0.012, maxE * 0.14);
  const regions = [];
  let activeStart = null;
  energies.forEach((e, idx) => {
    const t = idx * 0.05;
    if (e >= threshold && activeStart === null) {
      activeStart = t;
    } else if (e < threshold && activeStart !== null) {
      if (t - activeStart >= 0.15) {
        regions.push({ start: Number(activeStart.toFixed(3)), end: Number(t.toFixed(3)) });
      }
      activeStart = null;
    }
  });
  if (activeStart !== null) {
    const endT = samples.length / sampleRate;
    if (endT - activeStart >= 0.15) {
      regions.push({ start: Number(activeStart.toFixed(3)), end: Number(endT.toFixed(3)) });
    }
  }
  return regions;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function uid(prefix = 'seg') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function isPowerWord(rawWord) {
  const clean = String(rawWord || '')
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%]+$/gu, '');
  if (!clean) return false;
  if (POWER_WORDS.has(clean)) return true;
  if (/\d/.test(clean) && clean.length <= 8) return true;
  if (/[!?]{1,3}$/.test(String(rawWord))) return true;
  return false;
}

export function formatTimestampSrt(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const carry = ms === 1000 ? 1 : 0;
  const finalMs = ms === 1000 ? 0 : ms;
  const totalSec = Math.floor(safe) + carry;
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(finalMs).padStart(3, '0')}`;
}

export function formatTimestampVtt(seconds) {
  return formatTimestampSrt(seconds).replace(',', '.');
}

export function formatTimestampAss(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function parseTimecode(tc) {
  const clean = String(tc || '').trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(clean) || 0;
}

/**
 * Distribute word timestamps across a segment when only segment start/end exist.
 */
export function buildWordsForSegment(text, start, end) {
  const tokens = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const totalDur = Math.max(0.15, end - start);
  const weights = tokens.map((t) => {
    const base = Math.max(2, t.replace(/[^\p{L}\p{N}]/gu, '').length);
    const pauseBoost = /[,.;:!?।]$/.test(t) ? 2.5 : 0;
    return base + pauseBoost;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = start;
  return tokens.map((word, idx) => {
    const dur = (weights[idx] / totalWeight) * totalDur;
    const wStart = cursor;
    const wEnd = idx === tokens.length - 1 ? end : cursor + dur;
    cursor = wEnd;
    return {
      text: word,
      start: Number(wStart.toFixed(3)),
      end: Number(wEnd.toFixed(3)),
      emphasis: isPowerWord(word),
    };
  });
}

export function normalizeSegment(seg, index = 0) {
  const start = Math.max(0, Number(seg.start) || 0);
  const end = Math.max(start + 0.15, Number(seg.end) || start + 1.5);
  const text = String(seg.text || '').trim();
  const words = Array.isArray(seg.words) && seg.words.length > 0
    ? seg.words.map((w) => ({
        text: String(w.text || w.word || '').trim(),
        start: Number(w.start ?? start),
        end: Number(w.end ?? end),
        emphasis: w.emphasis ?? isPowerWord(w.text || w.word || ''),
      })).filter((w) => w.text)
    : buildWordsForSegment(text, start, end);

  return {
    id: seg.id || uid(`seg${index}`),
    start: Number(start.toFixed(3)),
    end: Number(end.toFixed(3)),
    text: text || words.map((w) => w.text).join(' '),
    words,
  };
}

export function parseSrt(srtText) {
  const blocks = String(srtText || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n{2,}/);
  const segments = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const tcIdx = lines.findIndex((l) => l.includes('-->'));
    if (tcIdx === -1) continue;
    const [rawStart, rawEnd] = lines[tcIdx].split('-->').map((s) => s.trim().split(' ')[0]);
    const text = lines.slice(tcIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!text) continue;
    segments.push(normalizeSegment({
      start: parseTimecode(rawStart),
      end: parseTimecode(rawEnd),
      text,
    }, segments.length));
  }
  return segments;
}

export function parseVtt(vttText) {
  const cleaned = String(vttText || '').replace(/^WEBVTT[^\n]*\n+/i, '');
  return parseSrt(cleaned);
}

/**
 * Group word-level timestamps into viral Reels/Shorts lines.
 */
export function autoSegmentWords(words, wordsPerLine = 3, maxCharsPerLine = 28) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const limit = clamp(Number(wordsPerLine) || 3, 1, 7);
  const segments = [];
  let bucket = [];

  const flush = () => {
    if (bucket.length === 0) return;
    segments.push(normalizeSegment({
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      text: bucket.map((w) => w.text).join(' '),
      words: bucket,
    }, segments.length));
    bucket = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const text = String(w.text || w.word || '').trim();
    if (!text) continue;
    const prev = bucket[bucket.length - 1];
    const gap = prev ? (w.start - prev.end) : 0;
    const nextChars = bucket.map((x) => x.text).join(' ').length + 1 + text.length;

    if (bucket.length > 0 && (gap > 0.55 || bucket.length >= limit || nextChars > maxCharsPerLine)) {
      flush();
    }

    bucket.push({
      text,
      start: Number(w.start) || 0,
      end: Math.max((Number(w.start) || 0) + 0.08, Number(w.end) || (Number(w.start) || 0) + 0.35),
      emphasis: w.emphasis ?? isPowerWord(text),
    });

    if (/[.!?।]$/.test(text)) {
      flush();
    }
  }
  flush();
  return segments;
}

/**
 * Smart Hinglish / Hindi / English Script Auto-Sync.
 * If speechRegions [{ start, end }] are provided (from FFmpeg silencedetect or Web Audio VAD),
 * maps script words proportionally into actual spoken windows, skipping silence!
 */
export function scriptToTimedSegments(scriptText, totalDurationSec = 15, speechRegions = null, wordsPerLine = 3) {
  const tokens = String(scriptText || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];

  const dur = Math.max(2, Number(totalDurationSec) || 15);
  const regions = Array.isArray(speechRegions) && speechRegions.length > 0
    ? speechRegions
        .map((r) => ({ start: Math.max(0, Number(r.start) || 0), end: Math.min(dur, Number(r.end) || dur) }))
        .filter((r) => r.end - r.start >= 0.12)
    : [{ start: 0.15, end: Math.max(1.5, dur - 0.15) }];

  const totalSpeechTime = regions.reduce((sum, r) => sum + (r.end - r.start), 0) || dur;
  const wordWeights = tokens.map((t) => {
    const chars = Math.max(2, t.replace(/[^\p{L}\p{N}]/gu, '').length);
    const pause = /[.!?।]$/.test(t) ? 3 : /[,;:]$/.test(t) ? 1.5 : 0;
    return chars + pause;
  });
  const totalWeight = wordWeights.reduce((a, b) => a + b, 0) || 1;

  // Map cumulative progress into piecewise linear speech regions
  const timeAtFraction = (frac) => {
    const targetSpeech = clamp(frac, 0, 1) * totalSpeechTime;
    let acc = 0;
    for (const r of regions) {
      const len = r.end - r.start;
      if (acc + len >= targetSpeech) {
        return r.start + (targetSpeech - acc);
      }
      acc += len;
    }
    return regions[regions.length - 1].end;
  };

  let weightAcc = 0;
  const timedWords = tokens.map((t, idx) => {
    const fStart = weightAcc / totalWeight;
    weightAcc += wordWeights[idx];
    const fEnd = weightAcc / totalWeight;
    const start = timeAtFraction(fStart);
    const end = Math.max(start + 0.1, timeAtFraction(fEnd));
    return {
      text: t,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      emphasis: isPowerWord(t),
    };
  });

  return autoSegmentWords(timedWords, wordsPerLine, 30);
}

/**
 * Re-flow existing segments to a new words-per-line setting without losing word timings.
 */
export function reflowSegments(segments, wordsPerLine = 3) {
  const allWords = [];
  for (const seg of segments || []) {
    const norm = normalizeSegment(seg);
    allWords.push(...norm.words);
  }
  return autoSegmentWords(allWords, wordsPerLine, 32);
}

/**
 * AI Viral Hook & Clip Finder: scores sliding windows of captions for hook strength,
 * pacing density, question hooks, and Hinglish/English power words.
 */
export function findViralHooks(segments, minClipSec = 12, maxClipSec = 45) {
  const norm = (segments || []).map((s, i) => normalizeSegment(s, i));
  if (norm.length === 0) return [];

  const totalEnd = norm[norm.length - 1].end;
  if (totalEnd <= maxClipSec) {
    const powerCount = norm.flatMap((s) => s.words).filter((w) => w.emphasis).length;
    const hookText = norm.slice(0, 2).map((s) => s.text).join(' ');
    return [{
      id: 'clip_full',
      start: Number(norm[0].start.toFixed(2)),
      end: Number(totalEnd.toFixed(2)),
      duration: Number((totalEnd - norm[0].start).toFixed(2)),
      score: clamp(72 + powerCount * 4, 65, 99),
      hookTitle: hookText.slice(0, 56) || 'Full Viral Cut',
      reason: `${powerCount} high-retention power words • Crisp pacing`,
    }];
  }

  const candidates = [];
  for (let i = 0; i < norm.length; i++) {
    const winStart = norm[i].start;
    let j = i;
    while (j < norm.length && norm[j].end - winStart < minClipSec) j++;
    while (j < norm.length && norm[j].end - winStart <= maxClipSec) {
      const slice = norm.slice(i, j + 1);
      const winEnd = slice[slice.length - 1].end;
      const dur = winEnd - winStart;
      const words = slice.flatMap((s) => s.words);
      const wpm = (words.length / Math.max(1, dur)) * 60;
      const powerHits = words.filter((w) => w.emphasis).length;
      const firstLine = slice[0].text;
      const hasQuestionHook = /\?|kaise|kyun|kya|how|why|stop|wait|secret/i.test(firstLine) ? 14 : 0;
      const pacingScore = clamp(Math.round((wpm / 160) * 30), 10, 35);
      const score = clamp(45 + powerHits * 5 + hasQuestionHook + pacingScore, 50, 99);

      candidates.push({
        id: `clip_${i}_${j}`,
        start: Number(winStart.toFixed(2)),
        end: Number(winEnd.toFixed(2)),
        duration: Number(dur.toFixed(2)),
        score,
        hookTitle: firstLine.slice(0, 54),
        reason: `${Math.round(wpm)} WPM • ${powerHits} power words${hasQuestionHook ? ' • Strong Hook' : ''}`,
      });
      j += 2;
    }
  }

  // Deduplicate overlapping windows, keep top 5
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    const overlaps = picked.some((p) => Math.min(p.end, c.end) - Math.max(p.start, c.start) > c.duration * 0.45);
    if (!overlaps) picked.push(c);
    if (picked.length >= 5) break;
  }
  return picked;
}

export function generateSrt(segments) {
  return (segments || [])
    .map((seg, i) => {
      const norm = normalizeSegment(seg, i);
      return `${i + 1}\n${formatTimestampSrt(norm.start)} --> ${formatTimestampSrt(norm.end)}\n${norm.text}`;
    })
    .join('\n\n') + '\n';
}

export function generateVtt(segments) {
  const body = (segments || [])
    .map((seg, i) => {
      const norm = normalizeSegment(seg, i);
      return `${formatTimestampVtt(norm.start)} --> ${formatTimestampVtt(norm.end)}\n${norm.text}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

/**
 * Convert CSS hex or rgba(...) color into ASS &HAABBGGRR format.
 * Note: ASS alpha is inverted (00 = opaque, FF = transparent).
 */
export function cssColorToAss(color, fallback = '&H00FFFFFF') {
  if (!color) return fallback;
  const trimmed = String(color).trim();
  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length === 6) {
      const r = hex.slice(0, 2).toUpperCase();
      const g = hex.slice(2, 4).toUpperCase();
      const b = hex.slice(4, 6).toUpperCase();
      return `&H00${b}${g}${r}`;
    }
  }
  const rgba = trimmed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (rgba) {
    const r = clamp(Number(rgba[1]), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    const g = clamp(Number(rgba[2]), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    const b = clamp(Number(rgba[3]), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    const alphaFloat = rgba[4] !== undefined ? clamp(Number(rgba[4]), 0, 1) : 1;
    const assAlpha = Math.round((1 - alphaFloat) * 255).toString(16).padStart(2, '0').toUpperCase();
    return `&H${assAlpha}${b}${g}${r}`;
  }
  return fallback;
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

/**
 * Generate a complete, kinetic Advanced SubStation Alpha (.ass) file
 * with word-by-word karaoke/highlight & pop transforms for FFmpeg libass burn-in.
 */
export function generateAss(segments, styleConfig = {}, videoDims = { width: 1080, height: 1920 }) {
  const width = Math.max(360, Number(videoDims.width) || 1080);
  const height = Math.max(360, Number(videoDims.height) || 1920);
  const scaleFactor = Math.min(width, height) / 1080;

  const fontName = styleConfig.fontFamily || 'Montserrat';
  const fontSize = Math.round((Number(styleConfig.fontSize) || 64) * scaleFactor * 1.15);
  const primaryColor = cssColorToAss(styleConfig.textColor || '#FFFFFF');
  const secondaryColor = cssColorToAss(styleConfig.activeColor || '#FACC15');
  const accentColor = cssColorToAss(styleConfig.accentColor || styleConfig.activeColor || '#A855F7');
  const outlineColor = cssColorToAss(styleConfig.strokeColor || '#09090B');
  const backColor = cssColorToAss(
    styleConfig.boxColor || styleConfig.shadowColor || 'rgba(0,0,0,0.75)',
    '&H66000000'
  );
  const outlinePx = Number(((Number(styleConfig.strokeWidth) ?? 6) * scaleFactor * 0.7).toFixed(1));
  const shadowPx = Number((((Number(styleConfig.depth3d) || 0) + 2) * scaleFactor).toFixed(1));
  const borderStyle = styleConfig.boxColor ? 3 : 1;

  // Vertical position (0 = top, 100 = bottom)
  const yPct = clamp(Number(styleConfig.positionY ?? 76), 10, 94);
  const posX = Math.round((clamp(Number(styleConfig.positionX ?? 50), 10, 90) / 100) * width);
  const posY = Math.round((yPct / 100) * height);
  const marginV = Math.round(height * 0.08);
  const marginLR = Math.round(width * 0.07);

  const header = `[Script Info]
Title: Now Caption Pro Render
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${width}
PlayResY: ${height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: NowCaption,${fontName},${fontSize},${primaryColor},${secondaryColor},${outlineColor},${backColor},-1,0,0,0,100,100,0,0,${borderStyle},${outlinePx},${shadowPx},5,${marginLR},${marginLR},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const anim = styleConfig.animation || 'pop';
  const uppercase = Boolean(styleConfig.uppercase);
  const events = [];

  for (let i = 0; i < (segments || []).length; i++) {
    const norm = normalizeSegment(segments[i], i);
    const words = norm.words.length > 0 ? norm.words : [{ text: norm.text, start: norm.start, end: norm.end, emphasis: false }];

    // Emit one timed event per active word window so active word pops & changes color cleanly in libass
    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const wStart = wIdx === 0 ? norm.start : words[wIdx].start;
      const wEnd = wIdx === words.length - 1 ? norm.end : Math.max(wStart + 0.04, words[wIdx + 1].start);
      if (wEnd <= wStart) continue;

      const renderedWords = words.map((w, idx) => {
        const display = escapeAssText(uppercase ? w.text.toUpperCase() : w.text);
        if (idx === wIdx) {
          const popScale = anim === 'pop' || anim === 'bounce' ? '\\fscx114\\fscy114\\t(0,90,\\fscx106\\fscy106)' : '';
          const col = w.emphasis ? accentColor : secondaryColor;
          return `{\\1c${col}${popScale}}${display}{\\rNowCaption}`;
        }
        if (anim === 'reveal' && idx > wIdx) {
          return `{\\alpha&HFF&}${display}{\\rNowCaption}`;
        }
        if (w.emphasis && idx < wIdx) {
          return `{\\1c${accentColor}}${display}{\\rNowCaption}`;
        }
        return display;
      });

      const entryZoom = wIdx === 0 && (anim === 'pop' || anim === 'bounce' || anim === 'slide')
        ? `\\fscx92\\fscy92\\t(0,75,\\fscx100\\fscy100)`
        : '';
      const lineText = `{\\an5\\pos(${posX},${posY})${entryZoom}}${renderedWords.join(' ')}`;
      events.push(`Dialogue: 0,${formatTimestampAss(wStart)},${formatTimestampAss(wEnd)},NowCaption,,0,0,0,,${lineText}`);
    }
  }

  return header + events.join('\n') + '\n';
}
