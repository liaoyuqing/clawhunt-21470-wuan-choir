import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../api';
import { useAuth } from '../auth';
import { PART_LABELS, formatWindow, rangeText } from '../lib/format';
import '../roster.css';

type SectionCode = 'S' | 'A' | 'T' | 'B';
const SECTION_CODES: SectionCode[] = ['S', 'A', 'T', 'B'];

const WARNING_LABELS: Record<string, string> = {
  range_mismatch: '音域不匹配',
  over_two: '超过两首',
  time_overlap: '时间重叠'
};

interface Member {
  id: string;
  name: string;
  part: string;
  rangeLow: number;
  rangeHigh: number;
}

interface Assignment {
  id: string;
  songId: string;
  section: SectionCode;
  member: Member;
  source: string;
  createdAt: string;
  createdBy: string | null;
  warnings: string[];
}

interface Seat {
  section: SectionCode;
  assignment: Assignment | null;
}

interface SongRoster {
  id: string;
  title: string;
  orderNo: number;
  callStart: string;
  callEnd: string;
  seats: Record<SectionCode, Seat>;
}

interface SectionRange {
  label: string;
  low: number;
  high: number;
  display: string;
}

interface Roster {
  concert: { id: string; title: string; venue: string; startsAt: string };
  sectionRanges: Record<SectionCode, SectionRange>;
  songs: SongRoster[];
  warnings: Array<{ code: string; songId: string; section: string; memberId: string; memberName: string; message: string }>;
}

interface Candidate {
  member: Member;
  eligible: boolean;
  reasons: Array<{ code: string; message: string }>;
  songIds: string[];
  songCount: number;
}

