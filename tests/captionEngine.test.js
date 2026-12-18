import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPTION_TEMPLATES, getTemplateById } from '../shared/templates.js';
import {
  cssColorToAss,
  devanagariToHinglish,
  findViralHooks,
  formatTimestampAss,
  formatTimestampSrt,
  generateAss,
  generateSrt,
  generateVtt,
  isPowerWord,
  parseSrt,
  parseVtt,
  pickEmojiForWord,
  reflowSegments,
  scriptToTimedSegments,
} from '../shared/captionEngine.js';
import { computeTargetDimensions } from '../server/ffmpegPipeline.js';

test('templates catalog has 28 unique free templates', () => {
  assert.equal(CAPTION_TEMPLATES.length, 28);
  const ids = new Set(CAPTION_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, 28);
  assert.equal(getTemplateById('unknown-id').id, 'karaoke-pop');
});

test('SRT and VTT roundtrip formatting and parsing', () => {
  const sample = [
    { start: 0.5, end: 2.25, text: 'Bhai honestly ye free hai' },
    { start: 2.5, end: 4.8, text: '4K export zero watermark' },
  ];
  const srt = generateSrt(sample);
  const parsedSrt = parseSrt(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].text, 'Bhai honestly ye free hai');
  assert.ok(Math.abs(parsedSrt[1].start - 2.5) < 0.01);

  const vtt = generateVtt(sample);
  assert.ok(vtt.startsWith('WEBVTT'));
  const parsedVtt = parseVtt(vtt);
  assert.equal(parsedVtt.length, 2);
  assert.equal(formatTimestampSrt(3661.25), '01:01:01,250');
  assert.equal(formatTimestampAss(65.5), '0:01:05.50');
});

test('Hinglish script auto-sync respects speech regions and power words', () => {
  assert.equal(isPowerWord('free!'), true);
  assert.equal(isPowerWord('Bhai'), true);
  assert.equal(isPowerWord('10x'), true);
  assert.equal(isPowerWord('table'), false);

  const regions = [
    { start: 1.0, end: 3.0 },
    { start: 5.0, end: 8.0 },
  ];
  const segs = scriptToTimedSegments('Bhai ye free trick 10x fast kaam karti hai', 10, regions, 3);
  assert.ok(segs.length >= 2);
  // First segment should start inside the first speech region (>= 1.0s), skipping initial silence
  assert.ok(segs[0].start >= 1.0);
  // Last segment should end inside or before end of second speech region (<= 8.05s)
  assert.ok(segs[segs.length - 1].end <= 8.05);

  const reflowed = reflowSegments(segs, 2);
  assert.ok(reflowed.length >= segs.length);
});

test('ASS subtitle generator outputs valid v4+ kinetic script', () => {
  const segs = scriptToTimedSegments('Now Caption free 4K export!', 5, null, 3);
  const tpl = getTemplateById('3d-depth-bold');
  const ass = generateAss(segs, tpl, { width: 1080, height: 1920 });

  assert.ok(ass.includes('PlayResX: 1080'));
  assert.ok(ass.includes('PlayResY: 1920'));
  assert.ok(ass.includes('Style: NowCaption,Anton'));
  assert.ok(ass.includes('Dialogue: 0,'));
  assert.equal(cssColorToAss('#FF0000'), '&H000000FF');
});

test('AI Viral Hook Finder scores and extracts top clips', () => {
  const longSegs = Array.from({ length: 24 }, (_, i) => ({
    start: i * 2.5,
    end: (i + 1) * 2.5,
    text: i === 4 ? 'Stop! Ye free secret trick 10x viral hai?' : 'Normal creator workflow line here',
  }));
  const hooks = findViralHooks(longSegs, 10, 25);
  assert.ok(hooks.length >= 1);
  assert.ok(hooks[0].score >= 60);
});

test('computeTargetDimensions returns even 4K and 1080p dimensions', () => {
  const d4k = computeTargetDimensions('9:16', '4k');
  assert.equal(d4k.width, 2160);
  assert.equal(d4k.height, 3840);

  const d169 = computeTargetDimensions('16:9', '1080p');
  assert.equal(d169.width, 1920);
  assert.equal(d169.height, 1080);
});

test('devanagariToHinglish romanizes Hindi while preserving English words', () => {
  const input = 'भाई honestly ये free trick बहुत सही है!';
  const out = devanagariToHinglish(input);
  assert.equal(out, 'bhai honestly ye free trick bahut sahi hai!');
  assert.equal(pickEmojiForWord('viral!'), '🔥');
  assert.equal(pickEmojiForWord('free'), '🎁');
});
