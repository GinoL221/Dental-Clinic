// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    interface Locals {
      user: {
        id: number;
        firstName: string;
        lastName: string;
        email: string;
        role: "ADMIN" | "PATIENT" | "DENTIST" | "RECEPTIONIST";
        mustChangePassword?: boolean;
      } | null;
      // Server-only JWT. Never returned by a load function or serialized to PageData.
      authToken: string | null;
      // Set when /api/auth/me fails due to a transient backend outage (cookies preserved).
      backendUnavailable?: boolean;
    }
    // interface PageData {}
    // interface PageState {}
    // interface Platform {}
  }
}

export {};
