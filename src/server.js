/**
 * Serveur Express principal avec WebSocket
 * SIGMA MDX DEPLOY - Plateforme multi-utilisateurs
 */
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs-extra";
import dotenv from "dotenv";
import botManager from "./botManager.js";
import {
  generateUUID,
  createBot,
  getBotByUUID,
  getBotByToken,
  updateBotStatus,
  deleteBot as deleteBotFromStorage,
  listAllBots
} from "./sessionManager.js";
import { isValidPhoneNumber, normalizePhoneNumber } from "./utils/validation.js";
import logger from "./utils/logger.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";
const PUBLIC_URL = process.env.PUBLIC_URL;
const DOMAIN = process.env.DOMAIN;

const normalizePublicUrl = (value) => {
  if (!value) return null;
  const v = String(value).trim().replace(/\/+$/, "");
  if (!v) return null;
  if (v.startsWith("http://") || v.startsWith("https://")) return v;
  return `https://${v}`;
};

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// Écouter les événements du BotManager
botManager.on("pairing-code", ({ uuid, pairingCode }) => {
  io.to(`pairing:${uuid}`).emit("pairing-code", { uuid, pairingCode });
});

botManager.on("pairing-error", ({ uuid, error }) => {
  io.to(`pairing:${uuid}`).emit("pairing-error", { uuid, error });
});

botManager.on("bot-connected", ({ uuid }) => {
  io.to(`pairing:${uuid}`).emit("pairing-success", { uuid });
  io.to(`bot:${uuid}`).emit("bot-status", { uuid, status: "connected" });
});

botManager.on("bot-disconnected", ({ uuid, reason }) => {
  io.to(`bot:${uuid}`).emit("bot-status", { uuid, status: "disconnected", reason });
});

botManager.on("bot-error", ({ uuid, error }) => {
  io.to(`pairing:${uuid}`).emit("pairing-error", { uuid, error });
  io.to(`bot:${uuid}`).emit("bot-error", { uuid, error });
});

// Routes API

// Page d'accueil (appairage)
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

// Healthcheck (monitoring / scalabilité)
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    ...botManager.getRuntimeStats()
  });
});

