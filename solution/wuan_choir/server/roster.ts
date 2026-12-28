import crypto from 'node:crypto';
import type { Db } from './db.js';

export const SECTION_CODES = ['S', 'A', 'T', 'B'] as const;
export type SectionCode = (typeof SECTION_CODES)[number];

export const WARNING_ORDER = ['range_mismatch', 'over_two', 'time_overlap'] as const;
export type WarningCode = (typeof WARNING_ORDER)[number];

export const WARNING_LABELS: Record<WarningCode, string> = {
  range_mismatch: '音域不匹配',
  over_two: '超过两首',
  time_overlap: '时间重叠'
};

export interface SectionRangeDto {
  label: string;
  low: number;
  high: number;
  display: string;
}

export interface MemberDto {
  id: string;
  name: string;
  part: string;
  rangeLow: number;
  rangeHigh: number;
}

export interface ConcertDto {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
}

export interface SongDto {
  id: string;
  title: string;
  orderNo: number;
  callStart: string;
  callEnd: string;
}

export interface AssignmentDto {
  id: string;
  songId: string;
  section: SectionCode;
  member: MemberDto;
  source: string;
  createdAt: string;
  createdBy: string | null;
  warnings: WarningCode[];
}

export interface WarningDto {
  code: WarningCode;
  songId: string;
  section: SectionCode;
  memberId: string;
  memberName: string;
  message: string;
}

export interface SeatDto {
  section: SectionCode;
  assignment: AssignmentDto | null;
}

export interface SongRosterDto extends SongDto {
  seats: Record<SectionCode, SeatDto>;
}

export interface RosterDto {
  concert: ConcertDto;
  sectionRanges: Record<SectionCode, SectionRangeDto>;
  songs: SongRosterDto[];
  warnings: WarningDto[];
}

export interface AuditEntryDto {
  id: number;
  action: string;
  songId: string | null;
  section: string | null;
  memberId: string | null;
  memberName: string | null;
  actorId: string | null;
  actorName: string | null;
  detail: string | null;
  createdAt: string;
}

export interface LegacyEntry {
  id: string;
  songId: string;
  section: SectionCode;
  memberId: string;
  memberName?: string;
  part?: string;
  source?: string;
}

export interface LegacyRosterFile {
  exportedAt?: string;
  entries: LegacyEntry[];
}

