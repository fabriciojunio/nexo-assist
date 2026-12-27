/** Erro previsto, com texto que pode ir para a tela. Qualquer outro vira 500 genérico. */
export class AppError extends Error {
  override name = 'AppError';
  readonly status: number;
  readonly retryAfter: number | undefined;
  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export const notFound = (): AppError => new AppError(404, 'Não encontrado.');
