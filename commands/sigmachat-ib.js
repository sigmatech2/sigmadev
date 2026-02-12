// =================== commands/sigmachat-ib.js ===================

export default {
  name: "sigmachat-ib",
  description: "Activer/désactiver SigmaChat en DM (IB)",
  cooldown: 3,
  isOwner: true, // Réservé au propriétaire

  async execute(sock, msg, args) {
    const from = msg.key.remoteJid;
    const isDM = from.endsWith("@s.whatsapp.net");

    // État global pour SigmaChat en DM
    if (!global.sigmaChatIB) global.sigmaChatIB = { enabled: true };

    if (!args[0]) {
      await sock.sendMessage(from, {
        text: `> SIGMA MDX DEPLOY: SigmaChat en DM (IB)*\n\n` +
              `Statut : ${global.sigmaChatIB.enabled ? "Activé" : "Désactivé"}\n\n` +
              `Utilisation :\n` +
              `• \`!sigmachat-ib on\` ? Activer\n` +
              `• \`!sigmachat-ib off\` ? Désactiver\n` +
              `• \`!sigmachat-ib status\` ? Voir l'état`
      }, { quoted: msg });
      return;
    }

    const action = args[0].toLowerCase();

    if (action === "on") {
      global.sigmaChatIB.enabled = true;
      await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY: SigmaChat en DM (IB) activé !"
      }, { quoted: msg });
    } else if (action === "off") {
      global.sigmaChatIB.enabled = false;
      await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY: SigmaChat en DM (IB) désactivé !"
      }, { quoted: msg });
    } else if (action === "status") {
      await sock.sendMessage(from, {
        text: `*Statut SigmaChat en DM* : ${global.sigmaChatIB.enabled ? "Activé" : "Désactivé"}`
      }, { quoted: msg });
    } else {
      await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY: Commande inconnue. Utilise `on`, `off` ou `status`."
      }, { quoted: msg });
    }
  }
};