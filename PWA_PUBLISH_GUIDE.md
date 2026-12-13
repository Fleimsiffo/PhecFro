# PhecFro — pubblicazione GitHub Pages

Il sito pubblicato è https://fleimsiffo.github.io/PhecFro/ .

## Build

Dalla cartella `app/`:

```powershell
python build.py
```

La build ricrea `app/dist/` con l'intera shell deployabile: `index.html`,
CSS/JS della root, `src/**`, `manifest.webmanifest`, `manifest.json`,
`sw.js`, `icons/` (180/192/512/maskable 512 quadrate) e `screenshots/`
(wide/narrow, incluse le varianti 1280x720 e 720x1280 per la richer
install UI). La build fallisce se un asset dichiarato nel manifest ha
dimensioni PNG diverse da `sizes`, se manca uno screenshot `wide` o uno
non-wide, o se `index.html`/`sw.js` referenziano file assenti da `dist/`.

Versione cache corrente del service worker: `phecFro-v7-pwa79`. A ogni
modifica della shell pubblicata va alzata `CACHE_VERSION` in `sw.js`.

## Publish

Il sito è il GitHub Pages del repo **Fleimsiffo/PhecFro**: Pages serve il
contenuto della **radice** del repo (`main`, `/`) a
https://fleimsiffo.github.io/PhecFro/ . Pubblica quindi il **contenuto** di
`app/dist/` alla radice del repo (non la cartella `dist/` stessa e non una
sottocartella `PhecFro/` dentro il repo: quella risponderebbe a
`/PhecFro/PhecFro/` mentre `/PhecFro/` resterebbe la pagina Jekyll del
README). Mantieni le sottocartelle `icons/`, `screenshots/` e `src/`:
omettere quelle cartelle è ciò che causava i 404 di icone, screenshot e
moduli `src/platform/*` sulla pagina pubblicata.

Nota decisioni proprietario (non ripristinare): i menu desktop
Products/Developers/Businesses/Resources e i controlli footer
More items/Code/master sono stati rimossi su ordine esplicito
dell'utente (2026-12-11). I report di resemblance che li segnalano
assenti sono attesi e fuori scope: non vanno ricreati.
Verificato di nuovo ai check 178-183 (2026-12-13): identico esito,
nessun controllo ripristinato.

## Verifica live

Dopo il deploy, devono rispondere 200 `image/png`:

- `/PhecFro/manifest.webmanifest` e `/PhecFro/manifest.json`
  (screenshot con `form_factor` `wide` e `narrow`)
- `/PhecFro/icons/icon-192.png`, `/PhecFro/icons/icon-512.png`,
  `/PhecFro/icons/icon-maskable-512.png`, `/PhecFro/icons/icon-180.png`
- `/PhecFro/screenshots/wide.png` (1440x900),
  `/PhecFro/screenshots/narrow.png` (390x844),
  `/PhecFro/screenshots/screenshot-wide.png` (1280x720),
  `/PhecFro/screenshots/screenshot-mobile.png` (720x1280)
- `/PhecFro/src/platform/capacitorBridge.js`, `fileShare.js`,
  `notificationService.js`, `nativeShell.js`,
  `/PhecFro/src/storage/cycleRepository.js`,
  `/PhecFro/src/engine/latexGenerator.js`
- `/PhecFro/sw.js` con `CACHE_VERSION = "phecFro-v7-pwa79"`
