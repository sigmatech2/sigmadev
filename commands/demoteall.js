import dotenv from "dotenv";
dotenv.config();

export const name = "demoteall";

export async function execute(sock, msg, args) {
  const from = msg.key.remoteJid;

  // V�rifie si la commande est utilis�e dans un groupe
  if (!from.endsWith("@g.us")) {
    return await sock.sendMessage(from, {
      text: "⚡ *Commande r�serv�e aux groupes seulement.*"
    }, { quoted: msg });
  }

  try {
    const groupMetadata = await sock.groupMetadata(from);
    const participants = groupMetadata.participants || [];

    // --- Identifiants essentiels ---
    const botJid =
      (sock?.user?.id?.split?.(":")?.[0] || sock?.user?.jid?.split?.(":")?.[0] || "") +
      "@s.whatsapp.net";

    const OWNER_NUMBER = process.env.NUMBER?.replace(/\D/g, ""); // nettoie le num�ro
    const OWNER_JID = OWNER_NUMBER ? `${OWNER_NUMBER}@s.whatsapp.net` : null;

    const sender = msg.key.participant || msg.participant || from;

    // V�rification .env
    if (!OWNER_JID) {
      console.error("⚡ Le num�ro du propri�taire (NUMBER) n'est pas d�fini dans .env !");
      return await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY: ?? Le num�ro du propri�taire n�est pas configur�."
      }, { quoted: msg });
    }

    // --- Fonction utilitaire pour d�tecter les admins ---
    const isAdmin = p => {
      const adminFlag = p?.admin || p?.isAdmin || p?.isSuperAdmin;
      return adminFlag === true || adminFlag === "admin" || adminFlag === "superadmin";
    };

    // --- Liste des admins � r�trograder (exclure bot, owner, auteur) ---
    const toDemote = participants
      .filter(p => {
        const jid = p?.id || p?.jid || p?.participant;
        if (!jid) return false;
        return isAdmin(p) && jid !== botJid && jid !== OWNER_JID && jid !== sender;
      })
      .map(p => p.id);

    if (toDemote.length === 0) {
      return await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY: ? Aucun admin � r�trograder"
      }, { quoted: msg });
    }

    // --- Ex�cution du demote ---
    await sock.groupParticipantsUpdate(from, toDemote, "demote");

    // --- Confirmation ---
    await sock.sendMessage(from, {
      text: `> SIGMA MDX DEPLOY: ?? *${toDemote.length} admin(s) r�trograd�(s).* (Bot, propri�taire et auteur exclus)`,
      mentions: toDemote
    }, { quoted: msg });

  } catch (err) {
    console.error("? Erreur demoteall :", err);
    await sock.sendMessage(from, {
      text: "? *Erreur lors de l'ex�cution de demoteall.* V�rifie mes permissions ou r�essaye."
    }, { quoted: msg });
  }
}
