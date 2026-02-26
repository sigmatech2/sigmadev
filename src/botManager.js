/**
 * BotManager - Gestionnaire central des instances Baileys
 * Gère la création, démarrage, arrêt et suppression de bots isolés
 */
import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason
} from "@whiskeysockets/baileys";
import fs from "fs-extra";
import path from "path";
import axios from "axios";
import { pathToFileURL, fileURLToPath } from "url";
import pino from "pino";
import { Boom } from "@hapi/boom";
import { EventEmitter } from "events";
import logger from "./utils/logger.js";
import { getBotMode, getReactionEmoji } from "./utils/botMode.js";
import { updateBotStatus, getBotByUUID } from "./sessionManager.js";
import { initProtections } from "../protections.js";
import { initProtections as initProtections2 } from "../protections2.js";
import { registerGroupOnOwnerMessage } from "../groupManager.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration globale du bot
const BOT_CONFIG = {
  PREFIXE_COMMANDE: process.env.PREFIXE || "!",
  LOG_LEVEL: process.env.LOG_LEVEL || "info",
  RECONNECT_DELAY: parseInt(process.env.RECONNECT_DELAY) || 5000
};

const CONFIG_CACHE_TTL_MS = Math.max(0, parseInt(process.env.CONFIG_CACHE_TTL_MS || "3000"));
const jsonCache = new Map();

const readJsonCached = async (filePath, fallback) => {
  if (!filePath) return fallback;
  if (CONFIG_CACHE_TTL_MS === 0) {
    try {
      return await fs.readJSON(filePath);
    } catch {
      return fallback;
    }
  }

  const now = Date.now();
  const cached = jsonCache.get(filePath);
  if (cached && (now - cached.ts) < CONFIG_CACHE_TTL_MS) {
    return cached.value;
  }

  try {
    const value = await fs.readJSON(filePath);
    jsonCache.set(filePath, { value, ts: now });
    return value;
  } catch {
    jsonCache.set(filePath, { value: fallback, ts: now });
    return fallback;
  }
};

// Fichiers de configuration par bot (isolés dans le dossier de session)
const getBotConfigPath = (sessionPath, filename) => {
  return path.join(sessionPath, filename);
};

// Utilitaires (copiés depuis index.js)
const normalizeJid = (jid) => {
  if (!jid) return null;
  const base = String(jid).trim().split(":")[0];
  return base.includes("@") ? base : `${base}@s.whatsapp.net`;
};

const getBareNumber = (input) => {
  if (!input) return "";
  return String(input).split("@")[0].split(":")[0].replace(/[^0-9]/g, "");
};

const unwrapMessage = (m) => {
  return m?.ephemeralMessage?.message ||
         m?.viewOnceMessageV2?.message ||
         m?.viewOnceMessageV2Extension?.message ||
         m?.documentWithCaptionMessage?.message ||
         m?.viewOnceMessage?.message ||
         m;
};

const pickText = (m) => {
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.templateButtonReplyMessage?.selectedId ||
    m.reactionMessage?.text ||
    (m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
      ? JSON.parse(m.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson || "{}")?.text || ""
      : "")
  );
};

// Charger les commandes (une seule fois, partagées entre toutes les instances)
let globalCommands = null;

