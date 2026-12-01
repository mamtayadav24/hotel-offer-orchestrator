/** Shape returned by the (mock) supplier APIs. */
export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
  city: string;
  commissionPct: number;
}

/** A supplier hotel tagged with the supplier it came from. */
export interface Offer extends SupplierHotel {
  supplier: string;
}

/** Public response item for GET /api/hotels. */
export interface HotelOffer {
  name: string;
  price: number;
  supplier: string;
  commissionPct: number;
}

export interface HotelSearchInput {
  city: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface HotelSearchResult {
  hotels: HotelOffer[];
  /** Names of suppliers that could not be reached (partial results). */
  failedSuppliers: string[];
}
