import { chromium as playwright } from '@playwright/test';
import chromium from '@sparticuz/chromium';
import { brotliDecompressSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Portable Chromium for this Linux workspace; no external browser download needed. */
export async function openBrowser() {
  const env = { ...process.env };
  const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || await chromium.executablePath();
  if (process.platform === 'linux' && !process.env.CHROMIUM_EXECUTABLE_PATH) {
    const dir = resolve('.cache/chromium-libs');
    const lib = resolve(dir, 'lib');
    if (!existsSync(resolve(lib, 'libnspr4.so'))) {
      mkdirSync(dir, { recursive: true });
      const tar = resolve(dir, 'al2023.tar');
      writeFileSync(tar, brotliDecompressSync(readFileSync(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))));
      execFileSync('tar', ['-xf', tar, '-C', dir]);
    }
    env.LD_LIBRARY_PATH = `${lib}:${env.LD_LIBRARY_PATH || ''}`;
  }
  return playwright.launch({ executablePath, args: chromium.args.filter(a => !['--single-process', '--in-process-gpu'].includes(a)), env, headless: true });
}
