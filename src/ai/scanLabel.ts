import { hasAiKey } from "@/src/ai/config";
import { isOnDeviceReadingEnough, parseLabelText } from "@/src/ai/labelText";
import {
  readNutritionLabel,
  type LabelReading,
} from "@/src/ai/readNutritionLabel";
import { logger } from "@/src/utils/logger";
import { extractTextFromImage, isSupported } from "expo-text-extractor";

const readOnDevice = async (uri: string): Promise<LabelReading> => {
  if (!isSupported) return parseLabelText([]);
  try {
    return parseLabelText(await extractTextFromImage(uri));
  } catch (error) {
    logger.warn("[etichetta] lettura sul telefono non riuscita", error);
    return parseLabelText([]);
  }
};

/**
 * Legge l'etichetta prima sul telefono e solo se non basta con il modello.
 *
 * L'OCR del telefono non costa quota e funziona senza rete. Quando non legge
 * abbastanza (vedi `isOnDeviceReadingEnough`) la stessa foto va a Gemini; senza
 * chiave si restituisce quel che il telefono ha letto, e la schermata nomina i
 * campi mancanti. Se Gemini fallisce resta la lettura del telefono, purché
 * abbia letto almeno un valore: altrimenti l'errore arriva alla schermata.
 */
export async function scanNutritionLabel(uri: string): Promise<LabelReading> {
  const onDevice = await readOnDevice(uri);
  if (isOnDeviceReadingEnough(onDevice) || !hasAiKey()) return onDevice;

  try {
    return await readNutritionLabel(uri);
  } catch (error) {
    if (Object.keys(onDevice.per100).length === 0) throw error;
    logger.warn(
      "[etichetta] lettura AI non riuscita, resta quella del telefono",
      error,
    );
    return onDevice;
  }
}
