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
  '.py', '.ps1', '.bat', '.cmd', '.sh'