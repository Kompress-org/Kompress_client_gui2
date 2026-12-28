import { translateError } from "@/i18n";
import { connectApi, type Connection, type Source } from "@/modules/connect_tables/api";

/** Why nobody can tell whether an invoice is written in the person's own tables. */
export const Unread = { NoYear: "year", ModuleOff: "off", NoSetup: "setup", Failed: "failed" } as const;
export type Unread = typeof Unread[keyof typeof Unread];
export type Unknown = { why: Unread; year: string; error?: string };
/** The connections that write received invoices into the tables of a year, or why they do not tell anything. */
export type YearTables = { year: string; connections: Connection[]; unknown?: Unknown };

/** The records of the others follow their source by themselves, so nobody looked at them. */
export const takesReceived = ({ follow, source }: Connection) => !follow && source.global && source.name === "received_invoices";

export function yearTables(year: string, connections: Connection[]): YearTables {
  return { year, connections, ...!connections.length && { unknown: { why: Unread.NoSetup, year } } };
}
/** What the page has read about its year so far. Undefined until it is known, `year` is empty when none is chosen. */
export function tablesOf(year: string, { enabled, connections, error }: { enabled?: boolean; connections?: Connection[]; error?: string }): YearTables | undefined {
  if (enabled === false) return { year, connections: [], unknown: { why: year ? Unread.ModuleOff : Unread.NoYear, year } };
  if (connections) return yearTables(year, connections);
  return error ? { year, connections: [], unknown: { why: Unread.Failed, year, error } } : undefined;
}
const failed = (year: string, cause: unknown): Unknown => ({ why: Unread.Failed, year, error: translateError(cause) });

/** The record made from the invoice itself has to be there. One that was left out has nothing in the tables. */
function isWritten({ groups }: Connection, { linked, records }: Source) {
  return groups.some(({ each, each_of, link_back }) => link_back && !each && !each_of) ? records.length > 0 : linked > 0;
}

/** Asks the own tables which received records a person wrote into them. No record and no year is asked about twice. */
export function ownTables(tables: YearTables) {
  const years = new Map([[tables.year, Promise.resolve(tables)]]);
  const asked = new Set<string>(), written = new Set<string>();
  let unknown = tables.unknown;
  let running: Promise<unknown> = Promise.resolve();

  function connectionsOf(year: string) {
    const known = years.get(year) ?? connectApi.list(year).then(({ connections }) => yearTables(year, connections.filter(takesReceived)),
      (cause): YearTables => ({ year, connections: [], unknown: failed(year, cause) }));
    years.set(year, known);
    return known;
  }
  async function ask(year: string, records: string[]): Promise<void> {
    const { connections, unknown: why } = await connectionsOf(year);
    unknown ??= why;
    const taken = new Map<string, Set<string>>();
    await Promise.all(connections.map(async connection => {
      try {
        const { sources } = await connectApi.sources(connection.profile, connection.name, { ids: records.map(Number) });
        for (const source of sources) {
          if (isWritten(connection, source)) written.add(String(source.id));
          else if (source.taken_by) taken.set(source.taken_by, new Set(taken.get(source.taken_by)).add(String(source.id)));
        }
      } catch (cause) { unknown ??= failed(year, cause); }
    }));
    // The other year can also have left the invoice out, only its own connections know it.
    if (year === tables.year) await Promise.all([...taken].map(([other, records]) => ask(other, [...records])));
  }

  return {
    async written(records: string[]): Promise<ReadonlySet<string>> {
      const open = records.filter(record => !asked.has(record));
      open.forEach(record => asked.add(record));
      if (open.length) running = Promise.all([running, ask(tables.year, open)]);
      await running;
      return written;
    },
    /** Why some of the records asked about may be written although nothing says so. */
    unknown: () => unknown,
  };
}
export type OwnTables = ReturnType<typeof ownTables>;
