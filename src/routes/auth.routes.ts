import { Router } from "express";
import { authController, AuthController } from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { authRateLimiter } from "../middleware/rateLimit.middleware";

export class AuthRoutes {
  public readonly router: Router;

  constructor(private readonly controller: AuthController = authController) {
    this.router = Router();
    this.registerRoutes();
  }

  private registerRoutes(): void {
    this.router.post("/signup", authRateLimiter, this.controller.signup);
    this.router.post("/login", authRateLimiter, this.controller.login);
    this.router.post("/refresh", this.controller.refresh);
    this.router.post("/logout", this.controller.logout);
    this.router.get("/me", requireAuth, this.controller.me);
  }
}

export const authRouter = new AuthRoutes().router;
