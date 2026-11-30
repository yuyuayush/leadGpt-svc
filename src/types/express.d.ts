export interface AuthenticatedOperator {
  id: string;
  email: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedOperator;
    }
  }
}
