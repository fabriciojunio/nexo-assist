type Level = 'debug' | 'info' | 'warn' | 'error';
const WEIGHT: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Chaves que nunca vão para o log, por mais fundo que apareçam no objeto. */
const SENSITIVE = /pass|senha|token|secret|authorization|cookie|api.?key|^text$|^description$|^email$/i;
const MAX_DEPTH = 4;

export function redact(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[resumido]';
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, SENSITIVE.test(key) ? '[omitido]' : redact(item, depth + 1)]),
  );
}

export type Fields = Record<string, unknown>;
export type Logger = {
  [level in Level]: (event: string, fields?: Fields) => void;
} & { child: (fields: Fields) => Logger };

type Options = {
  service: string;
  level?: string | undefined;
  write?: (line: string) => void;
  base?: Fields;
};

const isLevel = (value: string | undefined): value is Level => value !== undefined && Object.hasOwn(WEIGHT, value);

/** Uma linha JSON por evento, com o `correlationId` que o chamador puser em `child`. */
export function createLogger(options: Options): Logger {
  const { service, base = {} } = options;
  const write = options.write ?? ((line: string) => void process.stdout.write(`${line}\n`));
  const minimum = WEIGHT[isLevel(options.level) ? options.level : 'info'];
  const log =
    (level: Level) =>
    (event: string, fields: Fields = {}): void => {
      if (WEIGHT[level] < minimum) return;
      const entry = { time: new Date().toISOString(), level, service, event };
      write(JSON.stringify({ ...entry, ...(redact({ ...base, ...fields }) as Fields) }));
    };
  return {
    debug: log('debug'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
    child: (fields) => createLogger({ ...options, base: { ...base, ...fields } }),
  };
}
