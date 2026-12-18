/**
 * Now Caption — FFmpeg & FFprobe Video/Audio Processing Pipeline
 */

import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ASPECT_RATIOS, EXPORT_QUALITIES } from '../shared/templates.js';
import { generateAss, clamp } from '../shared/captionEngine.js';

const execFileAsync = promisify(execFile);

export async function checkSystemCapabilities() {
  const caps = { ffmpeg: false, ffprobe: false, libx264: false, libass: false, localWhisper: false };
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version']);
    caps.ffmpeg = Boolean(stdout);
    const { stdout: enc } = await execFileAsync('ffmpeg', ['-encoders']);
    caps.libx264 = enc.includes('libx264');
    const { stdout: flt } = await execFileAsync('ffmpeg', ['-filters']);
    caps.libass = flt.includes(' ass ');
  } catch {
    // ffmpeg unavailable
  }
  try {
    const { stdout } = await execFileAsync('ffprobe', ['-version']);
    caps.ffprobe = Boolean(stdout);
  } catch {
    // ffprobe unavailable
  }
  try {
    await execFileAsync('whisper', ['--help']);
    caps.localWhisper = true;
  } catch {
    caps.localWhisper = false;
  }
  return caps;
}

export async function probeMedia(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const info = JSON.parse(stdout || '{}');
  const videoStream = (info.streams || []).find((s) => s.codec_type === 'video');
  const audioStream = (info.streams || []).find((s) => s.codec_type === 'audio');
  const duration = Number(info.format?.duration || videoStream?.duration || 0);
  let fps = 30;
  if (videoStream?.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
    const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = Math.round(num / den);
  }
  return {
    duration: Number(duration.toFixed(3)),
    width: Number(videoStream?.width || 1080),
    height: Number(videoStream?.height || 1920),
    fps: clamp(fps, 15, 120),
    hasAudio: Boolean(audioStream),
    hasVideo: Boolean(videoStream),
  };
}

/**
 * Compute target render dimensions (even integers for H.264 compatibility).
 */
export function computeTargetDimensions(aspectRatioId = '9:16', qualityId = '1080p') {
  const ar = ASPECT_RATIOS[aspectRatioId] || ASPECT_RATIOS['9:16'];
  const q = EXPORT_QUALITIES[qualityId] || EXPORT_QUALITIES['1080p'];
  const baseShort = Math.min(ar.width, ar.height);
  const scale = q.shortEdge / baseShort;
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  return {
    width: even(ar.width * scale),
    height: even(ar.height * scale),
    crf: q.crf,
    preset: q.preset,
  };
}

/**
 * Extract speech intervals via ffmpeg silencedetect + waveform RMS envelope.
 */
export async function analyzeAudio(filePath, durationHint = 0) {
  const meta = await probeMedia(filePath);
  const duration = meta.duration || durationHint || 10;

  if (!meta.hasAudio) {
    return {
      duration,
      waveform: Array.from({ length: 80 }, () => 0.12),
      speechRegions: [{ start: 0.1, end: Math.max(1, duration - 0.1) }],
      energySpikes: [],
    };
  }

  // Run silencedetect to identify speech vs pauses
  const silences = [];
  await new Promise((resolve) => {
    const proc = spawn('ffmpeg', [
      '-i', filePath,
      '-af', 'silencedetect=noise=-32dB:d=0.22',
      '-f', 'null', '-',
    ]);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', () => {
      const lines = stderr.split('\n');
      let currentStart = null;
      for (const line of lines) {
        const mStart = line.match(/silence_start:\s*([\d.]+)/);
        const mEnd = line.match(/silence_end:\s*([\d.]+)/);
        if (mStart) currentStart = Number(mStart[1]);
        if (mEnd) {
          const end = Number(mEnd[1]);
          silences.push({ start: currentStart ?? 0, end });
          currentStart = null;
        }
      }
      if (currentStart !== null) {
        silences.push({ start: currentStart, end: duration });
      }
      resolve();
    });
  });

  // Invert silences into speech regions
  const speechRegions = [];
  let cursor = 0;
  for (const s of silences) {
    if (s.start - cursor >= 0.15) {
      speechRegions.push({ start: Number(cursor.toFixed(3)), end: Number(s.start.toFixed(3)) });
    }
    cursor = Math.max(cursor, s.end);
  }
  if (duration - cursor >= 0.15) {
    speechRegions.push({ start: Number(cursor.toFixed(3)), end: Number(duration.toFixed(3)) });
  }
  if (speechRegions.length === 0) {
    speechRegions.push({ start: 0.1, end: Math.max(0.5, duration - 0.1) });
  }

  // Compute waveform envelope from downsampled 8kHz mono signed 16-bit PCM
  const pcmBuffer = await new Promise((resolve) => {
    const chunks = [];
    const proc = spawn('ffmpeg', [
      '-i', filePath,
      '-ac', '1',
      '-ar', '4000',
      '-f', 's16le',
      '-',
    ]);
    proc.stdout.on('data', (c) => chunks.push(c));
    proc.on('close', () => resolve(Buffer.concat(chunks)));
  });

  const bars = 96;
  const totalSamples = Math.floor(pcmBuffer.length / 2);
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / bars));
  const waveform = [];
  let maxPeak = 1;

  for (let b = 0; b < bars; b++) {
    const startIdx = b * samplesPerBar;
    const endIdx = Math.min(totalSamples, startIdx + samplesPerBar);
    let sumSq = 0;
    for (let s = startIdx; s < endIdx; s++) {
      const sample = pcmBuffer.readInt16LE(s * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, endIdx - startIdx));
    if (rms > maxPeak) maxPeak = rms;
    waveform.push(rms);
  }

  const normalized = waveform.map((v) => Number(clamp(v / (maxPeak || 1), 0.05, 1).toFixed(3)));
  const energySpikes = normalized
    .map((v, idx) => ({ time: Number(((idx / bars) * duration).toFixed(2)), energy: v }))
    .filter((p) => p.energy >= 0.72)
    .slice(0, 12);

  return { duration, waveform: normalized, speechRegions, energySpikes };
}

