import crypto from 'node:crypto';
import { openDatabase } from '../server/db.js';
import { loadLegacyRoster } from './seed.js';

const db = openDatabase();
try {
  const snapshot = {
    sections: db.prepare('SELECT part, label, low, high FROM section_ranges ORDER BY part').all(),
    members: db
      .prepare('SELECT id, name, part, range_low AS rangeLow, range_high AS rangeHigh FROM members ORDER BY id')
      .all(),
    concerts: db.prepare('SELECT id, title, venue, starts_at AS startsAt FROM concerts ORDER BY id').all(),
    songs: db
      .prepare(
        'SELECT id, concert_id AS concertId, title, order_no AS orderNo, call_start AS callStart, call_end AS callEnd FROM songs ORDER BY id'
      )
      .all(),
    rehearsals: db
      .prepare(
        'SELECT id, title, starts_at AS startsAt, ends_at AS endsAt, location, section, song_id AS songId FROM rehearsals ORDER BY id'
      )
      .all(),
    accounts: db
      .prepare('SELECT id, username, display_name AS displayName, role, section, member_id AS memberId FROM users ORDER BY id')
      .all(),
    legacy: loadLegacyRoster()
      .entries.map((e) => ({ id: e.id, songId: e.songId, section: e.section, memberId: e.memberId }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    assignments: db
      .prepare('SELECT id, song_id AS songId, section, member_id AS memberId, source FROM assignments ORDER BY id')
      .all(),
    auditActions: db
      .prepare('SELECT action, COUNT(*) AS total FROM audit_logs GROUP BY action ORDER BY action')
      .all()
  };
  // 摘要取 SHA-256 前 16 位十六进制，便于在日志中核对重置一致性。
  const digest = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex').slice(0, 16);
  console.log(
    JSON.stringify(
      {
        members: snapshot.members.length,
        sections: snapshot.sections.length,
        concerts: snapshot.concerts.length,
        songs: snapshot.songs.length,
        rehearsals: snapshot.rehearsals.length,
        accounts: snapshot.accounts.length,
        legacy: snapshot.legacy.length,
        legacySource: 'file',
        assignments: snapshot.assignments.length,
        audit: snapshot.auditActions,
        digest
      },
      null,
      2
    )
  );
} finally {
  db.close();
}
