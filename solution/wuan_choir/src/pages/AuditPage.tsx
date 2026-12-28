import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../api';
import { PART_LABELS } from '../lib/format';
import '../roster.css';

interface AuditEntry {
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

const ACTION_LABELS: Record<string, string> = {
  add: '新增排位',
  remove: '移除排位',
  legacy_import: '旧系统导入'
};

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

export default function AuditPage() {
  const { concertId = 'c-1' } = useParams();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ entries: AuditEntry[] }>(`/api/concerts/${concertId}/audit`);
      setEntries(data.entries);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '审计日志加载失败');
    } finally {
      setLoading(false);
    }
  }, [concertId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="page-body audit-page" data-testid="audit-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">审计日志</p>
          <h1>重唱排位变更记录</h1>
          <p className="muted">仅指挥可见 · 旧排位导入、新增与移除均留痕</p>
        </div>
        <Link className="btn subtle" to={`/concerts/${concertId}/roster`}>
          返回重唱名册
        </Link>
      </div>
      {error && (
        <div className="banner error" role="alert" data-testid="error-banner">
          {error}
        </div>
      )}
      {loading && !error && <p className="muted">审计日志加载中…</p>}
      {!loading && !error && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>动作</th>
                <th>曲目</th>
                <th>席位</th>
                <th>团员</th>
                <th>操作者</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} data-testid="audit-row">
                  <td>{formatMoment(entry.createdAt)}</td>
                  <td>{ACTION_LABELS[entry.action] ?? entry.action}</td>
                  <td className="mono">{entry.songId ?? '—'}</td>
                  <td>{entry.section ? `${PART_LABELS[entry.section] ?? entry.section}（${entry.section}）` : '—'}</td>
                  <td>{entry.memberName ?? entry.memberId ?? '—'}</td>
                  <td>{entry.actorName ?? entry.actorId ?? '—'}</td>
                  <td className="muted small">{entry.detail ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries.length === 0 && <p className="empty">暂无审计记录</p>}
        </div>
      )}
    </div>
  );
}
