import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { importLegacyAssignmentRows } from '../server/roster.js';
import {
  CONCERT,
  DEMO_PASSWORD,
  MEMBERS,
  REHEARSALS,
  SECTIONS,
  SECTION_RANGES,
  SONGS,
  USERS
} from './data.js';

const SEED_DIR = path.dirname(fileURLToPath(import.meta.url));

export interface LegacyEntry {
  id: string;
  songId: string;
  section: 'S' | 'A' | 'T' | 'B';
  memberId: string;
  memberName: string;
  part: string;
  source: 'legacy';
}

export interface LegacyFile {
  exportedAt: string;
  version: string;
  note: string;
  entries: LegacyEntry[];
}

export function loadLegacyRoster(): LegacyFile {
  const file = path.join(SEED_DIR, 'legacy-roster.json');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as LegacyFile;
}

export function validateLegacyRoster(legacy: LegacyFile): void {
  if (!Array.isArray(legacy.entries) || legacy.entries.length !== 6) {
    throw new Error('legacy-roster.json 必须恰含 6 条旧排位');
  }
  const memberIds = new Set(MEMBERS.map((m) => m.id));
  const songIds = new Set(SONGS.map((s) => s.id));
  const seats = new Set<string>();
  for (const entry of legacy.entries) {
    if (!memberIds.has(entry.memberId)) throw new Error(`旧排位 ${entry.id} 引用了未知团员 ${entry.memberId}`);
    if (!songIds.has(entry.songId)) throw new Error(`旧排位 ${entry.id} 引用了未知曲目 ${entry.songId}`);
    if (!SECTIONS.includes(entry.section)) throw new Error(`旧排位 ${entry.id} 的席位不合法`);
    const seat = `${entry.songId}/${entry.section}`;
    if (seats.has(seat)) throw new Error(`旧排位在席位 ${seat} 上重复`);
    seats.add(seat);
  }
}

export function isSeeded(db: Db): boolean {
  const row = db.prepare('SELECT COUNT(*) AS total FROM users').get() as unknown as { total: number };
  return Number(row.total) > 0;
}

export function seedIfEmpty(db: Db): boolean {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (isSeeded(db)) {
      db.exec('COMMIT');
      return false;
    }
    seedTables(db);
    db.exec('COMMIT');
    return true;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function seedDatabase(db: Db): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    seedTables(db);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function seedTables(db: Db): void {
  const legacy = loadLegacyRoster();
  validateLegacyRoster(legacy);

    const insertSection = db.prepare('INSERT INTO section_ranges (part, label, low, high) VALUES (?, ?, ?, ?)');
    for (const part of SECTIONS) {
      const range = SECTION_RANGES[part];
      insertSection.run(part, range.label, range.low, range.high);
    }

    const insertMember = db.prepare('INSERT INTO members (id, name, part, range_low, range_high) VALUES (?, ?, ?, ?, ?)');
    for (const member of MEMBERS) {
      insertMember.run(member.id, member.name, member.part, member.rangeLow, member.rangeHigh);
    }

    db.prepare('INSERT INTO concerts (id, title, venue, starts_at) VALUES (?, ?, ?, ?)').run(
      CONCERT.id,
      CONCERT.title,
      CONCERT.venue,
      CONCERT.startsAt
    );

    const insertSong = db.prepare(
      'INSERT INTO songs (id, concert_id, title, order_no, call_start, call_end) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const song of SONGS) {
      insertSong.run(song.id, song.concertId, song.title, song.orderNo, song.callStart, song.callEnd);
    }

    const insertRehearsal = db.prepare(
      'INSERT INTO rehearsals (id, title, starts_at, ends_at, location, section, song_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const rehearsal of REHEARSALS) {
      insertRehearsal.run(
        rehearsal.id,
        rehearsal.title,
        rehearsal.startsAt,
        rehearsal.endsAt,
        rehearsal.location,
        rehearsal.section,
        rehearsal.songId
      );
    }

    const insertUser = db.prepare(
      'INSERT INTO users (id, username, display_name, role, section, member_id, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const user of USERS) {
      insertUser.run(
        user.id,
        user.username,
        user.displayName,
        user.role,
        user.section,
        user.memberId,
        hashPassword(DEMO_PASSWORD, user.username)
      );
    }

    // R2：旧系统导出的 6 条旧排位原样导入（不改声部、不删改），并写导入审计。
    importLegacyAssignmentRows(db, legacy);
}