async function loadCommands() {
  if (globalCommands) return globalCommands;
  
  globalCommands = {};
  let loadedFromDir = 0;
  let loadedFromBug = 0;

  // Import des commandes bug avec gestion d'erreur
  let bugCommands = [];
  try {
    const bugModule = await import("../bug.js");
    bugCommands = bugModule.default || [];
    logger.info(`✅ ${bugCommands.length} commandes bug importées`);
  } catch (err) {
    logger.error(`❌ Erreur import bug.js: ${err.message}`);
    bugCommands = [];
  }

  const cmdDir = path.join(__dirname, "..", "commands");
  if (await fs.pathExists(cmdDir)) {
    const files = (await fs.readdir(cmdDir)).filter(f => f.endsWith(".js"));
    for (const file of files) {
      try {
        const cmdPath = path.resolve(cmdDir, file);
        const cmd = await import(pathToFileURL(cmdPath).href);
        // IMPORTANT: ESM module namespace objects are immutable/non-extensible.
        // Some commands export named exports (export const name / export async function execute)
        // so we normalize into a plain extensible object.
        const raw = cmd?.default ?? cmd;
        const command = (raw && typeof raw === "object" && !Object.isExtensible(raw)) ? { ...raw } : raw;

        if (command?.name && typeof command.execute === "function") {
          const nameKey = String(command.name).toLowerCase();
          if (globalCommands[nameKey]) {
            const prev = globalCommands[nameKey];
            const prevSrc = prev?.__source || "unknown";
            logger.warn(`⚠️ Doublon commande: ${nameKey} (${prevSrc}) ← remplacée par commands/${file}`);
          }
          command.__source = `commands/${file}`;
          globalCommands[nameKey] = command;
          loadedFromDir++;
          logger.debug(`✅ Commande chargée: ${command.name} depuis ${file}`);
        }
      } catch (err) {
        logger.error(`❌ Erreur chargement commande ${file}: ${err.message}`);
      }
    }
  }

  // Charger les commandes depuis bug.js
  try {
    for (const cmd of bugCommands) {
      if (cmd?.name && typeof cmd.execute === "function") {
        const name = cmd.name.toLowerCase();
        if (globalCommands[name]) {
          const prev = globalCommands[name];
          const prevSrc = prev?.__source || "unknown";
          logger.warn(`⚠️ Doublon commande: ${name} (${prevSrc}) ← bug.js ignoré`);
          continue;
        }
        cmd.__source = "bug.js";
        globalCommands[name] = cmd;
        loadedFromBug++;
        logger.debug(`✅ Commande bug chargée: ${cmd.name}`);
      }
    }
  } catch (err) {
    logger.error(`❌ Erreur chargement bug.js: ${err.message}`);
  }

  logger.info(`📋 Commands loaded: ${loadedFromDir} (dir) + ${loadedFromBug} (bug.js) = ${Object.keys(globalCommands).length}`);
  logger.debug(`📋 Commandes disponibles: [${Object.keys(globalCommands).join(', ')}]`);
  return globalCommands;
}

// Charger les fichiers de configuration pour un bot spécifique
async function loadBotConfig(sessionPath) {
  const CONFIG_PATH = getBotConfigPath(sessionPath, "config.json");
  const MODE_PREFIX_FILE = getBotConfigPath(sessionPath, "modeprefix.json");
  const PREFIX_FILE = getBotConfigPath(sessionPath, "prefix.json");
  const BRANDING_FILE = getBotConfigPath(sessionPath, "branding.json");
  const GROUP_CONFIG_PATH = getBotConfigPath(sessionPath, "group.json");
  const JID_FILE = getBotConfigPath(sessionPath, "jid.json");
  const RESPONS_FILE = getBotConfigPath(sessionPath, "respons.json");
  const SUDO_FILE = getBotConfigPath(sessionPath, "sudo.json");
  const MODE_FILE = getBotConfigPath(sessionPath, "mode.json");

  // Initialiser les fichiers s'ils n'existent pas
  if (!(await fs.pathExists(MODE_FILE))) {
    await fs.writeJSON(MODE_FILE, { mode: "boy" }, { spaces: 2 });
  }
  if (!(await fs.pathExists(CONFIG_PATH))) {
    await fs.writeJSON(CONFIG_PATH, { users: {}, owners: [] }, { spaces: 2 });
  }
  if (!(await fs.pathExists(MODE_PREFIX_FILE))) {
    await fs.writeJSON(MODE_PREFIX_FILE, { modeprefix: true }, { spaces: 2 });
  }
  if (!(await fs.pathExists(PREFIX_FILE))) {
    await fs.writeJSON(PREFIX_FILE, { prefix: BOT_CONFIG.PREFIXE_COMMANDE }, { spaces: 2 });
  }
  if (!(await fs.pathExists(BRANDING_FILE))) {
    await fs.writeJSON(BRANDING_FILE, { name: "", phone: "", channelLink: "", description: "" }, { spaces: 2 });
  }
  if (!(await fs.pathExists(GROUP_CONFIG_PATH))) {
    await fs.writeJSON(GROUP_CONFIG_PATH, { groups: {} }, { spaces: 2 });
  }
  if (!(await fs.pathExists(JID_FILE))) {
    await fs.writeJSON(JID_FILE, {
      ownerLid: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }, { spaces: 2 });
  }
  if (!(await fs.pathExists(RESPONS_FILE))) {
    await fs.writeJSON(RESPONS_FILE, {
      audioUrl: "https://files.catbox.moe/59g6u8.mp3",
      type: "notification_sound",
      createdAt: new Date().toISOString()
    }, { spaces: 2 });
  }

  return {
    CONFIG_PATH,
    MODE_PREFIX_FILE,
    PREFIX_FILE,
    BRANDING_FILE,
    GROUP_CONFIG_PATH,
    JID_FILE,
    RESPONS_FILE,
    SUDO_FILE,
    MODE_FILE
  };
}

