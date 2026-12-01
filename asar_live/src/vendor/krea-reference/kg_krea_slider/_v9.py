{
  "name": "gemma-studio",
  "version": "0.2.0",
  "description": "Portable local writing and research assistant powered by Gemma 4",
  "main": "src/main.js",
  "author": "Local",
  "license": "MIT"
}const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.jsonc', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.html', '.htm', '.css', '.scss', '.less', '.xml', '.yaml', '.yml', '.toml', '.ini', '.cfg',
  '.py', '.ps1', '.bat', '.cmd', '.sh', '.cs', '.java', '.kt', '.go', '.rs', '.cpp', '.c', '.h',
  '.hpp', '.sql', '.csv', '.tsv', '.log', '.env', '.gitignore', '.editorconfig'
]);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff']);
const PREVIEW_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.svg', '.avif']);
const IGNORED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '.next', '__pycache__']);

function clip(value, limit = 24000) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n… (${text.length - limit}자 생략)`;
}

function resolveInside(root, requested = '.') {
  const base = path.resolve(root);
  const target = path.resolve(base, String(requested || '.'));
  if (target !== base && !target.startsWith(`${base}${path.sep}`)) throw new Error('작업 폴