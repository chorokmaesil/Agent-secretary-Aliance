/** 마크다운 기호를 걷어 내고 읽기 좋은 일반 글로 바꾼다. 코드의 내용은 그대로 둔다. */
export function plainText(markdown: string): string {
  const out: string[] = [];
  let fence = '';
  for (const line of markdown.split(/\r?\n/)) {
    const mark = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (fence) {
      if (mark && mark.startsWith(fence) && line.trim() === mark) fence = '';
      else out.push(line);
    } else if (mark) fence = mark;
    else {
      const plain = plainLine(line);
      if (plain !== null) out.push(plain);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** null이면 줄을 통째로 뺀다 */
function plainLine(line: string): string | null {
  if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)) return null; // 표의 구분 줄
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) return ''; // 가로줄
  if (/^\s*\|.*\|\s*$/.test(line)) line = line.trim().slice(1, -1).split('|').map((c) => c.trim()).filter(Boolean).join(' · ');
  return inline(line.replace(/^\s*(>\s?)+/, '').replace(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/, '$1').replace(/^(\s*)[-*+]\s+(?:\[([ xX])\]\s+)?/, (_, pad: string, box?: string) => `${pad}${box === undefined ? '•' : box === ' ' ? '☐' : '☑'} `));
}

function inline(text: string): string {
  // `코드` 안의 기호는 건드리지 않는다
  return text.split(/(`[^`]+`)/).map((part, i) => (i % 2 ? part.slice(1, -1) : part
    .replace(/!?\[([^\]]+)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/g, (_, label: string, url: string) => (label === url ? url : `${label} (${url})`))
    .replace(/\*\*(?=\S)(.+?)\*\*/g, '$1')
    .replace(/~~(?=\S)(.+?)~~/g, '$1')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*]*[^\s*])\*(?![\w*])/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, '$1'))).join('');
}
