(function(root) {
  'use strict';
  const base = typeof module !== 'undefined' && module.exports ? require('./anima-random-tags') : root.AnimaRandomTags;
  const real = base.groups.map(group => [...group]);
  real[0] = ['one adult woman', 'one adult man'];
  real[1] = ['black hair', 'brown hair', 'blonde hair', 'auburn hair', 'silver hair'];
  real[3] = ['blue eyes', 'green eyes', 'brown eyes', 'gray eyes'];
  real[5] = ['hoodie, jeans', 'suit, necktie', 'sweater, pants', 'long coat, boots', 'dress', 'jacket, scarf', 'shirt, jeans'];
  real[13] = ['photorealistic, natural skin texture', 'editorial photography', 'cinematic photography', 'documentary photography'];
  real[14] = ['natural colors', 'muted colors', 'warm colors', 'cool colors', 'monochrome'];
  const patterns = [...base.categoryPatterns];
  patterns[0] = /\b(?:woman|man|women|men|girl|boy|person|people|couple|solo|\d+girls?|\d+boys?)\b/;
  patterns[13] = /\b(?:photograph\w*|photorealistic|skin texture|cinematic|illustration|anime|painting)\b/;
  const video = real.map(group => [...group]);
  video[6] = ['walking slowly forward', 'turning toward the camera', 'sitting down slowly', 'taking a few steps to the side', 'standing still and breathing naturally'];
  video[7] = ['holding a book steadily', 'holding a cup steadily', 'hands relaxed at the sides'];
  video.push(['static camera', 'slow camera push in', 'smooth tracking shot', 'slow camera pan', 'gentle camera orbit']);
  const videoPatterns = [...patterns];
  videoPatterns[6] = /\b(?:walking|turning|sitting|standing|steps|running|jumping|dancing|moving|kneeling|lying)\b/;
  videoPatterns[7] = /\b(?:holding|hands|arms|waving)\b/;
  videoPatterns.push(/\b(?:camera|tracking shot|pan|zoom|orbit|dolly)\b/);
  function pool(kind) { return kind === 'video' ? video : real; }
  const api = {
    generate: (kind, random = Math.random) => base.generate('', random, pool(kind)),
    compose: (kind, rolled, fixed) => base.compose(rolled, fixed, pool(kind), kind === 'video' ? videoPatterns : patterns)
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CreatorRandomTags = api;
})(globalThis);