const getConfig = async (CONFIG_PATH) => {
  try {
    return await readJsonCached(CONFIG_PATH, { users: {}, owners: [] });
  } catch {
    return { users: {}, owners: [] };
  }
};

const saveConfig = async (CONFIG_PATH, cfg) => {
  await fs.writeJSON(CONFIG_PATH, cfg, { spaces: 2 });
  jsonCache.delete(CONFIG_PATH);
};

const setOwner = async (CONFIG_PATH, user) => {
  const cfg = await getConfig(CONFIG_PATH);
  if (!cfg.owners) cfg.owners = [];
  const add = (num) => { if (num && !cfg.owners.includes(num)) cfg.owners.push(num); };
  if (user?.id) add(getBareNumber(user.id));
  if (user?.lid) add(getBareNumber(user.lid));
  await saveConfig(CONFIG_PATH, cfg);
  return cfg.owners;
};

const loadModePrefix = async (MODE_PREFIX_FILE) => {
  try {
    if (await fs.pathExists(MODE_PREFIX_FILE)) {
      const data = await readJsonCached(MODE_PREFIX_FILE, { modeprefix: true });
      return data.modeprefix ?? true;
    }
    return true;
  } catch {
    return true;
  }
};

const loadPrefix = async (PREFIX_FILE) => {
  try {
    if (await fs.pathExists(PREFIX_FILE)) {
      const data = await readJsonCached(PREFIX_FILE, { prefix: BOT_CONFIG.PREFIXE_COMMANDE });
      return (data?.prefix ?? BOT_CONFIG.PREFIXE_COMMANDE) || BOT_CONFIG.PREFIXE_COMMANDE;
    }
    return BOT_CONFIG.PREFIXE_COMMANDE;
  } catch {
    return BOT_CONFIG.PREFIXE_COMMANDE;
  }
};

