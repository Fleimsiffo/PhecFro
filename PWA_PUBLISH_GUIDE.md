# PhecFro — pubblicazione GitHub Pages

Il sito pubblicato è https://fleimsiffo.github.io/PhecFro/ .

## Build

Dalla cartella `app/`:

```powershell
python build.py
```

La build elimina e ricrea `app/dist/` copiando soltanto i file di produzione dichiarati
in `build.py`: HTML, CSS, JavaScript in `src/`, manifest, icone e uno
screenshot wide e uno narrow. I test restano nel codice sorgente e non vengono copiati in produzione. Non mettere dati o file personali in `dist/`: vengono cancellati. Non usa npm, bundler o dipendenze esterne.
La validazione controlla dimensioni PNG, riferimenti locali, shell offline,
versione dell'app e hash CSP dello script inline `<base>`.

Versione applicazione corrente: `1.0.11`; la cache del service worker è
`app-v1.0.11` (derivata da `APP_VERSION`). Il service worker usa cache-first
per aprire offline, ma `sw.js` e `version.json` vengono richiesti senza cache;
una nuova shell resta in attesa e viene applicata dopo conferma, senza toccare i dati.
A ogni modifica della shell pubblicata aggiorna `APP_VERSION` in `src/ui/app.js`, `sw.js` e `version.json`.

## Publish

Il sito è il GitHub Pages del repo **Fleimsiffo/PhecFro**: Pages serve il
contenuto della **radice** del repo (`main`, `/`) a
https://fleimsiffo.github.io/PhecFro/ . Pubblica quindi il **contenuto** di
`app/dist/` alla radice del repo (non la cartella `dist/` stessa e non una
sottocartella `PhecFro/` dentro il repo: quella risponderebbe a
`/PhecFro/PhecFro/` mentre `/PhecFro/` resterebbe la pagina Jekyll del
README). Mantieni le sottocartelle `icons/`, `screenshots/` e `src/`: fanno parte
della shell offline pubblicata e includono i moduli `src/engine/`,
`src/platform/`, `src/storage/` e `src/ui/`.

Nota decisioni proprietario (non ripristinare): i menu desktop
Products/Developers/Businesses/Resources e i controlli footer
More items/Code/master sono stati rimossi su ordine esplicito
dell'utente (2026-12-11). I report di resemblance che li segnalano
assenti sono attesi e fuori scope: non vanno ricreati.
Verificato di nuovo ai check 178-183 (2026-12-13): identico esito,
nessun controllo ripristinato.
Nota aggiunta (2026-12-13): su richiesta esplicita dell'utente sono
stati rimossi anche il pulsante header "Toggle navigation" e il suo
drawer mobile `#mobileNavDrawer` (duplicavano la bottom-nav); non
vanno ricreati. Nello stesso intervento la `.bottom-nav` è stata
ancorata sempre in basso anche con Diary vuoto (`.phone` in colonna
flex, schermata attiva flessibile) e il SW è passato a
`app-v1.0.0` (cache derivata da `APP_VERSION`). La claim del check "Toggle navigation opens"
resta quindi assente di proposito.
Verificato di nuovo ai check 185-190 (2026-12-13): 8 claim mancanti,
tutte controlli rimossi su ordine esplicito (Products/Developers/
Businesses/Resources, Toggle navigation, More items/Code/master);
nessun controllo ripristinato, resto resemblance fuori scope.

## Verifica live

Dopo il deploy, verifica che rispondano correttamente `index.html`,
`styles.css`, `manifest.webmanifest`, `sw.js`, `version.json`, tutte le
risorse elencate in `build.py`, le quattro icone e i due screenshot
(`screenshots/screenshot-wide.png` e `screenshots/narrow.png`). La shell
precarica i runtime necessari e non include documentazione, build script o
screenshot. `APP_VERSION` in `src/ui/app.js`, `sw.js` e `version.json`
deve restare coerente.
