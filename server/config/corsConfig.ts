import type { CorsOptions } from "cors";

export const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Never trusted in production: anyone can open a tunnel on this domain.
const devOnlyOriginPatterns = [
  /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/, // Cloudflare quick tunnels (dev sharing)
];

const isDevOnlyOrigin = (origin: string) =>
  process.env.NODE_ENV !== "production" && devOnlyOriginPatterns.some((regex) => regex.test(origin));

export const corsConfig: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || isDevOnlyOrigin(origin)) {
      return callback(null, true);
    }
    callback(new Error(`Not allowed by CORS: ${origin}`));
  },
  credentials: true,
};
