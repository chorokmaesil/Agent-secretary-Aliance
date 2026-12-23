import { readFileSync } from 'node:fs';
// @ts-expect-error - plain .mjs script without type declarations
import { checkStoreConfig } from '../../scripts/check-store-config.mjs';

const filled = `appId: x
appx:
  identityName: 12345Company.AgentAlliance
  publisher: CN=ABCDEF12-3456-7890-ABCD-EF1234567890
  publisherDisplayName: Company
  applicationId: AgentAlliance
`;

describe('checkStoreConfig', () => {
  it('passes when the Partner Center values are filled', () => {
    expect(checkStoreConfig(filled)).toEqual([]);
  });

  it('flags TODO placeholders', () => {
    const yaml = filled.replace('Company.AgentAlliance', 'TODO-partner-center');
    expect(checkStoreConfig(yaml)).toEqual(['appx.identityName']);
  });

  it('flags missing keys', () => {
    const yaml = filled.replace(/\s+publisherDisplayName:.*\n/, '\n');
    expect(checkStoreConfig(yaml)).toEqual(['appx.publisherDisplayName']);
  });

  it('flags a publisher that is not a CN= value', () => {
    expect(checkStoreConfig(filled.replace('CN=ABCDEF12-3456-7890-ABCD-EF1234567890', 'Company'))).toEqual(['appx.publisher']);
  });

  // Partner Center 값을 채우면 이 테스트를 `toEqual([])`로 바꾼다.
  it('blocks the repository config until Partner Center values are entered', () => {
    const problems: string[] = checkStoreConfig(readFileSync('electron-builder.yml', 'utf8'));
    expect(problems).toEqual(['appx.identityName', 'appx.publisher', 'appx.publisherDisplayName']);
  });
});

// Review Important #7: 개인정보처리방침대로, exe 설치판도 삭제 시 앱 데이터(암호화한 API 키 포함)를 지운다.
it('removes app data on NSIS uninstall', () => {
  expect(readFileSync('electron-builder.yml', 'utf8')).toMatch(/^nsis:[\s\S]*?^\s{2}deleteAppDataOnUninstall:\s*true\s*$/m);
});

it('runs GitHub Actions only by hand', () => {
  const on = readFileSync('.github/workflows/windows.yml', 'utf8').match(/^on:\r?\n((?: +.*\r?\n)+)/m)?.[1];
  expect(on?.trim()).toBe('workflow_dispatch:');
});
