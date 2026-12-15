/**
 * Erreurs applicatives : un code stable, un statut HTTP et un message utilisateur en français.
 */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}

export const badRequest = (code, message, details) => new AppError(400, code, message, details);
export const unauthorized = (message = 'Connexion requise.') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = "Vous n'avez pas l'autorisation d'effectuer cette action.") => new AppError(403, 'forbidden', message);
export const notFound = (message = 'Ressource introuvable.') => new AppError(404, 'not_found', message);
export const conflict = (code, message) => new AppError(409, code, message);
export const tooMany = (message = 'Trop de requêtes. Réessayez dans quelques instants.') => new AppError(429, 'rate_limited', message);
export const unavailable = (code, message) => new AppError(503, code, message);

/** Lève une erreur interne si une réponse Supabase contient une erreur. */
export function check(result, context = 'database') {
  if (result?.error) {
    const err = new Error(`${context}: ${result.error.message}`);
    err.code = result.error.code;
    err.details = result.error.details;
    err.hint = result.error.hint;
    throw err;
  }
  return result?.data;
}
