# Schedule Creator card

## Installazione

Serve Home Assistant 2026.9.2 o successivo. Dalla 2026.11 il Marketplace è
integrato e sostituisce HACS; sulle versioni precedenti si usa HACS.

1. Cerca **Schedule Creator** in **Impostazioni → Marketplace** e installa la
   release più recente.
2. Non serve altro per la card:
   è inclusa nella stessa integrazione; non aggiungere un repository
   dashboard separato. Riavvia Home Assistant dopo il download.
3. In **Impostazioni → Dispositivi e servizi → Aggiungi integrazione**, cerca
   **Schedule Creator** e completa il modulo. Serve anche quando i file sono
   gia installati: crea il config entry e avvia il backend.
4. Dalla 0.3.5 la card si carica **da sola** in tutte le dashboard: non serve
   aggiungere una risorsa. Se in **Impostazioni → Dashboard → ⋮ → Risorse**
   esiste già `/schedule_creator/frontend/schedule-creator-card.js` (con o senza
   `?v=`/`hacstag`), può restare o essere rimossa: tutti gli URL caricano lo
   stesso bundle una volta sola.
5. Modifica una dashboard, scegli **Aggiungi scheda → Manuale** e incolla:

   ```yaml
   type: custom:schedule-creator-card
   title: Schedule Creator
   ```

Se Home Assistant non mostra la scheda, apri direttamente l'URL della risorsa
nel browser: deve restituire JavaScript, non 404. Controlla che l'integrazione
sia stata configurata e avviata, quindi ricarica la pagina; sulla app mobile
ricarica la dashboard o svuota la cache frontend. Se appare `not_loaded`,
controlla **Dispositivi e servizi**: i soli file scaricati non creano il config entry.
Una configurazione nuova e vuota mostra un calendario vuoto: crea un profilo,
poi un gruppo e uno schedule dalla card. La vecchia weekly-schedule-card resta
installata e puo stare nella stessa dashboard.

## Aggiornamenti senza interventi manuali (0.3.5)

L'URL `/api/schedule_creator/frontend/schedule-creator-card.js` restituisce un
piccolo loader mai memorizzato in cache (`Cache-Control: no-store`) che importa
`/schedule_creator/static/schedule-creator-card.js?v=<hash del contenuto>`.
Dalla 0.4.5 il loader sta sotto `/api/`: il service worker del frontend di
Home Assistant risponde a tutti gli altri file dalla sua cache (e poi la
aggiorna), quindi a ogni nuova visita tornava la versione precedente della
card fino a un Ctrl+Maiusc+R. Il vecchio URL
`/schedule_creator/frontend/schedule-creator-card.js` resta valido e importa
soltanto il loader sotto `/api/`: anche una sua copia vecchia in cache è
corretta.
Quando un aggiornamento sostituisce il bundle, l'hash cambia e il browser scarica la nuova
card al successivo caricamento della pagina, senza modificare risorse o `?v=`.
La card confronta la propria versione con `integration_version` del backend:

| Situazione | Cosa fare | Messaggio nella card |
|---|---|---|
| Solo la card è cambiata (stesso Python) | Ricaricare la pagina | Nessuno, dopo il refresh |
| Nuovo codice Python scaricato | **Riavviare Home Assistant** (non serve riavviare il Raspberry) | «Riavvia Home Assistant…» finché il backend in esecuzione è più vecchio |
| Pagina aperta da prima dell'aggiornamento | Ricaricare la pagina / app | «Ricarica la pagina…» |
| Ricarica dell'integrazione da Dispositivi e servizi | Utile solo per riavviare il runtime; **non** importa nuovo codice Python | — |

Ogni release di Schedule Creator include codice Python, quindi dopo un
aggiornamento serve un riavvio di Home Assistant: è il limite del
caricamento dei moduli Python in HA, non aggirabile in modo sicuro. Dopo il
riavvio basta ricaricare la dashboard; non servono più `?v=` né cancellazioni
della cache. Il primo passaggio alla 0.3.5 richiede ancora riavvio e refresh.

## Contratto tecnico

### Automazioni, script e voce 0.3.17

