import type { Dispatcher } from "undici";

//Контракт исходного сервиса. В Web Backend реализация пула не подключается.
export interface SocksPool {
  getProxy(accept?: (name: string) => boolean): { name: string; dispatcher: Dispatcher } | undefined;
  available(): number;
  reportFeedback(name: string, status: number): void;
}
