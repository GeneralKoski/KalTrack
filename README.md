# KalTrack

App mobile personale per il tracking di alimentazione, peso, passi e
allenamento, con assistente vocale AI. React Native + Expo, local-first: i dati
vivono in SQLite sul telefono e l'app funziona senza rete.

Un account è **facoltativo**. Chi lo fa ottiene due cose: una copia dei propri
dati sul server (`backend/`), così un telefono rotto non porta via tutto e un
secondo dispositivo li ritrova, e la parte amici. Chi non lo fa non se ne
accorge: l'app resta quella di sempre.

## Avvio

```bash
npm install
npm run android   # oppure npm run ios
```

Serve un development build (`expo-dev-client`): Expo Go non basta, il progetto
usa moduli nativi.

## Comandi

```bash
npm start          # dev server
npm run typecheck  # TypeScript
npm run lint       # ESLint
npm test           # Jest
```

## Documentazione

- Design: [`docs/superpowers/specs/2026-08-28-kaltrack-design.md`](docs/superpowers/specs/2026-08-28-kaltrack-design.md)
- Piano Fase 1: [`docs/superpowers/plans/2026-08-28-kaltrack-fase-1-nutrizione.md`](docs/superpowers/plans/2026-08-28-kaltrack-fase-1-nutrizione.md)
- Convenzioni di sviluppo: [`CLAUDE.md`](CLAUDE.md)
- Stato del progetto: [`HANDOFF.md`](HANDOFF.md)
- Cose da fare: [`TODO.md`](TODO.md)
- Server, privacy e sincronizzazione: [`backend/README.md`](backend/README.md)

## Da fare

Niente rilascio pubblico: l'app resta personale, e se uscirà sarà come codice
open source (deciso il 20 dicembre 2026). Le voci principali ancora aperte:

- **Il cancello a pagamento rimasto nel codice** (pagina dei piani, AI spenta
  senza account): decidere se toglierlo.
- **Stare dentro la quota gratuita di Gemini**: trascrizione on-device e un
  percorso senza modello per le frasi semplici.
- **Provare il catalogo comune contro il server vero**: finora è stato
  testato solo contro un mock.
- **Un secondo ambiente.** Il backend è uno solo, quindi le migrazioni
  debuttano in produzione.
- **Passi su iOS (HealthKit).** Rimandato di proposito: l'innesto è
  `HealthProvider` in `src/services/healthConnect.ts`.

L'elenco completo, con le caselle da spuntare, sta in [`TODO.md`](TODO.md); lo
stato del progetto in [`HANDOFF.md`](HANDOFF.md).

## Configurazione

Copiare `.env.example` in `.env`. Due variabili: `EXPO_PUBLIC_GEMINI_API_KEY`
accende l'AI (assistente vocale, stima da foto, lettura etichette),
`EXPO_PUBLIC_API_URL` accende account e sincronizzazione. Entrambe facoltative:
senza nessuna delle due l'app funziona comunque, con meno cose.

La chiave finisce **nel bundle**, ed e' voluto - vedi [`CLAUDE.md`](CLAUDE.md)
§ AI. La scelta vale per una condizione sola, **che l'APK non si
distribuisca**: un APK compilato con la propria chiave non si dà a nessuno,
perché la chiave si estrae in pochi minuti. `.env` è gitignorato.

Il Free Tier non da' 1.500 richieste al giorno come si e' creduto fino al 2
settembre 2026: da' un tetto **per modello** che su un `-flash` vale venti.
Vedi [`CLAUDE.md`](CLAUDE.md) § La quota - e' il vincolo che decide quale
modello si usa.
