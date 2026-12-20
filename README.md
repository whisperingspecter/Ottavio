# 🎩 Ottavio

Un maggiordomo digitale per Windows: gli parli, lui trova le tue note, risponde e, se glielo chiedi, si occupa anche del computer. Con il papillon, e sempre dandoti del lei.

![La mappa delle note in 3D, con una nota scelta e i suoi collegamenti](docs/anteprima.jpg)

*Le note nell'immagine sono inventate: sono quelle di prova incluse nel progetto.*

## Cosa fa
Ottavio ha due pagine, ognuna nella sua finestra.

**Le note** (azzurra)
- Disegna in 3D una cartella di file Markdown, per esempio un vault di Obsidian: ogni nota è un punto, ogni link un filo luminoso.
- Esegue subito i comandi semplici, a voce o scritti: «mostrami il piano orto», «isola il settore cucina», «prendi nota: comprare i semi».
- Passa a Claude le domande vere, come «quando semino il basilico?», e mostra sulla mappa la nota di cui parla.

**Il PC** (ottone)
- Apre programmi e siti, cerca e ordina file, controlla lo stato del sistema.
- Elenca ogni comando mentre lo esegue, con un pulsante Stop.
- Avvisa quando la batteria o lo spazio su disco stanno finendo.

Si può anche aggiungere all'app desktop di Claude come estensione, e parlare a Ottavio da lì.

## Cosa serve
- Windows 10 (2004) o 11, con Microsoft Edge
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Claude Code](https://claude.com/claude-code) con un account che lo include. Le domande consumano i limiti di quell'account. Senza Claude funzionano comunque la mappa e i comandi semplici.

## Avviare
```powershell
dotnet run --project src/Ottavio -c Release
```

Si apre la pagina con le note di prova. Gli altri comandi vanno in fondo, dopo `--`:

| Comando | Cosa fa |
|---|---|
| `note` | apre la pagina delle note (predefinito) |
| `pc` | apre la pagina del PC |
| `servi` | tiene acceso solo il server, senza finestre |
| `collega` | accede a Claude |
| `installa` | crea le icone, con Ctrl+Alt+O e Ctrl+Alt+P. Con `--con-windows` il server parte all'accensione |
| `disinstalla` | toglie le icone |
| `estensione` | crea `Ottavio.mcpb` per l'app desktop di Claude |

Prima di `installa` ed `estensione` conviene pubblicare il programma in una cartella che resta al suo posto, perché le icone puntano lì:

```powershell
dotnet publish src/Ottavio -c Release -o C:/Programmi/Ottavio
```

## Usare le proprie note
Al primo avvio nasce `%LOCALAPPDATA%\Ottavio\impostazioni.json`. Basta indicare la cartella, con la barra normale:

```json
{
  "note": "C:/Users/nome/Documenti/Note",
  "porta": 5320,
  "cartelleConSettori": ["lavoro"],
  "programmi": { "calcolatrice": "calc.exe" }
}
```

`programmi` contiene gli unici programmi che la pagina delle note può aprire.

Le voci sono quelle di Edge. Chi ha una chiave di Azure Speech o di ElevenLabs può metterla in `voci.json`, nella stessa cartella. Sono servizi esterni con i loro limiti e prezzi:

```json
{ "azure": { "chiave": "…", "regione": "westeurope" } }
```

## Da sapere prima di usarlo
- **La pagina del PC agisce davvero sul computer.** Claude lavora in modalità automatica: ha l'istruzione di chiedere conferma prima delle azioni delicate, ma è un'istruzione, non un blocco. Meglio tenere d'occhio l'elenco delle azioni e avere un backup.
- **La pagina delle note è in sola lettura** finché non si accende il permesso di modifica. Non può comunque eseguire comandi.
- **Cosa esce dal computer:** le domande e le parti di note lette da Claude vanno ad Anthropic. Con il microfono acceso la voce passa dal riconoscimento vocale di Edge, e le voci «Natural» leggono il testo tramite i server Microsoft. I caratteri si scaricano da Google Fonts.
- **Il server risponde solo a questo computer** e solo alle sue pagine: ognuna ha un codice segreto, e le richieste da altri siti vengono respinte.

## Com'è fatto
Il server è in C# (ASP.NET Core) e tiene acceso un processo di Claude Code per pagina, così le risposte partono prima. Le pagine sono in JavaScript senza librerie né passaggi di compilazione.

```
src/Ottavio/
├── Note/         legge i file Markdown e costruisce la mappa
├── Claude/       il processo di Claude: permessi, interruzioni, ripresa
├── Voce/         voci esterne e parole straniere
├── Sistema/      stato del PC e aperture consentite
├── Web/          server locale, protezioni e indirizzi
├── Estensione/   server MCP per l'app desktop di Claude
├── Avvio/        finestre, icone, accesso
├── Istruzioni/   il carattere di Ottavio e le sue regole, in italiano
└── wwwroot/js/   comune/ (voce e ascolto), note/ (mappa), pc/
test/Ottavio.Test/   67 test: il server vero con un Claude finto, e la logica delle pagine
vault-demo/          le note inventate
```

```powershell
dotnet test
```

## Licenza
[MIT](LICENSE). Progetto personale e indipendente, non affiliato ad Anthropic, Microsoft o Obsidian.
