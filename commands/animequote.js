export const name = "animequote";
export const description = "Get a random anime quote";

export async function execute(sock, m, args) {
  try {
    const jid = m.key.remoteJid;

    let url = "https://animechan.vercel.app/api/random";

    // Si utilisateur a entr� un anime sp�cifique
    if (args.length) {
      const anime = args.join(" ");
      url = `https://animechan.vercel.app/api/random/anime?title=${encodeURIComponent(anime)}`;
    }

    let res = await fetch(url);

    // Si 404 (anime pas trouv�), fallback vers citation al�atoire
    if (res.status === 404) {
      res = await fetch("https://animechan.vercel.app/api/random");
    }

    if (!res.ok) throw new Error(`HTTP Error ${res.status}`);

    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error("R�ponse non JSON re�ue (probable HTML de page d'erreur)");
    }

    if (!data || !data.quote) {
      return await sock.sendMessage(
        jid,
        { text: "> SIGMA MDX DEPLOY ? Impossible de r�cup�rer la citation." },
        { quoted: m }
      );
    }

    await sock.sendMessage(
      jid,
      {
        text: `⚡ SIGMA MDX DEPLOY Anime Quote:\n\n"${data.quote}"\n� ${data.character} (${data.anime})`
      },
      { quoted: m }
    );

  } catch (err) {
    await sock.sendMessage(
      m.key.remoteJid,
      { text: `? SIGMA MDX DEPLOY AnimeQuote Error: ${err.message}` },
      { quoted: m }
    );
  }
}