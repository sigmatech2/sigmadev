/**
 * Gestionnaire de sessions et tokens
 * Gère le stockage JSON des métadonnées des bots
 */
import fs from "fs-extra";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";
import logger from "./utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STORAGE_DIR = path.join(__dirname, "..", "storage");
const BOTS_FILE = path.join(STORAGE_DIR, "bots.json");
const TOKENS_FILE = path.join(STORAGE_DIR, "tokens.json");

// Initialiser les fichiers de stockage
async function initStorage() {
  await fs.ensureDir(STORAGE_DIR);
  
  if (!(await fs.pathExists(BOTS_FILE))) {
    await fs.writeJSON(BOTS_FILE, {}, { spaces: 2 });
  }
  
  if (!(await fs.pathExists(TOKENS_FILE))) {
    await fs.writeJSON(TOKENS_FILE, {}, { spaces: 2 });
  }
}

// Initialiser au chargement du module
await initStorage();

/**
 * Génère un UUID unique
 * @returns {string} UUID
 */
export function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Génère un token sécurisé
 * @returns {string} Token hexadécimal de 64 caractères
 */
export function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Charge tous les bots depuis le stockage
 * @returns {Promise<Object>} Objet avec UUID comme clés
 */
export async function loadBots() {
  try {
    const data = await fs.readJSON(BOTS_FILE);
    return data || {};
  } catch (error) {
    logger.error(`Erreur lors du chargement des bots: ${error.message}`);
    return {};
  }
}

/**
 * Charge le mapping des tokens
 * @returns {Promise<Object>} Objet avec token comme clés, UUID comme valeurs
 */
export async function loadTokens() {
  try {
    const data = await fs.readJSON(TOKENS_FILE);
    return data || {};
  } catch (error) {
    logger.error(`Erreur lors du chargement des tokens: ${error.message}`);
    return {};
  }
}

/**
 * Sauvegarde tous les bots
 * @param {Object} bots - Objet avec UUID comme clés
 */
export async function saveBots(bots) {
  try {
    await fs.writeJSON(BOTS_FILE, bots, { spaces: 2 });
  } catch (error) {
    logger.error(`Erreur lors de la sauvegarde des bots: ${error.message}`);
    throw error;
  }
}

/**
 * Sauvegarde le mapping des tokens
 * @param {Object} tokens - Objet avec token comme clés, UUID comme valeurs
 */
export async function saveTokens(tokens) {
  try {
    await fs.writeJSON(TOKENS_FILE, tokens, { spaces: 2 });
  } catch (error) {
    logger.error(`Erreur lors de la sauvegarde des tokens: ${error.message}`);
    throw error;
  }
}

/**
 * Crée un nouveau bot dans le registre
 * @param {string} uuid - UUID du bot
 * @param {string} phoneNumber - Numéro WhatsApp
 * @returns {Promise<string>} Token généré
 */
export async function createBot(uuid, phoneNumber) {
  const bots = await loadBots();
  const tokens = await loadTokens();
  
  // Générer un token unique
  let token = generateToken();
  while (tokens[token]) {
    token = generateToken();
  }
  
  // Créer l'entrée du bot
  const botData = {
    uuid,
    phoneNumber,
    token,
    status: "pairing",
    createdAt: new Date().toISOString(),
    lastConnected: null,
    sessionPath: `./sessions/bot_${uuid}`
  };
  
  bots[uuid] = botData;
  tokens[token] = uuid;
  
  await saveBots(bots);
  await saveTokens(tokens);
  
  logger.info(`Bot créé: ${uuid} (${phoneNumber})`);
  return token;
}

/**
 * Met à jour le statut d'un bot
 * @param {string} uuid - UUID du bot
 * @param {string} status - Nouveau statut
 */
export async function updateBotStatus(uuid, status) {
  const bots = await loadBots();
  
  if (!bots[uuid]) {
    throw new Error(`Bot ${uuid} introuvable`);
  }
  
  bots[uuid].status = status;
  if (status === "connected") {
    bots[uuid].lastConnected = new Date().toISOString();
  }
  
  await saveBots(bots);
  logger.info(`Statut mis à jour: ${uuid} -> ${status}`);
}

/**
 * Récupère les informations d'un bot par UUID
 * @param {string} uuid - UUID du bot
 * @returns {Promise<Object|null>} Données du bot ou null
 */
export async function getBotByUUID(uuid) {
  const bots = await loadBots();
  return bots[uuid] || null;
}

/**
 * Récupère les informations d'un bot par token
 * @param {string} token - Token du bot
 * @returns {Promise<Object|null>} Données du bot ou null
 */
export async function getBotByToken(token) {
  const tokens = await loadTokens();
  const uuid = tokens[token];
  
  if (!uuid) return null;
  
  return await getBotByUUID(uuid);
}

/**
 * Supprime un bot du registre
 * @param {string} uuid - UUID du bot
 */
export async function deleteBot(uuid) {
  const bots = await loadBots();
  const tokens = await loadTokens();
  
  if (!bots[uuid]) {
    throw new Error(`Bot ${uuid} introuvable`);
  }
  
  const token = bots[uuid].token;
  
  // Supprimer le bot et le token
  delete bots[uuid];
  delete tokens[token];
  
  await saveBots(bots);
  await saveTokens(tokens);
  
  logger.info(`Bot supprimé du registre: ${uuid}`);
}

/**
 * Liste tous les bots
 * @returns {Promise<Array>} Liste de tous les bots
 */
export async function listAllBots() {
  const bots = await loadBots();
  return Object.values(bots);
}
