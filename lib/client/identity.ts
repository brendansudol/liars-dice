// Client-side identity: a random device token in localStorage (spec §6) and
// the player's last-used display name.

const TOKEN_KEY = "liarsdice:token";
const NAME_KEY = "liarsdice:name";

export function getDeviceToken(): string {
  let token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export function getSavedName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name.trim());
}
