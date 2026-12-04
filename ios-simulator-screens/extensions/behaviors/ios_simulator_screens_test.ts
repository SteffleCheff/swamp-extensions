import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { Device, orientationOf, Screen } from "./ios_simulator_screens.ts";

async function pngOfSize(width: number, height: number): Promise<string> {
  const bytes = new Uint8Array(24);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  const file = await Deno.makeTempFile({ suffix: ".png" });
  await Deno.writeFile(file, bytes);
  return file;
}

Deno.test("a wide screenshot is landscape, a tall one portrait", async () => {
  assertEquals(await orientationOf(await pngOfSize(2752, 2064)), "landscape");
  assertEquals(await orientationOf(await pngOfSize(1206, 2622)), "portrait");
});

Deno.test("a device checks no orientation and sets no appearance unless asked", () => {
  assertEquals(Device.parse({ name: "iPhone 17 Pro" }), { name: "iPhone 17 Pro", orientation: "any", appearance: "any" });
});

Deno.test("a screen name that is not safe in a file name is refused", () => {
  assertThrows(() => Screen.parse({ name: "../home" }));
});
