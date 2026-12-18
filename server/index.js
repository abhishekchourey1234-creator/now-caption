/**
 * Now Caption — HTTP Server & Pro Video Processing API
 * Serves the SPA + shared modules + FFmpeg 4K/2K/1080p/720p render & audio analysis endpoints.
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import {
  checkSystemCapabilities,
  probeMedia,
  analyzeAudio,
  extractAudioWav,
  ensureSampleVideo,
  renderVideoJob,
} from './ffmpegPipeline.js';
import { autoSegmentWords, normalizeSegment } from '../shared/captionEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');
const TMP_DIR = path.join(ROOT_DIR, 'tmp');

const PORT = Number(process.env.PORT || 3456);
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.srt': 'text/plain; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.ass': 'text/plain; charset=utf-8',
};

const ALLOWED_MEDIA_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.mp3', '.wav', '.m4a', '.ogg']);

// In-memory registry of uploaded files & render jobs for this local session
const mediaRegistry = new Map();
const renderJobs = new Map();

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req, limitBytes = 2 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function sanitizeExt(filename) {
  const ext = path.extname(String(filename || 'video.mp4')).toLowerCase();
  return ALLOWED_MEDIA_EXTS.has(ext) ? ext : '.mp4';
}

function safeResolve(baseDir, reqPath) {
  const resolved = path.resolve(baseDir, '.' + reqPath);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    return null;
  }
  return resolved;
}

async function streamFileWithRange(req, res, filePath, contentType) {
  const stat = await fsp.stat(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? Number(match[1]) : 0;
    const end = match && match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (start >= fileSize || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function runCloudTranscribe({ wavPath, provider, apiKey, language }) {
  const wavBytes = await fsp.readFile(wavPath);
  const blob = new Blob([wavBytes], { type: 'audio/wav' });

  if (provider === 'deepgram') {
    const langParam = language && language !== 'auto' ? `&language=${encodeURIComponent(language.split('-')[0])}` : '&detect_language=true';
    const resp = await fetch(`https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true${langParam}`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${apiKey}`,
        'Content-Type': 'audio/wav',
      },
      body: wavBytes,
    });
    if (!resp.ok) throw new Error(`Deepgram error ${resp.status}: ${await resp.text()}`);
    const data = await resp.json();
    const alt = data.results?.channels?.[0]?.alternatives?.[0];
    const words = (alt?.words || []).map((w) => ({
      text: w.punctuated_word || w.word,
      start: w.start,
      end: w.end,
    }));
    return {
      text: alt?.transcript || '',
      words,
      segments: autoSegmentWords(words, 3),
    };
  }

  // OpenAI or Groq (both support OpenAI-compatible verbose_json with word timestamps)
  const form = new FormData();
  form.append('file', blob, 'audio.wav');
  form.append('model', provider === 'groq' ? 'whisper-large-v3-turbo' : 'whisper-1');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'word');
  form.append('timestamp_granularities[]', 'segment');
  if (language && language !== 'auto' && language !== 'hinglish') {
    form.append('language', language.split('-')[0]);
  }

  const endpoint = provider === 'groq'
    ? 'https://api.groq.com/openai/v1/audio/transcriptions'
    : 'https://api.openai.com/v1/audio/transcriptions';

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!resp.ok) throw new Error(`${provider} error ${resp.status}: ${await resp.text()}`);
  const data = await resp.json();
  const words = (data.words || []).map((w) => ({ text: w.word, start: w.start, end: w.end }));
  const segments = words.length > 0
    ? autoSegmentWords(words, 3)
    : (data.segments || []).map((s, idx) => normalizeSegment({ start: s.start, end: s.end, text: s.text }, idx));

  return { text: data.text || '', words, segments };
}

async function runLocalWhisper(wavPath, outDir, language) {
  const args = [wavPath, '--output_dir', outDir, '--output_format', 'json', '--word_timestamps', 'True'];
  if (language && language !== 'auto' && language !== 'hinglish') {
    args.push('--language', language.split('-')[0]);
  }
  await new Promise((resolve, reject) => {
    const proc = spawn('whisper', args);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`whisper exited with ${code}`))));
  });
  const baseName = path.basename(wavPath, path.extname(wavPath));
  const jsonPath = path.join(outDir, `${baseName}.json`);
  const data = JSON.parse(await fsp.readFile(jsonPath, 'utf8'));
  const words = [];
  for (const seg of data.segments || []) {
    for (const w of seg.words || []) {
      words.push({ text: (w.word || '').trim(), start: w.start, end: w.end });
    }
  }
  const segments = words.length > 0
    ? autoSegmentWords(words, 3)
    : (data.segments || []).map((s, idx) => normalizeSegment({ start: s.start, end: s.end, text: s.text }, idx));
  return { text: data.text || '', words, segments };
}

export async function createAppServer() {
  await fsp.mkdir(TMP_DIR, { recursive: true });
  const capabilities = await checkSystemCapabilities();

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      // --- API Routes ---
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          brand: 'Now Caption',
          capabilities,
          maxUploadMb: Math.round(MAX_UPLOAD_BYTES / (1024 * 1024)),
        });
      }

      if (pathname === '/api/sample-video' && req.method === 'POST') {
        const samplePath = await ensureSampleVideo(TMP_DIR);
        const fileId = 'sample_demo';
        const meta = await probeMedia(samplePath);
        mediaRegistry.set(fileId, {
          fileId,
          filePath: samplePath,
          filename: 'now-caption-sample.mp4',
          meta,
        });
        return sendJson(res, 200, {
          fileId,
          filename: 'now-caption-sample.mp4',
          mediaUrl: `/api/media/${fileId}`,
          ...meta,
        });
      }

      if (pathname === '/api/upload' && req.method === 'POST') {
        const rawName = String(req.headers['x-filename'] || 'upload.mp4');
        const ext = sanitizeExt(rawName);
        const fileId = `vid_${crypto.randomUUID().slice(0, 12)}`;
        const destPath = path.join(TMP_DIR, `${fileId}${ext}`);

        let received = 0;
        const writeStream = fs.createWriteStream(destPath);
        try {
          await new Promise((resolve, reject) => {
            req.on('data', (chunk) => {
              received += chunk.length;
              if (received > MAX_UPLOAD_BYTES) {
                req.destroy();
                reject(new Error('File exceeds 500MB limit'));
                return;
              }
              writeStream.write(chunk);
            });
            req.on('end', () => {
              writeStream.end(resolve);
            });
            req.on('error', reject);
          });
        } catch (err) {
          await fsp.rm(destPath, { force: true }).catch(() => {});
          return sendJson(res, 413, { error: err.message });
        }

        const meta = await probeMedia(destPath);
        mediaRegistry.set(fileId, {
          fileId,
          filePath: destPath,
          filename: path.basename(rawName),
          meta,
        });

        return sendJson(res, 200, {
          fileId,
          filename: path.basename(rawName),
          mediaUrl: `/api/media/${fileId}`,
          ...meta,
        });
      }

      if (pathname.startsWith('/api/media/') && req.method === 'GET') {
        const fileId = pathname.replace('/api/media/', '');
        const entry = mediaRegistry.get(fileId);
        if (!entry) return sendJson(res, 404, { error: 'Media not found' });
        const ext = path.extname(entry.filePath).toLowerCase();
        return await streamFileWithRange(req, res, entry.filePath, MIME_TYPES[ext] || 'video/mp4');
      }

      if (pathname.startsWith('/api/audio/') && req.method === 'GET') {
        const fileId = pathname.replace('/api/audio/', '');
        const entry = mediaRegistry.get(fileId);
        if (!entry) return sendJson(res, 404, { error: 'Media not found' });
        const wavPath = path.join(TMP_DIR, `${fileId}.wav`);
        try {
          await fsp.access(wavPath);
        } catch {
          await extractAudioWav(entry.filePath, wavPath);
        }
        return await streamFileWithRange(req, res, wavPath, 'audio/wav');
      }

      if (pathname === '/api/analyze-audio' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const entry = mediaRegistry.get(body.fileId);
        if (!entry) return sendJson(res, 404, { error: 'Media file not found on server' });
        const analysis = await analyzeAudio(entry.filePath, entry.meta?.duration);
        return sendJson(res, 200, analysis);
      }

      if (pathname === '/api/transcribe' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const entry = mediaRegistry.get(body.fileId);
        if (!entry) return sendJson(res, 404, { error: 'Media file not found on server' });
        const wavPath = path.join(TMP_DIR, `${entry.fileId}.wav`);
        try {
          await fsp.access(wavPath);
        } catch {
          await extractAudioWav(entry.filePath, wavPath);
        }

        if (body.provider && body.apiKey) {
          const result = await runCloudTranscribe({
            wavPath,
            provider: body.provider,
            apiKey: body.apiKey,
            language: body.language || 'auto',
          });
          return sendJson(res, 200, { mode: body.provider, ...result });
        }

        if (capabilities.localWhisper) {
          const result = await runLocalWhisper(wavPath, TMP_DIR, body.language || 'auto');
          return sendJson(res, 200, { mode: 'local-whisper', ...result });
        }

        return sendJson(res, 200, {
          mode: 'client-whisper-ready',
          audioUrl: `/api/audio/${entry.fileId}`,
          message: 'Use free in-browser Whisper AI or audio-VAD smart script sync.',
        });
      }

      if (pathname === '/api/render' && req.method === 'POST') {
        const body = await readJsonBody(req, 5 * 1024 * 1024);
        const entry = mediaRegistry.get(body.fileId);
        if (!entry) return sendJson(res, 404, { error: 'Upload video to server before MP4 render' });

        const jobId = `job_${crypto.randomUUID().slice(0, 10)}`;
        const outputPath = path.join(TMP_DIR, `${jobId}.mp4`);
        const assPath = path.join(TMP_DIR, `${jobId}.ass`);

        const job = {
          jobId,
          status: 'rendering',
          progress: 2,
          outputPath,
          error: null,
          dims: null,
          downloadUrl: `/api/render/${jobId}/download`,
        };
        renderJobs.set(jobId, job);

        // Kick off background FFmpeg render
        renderVideoJob({
          inputPath: entry.filePath,
          outputPath,
          assPath,
          segments: body.segments || [],
          styleConfig: body.styleConfig || {},
          aspectRatio: body.aspectRatio || '9:16',
          quality: body.quality || '1080p',
          fps: body.fps || 30,
          voiceEnhance: Boolean(body.voiceEnhance),
          clipStart: body.clipStart ?? null,
          clipEnd: body.clipEnd ?? null,
          onProgress: (pct) => { job.progress = pct; },
        })
          .then((result) => {
            job.status = 'done';
            job.progress = 100;
            job.dims = result.dims;
          })
          .catch((err) => {
            job.status = 'failed';
            job.error = err.message;
          });

        return sendJson(res, 202, { jobId, status: job.status, progress: job.progress });
      }

      const statusMatch = pathname.match(/^\/api\/render\/([^/]+)\/status$/);
      if (statusMatch && req.method === 'GET') {
        const job = renderJobs.get(statusMatch[1]);
        if (!job) return sendJson(res, 404, { error: 'Render job not found' });
        return sendJson(res, 200, {
          jobId: job.jobId,
          status: job.status,
          progress: job.progress,
          dims: job.dims,
          error: job.error,
          downloadUrl: job.status === 'done' ? job.downloadUrl : null,
        });
      }

      const dlMatch = pathname.match(/^\/api\/render\/([^/]+)\/download$/);
      if (dlMatch && req.method === 'GET') {
        const job = renderJobs.get(dlMatch[1]);
        if (!job || job.status !== 'done') {
          return sendJson(res, 404, { error: 'Rendered file not ready' });
        }
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Disposition': `attachment; filename="now-caption-${job.jobId}.mp4"`,
        });
        fs.createReadStream(job.outputPath).pipe(res);
        return;
      }

      // --- Shared Modules ---
      if (pathname.startsWith('/shared/')) {
        const rel = pathname.replace('/shared', '');
        const resolved = safeResolve(SHARED_DIR, rel);
        if (!resolved) return sendJson(res, 403, { error: 'Forbidden' });
        const ext = path.extname(resolved);
        const content = await fsp.readFile(resolved);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(content);
        return;
      }

      // --- Static Public Assets & SPA Fallback ---
      const assetPath = pathname === '/' ? '/index.html' : pathname;
      let resolved = safeResolve(PUBLIC_DIR, assetPath);
      if (resolved) {
        try {
          const st = await fsp.stat(resolved);
          if (st.isFile()) {
            const ext = path.extname(resolved);
            const content = await fsp.readFile(resolved);
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            res.end(content);
            return;
          }
        } catch {
          // fall through to SPA index.html for client routes
        }
      }

      // SPA route fallback (/studio, /templates, /clipper)
      if (!path.extname(pathname)) {
        const indexHtml = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(indexHtml);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      console.error('[Now Caption Server Error]', err);
      sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  });

  return server;
}

// Start server only when executed directly
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  createAppServer().then((server) => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`\n✨ Now Caption Pro Studio running at http://localhost:${PORT}\n`);
    });
  });
}
