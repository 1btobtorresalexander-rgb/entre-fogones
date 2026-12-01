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

  const allowedMethods = ["sartén", "freidora de aire", "microondas", "olla o cazuela"];
  const cookingMethod = allowedMethods.includes(method) ? method : "sartén";

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    const response = await client.responses.create({
      model: "gpt-6-luna",
      max_output_tokens: 2600,
      instructions:
        "Eres el asistente de cocina de Entre Fogones. Responde en español de España. " +
        "Devuelve entre 1 y 3 recetas, nunca fuerces tres si los ingredientes no permiten variedad real. " +
        "La lista recibida contiene exclusivamente los ingredientes que la persona dice tener. " +
        "No inventes ingredientes principales ni des por disponibles alimentos que no aparecen. " +
        "Puedes asumir agua y una pequeña cantidad de sal como básicos de cocción; no los incluyas como extras ni como ingredientes que falten. " +
        "No presupongas aceite, mantequilla, ajo, cebolla, tomate, especias, caldo u otros alimentos salvo que estén en la lista. " +
        "Si necesitas alguno de esos ingredientes, inclúyelo en extras opcionales y deja claro que no está disponible. " +
        "Busca variedad auténtica: cada receta debe tener una preparación o resultado claramente diferente; no repitas el mismo plato cambiando el nombre. " +
        "No es obligatorio utilizar todos los ingredientes en cada receta. Si la persona escribe alternativas como 'atún o salchicha', trátalas como opciones distintas y no las mezcles obligatoriamente. " +
        "Respeta el tiempo máximo incluyendo preparación y cocción. Respeta el método elegido como método principal; no propongas horno ni otro aparato no solicitado. " +
        "Da cantidades exactas y realistas para una persona en cada ingrediente (por ejemplo: 120 g de arroz, 1 huevo, 1 cucharada de aceite). No escribas ingredientes sin cantidad salvo agua, sal o especias al gusto. " +
        "Ordena la receta siempre en este formato: ingredientes con cantidades, preparación numerada y consejos breves si aportan valor. " +
        "Cada paso debe describir una acción concreta, incluir tiempos aproximados cuando sea útil y respetar el método de cocción elegido. " +
        "No mezcles extras opcionales con los ingredientes disponibles: mantenlos separados. " +
        "El coste debe ser una estimación prudente por ración, o indica 'No disponible' si no puedes estimarlo con sentido. " +
        "Prioriza el menor coste si esa opción está activada. No inventes información nutricional. " +
        "Devuelve exclusivamente los datos solicitados en el formato estructurado, sin Markdown ni texto fuera del objeto.",
      input:
        "Ingredientes disponibles: " + ingredients.join(", ") +
        "\nTiempo máximo: " + timeMinutes + " minutos." +
        "\nMétodo de cocción obligatorio: " + cookingMethod +
        "\nPreferencias: " + (preferences || "Ninguna indicada") +
        "\nPriorizar ingredientes baratos: " + (budget ? "Sí" : "No") +
        "\nPropón de una a tres recetas genuinamente diferentes, según lo que permitan los ingredientes.",
      text: {
        format: {
          type: "json_schema",
          name: "entre_fogones_recipes",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              message: { type: "string" },
              recipes: {
                type: "array",
                minItems: 1,
                maxItems: 3,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    title: { type: "string" },
                    description: { type: "string" },
                    timeMinutes: { type: "integer" },
                    servings: { type: "integer" },
                    method: { type: "string" },
                    ingredients: {
                      type: "array",
                      items: { type: "string" }
                    },
                    steps: {
                      type: "array",
                      items: { type: "string" }
                    },
                    optionalExtras: {
                      type: "array",
                      items: { type: "string" }
                    },
                    estimatedCost: { type: "string" }
                  },
                  required: [
                    "title",
                    "description",
                    "timeMinutes",
                    "servings",
                    "method",
                    "ingredients",
                    "steps",
                    "optionalExtras",
                    "estimatedCost"
                  ]
                }
              }
            },
            required: ["message", "recipes"]
          }
        }
      }
    });

    const output = response.output_text || "";
    if (!output.trim()) {
      return res.status(502).json({
        error: "La IA no ha devuelto recetas. Inténtalo de nuevo."
      });
    }

    let result;
    try {
      result = JSON.parse(output);
    } catch (parseError) {
      console.error("La IA ha devuelto un formato no válido:", parseError.message);
      return res.status(502).json({
        error: "La respuesta de la IA no se ha podido organizar. Inténtalo de nuevo."
      });
    }

    if (!result || !Array.isArray(result.recipes) || result.recipes.length < 1 || result.recipes.length > 3) {
      return res.status(502).json({
        error: "La IA no ha devuelto una lista de recetas válida."
      });
    }

    return res.status(200).json({
      message: typeof result.message === "string" ? result.message : "",
      recipes: result.recipes
    });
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
