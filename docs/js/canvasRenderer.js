/**
 * Now Caption — 60fps HTML5 Canvas Kinetic Caption & Safe-Zone Compositor
 * Supports mixed-font hero emphasis, gradient fills, 3D extrusion, tilt pop,
 * auto-emoji badges, readability vignette, and Canvas+Audio video export.
 */

import { clamp, pickEmojiForWord } from '../shared/captionEngine.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawSafeZones(ctx, width, height, aspectRatio) {
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
  ctx.lineWidth = Math.max(2, width * 0.0025);
  ctx.setLineDash([12, 10]);

  if (aspectRatio === '9:16' || aspectRatio === '4:5') {
    const topH = height * 0.12;
    const botH = height * 0.19;
    const rightW = width * 0.14;
    ctx.fillRect(0, 0, width, topH);
    ctx.fillRect(0, height - botH, width, botH);
    ctx.fillRect(width - rightW, height * 0.38, rightW, height * 0.43);

    ctx.strokeRect(width * 0.06, topH, width * 0.8, height - topH - botH);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.8)';
    ctx.font = `700 ${Math.round(width * 0.022)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('REELS / SHORTS SAFE ZONE', width * 0.08, topH + width * 0.035);
  } else {
    const padX = width * 0.06;
    const padY = height * 0.08;
    ctx.strokeRect(padX, padY, width - padX * 2, height - padY * 2);
  }
  ctx.restore();
}

export function renderFrame(ctx, {
  width,
  height,
  videoEl,
  hasVideo,
  currentTime,
  segments,
  style,
  aspectRatio,
  showSafeZone = false,
}) {
  ctx.clearRect(0, 0, width, height);

  // 1. Video cover-crop or animated cosmic gradient background
  if (hasVideo && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const targetRatio = width / height;
    const vidRatio = vw / vh;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (vidRatio > targetRatio) {
      sw = vh * targetRatio;
      sx = (vw - sw) / 2;
    } else {
      sh = vw / targetRatio;
      sy = (vh - sh) / 2;
    }
    ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, width, height);
  } else {
    const shift = Math.sin(currentTime * 0.8) * 0.12;
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#070512');
    grad.addColorStop(clamp(0.48 + shift, 0.2, 0.8), '#2e1065');
    grad.addColorStop(1, '#082f49');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Optional readability vignette behind caption zone (Capish-style)
  if (style.bottomVignette) {
    const vig = ctx.createLinearGradient(0, height * 0.48, 0, height);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, height * 0.48, width, height * 0.52);
  }

  if (showSafeZone) {
    drawSafeZones(ctx, width, height, aspectRatio);
  }

  // 2. Find active caption segment
  const activeSeg = (segments || []).find((s) => currentTime >= s.start && currentTime <= s.end);
  if (!activeSeg) return;

  const words = activeSeg.words && activeSeg.words.length > 0
    ? activeSeg.words
    : [{ text: activeSeg.text, start: activeSeg.start, end: activeSeg.end, emphasis: false }];

  const scale = Math.min(width, height) / 1080;
  const baseFontSize = Math.round((Number(style.fontSize) || 64) * scale * 1.06);
  const fontWeight = style.fontWeight || 800;
  const baseFontFamily = `"${style.fontFamily || 'Montserrat'}", sans-serif`;
  const heroFontFamily = style.heroFontFamily ? `"${style.heroFontFamily}", sans-serif` : baseFontFamily;
  const heroScale = Number(style.heroScale) || 1.18;
  const uppercase = Boolean(style.uppercase);
  const lineHeight = baseFontSize * (Number(style.lineHeight) || 1.24);
  const maxLineWidth = width * 0.86;
  const anim = style.animation || 'pop';

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const getWordFont = (isHero) => {
    const sz = isHero ? Math.round(baseFontSize * Math.min(1.3, heroScale * 0.92)) : baseFontSize;
    const italic = isHero && style.heroItalic ? 'italic ' : '';
    const fam = isHero ? heroFontFamily : baseFontFamily;
    return `${italic}${fontWeight} ${sz}px ${fam}`;
  };

  ctx.font = getWordFont(false);
  const spaceW = ctx.measureText(' ').width * 1.15;

  const measured = words.map((w, idx) => {
    const label = uppercase ? w.text.toUpperCase() : w.text;
    const isCurrent = currentTime >= w.start && currentTime <= w.end;
    const isPast = currentTime > w.end;
    const isHero = Boolean(w.emphasis && style.heroFontFamily);
    ctx.font = getWordFont(isHero);
    return {
      ...w,
      idx,
      label,
      isCurrent,
      isPast,
      isHero,
      emoji: style.autoEmoji ? pickEmojiForWord(w.text) : '',
      width: ctx.measureText(label).width,
    };
  });

  // Wrap into balanced lines
  const lines = [];
  let currentLine = [];
  let lineW = 0;
  for (const item of measured) {
    const addW = currentLine.length === 0 ? item.width : spaceW + item.width;
    if (currentLine.length > 0 && lineW + addW > maxLineWidth) {
      lines.push({ items: currentLine, width: lineW });
      currentLine = [item];
      lineW = item.width;
    } else {
      currentLine.push(item);
      lineW += addW;
    }
  }
  if (currentLine.length > 0) lines.push({ items: currentLine, width: lineW });

  const centerX = (clamp(Number(style.positionX ?? 50), 10, 90) / 100) * width;
  const centerY = (clamp(Number(style.positionY ?? 74), 10, 92) / 100) * height;
  const totalBlockH = lines.length * lineHeight;
  const segElapsed = Math.max(0, currentTime - activeSeg.start);

  let blockScale = 1;
  let blockOffsetY = 0;
  if ((anim === 'pop' || anim === 'bounce') && segElapsed < 0.13) {
    const t = segElapsed / 0.13;
    blockScale = 0.86 + 0.18 * Math.sin(t * Math.PI * 0.72);
  } else if (anim === 'slide' && segElapsed < 0.15) {
    blockOffsetY = (1 - segElapsed / 0.15) * 28 * scale;
  }

  ctx.translate(centerX, centerY + blockOffsetY);
  ctx.scale(blockScale, blockScale);

  // Optional container background box
  if (style.boxColor && anim !== 'karaoke') {
    const widest = Math.max(...lines.map((l) => l.width), 80);
    const padX = 30 * scale;
    const padY = 18 * scale;
    ctx.fillStyle = style.boxColor;
    drawRoundedRect(
      ctx,
      -widest / 2 - padX,
      -totalBlockH / 2 - padY * 0.6,
      widest + padX * 2,
      totalBlockH + padY * 1.2,
      (Number(style.boxRadius) || 16) * scale
    );
    ctx.fill();
  }

  const strokeW = (Number(style.strokeWidth) || 0) * scale;
  const depth3d = (Number(style.depth3d) || 0) * scale;

  lines.forEach((line, lineIdx) => {
    const y = -totalBlockH / 2 + lineHeight * (lineIdx + 0.5);
    let cursorX = -line.width / 2;

    line.items.forEach((word) => {
      if (anim === 'reveal' && !word.isCurrent && !word.isPast) {
        cursorX += word.width + spaceW;
        return;
      }

      const wordElapsed = Math.max(0, currentTime - word.start);
      let wScale = 1;
      let wJumpY = 0;
      let wRotateRad = 0;

      if (word.isCurrent && (anim === 'pop' || anim === 'bounce')) {
        const p = clamp(wordElapsed / 0.14, 0, 1);
        const boost = (heroScale - 1) * 0.85;
        wScale = 1 + boost * Math.sin(p * Math.PI * 0.82);
        if (anim === 'bounce') wJumpY = -10 * scale * Math.sin(p * Math.PI);
        if (style.tiltDeg) {
          const sign = word.idx % 2 === 0 ? 1 : -1;
          wRotateRad = ((Number(style.tiltDeg) * sign) * Math.PI) / 180;
        }
      }

      const wordCenterX = cursorX + word.width / 2;
      ctx.save();
      ctx.translate(wordCenterX, y + wJumpY);
      if (wRotateRad) ctx.rotate(wRotateRad);
      ctx.scale(wScale, wScale);
      ctx.font = getWordFont(word.isHero);

      // Active word highlight pill
      if (word.isCurrent && style.boxColor && anim === 'karaoke') {
        ctx.fillStyle = style.boxColor;
        const px = 16 * scale;
        const py = baseFontSize * 0.6;
        drawRoundedRect(ctx, -word.width / 2 - px, -py, word.width + px * 2, py * 2, (Number(style.boxRadius) || 16) * scale);
        ctx.fill();
      }

      // Glitch chromatic offset
      if (anim === 'glitch' && word.isCurrent) {
        ctx.fillStyle = '#FF006E';
        ctx.fillText(word.label, -word.width / 2 - 4 * scale, -2 * scale);
        ctx.fillStyle = '#00F5D4';
        ctx.fillText(word.label, -word.width / 2 + 4 * scale, 2 * scale);
      }

      // 3D depth extrusion layers
      if (depth3d > 0) {
        ctx.fillStyle = style.shadowColor || '#1e1b4b';
        for (let d = Math.ceil(depth3d); d >= 1; d--) {
          ctx.fillText(word.label, -word.width / 2 + d, d * 1.15);
        }
      }

      if (style.shadowBlur > 0) {
        ctx.shadowColor = word.isCurrent && anim === 'glow'
          ? (style.activeColor || '#22D3EE')
          : (style.shadowColor || 'rgba(0,0,0,0.88)');
        ctx.shadowBlur = Number(style.shadowBlur) * scale;
      }

      if (strokeW > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = strokeW * 2;
        ctx.strokeStyle = style.strokeColor || '#000000';
        ctx.strokeText(word.label, -word.width / 2, 0);
      }

      // Gradient fill on active or hero words when configured
      let fillStyle = style.textColor || '#FFFFFF';
      if ((word.isCurrent || word.emphasis) && Array.isArray(style.gradientColors) && style.gradientColors.length >= 2) {
        const textGrad = ctx.createLinearGradient(-word.width / 2, -baseFontSize * 0.5, word.width / 2, baseFontSize * 0.5);
        textGrad.addColorStop(0, style.gradientColors[0]);
        textGrad.addColorStop(1, style.gradientColors[1]);
        fillStyle = textGrad;
      } else if (word.isCurrent) {
        fillStyle = word.emphasis ? (style.accentColor || style.activeColor) : (style.activeColor || '#FACC15');
      } else if (word.emphasis) {
        fillStyle = style.accentColor || style.activeColor || '#A855F7';
      }

      ctx.fillStyle = fillStyle;
      ctx.fillText(word.label, -word.width / 2, 0);

      // Floating Auto-Emoji badge on active emphasized word
      if (word.isCurrent && word.emoji) {
        ctx.shadowBlur = 8 * scale;
        ctx.font = `${Math.round(baseFontSize * 0.72)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(word.emoji, 0, -baseFontSize * 0.85);
      }

      ctx.restore();
      cursorX += word.width + spaceW;
    });
  });

  ctx.restore();
}

