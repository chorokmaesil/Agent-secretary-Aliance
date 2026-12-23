// Microsoft Store(MSIX) 빌드 전 점검: Partner Center에서 받은 값이 electron-builder.yml에 들어 있는지 확인한다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REQUIRED = ['identityName', 'publisher', 'publisherDisplayName'];

/** electron-builder.yml 텍스트에서 appx 섹션의 key: value를 읽는다(단순 2칸 들여쓰기 형식). */
function readAppxSection(yaml) {
  const values = {};
  let inAppx = false;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^appx:\s*$/.test(line)) { inAppx = true; continue; }
    if (inAppx && /^\S/.test(line)) break;
    const m = inAppx && line.match(/^\s{2}(\w+):\s*(.*?)\s*$/);
    if (m) values[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return values;
}

/** 문제가 있는 항목 이름 목록을 돌려준다. 빈 배열이면 통과. */
export function checkStoreConfig(yaml) {
  const appx = readAppxSection(yaml);
  return REQUIRED.filter((key) => {
    const v = appx[key];
    if (!v || v.includes('TODO')) return true;
    if (key === 'publisher' && !/^CN=/.test(v)) return true;
    return false;
  }).map((key) => `appx.${key}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkStoreConfig(readFileSync('electron-builder.yml', 'utf8'));
  if (problems.length) {
    console.error('스토어 빌드 중단: Partner Center 값을 electron-builder.yml에 채워 주세요 →', problems.join(', '));
    process.exit(1);
  }
  console.log('스토어 설정 점검 통과');
}
