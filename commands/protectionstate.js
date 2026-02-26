import { getGroupProtections } from "../groupManager.js";
import { loadSudo } from "../index.js";

export const name = "protectionstate";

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

    // Permission : admin, owner ou sudo requis
    if (!isOwner && !isSudo && !isAdmin) {
      await sock.sendMessage(from, { 
        text: "> SIGMA MDX DEPLOY : Acc�s refus�.\nSeuls les admins, owners ou sudo peuvent voir l'�tat des protections." 
      }, { quoted: msg });
      return;
    }

    // R�cup�ration des protections du groupe
    const protections = getGroupProtections(from);

    // Liste des protections � afficher (ajoute ou retire selon tes besoins)
    const protectionList = [
      { key: "antiMessage",   label: "⚡ Anti-Message (texte)",        emoji: protections.antiMessage ? "?" : "?" },
      { key: "antiLink",      label: "⚡ Anti-Link",                  emoji: protections.antiLink ? "?" : "?" },
      { key: "antiBot",       label: "⚡ Anti-Bot",                   emoji: protections.antiBot ? "?" : "?" },
      { key: "antiSticker",   label: "⚡ ? Anti-Sticker",              emoji: protections.antiSticker ? "?" : "?" },
      { key: "antiVoice",     label: "⚡ Anti-Vocal",                 emoji: protections.antiVoice ? "?" : "?" },
      { key: "antiVideo",     label: "⚡ Anti-Vid�o",                 emoji: protections.antiVideo ? "?" : "?" },
      { key: "antiSpam",      label: "⚡ Anti-Spam",                  emoji: protections.antiSpam ? "?" : "?" },
      { key: "autoReact",     label: "⚡ Auto-R�action",              emoji: protections.autoReact ? "?" : "?" },
      { key: "autoVV",        label: "⚡ 🎨?? Auto-VV (Vue Unique)",     emoji: protections.autoVV ? "?" : "?" },
      { key: "antipromote1",  label: "⚡ Anti-Promote",               emoji: protections.antipromote1 ? "?" : "?" },
      { key: "welcome",       label: "👋 Welcome Message",            emoji: protections.welcome ? "?" : "?" },
      { key: "goodbye",       label: "? Goodbye Message",             emoji: protections.goodbye ? "?" : "?" },
      { key: "autoSigmaChat",  label: "⚡ Auto-Chat (Texte)",          emoji: protections.autoSigmaChat ? "?" : "?" },
      { key: "sigmaVoice",         label: "⚡ ? Sigma Voice (IA Vocale Auto)",    emoji: protections.sigmaVoice ? "?" : "?" }
    ];

    // Construction du message
    const groupMetadata = await sock.groupMetadata(from);
    const groupName = groupMetadata.subject || "Groupe inconnu";

    let statusText = `> *�TAT DES PROTECTIONS*\n`;
    statusText += `> 👥 Groupe : *${groupName}*\n\n`;

    protectionList.forEach(prot => {
      statusText += `\( {prot.emoji} \){prot.label}\n`;
    });

    statusText += `\n> ?? Utilise les commandes comme \`!antilink on/off\`, \`!sigmavoice on/off\`, etc. pour modifier.`;

    await sock.sendMessage(from, { text: statusText }, { quoted: msg });

  } catch (err) {
    console.error("Erreur commande protectionstate :", err);
    await sock.sendMessage(from, { 
      text: "> SIGMA MDX DEPLOY : ?? Une erreur est survenue lors de la r�cup�ration des protections." 
    }, { quoted: msg });
  }
}

// Fonction pour v�rifier si l'utilisateur est admin
async function isGroupAdmin(sock, groupJid, userJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    return metadata.participants.some(p => p.id === userJid && p.admin);
  } catch {
    return false;
  }
}