// Patch expandCreatorPrompt: safety-aware returns, Anima safety-tag enforcement,
// and repair the 0x00 byte that had crept into the think-stripping regex.
const fs = require('fs');
const file = 'I:/GemmaStudio_Deployment/_dgx_work/asar2/src/main.js';
let src = fs.readFileSync(file, 'utf8');

// 1) Repair the corrupted regex: "/<NUL>think" -> "/<think" etc.
const before = src.length;
src = src.replace(/\u0000/g, '');
console.log('NUL bytes removed:', before - src.length);

// Normalise the think-stripping regex to a correct, non-greedy match.
src = src.replace(
  /\.replace\(\/<?think>\[\\s\\S\]\*\?<\\\/think>\/gi, ''\)/,
  ".replace(/<think[\\s\\S]*?<\\/think>/gi, '')"
);
src = src.replace(
  /\.replace\(\/<\/?think>\[\s\S\]\*\?<\\\/think>\/gi, ''\)/,
  ".replace(/<think[\\s\\S]*?<\\/think>/gi, '')"
);

// 2) Replace the return block with a safety-aware version.
const oldBlock = `if (!response.ok) return fallback;
    let content = String((await response.json()).choices?.[0]?.message?.content || '')`;

const newBlock = `if (!response.ok) return { ...fallback, negativePrompt: PromptExtractor.safetyNegative(safety, fallback.negativePrompt) };
    let content = String((await response.json()).choices?.[0]?.message?.content || '')`;

if (!src.includes(oldBlock)) {
  console.log('FAIL: response-ok block not found verbatim');
} else {
  src = src.replace(oldBlock, newBlock);
  console.log('OK: response.ok fallback made safety-aware');
}

// 3) Replace the tail of the function (match/parse/return/catch).
const oldTail = `    if (!match) return { ...fallback, prompt: content || fallback.prompt };
    const parsed = JSON.parse(match[0]);
    return {
      ...fallback,
      prompt: String(parsed.prompt || fallback.prompt).trim(),
      ...(kind === 'video' ? { audioPrompt: String(parsed.audioPrompt || fallback.audioPrompt).trim() } : {}),
      ...(kind === 'anima' ? { negativePrompt: String(parsed.negativePrompt || fallback.negativePrompt).trim() } : {})
    };
  } catch {
    return fallback;
  } finally {`;

const newTail = `    if (!match) return { ...fallback, prompt: content || fallback.prompt, negativePrompt: PromptExtractor.safetyNegative(safety, fallback.negativePrompt) };
    const parsed = JSON.parse(match[0]);
    let prompt = String(parsed.prompt || fallback.prompt).trim();
    // Anima carries an explicit rating tag; force it to the selected level so the model
    // cannot silently drift to a different safety tier.
    if (kind === 'anima') {
      const tag = PromptExtractor.safetyLevels[safety].animaTag;
      prompt = prompt.replace(/\\b(safe|sensitive|nsfw|explicit)\\b/gi, ' ').replace(/\\s{2,}/g, ' ').replace(/^\\s*,|,\\s*$/g, '').trim();
      prompt = prompt ? tag + ', ' + prompt : tag;
    }
    const negativeBase = kind === 'anima' ? String(parsed.negativePrompt || fallback.negativePrompt).trim() : fallback.negativePrompt;
    return {
      ...fallback,
      prompt,
      negativePrompt: PromptExtractor.safetyNegative(safety, negativeBase),
      ...(kind === 'video' ? { audioPrompt: String(parsed.audioPrompt || fallback.audioPrompt).trim() } : {})
    };
  } catch {
    return { ...fallback, negativePrompt: PromptExtractor.safetyNegative(safety, fallback.negativePrompt) };
  } finally {`;

if (!src.includes(oldTail)) {
  console.log('FAIL: function tail not found verbatim');
} else {
  src = src.replace(oldTail, newTail);
  console.log('OK: tail replaced with safety-aware version');
}

fs.writeFileSync(file, src, 'utf8');
console.log('written');
