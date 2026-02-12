// commands/antimessage.js
import fs from "fs";
import path from "path";
import { getGroupProtections, setGroupProtection } from "../groupManager.js";
import { loadSudo } from "../index.js"; // Import direct

const GROUP_FILE = path.resolve("./group.json");

export const name = "antimessage";

export async function execute(sock, msg, args, from) {
  try {
    // === GROUPE UNIQUEMENT ===
    if (!from.endsWith("@g.us")) {
      await sock.sendMessage(from, { text: "Cette commande est réservée aux groupes." }, { quoted: msg });
      return;
    }

    // === RÉCUPÉRER L'EXPÉDITEUR ===
    const sender = msg.key.participant || from;
    const senderNum = sender.split("@")[0].replace(/[^0-9]/g, "");

    // === VÉRIFICATION DES DROITS ===
    const owners = (global.owners || []).map(n => n.replace(/[^0-9]/g, ""));
    const sudoList = loadSudo().map(n => n.replace(/[^0-9]/g, ""));

    const isOwner = owners.includes(senderNum);
    const isSudo = sudoList.includes(senderNum);
    const isAdmin = await isGroupAdmin(sock, from, sender); // Assure-toi que cette fonction existe

    if (!isOwner && !isSudo && !isAdmin) {
      await sock.sendMessage(from, { text: "Accès refusé. Admin, owner ou sudo requis." }, { quoted: msg });
      return;
    }

    // === ARGUMENT ===
    const arg = args[0]?.toLowerCase();

    if (!arg || !["on", "off"].includes(arg)) {
      const current = getGroupProtections(from).antiMessage ? "activé" : "désactivé";
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Anti-Message\n\nÉtat : ${current}\n\nUtilisation : \`!antimessage on\` ou \`!antimessage off\``
      }, { quoted: msg });
      return;
    }

    // === MISE À JOUR ===
    const newState = arg === "on";
    setGroupProtection(from, "antiMessage", newState);

    await sock.sendMessage(from, { 
      text: `> SIGMA MDX DEPLOY:Anti-Message ${newState ? "activé" : "désactivé"} dans ce groupe.*`
    }, { quoted: msg });

  } catch (err) {
    console.error("Erreur antimessage:", err);
    await sock.sendMessage(from, { text: "Une erreur est survenue." }, { quoted: msg });
  }
}

// === Utilitaire isGroupAdmin (si pas déjà dans index.js) ===
async function isGroupAdmin(sock, groupJid, userJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    return metadata.participants.some(p => p.id === userJid && p.admin);
  } catch {
    return false;
  }
}