/** Error esperado por una regla del dominio o una operación de aplicación. */
export class DomainError extends Error {
  /** Identificadores o datos de la fuente para «Más información»; nunca forman parte del mensaje. */
  readonly technicalDetail?: string;

  constructor(message: string, options: { readonly technicalDetail?: string } = {}) {
    super(message);
    this.name = "DomainError";
    if (options.technicalDetail) this.technicalDetail = options.technicalDetail;
  }
}
