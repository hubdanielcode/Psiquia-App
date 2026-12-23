/**
 * Shared public booking and fiscal profile contract used by both `booking` and `tax`.
 */
export interface BookingAndFiscalProfileDTO {
  bookingEnabled: boolean;
  bookingSlug: string | null;
  clinicName: string | null;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  defaultBookingPriceCents: number | null;
  bookingDescription: string | null;
  pixKey?: string | null;
  pixReceiverName?: string | null;
  pixCity?: string | null;
}
