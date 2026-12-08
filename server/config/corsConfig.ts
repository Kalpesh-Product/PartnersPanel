import type { CorsOptions } from "cors";

export const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const regexAllowedOrigins = [
  /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/, // Cloudflare quick tunnels (dev sharing)
];

export const corsConfig: CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || regexAllowedOrigins.some((regex) => regex.test(origin))) {
      return callback(null, true);
    }
    callback(new Error(`Not allowed by CORS: ${origin}`));
  },
  credentials: true,
};
