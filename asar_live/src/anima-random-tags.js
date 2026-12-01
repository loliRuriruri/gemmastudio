(function(root) {
  'use strict';
  const groups = [
    ['1girl, solo', '1boy, solo', '1woman, solo', '1man, solo'],
    ['black hair', 'brown hair', 'blonde hair', 'white hair', 'silver hair', 'blue hair', 'pink hair', 'red hair', 'purple hair', 'green hair'],
    ['short hair', 'long hair', 'bob cut', 'ponytail', 'braid', 'twintails', 'wavy hair'],
    ['blue eyes', 'green eyes', 'brown eyes', 'red eyes', 'purple eyes', 'golden eyes'],
    ['smile', 'serious', 'surprised', 'laughing', 'closed eyes', 'sleepy', 'determined'],
    ['hoodie, jeans', 'suit, necktie', 'kimono', 'armor, cape', 'sweater, pants', 'long coat, boots', 'dress', 'jacket, scarf', 'overalls', 'robe'],
    ['standing', 'sitting', 'walking', 'running', 'jumping', 'leaning against wall', 'looking back'],
    ['holding book', 'holding umbrella', 'holding flower', 'holding cup', 'hands in pockets', 'arms crossed', 'waving'],
    ['forest', 'beach', 'city street', 'library', 'cafe', 'train station', 'flower field', 'mountains', 'rooftop', 'castle', 'garden', 'spaceship interior', 'desert', 'snowy village'],
    ['sunrise', 'day', 'sunset', 'night', 'dusk'],
    ['soft lighting', 'rim lighting', 'cinematic lighting', 'backlighting', 'volumetric lighting'],
    ['upper body', 'full body', 'cowboy shot', 'close-up', 'wide shot'],
    ['from above', 'from below', 'eye level', 'from side', 'three-quarter view'],
    ['watercolor', 'clean lineart', 'painterly', 'anime coloring', 'cel shading', 'pencil sketch'],
    ['pastel colors', 'vibrant colors', 'muted colors', 'monochrome', 'warm colors', 'cool colors']
  ];
  const key = value => value.trim().toLowerCase().replace(/_/g, ' ').replace(/^\((.*?)(?::[\d.]+)?\)$/, '$1');
  const split = value => String(value || '').split(/[,\n]+/).map(s => s.trim()).filter(Boolean);
  function generate(fixed = '', random = Math.random, choices = groups) {
    const tags = split(fixed);
    const keys = new Set(tags.map(key));
    for (const group of choices) {
      // A fixed tag takes precedence over its entire category.
      if (group.some(option => split(option).some(tag => keys.has(key(tag))))) continue;
      for (const tag of split(group[Math.min(group.length - 1, Math.floor(random() * group.length))])) {
        if (!keys.has(key(tag))) { tags.push(tag); keys.add(key(tag)); }
      }
    }
    return tags.filter((tag, i) => tags.findIndex(other => key(other) === key(tag)) === i).join(', ');
  }
  // Recognize fixed tags beyond the built-in choices (including compound tags).
  const categoryPatterns = [
    /\b(?:\d+\s*(?:girls?|boys?|women|men)|woman|man|solo|couple|multiple girls|multiple boys)\b/,
    /\b(?:black|brown|blond[e]?|white|silver|blue|pink|red|purple|green|orange|grey|gray|auburn|multicolored|two tone) hair\b/,
    /\b(?:short|long|medium|wavy|curly|straight)(?: [a-z]+){0,2} hair\b|\b(?:ponytail|twintails|braid|bob cut|bald)\b/,
    /\beyes\b|\bheterochromia\b/,
    /\b(?:smil[eing]+|serious|surprised|laughing|closed eyes|sleepy|determined|angry|crying)\b/,
    /\b(?:hoodie|jeans|suit|necktie|kimono|armor|cape|sweater|pants|coat|boots|dress|jacket|scarf|overalls|robe|shirt|skirt|uniform|swimsuit|bikini|nude|naked|topless)\b/,
    /\b(?:standing|sitting|walking|running|jumping|leaning|looking back|lying|kneeling|crouching)\b/,
    /\bholding\b|\b(?:hands in pockets|arms crossed|waving)\b/,
    /\b(?:forest|beach|street|library|cafe|station|field|mountain|rooftop|castle|garden|spaceship|desert|village|indoors|outdoors|bedroom|room|background)\b/,
    /\b(?:sunrise|day|sunset|night|dusk|dawn)\b/,
    /\b(?:lighting|backlighting)\b/,
    /\b(?:upper body|full body|cowboy shot|close up|close-up|wide shot)\b/,
    /\b(?:from above|from below|eye level|from side|three-quarter view|from behind)\b/,
    /\b(?:watercolor|lineart|painterly|anime coloring|cel shading|sketch|photorealistic)\b/,
    /\b(?:colors|monochrome|greyscale|grayscale)\b/
  ];
  function compose(rolled = '', fixed = '', choices = groups, patterns = categoryPatterns) {
    const fixedTags = split(fixed);
    const fixedKeys = fixedTags.map(key);
    const blocked = choices.map((group, i) => fixedKeys.some(tag =>
      patterns[i]?.test(tag) || group.some(option => split(option).some(value => key(value) === tag))));
    const randomTags = split(rolled).filter(tag => !choices.some((group, i) => blocked[i] &&
      group.some(option => split(option).some(value => key(value) === key(tag)))));
    const seen = new Set();
    return [...fixedTags, ...randomTags].filter(tag => {
      const normalized = key(tag);
      if (seen.has(normalized)) return false;
      seen.add(normalized); return true;
    }).join(', ');
  }
  const api = { generate, compose, groups, categoryPatterns };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AnimaRandomTags = api;
})(globalThis);
