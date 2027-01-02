/**
 * Контракт HTTP-ответа при возникновении ошибки.
 * Определяет структуру данных, возвращаемых
 * клиентскому приложению LINER.
 */

export interface ErrorResponse {
  statusCode: number;
  code: string;
  message: string;
}