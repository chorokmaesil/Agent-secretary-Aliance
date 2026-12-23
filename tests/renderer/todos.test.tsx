// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Todo } from '../../src/core/todo';
import { App } from '../../src/renderer/App';
import { entry, fakeApi } from './fake-api';

afterEach(cleanup);
const LINK = { title: '카메라', url: 'https://ko.wikipedia.org/wiki/A', note: '설명' };
const todo = (c: Partial<Todo>): Todo => ({ id: 't1', text: '장비 조사', research: true, done: false, createdAt: '2026-12-22T00:00:00.000Z', doneAt: null, links: null, conversationId: null, ...c });

async function open(api: ReturnType<typeof fakeApi>) {
  render(<App api={api} />);
  await userEvent.click(screen.getByRole('button', { name: 'To-do' }));
}

it('looks up links ahead of time when a research task is written', async () => {
  const api = fakeApi({ links: [LINK] });
  await open(api);
  await userEvent.type(screen.getByLabelText('할 일'), '촬영 장비 가격 조사{Enter}');
  expect(api['todos:add']).toHaveBeenCalledWith('촬영 장비 가격 조사', true);
  expect(await screen.findByRole('link', { name: /카메라/ })).toHaveAttribute('href', LINK.url);
  expect(screen.getByRole('link', { name: /네이버/ })).toHaveAttribute('target', '_blank');
  expect(screen.getByLabelText('할 일')).toHaveValue('');
});

it('does not look up plain tasks, and the user can override the detection', async () => {
  const api = fakeApi();
  await open(api);
  await userEvent.type(screen.getByLabelText('할 일'), '우유 사기{Enter}');
  await screen.findByText('우유 사기');
  await userEvent.type(screen.getByLabelText('할 일'), '가격 조사');
  expect(screen.getByLabelText(/자료 미리 찾기/)).toBeChecked();
  await userEvent.click(screen.getByLabelText(/자료 미리 찾기/));
  await userEvent.click(screen.getByRole('button', { name: '추가' }));
  expect(api['todos:add']).toHaveBeenLastCalledWith('가격 조사', false);
  expect(api['todos:lookup']).not.toHaveBeenCalled();
});

it('completes and deletes', async () => {
  const api = fakeApi({ todos: [todo({})] });
  await open(api);
  await userEvent.click(await screen.findByRole('checkbox', { name: '장비 조사' }));
  expect(api['todos:set-done']).toHaveBeenCalledWith('t1', true);
  await userEvent.click(screen.getByRole('button', { name: '장비 조사 삭제' }));
  expect(await screen.findByText(/할 일이 없습니다/)).toBeInTheDocument();
});

it('says so when the lookup fails and offers a retry', async () => {
  const api = fakeApi({ todos: [todo({})], links: [LINK] });
  api['todos:lookup'].mockRejectedValueOnce(new Error('offline'));
  await open(api);
  await userEvent.click(await screen.findByRole('button', { name: '자료 찾기' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('자료를 찾지 못했습니다');
  await userEvent.click(screen.getByRole('button', { name: '자료 찾기' }));
  expect(await screen.findByRole('link', { name: /카메라/ })).toBeInTheDocument();
});

it('hands research to an agent and keeps the answer while moving between screens', async () => {
  const api = fakeApi({ todos: [todo({ links: [] })] });
  await open(api);
  const group = await screen.findByRole('group', { name: '장비 조사 조사 맡기기' });
  await userEvent.click(within(group).getByRole('button', { name: 'Dots' }));
  expect(api['todos:ask']).toHaveBeenCalledWith('t1', 'dots');
  expect(await screen.findByText('조사한 답변')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Console' }));
  await userEvent.click(screen.getByRole('button', { name: 'To-do' }));
  expect(await screen.findByText('조사한 답변')).toBeInTheDocument();
});

it('opens the stored answer after a restart, and says so when the record was deleted', async () => {
  const api = fakeApi({ todos: [todo({ links: [], conversationId: 'e1' })], history: [entry({ kind: 'todo' })] });
  api['history:get'].mockResolvedValueOnce(null);
  await open(api);
  await userEvent.click(await screen.findByRole('button', { name: '조사 결과 보기' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('기록이 삭제되었습니다');
  await userEvent.click(screen.getByRole('button', { name: '조사 결과 보기' }));
  expect(await screen.findByText('저장된 답변')).toBeInTheDocument();
});

it('keeps unsaved instruction edits when moving between screens', async () => {
  await open(fakeApi());
  await userEvent.click(screen.getByRole('button', { name: 'Instructions' }));
  const box = await screen.findByRole('textbox');
  await userEvent.type(box, ' 추가문장');
  await userEvent.click(screen.getByRole('button', { name: 'To-do' }));
  await userEvent.click(screen.getByRole('button', { name: 'Instructions' }));
  expect((await screen.findByRole('textbox') as HTMLTextAreaElement).value).toContain('추가문장');
});
