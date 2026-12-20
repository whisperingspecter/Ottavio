// Requests to the local server. Each one carries the token the server wrote into the page.

export class ApiClient {
  #token = document.querySelector('meta[name=ottavio-token]').content;

  constructor(workspace) { this.base = `/api/${workspace}/`; }

  async request(path, body, signal) {
    const response = await fetch(this.base + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal,
      headers: {'X-Ottavio-Token': this.#token, ...body && {'Content-Type': 'application/json'}},
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response;
  }

  async json(path, body) { return (await this.request(path, body)).json(); }

  /** Fire and forget, for notifications whose outcome does not matter. */
  notify(path, body = {}) { this.request(path, body).catch(() => {}); }

  /** Claude's answer: one JSON event per line, as it arrives. */
  async *events(path, body, signal) {
    const reader = (await this.request(path, body, signal)).body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const {value, done} = await reader.read();
      if (done) return;
      const lines = (rest + value).split('\n');
      rest = lines.pop();
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
    }
  }
}
