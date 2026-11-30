import { File } from "expo-file-system";
import { Platform } from "react-native";

/**
 * The bytes of a recording or snapshot for a multipart upload.
 * On the phone, expo-file-system's File is a Blob (Expo's fetch rejects React Native's
 * { uri, name, type } descriptor). In a browser the recorder and camera give blob: or data:
 * URIs, which are read with fetch (ADR-022).
 */
export async function filePart(uri: string): Promise<Blob> {
  if (Platform.OS === "web") return (await fetch(uri)).blob();
  return new File(uri);
}

/** The upload's file name from its type: WAV from the web recorder, AAC/m4a from the phone. */
export function audioFileName(type: string | undefined): string {
  if (type?.includes("wav")) return "recording.wav";
  if (type?.includes("webm")) return "recording.webm";
  return "recording.m4a";
}

/** Free a browser object URL once its bytes have been uploaded; nothing to do elsewhere. */
export function releaseUri(uri: string): void {
  if (Platform.OS === "web" && uri.startsWith("blob:")) URL.revokeObjectURL(uri);
}
