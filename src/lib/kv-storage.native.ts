import Storage from "expo-sqlite/kv-store";

export function getSyncItem(key: string): string | null {
  return Storage.getItemSync(key);
}

export function setSyncItem(key: string, value: string): void {
  Storage.setItemSync(key, value);
}
