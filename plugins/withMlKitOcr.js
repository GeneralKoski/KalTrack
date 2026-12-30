const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const NAME = "com.google.mlkit.vision.DEPENDENCIES";

/**
 * Fa scaricare il modello OCR di ML Kit all'installazione e non alla prima
 * scansione.
 *
 * `expo-text-extractor` usa il modello di Play Services, che non sta
 * nell'APK: senza questa riga lo si chiede la prima volta che si legge
 * un'etichetta, quella lettura fallisce e la foto finisce a Gemini.
 *
 * `expo-camera` dichiara la stessa chiave con `barcode_ui`, e due valori
 * diversi fermano la build: qui si scrivono entrambi e si sostituisce il suo.
 */
module.exports = function withMlKitOcr(config) {
  return withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      app,
      NAME,
      "ocr,barcode_ui",
    );
    const item = app["meta-data"].find((m) => m.$["android:name"] === NAME);
    item.$["tools:replace"] = "android:value";
    return cfg;
  });
};
