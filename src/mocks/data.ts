import type { SupplierHotel } from '../types';

/**
 * Static mock data. The two suppliers deliberately overlap on hotel names
 * (including a case difference, "Leela Inn" vs "LEELA INN") so that the
 * dedupe + cheapest-offer logic is visible.
 */
export const SUPPLIER_A_HOTELS: SupplierHotel[] = [
  { hotelId: 'a1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
  { hotelId: 'a2', name: 'Radison', price: 5900, city: 'delhi', commissionPct: 13 },
  { hotelId: 'a3', name: 'Taj Palace', price: 12000, city: 'delhi', commissionPct: 12 },
  { hotelId: 'a4', name: 'Leela Inn', price: 8500, city: 'delhi', commissionPct: 11 },
  { hotelId: 'a5', name: 'Ibis Central', price: 4200, city: 'delhi', commissionPct: 9 },
  { hotelId: 'a6', name: 'Sea Pearl', price: 7000, city: 'mumbai', commissionPct: 12 },
  { hotelId: 'a7', name: 'Gateway Stay', price: 9500, city: 'mumbai', commissionPct: 10 },
];

export const SUPPLIER_B_HOTELS: SupplierHotel[] = [
  { hotelId: 'b1', name: 'Holtin', price: 5340, city: 'delhi', commissionPct: 20 },
  { hotelId: 'b2', name: 'Radison', price: 6100, city: 'delhi', commissionPct: 15 },
  { hotelId: 'b3', name: 'Taj Palace', price: 11500, city: 'delhi', commissionPct: 10 },
  { hotelId: 'b4', name: 'LEELA INN', price: 8700, city: 'delhi', commissionPct: 14 },
  { hotelId: 'b5', name: 'Maurya Grand', price: 9000, city: 'delhi', commissionPct: 14 },
  { hotelId: 'b6', name: 'Lemon Tree', price: 4800, city: 'delhi', commissionPct: 12 },
  { hotelId: 'b7', name: 'Gateway Stay', price: 9100, city: 'mumbai', commissionPct: 11 },
  { hotelId: 'b8', name: 'Marine Bay', price: 8000, city: 'mumbai', commissionPct: 13 },
];
