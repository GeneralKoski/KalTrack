# TODO

Quel che manca, in ordine di quanto blocca il resto. `HANDOFF.md` racconta lo
**stato** e come ci si e' arrivati; qui ci sono solo le **cose da fare**, con il
rimando a li' dove il contesto e' lungo.

Ultimo aggiornamento: 30 dicembre 2026.

---

## 1. Bloccanti: niente di quel che segue si verifica senza questi

- [ ] **Provare la 1.2.0 sul telefono.** È il primo APK con la cascata "prima il
      telefono, poi Gemini" (§ 4.2, § 4.3, § 4.4) e con la chiave nuova. Da
      vedere: una frase detta all'assistente, "peso 80" e "ho fatto 5000
      passi" senza rete, la scansione di un'etichetta (la prima può aspettare
      il modello OCR da Play Services), una stima da foto.
- [x] ~~**La chiave Gemini del `.env` sul Mac è rifiutata.**~~ Rifatta il 30
      dicembre 2026 su AI Studio, in un progetto suo ("KalTrack") per non
      dividere la quota con gli altri. Provata sull'endpoint nativo e su quello
      OpenAI: 200 su entrambi. **L'APK installato prima della 1.2.0 ha ancora
      la chiave vecchia.**
- [x] ~~**Deployare il backend con la rimozione di `ai_enabled`.**~~ Fatto il 30
      dicembre 2026 (commit `df51373`), backup
      `kaltrack-2026-12-30-121108.sqlite.gz`. Verificato: migrazione
      `drop_ai_enabled_from_users` applicata, `/up` e `/admin` 200, `/api/me`
      401 senza token.
- [x] ~~**Deployare il backend.**~~ Fatto il 2 settembre 2026.
      `ImageController` (nome dei file, controllo del tipo) e `routes/api.php`
      (throttle sul reset password), nessuna migrazione - l'entrypoint ha detto
      "Nothing to migrate", che era la risposta attesa. Verificato dall'esterno:
      `/up` 200 in HTTPS, le rotte protette 401 e non 500,
      `ThrottleRequests:10,1` presente nelle rotte in cache. Backup pre-deploy
      `kaltrack-2026-09-02-090620.sqlite`.
- [x] ~~**Costruire la 1.0.4 e provarla sul telefono.**~~ Fatto il 3 settembre
      2026.
- [x] ~~**Cambiare la password di `GeneralKoski`.**~~ Fatto il 3 settembre 2026.
- [x] ~~**Copiare il keystore fuori da questo computer.**~~ Fatto il 3
      settembre 2026.

### Da vedere a schermo, con la 1.0.4 in mano

**Tutto visto funzionare sul telefono il 3 settembre 2026**, oltre al flusso
di primo avvio (sezione 2), mai passato da un emulatore.

- [x] ~~Lo scanner del codice a barre, con un prodotto vero.~~ I tre esiti
      diversi - prodotto gia' in libreria, prodotto in OpenFoodFacts, codice
      che nessuno dei due conosce.
- [x] ~~Il permesso della fotocamera, che viene chiesto per la prima volta.~~
- [x] ~~La ricerca dall'archivio in Alimenti.~~
- [x] ~~Due promemoria personalizzati.~~
- [x] ~~Le foto dei progressi su un secondo dispositivo.~~
- [x] ~~Il ridimensionamento, dal peso dei file in `documentDirectory/photos`.~~
- [x] ~~La trascrizione vocale su `gemini-3.5-flash-lite`.~~
- [x] ~~**La percentuale di cache in Impostazioni > Diagnostica.**~~ Letta con
      dati veri: **"non dichiarata"**, il caso previsto per
      `gemini-3.5-flash-lite` (vedi `CLAUDE.md` § Il prezzo del prompt
      dell'assistente) e non un difetto.

---

## 2. Il primo avvio

**Fatto il 3 settembre 2026**, esteso a sette passi il 4 settembre con la
scelta della lingua (`OnboardingLanguage`, vedi `CLAUDE.md` § Lingua).
Passi (`src/navigation/onboardingStack.tsx`, schermate `Onboarding*Screen` in
`src/navigation/screens/`): lingua, benvenuto con accesso/registrazione o
"Salta" di pari dignita', dati base (sesso/data nascita/altezza), peso,
attivita'/obiettivo, target giornalieri precompilati da `suggestTargets` e
modificabili, scelta del tema. Rilevazione del primo avvio e ripresa dal passo
esatto via `onboarding_step`/`onboarding_completed` in `settings`
(`src/stores/onboardingStore.ts`) - il primo locale, il secondo sincronizzato,
cosi' un secondo dispositivo sullo stesso account non lo rifa'.
`STORAGE_KEYS.FIRST_LAUNCH`, l'impalcatura morta che doveva servire a questo,
e' stata tolta invece di essere riusata.

---

## 3. Niente rilascio pubblico

**Deciso il 20 dicembre 2026.** KalTrack resta un'app personale: niente store,
niente abbonamento, niente funzioni AI a pagamento. Se un giorno uscirà, sarà
come **codice open source** che ognuno compila con la propria chiave, non come
APK distribuito.

Questa sezione conteneva il piano del rilascio a pagamento: proxy AI sul
backend, quota per utente, abbonamento sul server, Play Billing, prezzo, note
legali. Tutto quel lavoro **non si fa più** (vedi § 9), e con lui cade la
"data di scadenza" della chiave nel bundle: resta una scelta stabile, a una
condizione sola - **un APK compilato con la propria chiave non si dà a
nessuno**, perché la chiave si estrae in pochi minuti.

L'AI resta su Gemini, sul piano gratuito: costo zero. Il token a lunga durata
dell'abbonamento Claude (quello di `claude setup-token`) è stato valutato e
scartato: le condizioni di Anthropic lo riservano all'uso di Claude Code e
delle app di Anthropic, e non permettono di usarlo come motore di un'app
propria. Claude inoltre non accetta audio, quindi la trascrizione andrebbe
fatta comunque altrove.

- [x] ~~**Togliere il cancello a pagamento rimasto nel codice.**~~ Fatto il
      20 dicembre 2026: via la pagina dei piani (`Plans`),
      `useAiGate`/`useAiScreenGate` dai 9 punti d'ingresso, `aiEnabled`
      dall'app e `users.ai_enabled` dal server (migrazione di rimozione,
      rotta `PATCH /api/admin/users/{id}` e interruttore del pannello).
      L'AI ora si usa senza account. **La migrazione va deployata**: finché
      il server non la applica, `/api/me` manda ancora un campo che l'app
      ignora, senza danni.
