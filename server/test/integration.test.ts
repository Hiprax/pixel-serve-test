import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Response } from "supertest";
import { createApp } from "../src/app";

// `CORS_ORIGIN` decides whether CORS sets `Vary`, so use the default here and not
// the value of the shell that runs the tests.
vi.stubEnv("CORS_ORIGIN", undefined);
const app = createApp();

// supertest does not buffer unknown/binary content-types by default, so attach
// a parser that concatenates the raw response bytes into a Buffer (mirrors the
// pixel-serve-server test suite).
const bufferParser = (
  res: Response,
  callback: (err: Error | null, buffer: Buffer) => void,
): void => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) =>
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)),
  );
  res.on("end", () => callback(null, Buffer.concat(chunks)));
};

// A PNG's IHDR chunk stores width/height as big-endian uint32 at byte offsets
// 16 and 20 (8-byte signature + 4-byte length + 4-byte "IHDR" type). Reading
// them lets us assert the ACTUAL decoded dimensions of a PNG response without
// pulling in an image-decoding dependency.
const pngSize = (buf: Buffer): { width: number; height: number } => ({
  width: buf.readUInt32BE(16),
  height: buf.readUInt32BE(20),
});

// The colour type follows at byte 25: 2 is full colour, 3 a palette of at most
// 256 colours.
const pngColourType = (buf: Buffer): number => buf.readUInt8(25);

const PIXEL = "/api/pixel/serve";

const getImage = (
  query: Record<string, string | number>,
  headers: Record<string, string> = {},
) => request(app).get(PIXEL).query(query).set(headers).parse(bufferParser);

const varyFields = (res: Response): string[] =>
  String(res.headers.vary)
    .split(",")
    .map((field) => field.trim().toLowerCase())
    .sort();

describe("health and info endpoints", () => {
  it("GET /api/health returns ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /api/info advertises the wildcard picsum host", async () => {
    const res = await request(app).get("/api/info");
    expect(res.status).toBe(200);
    expect(res.body.allowedExternalHosts).toContain("*.picsum.photos");
  });

  it("GET /api/info reports the version of the app that is running", async () => {
    // The root package.json holds it: a release raises that one, not the
    // versions of the two workspaces.
    const { version } = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    const res = await request(app).get("/api/info");
    expect(res.body.version).toBe(version);
  });
});

describe("local image serving", () => {
  it("serves a resized local image with the requested content-type", async () => {
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "landscape1.jpg", width: 200, height: 150, format: "webp" })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/webp");
    expect(res.body.length).toBeGreaterThan(0);
    // A genuine resolve is cached under the operator's long policy; a soft
    // fallback would use the short `public, max-age=60`.
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
  });

  it.each([
    ["jpeg", "image/jpeg"],
    ["png", "image/png"],
    ["webp", "image/webp"],
    ["avif", "image/avif"],
    ["gif", "image/gif"],
    ["tiff", "image/tiff"],
  ])("serves format=%s as %s", async (format, contentType) => {
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "landscape1.jpg", width: 120, height: 120, format })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe(contentType);
    // A placeholder is sent in the requested format too, but cached briefly.
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.body.length).toBeGreaterThan(0);
  });

  // `%31` is an encoded "1".
  it.each([
    ["a path with a leading slash", "/landscape1.jpg"],
    [
      "an encoded URL of this server",
      "http://localhost:3001/api/landscape%31.jpg",
    ],
  ])("serves the file named by %s", async (_form, src) => {
    const size = { width: 80, height: 60, format: "png" };
    const expected = await getImage({ src: "landscape1.jpg", ...size });
    const res = await getImage({ src, ...size });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    // The cache policy proves that it is an image and not a placeholder, the
    // bytes that it is the right one.
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.body.equals(expected.body)).toBe(true);
  });

  it("sends a PNG in full colour unless the request has a quality", async () => {
    const query = {
      src: "landscape1.jpg",
      width: 80,
      height: 60,
      format: "png",
    };
    const full = await getImage(query);
    const reduced = await getImage({ ...query, quality: 80 });
    for (const res of [full, reduced]) {
      expect(res.headers["content-type"]).toBe("image/png");
      expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    }
    expect(pngColourType(full.body)).toBe(2);
    expect(pngColourType(reduced.body)).toBe(3);
  });
});

