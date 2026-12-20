const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

/**
 * Fa scaricare il modello OCR di ML Kit all'installazione e non alla prima
 * scansione.
 *
 * `expo-text-extractor` usa il modello di Play Services, che non sta
 * nell'APK: senza questa riga lo si chiede la prima volta che si legge
 * un'etichetta, quella lettura fallisce e la foto finisce a Gemini.
 */
module.exports = function withMlKitOcr(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      app,
      "com.google.mlkit.vision.DEPENDENCIES",
      "ocr",
    );
    return cfg;
  });
};
