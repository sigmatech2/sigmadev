import axios from "axios";

export const name = "ai";

const GIFTED_AI_ENDPOINT = "https://api.giftedtech.co.ke/api/ai/ai";
const GIFTED_API_KEY = process.env.GIFTED_API_KEY || "gifted";

export async function execute(sock, msg, args, from) {
  const query = args.join(" ").trim();
  if (!query) {
    return await sock.sendMessage(from, {
      text: "> SIGMA MDX DEPLOY : Fournis un message pour l'IA.\nExemple : !ai Bonjour"
    }, { quoted: msg });
  }

  try {
    await sock.sendMessage(from, { text: "🤖 Réflexion en cours..." }, { quoted: msg });

    const { data } = await axios.get(GIFTED_AI_ENDPOINT, {
      params: {
        apikey: GIFTED_API_KEY,
        q: query
      },
      timeout: 30000
    });

    const answer = data?.result || data?.message || data?.answer;
    if (!answer) {
      return await sock.sendMessage(from, {
        text: "> SIGMA MDX DEPLOY : L'IA n'a pas répondu. Réessaie plus tard."
      }, { quoted: msg });
    }

    await sock.sendMessage(from, {
      text: `🤖 *Réponse IA:*\n\n${answer}\n\n> ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴍᴜᴢᴀɴ sɪɢᴍᴀ`
    }, { quoted: msg });
  } catch (err) {
    console.error("Erreur AI :", err);
    await sock.sendMessage(from, {
      text: `> SIGMA MDX DEPLOY : Erreur.\n${err?.message || err}`
    }, { quoted: msg });
  }
}
