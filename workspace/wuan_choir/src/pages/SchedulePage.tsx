import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { PART_LABELS, formatWindow } from '../lib/format';

interface Rehearsal {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  section: string | null;
  songId: string | null;
}

interface ScheduleResponse {
  rehearsals: Rehearsal[];
  total: number;
}

export default function SchedulePage() {
  const [section, setSection] = useState('');
  const [rehearsals, setRehearsals] = useState<Rehearsal[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextSection: string) => {
    try {
      const params = new URLSearchParams();
      if (nextSection) params.set('section', nextSection);
      const data = await apiFetch<ScheduleResponse>(`/api/schedule?${params.toString()}`);
      setRehearsals(data.rehearsals);
      setTotal(data.total);
      setError(null);
    } catch {
      setError('排练日程加载失败');
    }
  }, []);

  useEffect(() => {
    void load(section);
  }, [load, section]);

  const exportHref = `/api/export/schedule.csv${section ? `?section=${section}` : ''}`;

  return (
    <div className="page-body">
      <div className="page-head">
        <div>
          <p className="eyebrow">排练日程</p>
          <h1>合唱团排练安排</h1>
          <p className="muted">共 {total} 个时段 · 全员合排与分声部辅导</p>
        </div>
        <a className="btn subtle" data-testid="export-schedule" href={exportHref}>
          导出当前日程 CSV
        </a>
      </div>
      <div className="toolbar">
        <label>
          声部
          <select
            data-testid="section-filter"
            value={section}
            onChange={(event) => setSection(event.target.value)}
          >
            <option value="">全部</option>
            <option value="S">女高音（S）</option>
            <option value="A">女低音（A）</option>
            <option value="T">男高音（T）</option>
            <option value="B">男低音（B）</option>
          </select>
        </label>
      </div>
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时段</th>
              <th>内容</th>
              <th>地点</th>
              <th>声部</th>
            </tr>
          </thead>
          <tbody>
            {rehearsals.map((rehearsal) => (
              <tr key={rehearsal.id} data-testid="rehearsal-row">
                <td>{formatWindow(rehearsal.startsAt, rehearsal.endsAt)}</td>
                <td>{rehearsal.title}</td>
                <td>{rehearsal.location}</td>
                <td>{rehearsal.section ? PART_LABELS[rehearsal.section] : '全员'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rehearsals.length === 0 && <p className="empty">没有符合条件的排练时段</p>}
      </div>
    </div>
  );
}
