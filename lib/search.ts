/**
 * Builds an `ilike` pattern for a PostgREST `or()` filter. The person's text is matched literally, so
 * `%`, `_` and `\` are escaped for LIKE first. The whole pattern is then quoted, because commas and
 * parentheses would otherwise end the filter, which means `\` and `"` are escaped again for the quoting.
 */
export function orPattern(q: string): string {
  const like = q.replace(/[\\%_]/g, '\\$&');
  return `"%${like.replace(/[\\"]/g, '\\$&')}%"`;
}
