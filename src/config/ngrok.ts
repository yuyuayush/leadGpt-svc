import ngrok, { Listener } from "@ngrok/ngrok";
import { env } from "./env";
import { logger } from "../utils/logger";

let activeListener: Listener | null = null;

export async function startNgrokTunnel(): Promise<Listener | null> {
  if (!process.env.NGROK_AUTHTOKEN?.trim()) {
    logger.info("ngrok.skipped", {
      reason: "NGROK_AUTHTOKEN not set in environment",
    });
    return null;
  }

  try {
    const domain =
      process.env.NGROK_DOMAIN?.trim() ||
      "carton-refusal-cheek.ngrok-free.dev";

    activeListener = await ngrok.forward({
      addr: `localhost:${env.port}`,
      authtoken_from_env: true,
      domain,
    });

    const url = activeListener.url();
    logger.info("ngrok.connected", {
      url,
      webhookUrl: `${url}/api/v1/webhooks/nylas`,
    });

    return activeListener;
  } catch (err) {
    logger.warn("ngrok.start_failed", {
      message: err instanceof Error ? err.message : "Failed to start ngrok",
    });
    return null;
  }
}

export async function stopNgrokTunnel(): Promise<void> {
  if (activeListener) {
    await activeListener.close();
    activeListener = null;
    logger.info("ngrok.disconnected");
  }
}