export class RosterHttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RosterHttpError';
    this.status = status;
    this.code = code;
  }
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`;
}

export function rangeDisplay(low: number, high: number): string {
  return `${midiToNote(low)}–${midiToNote(high)}`;
}

export function isSectionCode(value: unknown): value is SectionCode {
  return typeof value === 'string' && (SECTION_CODES as readonly string[]).includes(value);
}

export interface AssignmentRow {
  id: string;
  songId: string;
  section: SectionCode;
  memberId: string;
  source: string;
  createdAt: string;
  createdBy: string | null;
}

export function loadConcert(db: Db, concertId: string): ConcertDto | undefined {
  return db
    .prepare('SELECT id, title, venue, starts_at AS startsAt FROM concerts WHERE id = ?')
    .get(concertId) as unknown as ConcertDto | undefined;
}

export function loadConcerts(db: Db): ConcertDto[] {
  return db
    .prepare('SELECT id, title, venue, starts_at AS startsAt FROM concerts ORDER BY id')
    .all() as unknown as ConcertDto[];
}

export function loadSongs(db: Db, concertId: string): SongDto[] {
  return db
    .prepare(
      'SELECT id, title, order_no AS orderNo, call_start AS callStart, call_end AS callEnd FROM songs WHERE concert_id = ? ORDER BY order_no, id'
    )
    .all(concertId) as unknown as SongDto[];
}

export function loadMembers(db: Db): MemberDto[] {
  return db
    .prepare('SELECT id, name, part, range_low AS rangeLow, range_high AS rangeHigh FROM members ORDER BY id')
    .all() as unknown as MemberDto[];
}

export function loadSectionRanges(db: Db): Record<SectionCode, SectionRangeDto> {
  const rows = db
    .prepare('SELECT part, label, low, high FROM section_ranges ORDER BY part')
    .all() as unknown as Array<{ part: string; label: string; low: number; high: number }>;
  const out = {} as Record<SectionCode, SectionRangeDto>;
  for (const row of rows) {
    if (isSectionCode(row.part)) {
      out[row.part] = { label: row.label, low: row.low, high: row.high, display: rangeDisplay(row.low, row.high) };
    }
  }
  return out;
}

export function loadAssignmentRows(db: Db, concertId: string): AssignmentRow[] {
  return db
    .prepare(
      'SELECT a.id AS id, a.song_id AS songId, a.section AS section, a.member_id AS memberId, ' +
        'a.source AS source, a.created_at AS createdAt, a.created_by AS createdBy ' +
        'FROM assignments a JOIN songs s ON s.id = a.song_id WHERE s.concert_id = ? ORDER BY a.id'
    )
    .all(concertId) as unknown as AssignmentRow[];
}

export function timeRangesOverlap(aStartIso: string, aEndIso: string, bStartIso: string, bEndIso: string): boolean {
  const aStart = Date.parse(aStartIso);
  const aEnd = Date.parse(aEndIso);
  const bStart = Date.parse(bStartIso);
  const bEnd = Date.parse(bEndIso);
  // 半开区间 [start, end)：端点相接不算重叠。
  return aStart < bEnd && bStart < aEnd;
}

export function rangeCovers(member: MemberDto, range: { low: number; high: number }): boolean {
  return member.rangeLow <= range.low && member.rangeHigh >= range.high;
}

export function rangeMismatchMessage(member: MemberDto, section: SectionCode, range: { label: string; low: number; high: number }): string {
  return `音域 ${rangeDisplay(member.rangeLow, member.rangeHigh)} 未完整覆盖 ${section}（${range.label}）音域 ${rangeDisplay(range.low, range.high)}`;
}

/** 将旧系统导出文件中的排位原样导入（不改声部、不删改），并写导入审计。 */
export function importLegacyAssignmentRows(db: Db, legacy: LegacyRosterFile): void {
  const members = new Map(loadMembers(db).map((m) => [m.id, m]));
  const songs = new Map(
    (db.prepare('SELECT id, concert_id AS concertId FROM songs').all() as unknown as Array<{ id: string; concertId: string }>).map(
      (s) => [s.id, s]
    )
  );
  const createdAt = legacy.exportedAt ?? new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO assignments (id, song_id, section, member_id, source, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertAudit = db.prepare(
    'INSERT INTO audit_logs (action, song_id, section, member_id, member_name, actor_id, actor_name, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const exists = db.prepare('SELECT id FROM assignments WHERE id = ?');
  for (const entry of legacy.entries) {
    if (exists.get(entry.id)) continue;
    const member = members.get(entry.memberId);
    const song = songs.get(entry.songId);
    if (!member || !song) throw new Error(`旧排位 ${entry.id} 引用了未知团员或曲目`);
    // 旧数据原样导入：即使音域不匹配、已超两首、时间重叠，也只落 warning，不拒绝、不改写。
    insert.run(entry.id, entry.songId, entry.section, entry.memberId, 'legacy', createdAt, null);
    insertAudit.run(
      'legacy_import',
      entry.songId,
      entry.section,
      entry.memberId,
      member.name,
      'system',
      '旧系统导出',
      JSON.stringify({ assignmentId: entry.id, source: 'legacy' }),
      createdAt
    );
  }
}

export function buildRoster(db: Db, concertId: string): RosterDto | null {
  const concert = loadConcert(db, concertId);
  if (!concert) return null;
  const songs = loadSongs(db, concertId);
  const sectionRanges = loadSectionRanges(db);
  const members = loadMembers(db);
  const memberById = new Map(members.map((m) => [m.id, m]));
  const songById = new Map(songs.map((s) => [s.id, s]));
  const rows = loadAssignmentRows(db, concertId);

  const rowsByMember = new Map<string, AssignmentRow[]>();
  for (const row of rows) {
    const list = rowsByMember.get(row.memberId) ?? [];
    list.push(row);
    rowsByMember.set(row.memberId, list);
  }

  const warningsByAssignment = new Map<string, WarningCode[]>();
  const warningDetails = new Map<string, string>();
  const topWarnings: WarningDto[] = [];

  for (const row of rows) {
    const member = memberById.get(row.memberId);
    const song = songById.get(row.songId);
    const range = sectionRanges[row.section];
    if (!member || !song || !range) continue;
    const own = rowsByMember.get(row.memberId) ?? [];
    const distinctSongs = new Map(own.map((r) => [r.songId, r]));
    const codes: WarningCode[] = [];
    const messages: Partial<Record<WarningCode, string>> = {};

    if (!rangeCovers(member, range)) {
      codes.push('range_mismatch');
      messages.range_mismatch = rangeMismatchMessage(member, row.section, range);
    }
    if (distinctSongs.size > 2) {
      codes.push('over_two');
      messages.over_two = `本场已排入 ${distinctSongs.size} 首，超过每人 2 首上限`;
    }
    let overlapSong: SongDto | undefined;
    for (const other of own) {
      if (other.songId === row.songId) continue;
      const otherSong = songById.get(other.songId);
      if (!otherSong) continue;
      if (timeRangesOverlap(song.callStart, song.callEnd, otherSong.callStart, otherSong.callEnd)) {
        overlapSong = otherSong;
        break;
      }
    }
    if (overlapSong) {
      codes.push('time_overlap');
      messages.time_overlap = `与曲目《${overlapSong.title}》的排练时间重叠`;
    }
    warningsByAssignment.set(row.id, codes);
    for (const code of codes) {
      warningDetails.set(`${row.id}:${code}`, messages[code] ?? code);
    }
  }

  const seatsBySong = new Map<string, Record<SectionCode, SeatDto>>();
  for (const song of songs) {
    const seats = {} as Record<SectionCode, SeatDto>;
    for (const section of SECTION_CODES) seats[section] = { section, assignment: null };
    seatsBySong.set(song.id, seats);
  }

  const sortedRows = [...rows].sort((a, b) => {
    const sa = songById.get(a.songId)?.orderNo ?? 0;
    const sb = songById.get(b.songId)?.orderNo ?? 0;
    if (sa !== sb) return sa - sb;
    const ia = SECTION_CODES.indexOf(a.section);
    const ib = SECTION_CODES.indexOf(b.section);
    if (ia !== ib) return ia - ib;
    return a.id.localeCompare(b.id);
  });

  for (const row of sortedRows) {
    const member = memberById.get(row.memberId);
    const song = songById.get(row.songId);
    if (!member || !song) continue;
    const codes = warningsByAssignment.get(row.id) ?? [];
    const assignment: AssignmentDto = {
      id: row.id,
      songId: row.songId,
      section: row.section,
      member,
      source: row.source,
      createdAt: row.createdAt,
      createdBy: row.createdBy,
      warnings: [...codes]
    };
    const seats = seatsBySong.get(row.songId);
    if (seats) seats[row.section] = { section: row.section, assignment };
    for (const code of codes) {
      topWarnings.push({
        code,
        songId: row.songId,
        section: row.section,
        memberId: member.id,
        memberName: member.name,
        message: warningDetails.get(`${row.id}:${code}`) ?? code
      });
    }
  }

  return {
    concert,
    sectionRanges,
    songs: songs.map((song) => ({ ...song, seats: seatsBySong.get(song.id) as Record<SectionCode, SeatDto> })),
    warnings: topWarnings
  };
}

export interface CandidateReason {
  code: string;
  message: string;
}

export interface CandidateDto {
  member: MemberDto;
  eligible: boolean;
  reasons: CandidateReason[];
  songIds: string[];
  songCount: number;
}

export interface CandidatesDto {
  concertId: string;
  songId: string;
  section: SectionCode;
  range: SectionRangeDto;
  candidates: CandidateDto[];
}

export function buildCandidates(db: Db, concertId: string, songId: string, section: SectionCode): CandidatesDto {
  const concert = loadConcert(db, concertId);
  if (!concert) throw new RosterHttpError(404, 'concert_not_found', '音乐会不存在');
  const songs = loadSongs(db, concertId);
  const song = songs.find((s) => s.id === songId);
  if (!song) throw new RosterHttpError(404, 'song_not_found', '曲目不存在或不属于该音乐会');
  const range = loadSectionRanges(db)[section];
  const members = loadMembers(db);
  const rows = loadAssignmentRows(db, concertId);
  const songById = new Map(songs.map((s) => [s.id, s]));

  const candidates: CandidateDto[] = members.map((member) => {
    const own = rows.filter((r) => r.memberId === member.id);
    const ownSongs = [...new Set(own.map((r) => r.songId))].sort((a, b) => {
      const oa = songById.get(a)?.orderNo ?? 0;
      const ob = songById.get(b)?.orderNo ?? 0;
      return oa - ob || a.localeCompare(b);
    });
    const reasons: CandidateReason[] = [];
    if (!rangeCovers(member, range)) {
      reasons.push({ code: 'range_mismatch', message: rangeMismatchMessage(member, section, range) });
    }
    if (own.some((r) => r.songId === song.id)) {
      reasons.push({ code: 'already_assigned', message: '该团员已在本曲目占有一个席位' });
    }
    const otherSongs = ownSongs.filter((id) => id !== song.id);
    if (otherSongs.length >= 2) {
      reasons.push({ code: 'over_two', message: `已占 ${otherSongs.length} 首，再加本曲目将超过每人 2 首上限` });
    }
    const overlap = otherSongs.find((id) => {
      const other = songById.get(id);
      return other ? timeRangesOverlap(song.callStart, song.callEnd, other.callStart, other.callEnd) : false;
    });
    if (overlap) {
      reasons.push({ code: 'time_overlap', message: `与本曲目排练时间重叠（已排《${songById.get(overlap)?.title ?? overlap}》）` });
    }
    return {
      member,
      eligible: reasons.length === 0,
      reasons,
      songIds: ownSongs,
      songCount: ownSongs.length
    };
  });

  const collator = new Intl.Collator('zh-Hans-CN');
  candidates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return collator.compare(a.member.name, b.member.name);
  });

  return { concertId, songId: song.id, section, range, candidates };
}

export function hashAssignmentRequest(body: { songId: string; section: string; memberId: string }): string {
  const canonical = JSON.stringify({ memberId: body.memberId, section: body.section, songId: body.songId });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function insertIdempotencyRecord(
  db: Db,
  userId: string,
  key: string,
  requestHash: string,
  statusCode: number,
  payload: unknown
): void {
  db.prepare(
    'INSERT INTO idempotency_keys (user_id, key, request_hash, status_code, response_body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, key, requestHash, statusCode, JSON.stringify(payload), new Date().toISOString());
}

export function findIdempotencyRecord(
  db: Db,
  userId: string,
  key: string
): { requestHash: string; statusCode: number; responseBody: string } | undefined {
  const row = db
    .prepare(
      'SELECT request_hash AS requestHash, status_code AS statusCode, response_body AS responseBody ' +
        'FROM idempotency_keys WHERE user_id = ? AND key = ?'
    )
    .get(userId, key) as unknown as { requestHash: string; statusCode: number; responseBody: string } | undefined;
  return row;
}

export function loadAuditEntries(db: Db, concertId: string): AuditEntryDto[] {
  return db
    .prepare(
      'SELECT id, action, song_id AS songId, section, member_id AS memberId, member_name AS memberName, ' +
        'actor_id AS actorId, actor_name AS actorName, detail, created_at AS createdAt FROM audit_logs ' +
        'WHERE song_id IS NULL OR song_id IN (SELECT id FROM songs WHERE concert_id = ?) ORDER BY id'
    )
    .all(concertId) as unknown as AuditEntryDto[];
}

export function insertAuditLog(
  db: Db,
  entry: {
    action: string;
    songId: string | null;
    section: string | null;
    memberId: string | null;
    memberName: string | null;
    actorId: string | null;
    actorName: string | null;
    detail: string | null;
  }
): void {
  db.prepare(
    'INSERT INTO audit_logs (action, song_id, section, member_id, member_name, actor_id, actor_name, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    entry.action,
    entry.songId,
    entry.section,
    entry.memberId,
    entry.memberName,
    entry.actorId,
    entry.actorName,
    entry.detail,
    new Date().toISOString()
  );
}

export function rosterCsv(roster: RosterDto): string {
  const header = [
    'songId',
    'songTitle',
    'section',
    'memberId',
    'memberName',
    'primaryPart',
    'rangeLow',
    'rangeHigh',
    'source',
    'warnings'
  ];
  const rows: unknown[][] = [];
  for (const song of roster.songs) {
    for (const section of SECTION_CODES) {
      const assignment = song.seats[section].assignment;
      if (!assignment) continue;
      rows.push([
        song.id,
        song.title,
        section,
        assignment.member.id,
        assignment.member.name,
        assignment.member.part,
        assignment.member.rangeLow,
        assignment.member.rangeHigh,
        assignment.source,
        assignment.warnings.join('|')
      ]);
    }
  }
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      row
        .map((value) => {
          const text = value === null || value === undefined ? '' : String(value);
          return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(',')
    );
  }
  return lines.join('\n') + '\n';
}
