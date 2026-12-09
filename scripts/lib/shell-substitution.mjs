// Prepara una orden para detectar sustituciones de comandos con comilla invertida (`...`) que construyen una ruta.
// Una comilla invertida solo sustituye fuera de comillas simples: dentro de ellas es texto (Markdown de un commit).
// Los cuerpos de heredoc que son datos ya los retira `stripDataHeredocs` (lista blanca) antes de llegar aquí.
function substituteOutsideSingleQuotes(text) {
  let quote = null;
  let result = "";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote === "'") {
      if (char === "'") quote = null;
    } else if (char === "\\") {
      result += char + (text[i + 1] ?? "");
      i += 1;
      continue;
    } else if (char === quote) {
      quote = null;
    } else if (quote === null && (char === "'" || char === '"')) {
      quote = char;
    } else if (char === "`") {
      result += "$(";
      continue;
    }
    result += char;
  }
  return result;
}

export const withSubstitutedBackticks = substituteOutsideSingleQuotes;
