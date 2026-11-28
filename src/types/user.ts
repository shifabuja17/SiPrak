export type Role = 'praktikan' | 'asisten' | 'aslab';

export interface UserProfile {
  uid: string;
  nama: string;
  email: string;
  nim: string | null;
  role: Role;
}

/**
 * ASLAB                     -> aslab
 * ASPRAK / ASISTEN / asisten -> asisten
 * PRAKTIKAN                 -> praktikan
 */
export function normalizeRole(value: unknown): Role | null {
  if (typeof value !== 'string') {
    return null;
  }

  switch (value.trim().toLowerCase()) {
    case 'aslab':
      return 'aslab';

    case 'asprak':
    case 'asisten':
      return 'asisten';

    case 'praktikan':
      return 'praktikan';

    default:
      return null;
  }
}