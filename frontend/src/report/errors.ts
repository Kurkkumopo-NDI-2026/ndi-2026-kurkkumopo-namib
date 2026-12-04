import { type Poster, quietly } from "./api";

export const REPORTS_PER_SESSION = 20;
export const REPEAT_MILLISECONDS = 30_000;

const MESSAGE_CHARS = 500;
const SOURCE_CHARS = 300;
const STACK_CHARS = 2000;
const PAGE_CHARS = 200;

export interface ErrorReport {
  readonly kind: "error" | "unhandledrejection";
  readonly message: string;
  readonly page: string;
  readonly source?: string;
  readonly line?: number;
  readonly column?: number;
  readonly stack?: string;
}

export interface ErrorEventLike {
  readonly message?: string;
  readonly filename?: string;
  readonly lineno?: number;
  readonly colno?: number;
  readonly error?: unknown;
}

export interface RejectionEventLike {
  readonly reason?: unknown;
}

export interface ErrorSource {
  addEventListener(type: "error", listener: (event: ErrorEventLike) => void): void;
  addEventListener(type: "unhandledrejection", listener: (event: RejectionEventLike) => void): void;
}

function cut(text: string, chars: number): string {
  return text.length > chars ? text.slice(0, chars) : text;
}

function stackOf(error: unknown): string | undefined {
  return error instanceof Error && error.stack ? cut(error.stack, STACK_CHARS) : undefined;
}

function textOf(reason: unknown, fallback: string): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`;
  return (typeof reason === "string" && reason) || fallback;
}

export function errorReport(event: ErrorEventLike, page: string): ErrorReport {
  return {
    kind: "error",
    message: cut(event.message || textOf(event.error, "Unknown error"), MESSAGE_CHARS),
    page: cut(page, PAGE_CHARS),
    source: event.filename ? cut(event.filename, SOURCE_CHARS) : undefined,
    line: event.lineno || undefined,
    column: event.colno || undefined,
    stack: stackOf(event.error),
  };
}

export function rejectionReport(event: RejectionEventLike, page: string): ErrorReport {
  return {
    kind: "unhandledrejection",
    message: cut(textOf(event.reason, "Unhandled rejection"), MESSAGE_CHARS),
    page: cut(page, PAGE_CHARS),
    stack: stackOf(event.reason),
  };
}

export function installErrorReporting(
  target: ErrorSource,
  post: Poster,
  url: string,
  clock: () => number,
  page: () => string,
): void {
  const lastSent = new Map<string, number>();
  let sent = 0;
  const send = (report: ErrorReport): void => {
    const now = clock();
    const last = lastSent.get(report.message);
    if (sent >= REPORTS_PER_SESSION || (last !== undefined && now - last < REPEAT_MILLISECONDS)) return;
    lastSent.set(report.message, now);
    sent += 1;
    void quietly(post, url, JSON.stringify(report));
  };
  target.addEventListener("error", (event) => send(errorReport(event, page())));
  target.addEventListener("unhandledrejection", (event) => send(rejectionReport(event, page())));
}
