export const name = "calc";

export async function execute(sock, msg, args) {
  try {
    const from = msg.key.remoteJid;
    
    if (!args.length) {
      return await sock.sendMessage(from, { 
        text: "> ?? SIGMA MDX DEPLOY: Veuillez fournir une expression.\nExemple: `!calc 2+2*5` ou `!calc sin(45)`" 
      }, { quoted: msg });
    }

    const expression = args.join(" ");
    
    // Message de traitement
    const processingMsg = await sock.sendMessage(from, { 
      text: "> ❌ SIGMA MDX DEPLOY: Calcul en cours..." 
    }, { quoted: msg });

    // Nettoyer et �valuer l'expression math�matique
    const result = safeEvaluate(expression);
    
    if (result.error) {
      await sock.sendMessage(from, { 
        text: `> ❌ SIGMA MDX DEPLOY: Erreur de calcul\nExpression: ${expression}\nErreur: ${result.message}` 
      }, { quoted: processingMsg });
      return;
    }

    // R�ponse stylis�e
    const reply = `> ?? SIGMA MDX DEPLOY: Calculatrice\n🎨🎨🎨🎨🎨🎨\n?? Expression: ${expression}\n? R�sultat: ${result.value}\n🎨🎨🎨🎨🎨🎨\n?? Format: ${result.format}`;
    
    await sock.sendMessage(from, { text: reply }, { quoted: processingMsg });

  } catch (err) {
    console.error("? Erreur calc :", err);
    await sock.sendMessage(msg.key.remoteJid, {
      text: "> ?? SIGMA MDX DEPLOY: Erreur lors du calcul."
    }, { quoted: msg });
  }
};

// Fonction d'�valuation s�curis�e
function safeEvaluate(expression) {
  try {
    // Nettoyer l'expression (s�curit�)
    let cleanExpr = expression
      .replace(/[^0-9+\-*/().,%pv^!&|<>=\s]/g, '')
      .replace(/p/g, 'Math.PI')
      .replace(/v/g, 'Math.sqrt')
      .replace(/sin/g, 'Math.sin')
      .replace(/cos/g, 'Math.cos')
      .replace(/tan/g, 'Math.tan')
      .replace(/log/g, 'Math.log10')
      .replace(/ln/g, 'Math.log')
      .replace(/\^/g, '**');
    
    // V�rifier les expressions dangereuses
    const dangerousPatterns = [
      /process\./i,
      /require\(/i,
      /eval\(/i,
      /Function\(/i,
      /while\(/i,
      /for\(/i,
      /import\(/i,
      /exports\./i,
      /module\./i
    ];
    
    for (const pattern of dangerousPatterns) {
      if (pattern.test(cleanExpr)) {
        return { error: true, message: "Expression non autoris�e" };
      }
    }
    
    // �valuer l'expression
    let value = eval(cleanExpr);
    
    // Formater le r�sultat
    let format = "Nombre d�cimal";
    
    // V�rifier si c'est un entier
    if (Number.isInteger(value)) {
      format = "Entier";
    }
    
    // V�rifier si c'est un nombre scientifique
    if (Math.abs(value) >= 1e6 || (Math.abs(value) <= 1e-6 && value !== 0)) {
      value = value.toExponential(4);
      format = "Notation scientifique";
    } else {
      // Arrondir � 6 d�cimales max
      value = Math.round(value * 1e6) / 1e6;
    }
    
    // Formater avec s�parateurs de milliers
    if (!isNaN(value) && Math.abs(value) >= 1000 && format !== "Notation scientifique") {
      value = value.toLocaleString('fr-FR');
      format = "Nombre format�";
    }
    
    // Conversions suppl�mentaires
    let conversions = "";
    if (!isNaN(value) && value > 0) {
      const binary = Math.round(value).toString(2);
      const hex = Math.round(value).toString(16).toUpperCase();
      if (binary.length <= 16) {
        conversions = `\n?? Binaire: ${binary}\n?? Hexad�cimal: ${hex}`;
      }
    }
    
    return { 
      error: false, 
      value: value,
      format: format + conversions
    };
    
  } catch (err) {
    return { 
      error: true, 
      message: "Expression math�matique invalide" 
    };
  }
}