/**
 * Extract 16kHz mono WAV for local/browser Whisper transcription.
 */
export async function extractAudioWav(inputPath, outWavPath) {
  await execFileAsync('ffmpeg', [
    '-y',
    '-i', inputPath,
    '-vn',
    '-acodec', 'pcm_s16le',
    '-ar', '16000',
    '-ac', '1',
    outWavPath,
  ]);
  return outWavPath;
}

/**
 * Ensure a built-in demo vertical sample video exists so users can test Studio + 4K export immediately.
 */
export async function ensureSampleVideo(tmpDir) {
  const samplePath = path.join(tmpDir, 'now-caption-sample.mp4');
  try {
    await fs.access(samplePath);
    return samplePath;
  } catch {
    // Generate a 10-second 1080x1920 cosmic animated gradient sample with pleasant synth audio
    await execFileAsync('ffmpeg', [
      '-y',
      '-f', 'lavfi',
      '-i', 'gradients=s=720x1280:r=30:d=10:c0=#0c081e:c1=#4c1d95:c2=#0284c7:c3=#1e1b4b:speed=0.4',
      '-f', 'lavfi',
      '-i', 'sine=frequency=220:sample_rate=44100:duration=10',
      '-af', 'volume=0.08,tremolo=f=2.5:d=0.6',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      samplePath,
    ]);
    return samplePath;
  }
}

function escapeFilterPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

/**
 * Render final watermark-free MP4 with kinetic ASS captions, optional clip trim, and Voice Enhancer.
 */
export async function renderVideoJob({
  inputPath,
  outputPath,
  assPath,
  segments,
  styleConfig,
  aspectRatio = '9:16',
  quality = '1080p',
  fps = 30,
  voiceEnhance = false,
  clipStart = null,
  clipEnd = null,
  onProgress,
}) {
  const meta = await probeMedia(inputPath);
  const dims = computeTargetDimensions(aspectRatio, quality);

  // Offset segments if exporting a trimmed Viral Clip
  const trimStart = clipStart !== null && clipStart !== undefined ? Math.max(0, Number(clipStart)) : 0;
  const trimEnd = clipEnd !== null && clipEnd !== undefined ? Math.min(meta.duration, Number(clipEnd)) : meta.duration;
  const targetDur = Math.max(0.5, trimEnd - trimStart);

  const adjustedSegments = (segments || [])
    .filter((s) => s.end > trimStart && s.start < trimEnd)
    .map((s) => ({
      ...s,
      start: Math.max(0, s.start - trimStart),
      end: Math.min(targetDur, s.end - trimStart),
      words: (s.words || []).map((w) => ({
        ...w,
        start: Math.max(0, w.start - trimStart),
        end: Math.min(targetDur, w.end - trimStart),
      })),
    }));

  const assContent = generateAss(adjustedSegments, styleConfig, dims);
  await fs.writeFile(assPath, assContent, 'utf8');

  const safeAss = escapeFilterPath(assPath);
  const vf = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},fps=${clamp(Number(fps) || 30, 24, 60)},ass='${safeAss}'`;

  const args = ['-y'];
  if (trimStart > 0) args.push('-ss', String(trimStart));
  args.push('-i', inputPath);
  if (trimEnd < meta.duration) args.push('-t', String(targetDur));

  args.push('-vf', vf);
  args.push('-c:v', 'libx264', '-preset', dims.preset, '-crf', String(dims.crf), '-pix_fmt', 'yuv420p');

  if (meta.hasAudio) {
    if (voiceEnhance) {
      args.push(
        '-af',
        'highpass=f=85,afftdn=nf=-20,acompressor=threshold=-18dB:ratio=3.5:attack=5:release=60,loudnorm=I=-14:TP=-1.5:LRA=9'
      );
    }
    args.push('-c:a', 'aac', '-b:a', '192k');
  } else {
    args.push('-an');
  }

  args.push('-movflags', '+faststart', '-progress', 'pipe:1', outputPath);

  await new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    let stderrTail = '';

    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/out_time_ms=(\d+)/);
      if (match && onProgress) {
        const outSec = Number(match[1]) / 1_000_000;
        const pct = clamp(Math.round((outSec / targetDur) * 100), 1, 99);
        onProgress(pct);
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-2000);
    });

    proc.on('close', (code) => {
      if (code === 0) {
        if (onProgress) onProgress(100);
        resolve();
      } else {
        reject(new Error(`FFmpeg failed (code ${code}): ${stderrTail}`));
      }
    });
  });

  return { outputPath, dims, duration: targetDur };
}
