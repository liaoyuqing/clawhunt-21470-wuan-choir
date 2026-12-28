export type Section = 'S' | 'A' | 'T' | 'B';

export const SECTIONS: Section[] = ['S', 'A', 'T', 'B'];

export const SECTION_RANGES: Record<Section, { label: string; low: number; high: number }> = {
  S: { label: '女高音', low: 60, high: 81 },
  A: { label: '女低音', low: 55, high: 74 },
  T: { label: '男高音', low: 48, high: 69 },
  B: { label: '男低音', low: 40, high: 62 }
};

export interface SeedMember {
  id: string;
  name: string;
  part: Section;
  rangeLow: number;
  rangeHigh: number;
}

export const MEMBERS: SeedMember[] = [
  { id: 'm-01', name: '苏念', part: 'S', rangeLow: 60, rangeHigh: 81 },
  { id: 'm-02', name: '叶初晴', part: 'S', rangeLow: 59, rangeHigh: 82 },
  { id: 'm-03', name: '许清和', part: 'S', rangeLow: 60, rangeHigh: 81 },
  { id: 'm-04', name: '宋知遥', part: 'S', rangeLow: 61, rangeHigh: 79 },
  { id: 'm-05', name: '陆晚舟', part: 'S', rangeLow: 62, rangeHigh: 84 },
  { id: 'm-06', name: '程一诺', part: 'S', rangeLow: 60, rangeHigh: 78 },
  { id: 'm-07', name: '白露', part: 'A', rangeLow: 54, rangeHigh: 82 },
  { id: 'm-08', name: '温以宁', part: 'A', rangeLow: 55, rangeHigh: 70 },
  { id: 'm-09', name: '林见月', part: 'A', rangeLow: 55, rangeHigh: 76 },
  { id: 'm-10', name: '沈知微', part: 'A', rangeLow: 55, rangeHigh: 74 },
  { id: 'm-11', name: '周晚', part: 'A', rangeLow: 56, rangeHigh: 74 },
  { id: 'm-12', name: '顾南乔', part: 'A', rangeLow: 54, rangeHigh: 79 },
  { id: 'm-13', name: '江既白', part: 'T', rangeLow: 48, rangeHigh: 69 },
  { id: 'm-14', name: '顾北屿', part: 'T', rangeLow: 47, rangeHigh: 70 },
  { id: 'm-15', name: '周屿', part: 'T', rangeLow: 48, rangeHigh: 69 },
  { id: 'm-16', name: '方知有', part: 'T', rangeLow: 49, rangeHigh: 68 },
  { id: 'm-17', name: '陈望', part: 'T', rangeLow: 48, rangeHigh: 66 },
  { id: 'm-18', name: '黎川', part: 'T', rangeLow: 50, rangeHigh: 72 },
  { id: 'm-19', name: '闻野', part: 'B', rangeLow: 40, rangeHigh: 62 },
  { id: 'm-20', name: '方远', part: 'B', rangeLow: 40, rangeHigh: 62 },
  { id: 'm-21', name: '贺松', part: 'B', rangeLow: 41, rangeHigh: 63 },
  { id: 'm-22', name: '秦朗', part: 'B', rangeLow: 40, rangeHigh: 60 },
  { id: 'm-23', name: '石岩', part: 'B', rangeLow: 42, rangeHigh: 64 },
  { id: 'm-24', name: '邵宁', part: 'B', rangeLow: 40, rangeHigh: 62 }
];

export const CONCERT = {
  id: 'c-1',
  title: '雾岸之夏 · 合唱与重唱之夜',
  venue: '雾岸音乐厅',
  startsAt: '2027-05-08T19:30:00+08:00'
};

export interface SeedSong {
  id: string;
  concertId: string;
  title: string;
  orderNo: number;
  callStart: string;
  callEnd: string;
}

