import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import { PART_LABELS, rangeText } from '../lib/format';

interface Member {
  id: string;
  name: string;
  part: string;
  rangeLow: number;
  rangeHigh: number;
}

interface MembersResponse {
  members: Member[];
  total: number;
  filters: { part: string | null; q: string | null };
}

export default function MembersPage() {
  const [part, setPart] = useState('');
  const [q, setQ] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPart: string, nextQ: string) => {
    try {
      const params = new URLSearchParams();
      if (nextPart) params.set('part', nextPart);
      if (nextQ.trim()) params.set('q', nextQ.trim());
      const data = await apiFetch<MembersResponse>(`/api/members?${params.toString()}`);
      setMembers(data.members);
      setTotal(data.total);
      setError(null);
    } catch {
      setError('团员名单加载失败');
    }
  }, []);

  useEffect(() => {
    void load(part, q);
  }, [load, part, q]);

  const exportParams = new URLSearchParams();
  if (part) exportParams.set('part', part);
  if (q.trim()) exportParams.set('q', q.trim());
  const exportHref = `/api/export/members.csv${exportParams.toString() ? `?${exportParams.toString()}` : ''}`;

  return (
    <div className="page-body">
      <div className="page-head">
        <div>
          <p className="eyebrow">团员名单</p>
          <h1>雾岸合唱团团员</h1>
          <p className="muted">共 {total} 人 · 按主声部与音域登记</p>
        </div>
        <a className="btn subtle" data-testid="export-members" href={exportHref}>
          导出当前名单 CSV
        </a>
      </div>
      <div className="toolbar">
        <label>
          主声部
          <select data-testid="part-filter" value={part} onChange={(event) => setPart(event.target.value)}>
            <option value="">全部声部</option>
            <option value="S">女高音（S）</option>
            <option value="A">女低音（A）</option>
            <option value="T">男高音（T）</option>
            <option value="B">男低音（B）</option>
          </select>
        </label>
        <label>
          搜索姓名
          <input
            data-testid="search-input"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            aria-label="按姓名搜索"
          />
        </label>
      </div>
      {error && <div className="banner error" role="alert">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>编号</th>
              <th>姓名</th>
              <th>主声部</th>
              <th>音域</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id} data-testid="member-row">
                <td className="mono">{member.id}</td>
                <td>{member.name}</td>
                <td>{PART_LABELS[member.part] ?? member.part}（{member.part}）</td>
                <td>{rangeText(member.rangeLow, member.rangeHigh)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {members.length === 0 && <p className="empty">没有符合条件的团员</p>}
      </div>
    </div>
  );
}
