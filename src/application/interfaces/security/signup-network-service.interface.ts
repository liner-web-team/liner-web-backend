//Контракт вычисления сетевых идентификаторов регистрации.

export interface SignupNetworkService {
  hashIp(ip: string): string;

  hashNetwork(ip: string): string;
}