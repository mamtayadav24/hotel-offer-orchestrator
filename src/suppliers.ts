/**
 * Supplier registry. Pure data (no env / IO) so it is safe to import from
 * Temporal workflow code, which runs in a deterministic sandbox.
 */
export const SUPPLIERS = [
  { id: 'supplierA', name: 'Supplier A', path: '/supplierA/hotels' },
  { id: 'supplierB', name: 'Supplier B', path: '/supplierB/hotels' },
] as const;

export type SupplierId = (typeof SUPPLIERS)[number]['id'];

export function getSupplier(id: string) {
  const supplier = SUPPLIERS.find((s) => s.id === id);
  if (!supplier) throw new Error(`Unknown supplier: ${id}`);
  return supplier;
}
