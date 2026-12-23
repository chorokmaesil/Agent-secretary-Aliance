// 앱에 들어가는 오픈소스의 라이선스 원문을 모아 THIRD_PARTY_NOTICES.md를 만든다: npm run notices
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (dir) => {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
  return { name: pkg.name, version: pkg.version, license: pkg.license, text: file ? readFileSync(join(dir, file), 'utf8').trim() : '(패키지에 라이선스 원문 파일이 없음. package.json의 표기를 따름)' };
};
const dirs = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8' }).trim().split(/\r?\n/).slice(1);
// 화면 코드에 합쳐져 들어가는 패키지
const bundled = ['react', 'react-dom', 'scheduler'].map((n) => join('node_modules', n));
const items = [...new Set([...bundled, ...dirs])].filter((d) => existsSync(join(d, 'package.json'))).map(read);
items.push({ name: '나눔스퀘어 네오(NanumSquare Neo)', version: '1.000', license: 'OFL-1.1', text: readFileSync('src/renderer/fonts/LICENSE', 'utf8').trim() });

const groups = new Map();
for (const i of items) groups.set(i.text, [...(groups.get(i.text) ?? []), i]);
writeFileSync('THIRD_PARTY_NOTICES.md', `# 오픈소스 고지

Agent Alliance에는 아래 오픈소스가 들어 있습니다. Electron과 Chromium의 고지는 설치 폴더의 \`LICENSE.electron.txt\`와 \`LICENSES.chromium.html\`에 있습니다.

| 이름 | 버전 | 라이선스 |
|---|---|---|
${items.map((i) => `| ${i.name} | ${i.version} | ${i.license} |`).join('\n')}

앱 아이콘(\`build/\`), 메뉴 아이콘, 에이전트 캐릭터는 이 프로젝트에서 직접 그린 것으로 프로젝트 라이선스(MIT)를 따릅니다.

${[...groups].map(([text, g]) => `## ${g.map((i) => i.name).join(', ')}\n\n\`\`\`text\n${text}\n\`\`\``).join('\n\n')}
`);
console.log(items.map((i) => `${i.name} ${i.license}`).join('\n'));
