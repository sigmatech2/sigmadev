
export const name = "prefix";

/**
 * Commande pour basculer ou afficher le mode pr�fixe du bot.
 * @param {import('@whiskeysockets/baileys').WASocket} sock
 * @param {import('@whiskeysockets/baileys').WAMessage} msg
 * @param {string[]} args
 */
export async function execute(sock, msg, args) {
  const from = msg.key.remoteJid;
  const currentMode = global.isPrefixMode ?? true; // R�cup�re l'�tat actuel (par d�faut: true)

  // 1. G�rer l'affichage du statut actuel
  if (args.length === 0) {
    const statusText = currentMode 
      ? `> SIGMA MDX DEPLOY: ? Le bot est actuellement en mode sans pr�fixe.\n\nUsage: ${global.PREFIXE_COMMANDE}menu`
      : `? Le bot est actuellement en Mode sans pr�fix.\n\nUsage: menu`;
    
    await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: ?? Statut du Mode Pr�fixe:\n\n${statusText}\n\nPour changer, utilisez : ${global.isPrefixMode ? global.PREFIXE_COMMANDE : ''}prefix on|off` 
    }, { quoted: msg });
    return;
  }

  // 2. Tenter de changer le statut
  const arg = args[0].toLowerCase();
  let newState;

  if (arg === "true" || arg === "on") {
    newState = true;
  } else if (arg === "false" || arg === "off") {
    newState = false;
  } else {
    await sock.sendMessage(from, { 
        text: `> SIGMA MDX DEPLOY: ?? Argument invalide. Utilisez "on" ou "off".\n\n> Exemple : ${global.isPrefixMode ? global.PREFIXE_COMMANDE : ''}prefix on/off` 
    }, { quoted: msg });
    return;
  }

  if (newState === currentMode) {
      await sock.sendMessage(from, { 
          text: `> SIGMA MDX DEPLOY ?? Le mode est d�j� r�gl� sur ${newState ? 'AVEC PR�FIXE' : 'SANS PR�FIXE'}.` 
      }, { quoted: msg });
      return;
  }

  try {
    // 3. Basculer et sauvegarder l'�tat (n�cessite l'acc�s � saveModePrefix)
    
    // Si vous n'avez pas export� saveModePrefix, vous devrez la coller ici 
    // ou la rendre globale dans index.js.
    // Dans le cas de votre index.js pr�c�dent, nous allons supposer que vous avez
    // rendu 'saveModePrefix' accessible ou que vous utilisez le code que j'ai
    // int�gr� dans le gestionnaire de messages de l'index.js
    
    if (typeof global.saveModePrefix !== "function") {
         await sock.sendMessage(from, { text: "> ❌ Configuration interne manquante : la fonction saveModePrefix est introuvable." }, { quoted: msg });
         return;
    }
    
    global.saveModePrefix(newState); // Appel de la fonction de sauvegarde
    global.isPrefixMode = newState; // Mise � jour de l'�tat global

    const confirmationText = `> SIGMA MDX DEPLOY ?: Mode de commande mis � jour !\n\n> Le bot ob�it maintenant ${newState ? 'AVEC PR�FIXE' : 'SANS PR�FIXE'}.`;
    await sock.sendMessage(from, { text: confirmationText }, { quoted: msg });
    
  } catch (err) {
    console.error("Erreur lors du changement de mode pr�fixe :", err);
    await sock.sendMessage(from, { text: "> ❌ �chec de la mise � jour du mode pr�fixe. V�rifiez les logs." }, { quoted: msg });
  }
}