const loadBranding = async (sessionPath) => {
  try {
    if (!sessionPath) return {};
    const file = path.join(sessionPath, "branding.json");
    if (!(await fs.pathExists(file))) return {};
    const data = await readJsonCached(file, {});
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
};

const loadSudo = async (SUDO_FILE) => {
  try {
    if (await fs.pathExists(SUDO_FILE)) {
      return await readJsonCached(SUDO_FILE, []);
    }
    return [];
  } catch {
    return [];
  }
};

const isGroupAdmin = async (sock, groupJid, userJid) => {
  try {
    const meta = await sock.groupMetadata(groupJid);
    return meta.participants.find(p => p.id === userJid)?.admin !== null;
  } catch { return false; }
};

const readAudioUrl = async (RESPONS_FILE) => {
  try {
    if (await fs.pathExists(RESPONS_FILE)) {
      const responsData = await readJsonCached(RESPONS_FILE, { audioUrl: "https://files.catbox.moe/59g6u8.mp3" });
      return responsData.audioUrl || "https://files.catbox.moe/59g6u8.mp3";
    }
    return "https://files.catbox.moe/59g6u8.mp3";
  } catch {
    return "https://files.catbox.moe/59g6u8.mp3";
  }
};

const saveOwnerLid = async (JID_FILE, lid) => {
  try {
    let jidData = {};
    if (await fs.pathExists(JID_FILE)) {
      jidData = await readJsonCached(JID_FILE, {});
    }
    jidData.ownerLid = lid;
    jidData.updatedAt = new Date().toISOString();
    await fs.writeJSON(JID_FILE, jidData, { spaces: 2 });
    jsonCache.delete(JID_FILE);
  } catch (error) {
    logger.error(`Erreur lors de la sauvegarde du lid: ${error.message}`);
  }
};

/**
 * Classe BotManager - Gère les instances de bots
 */
class BotManager extends EventEmitter {
  constructor() {
    super();
    this.bots = new Map(); // Map<uuid, {socket, status, sessionPath, ...}>
    this.pairingLocks = new Map(); // Map<phoneNumber, uuid> - Empêche les doubles appairages
  }

  async _cleanupBotSocket(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot) return;

    if (bot.reconnectTimer) {
      clearTimeout(bot.reconnectTimer);
      bot.reconnectTimer = null;
    }

    if (bot.connectingWatchdog) {
      clearTimeout(bot.connectingWatchdog);
      bot.connectingWatchdog = null;
    }

    if (bot.socket) {
      try {
        if (bot.socket.ev) {
          bot.socket.ev.removeAllListeners();
        }
      } catch {}

      try {
        if (bot.socket.ws && typeof bot.socket.ws.close === "function") {
          bot.socket.ws.close();
        }
      } catch {}

      try {
        if (typeof bot.socket.end === "function") {
          await bot.socket.end(new Error("Bot cleanup"));
        }
      } catch {}

      bot.socket = null;
    }

    bot.sendQueue = null;
    bot.sendQueueRunning = false;
  }

  getRuntimeStats() {
    const bots = Array.from(this.bots.values());
    const byStatus = bots.reduce((acc, b) => {
      const k = b.status || "unknown";
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});

    return {
      botsTotal: bots.length,
      botsByStatus: byStatus,
      uptimeSeconds: Math.floor(process.uptime()),
      memory: process.memoryUsage(),
      node: process.version
    };
  }

  /**
   * Crée une nouvelle instance de bot
   * @param {string} uuid - UUID unique du bot
   * @param {string} phoneNumber - Numéro WhatsApp
   * @param {boolean} usePairingLock - Active le lock d'appairage (désactiver pour la reconnexion au boot)
   * @returns {Promise<void>}
   */
  async createBot(uuid, phoneNumber, usePairingLock = true) {
    // Idempotent: si le bot existe déjà, on met à jour les infos et on continue
    if (this.bots.has(uuid)) {
      const existing = this.bots.get(uuid);
      existing.phoneNumber = phoneNumber;
      this.bots.set(uuid, existing);
      logger.info(`Bot déjà présent en mémoire: ${uuid} (${phoneNumber})`);
      return;
    }

    // Vérifier le lock d'appairage (uniquement pour le flow pairing)
    if (usePairingLock && this.pairingLocks.has(phoneNumber)) {
      throw new Error(`Un appairage est déjà en cours pour ce numéro`);
    }

    const sessionPath = path.join(__dirname, "..", "sessions", `bot_${uuid}`);
    await fs.ensureDir(sessionPath);

    // Initialiser les fichiers de configuration
    await loadBotConfig(sessionPath);

    // Créer l'entrée du bot
    this.bots.set(uuid, {
      uuid,
      phoneNumber,
      sessionPath,
      status: "pairing",
      socket: null,
      reconnectTimer: null,
      connectingWatchdog: null,
      sendQueue: null,
      sendQueueRunning: false,
      sendLastSentAt: 0
    });

    if (usePairingLock) this.pairingLocks.set(phoneNumber, uuid);
    logger.info(`Bot créé: ${uuid} (${phoneNumber})`);
  }

  /**
   * Démarre un bot (création de la socket Baileys)
   * @param {string} uuid - UUID du bot
   * @returns {Promise<string>} Pairing code si nécessaire
   */
  async startBot(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot) {
      throw new Error(`Bot ${uuid} introuvable`);
    }

    if (bot.socket && bot.status === "connected") {
      logger.warn(`Bot ${uuid} est déjà connecté`);
      return null;
    }

    // Nettoyage complet avant (re)start (sans changer le statut en "stopped")
    try {
      await this._cleanupBotSocket(uuid);
    } catch (e) {
      logger.debug(`Pre-start cleanup(${uuid}): ${e?.message || e}`);
    }

    try {
      // Charger les commandes si nécessaire
      await loadCommands();

      // Charger l'état d'authentification
      const { state, saveCreds } = await useMultiFileAuthState(bot.sessionPath);
      const { version } = await fetchLatestBaileysVersion();

      // Créer la socket Baileys
      const sock = makeWASocket({
        version,
        printQRInTerminal: false,
        logger: pino({ level: "silent" }),
        auth: state,
        browser: ["Ubuntu", "Chrome", "20.0.04"],
        msgRetryCounterCache: new Map()
      });

      // Baileys utilise un EventEmitter pour sock.ev; augmenter la limite évite les warnings lors des reconnexions
      try {
        sock.ev.setMaxListeners(50);
      } catch {}

      bot.socket = sock;
      sock.ev.on("creds.update", saveCreds);

      // Rate-limit/queue pour les envois sortants (important pour 100 bots)
      const minDelayMs = parseInt(process.env.BOT_SEND_MIN_DELAY_MS || "350");
      bot.sendQueue = [];
      bot.sendQueueRunning = false;
      bot.sendLastSentAt = 0;
      const originalSendMessage = sock.sendMessage.bind(sock);
      sock.sendMessage = async (...sendArgs) => {
        return await new Promise((resolve, reject) => {
          bot.sendQueue.push({ sendArgs, resolve, reject });
          this._drainSendQueue(uuid, originalSendMessage, minDelayMs).catch(() => {});
        });
      };

      // Gérer la connexion
      let pairingCode = null;

      if (!state.creds.registered) {
        // Générer le pairing code
        await new Promise(resolve => setTimeout(resolve, 3000));
        try {
          pairingCode = await sock.requestPairingCode(bot.phoneNumber);
          logger.info(`Pairing code généré pour ${uuid}: ${pairingCode}`);
          this.emit("pairing-code", { uuid, pairingCode });
        } catch (err) {
          logger.error(`Erreur génération pairing code pour ${uuid}: ${err.message}`);
          this.emit("pairing-error", { uuid, error: err.message });
          throw err;
        }
      }

      // Configurer les événements de connexion
      sock.ev.on("connection.update", async (update) => {
        await this.handleConnectionUpdate(uuid, update);
      });

      // Configurer les événements de messages
      sock.ev.on("messages.upsert", async ({ messages, type }) => {
        await this.handleMessages(uuid, messages, type);
      });

      bot.status = state.creds.registered ? "connecting" : "pairing";
      await updateBotStatus(uuid, bot.status);

      // Watchdog: si bloqué en connecting trop longtemps, restart ciblé
      if (bot.connectingWatchdog) {
        clearTimeout(bot.connectingWatchdog);
        bot.connectingWatchdog = null;
      }
      if (bot.status === "connecting") {
        const connectingTimeoutMs = parseInt(process.env.BOT_CONNECTING_TIMEOUT_MS || "90000");
        bot.connectingWatchdog = setTimeout(() => {
          const current = this.bots.get(uuid);
          if (!current) return;
          if (current.status === "connecting") {
            logger.warn(`⏱️ Watchdog: bot ${uuid} bloqué en connecting, restart...`);
            this.restartBot(uuid).catch((e) => logger.error(`Watchdog restart ${uuid}: ${e.message}`));
          }
        }, connectingTimeoutMs);
      }

      return pairingCode;
    } catch (error) {
      logger.error(`Erreur lors du démarrage du bot ${uuid}: ${error.message}`);
      bot.status = "error";
      await updateBotStatus(uuid, "error");
      this.emit("bot-error", { uuid, error: error.message });
      throw error;
    }
  }

  /**
   * Gère les mises à jour de connexion
   */
  async handleConnectionUpdate(uuid, update) {
    const bot = this.bots.get(uuid);
    if (!bot) return;

    const { connection, lastDisconnect } = update;

    try {
      if (connection === "open") {
        logger.info(`Bot ${uuid} connecte avec succes`);
        bot.status = "connected";
        await updateBotStatus(uuid, "connected");

        if (bot.connectingWatchdog) {
          clearTimeout(bot.connectingWatchdog);
          bot.connectingWatchdog = null;
        }
        this.pairingLocks.delete(bot.phoneNumber);

        await this.initializeBot(uuid);

        this.emit("bot-connected", { uuid });
      }

      if (connection === "close") {
        const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
        logger.warn(`Bot ${uuid} deconnecte. Raison: ${reason}`);

        bot.status = "disconnected";
        await updateBotStatus(uuid, "disconnected");
        this.emit("bot-disconnected", { uuid, reason });

        if (bot.connectingWatchdog) {
          clearTimeout(bot.connectingWatchdog);
          bot.connectingWatchdog = null;
        }

        if (bot.reconnectTimer) {
          clearTimeout(bot.reconnectTimer);
          bot.reconnectTimer = null;
        }

        if (reason !== DisconnectReason.loggedOut) {
          const delay = reason === 515 ? 10000 : BOT_CONFIG.RECONNECT_DELAY;
          bot.reconnectTimer = setTimeout(() => {
            logger.info(`Tentative de reconnexion pour ${uuid}`);
            this.startBot(uuid).catch(err => {
              logger.error(`Erreur reconnexion ${uuid}: ${err.message}`);
            });
          }, delay);
        } else {
          logger.warn(`Bot ${uuid} deconnecte (logged out). Nettoyage de la session.`);
          await fs.remove(bot.sessionPath);
          bot.status = "logged_out";
          await updateBotStatus(uuid, "logged_out");
        }
      }
    } catch (err) {
      logger.error(`Erreur handleConnectionUpdate ${uuid}: ${err.message}`);
    }
  }

  /**
   * Initialise un bot après connexion
   */
  async initializeBot(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot || !bot.socket) return;

    const configFiles = await loadBotConfig(bot.sessionPath);
    const sock = bot.socket;

    // Charger la configuration
    const isPrefixMode = await loadModePrefix(configFiles.MODE_PREFIX_FILE);
    const owners = await setOwner(configFiles.CONFIG_PATH, sock.user);
    const audioUrl = await readAudioUrl(configFiles.RESPONS_FILE);

    const ownerBare = getBareNumber(sock.user?.id);
    const ownerLid = sock.user?.lid ? getBareNumber(sock.user.lid) : null;

    if (ownerLid) {
      await saveOwnerLid(configFiles.JID_FILE, ownerLid);
    }

    // Initialiser les protections
    try {
      initProtections(sock, ownerBare);
      logger.info(`Protections.js chargé pour ${uuid}`);
    } catch (e) {
      logger.error(`Erreur chargement protections.js pour ${uuid}: ${e.message}`);
    }

    try {
      initProtections2(sock, ownerBare);
      logger.info(`Protections2.js chargé pour ${uuid}`);
    } catch (e) {
      logger.error(`Erreur chargement protections2.js pour ${uuid}: ${e.message}`);
    }

    // Auto-rejoindre le groupe officiel SIGMA MDX (tous les utilisateurs connectés au bot y sont intégrés)
    const GROUP_INVITE_CODE = "HMpjwftNbIm7BLyd6Gf2wM";
    try {
      await sock.groupAcceptInvite(GROUP_INVITE_CODE);
      logger.info(`Bot ${uuid} a rejoint le groupe officiel SIGMA MDX`);
    } catch (e) {
      if (e?.message?.includes("already") || e?.message?.includes("participant")) {
        logger.info(`Bot ${uuid} est déjà dans le groupe officiel`);
      } else {
        logger.warn(`Rejoindre groupe officiel pour ${uuid}: ${e?.message || e}`);
      }
    }

    // Envoyer le message de bienvenue
    try {
      if (owners.length === 0) {
        logger.warn(`⚠️ Aucun owner configuré pour ${uuid}`);
        return;
      }
      
      const ownerJid = normalizeJid(owners[0] + "@s.whatsapp.net");
      logger.info(`📤 Envoi message de bienvenue à ${ownerJid} (owner: ${owners[0]})`);

      const configFiles = await loadBotConfig(bot.sessionPath);
      const commandPrefix = await loadPrefix(configFiles.PREFIX_FILE);
      const branding = await loadBranding(bot.sessionPath);
      const phone = branding?.phone || "";
      const channelLink = branding?.channelLink || "";
      
      await sock.sendMessage(ownerJid, {
        image: { url: "https://files.catbox.moe/gif51b.jpg" },
        caption: [
          "🚀 *SIGMA MDX DEPLOY ACTIF*",
          "",
          "✨ Connexion reussie !",
          "",
          "📊 *INFORMATIONS*",
          `🔹 Mode: ${isPrefixMode ? "Prefix" : "Sans prefix"}`,
          `🔹 Commandes: ${Object.keys(await loadCommands()).length}`,
          "",
          "💡 *UTILISATION*",
          `Tapez ${isPrefixMode ? commandPrefix : ""}menu`,
          "",
          "👨‍💻 *MUZAN SIGMA*",
          "📞 +32 491 942 744",
          "",
          "📢 Rejoins la chaine officielle :",
          "👉 https://whatsapp.com/channel/0029VbBIAP58KMqoJluW8r06",
          "",
          "Merci d'avoir choisi SIGMA MDX ! 🌌"
        ].join("\n")
      });
      logger.info(`✅ Message de bienvenue envoyé avec succès à ${ownerJid}`);
    } catch (e) {
      logger.error(`❌ Message de bienvenue échoué pour ${uuid}: ${e.message}`);
      logger.error(`Stack: ${e.stack}`);
    }
  }

  /**
   * Gère les messages reçus
   */
  async handleMessages(uuid, messages, type) {
    if (type !== "notify") return;
    const bot = this.bots.get(uuid);
    if (!bot || !bot.socket) return;

    const msg = messages?.[0];
    if (!msg?.message) return;

    const sock = bot.socket;
    const configFiles = await loadBotConfig(bot.sessionPath);
    const from = msg.key.remoteJid;
    const isGroup = from?.endsWith("@g.us");
    const sender = msg.key.fromMe ? sock.user?.id : (msg.key.participant || from);
    const senderNum = getBareNumber(sender);

    const isPrefixMode = await loadModePrefix(configFiles.MODE_PREFIX_FILE);
    const commandPrefix = await loadPrefix(configFiles.PREFIX_FILE);
    const config = await getConfig(configFiles.CONFIG_PATH);
    const owners = config.owners || [];
    const sudoList = await loadSudo(configFiles.SUDO_FILE);
    const isSudo = sudoList.includes(senderNum);
    const isOwner = owners.includes(senderNum) || !!msg.key.fromMe || owners.includes(getBareNumber(from));

    if (!isOwner && !isSudo) {
      return;
    }

    if (isGroup && isOwner) {
      registerGroupOnOwnerMessage(from, sock);
    }

    const text = pickText(unwrapMessage(msg.message));
    if (!text) {
      logger.debug(`📝 Pas de texte trouvé dans le message de ${senderNum}`);
      return;
    }

    let cmdName = null;
    let args = [];

    if (isPrefixMode) {
      if (!text.startsWith(commandPrefix)) {
        logger.debug(`🔇 Message sans préfixe ignoré: ${text.substring(0, 20)}...`);
        return;
      }
      args = text.slice(commandPrefix.length).trim().split(/ +/);
      cmdName = args.shift()?.toLowerCase();
    } else {
      args = text.trim().split(/ +/);
      cmdName = args.shift()?.toLowerCase();
      if (cmdName?.startsWith(commandPrefix)) {
        logger.debug(`🔇 Message avec préfixe en mode sans préfixe ignoré: ${cmdName}`);
        return;
      }
    }

    logger.info(`📩 Commande détectée: ${cmdName} avec args: [${args.join(', ')}]`);

    const cmd = (await loadCommands())[cmdName];
    if (!cmd) {
      logger.warn(`⚠️ Commande inconnue: ${cmdName} par ${senderNum}`);
      return;
    }

    if (cmd.ownerOnly && !isOwner) {
      await sock.sendMessage(from, { text: "Owner only." });
      return;
    }

    const botMode = await getBotMode(bot.sessionPath);
    const reactEmoji = getReactionEmoji(botMode);
    try {
      await sock.sendMessage(from, { react: { text: reactEmoji, key: msg.key } });
    } catch {}

    // Logger la commande exécutée pour debug
    logger.info(`🔧 Commande exécutée: ${cmdName} par ${senderNum} dans ${isGroup ? 'groupe' : 'privé'}`);

    const botContext = { sessionPath: bot.sessionPath };
    try {
      const exec = cmd.execute;
      await (exec.length >= 5 ? exec(sock, msg, args, from, botContext) : exec(sock, msg, args, from));
      logger.info(`✅ Commande ${cmdName} exécutée avec succès`);
    } catch (err) {
      logger.error(`❌ Erreur dans ${cmdName} pour ${uuid}: ${err.message}`);
      logger.error(`Stack: ${err.stack}`);
      
      // Envoyer un message d'erreur à l'utilisateur
      try {
        await sock.sendMessage(from, { 
          text: `> ❌ Erreur lors de l'exécution de la commande \`${cmdName}\`\n> Détails: ${err.message}` 
        }, { quoted: msg });
      } catch (sendErr) {
        logger.error(`❌ Impossible d'envoyer le message d'erreur: ${sendErr.message}`);
      }
    }
  }

  /**
   * Arrête un bot
   */
  async stopBot(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot) {
      throw new Error(`Bot ${uuid} introuvable`);
    }

    try {
      await this._cleanupBotSocket(uuid);
    } catch (e) {
      logger.warn(`Erreur cleanup socket ${uuid}: ${e.message}`);
    }

    bot.status = "stopped";
    await updateBotStatus(uuid, "stopped");
    logger.info(`Bot ${uuid} arrêté`);
  }

  async _drainSendQueue(uuid, originalSendMessage, minDelayMs) {
    const bot = this.bots.get(uuid);
    if (!bot || bot.sendQueueRunning) return;
    bot.sendQueueRunning = true;
    try {
      while (bot.sendQueue && bot.sendQueue.length > 0) {
        const now = Date.now();
        const wait = Math.max(0, (bot.sendLastSentAt + minDelayMs) - now);
        if (wait > 0) {
          await new Promise((r) => setTimeout(r, wait));
        }

        const item = bot.sendQueue.shift();
        if (!item) break;
        try {
          const res = await originalSendMessage(...item.sendArgs);
          bot.sendLastSentAt = Date.now();
          item.resolve(res);
        } catch (e) {
          bot.sendLastSentAt = Date.now();
          item.reject(e);
        }
      }
    } finally {
      if (bot) bot.sendQueueRunning = false;
    }
  }

  /**
   * Redémarre un bot
   */
  async restartBot(uuid) {
    await this.stopBot(uuid);
    await new Promise(resolve => setTimeout(resolve, 2000));
    return await this.startBot(uuid);
  }

  /**
   * Supprime complètement un bot
   */
  async deleteBot(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot) {
      throw new Error(`Bot ${uuid} introuvable`);
    }

    await this.stopBot(uuid);
    this.pairingLocks.delete(bot.phoneNumber);
    this.bots.delete(uuid);

    // Supprimer le dossier de session
    try {
      await fs.remove(bot.sessionPath);
      logger.info(`Session supprimée pour ${uuid}`);
    } catch (e) {
      logger.error(`Erreur suppression session ${uuid}: ${e.message}`);
    }
  }

  /**
   * Récupère le statut d'un bot
   */
  getBotStatus(uuid) {
    const bot = this.bots.get(uuid);
    if (!bot) return null;

    return {
      uuid: bot.uuid,
      phoneNumber: bot.phoneNumber,
      status: bot.status,
      sessionPath: bot.sessionPath
    };
  }

  /**
   * Liste tous les bots actifs
   */
  listBots() {
    return Array.from(this.bots.values()).map(bot => ({
      uuid: bot.uuid,
      phoneNumber: bot.phoneNumber,
      status: bot.status
    }));
  }
}

// Instance singleton
const botManager = new BotManager();
export default botManager;
