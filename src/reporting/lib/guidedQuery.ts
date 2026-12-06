export const Aggregate = { Count: "count", Sum: "sum", Average: "avg", Minimum: "min", Maximum: "max" } as const;
export type Aggregate = typeof Aggregate[keyof typeof Aggregate];
export const Comparison = { Equal: "=", NotEqual: "<>", Greater: ">", AtLeast: ">=", Less: "<", AtMost: "<=", Contains: "contains" } as const;
export type Comparison = typeof Comparison[keyof typeof Comparison];
export type GuidedQuery = { table: string; columns: string[]; groups: string[]; totals: { operation: Aggregate; column: string }[]; filters: { column: string; comparison: Comparison; value: string }[] };
const identifier = (name: string) => `"${name.replaceAll('"', '""')}"`;
const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
export function guidedSql(query: GuidedQuery): string {
  const grouped = query.groups.length > 0 || query.totals.length > 0;
  const fields = (grouped ? query.groups : query.columns).map(identifier);
  const aliases = new Set(query.groups);
  fields.push(...query.totals.map((total, index) => {
    let alias = `total_${index + 1}`;
    while (aliases.has(alias)) alias += "_";
    aliases.add(alias);
    const column = total.operation === Aggregate.Count && !total.column ? "*" : identifier(total.column);
    const argument = total.operation === Aggregate.Average ? `CAST(${column} AS DECIMAL(38, 10))` : column;
    return `${total.operation.toUpperCase()}(${argument}) AS ${identifier(alias)}`;
  }));
  let sql = `SELECT ${fields.join(", ") || "*"} FROM ${identifier(query.table)}`;
  if (query.filters.length) sql += " WHERE " + query.filters.map((filter) => filter.comparison === Comparison.Contains
    ? `strpos(CAST(${identifier(filter.column)} AS VARCHAR), ${literal(filter.value)}) > 0`
    : `${identifier(filter.column)} ${filter.comparison} ${literal(filter.value)}`).join(" AND ");
  if (query.groups.length) sql += " GROUP BY " + query.groups.map(identifier).join(", ");
  return sql;
}

// Recognize only SQL emitted by these controls. Custom SQL stays under the user's control.
export function readGuidedQuery(sql: string): GuidedQuery | null {
  const quoted = '"(?:[^"]|"")*"';
  const string = "'(?:[^']|'')*'";
  const unquote = (value: string) => value.slice(1, -1).replaceAll('""', '"');
  const match = new RegExp(`^SELECT (.*?) FROM (${quoted})(?: WHERE (.*?))?(?: GROUP BY (.*))?$`, "s").exec(sql);
  if (!match) return null;
  const query: GuidedQuery = { table: unquote(match[2]), columns: [], groups: [], totals: [], filters: [] };
  const argument = `(?:${quoted}|\\*|CAST\\(${quoted} AS DECIMAL\\(38, 10\\)\\))`;
  const fields = match[1].match(new RegExp(`${quoted}|(?:COUNT|SUM|AVG|MIN|MAX)\\(${argument}\\) AS ${quoted}|\\*`, "g"));
  if (!fields || fields.join(", ") !== match[1]) return null;
  for (const field of fields) {
    if (field === "*") continue;
    if (field.startsWith('"')) query.columns.push(unquote(field));
    else {
      const total = new RegExp(`^(COUNT|SUM|AVG|MIN|MAX)\\((${argument})\\) AS (${quoted})$`).exec(field);
      if (!total) return null;
      const operation = Object.values(Aggregate).find((operation) => operation === total[1].toLowerCase());
      if (!operation) return null;
      const column = total[2].startsWith("CAST(") ? total[2].slice(5, -" AS DECIMAL(38, 10))".length) : total[2];
      query.totals.push({ operation, column: column === "*" ? "" : unquote(column) });
    }
  }
  if (match[4]) {
    query.groups = (match[4].match(new RegExp(quoted, "g")) ?? []).map(unquote);
    query.columns = [];
  }
  if (match[3]) {
    const pattern = new RegExp(`(${quoted}) (<>|>=|<=|=|>|<) (${string})|strpos\\(CAST\\((${quoted}) AS VARCHAR\\), (${string})\\) > 0`, "g");
    const conditions = [...match[3].matchAll(pattern)];
    if (conditions.map((condition) => condition[0]).join(" AND ") !== match[3]) return null;
    for (const condition of conditions) {
      const comparison = condition[4] ? Comparison.Contains : Object.values(Comparison).find((value) => value === condition[2]);
      if (!comparison) return null;
      query.filters.push({ column: unquote(condition[1] ?? condition[4]), comparison, value: (condition[3] ?? condition[5]).slice(1, -1).replaceAll("''", "'") });
    }
  }
  return guidedSql(query) === sql ? query : null;
}
