// =================== COMMANDE AUTO-VV2 ===================
// Fichier : commandes/autovv2.js

import fs from "fs";
import path from "path";
import { getGroupProtections, setGroupProtection } from "../groupManager.js";
import { loadSudo } from "../index.js";

const GROUP_FILE = path.resolve("./group.json");

export const name = "autovv";
export const aliases = ["avv2", "autoviewonce2", "vv2"];

export async function execute(sock, msg, args) {
  try {
    const from = msg.key.remoteJid;
    
    if (!from.endsWith("@g.us")) {
      await sock.sendMessage(from, { 
        text: "? Cette commande est r�serv�e aux groupes." 
      }, { quoted: msg });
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
      await sock.sendMessage(from, { 
        text: "? Acc�s refus�. Admin, owner ou sudo requis." 
      }, { quoted: msg });
      return;
    }

    const arg = args[0]?.toLowerCase();
    
    if (!arg || !["on", "off", "config", "status", "help"].includes(arg)) {
      const groupProtections = getGroupProtections(from);
      const current = groupProtections?.autoVV2 ? "✅ Activ�" : "⚡ D�sactiv�";
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Auto-VV 2.0

?? �tat : ${current}

?? Utilisation :
� .autovv2 on - Active la r�cup�ration am�lior�e des vues uniques
� .autovv2 off - D�sactive la r�cup�ration
� .autovv2 config - Affiche la configuration
� .autovv2 status - Affiche l'�tat d�taill�

?? Alias : .avv2, .autoviewonce2, .vv2

?? Version 2.0 : Supporte images, vid�os, audios, stickers, documents`
      }, { quoted: msg });
      return;
    }

    if (arg === "on") {
      setGroupProtection(from, "autoVV2", true);
      
      const config = global.config?.autoVV2 || {};
      const supportedTypes = config.supportedTypes?.join(", ") || "tous";
      const ignoreAdmins = config.ignoreAdmins ? "Oui" : "Non";
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Auto-VV 2.0 ✅ ACTIV�

? SIGMA MDX r�cup�rera automatiquement les messages en vue unique avec la version 2.0.

?? NOUVEAUT�S :
� Support �tendu : Images, Vid�os, Audios, Stickers, Documents
� Mentions de l'exp�diteur
� R�actions automatiques
� Meilleure gestion d'erreurs

?? Configuration actuelle :
� Types support�s : ${supportedTypes}
� Ignore les admins : ${ignoreAdmins}
� Taille max : ${(config.maxFileSize / (1024*1024)).toFixed(0)} MB

?? Utilise .autovv2 off pour d�sactiver`
      }, { quoted: msg });
      
    } else if (arg === "off") {
      setGroupProtection(from, "autoVV2", false);
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: Auto-VV 2.0 ?? D�SACTIV�

? SIGMA MDX ne r�cup�rera plus les messages en vue unique (version 2.0).

?? Les messages en vue unique resteront priv�s comme pr�vu par l'exp�diteur.`
      }, { quoted: msg });
      
    } else if (arg === "config" || arg === "status") {
      const groupProtections = getGroupProtections(from);
      const current = groupProtections?.autoVV2 ? "✅ Activ�" : "⚡ D�sactiv�";
      const config = global.config?.autoVV2 || {};
      
      const configInfo = `� �tat : ${current}
� Types support�s : ${config.supportedTypes?.join(", ") || "tous"}
� Ignore les admins : ${config.ignoreAdmins ? "Oui" : "Non"}
� Taille max : ${(config.maxFileSize / (1024*1024)).toFixed(0)} MB
� Envoi r�action : ${config.sendReaction ? "Oui" : "Non"}
� Mode priv� (DM) : ${global.autoVVIB?.enabled !== false ? "✅ Activ�" : "⚡ D�sactiv�"}`;

      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY - Auto-VV 2.0

?? �TAT ET CONFIGURATION

${configInfo}

⚙️ Commandes :
� .autovv2 on - Active dans ce groupe
� .autovv2 off - D�sactive dans ce groupe
� .autovv2 config - Cette info

?? Alias : .avv2, .autoviewonce2, .vv2`
      }, { quoted: msg });
      
    } else if (arg === "help") {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY - Aide Auto-VV 2.0

?? QU'EST-CE QUE C'EST ?
Auto-VV 2.0 est une version am�lior�e qui r�cup�re automatiquement les messages envoy�s en "vue unique" et les rend visibles � tous.

🎨 FONCTIONNALIT�S :
� R�cup�re les images, vid�os, audios, stickers et documents
� Mentionne l'exp�diteur original
� Ajoute une r�action au message
� Gestion d'erreurs am�lior�e

?? CONFIGURATION :
� Par d�faut : Ignore les admins du groupe
� Taille max : 100MB par fichier
� Fonctionne aussi en messages priv�s (DM)

?? REMARQUE :
Cette fonction respecte la vie priv�e et peut �tre d�sactiv�e � tout moment.`
      }, { quoted: msg });
    }

  } catch (err) {
    console.error("? Erreur commande autovv2:", err);
    await sock.sendMessage(from, { 
      text: `? Erreur : ${err.message || "Erreur inconnue"}` 
    }, { quoted: msg });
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