/**
 * Stockage persistant sécurisé avec fallback en mémoire pour les anciens WebView Android
 * (Empêche les plantages DOMException et bloque les boucles de rechargement).
 */
class SafeStorage {
  private memoryStore: Record<string, string> = {};

  getItem(key: string): string | null {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // Ignorer l'erreur de sécurité des anciens WebViews
    }
    return this.memoryStore[key] ?? null;
  }

  setItem(key: string, value: string): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch {
      // Ignorer
    }
    this.memoryStore[key] = value;
  }

  removeItem(key: string): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch {
      // Ignorer
    }
    delete this.memoryStore[key];
  }
}

export const safeStorage = new SafeStorage();