Ogni profilo e ogni schedule è anche uno `switch` (profilo attivo, schedule
abilitato) e c'è `sensor.schedule_creator_next_slot` con l'inizio della prossima
fascia. Servizi: `schedule_creator.set_profile` (profile, active),
`set_schedule` (schedule, enabled), `start_timer` (entity_id, duration, action,
data, mode `apply_now`/`apply_at_end`), `cancel_timer` (entity_id). Profili e schedule per nome (maiuscole
indifferenti) o ID. Esempio: quando esce l'ultima persona,
`schedule_creator.set_profile` con `profile: Fuori casa`.

### Lingue 0.3.16

Le card seguono la lingua dell'utente di Home Assistant: italiano, inglese,
francese, tedesco e spagnolo (altre lingue → inglese). Ogni card accetta
`language: it|en|fr|de|es` per forzarla. Anche la notifica di stato persistente
e la configurazione dell'integrazione sono tradotte. I testi sono in
`frontend/src/i18n-strings.js`, con il testo italiano come chiave.

### Import da file 0.6.0

**Manutenzione → Importa schedule** accetta anche un file
`schedule_creator.import` (formato semplice senza ID, revisioni e date, per
esempio scritto da un assistente IA: vedi [ai-assistant.md](ai-assistant.md)).
Home Assistant lo completa e lo controlla (`schedule_creator/import/file/preview`,
nessun salvataggio), la card mostra l'anteprima o il campo sbagliato
(`profiles[0].groups[0].schedules[0].time_slots[0].start: …`), poi
`schedule_creator/import/file` lo aggiunge in un profilo **disattivato**. Un nome
già usato riceve un numero, «(2)».

### Import dalla weekly-schedule-card 0.3.12

**Manutenzione → Importa schedule** (anche scegliendo il file in
*Ripristina backup*). Serve il file di **Gruppi → Manutenzione → Salva
configurazione** della WSC (`schema: weekly-schedule-card/backup`, `version: 1`).

- Ogni profilo WSC diventa un nuovo profilo **disattivato** (se il nome esiste
  già si aggiunge «(WSC)»), con gruppi, colori e nomi delle entità.
- Azioni: il clima diventa uno stato desiderato (modalità, temperatura,
  ventola, swing); tende e valvole mantengono apri/chiudi/posizione; l'azione
  "alla fine" della WSC diventa l'azione finale.
- Condizioni WSC (con isteresi, E/O) e condizioni di Scheduler diventano
  condizioni di Schedule Creator. Quelle su un attributo non sono supportate:
  lo schedule viene importato **disattivato** con una nota.
- Non importati: schedule una tantum, orari alba/tramonto. "Giorni lavorativi"
  diventa lun–ven; i periodi con data di inizio/fine vengono ignorati (nota).
- L'anteprima mostra per ogni schedule: pronto, da controllare, disattivato o
  non importato, con il motivo.
- La WSC e Scheduler non vengono toccati: **spegnere i loro schedule prima di
  attivare il profilo importato**, altrimenti i comandi arrivano due volte.

Le serrature (`lock.*`) hanno i comandi Blocca / Sblocca (lo sgancio `open`
resta un'azione Pro); nelle condizioni: bloccata, sbloccata, inceppata (#109).

Le valvole (`valve.*`) ora sono gestite nell'editor come le tende
(apri, chiudi, ferma, posizione).

### Card serpentina e anello 0.3.11

Quarta e quinta card nello stesso file JS (mockup D ed E), sola lettura, tutti i
profili attivi, un percorso/anello per dispositivo:

```yaml
type: custom:schedule-creator-serpentine-card   # oppure schedule-creator-ring-card
title: La settimana                # facoltativo
entities: [climate.camera, cover.camera]   # facoltativo: filtro e ordine
max_lanes: 6                       # facoltativo, massimo 8
edit_path: /lovelace/schedule      # facoltativo: vista con la card principale
```

- **Serpentina**: Lun → , Mar ← …; ogni giorno è un rettilineo 02–22 e le due
  ore attorno alla mezzanotte stanno nella curva, così le fasce notturne la
  seguono senza spezzarsi. Le corsie restano parallele anche in curva.
- **Anello**: 7 settori in senso orario da lunedì in alto, un anello per
  dispositivo; lo spazio tra i settori è la mezzanotte. Al centro cosa sta
  succedendo ora (o la prossima fascia).
- Stati: in corso (alone/bordo verde), in pausa per condizione (tratteggio
  ambra), Quick Timer (verde), linea rossa dell'ora.
- Toccando una fascia compare il dettaglio con **Modifica**: se nella stessa
  vista c'è la card principale apre il suo editor (evento
  `schedule-creator-edit`), altrimenti va a `edit_path?sc_edit=<id>` e la card
  principale di quella vista apre lo schedule. Senza nessuna delle due il
  pulsante non compare.

