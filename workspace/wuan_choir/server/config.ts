import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const APP_ROOT = path.resolve(here, '..');
export const DB_FILE = process.env.WUAN_DB_FILE
  ? path.resolve(process.env.WUAN_DB_FILE)
  : path.join(APP_ROOT, 'data', 'wuan.db');
export const DIST_DIR = path.join(APP_ROOT, 'dist');
export const SESSION_COOKIE = 'wuan_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
