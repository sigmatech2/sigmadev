export const name = "whois";

export async function execute(sock, msg, args) {

  const from = msg.key.remoteJid;

  try {

    // D�terminer la cible : mention, r�ponse ou num�ro fourni

    let targetJid;

    if (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length) {

      targetJid = msg.message.extendedTextMessage.contextInfo.mentionedJid[0];

    } else if (msg.message?.extendedTextMessage?.contextInfo?.quotedMessage) {

      targetJid = msg.message.extendedTextMessage.contextInfo.participant;

    } else if (args.length) {

      targetJid = args[0].replace(/[^0-9]/g, "") + "@s.whatsapp.net";

    } else {

      targetJid = msg.key.participant || from;

    }

    // R�cup�rer les infos du contact

    const contact = await sock.onWhatsApp(targetJid);

    const profileUrl = await sock.profilePictureUrl(targetJid, "image").catch(() => null);

    // Num�ro enregistr� sur WhatsApp

    const userNumber = contact[0]?.jid?.split("@")[0] || targetJid.split("@")[0];

    // Num�ro complet pour mention

    const number = targetJid.split("@")[0];

    // Texte SIGMA MDX MDX V2

    let whoisText = `> SIGMA MDX DEPLOY :
> ?? Num�ro enregistr� : +${userNumber}
> ?? Num�ro JID : +${number}

> by SIGMA MDX
`;

    // Si pas de photo de profil

    if (!profileUrl) {

      whoisText += "\n🎨? Aucune photo de profil d�tect�e.";

      await sock.sendMessage(from, { text: `\n${whoisText}` }, { quoted: msg });

      return;

    }

    // Sinon, envoyer la photo + l�gende

    await sock.sendMessage(from, {

      image: { url: profileUrl },

      caption: `\n${whoisText}`

    }, { quoted: msg });

  } catch (err) {

    console.error("> SIGMA MDX MD : ? Erreur whois :", err);

    await sock.sendMessage(from, { text: "> SIGMA MDX MD : Erreur whois." }, { quoted: msg });

  }

}