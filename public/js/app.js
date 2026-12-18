/**
 * Now Caption — Main Application Controller
 */

import {
  ASPECT_RATIOS,
  CAPTION_TEMPLATES,
  FONT_OPTIONS,
  SUPPORTED_LANGUAGES,
  getTemplateById,
} from '../shared/templates.js';
import {
  clamp,
  detectSpeechFromPcm,
  devanagariToHinglish,
  findViralHooks,
  generateAss,
  generateSrt,
  generateVtt,
  normalizeSegment,
  parseSrt,
  parseVtt,
  reflowSegments,
  scriptToTimedSegments,
} from '../shared/captionEngine.js';
import { exportBrowserVideo, renderFrame } from './canvasRenderer.js';
import { audioSfx } from './audioSfx.js';
import {
  computeWaveformFromSamples,
  decodeAudioTo16kMono,
  startLiveMicDictation,
  transcribeWithLocalBrowserWhisper,
} from './whisperBrowser.js';
import { deleteVaultProject, listVaultProjects, saveProjectToVault } from './vaultDb.js';

const DEFAULT_SCRIPT =
  'Bhai honestly ye free trick sabko pata honi chahiye! Now Caption se 4K captions aur 3D styles ekdum free me milte hain!';

const state = {
  view: 'home',
  serverOnline: false,
  fileId: null,
  localFile: null,
  hasVideo: false,
  duration: 10,
  currentTime: 0,
  isPlaying: false,
  aspectRatio: '9:16',
  showSafeZone: true,
  voiceEnhance: false,
  sfxMode: 'off',
  lastTriggeredWordKey: null,
  speechRegions: null,
  waveform: Array.from({ length: 96 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.28))),
  templateId: 'karaoke-pop',
  style: { ...getTemplateById('karaoke-pop'), positionX: 50, positionY: 74 },
  segments: [],
  clipWindow: null, // { start, end } when previewing/rendering a viral clip
  activeMicRec: null,
};

// Initialize default demo segments
state.segments = scriptToTimedSegments(DEFAULT_SCRIPT, 10, null, 3);

// --- DOM Helpers ---
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function showToast(message, isError = false) {
  const box = $('#toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  if (isError) el.style.borderColor = '#ef4444';
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function formatClock(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// --- Navigation ---
function switchView(viewName) {
  state.view = viewName;
  $$('.view').forEach((v) => v.classList.remove('active'));
  $(`#view-${viewName}`)?.classList.add('active');
  $$('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.nav === viewName));
  if (viewName === 'clipper') renderViralClips();
  if (viewName === 'studio') syncStyleInputsFromState();
}

function initNavigation() {
  $$('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.nav);
    });
  });

  // Studio left & right panel tabs
  $$('[data-left-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('[data-left-tab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.leftTab;
      ['media', 'segments', 'vault'].forEach((t) => {
        $(`#left-tab-${t}`).classList.toggle('active', t === target);
      });
      if (target === 'vault') refreshVaultList();
    });
  });

  $$('[data-right-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('[data-right-tab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.rightTab;
      ['templates', 'customize', 'export'].forEach((t) => {
        $(`#right-tab-${t}`).classList.toggle('active', t === target);
      });
    });
  });
}

