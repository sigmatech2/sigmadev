/**
 * Logger personnalisé pour la plateforme
 */
import pino from "pino";

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  transport: {
    target: "pino-pretty",
    options: {
      colorize: true,
      ignore: "pid,hostname",
      translateTime: "HH:MM:ss",
      singleLine: false
    }
  },
  base: null
});

export default logger;
