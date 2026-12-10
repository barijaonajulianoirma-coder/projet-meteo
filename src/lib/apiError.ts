/** Erreur d'accès aux données, partagée par le mode serveur et le mode statique. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly reason?: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}