// --- Hero Showcase & Language Preview ---
function initHeroShowcase() {
  let heroTplId = 'karaoke-pop';
  let wordIdx = 0;
  const words = ['AB', 'HAR', 'REEL', 'VIRAL', 'HOGI', 'FREE', 'ME!'];

  const renderHeroWords = () => {
    const stage = $('#hero-caption-stage');
    if (!stage) return;
    const tpl = getTemplateById(heroTplId);
    stage.innerHTML = '';
    words.forEach((w, idx) => {
      const span = document.createElement('span');
      span.className = 'hero-word' + (idx === wordIdx ? ' active' : '');
      span.textContent = tpl.uppercase ? w.toUpperCase() : w;
      span.style.fontFamily = `"${tpl.fontFamily}", sans-serif`;
      span.style.fontWeight = tpl.fontWeight;
      span.style.fontSize = '1.65rem';
      span.style.color = idx === wordIdx ? tpl.activeColor : tpl.textColor;
      span.style.textShadow = `0 3px 14px ${tpl.shadowColor || '#000'}`;
      if (tpl.boxColor && idx === wordIdx) {
        span.style.background = tpl.boxColor;
        span.style.padding = '2px 10px';
        span.style.borderRadius = '10px';
      }
      stage.appendChild(span);
    });
  };

  setInterval(() => {
    wordIdx = (wordIdx + 1) % words.length;
    renderHeroWords();
  }, 420);

  $$('[data-hero-tpl]').forEach((chip) => {
    chip.addEventListener('click', () => {
      $$('[data-hero-tpl]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      heroTplId = chip.dataset.heroTpl;
      renderHeroWords();
    });
  });

  renderHeroWords();

  $('#btn-hero-demo')?.addEventListener('click', async () => {
    switchView('studio');
    await loadSampleVideo();
  });
}

function initLanguageShowcase() {
  const pillWrap = $('#language-pills');
  const selectEl = $('#studio-language');
  let selectedLang = SUPPORTED_LANGUAGES[1]; // Hinglish

  SUPPORTED_LANGUAGES.forEach((lang, idx) => {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.name;
    if (lang.code === 'hinglish') opt.selected = true;
    selectEl.appendChild(opt);

    const btn = document.createElement('button');
    btn.className = 'lang-pill' + (idx === 1 ? ' active' : '');
    btn.textContent = lang.name;
    btn.addEventListener('click', () => {
      $$('.lang-pill').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      selectedLang = lang;
      $('#lang-preview-badge').textContent = lang.name;
      $('#lang-preview-text').textContent = lang.sample;
      selectEl.value = lang.code;
    });
    pillWrap.appendChild(btn);
  });

  $('#btn-use-lang-sample')?.addEventListener('click', () => {
    $('#script-input').value = selectedLang.sample;
    state.segments = scriptToTimedSegments(selectedLang.sample, state.duration, state.speechRegions, state.style.wordsPerLine || 3);
    renderSegmentsEditor();
    switchView('studio');
    showToast(`Loaded ${selectedLang.name} sample into Studio`);
  });
}

// --- Templates Gallery & Studio Template Picker ---
function applyTemplate(templateId) {
  const tpl = getTemplateById(templateId);
  state.templateId = tpl.id;
  state.style = {
    ...tpl,
    positionX: state.style.positionX ?? 50,
    positionY: state.style.positionY ?? 74,
  };
  syncStyleInputsFromState();
  renderStudioTemplatesGrid();
  showToast(`Applied "${tpl.name}" (Free Pro Style)`);
}

function buildTemplateBadgeHtml(tpl) {
  const styleStr = [
    `font-family:"${tpl.fontFamily}",sans-serif`,
    `font-weight:${tpl.fontWeight}`,
    `color:${tpl.textColor}`,
    `text-shadow:0 2px 10px ${tpl.shadowColor || '#000'}`,
    tpl.boxColor ? `background:${tpl.boxColor};padding:4px 12px;border-radius:10px` : '',
  ].filter(Boolean).join(';');
  const words = tpl.sampleText.split(' ');
  const mid = Math.floor(words.length / 2);
  return words
    .map((w, i) => `<span style="${styleStr};${i === mid ? `color:${tpl.activeColor}` : ''}">${tpl.uppercase ? w.toUpperCase() : w}</span>`)
    .join(' ');
}

function initTemplatesGallery() {
  const categories = ['All', ...new Set(CAPTION_TEMPLATES.map((t) => t.category))];
  const filterBar = $('#gallery-filter-bar');
  const studioCats = $('#studio-cat-pills');
  let activeGalleryCat = 'All';
  let activeStudioCat = 'All';

  const drawGallery = () => {
    const grid = $('#templates-gallery-grid');
    grid.innerHTML = '';
    const items = activeGalleryCat === 'All'
      ? CAPTION_TEMPLATES
      : CAPTION_TEMPLATES.filter((t) => t.category === activeGalleryCat);

    items.forEach((tpl) => {
      const card = document.createElement('article');
      card.className = 'tpl-card glass-card';
      card.innerHTML = `
        <div class="tpl-stage"><div style="font-size:1.25rem;line-height:1.25">${buildTemplateBadgeHtml(tpl)}</div></div>
        <div class="tpl-meta">
          <strong>${tpl.name}</strong>
          <span>FREE UNLOCKED</span>
        </div>
        <button class="btn btn-sm btn-primary">Use in Studio →</button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        applyTemplate(tpl.id);
        switchView('studio');
      });
      grid.appendChild(card);
    });
  };

  categories.forEach((cat, idx) => {
    const gBtn = document.createElement('button');
    gBtn.className = 'chip' + (idx === 0 ? ' active' : '');
    gBtn.textContent = cat;
    gBtn.addEventListener('click', () => {
      filterBar.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      gBtn.classList.add('active');
      activeGalleryCat = cat;
      drawGallery();
    });
    filterBar.appendChild(gBtn);

    const sBtn = document.createElement('button');
    sBtn.className = 'chip' + (idx === 0 ? ' active' : '');
    sBtn.textContent = cat;
    sBtn.addEventListener('click', () => {
      studioCats.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      sBtn.classList.add('active');
      activeStudioCat = cat;
      renderStudioTemplatesGrid(activeStudioCat);
    });
    studioCats.appendChild(sBtn);
  });

  drawGallery();
  renderStudioTemplatesGrid('All');
}

function renderStudioTemplatesGrid(cat = 'All') {
  const grid = $('#studio-template-grid');
  grid.innerHTML = '';
  const items = cat === 'All' ? CAPTION_TEMPLATES : CAPTION_TEMPLATES.filter((t) => t.category === cat);
  items.forEach((tpl) => {
    const btn = document.createElement('button');
    btn.className = 'mini-tpl' + (state.templateId === tpl.id ? ' active' : '');
    btn.innerHTML = `
      <span class="mini-tpl-sample" style="font-family:'${tpl.fontFamily}',sans-serif;font-weight:${tpl.fontWeight};color:${tpl.activeColor}">${tpl.name}</span>
      <small>${tpl.category}</small>
    `;
    btn.addEventListener('click', () => applyTemplate(tpl.id));
    grid.appendChild(btn);
  });
}

// --- Style Customization Controls ---
function initStyleControls() {
  const fontSel = $('#style-font');
  FONT_OPTIONS.forEach((f) => {
    const opt = document.createElement('option');
    opt.value = f;
    opt.textContent = f;
    fontSel.appendChild(opt);
  });

  const ratioWrap = $('#aspect-ratio-pills');
  Object.values(ASPECT_RATIOS).forEach((ar) => {
    const btn = document.createElement('button');
    btn.className = 'chip' + (state.aspectRatio === ar.id ? ' active' : '');
    btn.textContent = ar.label;
    btn.addEventListener('click', () => {
      state.aspectRatio = ar.id;
      ratioWrap.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      updateCanvasDimensions();
    });
    ratioWrap.appendChild(btn);
  });

  const bind = (id, key, transform = (v) => v, onChange) => {
    const el = $(id);
    el?.addEventListener('input', () => {
      const val = el.type === 'checkbox' ? el.checked : transform(el.value);
      state.style[key] = val;
      if (onChange) onChange(val);
    });
  };

  bind('#style-font', 'fontFamily');
  bind('#style-anim', 'animation');
  bind('#style-fontsize', 'fontSize', Number, (v) => ($('#val-fontsize').textContent = v));
  bind('#style-posy', 'positionY', Number, (v) => ($('#val-posy').textContent = v));
  bind('#style-stroke', 'strokeWidth', Number, (v) => ($('#val-stroke').textContent = v));
  bind('#style-textcolor', 'textColor');
  bind('#style-activecolor', 'activeColor');
  bind('#style-accentcolor', 'accentColor');
  bind('#style-strokecolor', 'strokeColor');
  bind('#style-uppercase', 'uppercase');
  bind('#style-box-toggle', 'boxColor', (checked) => (checked ? 'rgba(124, 58, 237, 0.85)' : null));
  bind('#style-autoemoji', 'autoEmoji');
  bind('#style-vignette', 'bottomVignette');
  bind('#style-gradient-toggle', 'gradientColors', (checked) =>
    checked ? (getTemplateById(state.templateId).gradientColors || ['#FDE047', '#FB923C']) : null
  );

  $('#style-wpl')?.addEventListener('input', (e) => {
    const wpl = Number(e.target.value);
    $('#val-wpl').textContent = wpl;
    state.style.wordsPerLine = wpl;
    state.segments = reflowSegments(state.segments, wpl);
    renderSegmentsEditor();
  });

  $('#toggle-safe-zone')?.addEventListener('change', (e) => {
    state.showSafeZone = e.target.checked;
  });

  $('#toggle-voice-enhance')?.addEventListener('change', (e) => {
    state.voiceEnhance = e.target.checked;
    audioSfx.setVoiceEnhancer(state.voiceEnhance);
    showToast(state.voiceEnhance ? 'Pro Voice Enhancer ON (EQ + Compressor)' : 'Voice Enhancer OFF');
  });

  $('#sfx-mode')?.addEventListener('change', (e) => {
    state.sfxMode = e.target.value;
    if (state.sfxMode !== 'off') audioSfx.playSfx(state.sfxMode);
  });
}

function syncStyleInputsFromState() {
  const s = state.style;
  if ($('#style-font')) $('#style-font').value = s.fontFamily || 'Montserrat';
  if ($('#style-anim')) $('#style-anim').value = s.animation || 'pop';
  if ($('#style-fontsize')) {
    $('#style-fontsize').value = s.fontSize || 64;
    $('#val-fontsize').textContent = s.fontSize || 64;
  }
  if ($('#style-wpl')) {
    $('#style-wpl').value = s.wordsPerLine || 3;
    $('#val-wpl').textContent = s.wordsPerLine || 3;
  }
  if ($('#style-posy')) {
    $('#style-posy').value = s.positionY ?? 74;
    $('#val-posy').textContent = s.positionY ?? 74;
  }
  if ($('#style-stroke')) {
    $('#style-stroke').value = s.strokeWidth ?? 6;
    $('#val-stroke').textContent = s.strokeWidth ?? 6;
  }
  if ($('#style-textcolor')) $('#style-textcolor').value = s.textColor || '#FFFFFF';
  if ($('#style-activecolor')) $('#style-activecolor').value = s.activeColor || '#FACC15';
  if ($('#style-accentcolor')) $('#style-accentcolor').value = s.accentColor || '#A855F7';
  if ($('#style-strokecolor')) $('#style-strokecolor').value = s.strokeColor || '#09090B';
  if ($('#style-uppercase')) $('#style-uppercase').checked = Boolean(s.uppercase);
  if ($('#style-box-toggle')) $('#style-box-toggle').checked = Boolean(s.boxColor);
  if ($('#style-autoemoji')) $('#style-autoemoji').checked = Boolean(s.autoEmoji);
  if ($('#style-gradient-toggle')) $('#style-gradient-toggle').checked = Array.isArray(s.gradientColors) && s.gradientColors.length >= 2;
  if ($('#style-vignette')) $('#style-vignette').checked = s.bottomVignette !== false;
}

// --- Media Upload, Sample Video & Audio Analysis ---
async function handleMediaFile(file) {
  if (!file) return;
  state.localFile = file;
  const localUrl = URL.createObjectURL(file);
  const videoEl = $('#source-video');
  videoEl.src = localUrl;
  await new Promise((res) => {
    videoEl.onloadedmetadata = () => res();
    videoEl.onerror = () => res();
  });

  state.hasVideo = videoEl.videoWidth > 0;
  state.duration = Math.max(1, videoEl.duration || 10);
  state.currentTime = 0;
  $('#upload-label').textContent = `Loaded: ${file.name} (${formatClock(state.duration)})`;

  if (state.serverOnline) {
    showToast('Uploading to FFmpeg Pro Engine…');
    try {
      const resp = await fetch('./api/upload', {
        method: 'POST',
        headers: {
          'X-Filename': file.name,
          'Content-Type': 'application/octet-stream',
        },
        body: file,
      });
      if (!resp.ok) throw new Error('Upload failed');
      const info = await resp.json();
      state.fileId = info.fileId;
      state.duration = info.duration || state.duration;
      showToast('Ready for 4K FFmpeg Render & Audio VAD!');
      await analyzeServerAudio(info.fileId);
      return;
    } catch {
      // Fall through to client-side audio waveform analysis
    }
  }

  // Client-side audio analysis (works 100% on static live websites!)
  try {
    const { samples } = await decodeAudioTo16kMono(file);
    state.waveform = computeWaveformFromSamples(samples, 96);
    state.speechRegions = detectSpeechFromPcm(samples, 16000);
    drawWaveform();
    showToast('Video & Audio Waveform ready in browser!');
  } catch {
    showToast('Video loaded! Click Auto-Caption or Smart Sync.');
  }
}

async function loadSampleVideo() {
  if (state.serverOnline) {
    try {
      showToast('Loading built-in demo reel…');
      const resp = await fetch('./api/sample-video', { method: 'POST' });
      if (resp.ok) {
        const info = await resp.json();
        state.fileId = info.fileId;
        const videoEl = $('#source-video');
        videoEl.src = info.mediaUrl;
        await new Promise((res) => {
          videoEl.onloadedmetadata = () => res();
          videoEl.onerror = () => res();
        });
        state.hasVideo = true;
        state.duration = info.duration || 10;
        state.currentTime = 0;
        $('#upload-label').textContent = `Demo Reel Ready (${formatClock(state.duration)})`;
        await analyzeServerAudio(info.fileId);
        state.segments = scriptToTimedSegments(DEFAULT_SCRIPT, state.duration, state.speechRegions, state.style.wordsPerLine || 3);
        renderSegmentsEditor();
        showToast('Demo Reel loaded! Hit Play or Export Video.');
        return;
      }
    } catch {
      // Fall back to pure browser demo reel
    }
  }

  // Pure static-site animated Demo Reel
  state.hasVideo = false;
  state.fileId = null;
  state.localFile = null;
  state.duration = 10;
  state.currentTime = 0;
  $('#upload-label').textContent = 'Demo Cosmic Reel Ready (10.0s)';
  state.segments = scriptToTimedSegments(DEFAULT_SCRIPT, 10, null, state.style.wordsPerLine || 3);
  renderSegmentsEditor();
  if (!state.isPlaying) $('#btn-play-pause')?.click();
  showToast('Demo Reel playing! Switch templates or upload your own video.');
}

async function analyzeServerAudio(fileId) {
  try {
    const resp = await fetch('./api/analyze-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId }),
    });
    if (!resp.ok) return;
    const data = await resp.json();
    if (Array.isArray(data.waveform) && data.waveform.length > 0) {
      state.waveform = data.waveform;
      drawWaveform();
    }
    if (Array.isArray(data.speechRegions)) {
      state.speechRegions = data.speechRegions;
    }
  } catch {
    // Non-fatal
  }
}

function initUploadAndAI() {
  const dz = $('#upload-dropzone');
  const fileIn = $('#video-file-input');

  $('#btn-choose-file')?.addEventListener('click', (e) => {
    e.stopPropagation();
    fileIn.click();
  });
  dz?.addEventListener('click', () => fileIn.click());
  dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
  dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz?.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer.files?.[0]) handleMediaFile(e.dataTransfer.files[0]);
  });
  fileIn?.addEventListener('change', () => {
    if (fileIn.files?.[0]) handleMediaFile(fileIn.files[0]);
  });
  $('#btn-load-sample')?.addEventListener('click', (e) => {
    e.stopPropagation();
    loadSampleVideo();
  });

  // Free Browser Whisper AI (Zero API Key, Real Hinglish & Hindi)
  $('#btn-whisper-local')?.addEventListener('click', async () => {
    const audioSource = state.localFile || (state.fileId && state.serverOnline ? `./api/audio/${state.fileId}` : null);
    if (!audioSource) {
      showToast('First upload your video/audio file (with speech) to transcribe!', true);
      return;
    }
    const wrap = $('#ai-progress-wrap');
    const bar = $('#ai-progress-bar');
    const txt = $('#ai-progress-text');
    wrap.classList.remove('hidden');

    try {
      // Try server local whisper first if installed
      if (state.fileId && state.serverOnline) {
        const srv = await fetch('./api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileId: state.fileId, language: $('#studio-language').value }),
        }).then((r) => r.json());
        if (srv.mode === 'local-whisper' && srv.segments?.length) {
          const lang = $('#studio-language').value;
          state.segments = lang === 'hinglish'
            ? srv.segments.map((s, i) => normalizeSegment({ ...s, text: devanagariToHinglish(s.text), words: null }, i))
            : srv.segments;
          $('#script-input').value = lang === 'hinglish' ? devanagariToHinglish(srv.text) : srv.text;
          renderSegmentsEditor();
          wrap.classList.add('hidden');
          showToast('Transcribed via local Whisper!');
          return;
        }
      }

      const res = await transcribeWithLocalBrowserWhisper(audioSource, {
        language: $('#studio-language').value,
        modelSize: $('#whisper-model-size')?.value || 'base',
        wordsPerLine: state.style.wordsPerLine || 3,
        onProgress: (pct, msg) => {
          bar.style.width = `${pct}%`;
          txt.textContent = msg;
        },
      });
      state.segments = res.segments;
      if (res.waveform) {
        state.waveform = res.waveform;
        drawWaveform();
      }
      if (res.speechRegions) state.speechRegions = res.speechRegions;
      if (res.text) $('#script-input').value = res.text;
      renderSegmentsEditor();
      showToast(`AI generated ${res.segments.length} Hinglish/original caption segments!`);
    } catch (err) {
      showToast(`AI note: ${err.message}. You can also use Live Mic or Smart Script Sync!`, true);
    } finally {
      setTimeout(() => wrap.classList.add('hidden'), 1500);
    }
  });

  // Live Mic Dictation
  $('#btn-mic-dictate')?.addEventListener('click', () => {
    const btn = $('#btn-mic-dictate');
    if (state.activeMicRec) {
      state.activeMicRec.stop();
      state.activeMicRec = null;
      btn.textContent = '🎤 Live Mic Dictate';
      showToast('Mic dictation stopped');
      return;
    }
    state.segments = [];
    const rec = startLiveMicDictation({
      language: $('#studio-language').value,
      onSegment: (seg) => {
        state.segments.push(seg);
        renderSegmentsEditor();
      },
      onError: (err) => showToast(err.message, true),
      onEnd: () => {
        state.activeMicRec = null;
        btn.textContent = '🎤 Live Mic Dictate';
      },
    });
    if (rec) {
      state.activeMicRec = rec;
      btn.textContent = '⏹ Stop Mic';
      showToast('Listening… speak Hindi, Hinglish or English!');
    }
  });

  // Smart Hinglish Script Auto-Sync
  $('#script-input').value = DEFAULT_SCRIPT;
  $('#btn-sync-script')?.addEventListener('click', () => {
    const script = $('#script-input').value.trim();
    if (!script) return showToast('Paste your script first!', true);
    state.segments = scriptToTimedSegments(
      script,
      state.duration,
      state.speechRegions,
      state.style.wordsPerLine || 3
    );
    renderSegmentsEditor();
    showToast(`Synced ${state.segments.length} lines to audio cadence!`);
  });

  $('#btn-format-hinglish')?.addEventListener('click', () => {
    state.segments = state.segments.map((s, i) => normalizeSegment({ ...s, words: null }, i));
    renderSegmentsEditor();
    showToast('Highlighted viral power words & emojis!');
  });

  $('#btn-to-hinglish')?.addEventListener('click', () => {
    const raw = $('#script-input').value;
    if (raw) $('#script-input').value = devanagariToHinglish(raw);
    state.segments = state.segments.map((s, i) =>
      normalizeSegment({ ...s, text: devanagariToHinglish(s.text), words: null }, i)
    );
    renderSegmentsEditor();
    showToast('Converted Devanagari Hindi → Romanized Hinglish!');
  });

  // Import SRT/VTT
  $('#btn-import-srt-trigger')?.addEventListener('click', () => $('#srt-file-input').click());
  $('#srt-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    const parsed = file.name.toLowerCase().endsWith('.vtt') ? parseVtt(content) : parseSrt(content);
    if (parsed.length === 0) return showToast('No valid captions found in file.', true);
    state.segments = parsed;
    renderSegmentsEditor();
    showToast(`Imported ${parsed.length} caption segments!`);
  });
}

// --- Segments Timeline Editor ---
function renderSegmentsEditor() {
  $('#seg-count-badge').textContent = state.segments.length;
  const list = $('#segments-list');
  list.innerHTML = '';

  state.segments.forEach((seg, idx) => {
    const item = document.createElement('div');
    item.className = 'seg-item' + (state.currentTime >= seg.start && state.currentTime <= seg.end ? ' active' : '');
    item.innerHTML = `
      <div class="seg-times">
        <span>#${idx + 1}</span>
        <input type="number" step="0.1" min="0" value="${seg.start}" data-field="start" class="input" />
        <span>→</span>
        <input type="number" step="0.1" min="0" value="${seg.end}" data-field="end" class="input" />
        <button class="seg-del" title="Delete line">✕</button>
      </div>
      <input type="text" value="${seg.text.replace(/"/g, '&quot;')}" data-field="text" class="input" />
    `;

    item.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const field = inp.dataset.field;
        const updated = { ...state.segments[idx] };
        if (field === 'start' || field === 'end') {
          updated[field] = Number(inp.value);
          updated.words = null;
        } else {
          updated.text = inp.value;
          updated.words = null;
        }
        state.segments[idx] = normalizeSegment(updated, idx);
      });
    });

    item.querySelector('.seg-times span')?.addEventListener('click', () => seekTo(seg.start));
    item.querySelector('.seg-del')?.addEventListener('click', () => {
      state.segments.splice(idx, 1);
      renderSegmentsEditor();
    });

    list.appendChild(item);
  });
}

function initSegmentButtons() {
  $('#btn-add-segment')?.addEventListener('click', () => {
    const lastEnd = state.segments.length ? state.segments[state.segments.length - 1].end : 0;
    state.segments.push(normalizeSegment({
      start: lastEnd,
      end: Math.min(state.duration, lastEnd + 2),
      text: 'New viral caption',
    }, state.segments.length));
    renderSegmentsEditor();
  });

  $('#btn-reflow-words')?.addEventListener('click', () => {
    state.segments = reflowSegments(state.segments, state.style.wordsPerLine || 3);
    renderSegmentsEditor();
    showToast(`Reflowed to ${state.style.wordsPerLine || 3} words per line`);
  });
}

// --- Canvas Loop, Waveform & Drag Reposition ---
function updateCanvasDimensions() {
  const dims = ASPECT_RATIOS[state.aspectRatio] || ASPECT_RATIOS['9:16'];
  const canvas = $('#preview-canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
}

function drawWaveform() {
  const canvas = $('#waveform-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = canvas.clientWidth || 500);
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Highlight speech regions
  if (Array.isArray(state.speechRegions)) {
    ctx.fillStyle = 'rgba(139, 92, 246, 0.16)';
    for (const r of state.speechRegions) {
      const x1 = (r.start / state.duration) * w;
      const x2 = (r.end / state.duration) * w;
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
    }
  }

  const bars = state.waveform;
  const step = w / bars.length;
  bars.forEach((amp, i) => {
    const barH = Math.max(4, amp * (h * 0.82));
    const x = i * step;
    const y = (h - barH) / 2;
    const pct = i / bars.length;
    const playPct = state.currentTime / Math.max(1, state.duration);
    ctx.fillStyle = pct <= playPct ? '#a855f7' : 'rgba(148, 163, 184, 0.45)';
    ctx.fillRect(x + 1, y, Math.max(2, step - 2), barH);
  });
}

function seekTo(sec) {
  const target = clamp(sec, 0, state.duration);
  state.currentTime = target;
  const videoEl = $('#source-video');
  if (state.hasVideo && videoEl.readyState >= 1) {
    videoEl.currentTime = target;
  }
}

function initTransportAndCanvas() {
  const canvas = $('#preview-canvas');
  const ctx = canvas.getContext('2d');
  const videoEl = $('#source-video');
  updateCanvasDimensions();
  drawWaveform();

  // Drag caption position directly on canvas
  let dragging = false;
  const updatePosFromEvent = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    state.style.positionX = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, 15, 85));
    state.style.positionY = Math.round(clamp(((clientY - rect.top) / rect.height) * 100, 12, 90));
    if ($('#style-posy')) {
      $('#style-posy').value = state.style.positionY;
      $('#val-posy').textContent = state.style.positionY;
    }
  };
  canvas.addEventListener('pointerdown', (e) => { dragging = true; updatePosFromEvent(e); });
  window.addEventListener('pointermove', (e) => { if (dragging) updatePosFromEvent(e); });
  window.addEventListener('pointerup', () => { dragging = false; });

  // Waveform scrub
  $('#waveform-wrap')?.addEventListener('click', (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    seekTo(frac * state.duration);
  });

  // Play / Pause
  const togglePlay = () => {
    audioSfx.ensureContext();
    if (state.hasVideo) audioSfx.attachVideoVoiceEnhancer(videoEl);
    state.isPlaying = !state.isPlaying;
    $('#btn-play-pause').textContent = state.isPlaying ? '⏸ Pause' : '▶ Play';

    if (state.hasVideo) {
      if (state.isPlaying) {
        videoEl.playbackRate = Number($('#playback-rate').value || 1);
        videoEl.play().catch(() => {});
      } else {
        videoEl.pause();
      }
    }
  };

  $('#btn-play-pause')?.addEventListener('click', togglePlay);
  $('#btn-seek-back')?.addEventListener('click', () => seekTo(state.currentTime - 2));
  $('#btn-seek-fwd')?.addEventListener('click', () => seekTo(state.currentTime + 2));
  $('#playback-rate')?.addEventListener('change', (e) => {
    videoEl.playbackRate = Number(e.target.value || 1);
  });

  // 60fps render loop
  let lastFrameTs = performance.now();
  const tick = (now) => {
    const dt = (now - lastFrameTs) / 1000;
    lastFrameTs = now;

    if (state.isPlaying) {
      if (state.hasVideo && !videoEl.paused) {
        state.currentTime = videoEl.currentTime;
      } else {
        state.currentTime += dt * Number($('#playback-rate')?.value || 1);
      }

      // Loop within clip window or video duration
      const maxT = state.clipWindow ? state.clipWindow.end : state.duration;
      const minT = state.clipWindow ? state.clipWindow.start : 0;
      if (state.currentTime >= maxT) {
        seekTo(minT);
        if (!state.hasVideo) state.currentTime = minT;
      }

      // Word-synced Auto SFX trigger
      if (state.sfxMode !== 'off') {
        const seg = state.segments.find((s) => state.currentTime >= s.start && state.currentTime <= s.end);
        const w = seg?.words?.find((wd) => state.currentTime >= wd.start && state.currentTime <= wd.end);
        if (w) {
          const key = `${seg.id}_${w.start}`;
          if (key !== state.lastTriggeredWordKey) {
            state.lastTriggeredWordKey = key;
            if (state.sfxMode !== 'ding' || w.emphasis) {
              audioSfx.playSfx(state.sfxMode);
            }
          }
        }
      }
    }

    renderFrame(ctx, {
      width: canvas.width,
      height: canvas.height,
      videoEl,
      hasVideo: state.hasVideo,
      currentTime: state.currentTime,
      segments: state.segments,
      style: state.style,
      aspectRatio: state.aspectRatio,
      showSafeZone: state.showSafeZone,
    });

    $('#timecode-display').textContent = `${formatClock(state.currentTime)} / ${formatClock(state.duration)}`;
    const pct = clamp((state.currentTime / Math.max(1, state.duration)) * 100, 0, 100);
    $('#playhead-line').style.left = `${pct}%`;

    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// --- Export (FFmpeg 4K MP4 when local server online, or Browser Video+Audio on static live site) ---
async function triggerMp4Render(clipWindow = null) {
  if (!state.serverOnline || !state.fileId) {
    // Automatically run high-bitrate browser video+audio render on static live sites!
    return await triggerBrowserWebmExport();
  }
  const wrap = $('#export-progress-wrap');
  const bar = $('#export-progress-bar');
  const txt = $('#export-progress-text');
  const dlBox = $('#export-download-box');
  wrap.classList.remove('hidden');
  dlBox.classList.add('hidden');
  bar.style.width = '5%';
  txt.textContent = 'Starting FFmpeg watermark-free render…';

  try {
    const resp = await fetch('./api/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: state.fileId,
        segments: state.segments,
        styleConfig: state.style,
        aspectRatio: state.aspectRatio,
        quality: $('#export-quality').value,
        fps: Number($('#export-fps').value || 30),
        voiceEnhance: state.voiceEnhance,
        clipStart: clipWindow?.start ?? null,
        clipEnd: clipWindow?.end ?? null,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Render failed');

    const poll = setInterval(async () => {
      const st = await fetch(`./api/render/${data.jobId}/status`).then((r) => r.json());
      bar.style.width = `${st.progress || 10}%`;
      txt.textContent = `Rendering ${$('#export-quality').value.toUpperCase()} MP4… ${st.progress || 0}%`;

      if (st.status === 'done') {
        clearInterval(poll);
        txt.textContent = `Render Complete (${st.dims?.width}x${st.dims?.height}, Zero Watermark)`;
        dlBox.classList.remove('hidden');
        dlBox.innerHTML = `<a href=".${st.downloadUrl}" class="btn btn-primary btn-block" download>⬇ Download Watermark-Free MP4</a>`;
        showToast('Your watermark-free MP4 is ready!');
      } else if (st.status === 'failed') {
        clearInterval(poll);
        wrap.classList.add('hidden');
        showToast(st.error || 'Render failed', true);
      }
    }, 600);
  } catch (err) {
    wrap.classList.add('hidden');
    showToast(err.message, true);
  }
}

async function triggerBrowserWebmExport() {
  const canvas = $('#preview-canvas');
  const videoEl = $('#source-video');
  const wrap = $('#export-progress-wrap');
  const bar = $('#export-progress-bar');
  const txt = $('#export-progress-text');
  const dlBox = $('#export-download-box');

  wrap.classList.remove('hidden');
  dlBox.classList.add('hidden');
  bar.style.width = '4%';
  txt.textContent = 'Recording HD Video + Audio in browser…';
  showToast('Rendering video + audio in browser…');

  try {
    seekTo(0);
    state.isPlaying = true;
    if (state.hasVideo) videoEl.play().catch(() => {});

    const { blob, ext } = await exportBrowserVideo({
      canvas,
      videoEl,
      hasVideo: state.hasVideo,
      duration: state.duration,
      fps: Number($('#export-fps')?.value || 30),
      onProgress: (pct) => {
        bar.style.width = `${pct}%`;
        txt.textContent = `Rendering Video + Audio… ${pct}%`;
      },
    });

    state.isPlaying = false;
    if (state.hasVideo) videoEl.pause();
    bar.style.width = '100%';
    txt.textContent = 'Browser Export Complete (Zero Watermark)';
    const url = URL.createObjectURL(blob);
    dlBox.classList.remove('hidden');
    dlBox.innerHTML = `<a href="${url}" class="btn btn-primary btn-block" download="now-caption-export.${ext}">⬇ Download Video (.${ext.toUpperCase()})</a>`;
    showToast('Your watermark-free video is ready!');
  } catch (err) {
    state.isPlaying = false;
    wrap.classList.add('hidden');
    showToast(err.message, true);
  }
}

function initExportButtons() {
  $('#btn-export-mp4')?.addEventListener('click', () => triggerMp4Render(null));
  $('#btn-export-webm')?.addEventListener('click', triggerBrowserWebmExport);
  $('#btn-dl-srt')?.addEventListener('click', () => downloadTextFile('now-caption.srt', generateSrt(state.segments)));
  $('#btn-dl-vtt')?.addEventListener('click', () => downloadTextFile('now-caption.vtt', generateVtt(state.segments), 'text/vtt'));
  $('#btn-dl-ass')?.addEventListener('click', () => {
    const dims = ASPECT_RATIOS[state.aspectRatio] || ASPECT_RATIOS['9:16'];
    downloadTextFile('now-caption-kinetic.ass', generateAss(state.segments, state.style, dims));
  });
  $('#btn-dl-json')?.addEventListener('click', () => {
    downloadTextFile(
      'now-caption-project.json',
      JSON.stringify({ templateId: state.templateId, style: state.style, segments: state.segments }, null, 2),
      'application/json'
    );
  });
}

// --- Vault ---
async function refreshVaultList() {
  const list = $('#vault-list');
  const projects = await listVaultProjects();
  if (projects.length === 0) {
    list.innerHTML = '<p style="color:var(--muted);font-size:0.84rem">No saved projects yet. Click Save above to store locally forever.</p>';
    return;
  }
  list.innerHTML = '';
  projects.forEach((p) => {
    const row = document.createElement('div');
    row.className = 'vault-item';
    row.innerHTML = `
      <div>
        <strong style="font-size:0.85rem">${p.name}</strong>
        <div style="font-size:0.72rem;color:var(--muted)">${p.segments?.length || 0} lines • ${p.templateId}</div>
      </div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm btn-primary">Load</button>
        <button class="btn btn-sm btn-ghost">✕</button>
      </div>
    `;
    const [loadBtn, delBtn] = row.querySelectorAll('button');
    loadBtn.addEventListener('click', () => {
      state.segments = p.segments || [];
      state.templateId = p.templateId || 'karaoke-pop';
      state.style = p.style || state.style;
      syncStyleInputsFromState();
      renderSegmentsEditor();
      showToast(`Loaded "${p.name}"`);
    });
    delBtn.addEventListener('click', async () => {
      await deleteVaultProject(p.id);
      refreshVaultList();
    });
    list.appendChild(row);
  });
}

function initVault() {
  $('#btn-save-project')?.addEventListener('click', async () => {
    const name = $('#project-name-input').value.trim() || 'Untitled Reel';
    await saveProjectToVault({
      name,
      templateId: state.templateId,
      style: state.style,
      aspectRatio: state.aspectRatio,
      segments: state.segments,
    });
    refreshVaultList();
    showToast(`Saved "${name}" to local Vault!`);
  });
}

// --- AI Viral Clipper ---
function renderViralClips() {
  const container = $('#clipper-results');
  const clips = findViralHooks(state.segments, 8, 45);
  if (clips.length === 0) {
    container.innerHTML = '<div class="glass-card clip-card"><p>Load or transcribe a video in Studio first to detect viral hooks.</p></div>';
    return;
  }
  container.innerHTML = '';
  clips.forEach((clip, idx) => {
    const card = document.createElement('article');
    card.className = 'glass-card clip-card';
    card.innerHTML = `
      <span class="clip-score">🔥 Viral Score ${clip.score}/100 • Clip #${idx + 1}</span>
      <h3 style="margin:0;font-size:1.05rem">${clip.hookTitle}</h3>
      <div style="font-size:0.82rem;color:var(--muted)">
        ${formatClock(clip.start)} → ${formatClock(clip.end)} (${clip.duration.toFixed(1)}s)<br/>
        ${clip.reason}
      </div>
      <div style="display:flex;gap:8px;margin-top:auto">
        <button class="btn btn-sm btn-ghost">▶ Preview in Studio</button>
        <button class="btn btn-sm btn-primary">⬇ Render Clip MP4</button>
      </div>
    `;
    const [prevBtn, expBtn] = card.querySelectorAll('button');
    prevBtn.addEventListener('click', () => {
      state.clipWindow = { start: clip.start, end: clip.end };
      switchView('studio');
      seekTo(clip.start);
      if (!state.isPlaying) $('#btn-play-pause').click();
      showToast(`Previewing Viral Clip #${idx + 1}`);
    });
    expBtn.addEventListener('click', () => {
      switchView('studio');
      $$('[data-right-tab]').find((b) => b.dataset.rightTab === 'export')?.click();
      triggerMp4Render({ start: clip.start, end: clip.end });
    });
    container.appendChild(card);
  });
}

// --- Boot ---
async function boot() {
  initNavigation();
  initHeroShowcase();
  initLanguageShowcase();
  initTemplatesGallery();
  initStyleControls();
  initUploadAndAI();
  initSegmentButtons();
  initTransportAndCanvas();
  initExportButtons();
  initVault();
  renderSegmentsEditor();

  $('#btn-run-clipper')?.addEventListener('click', renderViralClips);

  try {
    const health = await fetch('./api/health').then((r) => (r.ok ? r.json() : null));
    const pill = $('#server-status-pill');
    if (health?.ok && health.capabilities?.ffmpeg) {
      state.serverOnline = true;
      pill.textContent = 'FFmpeg 4K Ready';
      pill.classList.add('ready');
    } else {
      state.serverOnline = false;
      pill.textContent = 'Live Web Studio';
      pill.classList.add('ready');
    }
  } catch {
    state.serverOnline = false;
    const pill = $('#server-status-pill');
    pill.textContent = 'Live Web Studio';
    pill.classList.add('ready');
  }
}

boot();