interface CandidatesPayload {
  concertId: string;
  songId: string;
  section: SectionCode;
  range: SectionRange;
  candidates: Candidate[];
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatMoment(iso: string): string {
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const chunks = formatter.formatToParts(new Date(iso));
  const grab = (type: string) => chunks.find((c) => c.type === type)?.value ?? '';
  return `${grab('year')}-${grab('month')}-${grab('day')} ${grab('hour')}:${grab('minute')}`;
}

export default function RosterPage() {
  const { concertId = 'c-1' } = useParams();
  const { user } = useAuth();
  const [roster, setRoster] = useState<Roster | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [candidateTarget, setCandidateTarget] = useState<{ songId: string; section: SectionCode } | null>(null);
  const [candidates, setCandidates] = useState<CandidatesPayload | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const loadRoster = useCallback(async () => {
    try {
      const data = await apiFetch<Roster>(`/api/concerts/${concertId}/roster`);
      setRoster(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '重唱名册加载失败');
    }
  }, [concertId]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const canWrite = useCallback(
    (section: SectionCode): boolean => {
      if (!user) return false;
      if (user.role === 'conductor') return true;
      return user.role === 'section_lead' && user.section === section;
    },
    [user]
  );

  const closePanel = useCallback(() => {
    setCandidateTarget(null);
    setCandidates(null);
    setPanelError(null);
    setSelectedMemberId(null);
    setPanelLoading(false);
  }, []);

  const openCandidates = useCallback(
    async (songId: string, section: SectionCode) => {
      setError(null);
      setSuccess(null);
      setCandidateTarget({ songId, section });
      setCandidates(null);
      setPanelError(null);
      setSelectedMemberId(null);
      setPanelLoading(true);
      try {
        const data = await apiFetch<CandidatesPayload>(
          `/api/concerts/${concertId}/roster/candidates?songId=${encodeURIComponent(songId)}&section=${section}`
        );
        setCandidates(data);
      } catch (err) {
        setPanelError(err instanceof ApiError ? err.message : '候选名单加载失败');
      } finally {
        setPanelLoading(false);
      }
    },
    [concertId]
  );

  const confirmAssign = useCallback(async () => {
    if (!candidateTarget || !selectedMemberId) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/concerts/${concertId}/assignments`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newIdempotencyKey() },
        body: {
          songId: candidateTarget.songId,
          section: candidateTarget.section,
          memberId: selectedMemberId
        }
      });
      closePanel();
      setSuccess('已安排重唱席位');
      await loadRoster();
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = err.payload as { roster?: Roster } | null;
        if (payload?.roster) setRoster(payload.roster);
        setError(err.message);
      } else {
        setError('安排失败，请稍后再试');
      }
      closePanel();
      await loadRoster();
    } finally {
      setBusy(false);
    }
  }, [candidateTarget, selectedMemberId, concertId, closePanel, loadRoster]);

  const removeAssignment = useCallback(
    async (assignmentId: string) => {
      setBusy(true);
      setError(null);
      setSuccess(null);
      try {
        await apiFetch(`/api/concerts/${concertId}/assignments/${encodeURIComponent(assignmentId)}`, {
          method: 'DELETE'
        });
        setSuccess('已移除排位并记录审计');
        await loadRoster();
      } catch (err) {
        if (err instanceof ApiError) {
          const payload = err.payload as { roster?: Roster } | null;
          if (payload?.roster) setRoster(payload.roster);
          setError(err.message);
        } else {
          setError('移除失败，请稍后再试');
        }
        await loadRoster();
      } finally {
        setBusy(false);
      }
    },
    [concertId, loadRoster]
  );

  const targetSong = useMemo(
    () => (candidateTarget && roster ? roster.songs.find((s) => s.id === candidateTarget.songId) ?? null : null),
    [candidateTarget, roster]
  );
  const eligibleCount = candidates ? candidates.candidates.filter((c) => c.eligible).length : 0;

  return (
    <div className="page-body roster-page" data-testid="roster-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">重唱名册</p>
          <h1>{roster ? roster.concert.title : '重唱名册'}</h1>
          {roster && (
            <div className="roster-meta">
              <span>{roster.concert.venue}</span>
              <span>{formatMoment(roster.concert.startsAt)}</span>
              <span>每首四席：S 女高音 / A 女低音 / T 男高音 / B 男低音，每席至多一人</span>
            </div>
          )}
        </div>
        <a className="btn subtle" data-testid="export-roster" href={`/api/concerts/${concertId}/roster/export`}>
          导出重唱名册 CSV
        </a>
      </div>

      {(error || loadError) && (
        <div className="banner error" role="alert" data-testid="error-banner">
          {error ?? loadError}
        </div>
      )}
      {success && (
        <div className="banner success" role="status" data-testid="success-banner">
          {success}
        </div>
      )}

      {!roster && !loadError && <p className="muted">重唱名册加载中…</p>}

      {roster && (
        <>
          <p className="muted small">
            旧系统导出的排位原样保留（标记「旧系统」），warning 仅作提示，不阻断查看或显式移除。新排位按音域完整覆盖声部范围、每人每场最多 2 首、时间不重叠校验，以服务端返回为准。
          </p>
          {roster.songs.map((song) => (
            <section className="song-card" data-testid={`song-${song.id}`} key={song.id}>
              <header className="song-head">
                <h2>
                  {song.orderNo}.《{song.title}》
                </h2>
                <span className="time-chip">{formatWindow(song.callStart, song.callEnd)}</span>
              </header>
              <div className="seat-grid">
                {SECTION_CODES.map((section) => {
                  const seat = song.seats[section];
                  const assignment = seat.assignment;
                  const range = roster.sectionRanges[section];
                  const writable = canWrite(section);
                  return (
                    <div className="seat-card" data-testid={`seat-${song.id}-${section}`} key={section}>
                      <div className="seat-title">
                        <span className="seat-char">{section}</span>
                        <span>{PART_LABELS[section] ?? range.label}</span>
                        <span className="seat-range">{range.display}</span>
                      </div>
                      {assignment ? (
                        <div className="seat-body">
                          <div className="occupant" data-testid={`occupant-${song.id}-${section}`}>
                            {assignment.member.name}
                          </div>
                          <div className="muted small">
                            主声部 {assignment.member.part} · 音域{' '}
                            {rangeText(assignment.member.rangeLow, assignment.member.rangeHigh)}
                          </div>
                          {assignment.source === 'legacy' && <span className="legacy-tag">旧系统</span>}
                          <div className="warning-row">
                            {assignment.warnings.map((code) => (
                              <span
                                className="warning-badge"
                                data-testid={`warning-${song.id}-${section}-${code}`}
                                key={code}
                              >
                                {WARNING_LABELS[code] ?? code}
                              </span>
                            ))}
                          </div>
                          {writable && (
                            <button
                              type="button"
                              className="btn small danger"
                              data-testid={`remove-btn-${song.id}-${section}`}
                              disabled={busy}
                              onClick={() => {
                                void removeAssignment(assignment.id);
                              }}
                            >
                              移除
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="seat-body">
                          <div className="vacant">空缺</div>
                          {writable && (
                            <button
                              type="button"
                              className="btn small"
                              data-testid={`assign-btn-${song.id}-${section}`}
                              disabled={busy}
                              onClick={() => {
                                void openCandidates(song.id, section);
                              }}
                            >
                              安排
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {candidateTarget && (
        <div className="candidates-panel" data-testid="candidates-panel">
          <div className="panel-head">
            <h3>
              选择团员 · {targetSong ? `《${targetSong.title}》` : candidateTarget.songId} ·{' '}
              {candidateTarget.section} {roster?.sectionRanges[candidateTarget.section]?.label ?? ''}
            </h3>
            <button type="button" className="link-button dark" onClick={closePanel}>
              取消
            </button>
          </div>
          {panelLoading && <p className="muted">候选计算中…</p>}
          {panelError && (
            <div className="banner error" role="alert">
              {panelError}
            </div>
          )}
          {candidates && (
            <>
              <p className="muted small">
                共 {candidates.candidates.length} 名团员，当前合格 {eligibleCount} 人；资格、冲突原因与已占首数均由服务端计算。
              </p>
              <ul className="candidate-list">
                {candidates.candidates.map((candidate) => {
                  const selected = selectedMemberId === candidate.member.id;
                  return (
                    <li key={candidate.member.id}>
                      <button
                        type="button"
                        className={`candidate-row${selected ? ' selected' : ''}`}
                        data-testid={`candidate-${candidate.member.id}`}
                        data-eligible={candidate.eligible ? 'true' : 'false'}
                        aria-pressed={selected}
                        disabled={!candidate.eligible}
                        onClick={() => {
                          if (candidate.eligible) setSelectedMemberId(candidate.member.id);
                        }}
                      >
                        <span className="candidate-name">
                          {candidate.member.name}（{candidate.member.part}）
                        </span>
                        <span className="muted small">
                          音域 {rangeText(candidate.member.rangeLow, candidate.member.rangeHigh)} · 已占{' '}
                          {candidate.songCount} 首
                        </span>
                        {!candidate.eligible && (
                          <span className="candidate-reason">
                            {candidate.reasons.map((reason) => reason.message).join('；')}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="panel-actions">
                <button
                  type="button"
                  className="btn"
                  data-testid="confirm-assign"
                  disabled={!selectedMemberId || busy}
                  onClick={() => {
                    void confirmAssign();
                  }}
                >
                  {busy ? '提交中…' : '确认安排'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
