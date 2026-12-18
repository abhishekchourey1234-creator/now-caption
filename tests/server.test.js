import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server/index.js';
import { scriptToTimedSegments } from '../shared/captionEngine.js';
import { getTemplateById } from '../shared/templates.js';

test('Server API end-to-end: health, sample video, audio analysis, and FFmpeg MP4 render', async () => {
  const server = await createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health check
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.brand, 'Now Caption');
    assert.equal(health.capabilities.ffmpeg, true);
    assert.equal(health.capabilities.libx264, true);

    // 2. HTML landing page
    const html = await fetch(`${baseUrl}/`).then((r) => r.text());
    assert.ok(html.includes('Now Caption'));

    // 3. Create/load sample video
    const sample = await fetch(`${baseUrl}/api/sample-video`, { method: 'POST' }).then((r) => r.json());
    assert.equal(sample.fileId, 'sample_demo');
    assert.ok(sample.duration >= 9);

    // 4. Audio waveform & VAD speech regions
    const analysis = await fetch(`${baseUrl}/api/analyze-audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId: sample.fileId }),
    }).then((r) => r.json());
    assert.ok(Array.isArray(analysis.waveform));
    assert.ok(analysis.waveform.length >= 40);
    assert.ok(Array.isArray(analysis.speechRegions));

    // 5. Real FFmpeg MP4 render with ASS burned-in captions (trimmed 2s clip for fast test)
    const segments = scriptToTimedSegments('Now Caption 4K Free!', 2, null, 2);
    const renderStart = await fetch(`${baseUrl}/api/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: sample.fileId,
        segments,
        styleConfig: getTemplateById('karaoke-pop'),
        aspectRatio: '9:16',
        quality: '720p',
        fps: 30,
        voiceEnhance: true,
        clipStart: 0,
        clipEnd: 2,
      }),
    }).then((r) => r.json());

    assert.ok(renderStart.jobId);

    // Poll until complete
    let status;
    for (let i = 0; i < 40; i++) {
      status = await fetch(`${baseUrl}/api/render/${renderStart.jobId}/status`).then((r) => r.json());
      if (status.status === 'done' || status.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 300));
    }

    assert.equal(status.status, 'done', `Render failed: ${status.error}`);
    assert.equal(status.dims.width, 720);
    assert.equal(status.dims.height, 1280);

    // 6. Download MP4 bytes
    const mp4Resp = await fetch(`${baseUrl}${status.downloadUrl}`);
    assert.equal(mp4Resp.status, 200);
    const buf = Buffer.from(await mp4Resp.arrayBuffer());
    assert.ok(buf.length > 5000, 'Rendered MP4 should be non-trivial size');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
