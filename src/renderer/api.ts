import { createContext, useContext } from 'react';
import type { Handlers } from '../main/ipc';

/** preload가 window.api로 노출하는 함수들. 모든 호출은 Promise를 돌려준다. */
export type Api = {
  [K in keyof Handlers]: (...args: Parameters<Handlers[K]>) => Promise<Awaited<ReturnType<Handlers[K]>>>;
};

export function windowApi(): Api {
  return (window as unknown as { api: Api }).api;
}

export const ApiContext = createContext<Api | null>(null);

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error('ApiContext missing');
  return api;
}
