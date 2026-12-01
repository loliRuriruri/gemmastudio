const assert = require('assert');
const PE = require('./asar_live/src/prompt-extractor');

const cases = [
  ['blue hair', 0.1, '(blue hair:1.1)'],
  ['blue hair', -0.1, '(blue hair:0.9)'],
  ['(blue hair:1.1)', 0.1, '(blue hair:1.2)'],
  ['(blue hair:1.1)', -0.1, 'blue hair'],
  ['(blue hair)', 0.1, '(blue hair:1.2)'],
  ['(blue hair)', -0.1, 'blue hair'],
  ['(blue hair:1.8)', 0.1, '(blue hair:1.8)'],
  ['(blue hair:0.5)', -0.1, '(blue hair:0.5)'],
  ['(a:b:1.2)', 0.1, '(a:b:1.3)']
];
for (const [input, delta, expected] of cases) {
  assert.strictEqual(PE.adjustEmphasis(input, delta), expected, input + ' ' + delta);
}

const prose = 'soft window light in the style of @wada and a cat';
const caret = prose.indexOf('@wada') + '@wada'.length;
const span = PE.artistSpan(prose, caret, 'prose');
assert.strictEqual(span.text, '@wada');
assert.strictEqual(PE.artistQuery('prose', span.text), 'wada');
const inserted = prose.slice(0, span.start) + PE.artistInsert('prose', 'wada arco') + prose.slice(span.end);
assert.strictEqual(inserted, 'soft window light in the style of wada arco and a cat');

const anima = '1girl, wada, solo';
const animaCaret = anima.indexOf('wada') + 2;
const animaSpan = PE.artistSpan(anima, animaCaret, 'anima');
assert.strictEqual(animaSpan.text, 'wada');
assert.strictEqual(
  anima.slice(0, animaSpan.start) + PE.artistInsert('anima', 'wada arco') + anima.slice(animaSpan.end),
  '1girl, @wada arco, solo'
);
assert.strictEqual(PE.artistQuery('prose', 'wada arco'), '');
assert.strictEqual(PE.artistQuery('anima', '@wada_arco'), 'wada arco');
assert.strictEqual(PE.artistQuery('anima', 'standing on a train platform at sunset'), '');
assert.strictEqual(PE.artistQuery('anima', '(blue hair:1.1)'), '');

const long = 'a very long descriptive sentence about a person standing beside a window with soft light';
const word = PE.emphasisBounds(long, long.indexOf('window') + 2);
assert.strictEqual(word.text, 'window');
const tag = PE.emphasisBounds('1girl, blue eyes, solo', '1girl, blue'.length);
assert.strictEqual(tag.text, 'blue eyes');

const sample = [
  { category: 1, label: 'wada arco', value: 'wada_arco', post_count: 1047, tag: { is_deprecated: false } },
  { category: 3, label: 'oounabara to wadanohara', value: 'oounabara_to_wadanohara', post_count: 709, tag: { is_deprecated: false } },
  { category: 1, label: 'old artist', value: 'old_artist', post_count: 3, tag: { is_deprecated: true } },
  { category: 4, label: 'wadanohara', value: 'wadanohara', post_count: 420, tag: { is_deprecated: false } },
  { category: 1, label: 'wada kazu', value: 'wada_kazu', post_count: 509, tag: { is_deprecated: false } }
];
const artists = PE.artistSuggestions(sample);
assert.deepStrictEqual(artists.map(item => item.tag), ['wada_arco', 'wada_kazu']);
assert.strictEqual(artists[0].name, 'wada arco');

const picks = [{ tag: 'wada_arco', name: 'wada arco' }, { tag: 'wada_kazu', name: 'wada kazu' }];
assert.strictEqual(PE.appendArtists('1girl, solo', picks, 'anima'), '1girl, solo, @wada arco, @wada kazu');
assert.strictEqual(PE.appendArtists('1girl, solo, @wada arco', picks, 'anima'), '1girl, solo, @wada arco, @wada kazu');
assert.strictEqual(PE.appendArtists('A girl at a window.', picks, 'real'), 'A girl at a window. The image is in the style of wada arco, wada kazu.');
assert.strictEqual(PE.appendArtists('A girl at a window. The image is in the style of wada arco, wada kazu.', picks, 'qwen'), 'A girl at a window. The image is in the style of wada arco, wada kazu.');
assert.strictEqual(PE.appendArtists('scene', picks, 'video'), 'scene');
const weighted = [{ tag: 'wada_arco', name: 'wada arco', weight: 1.3 }, { tag: 'wada_kazu', name: 'wada kazu', weight: 0.7 }];
assert.strictEqual(PE.appendArtists('1girl, solo', weighted, 'anima'), '1girl, solo, (@wada arco:1.3), (@wada kazu:0.7)');
assert.strictEqual(PE.appendArtists('1girl, solo, (@wada arco:1.3), (@wada kazu:0.7)', weighted, 'anima'), '1girl, solo, (@wada arco:1.3), (@wada kazu:0.7)');
assert.strictEqual(PE.appendArtists('A girl at a window.', weighted, 'moss'), 'A girl at a window. The image is in the style of (wada arco:1.3), (wada kazu:0.7).');
assert.strictEqual(PE.artistWeight(1.26), 1.3);
assert.strictEqual(PE.artistWeight(9), 1.8);
assert.strictEqual(PE.artistWeight(0.1), 0.5);

