# Sicurezza

Ottavio fa partire Claude Code sul computer di chi lo usa e, dalla pagina del PC, gli lascia eseguire comandi. Per questo le difese sono pensate prima delle funzioni.

## Come è protetto
- **Solo questo computer.** Il server ascolta su `localhost` e accetta una richiesta solo se il nome, la porta, l'origine e `Sec-Fetch-Site` dicono che arriva da una sua pagina. Un sito esterno che punta il suo nome a `127.0.0.1` viene respinto.
- **Un codice segreto per pagina.** Ogni comando deve portare il codice della sua pagina (32 byte casuali, confrontati a tempo costante). Il codice delle note non apre la pagina del PC.
- **Content Security Policy stretta.** Nessuno script esterno né in linea, nessun frame.
- **Note in sola lettura.** La pagina delle note non può eseguire comandi e scrive solo se si accende il permesso di modifica.
- **Programmi su lista.** La pagina delle note apre solo i programmi elencati in `impostazioni.json`.

## Limiti noti
- Nella pagina del PC Claude chiede conferma prima delle azioni delicate perché glielo dicono le istruzioni, non perché glielo impedisce il codice.
- Le chiavi delle voci esterne stanno in chiaro in `%LOCALAPPDATA%\Ottavio\voci.json`, protetto solo dai permessi di Windows dell'utente.

## Segnalare un problema
Si segnala in privato da **Security → Report a vulnerability** nella pagina GitHub del progetto, non in una issue pubblica. Rispondo appena posso: è un progetto personale, senza tempi garantiti.
