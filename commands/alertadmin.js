// =================== COMMANDE ALERTADMIN ===================
// Fichier : commandes/alertadmin.js

import fs from "fs";
import path from "path";
import { getGroupProtections, setGroupProtection } from "../groupManager.js";
import { loadSudo } from "../index.js";

const GROUP_FILE = path.resolve("./group.json");

export const name = "alertadmin";
export const aliases = ["aa", "adminalert", "promotealert"];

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
    
    if (!arg || !["on", "off", "�tat", "status", "info", "help"].includes(arg)) {
      const groupProtections = getGroupProtections(from);
      const current = groupProtections?.alertAdmin ? "✅ Activ�" : "⚡ D�sactiv�";
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: AlertAdmin ${current}`
      }, { quoted: msg });
      return;
    }

    if (arg === "on") {
      setGroupProtection(from, "alertAdmin", true);
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: AlertAdmin ✅ ACTIV�

? Alertes d�taill�es activ�es pour les changements d'administrateurs.`
      }, { quoted: msg });
      
    } else if (arg === "off") {
      setGroupProtection(from, "alertAdmin", false);
      
      await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: AlertAdmin ?? D�SACTIV�

? Les alertes de promotion/r�vocation sont d�sactiv�es.`
      }, { quoted: msg });
      
    } else if (arg === "�tat" || arg === "status" || arg === "info") {
      const groupProtections = getGroupProtections(from);
      const current = groupProtections?.alertAdmin ? "✅ Activ�" : "⚡ D�sactiv�";
      
      const configInfo = `� Fonction : Alertes d�taill�es admin
� �tat : ${current}
� Alertes : Groupe + Propri�taire + Mentions admin
� Types : Promote (? admin) et Demote (? membre)
� Mentions : Cible + Acteur + Admins actuels
� Heure : Incluse avec fuseau horaire
� R�actions : Emoji selon l'action`;

      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY - AlertAdmin

?? �TAT ET CONFIGURATION

${configInfo}

⚙️ Commandes :
� .alertadmin on - Active
� .alertadmin off - D�sactive
� .alertadmin status - Cette info

?? Alias : .aa, .adminalert, .promotealert

?? Diff�rence avec warnAdmin :
� Messages plus d�taill�s et format�s
� Mentions suppl�mentaires des admins
� Heure pr�cise de l'�v�nement
� Notification au propri�taire`
      }, { quoted: msg });
      
    } else if (arg === "help") {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY - Aide AlertAdmin

?? QU'EST-CE QUE C'EST ?
AlertAdmin est un syst�me de notification avanc� pour les changements d'administrateurs.

?? QUE FAIT-IL ?
1. D�tecte les promotions (promote) et r�vocations (demote)
2. Envoie une alerte d�taill�e dans le groupe
3. Mentionne la personne affect�e et celle qui a agi
4. Avertit le propri�taire du bot en priv�
5. Mentionne tous les administrateurs actuels

?? CONFIGURATION :
� Activ�/d�sactiv� par groupe
� Fonctionne seulement si le bot est admin
� Inclut l'heure exacte (fuseau Afrique/Alger)
� Messages format�s avec emojis

?? REMARQUE :
Le bot doit �tre administrateur pour envoyer les alertes dans le groupe.`
      }, { quoted: msg });
    }

  } catch (err) {
    console.error("? Erreur commande alertadmin:", err);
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