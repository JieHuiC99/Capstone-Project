import AsyncStorage from "@react-native-async-storage/async-storage";
import * as aesjs from "aes-js";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

/**
 * Storage adapter that keeps the Supabase session encrypted at rest.
 *
 * SecureStore (Android Keystore / iOS Keychain) is the right place for
 * secrets, but the platform may reject large values and a Supabase session is
 * several kilobytes. So, following Supabase's Expo guide, every write:
 *   1. generates a fresh random AES-256 key and stores it in SecureStore;
 *   2. encrypts the session with that key and stores only the ciphertext in
 *      AsyncStorage.
 * Because the key is new on every write, the fixed CTR counter is never
 * reused with the same key.
 */
export class EncryptedSessionStorage {
  async getItem(key: string): Promise<string | null> {
    const ciphertextHex = await AsyncStorage.getItem(key);
    if (!ciphertextHex) return null;
    const keyHex = await SecureStore.getItemAsync(key);
    if (!keyHex) return null; // key lost (e.g. app data cleared): treat as signed out

    const cipher = new aesjs.ModeOfOperation.ctr(
      aesjs.utils.hex.toBytes(keyHex),
      new aesjs.Counter(1),
    );
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(ciphertextHex)));
  }

  async setItem(key: string, value: string): Promise<void> {
    const encryptionKey = Crypto.getRandomBytes(32);
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const ciphertext = cipher.encrypt(aesjs.utils.utf8.toBytes(value));

    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
    await AsyncStorage.setItem(key, aesjs.utils.hex.fromBytes(ciphertext));
  }

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  }
}
