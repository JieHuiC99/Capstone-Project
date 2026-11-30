// NFR-ACCESS-01 (ADR-022): uploads read files on the phone and blob:/data: URIs in a browser.
jest.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    type = "";
    constructor(uri: string) {
      this.uri = uri;
    }
  },
}));

const mockPlatform = { OS: "android" };
// A getter: the factory runs before this file's variables are set (imports are hoisted).
jest.mock("react-native", () => ({
  get Platform() {
    return mockPlatform;
  },
}));

import { audioFileName, filePart, releaseUri } from "../upload";

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

describe("NFR_ACCESS_01 uploads on phone and web", () => {
  afterEach(() => {
    mockPlatform.OS = "android";
    fetchMock.mockReset();
  });

  it("names the upload from its type", () => {
    expect(audioFileName("audio/wav")).toBe("recording.wav");
    expect(audioFileName("audio/webm;codecs=opus")).toBe("recording.webm");
    expect(audioFileName("")).toBe("recording.m4a");
    expect(audioFileName(undefined)).toBe("recording.m4a");
  });

  it("reads a file on the phone without fetching", async () => {
    const part = (await filePart("file:///cache/rec.m4a")) as unknown as { uri: string };
    expect(part.uri).toBe("file:///cache/rec.m4a");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads a blob: URI's bytes in a browser", async () => {
    mockPlatform.OS = "web";
    const blob = { type: "audio/wav", size: 44 };
    fetchMock.mockResolvedValue({ blob: async () => blob });
    await expect(filePart("blob:http://localhost/abc")).resolves.toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith("blob:http://localhost/abc");
  });

  it("releases browser object URLs only", () => {
    const revoke = jest.fn();
    globalThis.URL.revokeObjectURL = revoke;
    releaseUri("blob:http://localhost/abc"); // on the phone: nothing to release
    expect(revoke).not.toHaveBeenCalled();
    mockPlatform.OS = "web";
    releaseUri("data:image/jpeg;base64,AAAA");
    releaseUri("blob:http://localhost/abc");
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});
