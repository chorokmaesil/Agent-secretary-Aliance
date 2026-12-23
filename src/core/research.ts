import type { ResearchLink } from './todo';

const RESEARCH_WORDS = /조사|리서치|찾아\s*보|자료\s*찾|알아보|알아봐|검색|비교|후기|추천|가격|견적|시장|트렌드|동향|사례|research|search|compare|find/i;

/** 자료조사가 필요한 일로 보이는지. 화면에서 스위치 기본값으로만 쓰고 사용자가 바꿀 수 있다. */
export function looksLikeResearch(text: string): boolean {
  return RESEARCH_WORDS.test(text);
}

const TAIL = /(?:에\s*대해서?|에\s*대한|관련)?\s*(?:자료\s*조사|자료|조사|리서치|검색|찾아\s*보기|찾아\s*봐|찾기|알아\s*보기|알아\s*봐|정리)?\s*(?:하기|해\s*줘|해\s*보기|할\s*것)?\s*$/;

/** "촬영 장비 가격 조사하기" → "촬영 장비 가격" */
export function toQuery(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.replace(TAIL, '').trim() || t;
}

/** 눌렀을 때만 기본 브라우저로 열리는 검색 바로가기. 만드는 것만으로는 아무것도 전송하지 않는다. */
export function searchLinks(text: string): ResearchLink[] {
  const q = encodeURIComponent(toQuery(text));
  return [
    { title: '네이버', url: `https://search.naver.com/search.naver?query=${q}`, note: '' },
    { title: 'Google', url: `https://www.google.com/search?q=${q}`, note: '' },
    { title: 'YouTube', url: `https://www.youtube.com/results?search_query=${q}`, note: '' },
  ];
}

export function researchPrompt(text: string): string {
  return `다음 할 일에 필요한 자료를 조사해줘. 핵심을 먼저 요약하고, 확인할 수 있는 출처 링크를 함께 정리해줘. 확실하지 않은 내용은 표시해줘.\n\n할 일: ${text}`;
}

const ENTITIES: Record<string, string> = { '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&#039;': "'" };

function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:quot|amp|lt|gt|#039);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseWikipedia(data: unknown): ResearchLink[] {
  const rows = (data as { query?: { search?: unknown } } | null)?.query?.search;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r): r is { title: string; snippet?: unknown } => typeof r?.title === 'string')
    .map((r) => ({
      title: r.title,
      url: `https://ko.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
      note: typeof r.snippet === 'string' ? plain(r.snippet) : '',
    }));
}

export type Lookup = (text: string) => Promise<ResearchLink[]>;
type FetchJson = (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export const WIKIPEDIA_API = 'https://ko.wikipedia.org/w/api.php';

/** 키 없이 쓸 수 있는 공식 검색 API. 할 일에서 뽑은 검색어만 보낸다. */
export function wikipediaLookup(fetchJson: FetchJson, api = WIKIPEDIA_API): Lookup {
  return async (text) => {
    const params = new URLSearchParams({
      action: 'query', list: 'search', srsearch: toQuery(text).slice(0, 200), srlimit: '4', format: 'json', formatversion: '2',
    });
    const res = await fetchJson(`${api}?${params}`);
    if (!res.ok) throw new Error('lookup failed');
    return parseWikipedia(await res.json());
  };
}