### Card timeline per entità 0.3.9

Terza card nello stesso file JS (mockup direzione B):

```yaml
type: custom:schedule-creator-timeline-card
title: Oggi                         # facoltativo
entities: [climate.camera, cover.camera]   # facoltativo: filtro e ordine
```

Una riga per dispositivo con la barra 00–24 del giorno scelto (Lun…Dom della
settimana corrente), costruita con gli schedule di **tutti i profili attivi**
insieme; stato a fianco (in corso fino alle…, in pausa per condizione, timer,
prossima fascia), linea dell'ora sul giorno di oggi, blocchi climate colorati per
temperatura, timer rigati. Sola lettura: le modifiche restano nella card principale.

### Card Quick Timer separata 0.3.8

Nello stesso file JS (nessuna risorsa in più) c'è `custom:schedule-creator-quick-timer-card`,
come la quick-timer card della weekly-schedule-card:

```yaml
type: custom:schedule-creator-quick-timer-card
entity: climate.camera        # facoltativo: senza, la card mostra una lista cercabile
title: Timer                  # facoltativo
presets: [5, 15, 30, 60]      # facoltativo, minuti
```

Mostra lo stato attuale, "Durante il timer" (stessi controlli dell'editor:
modalità climate, temperatura −/+, ventola, luminosità, posizione…), "Per quanto"
(durate rapide, cursore e minuti, oppure "Fino alle" un orario) e un pulsante che
riassume l'azione ("Freddo 23° per 30 minuti"). Con un timer attivo mostra il
conto alla rovescia e "Annulla"; alla scadenza il backend ripristina lo stato
precedente. I timer sono gli stessi della card principale; utenti non admin li
vedono soltanto. Editor visuale: titolo, entità, durate rapide.

### Grafica "Agenda viva" 0.3.7