/**
 * Capture Canvas + Source Video Audio directly in browser (works on static sites & GitHub Pages).
 */
export async function exportBrowserVideo({ canvas, videoEl, hasVideo, duration, fps = 30, onStart, onProgress }) {
  if (!canvas.captureStream) {
    throw new Error('Canvas captureStream is not supported in this browser.');
  }

  const canvasStream = canvas.captureStream(fps);
  const tracks = [...canvasStream.getVideoTracks()];

  // Mix source video audio if present
  let audioCtx;
  if (hasVideo && videoEl && typeof videoEl.captureStream === 'function') {
    try {
      const vidStream = videoEl.captureStream();
      vidStream.getAudioTracks().forEach((t) => tracks.push(t));
    } catch {
      // Fallback: silent video track if captureStream blocked
    }
  } else if (hasVideo && videoEl && (window.AudioContext || window.webkitAudioContext)) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createMediaElementSource(videoEl);
      src.connect(dest);
      src.connect(audioCtx.destination);
      dest.stream.getAudioTracks().forEach((t) => tracks.push(t));
    } catch {
      // Ignore if element already connected
    }
  }

  const combined = new MediaStream(tracks);
  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const recorder = new MediaRecorder(combined, {
    mimeType,
    videoBitsPerSecond: 10_000_000,
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const totalMs = Math.min(duration || 10, 120) * 1000;
  if (onStart) onStart();

  return await new Promise((resolve) => {
    const startTs = performance.now();
    const timer = setInterval(() => {
      const pct = clamp(Math.round(((performance.now() - startTs) / totalMs) * 100), 1, 99);
      if (onProgress) onProgress(pct);
    }, 250);

    recorder.onstop = () => {
      clearInterval(timer);
      if (audioCtx) audioCtx.close().catch(() => {});
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      resolve({ blob: new Blob(chunks, { type: mimeType }), ext });
    };

    recorder.start(250);
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, totalMs);
  });
}
