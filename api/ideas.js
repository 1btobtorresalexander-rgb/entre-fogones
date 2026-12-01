const OpenAI = require("openai");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido." });
  }

  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({
      error: "Falta configurar OPENAI_API_KEY en Vercel."
    });
  }

  const body = req.body || {};
  const ingredients = Array.isArray(body.ingredients)
    ? body.ingredients.filter(item => typeof item === "string").slice(0, 30)
    : [];
  const timeMinutes = Number(body.timeMinutes) || 20;
  const method = typeof body.method === "string" ? body.method : "sartén";
  const preferences = typeof body.preferences === "string"
    ? body.preferences.slice(0, 240)
    : "";
  const budget = body.budget !== false;

  if (ingredients.length === 0) {
    return res.status(400).json({
      error: "Selecciona al menos un ingrediente para crear tus recetas."
    });
  }

  if (!Number.isFinite(timeMinutes) || timeMinutes < 5 || timeMinutes > 240) {
    return res.status(400).json({
      error: "El tiempo indicado no es válido."
    });
  }

  const allowedMethods = ["sartén", "freidora de aire", "microondas"];
  const cookingMethod = allowedMethods.includes(method) ? method : "sartén";

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    const response = await client.responses.create({
      model: "gpt-6-luna",
      max_output_tokens: 2200,
      instructions:
        "Eres el asistente de cocina de Entre Fogones. Responde siempre en español de España. " +
        "Genera exactamente 3 recetas distintas, completas y realmente cocinables. " +
        "Escribe en español de España, con tono cercano y claro. La lista recibida contiene " +
        "EXCLUSIVAMENTE los ingredientes que la persona dice tener: utilízalos como base y no " +
        "los sustituyas por ingredientes inventados. No ignores ingredientes compatibles que sí " +
        "están en la lista. Si la persona indica alternativas (por ejemplo, 'atún o salchicha'), " +
        "propón recetas alternativas: unas pueden usar atún y otras salchicha; no es obligatorio " +
        "mezclarlos en el mismo plato. Si un ingrediente no encaja en una receta, no lo fuerces. " +
        "Respeta estrictamente el tiempo máximo indicado contando preparación y cocción, y utiliza " +
        "el método de cocción solicitado. No indiques un tiempo superior al límite. Si no es posible " +
        "crear tres recetas realmente distintas con esos datos, dilo con claridad en vez de inventar " +
        "ingredientes o presentar variaciones engañosas. Las preferencias son gustos, no ingredientes. " +
        "Si necesitas algo adicional, sepáralo en 'Extras opcionales' y deja claro que no está disponible. " +
        "Presenta cada receta con este formato: ### nombre de la receta; una frase que la describa; " +
        "**Tiempo:**; **Raciones:** 1; **Ingredientes:** cantidades concretas usando primero lo disponible; " +
        "**Preparación:** 4 o 5 pasos numerados y claros; **Extras opcionales:** solo si hacen falta; " +
        "**Coste estimado:** precio aproximado por ración y aclara que puede variar. " +
        "Haz que las tres propuestas sean diferentes entre sí, no repitas el mismo plato cambiando " +
        "el nombre. Prioriza el menor coste cuando esté activada esa opción. No inventes datos " +
        "nutricionales ni prometas tiempos imposibles.",
      input:
        "Ingredientes disponibles: " + ingredients.join(", ") +
        "\nTiempo máximo: " + timeMinutes + " minutos." +
        "\nMétodo de cocción obligatorio: " + cookingMethod +
        "\nPreferencias: " + (preferences || "Ninguna indicada") +
        "\nPriorizar ingredientes baratos: " + (budget ? "Sí" : "No") +
        "\nPrepara tres recetas distintas y prácticas."
    });

    const text = response.output_text || "";
    if (!text.trim()) {
      return res.status(502).json({
        error: "La IA no ha devuelto recetas. Inténtalo de nuevo."
      });
    }

    return res.status(200).json({ text });
  } catch (error) {
    console.error("Error al generar recetas con OpenAI:", {
      status: error.status,
      code: error.code,
      message: error.message
    });

    if (error.status === 401) {
      return res.status(502).json({
        error: "OpenAI no ha aceptado la clave configurada. Revisa OPENAI_API_KEY en Vercel."
      });
    }

    if (error.status === 429) {
      return res.status(429).json({
        error: "Se ha alcanzado el límite de uso o saldo de la API de OpenAI. Revisa la facturación y los límites."
      });
    }

    return res.status(500).json({
      error: "No se han podido generar las recetas. Revisa los registros de Vercel para ver el motivo."
    });
  }
};