const tagRows = [
  { value: 'watercolor_(medium)', label: 'watercolor (medium)', category: 0, post_count: 100 },
  { value: 'wada_arco', label: 'wada arco', category: 1, post_count: 50 },
  { value: 'hatsune_miku', label: 'hatsune miku', category: 4, post_count: 80 },
  { value: '2024', label: '2024', category: 0, post_count: 20 },
  { value: 'bad tag!', label: 'bad', category: 0, post_count: 1 },
  { value: 'vocaloid', label: 'vocaloid', category: 3, post_count: 9 }
];
const suggested = PE.tagSuggestions(tagRows);
assert.deepStrictEqual(suggested.map(row => row.tag), ['watercolor_(medium)', '2024', 'vocaloid']);
assert.strictEqual(suggested[0].categoryLabel, '일반');
assert.strictEqual(suggested[2].categoryLabel, '작품');
assert.strictEqual(PE.tagQuery('Watercolor medium'), 'watercolor medium');
assert.strictEqual(PE.tagQuery('2024'), '2024');
assert.strictEqual(PE.tagQuery('a'), '');
assert.strictEqual(PE.tagQuery('수채화'), '');
const picked = [{ tag: 'watercolor_(medium)', name: 'watercolor (medium)', category: 0 }, { tag: '2024', name: '2024', category: 0 }];
assert.strictEqual(PE.appendTags('1girl, solo', picked, 'anima'), '1girl, solo, watercolor_(medium), 2024');
assert.strictEqual(PE.appendTags('1girl, watercolor_(medium)', picked, 'anima'), '1girl, watercolor_(medium), 2024');
assert.strictEqual(PE.appendTags('A quiet street.', picked, 'moss'), 'A quiet street. Additional details: watercolor (medium), 2024.');
assert.strictEqual(PE.appendTags('A quiet street. Additional details: watercolor (medium), 2024.', picked, 'qwen'), 'A quiet street. Additional details: watercolor (medium), 2024.');
assert.strictEqual(PE.appendTags('A quiet street.', picked, 'video'), 'A quiet street.');

async function live() {
  const response = await fetch('https://danbooru.donmai.us/autocomplete.json?search[query]=wada&search[type]=tag&limit=20', {
    headers: { Accept: 'application/json', 'User-Agent': 'GemmaStudio/1.0' }
  });
  assert.strictEqual(response.ok, true);
  const rows = PE.artistSuggestions(await response.json());
  assert.ok(rows.length >= 1 && rows.length <= 8);
  assert.ok(rows.every(row => /^[a-z0-9_]+$/.test(row.tag)));
  assert.ok(rows.some(row => row.tag === 'wada_arco'));
  console.log('live', rows.map(row => row.tag).join(', '));
  for (const query of ['watercolor', '2024']) {
    const tagResponse = await fetch('https://danbooru.donmai.us/autocomplete.json?search[query]=' + encodeURIComponent(query) + '&search[type]=tag&limit=20', {
      headers: { Accept: 'application/json', 'User-Agent': 'GemmaStudio/1.0' }
    });
    assert.strictEqual(tagResponse.ok, true);
    const tags = PE.tagSuggestions(await tagResponse.json());
    assert.ok(tags.length >= 1, query);
    assert.ok(tags.every(row => [0, 3, 5].includes(row.category) && /^[a-z0-9_()]+$/.test(row.tag)), query);
    console.log('live-tag', query, tags.map(row => row.category + ':' + row.tag).join(', '));
  }
}

live().then(() => console.log('ok')).catch(error => {
  console.error(error);
  process.exit(1);
});
