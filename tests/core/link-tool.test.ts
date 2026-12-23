import { linkTool, type LinkDeps } from '../../src/core/link-tool';

function deps(over: Partial<LinkDeps> & { installed?: boolean; loggedIn?: boolean; installWorks?: boolean; loginWorks?: boolean } = {}) {
  const s = { installed: over.installed ?? false, loggedIn: over.loggedIn ?? false };
  const ran: string[] = [];
  const d: LinkDeps = {
    find: () => (s.installed ? '/tool' : null), installer: { file: 'installer', args: [] }, refresh: async () => {}, loginArgs: ['login'], hasStatus: true, cwd: '.',
    state: async () => (!s.installed ? 'not-installed' : s.loggedIn ? 'ready' : 'logged-out'),
    run: async (file) => {
      ran.push(file);
      if (file === 'installer') s.installed = over.installWorks ?? true;
      else s.loggedIn = over.loginWorks ?? true;
      return { code: file === 'installer' || s.loggedIn ? 0 : 1, stdout: '', stderr: 'why' };
    },
    ...over,
  };
  return { d, ran };
}
const go = (d: LinkDeps) => linkTool(d, new AbortController().signal);

it('prepares the tool and signs in with one call', async () => {
  const { d, ran } = deps();
  expect(await go(d)).toEqual({ ok: true });
  expect(ran).toEqual(['installer', '/tool']);
});
it('skips what is already done, but signs in again when asked on a linked agent', async () => {
  const fresh = deps({ loggedIn: true });
  expect(await go(fresh.d)).toEqual({ ok: true });
  expect(fresh.ran).toEqual(['installer']);
  const again = deps({ installed: true, loggedIn: true });
  await go(again.d);
  expect(again.ran).toEqual(['/tool']);
});
it('explains each way it can fail', async () => {
  expect(await go(deps({ installWorks: false }).d)).toMatchObject({ ok: false, detail: expect.stringContaining('why') });
  expect(await go(deps({ loginWorks: false }).d)).toMatchObject({ ok: false, detail: '로그인이 끝나지 않았습니다' });
  expect(await go(deps({ loginWorks: false, hasStatus: false }).d)).toMatchObject({ ok: false });
  expect(await go(deps({ run: async () => { throw new DOMException('t', 'TimeoutError'); } }).d)).toMatchObject({ ok: false, detail: expect.stringContaining('시간') });
});