export const SONGS: SeedSong[] = [
  {
    id: 's-1',
    concertId: 'c-1',
    title: '晨雾里的渡口',
    orderNo: 1,
    callStart: '2027-05-08T09:00:00+08:00',
    callEnd: '2027-05-08T10:30:00+08:00'
  },
  {
    id: 's-2',
    concertId: 'c-1',
    title: '潮汐来信',
    orderNo: 2,
    callStart: '2027-05-08T10:30:00+08:00',
    callEnd: '2027-05-08T12:00:00+08:00'
  },
  {
    id: 's-3',
    concertId: 'c-1',
    title: '芦苇与钟声',
    orderNo: 3,
    callStart: '2027-05-08T10:00:00+08:00',
    callEnd: '2027-05-08T11:30:00+08:00'
  }
];

export interface SeedRehearsal {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  section: Section | null;
  songId: string | null;
}

export const REHEARSALS: SeedRehearsal[] = [
  {
    id: 'r-1',
    title: '全员合排 · 声部融合',
    startsAt: '2027-05-03T19:00:00+08:00',
    endsAt: '2027-05-03T21:00:00+08:00',
    location: '雾岸文化馆 · 排练厅 A',
    section: null,
    songId: null
  },
  {
    id: 'r-2',
    title: '全员合排 · 走台与呼吸',
    startsAt: '2027-05-05T19:00:00+08:00',
    endsAt: '2027-05-05T21:00:00+08:00',
    location: '雾岸音乐厅 · 舞台',
    section: null,
    songId: null
  },
  {
    id: 'r-3',
    title: '女高音声部辅导',
    startsAt: '2027-05-04T18:30:00+08:00',
    endsAt: '2027-05-04T20:00:00+08:00',
    location: '雾岸文化馆 · 排练厅 B',
    section: 'S',
    songId: null
  },
  {
    id: 'r-4',
    title: '女低音声部辅导',
    startsAt: '2027-05-04T19:30:00+08:00',
    endsAt: '2027-05-04T21:00:00+08:00',
    location: '雾岸文化馆 · 排练厅 C',
    section: 'A',
    songId: null
  },
  {
    id: 'r-5',
    title: '男高音声部辅导',
    startsAt: '2027-05-06T18:30:00+08:00',
    endsAt: '2027-05-06T20:00:00+08:00',
    location: '雾岸文化馆 · 排练厅 B',
    section: 'T',
    songId: null
  },
  {
    id: 'r-6',
    title: '男低音声部辅导',
    startsAt: '2027-05-06T19:30:00+08:00',
    endsAt: '2027-05-06T21:00:00+08:00',
    location: '雾岸文化馆 · 排练厅 C',
    section: 'B',
    songId: null
  }
];

export interface SeedUser {
  id: string;
  username: string;
  displayName: string;
  role: 'conductor' | 'section_lead' | 'member';
  section: Section | null;
  memberId: string | null;
}

export const USERS: SeedUser[] = [
  { id: 'u-1', username: 'zhihui', displayName: '沈予安', role: 'conductor', section: null, memberId: null },
  { id: 'u-2', username: 'shengbu_s', displayName: '安若素', role: 'section_lead', section: 'S', memberId: null },
  { id: 'u-3', username: 'shengbu_a', displayName: '柏舟', role: 'section_lead', section: 'A', memberId: null },
  { id: 'u-4', username: 'shengbu_t', displayName: '唐棠', role: 'section_lead', section: 'T', memberId: null },
  { id: 'u-5', username: 'shengbu_b', displayName: '祁南', role: 'section_lead', section: 'B', memberId: null },
  { id: 'u-6', username: 'tuan_su', displayName: '苏念', role: 'member', section: null, memberId: 'm-01' },
  { id: 'u-7', username: 'tuan_jiang', displayName: '江既白', role: 'member', section: null, memberId: 'm-13' }
];

export const DEMO_PASSWORD = 'wuan-demo-2026';
