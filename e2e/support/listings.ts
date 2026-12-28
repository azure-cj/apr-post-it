import type { Listing } from '../../src/server-tests/world';

/** Complete listings beside world.ts's own, whose other two each have something wrong: one unseparated, one without photos. */
export const RIVER: Listing = {
  id: 'F-river',
  name: 'River Park Warehouse',
  docId: 'D-river',
  category: 'WAREHOUSE',
  listingType: 'FOR LEASE',
  doc: ['FOR LEASE: River Park Warehouse, Valenzuela', 'Rent: PHP 180,000 a month', '1,200 sqm, truck access', '---', 'Owner: Mrs. Tan 0917 555 0101', 'Commission: 1 month'],
  photos: ['P-river-1', 'P-river-2'],
};

export const MORE_LISTINGS: readonly Listing[] = [RIVER];
