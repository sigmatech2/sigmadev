// =================== COMMANDE AUTO-SIGMA-CHAT ===================
// Fichier : commandes/autosigmachat.js

import fs from "fs";
import path from "path";
import { getGroupProtections, setGroupProtection } from "../groupManager.js";
import { loadSudo } from "../index.js";

const GROUP_FILE = path.resolve("./group.json");

export const name = "sigmachat";
export const aliases = ["akc", "autosigma", "autoai"];

export async function execute(sock, msg, args, from) {
  try {
    if (!from.endsWith("@g.us")) {
      await sock.sendMessage(from, { text: "? Cette commande est r�serv�e aux groupes." }, { quoted: msg });
      return;
    }

    const sender = msg.key.participant || from;
    const senderNum = sender.split("@")[0].replace(/[^0-9]/g, "");

    const owners = (global.owners || []).map(n => n.replace(/[^0-9]/g, ""));
    const sudoList = loadSudo().map(n => n.replace(/[^0-9]/g, ""));
    const isOwner = owners.includes(senderNum);
    const isSudo = sudoList.includes(senderNum);
    const isAdmin = await isGroupAdmin(sock, from, sender);

    if (!isOwner && !isSudo && !isAdmin) {
      await sock.sendMessage(from, { text: "? Acc�s refus�. Admin, owner ou sudo requis." }, { quoted: msg });
      return;
    }

    const arg = args[0]?.toLowerCase();
    if (!arg || !["on", "off", "�tat", "status"].includes(arg)) {
      const current = getGroupProtections(from).autoSigmaChat ? "✅ Activ�" : "⚡ D�sactiv�";
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Auto-Sigma-Chat\n\n?? �tat : ${current}\n\nUtilisation : \`!sigmachat on\` ou \`!sigmachat off\`\n?? Alias: !akc, !autosigma, !autoai`
      }, { quoted: msg });
      return;
    }

    if (arg === "on" || arg === "off") {
      const newState = arg === "on";
      setGroupProtection(from, "autoSigmaChat", newState);

      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Auto-Sigma-Chat ${newState ? "✅ activ�" : "⚡ d�sactiv�"} dans ce groupe.\n\n${newState ? "Le bot r�pondra automatiquement � tous les messages." : "Le bot ne r�pondra plus automatiquement."}`
      }, { quoted: msg });
    } else if (arg === "�tat" || arg === "status") {
      const currentStatus = getGroupProtections(from).autoSigmaChat ? "✅ Activ�" : "⚡ D�sactiv�";
      const configInfo = `� Cooldown : 5 secondes\n� Longueur min : 3 caract�res\n� Ignore les commandes\n� API : Gemini`;
      
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY - Auto-Sigma-Chat\n\n?? �tat : ${currentStatus}\n\n?? Configuration :\n${configInfo}\n\n?? Usage : !sigmachat on/off`
      }, { quoted: msg });
    }

  } catch (err) {
    console.error("? Erreur sigmachat:", err);
    await sock.sendMessage(from, { text: "? Une erreur est survenue." }, { quoted: msg });
  }
}

async function isGroupAdmin(sock, groupJid, userJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    return metadata.participants.some(p => p.id === userJid && p.admin);
  } catch {
    return false;
  }
}