// Démarrer le processus d'appairage
app.post("/api/pairing/start", async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: "Numéro WhatsApp requis" });
    }

    if (!isValidPhoneNumber(phoneNumber)) {
      return res.status(400).json({ error: "Numéro WhatsApp invalide" });
    }

    const normalizedNumber = normalizePhoneNumber(phoneNumber);

    // Vérifier si un bot existe déjà pour ce numéro
    const allBots = await listAllBots();
    const existingBot = allBots.find(bot => bot.phoneNumber === normalizedNumber);
    
    if (existingBot && existingBot.status === "connected") {
      return res.status(400).json({ 
        error: "Un bot est déjà connecté pour ce numéro",
        token: existingBot.token
      });
    }

    // Générer un UUID unique
    const uuid = generateUUID();

    // Créer le bot dans le registre
    const token = await createBot(uuid, normalizedNumber);

    // Créer l'instance dans le BotManager
    await botManager.createBot(uuid, normalizedNumber);

    // Démarrer le bot (génère le pairing code)
    const pairingCode = await botManager.startBot(uuid);

    res.json({
      success: true,
      uuid,
      token,
      pairingCode,
      message: "Processus d'appairage démarré"
    });
  } catch (error) {
    logger.error(`Erreur démarrage appairage: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Statut d'appairage
app.get("/api/pairing/status/:uuid", async (req, res) => {
  try {
    const { uuid } = req.params;
    const bot = await getBotByUUID(uuid);
    
    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    const botStatus = botManager.getBotStatus(uuid);
    
    res.json({
      uuid,
      status: bot?.status || botStatus?.status || "unknown",
      phoneNumber: bot.phoneNumber
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dashboard utilisateur
app.get("/dashboard/:token", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "dashboard.html"));
});

// API Bot - Démarrer
app.post("/api/bot/:token/start", async (req, res) => {
  try {
    const { token } = req.params;
    const bot = await getBotByToken(token);

    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    await botManager.startBot(bot.uuid);
    res.json({ success: true, message: "Bot démarré" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Bot - Arrêter
app.post("/api/bot/:token/stop", async (req, res) => {
  try {
    const { token } = req.params;
    const bot = await getBotByToken(token);

    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    await botManager.stopBot(bot.uuid);
    res.json({ success: true, message: "Bot arrêté" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Bot - Redémarrer
app.post("/api/bot/:token/restart", async (req, res) => {
  try {
    const { token } = req.params;
    const bot = await getBotByToken(token);

    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    await botManager.restartBot(bot.uuid);
    res.json({ success: true, message: "Bot redémarré" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Bot - Supprimer (tout ce qui est lié à ce numéro : session, stockage, instance)
app.delete("/api/bot/:token", async (req, res) => {
  try {
    const { token } = req.params;
    const bot = await getBotByToken(token);

    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    const uuid = bot.uuid;
    const sessionPath = path.join(__dirname, "..", bot.sessionPath || `sessions/bot_${uuid}`);

    try {
      await botManager.deleteBot(uuid);
    } catch (e) {
      logger.warn(`deleteBot(${uuid}): ${e.message}`);
      try {
        await fs.remove(sessionPath);
        logger.info(`Dossier session supprimé: ${sessionPath}`);
      } catch (rmErr) {
        logger.warn(`Suppression dossier session: ${rmErr.message}`);
      }
    }

    await deleteBotFromStorage(uuid);
    res.json({ success: true, message: "Bot et toutes les données liées à ce numéro ont été supprimés." });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Bot - Statut
app.get("/api/bot/:token/status", async (req, res) => {
  try {
    const { token } = req.params;
    const bot = await getBotByToken(token);

    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    const botStatus = botManager.getBotStatus(bot.uuid);
    res.json({
      ...bot,
      socketStatus: botStatus?.status || "unknown"
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dashboard Admin
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "admin.html"));
});

// API Admin - Liste tous les bots
app.get("/api/admin/bots", async (req, res) => {
  try {
    const { password } = req.query;
    
    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Accès non autorisé" });
    }

    const bots = await listAllBots();
    const botsWithStatus = bots.map(bot => {
      const status = botManager.getBotStatus(bot.uuid);
      return {
        ...bot,
        socketStatus: status?.status || "unknown"
      };
    });

    res.json({ bots: botsWithStatus });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// API Admin - Actions sur un bot
app.post("/api/admin/bot/:uuid/:action", async (req, res) => {
  try {
    const { password } = req.body;
    const { uuid, action } = req.params;

    if (password !== ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Accès non autorisé" });
    }

    const bot = await getBotByUUID(uuid);
    if (!bot) {
      return res.status(404).json({ error: "Bot introuvable" });
    }

    switch (action) {
      case "start":
        await botManager.startBot(uuid);
        break;
      case "stop":
        await botManager.stopBot(uuid);
        break;
      case "restart":
        await botManager.restartBot(uuid);
        break;
      case "delete":
        await botManager.deleteBot(uuid);
        await deleteBotFromStorage(uuid);
        break;
      default:
        return res.status(400).json({ error: "Action invalide" });
    }

    res.json({ success: true, message: `Action ${action} exécutée` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// WebSocket - Gestion des connexions
io.on("connection", (socket) => {
  logger.info(`Client WebSocket connecté: ${socket.id}`);

  // Rejoindre une room pour le pairing
  socket.on("join-pairing", ({ uuid }) => {
    socket.join(`pairing:${uuid}`);
    logger.info(`Client ${socket.id} rejoint pairing:${uuid}`);
  });

  // Rejoindre une room pour un bot
  socket.on("join-bot", ({ uuid }) => {
    socket.join(`bot:${uuid}`);
    logger.info(`Client ${socket.id} rejoint bot:${uuid}`);
  });

  socket.on("disconnect", () => {
    logger.info(`Client WebSocket déconnecté: ${socket.id}`);
  });
});

// Route de fallback pour les tokens sans /dashboard/ (redirection automatique)
// DOIT être placée en dernier pour ne pas capturer les autres routes
app.get("/:token", async (req, res) => {
  const { token } = req.params;
  
  // Ignorer les routes connues
  if (['admin', 'api', 'dashboard', 'favicon.ico'].includes(token)) {
    return res.status(404).send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Page introuvable</title>
        <style>
          body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
          h1 { color: #333; }
          p { color: #666; }
          a { color: #667eea; text-decoration: none; }
        </style>
      </head>
      <body>
        <h1>404 - Page introuvable</h1>
        <p>La page demandée n'existe pas.</p>
        <p><a href="/">Retour à l'accueil</a></p>
      </body>
      </html>
    `);
  }
  
  // Vérifier si c'est un token valide (64 caractères hexadécimaux)
  if (token && token.length === 64 && /^[a-f0-9]+$/i.test(token)) {
    // Vérifier si le token existe dans le système
    try {
      const bot = await getBotByToken(token);
      if (bot) {
        // Rediriger vers le dashboard avec le bon format
        return res.redirect(`/dashboard/${token}`);
      }
    } catch (error) {
      // Token invalide, continuer vers 404
    }
  }
  
  // Si ce n'est pas un token valide, retourner 404
  const baseUrl = PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
  res.status(404).send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Page introuvable</title>
      <style>
        body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
        h1 { color: #333; }
        p { color: #666; }
        a { color: #667eea; text-decoration: none; }
      </style>
    </head>
    <body>
      <h1>404 - Page introuvable</h1>
      <p>La page demandée n'existe pas.</p>
      <p><a href="/">Retour à l'accueil</a></p>
      <p style="margin-top: 20px; font-size: 12px; color: #999;">
        Si vous essayez d'accéder à votre dashboard, utilisez :<br>
        <code>/dashboard/VOTRE_TOKEN</code><br><br>
        Ou accédez directement avec : <code>${baseUrl}/VOTRE_TOKEN</code>
      </p>
    </body>
    </html>
  `);
});

// Démarrer le serveur
httpServer.listen(PORT, HOST, async () => {
  const displayUrl =
    normalizePublicUrl(PUBLIC_URL) ||
    normalizePublicUrl(DOMAIN) ||
    `http://${HOST}:${PORT}`;

  logger.info(`╔══════════════════════════════════════╗`);
  logger.info(`║   SIGMA MDX DEPLOY - SERVEUR ACTIF   ║`);
  logger.info(`╠══════════════════════════════════════╣`);
  logger.info(`║  Port: ${PORT.toString().padEnd(28)}║`);
  logger.info(`║  URL: ${displayUrl.padEnd(32)}║`);
  logger.info(`╚══════════════════════════════════════╝`);
  
  // Reconnexion automatique des bots existants
  await reconnectExistingBots();
});

// Fonction pour reconnecter automatiquement les bots existants
async function reconnectExistingBots() {
  try {
    logger.info("🔄 Reconnexion automatique des bots existants...");
    const bots = await listAllBots();
    
    if (bots.length === 0) {
      logger.info("✅ Aucun bot à reconnecter");
      return;
    }
    
    logger.info(`📋 ${bots.length} bot(s) trouvé(s) pour reconnexion`);

    const concurrency = Math.max(1, parseInt(process.env.BOT_RECONNECT_CONCURRENCY || "5"));
    const delayMs = Math.max(0, parseInt(process.env.BOT_RECONNECT_DELAY_MS || "250"));

    let idx = 0;
    const worker = async () => {
      while (idx < bots.length) {
        const bot = bots[idx++];
        try {
          logger.info(`🔄 Reconnexion du bot ${bot.uuid} (${bot.phoneNumber})...`);

          await botManager.createBot(bot.uuid, bot.phoneNumber, false);
          await botManager.startBot(bot.uuid);

          logger.info(`✅ Bot ${bot.uuid} reconnecté avec succès`);
        } catch (error) {
          logger.error(`❌ Erreur reconnexion bot ${bot.uuid}: ${error.message}`);
          await updateBotStatus(bot.uuid, "error");
        }

        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, bots.length) }, () => worker());
    await Promise.all(workers);
    
    logger.info("🎉 Reconnexion automatique terminée");
    
  } catch (error) {
    logger.error("❌ Erreur lors de la reconnexion automatique:", error);
  }
}

// Gestion des erreurs
process.on("unhandledRejection", (error) => {
  logger.error("Unhandled rejection:", error);
  console.error("Unhandled rejection:", error);
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception:", error);
  console.error("Uncaught exception:", error);
  console.error(error.stack);
});
