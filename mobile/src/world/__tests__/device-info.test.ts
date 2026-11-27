import { describeDevice, glRenderer } from "../device-info";

describe("NFR-PERF-06 device label for world measurements", () => {
  it("names an Android phone by brand and model", () => {
    expect(describeDevice("android", { Brand: "HONOR", Model: "ALI-NX1", Release: "14" }, 34)).toEqual(
      { label: "HONOR ALI-NX1", os: "Android 14" },
    );
  });

  it("does not repeat the brand when the model already starts with it", () => {
    expect(describeDevice("android", { Brand: "samsung", Model: "Samsung SM-A546E" }, 34).label).toBe(
      "Samsung SM-A546E",
    );
  });

  it("falls back to the API level and a generic label", () => {
    expect(describeDevice("android", {}, 33)).toEqual({ label: "Android unknown model", os: "Android 33" });
    expect(describeDevice("web", undefined, "")).toEqual({ label: "Web browser", os: "Web" });
  });

  it("reads the GL renderer and survives a context that throws", () => {
    const gl = { RENDERER: 7937, getParameter: () => "Mali-G68" } as unknown as WebGLRenderingContext;
    expect(glRenderer(gl)).toBe("Mali-G68");
    const broken = {
      RENDERER: 7937,
      getParameter: () => {
        throw new Error("lost");
      },
    } as unknown as WebGLRenderingContext;
    expect(glRenderer(broken)).toBe("unknown");
  });
});