- [ ] **Se si va in open source**, prima di rendere pubblico il repository:
      una licenza, un README che spieghi come compilarla con la propria
      chiave Gemini e il proprio backend (o senza), e un controllo della
      cronologia. Già verificato il 20 dicembre 2026: `.env`,
      `credentials.json` e il keystore sono gitignorati e `.env` non è mai
      stato committato. Da controllare il resto: l'indirizzo del server
      (`kaltrack.martin-trajkovski.it`) e i riferimenti a Koski nei documenti.

---

## 4. Stare dentro la quota gratuita di Gemini

**Attenzione: questa sezione diceva il contrario, e la correzione ne cambia la
priorita'.** Ci stava scritto "1.500 richieste al giorno contro le ~70 di un uso
normale, quindi non e' un problema finche' l'app resta su un telefono solo".
Quel numero e' falso.

Il limite del Free Tier e'
`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, un tetto giornaliero **per
modello**, e su `gemini-3.6-flash` vale **venti**. Misurato il 2 settembre 2026
leggendolo dal corpo di un 429: Google non lo pubblica, la pagina dei rate
limit rimanda ad AI Studio. `gemini-3.5-flash-lite`, che l'app usa oggi, ha un
tetto piu' alto - oltre 28 richieste in un giorno senza esaurirlo, valore
esatto non pubblicato - ed e' la ragione per cui e' stato scelto.

Con le ~70 richieste al giorno stimate qui sotto, **il tetto e' un problema
adesso, su un telefono solo**, non il giorno che si passa a consumo. E la cache
del 2 settembre non lo tocca: una richiesta cachata costa meno ma **conta come una
richiesta**.

Questo sposta le priorita' dentro la sezione. Il § 4.2 (trascrizione
on-device) e il § 4.3 (percorso deterministico) non sono piu' risparmio: sono
**le due voci che togliono richieste dal conto**, cioe' l'unica leva che agisce
sul limite vero. Il resto della sezione parla di costo per token, che conterebbe
solo pagando a consumo: con il rilascio abbandonato (§ 3) non succede, e quelle
voci restano qui solo per non riaprirle.

Una leva in piu', che esiste perche' la quota e' **per modello**: puntare le
tre voci di `MODELS` a modelli diversi somma i budget invece di dividerli. Oggi
puntano tutte a flash-lite perche' il suo tetto basta.

Il conto stimato per venti frasi e dieci foto al giorno e' **~$0,20 al giorno**
prima della cache del 2 settembre, **~$0,075-0,11** dopo - **contato su
`gemini-3.6-flash`**. Su flash-lite, che l'app usa, l'input costa il 40% e
l'output il 67%: circa la meta'. Quanto valga la cache su flash-lite non si sa,
perche' quel modello non dichiara i token cachati (vedi § 1). Restano tre voci
grosse, e due si tolgono con **funzioni native del telefono** invece che con un
modello.

### 4.1 Misurare prima di ottimizzare

- [ ] **Guardare Diagnostica dopo una settimana d'uso vero** prima di scrivere
      una riga di quel che segue. Il contatore c'e' da oggi
      (`ai_calls.cached_tokens`, `aiUsage`), e le stime qui sotto sono stime.
      La regola di questo progetto vale anche per il prezzo: **un numero non
      misurato e' un'ipotesi**.

### 4.2 La trascrizione on-device (il guadagno piu' grosso)

- [x] **Riconoscimento vocale nativo al posto della chiamata a Gemini.**
      Android ha `SpeechRecognizer`, iOS ha `SFSpeechRecognizer`; il ponte e'
      `expo-speech-recognition` (oggi in `package.json` c'e' solo
      `expo-speech`, che e' la voce in uscita, non l'ascolto).

      Toglie **venti richieste al giorno su settanta** e costa zero. Ma la
      ragione vera non e' il prezzo: **funziona senza rete**, e "in palestra il
      segnale non c'e'" e' una promessa gia' scritta in `CLAUDE.md`. Oggi
      l'assistente vocale e' l'unica parte dell'app che non la regge.

      Il costo: si perde il bias lessicale del `DOMAIN_PROMPT`
      (`src/ai/transcribe.ts`), che sta li' perche' senza di lui "bresaola"
      diventa "brasata" e "lat machine" diventa "la maschine". Quindi **a
      cascata**, non in sostituzione: nativo prima, Gemini quando il
      dispositivo non ha riconoscitore o non torna niente. Da provare con dieci
      frasi di dominio vere prima di decidere quale delle due vince.

      **20 dicembre 2026:** fatto, a cascata come previsto
      (`src/ai/transcriptionCascade.ts`, `src/hooks/useVoiceCapture.ts`,
      `expo-speech-recognition` 3.1.3). Un solo ascolto: il riconoscitore del
      telefono trascrive e intanto salva il WAV, e Gemini riceve quel file
      solo se il telefono non ha capito niente o non ha un riconoscitore.
      Lingua dell'app, sul dispositivo quando il modello è installato,
      altrimenti il riconoscitore in rete del sistema, che non tocca la quota.
      Il microfono parte anche senza rete e senza chiave: "8000 passi" detto a
      voce si registra offline. Da provare sul telefono: le dieci frasi di
      dominio, i numeri con la punteggiatura ("12.000"), e se Gemini accetta
      il WAV.

### 4.3 Le frasi che non hanno bisogno di un modello

- [x] **Un percorso deterministico davanti a `runAssistant`.** "8000 passi",
      "peso 78 e mezzo", "ieri 12000 passi" non sono comprensione, sono
      espressioni regolari: riconoscerle e costruire il `ToolIntent` a mano
      salta **l'intera chiamata**, non solo una parte del prompt.

      Il modello esiste gia' nel repository e funziona: `normalizeQuantities`
      (`src/ai/assistant.ts`) e tutto `resolveFood.ts`, che e' un matcher
      Levenshtein puro senza una riga di AI e regge il passaggio piu' delicato
      del flusso.

      **Solo l'inequivocabile**, e tutto il resto al modello: sbagliare qui
      scrive nel diario un dato falso in silenzio, che e' molto peggio di una
      chiamata pagata. Quanto valga dipende da che quota delle frasi vere sia
      di questo tipo, ed e' esattamente cio' che il punto 4.1 serve a sapere.

      **20 dicembre 2026:** fatto (`src/ai/quickIntent.ts`,
      `runQuickAssistant`). Passi e peso, con giorno facoltativo (oggi, ieri,
      l'altro ieri), in italiano e in inglese; la frase deve combaciare per
      intero, e tutto il resto va al modello. I negativi sono nei test (due
      misure insieme, "peso la pasta 80 grammi", libbre, "aggiungi 2000
      passi"). Vale scritta e detta.

### 4.4 L'etichetta nutrizionale e' OCR, non vision

- [x] **ML Kit on-device piu' un parser, al posto di `readNutritionLabel`.**
      Una tabella nutrizionale ha un formato fisso ("per 100 g", "Energia
      1.234 kJ / 295 kcal", "di cui zuccheri"): il testo lo estrae ML Kit sul
      telefono a costo zero, e il resto e' un parser in TypeScript con i suoi
      test.

      Il modello resta come rete di sicurezza quando il parser non riconosce la
      tabella. Guadagno minore degli altri due, ma e' la parte piu'
      **prevedibile** di tutto il flusso AI, cioe' quella che meno merita un
      modello.

      **20 dicembre 2026:** fatto (`src/ai/labelText.ts`,
      `src/ai/scanLabel.ts`, `expo-text-extractor`). Gemini resta il ripiego
      quando il telefono non legge kcal, proteine, carboidrati e grassi; senza
      chiave lo scanner funziona lo stesso e dice cosa manca. Due limiti
      misurati: un'etichetta a due colonne (per 100 g e per porzione) letta da
      Apple Vision torna in un ordine che il parser non appaia, quindi va a
      Gemini; e il modello di Android lo scarica Play Services, cosa che
      l'emulatore senza Play Store non sa fare - il plugin
      `plugins/withMlKitOcr.js` lo chiede all'installazione. Da provare sul
      telefono con tre confezioni vere.

### 4.5 Voci minori, elencate per non riaprirle ogni volta

- [x] ~~**Misurare `MAX_SIDE_PX` a 768 invece di 1024.**~~ Misurato il 30
      dicembre 2026 con `scripts/misura-foto.py`, quattro piatti: **resta
      1024**. I token sono identici (1.540 a entrambe le misure), quindi non
      c'è niente da guadagnare. Sui piatti semplici le kcal coincidono (682 e
      680); sulla colazione con sette cibi a 768 si perde il burro e l'hash
      brown diventa "bastoncini di pesce". Le etichette
      (`LABEL_MAX_SIDE_PX`) non sono state misurate.
- [ ] ~~Accorciare le description dei tool~~ **da non fare.** Stanno nel
      prefisso, dove costano un decimo, e tagliarle rischia di riportare il
      totale sotto i 4.096 token facendo pagare prezzo pieno a quel che resta.
      Vedi `CLAUDE.md` § Il prezzo del prompt dell'assistente.
- [ ] ~~`weeklyCoach` senza AI~~ **non ne vale la pena.** E' una chiamata a
      settimana, e i numeri li calcola gia' `src/domain/`: il modello scrive
      solo la prosa.
- [ ] **La stima da foto non e' cacheabile** e non c'e' niente da fare: il suo
      prefisso e' un prompt di 1.700 caratteri, mille token sotto la soglia.

### Cosa NON si scripta, per chiudere la domanda

La stima di un pasto da una foto (serve vision) e la comprensione di una frase
libera con tredici strumenti.

E **niente di tutto questo va in Python o PHP**: il telefono e' la fonte di
verita' e l'app deve funzionare senza rete, quindi uno script sul backend
Laravel vorrebbe dire mandare fuori i dati e perdere l'uso offline. Deve essere
TypeScript che gira sul dispositivo, come gia' fanno `normalizeQuantities` e
`resolveFood`.

---

## 5. Il gestionale del catalogo: cosa la Fase 1 ha lasciato aperto

**Fatto il 7 settembre 2026.** Sedici task hanno trasformato i cataloghi
comuni di `exercises` e `foods` da "tutto cio' che c'e' e' pubblico" a un
catalogo moderato: `uid` stabile, `status` (pending/published/rejected),
metadati di revisione e `deleted_at`; `instructions`/`photo` su `exercises`,
`barcode`/`off_id`/`image` su `foods`; gruppi muscolari e attrezzatura come
tabelle vere seminate dalle costanti dell'app; il comando `catalog:seed` che
carica i duecento esercizi e i centonovantatre alimenti dell'app sotto i loro
id parlanti; `POST /api/exercises` e `/api/foods` che creano `pending` invece
di pubblicare subito; gli endpoint `/api/catalog/*` per il pull incrementale
lato app e `/api/admin/*` dietro `EnsureAdmin` per la coda di revisione, il
CRUD di esercizi/alimenti/tassonomie/utenti e le statistiche;
`users.ai_enabled` (tolto il 20 dicembre 2026); il login di sessione del pannello (`POST /admin/login`),
separato da quello a token dell'app. Dettagli in `backend/README.md`
§ L'eccezione dichiarata.

**L'app e' stata toccata dall'8 settembre 2026, dalla Fase 3 del gestionale**
(piano in
`docs/superpowers/plans/2026-09-08-gestionale-fase-3-app.md`): consuma
`/api/catalog/*` con un pull incrementale, salva `catalog_uid` come identita'
stabile, legge le due tassonomie dal server invece che dalle costanti, e le
due stringhe del § 5.1 dicono di nuovo il vero. Il 9 settembre 2026 vi si e'
aggiunto anche l'interruttore AI lato app (§ 5.3), fuori dal perimetro
iniziale e voluto a fase gia' chiusa.

**Il gestionale e' in produzione dal 9 settembre 2026** (§ 5.4), e il
pannello ci si entra. Quel che resta aperto non e' piu' il deploy ne' la
configurazione, ma il **primo pull del catalogo da un telefono**: e' l'unico
pezzo del contratto che non ha ancora parlato con un server vero.

### 5.1 Una promessa che l'app fa e il server non mantiene piu'

- [x] ~~**Il testo sopra il campo del nome mente.**~~ Corretto l'8 settembre
      2026: `foods.catalog_notice` e `gym.catalog_notice` dicono ora che la
      voce nasce proposta e aspetta l'approvazione di un amministratore,
      in **entrambi** `it.json` e `en.json`.

### 5.2 Fase 2 del gestionale: il pannello

- [x] ~~**Il pannello vero, in React.**~~ Fatto l'8 settembre 2026: la SPA
      vive su `/admin` con le sue sette pagine - accesso, dashboard, proposte,
      esercizi, alimenti, tassonomie, utenti - coda di revisione compresa,
      CRUD di esercizi e alimenti con caricamento della foto, tassonomie,
      utenti con l'interruttore AI, statistiche della dashboard. Piano
      eseguito in `docs/superpowers/plans/2026-09-08-gestionale-fase-2-pannello.md`.

### 5.3 Fase 3 del gestionale: il lato app

- [x] ~~**Consumare `/api/catalog/*` invece del vecchio import.**~~ Fatto l'8
      settembre 2026: `src/services/catalogSync.ts` sostituisce
      `exerciseCatalog.ts`/`foodCatalog.ts` (ritirati) con un pull
      incrementale sul proprio cursore, dentro una finestra di un'ora e con
      cinque inneschi (avvio, ritorno in primo piano, giro periodico dei
      quindici minuti, accesso, bottone in Esercizi e Alimenti). Vedi
      `CLAUDE.md` § Il catalogo comune, dal telefono.
- [x] ~~**Salvare l'`uid` del catalogo lato app.**~~ Fatto l'8 settembre 2026
      (migrazione 019): `catalog_uid` e' l'identita', il nome normalizzato
      resta solo come ricaduta di un giro solo per le righe installate prima
      della migrazione. Vedi `CLAUDE.md` § L'unica cosa che esce verso i non
      amici.
- [x] ~~**Tassonomie dinamiche.**~~ Fatto l'8 settembre 2026 (migrazione 020):
      gruppi muscolari e attrezzatura sono tabelle vere, seminate una volta
      dalla migrazione e tenute aggiornate dal pull; l'app le legge dalla
      tabella e non piu' dalle sue costanti. Vedi `CLAUDE.md` § Il catalogo
      comune, dal telefono.
- [x] ~~**Le stringhe del § 5.1**~~, vedi § 5.1 qui sopra.
- [x] ~~**L'interruttore IA lato app.**~~ Fuori dal perimetro iniziale di
      questa fase, aggiunto il 9 settembre 2026 su richiesta a fase gia'
      chiusa: `users.ai_enabled` arriva da `GET /api/me`, ogni punto
      d'ingresso dell'AI resta visibile e toccabile, e senza il diritto il
      tocco naviga alla pagina dei piani invece di eseguire l'azione
      (`useAiGate`/`useAiScreenGate`, `src/hooks/useAiGate.ts`). **E' un
      cartello, non una serratura** - la chiave Gemini sta nel bundle e l'app
      chiama Gemini diretta, quindi si aggira ripacchettizzando l'APK. Tolto
      il 20 dicembre 2026 insieme al rilascio a pagamento (§ 3).

### 5.4 Un avviso di deploy che morde una volta sola

- [x] ~~**`SANCTUM_STATEFUL_DOMAINS` in produzione, e nessun test lo puo'
      dire.**~~ Verificato il 10 settembre 2026, e la prova non e' un test ma
      il pannello che funziona: l'accesso e le sue pagine mostrano i dati che
      arrivano da `/api/admin/*`. **E' la prova esatta di questa riga**, per
      come il difetto e' fatto: `POST /admin/login` passerebbe comunque -
      e' una rotta `web` e non guarda `sanctum.stateful` - mentre ogni
      chiamata successiva allega la sessione solo se l'host combacia con
      quell'elenco; se non combaciasse, `auth:sanctum` cercherebbe un Bearer
      che la SPA non ha e risponderebbe 401 su tutto. Verificati anche gli
      asset di `/admin`, che escono in `https://` sull'host vero: nessun mixed
      content, quindi tiene anche `trustProxies`.

      **Letto sul server lo stesso giorno, e sono a posto entrambe le vie**:
      `SANCTUM_STATEFUL_DOMAINS=kaltrack.martin-trajkovski.it` nel `.env` di
      produzione **e** `APP_URL=https://kaltrack.martin-trajkovski.it`
      allineato, quindi l'elenco ci ricadrebbe da solo anche senza la prima.
      Confermato sulla configurazione **effettiva** dentro il container e non
      solo sul file - `config('sanctum.stateful')` torna esattamente
      `["kaltrack.martin-trajkovski.it"]`: e' il controllo che
      `backend/README.md` § In produzione raccomanda, e l'unico che vede
      anche una config in cache.

      **Quel che di questa voce resta vero per sempre**, e vale per chi
      rifara' il server da zero: nessun test la intercetta. Laravel disattiva
      la verifica CSRF sotto `testing`, e l'host del client di test e' gia'
      nell'elenco di serie di Sanctum, quindi una produzione mal configurata
      passa comunque tutta la suite. `php artisan test` verde non e' la prova
      che questa riga sia a posto - lo e' solo un pannello che, dopo
      l'accesso, mostra dei dati.
- [x] ~~**Il gestionale non e' deployato.**~~ Deployato il **9 settembre 2026
      alle 12:13**, cioe' poche ore dopo la verifica che qui sopra trovava i
      404: quella fotografia era di quella mattina, non della giornata.
      Immagine `kaltrack-api` costruita a quell'ora, container su da allora e
      `healthy`. Verificato dall'esterno il 10 settembre: `/up` 200, `/admin`
      **200** con gli asset in `https://` sull'host vero (nessun mixed
      content, quindi tiene anche `trustProxies`), e
      `/api/catalog/exercises`, `/api/catalog/taxonomies`,
      `/api/catalog/foods` **401** - "non autorizzato" e non piu' "la rotta
      non esiste", cioe' le rotte ci sono e chiedono un token: la risposta
      attesa da fuori.

      Dal database di produzione, il 10 settembre: **21 migrazioni** applicate
      (quelle dell'immagine, non i sette residui inerti che il volume `/data`
      si porta dietro - la trappola del mount descritta in
      `backend/README.md` non e' scattata), **201 esercizi e 202 alimenti
      tutti `published`**, nessuna proposta in coda, 12 gruppi muscolari e 11
      attrezzature. Il primo pull da un telefono ha quindi qualcosa da
      scaricare: se torna vuoto, non e' perche' il catalogo e' vuoto.

- [x] **Il contratto non e' ancora stato provato contro il server vero.**
      Il 404 e' caduto, questa no: **nessun task della Fase 3 ha mai
      scambiato un byte con un server vero.** Ogni suite che parla con la
      rete mocka `apiRequest`, contro un mock scritto leggendo il controller
      a mano. Il pull incrementale, il cursore composto, i tombstone, le
      proposte per uid e le foto pigre sono corretti **contro quel mock**. Il
      primo pull da un telefono su un account vero e' anche il primo momento
      in cui si scopre se il contratto combacia davvero - e un 401 dall'esterno
      non lo dimostra, perche' e' la risposta che si ottiene prima di entrare
      nel merito.

      **20 dicembre 2026:** provato da un capo all'altro: app su emulatore
      contro il backend locale. Accesso, primo push (402 righe), pull del
      catalogo (201 esercizi su due pagine del cursore, 193 alimenti),
      confronto fra due account amici. Campi e tipi delle risposte combaciano
      con `src/api/catalog.ts` e `src/api/social.ts`. Trovato e corretto un
      difetto: una richiesta di amicizia con le maiuscole diverse ("Prova_B")
      non trovava l'utente.

---

## 6. Fase 4: i dodici attriti dell'uso quotidiano

**Fatto il 9 settembre 2026.** Dieci task hanno chiuso le dodici frasi che il
proprietario si e' segnato usando l'app per giorni - piano in
`docs/superpowers/plans/2026-09-09-fase-4-attriti-uso.md`, indagine in
`.superpowers/sdd/2026-09-08-gestionale-fase-3-app/fase-4-indagine.md` - piu'
tre difetti preesistenti trovati indagandole (§ 6.2).

- [x] ~~**Le schede non saltano piu' in cima quando se ne attiva una.**~~
      `listRoutines` non ha piu' `is_active DESC` nell'`ORDER BY`: attivare
      una scheda non riordina piu' l'elenco.
- [x] ~~**Le schede si riordinano trascinandole**~~, come i promemoria
      (migrazione 021, colonna `position` su `routines`, la matematica del
      trascinamento condivisa fra `RemindersScreen` e `RoutinesScreen` via
      `src/domain/reorder.ts`). La `position` e' seminata sull'ordine
      **alfabetico** che l'utente vedeva gia' (task 2 aveva lasciato
      `ORDER BY name ASC`), non su quello di creazione: seminare per
      `created_at` avrebbe riscritto l'elenco sotto il dito nello stesso
      aggiornamento che introduce il trascinamento.
- [x] ~~**Dallo storico passi si modifica una riga**~~, toccandola. Nasce
      qui la forma generica (`initialDate`/`initialValue` su
      `MetricEntrySheet`) che lo storico peso ha poi riusato senza modifiche.
- [x] ~~**Dallo storico peso, stessa cosa.**~~ Corretto anche un difetto
      preesistente, diventato portante da questo flusso: `setWeight` e
      `setSteps` a due argomenti azzeravano massa grassa, nota e provenienza
      (`source`, che finisce nel CSV esportato) invece di lasciarle come
      stavano. Ora un `COALESCE` le preserva quando non vengono passate
      esplicitamente.
- [x] ~~**Una pagina di resoconto delle calorie**~~, in sola lettura come le
      due gia' esistenti per peso e passi (`CaloriesHistoryScreen`).
- [x] ~~**Una voce libera si modifica**~~ (nome e valori assoluti, mai i
      grammi - la regola della fotografia, vedi `CLAUDE.md` § La
      composizione di una voce del diario). La prima implementazione
      azzerava zuccheri/grassi saturi/fibre/sale a ogni salvataggio anche
      senza toccarli: la review l'ha trovato come Critical e corretto prima
      della chiusura del task.
- [x] ~~**La ricerca alimenti trova anche il marchio.**~~ `LIKE` grezzo su
      `brand`, senza `brand_norm` ne' indice ne' migrazione - vedi § 6.1 per
      il perche' resta cosi'.
- [x] ~~**La foto di un alimento appena scattato si vede.**~~ Chiusa due
      volte, e la prima era sbagliata: si erano corretti due difetti veri
      (l'anteprima passa da `SyncedPhoto`, e `persistPhoto` verifica che
      l'archivio abbia davvero ricevuto il file) dedotti dal codice, senza
      mai riprodurre il sintomo - che e' rimasto intatto, e il proprietario
      l'ha rimandato indietro.
      La causa vera l'ha trovata l'emulatore: `PhotoTile` non disegnava
      **niente**, in nessuno stato - ne' la foto, ne' il bordo tratteggiato,
      ne' l'icona, ne' l'etichetta - perche' quella vista teneva
      `borderStyle: "dashed"` + `borderRadius` + `overflow: "hidden"`
      insieme. Su Android quei tre stili in una vista sola ne annullano il
      disegno; togliendone uno qualunque torna. Provato una variabile alla
      volta sull'emulatore, e la conferma che la catena a monte era sana e'
      la riga di Glide nel logcat: la foto veniva caricata dentro la vista
      (`[168x168] in 4.4 ms`) e nessuno la vedeva. Le due correzioni
      precedenti restano, perche' i loro difetti erano reali - solo che non
      erano questo.
- [x] ~~**Si scrive veloce e non si perde piu' niente.**~~ La diagnosi
      dell'utente ("cambia font") era sbagliata sul sintomo - nessun
      percorso di questa app puo' cambiare famiglia a runtime - ma il
      difetto vero c'era accanto: il testo in composizione dell'IME di
      Android sostituito quando React riscrive il `value` nativo in ritardo.
      `SearchBar` e' passata a `DraftTextInput`, come le altre otto
      superfici che condividono quel campo.
- [x] ~~**"Aggiungi blocco" diventa "Esercizio"**, "Modifica esercizio" /
      "Elimina esercizio" diventano "Modifica" / "Elimina"~~, e
      ~~**Backup si sposta in Impostazioni, Salute sotto App**~~ dov'era
      Backup.
- [x] ~~**La stellina AI sparisce da una voce libera.**~~ `is_estimated` era
      fisso a vero per qualunque voce, anche scritta a mano; ora dice il
      vero - falso quando la scrive l'utente, vero solo per quel che viene
      davvero da una stima da foto.

### 6.1 Deliberatamente rinviato, non dimenticato

- [x] **`brand_norm` con il suo indice** (task 5, la ricerca per marchio).
      SQLite e' gia' case-insensitive su ASCII, quindi un `LIKE` grezzo su
      `brand` basta per l'uso di oggi - un utente solo, poche centinaia di
      alimenti. Una colonna normalizzata e un indice hanno senso quando la
      tabella cresce abbastanza da farsi sentire, non prima: costruirli ora
      sarebbe ottimizzare una query che nessuno ha mai visto essere lenta.

      **20 dicembre 2026:** fatto comunque, perché la ricerca per marca non
      trovava "Nestlé" scrivendo "nestle": migrazione 022, `applyBrandNorms`
      all'avvio e dopo un ripristino, ricalcolo all'arrivo dalla
      sincronizzazione.
- [x] **Il punto di chiamata di `defaultSlug` non e' pinnato da nessun
      test.** `defaultSlug` (`src/domain/taxonomy.ts`) e' una funzione pura
      e ha i suoi test; il suo unico chiamante,
      `ExerciseFormSheet.tsx:104` (`editing?.muscle_group ?? defaultSlug(gruppi,
      DEFAULT_MUSCLE_GROUP)`), non ha `ExerciseFormSheet.test.tsx` che lo
      eserciti. Il caso che protegge - un amministratore ritira dalla
      tassonomia lo slug di default del seme, e il modulo deve cadere su un
      gruppo ancora vivo invece di selezionare uno slug che l'elenco
      disegnato non contiene - e' esattamente il tipo di regressione
      silenziosa che un refactor del foglio potrebbe rompere senza che la
      suite se ne accorga.

      **20 dicembre 2026:** pinnato da `ExerciseFormSheet.test.tsx`,
      verificato per mutazione.
- [x] **La stima da foto di `TodayScreen` non ha un pin dalla Fase 3.**
      `estimateFromPhoto` (`src/ai/estimateFromPhoto.ts`) ha una suite
      ampia come funzione pura; il suo chiamante,
      `TodayScreen.tsx:212`, non compare in nessun mock o assert di
      `TodayScreen.test.tsx`. E' la stessa classe di buco che ha permesso al
      ritiro di un modello di passare inosservato per sei settimane (vedi
      `CLAUDE.md` § Le vie per aggiungere al diario): la funzione era
      corretta e testata, e nessuno chiamava piu' quella funzione da uno
      schermo vero. Un test sul call site - anche solo "toccare la foto apre
      il foglio di stima con quel che `estimateFromPhoto` ha restituito" -
      avrebbe reso visibile un secondo ritiro nello stesso modo.

      **20 dicembre 2026:** pinnata in `TodayScreen.test.tsx`: la chiamata
      commentata fa cadere il test.
- [x] **Il trascinamento delle schede (task 10) non ha un test**: una
      gesture non gira in jest. Coperti invece per test la matematica
      (`movePosition`, `src/domain/reorder.ts`) e la scrittura
      (`reorderRoutines`). Da controllare col pollice, sul telefono:
      trascinare una scheda di due posizioni, uscire dalla schermata e
      rientrare - l'ordine deve tenere, e le righe non devono accavallarsi a
      meta' trascinamento (l'assunzione fragile e' l'altezza uniforme delle
      righe, misurata sulla prima); e che un tocco semplice apra ancora il
      modulo della scheda, coi due bersagli piccoli (attiva, cestino) ancora
      raggiungibili dentro l'area della gesture. Quest'ultimo punto e' stato
      corretto - il `GestureDetector` sta dentro `RoutineListItem` e avvolge
      solo il corpo della riga, cosi' una gesture non puo' attivarsi su una
      view che non copre - ma la correzione stessa non e' pinnata da niente,
      per lo stesso motivo: e' una gesture.

      **20 dicembre 2026:** provato sull'emulatore con `adb shell input
      motionevent`: tre schede, "Media" portata in cima, righe allineate anche
      con il badge della scheda attiva, l'ordine regge uscendo e rientrando, e
      un tocco semplice apre ancora il modulo.
- [x] **Tre imperfezioni del trascinamento, lasciate aperte per scelta** (la
      review del task 10 le ha classificate Minor, e nessuna perde dati).
      Stanno qui perche' chi le incontra creda a un difetto e vada a cercarlo:
      - il primo fotogramma dopo il caricamento disegna `EmptyState`, perche'
        `items` parte vuoto e lo riempie un effetto dopo il render che ha
        gia' i dati. Lo stesso schema c'e' da sempre in `RemindersScreen`;
      - una scheda aggiunta a elenco gia' montato entra animandosi dall'alto
        della lista, attraversando le altre: alla comparsa la sua posizione
        nello shared value non e' ancora scritta;
      - `rowHeight` si misura una volta sola sulla riga 0 e non si rimisura.
        La riga della scheda attiva porta un badge in piu', e il
        `numberOfLines={1}` non copre quel caso: con righe di altezza diversa
        il trascinamento salta.

      **20 dicembre 2026:** chiuse tutte e tre in `RoutinesScreen.tsx`: il
      primo fotogramma disegna i dati e non il vuoto, una scheda nuova parte
      dal suo indice, e lo slot è alto quanto la riga più alta e si rimisura a
      ogni layout (con un test che lo pinna).

### 6.2 I tre difetti trovati indagando, non fra le dodici voci

Chiusi il 9 settembre 2026 (task 11). Due erano regole che `CLAUDE.md`
dichiara e il codice non rispettava.

- [x] ~~**`reorderReminders` non scriveva `updated_at`.**~~ `reminders` sta
      in `SYNCED_TABLES` e il push seleziona le righe per `updated_at`:
      senza scriverlo, il riordino dei promemoria non si e' mai
      sincronizzato dal giorno in cui e' nato - riordinarli su un telefono
      lasciava l'altro con l'ordine vecchio per sempre, in silenzio. Corretto
      seguendo la forma che il task 10 ha dato a `reorderRoutines`.
- [x] ~~**L'ordine "prima il file locale, poi quello remoto" in
      `photoSync.ts` non era pinnato da nessun test.**~~ `CLAUDE.md` § Le
      foto lo dichiara load-bearing: invertirlo lascerebbe, in caso di
      interruzione a meta', un file locale che nessuna riga nomina piu' e
      che `uploadPendingPhotos` ricaricherebbe al giro dopo - una foto
      cancellata e rimessa all'infinito. Il test nuovo e' stato verificato
      per mutazione: scambiando le due righe in `photoSync.ts` la suite
      cadeva, come doveva.
- [x] ~~**Un commento stantio in `photoSync.test.ts`**~~ diceva ancora
      `orphanPhotoNames`, rinominato in `orphanPhotoUris` altrove - la
      differenza fra i due nomi non e' cosmetica, vedi `CLAUDE.md` § Le
      foto sul perche' quelle query tornano percorsi e non nomi.

---

## 7. Debiti tecnici

- [x] ~~**Nessuno cancella dal server le foto tolte dal telefono.**~~
      Chiuso dal 2 settembre 2026 (`5773520`), e questa voce era rimasta
      aperta per sbaglio: `collectOrphanPhotos` cancella prima il file locale
      e poi chiama `DELETE /api/images/{name}` per ogni orfana che il server
      ha. Le foto del catalogo restano escluse di proposito (§ Le foto in
      `CLAUDE.md`).
- [x] **Diciassette pacchetti fuori versione.** Undici `expo-*` e
      `react-native` 0.83.4 contro 0.83.10 sono patch, **da fare insieme alla
      prossima build nativa e non prima**: costringono a ricostruire. La coppia
      da guardare e' `jest` 30 con `jest-expo` 57 contro i ~29 e ~55 che l'SDK
      55 si aspetta: la suite gira, ma e' la stessa forma del guasto di
      `expo-blur` (un pacchetto per SDK 57 su un runtime 55).

      **20 dicembre 2026:** allineati con `npx expo install --fix`, compresi
      `jest` 29 e `jest-expo` 55, insieme alla build nativa delle due librerie
      nuove.
- [x] ~~**Sei file usano `expo-file-system/legacy`**, l'API deprecata.~~
      Passati tutti a `File`/`Directory`/`Paths` il 20 dicembre 2026.
      `PHOTOS_DIR` e `CATALOG_PHOTOS_DIR` restano stringhe con la stessa
      forma di prima (barra finale normalizzata), quindi i percorsi già
      salvati a database combaciano ancora. L'invio delle foto passa da
      `fetch` con `FormData`, perché la nuova API non ha `uploadAsync`; i
      test usano il finto disco di `src/__testing__/fakeFileSystem.ts`.
- [x] ~~**Il backup pre-deploy si fa a mano, e una volta e' venuto male.**~~
      Chiuso con il passaggio del backend su Koski. Il deploy passa dalla
      ricetta `ricetta_kaltrack` di `koski-ops` (`lib/deploy-ricette.sh`), che
      lancia `/usr/local/bin/kaltrack-backup` prima di pubblicare: nessun
      comando digitato a mano. Lo stesso script gira ogni notte alle 3:30
      (`/etc/cron.d/kaltrack-backup`), porta il file fuori dal volume in
      `/srv/backups/kaltrack` e ne tiene quattordici; il controllo `check-job`
      di KosClaw avvisa se il backup più recente ha più di 26 ore. La frase
      "il server non ha nessun backup" non vale più.
- [ ] **Un secondo ambiente (test).** Il backend e' uno solo: la scelta
      test/prod che `deploy.sh` propone viene dal template Dieffetech e non e'
      mai stata configurata (`.env.test` e `.env.prod` non esistono). Le
      migrazioni vanno dritte in produzione. **Se i dati sul server iniziano a
      contare, e' il primo debito da pagare.**

      **20 dicembre 2026:** preparato lato repository:
      `backend/docker-compose.test.yml` (progetto `kaltrack-test`, porta 8013,
      volumi suoi), provato in locale fino a `/up` 200 con le migrazioni
      applicate, e la ricetta `ricetta_kaltrack_test` in `koski-ops`. Manca la
      parte sul server - `.env.test`, nginx, DNS, `DEPLOY_APPS` - descritta in
      `backend/README.md` § L'ambiente di test, che si fa solo col tuo sì.
- [x] ~~**`accessibilityLabel` sta in 13 file su 134**~~. Chiuso il 12
      ottobre 2026 (`49a6503`): i bottoni a sola icona hanno ruolo ed
      etichetta (chiavi `a11y.*` in entrambe le lingue), gli interruttori
      espongono lo stato, e i testi tenui arrivano a 4,5:1 di contrasto. Oggi
      l'etichetta sta in 63 file.
- [x] ~~Il catalogo alimenti si pubblica ma non si scarica.~~ Risolto dall'8
      settembre 2026, sostituito invece che cablato: `importFoodCatalog` e
      `importCatalog` (`foodCatalog.ts`/`exerciseCatalog.ts`) sono stati
      ritirati insieme, e `catalogSync.ts` copre entrambi i cataloghi con lo
      stesso bottone (`CloudDownload`) in `ExercisesScreen` e `FoodsScreen`.
      Vedi § 5.3 e `CLAUDE.md` § Il catalogo comune, dal telefono.
- [x] ~~Il catalogo non ha moderazione.~~ Risolto lato server il 7 settembre
      2026 dalla Fase 1 del gestionale (§ 5): una voce nasce proposta e un
      amministratore la approva o la rifiuta da una coda di revisione. Il
      lato app che restava aperto - § 5.1 e § 5.3 - e' chiuso anche lui
      dall'8 settembre 2026.
- [x] ~~**`src/i18n/locales/en.json` non ha ancora tutte le chiavi di
      `it.json`**~~. Completo dall'8 settembre 2026, e `src/i18n/keys.test.ts`
      confronta le due lingue in tutti e due i versi: una chiave nuova
      scritta in una lingua sola fa cadere la suite (`CLAUDE.md` § Lingua).
- [ ] **Aggiungere una lingua non finisce in `src/i18n/`.** I messaggi di
      validazione del backend passano da `lang/it/` e `lang/en/`, scelti da
      `SetLocaleFromHeader` in base a `Accept-Language` - che oggi accetta solo
      `en`/`it` (`backend/app/Http/Middleware/SetLocaleFromHeader.php:31`).
      Una lingua nuova va aggiunta li' **e** in un `lang/<lingua>/validation.php`
      **completo**: Laravel ha un default di serie solo per l'inglese
      (`vendor/laravel/framework/.../lang/en`), per qualunque altra lingua
      senza quel file ogni chiave assente cade sul `fallback_locale` e mischia
      le lingue nello stesso messaggio - si parte copiando la struttura di
      `lang/it/validation.php`, gia' completo.
      Due messaggi bypassano comunque il sistema e restano in italiano a
      prescindere da `Accept-Language`, da sistemare insieme (chiave di
      traduzione invece di stringa hardcoded):
      `backend/app/Http/Requests/RegisterRequest.php:42-45`
      (`handle.regex`/`handle.unique`) e `backend/app/Rules/UniqueHandle.php:30`
      (`$fail('Questo nome utente e\' gia\' preso.')`).

      **20 dicembre 2026:** i due messaggi del nome utente ora passano da
      `validation.custom.handle.*`, e con loro "Non puoi aggiungere te stesso"
      delle amicizie, che usciva in italiano anche in inglese. Resta vero il
      resto della voce: una lingua nuova va aggiunta anche lì.

---

## 8. Decisioni aperte

- [ ] **La palla dell'assistente che si muove con la voce.** Il microfono
      virtuale dell'emulatore riporta `0.000` fisso anche con
      `-allow-host-audio`: il collegamento e' verificato, la reazione al volume
      no. Va vista sul telefono.
- [ ] **Provare il confronto con dati veri.** Sul server c'e' di nuovo **un
      solo utente**: il secondo (`MartinKoski`, un account di prova) e' stato
      cancellato il 10 settembre 2026 su richiesta, con i suoi 524
      `sync_records`, il suo token e l'amicizia accettata che lo legava
      all'admin. Serve quindi ancora un secondo account, e serve **con dei
      dati dentro**: il confronto legge quel che l'altro condivide, quindi un
      account vuoto appena registrato mostra trattini e non prova niente. Passa i test, ma la lezione del progetto e' che i difetti seri
      escono aprendo l'app.

      **20 dicembre 2026:** provato in locale con due account amici e i dati
      condivisi: il confronto risponde nella forma che l'app legge, e il peso
      non esce. Sul server vero resta un utente solo.

---

## 9. Fuori scope per scelta

Non sono dimenticanze e non vanno riaperte senza una ragione nuova.

- **Rilascio pubblico e funzioni AI a pagamento**, deciso il 20 dicembre
  2026 (§ 3). Con loro: proxy AI sul backend, quota per utente, abbonamento
  sul server, Play Billing, prezzo, informativa privacy e termini di servizio.

- **Passi su iOS (HealthKit).** L'innesto e' pronto: l'interfaccia
  `HealthProvider` in `src/services/healthConnect.ts`.
- **Verifica email e recupero password automatico.** Al loro posto c'e' il
  reimposta password dell'amministratore.
- **Classifiche fra piu' persone**, e un vincitore sul confronto delle calorie.
  Vedi la sezione 9.2 della spec: mangiare piu' o meno di un'altra persona non
  e' meglio ne' peggio, e una spunta sarebbe un consiglio sbagliato.
- **Il target web.** Niente `react-native-web`, ed e' il motivo per cui
  `expo-doctor` resta a 18 su 20 di proposito.
- **Il microfono in palestra, e con lui l'inserimento vocale delle serie.**
  Deciso il 3 settembre 2026: l'AI in palestra resta solo `create_routine`
  (generazione scheda su richiesta, gia' com'e' oggi da `GenerateRoutineScreen`).
  `AssistantButton` resta su Oggi. `create_exercise` e `log_workout` restano
  nel registro degli strumenti ma non diventano un percorso da costruire.