Scelta del proprietario tra tre direzioni (mockup: https://claude.ai/artifact/RuCLR9CE1dnWvoVjGhw7Z8).
- Intestazione con giorno/ora nel fuso di HA e numero di fasce in corso; profili
  in un selettore a segmenti.
- Riquadri "Adesso": fasce in corso (azione, fino a quando) o in pausa
  (condizione falsa / priorità a un altro controllo) e Quick Timer attivi.
- Settimana: colonna di oggi evidenziata, linea dell'ora, blocchi climate colorati
  per temperatura (azzurro → arancio), bordo verde sulla fascia in corso,
  tratteggio su quella in pausa; legenda. Si aggiorna a ogni minuto.
- Editor: pannello dal basso sul telefono; dispositivi a pillole; temperatura
  con − / + e valore grande; "Alla fine", "Condizioni", "Notifiche", "Altre
  opzioni" come righe riassuntive apribili; "Salva schedule" a tutta larghezza.
- Condizioni: "Diventa vera dopo" e "Torna falsa dopo" (vedi `websocket-api.md`).

### Editor schedule 0.3.6

- **Fasce**: barra 00–24 per ogni fascia con gli altri schedule delle stesse
  entità (e le altre fasce) sui giorni scelti. Trascina la fascia o le maniglie;
  aggancio magnetico a inizi/fini degli altri blocchi, passo 5/10/15/30 min.
  Orari sempre modificabili nei campi. Scorciatoie Tutti/Feriali/Weekend e giorni
  a pallini. «Fascia successiva» parte dalla fine della precedente. Le fasce oltre
  la mezzanotte si modificano dai campi.
- **Condizioni**: prima l'entità, poi solo i confronti adatti: sensori numerici
  (> ≥ < ≤ tra, con unità e isteresi proposta: 0,5° per temperature, 2 per %,
  altrimenti ~5% della soglia), on/off per binary_sensor/input_boolean/switch,
  opzioni per input_select, modalità HVAC per climate, casa/fuori per persone.
  «Deve restare vera per» (Subito…30 min) = durata minima anti-oscillazione.
  Con più condizioni: «Tutte» o «Almeno una». Gli attributi (es. temperatura
  attuale del climate) non sono supportati dal motore: usare il sensore.
- **Notifiche**: notifica persistente di stato per tutta la fascia; pulsante
  «Apri questa dashboard» per aprire la card toccando le notifiche.
- **Gruppi/profili**: icona da griglia e colore da tavolozza (+ colore libero).
- **Quick Timer**: entità cercabile per nome o ID.

### Editor azioni, suggerimenti e manutenzione 0.3.5

- Climate: pulsanti modalità HVAC con icone, temperatura con cursore e campo
  numerico, ventola a chip; preset e swing in «Altre opzioni». Con «Spento»
  restano solo i pulsanti. Inizio, fine e Quick Timer salvano un unico
  `apply_state` (vedi `websocket-api.md`). Le azioni precedenti con
  `set_temperature`/`set_hvac_mode` si riaprono negli stessi controlli.
- Climate con preset (es. Home, Away, Sleep): il pulsante «Solo preset» salva
  `climate.set_preset_mode` con il solo preset; modalità, temperatura e
  ventola restano quelle del dispositivo (#100).
- Il preset in «Altre opzioni» parte su «Non cambiare» e si invia solo se
  scelto: `scene.apply` lo applica dopo la temperatura, e un preset (anche
  `none` del `generic_thermostat`) la sostituirebbe (0.9.3).
- Luci: Acceso/Spento e cursore luminosità (1–100%), colore o temperatura
  colore se supportati. Tende: Apri/Chiudi/Posizione/Ferma con cursore
  percentuale. Ventole: velocità in percentuale e preset. La fine può essere
  «Nessuna azione».
- Il nome dello schedule e i testi delle notifiche vengono proposti da entità,
  azione e fascia e si aggiornano finché non li modifichi; «Suggerisci»
  ripropone il nome. Negli schedule esistenti i testi non cambiano da soli.
- «Gestisci schedule» usa righe compatte. «Panoramica profili e interazioni»
  mostra stato e tipo dei profili e le entità comandate da più profili.
  L'ordine dei profili/gruppi serve solo a disporli nell'elenco.
- «Manutenzione»: Salva backup (file JSON), Ripristina backup con anteprima e
  controllo delle entità mancanti, RESET con conferma scritta.

### Vista ed editor 0.3.3

La vista principale è una settimana tipo con colonne lunedì–domenica e asse
00:00–24:00. Posizione e altezza rappresentano inizio e durata; sovrapposizioni
affiancate, fasce notturne divise alla mezzanotte. Clicca una fascia per aprire
l'editor. La lista completa è raccolta in **Gestisci schedule**. Su schermi
stretti si scorre la griglia orizzontalmente. Date speciali/condizioni restano
nelle opzioni: la griglia non promette esecuzione in una data specifica.

Profili, gruppi, schedule e timer si modificano in popup modali; Esc o Annulla
chiudono, Salva invia tramite il backend. Errori e bozza restano nel popup.
Focus e scroll vengono mantenuti durante i cambi dei controlli. Una preview
con dati fittizi è disponibile in `frontend/preview.html`.

The integration includes a separate Lovelace card derived from the
weekly-schedule-card visual style. It does not register or modify the original
card. Since 0.3.5 the integration loads the card automatically (frontend extra
module); an existing Lovelace resource with URL
`/schedule_creator/frontend/schedule-creator-card.js` keeps working and is no
longer required. That URL serves an uncached loader importing the bundle by
content hash, so HACS updates reach the browser after a page reload. The card
compares its version with the running backend and explains whether to reload
the page or restart Home Assistant (see "Aggiornamenti senza interventi manuali").
A server response with code
`unknown_command` requires checking the backend integration version and a full
Home Assistant restart. The text `Method not implemented.` alone does not
identify a backend problem. Expand **Dettagli errore** and copy its text: the
report includes card/HA versions, the failing phase, command, server
acknowledgement, error code and available stack. It does not include the schedule
payload, configuration snapshot or authentication data. If the server already
acknowledged the save, reload the dashboard before creating another schedule.

Then add a manual dashboard card:

```yaml
type: custom:schedule-creator-card
title: Schedule Creator
```

The resource is registered by the integration's global setup. Install this
repository as a HACS **integration**, not as a frontend card. The generated JS
asset ships inside `custom_components/schedule_creator/frontend/`. The source
and its dependency-free build are in `frontend/`; run `npm run build` there if
changing them. Registration is idempotent during config-entry reloads; an HA
restart is needed after the first install to load the static route and new JS.

| UI field | Backend source | Conversion or limit |
|---|---|---|
| Profile chips | `config.profiles`, `active_profile_ids` | Uses profile `active`; chips select a view, never activate a profile |
| Group tabs | `config.groups` | Filtered by `profile_id`; when no group, shows all schedules for profile |
| Entity labels | `config.schedules[].target_entity_ids` | Text only; no HA schedule-switch discovery |
| Weekly blocks | `config.schedules[].time_slots[]` | `weekdays` 0–6 Monday–Sunday, local `start` and `end`; overnight slots show start/end label on starting day |
| Runtime line | `runtime_summary`, `quick_timers`, `operational` | Active timer and lease/occurrence projections; no snapshots |
| Live changes | `subscribe_runtime` → `get_state` | Runtime and config revisions invalidate the state |

The card subscribes before its first read, refetches after an event during an
in-flight request, releases the listener on removal and rereads after a new HA
connection. HTTP serves the JS with cache headers disabled. On reload, refresh
the browser if the old bundle remains cached.

The dashboard card supports profile, group and schedule CRUD and Quick Timer.
Its Lovelace card editor changes only the title. No legacy helper, automation,
reset or migration action runs.
Running legacy and new schedules against the same devices may cause competing
commands; use separate entities while evaluating the new integration.

Validation: Node adapter tests and generated bundle syntax; Python lint and HA
CI. Browser smoke test in an actual HA dashboard (old and new cards together,
empty/populated state, theme/mobile, disconnection) remains to be done on an
installation; the Node tests use a mocked HA connection.

## Frontend 1–9 (versione successiva)

La card ora gestisce profili, gruppi, schedule e timer tramite i comandi WebSocket
amministrativi. Il titolo nella configurazione della card rimane modificabile
mentre Home Assistant aggiorna lo stato. Scegli un profilo, crea un gruppo con
entità reali, poi uno schedule; il profilo nuovo parte inattivo e va attivato.
L'intervallo è nell'ora locale configurata in Home Assistant, con giorni ISO
0–6 (lunedì–domenica). Fasce e condizioni sono modificabili tramite controlli nella card. Ogni nodo condizione può indicare operator, entity_id, value,
lower, upper, children, minimum_duration_seconds e hysteresis secondo il
modello; sono supportati state_equals, state_not_equals, numeric_greater,
numeric_greater_or_equal, numeric_less, numeric_less_or_equal, numeric_range,
available, and e or. Si possono modificare anche policy, date e notifiche.
Per un'azione che non rientra nei comandi comuni, scegliere **JSON avanzato**:
`{"domain":"switch","action":"turn_on","data":{}}`. Non inserire ID di
entità in `data`: il server usa gli ID del gruppo. La modifica di uno schedule
preserva le proprietà avanzate e le fasce aggiuntive nella bozza. La modalità Pro resta disponibile per azioni e configurazioni personalizzate.
Dalla 0.9.4 i controlli riscrivono un'azione salvata solo con i valori che aveva:
ventola, swing e preset partono da «Non cambiare» e i valori assenti sono dietro
«Imposta anche». Se i controlli non possono riprodurla esattamente (per esempio
`set_temperature` senza modalità, o un'opzione che il dispositivo non offre) si
riapre come Pro; modificare il JSON mette la spunta da sola.
Guida per utenti e AI: [pro.md](pro.md) (in inglese); `tests/test_pro_docs.py`
controlla che ogni blocco `json` della pagina sia accettato e che azioni e campi
esistano in Home Assistant. Immagine: scena `pro` di `preview.html`.

`get_state` ora restituisce `quick_timers` (solo attivi: id, entity_id, state,
expires_at, action) e `operational` (occorrenze attive/sospese: id, schedule_id,
state, condition_branch, end_utc; lease: entity_id, controller_type, state).
Queste proiezioni sono leggibili da tutti gli utenti autenticati, come la
configurazione. Non includono snapshot, giornale delle operazioni o errori interni.
Il conteggio `runtime_summary.quick_timers` include anche timer terminali;
l'elenco attivo è distinto. L'assenza di un motivo verificabile appare come
«stato non disponibile». La subscription runtime esistente aggiunge eventi
`{"config_revision": N}` dopo i commit della configurazione; il payload
runtime `{"revision": N}` e la risposta iniziale restano compatibili.

Un account non admin può leggere ma non modificare. Un conflitto di revisione
aggiorna i dati, conserva la bozza e richiede conferma prima di ritentare.
La UI visualizza l'esito del commit; le azioni fisiche successive sono gestite
dal backend e vanno verificate nell'entità di Home Assistant. Il countdown del
timer è solo visuale. Non è prevista importazione automatica dalla vecchia
weekly-schedule-card; per prove parallele usa entità distinte.

Prove locali: `cd frontend && npm run build && npm test` (mock WebSocket).
Smoke su Home Assistant reale, incluse azioni su dispositivi, smartphone e
convivenza con la vecchia card: in attesa della prova dell'utente.


## Correzioni 0.2.1 dopo la prova HA

- Nei nuovi gruppi e nei timer compaiono switch/input_boolean, luci, climate,
  ventole e cover, purché HA esponga i servizi del dominio. Sensori e automazioni
  non sono nuove destinazioni selezionabili. Eventuali entità già memorizzate ma
  non disponibili restano riconoscibili durante la modifica, senza perdita muta.
- La ricerca filtra davvero nome e ID: la regola CSS `hidden` prevale sul layout.
- Uno schedule propone soltanto le entità del proprio gruppo. Un singolo schedule
  usa un tipo di dispositivo; un gruppo può contenere tipi diversi.
- Switch: ON/OFF. Luci: ON/OFF e, se supportati, luminosità, colore RGB o Kelvin.
  Climate: modalità disponibili, temperatura (anche intervallo), modalità ventola
  e preset. Fan: ON/OFF, percentuale e preset. Cover: apertura/chiusura/stop/posizione.
  I parametri appaiono solo quando pertinenti al comando e alle capability.
  Per climate temperatura e modalità possono condividere un comando; la velocità
  ventola è un comando separato, secondo il contratto corrente del backend.
- Fasce multiple, albero condizioni E/O e confronti, durata minima, isteresi,
  notifiche e destinazioni si configurano con campi e pulsanti. I sensori sono
  ammessi nelle condizioni, dove vengono letti e non comandati.
- JSON è confinato a sezioni Pro richiuse di default, con attivazione esplicita.
  Azioni personalizzate esistenti sono conservate; rinominare lo schedule non
  riscrive il payload dell'azione. Una bozza usa la revisione della sua apertura.

Verifica automatica: test DOM sul bundle distribuito e test HA che crea profilo,
gruppo e schedule via WebSocket, chiude il client, avanza l'orologio nel fuso
Europe/Rome e verifica ON/OFF attraverso servizi switch registrati nel test.
Questa è una simulazione HA, non una prova sui dispositivi dell'utente.

Prova personale 0.2.1: aggiorna HACS, riavvia HA e ricarica la dashboard. Ripeti
prima gruppo/ricerca (punto 4), schedule ON/OFF imminente con profilo attivo (5)
e timer (7). Poi luce e climate con i comandi effettivamente supportati.

## Revisione grafica 0.3.0

La card usa colori e caratteri del tema Home Assistant. La settimana diventa
un'agenda verticale quando la card è larga al massimo 600 px, anche dentro
una dashboard desktop a colonne. Profili e gruppi restano scorribili; gestione
e attività sono sezioni espandibili. Gli editor mantengono le API esistenti.

Anteprima riproducibile: dalla radice del repository avvia
`python -m http.server 8765`, poi apri `http://localhost:8765/frontend/preview.html`.
La pagina usa dati fittizi, consente il cambio tema e disabilita i salvataggi.
