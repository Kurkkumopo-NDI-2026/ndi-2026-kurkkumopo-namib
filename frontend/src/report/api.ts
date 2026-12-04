export function apiUrl(backend: string | undefined, path: string): string {
  const base = backend ?? "";
  const root = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${root}${path}`;
}

export type Poster = (url: string, body: string) => Promise<unknown>;

export function browserPost(url: string, body: string): Promise<unknown> {
  return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
}

export function quietly(post: Poster, url: string, body: string): Promise<unknown> {
  return Promise.resolve()
    .then(() => post(url, body))
    .catch(() => null);
}
