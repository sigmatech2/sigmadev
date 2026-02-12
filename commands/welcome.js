import fs from "fs";

import path from "path";

import { getGroupProtections, setGroupProtection } from "../groupManager.js";

import { loadSudo } from "../index.js";

const GROUP_FILE = path.resolve("./group.json");

export const name = "welcome";

export async function execute(sock, msg, args, from) {

  try {

    // === GROUPE UNIQUEMENT ===

    if (!from.endsWith("@g.us")) {

      await sock.sendMessage(from, { text: "> SIGMA MDX DEPLOY: Cette commande est réservée aux groupes." }, { quoted: msg });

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

    const isAdmin = await isGroupAdmin(sock, from, sender);

    if (!isOwner && !isSudo && !isAdmin) {

      await sock.sendMessage(from, { text: "> SIGMA MDX DEPLOY: Accès refusé. Admin, owner ou sudo requis." }, { quoted: msg });

      return;

    }

    // === ARGUMENT ===

    const arg = args[0]?.toLowerCase();

    if (!arg || !["on", "off"].includes(arg)) {

      const current = getGroupProtections(from).welcome ? "activé" : "désactivé";

      await sock.sendMessage(from, { 

        text: `> SIGMA MDX DEPLOY: Welcome Message\n\nÉtat : ${current}\n\nUtilisation : \`!welcome on\` ou \`!welcome off\``

      }, { quoted: msg });

      return;

    }

    // === MISE À JOUR ===

    const newState = arg === "on";

    setGroupProtection(from, "welcome", newState);

    await sock.sendMessage(from, { 

      text: `> SIGMA MDX DEPLOY: Welcome Message ${newState ? "activé" : "désactivé"} dans ce groupe.`

    }, { quoted: msg });

  } catch (err) {

    console.error("Erreur welcome:", err);

    await sock.sendMessage(from, { text: "Une erreur est survenue." }, { quoted: msg });

  }

}

// === Utilitaire isGroupAdmin ===

async function isGroupAdmin(sock, groupJid, userJid) {

  try {

    const metadata = await sock.groupMetadata(groupJid);

    return metadata.participants.some(p => p.id === userJid && p.admin);

  } catch {

    return false;

  }

}