describe("revalidation", () => {
  const query = {
    src: "landscape1.jpg",
    width: 80,
    height: 60,
    format: "webp",
  };

  it.each([
    ["a weak tag", (etag: string) => `W/${etag}`],
    ["a list of tags", (etag: string) => `"other", ${etag}`],
  ])("answers %s that matches with 304", async (_form, ifNoneMatch) => {
    const first = await getImage(query);
    const res = await getImage(query, {
      "If-None-Match": ifNoneMatch(first.headers.etag),
    });
    expect(res.status).toBe(304);
    expect(res.body).toHaveLength(0);
    expect(res.headers.etag).toBe(first.headers.etag);
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    // `res.send` would answer 304 too, by a check of its own after the image was
    // made, and leave this header of the image in place.
    expect(res.headers).not.toHaveProperty("content-disposition");
  });

  it("sends the image again when no tag matches", async () => {
    const first = await getImage(query);
    const almost = first.headers.etag.replace(/."$/, '"');
    const res = await getImage(query, {
      "If-None-Match": `"other", W/${almost}`,
    });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.headers.etag).toBe(first.headers.etag);
    expect(res.body.equals(first.body)).toBe(true);
  });

  it("adds Accept-Encoding to the Vary field that CORS sets", async () => {
    // The middleware sends its headers from four places: an image, a 304 for one,
    // a 304 for the placeholder of a missing file, and the placeholder of an
    // invalid request.
    const missing = { ...query, src: "missing.jpg" };
    const image = await getImage(query);
    const placeholder = await getImage(missing);
    const responses = [
      image,
      await getImage(query, { "If-None-Match": image.headers.etag }),
      await getImage(missing, { "If-None-Match": placeholder.headers.etag }),
      await getImage({ ...query, width: 5000 }),
    ];
    expect(
      responses.map((res) => [
        res.status,
        res.headers["cache-control"],
        varyFields(res),
      ]),
    ).toEqual([
      [200, "public, max-age=3600", ["accept-encoding", "origin"]],
      [304, "public, max-age=3600", ["accept-encoding", "origin"]],
      [304, "public, max-age=60", ["accept-encoding", "origin"]],
      [200, "public, max-age=60", ["accept-encoding", "origin"]],
    ]);
  });
});

describe("small avatars (the sub-50 dimension fix)", () => {
  it.each([32, 48])(
    "serves a true %dpx avatar (previously fell back to a placeholder)",
    async (size) => {
      const res = await request(app)
        .get(PIXEL)
        .query({
          src: "avatar1.jpg",
          width: size,
          height: size,
          format: "png",
          type: "avatar",
        })
        .parse(bufferParser);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("image/png");
      // Decoded dimensions prove it was genuinely resized to the small size,
      // not clamped up or replaced by the native-size hard-fallback placeholder.
      expect(pngSize(res.body)).toEqual({ width: size, height: size });
      // ...and the long cache policy proves it is not a SOFT fallback either:
      // a soft fallback is Sharp-resized to the requested size too, so it would
      // satisfy the dimension assertion above while carrying `max-age=60`.
      expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    },
  );
});

