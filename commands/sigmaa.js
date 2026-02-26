import fs from "fs";
import path from "path";
import { getGroupProtections, setGroupProtection } from "../groupManager.js";
import { loadSudo } from "../index.js";

const GROUP_FILE = path.resolve("./group.json");

export const name = "sigmavoice";

export async function execute(sock, msg, args, from) {
  try {
    // V�rifie que c'est dans un groupe
    if (!from.endsWith("@g.us")) {
      await sock.sendMessage(from, { 
        text: "> SIGMA MDX DEPLOY : Cette commande est r�serv�e aux groupes uniquement." 
      }, { quoted: msg });
      return;
    }

    const sender = msg.key.participant || from;
    const senderNum = sender.split("@")[0].replace(/[^0-9]/g, "");

    // R�cup�ration des owners et sudo
    const owners = (global.owners || []).map(n => n.replace(/[^0-9]/g, ""));
    const sudoList = loadSudo().map(n => n.replace(/[^0-9]/g, ""));

    const isOwner = owners.includes(senderNum);
    const isSudo = sudoList.includes(senderNum);
    const isAdmin = await isGroupAdmin(sock, from, sender);

    // V�rification des permissions
    if (!isOwner && !isSudo && !isAdmin) {
      await sock.sendMessage(from, { 
        text: "> SIGMA MDX DEPLOY : Acc�s refus�.\nSeuls les admins, owners ou sudo peuvent utiliser cette commande." 
      }, { quoted: msg });
      return;
    }

    const arg = args[0]?.toLowerCase();

    // Affichage de l'�tat actuel si pas d'argument ou argument invalide
    if (!arg || !["on", "off"].includes(arg)) {
      const current = getGroupProtections(from).sigmaVoice ? "activ�" : "d�sactiv�";
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY : 🎨 Mode SIGMA VOICE (IA Vocale Auto)\n\n�tat actuel : *${current}*\n\nUtilisation :\n\`!sigmavoice on\` ? Activer les r�ponses vocales automatiques\n\`!sigmavoice off\` ? D�sactiver`
      }, { quoted: msg });
      return;
    }

    // Activation / D�sactivation
    const newState = arg === "on";
    setGroupProtection(from, "sigmaVoice", newState);

    await sock.sendMessage(from, { 
      text: `> SIGMA MDX DEPLOY : 🎨 SIGMA VOICE (IA Vocale) a �t� *${newState ? "activ�" : "d�sactiv�"}* dans ce groupe.`
    }, { quoted: msg });

  } catch (err) {
    console.error("Erreur commande sigmavoice :", err);
    await sock.sendMessage(from, { 
      text: "> SIGMA MDX DEPLOY : ?? Une erreur est survenue lors du traitement de la commande." 
    }, { quoted: msg });
  }
}

// Fonction pour v�rifier si l'utilisateur est admin du groupe
async function isGroupAdmin(sock, groupJid, userJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    return metadata.participants.some(p => p.id === userJid && p.admin);
  } catch {
    return false;
  }
}