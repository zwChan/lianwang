import { describe, expect, it } from "vitest";
import { fetchPicture, isPublicAddress, pictureType } from "@/lib/agent-picture";

describe("pictures an agent adds", () => {
  it("fetches only from public addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "not-an-address"]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    for (const a of ["8.8.8.8", "93.184.216.34", "2606:4700::1111", "::ffff:8.8.8.8"]) expect(isPublicAddress(a), a).toBe(true);
  });

  it("refuses an address that is not https, carries a sign-in, or is private, before connecting", async () => {
    for (const url of ["http://example.org/a.png", "https://user:pw@example.org/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "file:///etc/passwd", "nonsense"]) {
      await expect(fetchPicture(url), url).rejects.toMatchObject({ status: 400 });
    }
  });

  it("tells a picture by its bytes, not by what the sender says", () => {
    const bytes = (...b: number[]) => Uint8Array.from([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(pictureType(bytes(0x89, 0x50, 0x4e, 0x47))?.ext).toBe("png");
    expect(pictureType(bytes(0xff, 0xd8, 0xff))?.ext).toBe("jpg");
    expect(pictureType(bytes(0x47, 0x49, 0x46, 0x38))?.ext).toBe("gif");
    expect(pictureType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))?.ext).toBe("webp");
    expect(pictureType(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
});
