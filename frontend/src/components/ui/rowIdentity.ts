// Legacy rows without an ID keep their key across sorting and filtering.
const keys = new WeakMap<object, string>();
let next = 0;
export function rowIdentity(row: Record<string, unknown>): string {
  const id = row.id ?? row._id;
  if (id != null) return String(id);
  let key = keys.get(row);
  if (!key) {
    key = 'local-row-' + ++next;
    keys.set(row, key);
  }
  return key;
}
