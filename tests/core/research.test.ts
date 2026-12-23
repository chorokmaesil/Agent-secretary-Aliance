import { looksLikeResearch, parseWikipedia, researchPrompt, searchLinks, toQuery, wikipediaLookup } from '../../src/core/research';

it.each(['촬영 장비 가격 조사', '강남 스튜디오 찾아보기', '경쟁사 비교 정리', 'market research'])('detects research: %s', (t) => {
  expect(looksLikeResearch(t)).toBe(true);
});
it.each(['우유 사기', '3시 팀 회의', '팀 회의 자료 인쇄', '세탁물 찾기'])('does not flag plain tasks: %s', (t) => {
  expect(looksLikeResearch(t)).toBe(false);
});
it.each([
  ['촬영 장비 가격 조사', '촬영 장비 가격'],
  ['인공지능 윤리에 대해 알아보기', '인공지능 윤리'],
  ['숏폼 트렌드 자료조사 해줘', '숏폼 트렌드'],
  ['조사', '조사'],
])('reduces %s to a query', (t, q) => expect(toQuery(t)).toBe(q));

it('builds encoded https search links', () => {
  const links = searchLinks('A&B "따옴표" #1 조사');
  expect(links).toHaveLength(3);
  for (const l of links) {
    const u = new URL(l.url);
    expect(u.protocol).toBe('https:');
    expect([...u.searchParams.values()]).toContain('A&B "따옴표" #1');
  }
});

it('parses wikipedia results into plain-text links', () => {
  const links = parseWikipedia({ query: { search: [{ title: '인공 지능/역사', snippet: '<span class="searchmatch">인공</span> &quot;지능&quot; &amp; <img src=x onerror=1>' }, { bad: 1 }] } });
  expect(links).toEqual([{ title: '인공 지능/역사', url: 'https://ko.wikipedia.org/wiki/%EC%9D%B8%EA%B3%B5_%EC%A7%80%EB%8A%A5%2F%EC%97%AD%EC%82%AC', note: '인공 "지능" &' }]);
  expect(parseWikipedia(null)).toEqual([]);
});

it('looks up with the reduced query only, and fails loudly on http errors', async () => {
  const urls: string[] = [];
  const ok = async (u: string) => { urls.push(u); return { ok: true, json: async () => ({ query: { search: [] } }) }; };
  await wikipediaLookup(ok)('촬영 장비 조사');
  expect(new URL(urls[0]!).searchParams.get('srsearch')).toBe('촬영 장비');
  await expect(wikipediaLookup(async () => ({ ok: false, json: async () => ({}) }))('x')).rejects.toThrow();
});

it('puts the todo in the research prompt', () => {
  expect(researchPrompt('장비 조사')).toContain('할 일: 장비 조사');
});
