/**
 * Pending Actions State Machine
 *
 * Tracks in-memory "awaiting input" state for multi-step flows
 * (e.g. admin entering a user ID or quota amount).
 * Entries auto-expire after EXPIRY_MS to avoid stale state.
 */

const EXPIRY_MS = 5 * 60 * 1000; // 5 minutes

class PendingActions {
  constructor() {
    this.actions = new Map();
  }

  /**
   * @param {number|string} userId
   * @param {{ action: string, [key: string]: any }} data
   */
  set(userId, data) {
    this.actions.set(String(userId), { ...data, ts: Date.now() });
  }

  /**
   * @param {number|string} userId
   * @returns {{ action: string, ts: number, [key: string]: any } | null}
   */
  get(userId) {
    const entry = this.actions.get(String(userId));
    if (!entry) return null;
    if (Date.now() - entry.ts > EXPIRY_MS) {
      this.actions.delete(String(userId));
      return null;
    }
    return entry;
  }

  /**
   * @param {number|string} userId
   */
  clear(userId) {
    this.actions.delete(String(userId));
  }
}

module.exports = PendingActions;
