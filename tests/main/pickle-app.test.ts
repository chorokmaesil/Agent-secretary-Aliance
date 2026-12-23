import { openPickleApp } from '../../src/main/pickle-app';

it('opens the installed Pickle app, and says so when it is missing', async () => {
  const seen: string[] = [];
  const run = (code: number) => async (_f: string, args: string[]) => { seen.push(args.join(' ')); return { code, stdout: '', stderr: '' }; };
  expect(await openPickleApp(run(0), 'win32')).toBe(true);
  expect(seen[0]).toContain('Pickle.Desktop_*');
  expect(await openPickleApp(run(3), 'win32')).toBe(false);
  expect(await openPickleApp(async () => { throw new Error('x'); }, 'win32')).toBe(false);
  expect(await openPickleApp(run(0), 'linux')).toBe(false);
});
