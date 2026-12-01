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
      max_output_tokens: 1100,
      instructions:
        "Eres el asistente de cocina de Entre Fogones. Responde siempre en español de España. " +
        "Propón exactamente 3 ideas de recetas realistas y fáciles, usando prioritariamente " +
        "los ingredientes que la persona ha indicado. Respeta estrictamente el tiempo máximo " +
        "y el método de cocción elegido. No afirmes que dispone de ingredientes que no ha " +
        "mencionado; si hace falta algún básico opcional, indícalo como opcional. " +
        "Para cada receta incluye nombre, tiempo aproximado, ingredientes y cantidades, " +
        "pasos numerados y una estimación sencilla del coste. Prioriza opciones económicas. " +
        "No inventes datos nutricionales exactos ni prometas tiempos imposibles.",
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
