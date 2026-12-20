# Security

Ottavio starts Claude Code on the user's computer and, from the PC page, lets it run commands. That is why the defences were designed before the features.

## How it is protected
- **This computer only.** The server listens on `localhost` and accepts a request only if its host, port, origin and `Sec-Fetch-Site` all say it comes from one of its own pages. An outside site that points its own name at `127.0.0.1` (DNS rebinding) is rejected.
- **One secret token per page.** Every API call must carry its page's token (32 random bytes, compared in constant time). The notes token does not unlock the PC page.
- **Strict Content Security Policy.** No external or inline scripts, no frames.
- **Read-only notes.** The notes page can never run commands, and writes only when editing is switched on.
- **Allow-listed programs.** The notes page opens only the programs listed in `settings.json`, web sites over http(s), and folders inside the vault.

## Known limits
- On the PC page, Claude asks for confirmation before sensitive actions because its instructions say so, not because the code prevents it.
- Cloud voice keys are stored in plain text in `%LOCALAPPDATA%\Ottavio\voices.json`, protected only by the user's Windows permissions.

## Reporting a problem
Please report privately through **Security → Report a vulnerability** on the project's GitHub page, not in a public issue. I will answer as soon as I can: this is a personal project, with no guaranteed response time.
