import test from 'node:test';
import assert from 'node:assert/strict';
import { linkModelSample } from '../public/sample.js';
import { makeDraft, validateWorkspace } from '../public/model.js';
import { collectPages } from '../backend/public-web.js';
import { analyze } from '../backend/analyze.js';
import { EN, PATTERNS } from '../public/i18n-en.js';

const cjk = /[一-鿿]/;
const chineseOutsideCopy = (value, path = 'sample') => typeof value === 'string' ? (cjk.test(value) ? [path] : [])
  : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, item]) => key === 'zh' ? [] : chineseOutsideCopy(item, `${path}.${key}`)) : [];

test('English sample has no Chinese outside its copy.zh and still drafts in both languages', () => {
  const sample = linkModelSample('en');
  assert.deepEqual(chineseOutsideCopy(sample), []);
  const restored = validateWorkspace(JSON.parse(JSON.stringify({ schema: 1, projects: [sample], activeId: sample.id }))).projects[0];
  assert.equal(restored.sampleLanguage, 'en');
  assert.match(makeDraft(restored, 'en').proposal, /^# LinkModel · A clearer visual hierarchy/);
  assert.match(makeDraft(restored, 'zh').proposal, /^# LinkModel · 让品牌表达/);
  assert.equal(linkModelSample().sampleLanguage, undefined);
});

test('collected source notes follow the interface language', async () => {
  const html = `<html><head><title>Fixture</title></head><body><main>${'Public product text for collection. '.repeat(6)}</main></body></html>`;
  const transport = async () => new Response(html, { headers: { 'content-type': 'text/html' } });
  const en = await collectPages('https://example.com/', { transport, lang: 'en' });
  assert.ok(!cjk.test(en.sources[0].limitation + en.sources[0].method + en.coverage));
  const zh = await collectPages('https://example.com/', { transport });
  assert.match(zh.sources[0].method, /自动采集/);
});

test('AI main fields are requested in the interface language', async () => {
  const prompts = {};
  for (const lang of ['en', undefined]) {
    await analyze({ url: 'https://example.com/', focus: '', lang, sources: [{ id: 'E1', url: 'https://example.com/', title: 'Fixture', excerpt: 'Text', limitation: '' }] },
      { OPENAI_API_KEY: 'fixture-key', OPENAI_MODEL: 'fixture-model' },
      { fetcher: async (url, options) => { prompts[lang || 'zh'] = JSON.parse(options.body).instructions; throw new Error('stop'); } }).catch(() => {});
  }
  assert.match(prompts.en, /main fields in fluent English/);
  assert.match(prompts.zh, /main fields in Chinese/);
  assert.ok(!prompts.en.includes('{{LANGUAGE}}'));
});

test('English dictionary entries are complete', () => {
  for (const [key, value] of Object.entries(EN)) {
    assert.ok(cjk.test(key) || /[！-～]/.test(key), `key without Chinese: ${key}`);
    assert.ok(value.trim() && !cjk.test(value), `missing or Chinese translation for ${key}`);
  }
  for (const [pattern] of PATTERNS) assert.ok(pattern instanceof RegExp);
});