describe("private folder access", () => {
  it("serves a private image for a valid userId", async () => {
    const res = await request(app)
      .get(PIXEL)
      .query({
        src: "photo.jpg",
        folder: "private",
        userId: "user1",
        width: 200,
        height: 150,
        format: "webp",
      })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/webp");
    expect(res.body.length).toBeGreaterThan(0);
    // user1/photo.jpg exists → genuine resolve. The app's `cacheControl` is for
    // public images; a private one must not be stored by a shared cache, and
    // the browser asks again before each use (RFC 9111 §5.2.2.7 and §5.2.2.4).
    expect(res.headers["cache-control"]).toBe("private, no-cache");
  });

  it("keeps a private image out of shared caches when it is revalidated", async () => {
    const query = {
      src: "photo.jpg",
      folder: "private",
      userId: "user1",
      width: 80,
      height: 60,
      format: "webp",
    };
    const first = await getImage(query);
    const res = await getImage(query, { "If-None-Match": first.headers.etag });
    expect(res.body).toHaveLength(0);
    expect(res.headers.etag).toBe(first.headers.etag);
    expect(
      [first, res].map(({ status, headers }) => [
        status,
        headers["cache-control"],
      ]),
    ).toEqual([
      [200, "private, no-cache"],
      [304, "private, no-cache"],
    ]);
  });

  it("falls back gracefully when userId is missing for a private request", async () => {
    // No userId → getUserFolder returns the public baseDir, which has no
    // photo.jpg → soft fallback (still a valid 200 image, short cache policy).
    // The answer depends on who asks, so it is private as well.
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "photo.jpg", folder: "private", format: "jpeg" })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
    expect(res.headers["cache-control"]).toBe("private, max-age=60");
  });
});

describe("graceful fallbacks (security pipeline)", () => {
  it("falls back for a blocked (non-allowlisted) host", async () => {
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "https://evil.example.com/x.jpg", format: "jpeg" })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
    // Blocked host → soft fallback → short cache policy (never cached long).
    expect(res.headers["cache-control"]).toBe("public, max-age=60");
  });

  it("falls back for a path-traversal attempt", async () => {
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "../../package.json", format: "png" })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    // Had the file been read, it would have failed as an image, and the answer to
    // that is a JPEG whatever the format.
    expect(res.headers["content-type"]).toBe("image/png");
  });

  // The target is a real image next to `baseDir`, so only the path check keeps it
  // from being served.
  it.each([
    ["a path with a leading slash", "/../private/user1/photo.jpg"],
    [
      "an encoded URL of this server",
      "http://localhost:3001/api/..%2Fprivate%2Fuser1%2Fphoto.jpg",
    ],
  ])("does not serve a private photo through %s", async (_form, src) => {
    const res = await getImage({ src, format: "png" });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["cache-control"]).toBe("public, max-age=60");
  });

  it("hard-falls-back for an above-window dimension (verbatim placeholder ignores requested format)", async () => {
    // width above the 2000 operator ceiling / 4000 framework ceiling → schema
    // rejects → hard fallback serves noimage.jpg VERBATIM as image/jpeg,
    // ignoring the requested png. Content-type image/jpeg (not png) is the
    // non-vacuous proof it fell back rather than resizing.
    const res = await request(app)
      .get(PIXEL)
      .query({ src: "landscape1.jpg", width: 5000, format: "png" })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/jpeg");
  });
});

describe("network fetch through the wildcard allowlist (picsum redirect)", () => {
  let hasInternet = false;

  beforeAll(async () => {
    // The demo server fetches picsum server-side; probe from the test process
    // (same host, same connectivity) so the suite skips cleanly offline / in
    // CI without internet rather than reporting a false failure.
    try {
      const res = await fetch("https://picsum.photos/seed/probe/16/16", {
        redirect: "follow",
        signal: AbortSignal.timeout(6000),
      });
      hasInternet = res.ok;
    } catch {
      hasInternet = false;
    }
  });

  it("fetches a real picsum image via the redirect to fastly.picsum.photos", async (ctx) => {
    if (!hasInternet) {
      ctx.skip();
      return;
    }
    const res = await request(app)
      .get(PIXEL)
      .query({
        src: "https://picsum.photos/seed/net1/800/600",
        width: 400,
        height: 300,
        format: "webp",
      })
      .parse(bufferParser);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/webp");
    // The load-bearing assertion: a GENUINE fetch is cached under the long
    // operator policy. A soft fallback (which is what a rejected redirect hop
    // would have produced before the wildcard fix) would carry the short
    // `public, max-age=60` instead. This proves the CDN-subdomain redirect was
    // actually followed and the real image returned.
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.body.length).toBeGreaterThan(0);
  });
});
