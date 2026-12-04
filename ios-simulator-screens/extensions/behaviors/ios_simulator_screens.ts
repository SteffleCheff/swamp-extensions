import { z } from "npm:zod@4";

/** A simulator to capture on, with the orientation to expect and the appearance to set. */
export const Device = z.object({
  name: z.string().min(1).describe(
    "Simulator name or UDID. With two of the same name, a booted one wins.",
  ),
  orientation: z.enum(["portrait", "landscape", "any"]).default("any")
    .describe(
      "Checked, not set: iOS has no command to turn a simulator, so turn it first (Simulator: ⌘← or ⌘→).",
    ),
  appearance: z.enum(["light", "dark", "any"]).default("any"),
});

/** A screen of the app: a name for the file and the launch arguments that open it. */
export const Screen = z.object({
  name: z.string().regex(/^[\w-]+$/),
  launchArguments: z.array(z.string()).default([]),
});

const GlobalArgs = z.object({
  app: z.string().describe(
    "Path to the app built for the simulator (.app), relative to the repo",
  ),
  outDir: z.string().default("build/screens"),
});

const Shot = z.object({
  device: z.string(),
  udid: z.string(),
  orientation: z.enum(["portrait", "landscape"]),
  screen: z.string(),
  path: z.string(),
});

async function run(command: string, args: string[]): Promise<string> {
  // xcrun simctl and plutil have no swamp primitive. Arguments go as a list, never through a shell.
  // swamp-quality-ignore deno-command
  const output = await new Deno.Command(command, {
    args,
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!output.success) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${
        new TextDecoder().decode(output.stderr)
      }`,
    );
  }
  return new TextDecoder().decode(output.stdout).trim();
}

async function findSimulator(
  name: string,
): Promise<{ udid: string; state: string }> {
  const list = JSON.parse(
    await run("xcrun", ["simctl", "list", "devices", "available", "-j"]),
  );
  const matches = Object.values(
    list.devices as Record<
      string,
      { udid: string; name: string; state: string }[]
    >,
  )
    .flat().filter((device) => device.name === name || device.udid === name);
  const simulator = matches.find((device) => device.state === "Booted") ??
    matches[0];
  if (!simulator) throw new Error(`No available simulator named ${name}`);
  return simulator;
}

/** A PNG keeps its width and height at bytes 16 to 23. */
export async function orientationOf(
  png: string,
): Promise<"portrait" | "landscape"> {
  const header = new DataView((await Deno.readFile(png)).buffer, 16, 8);
  return header.getUint32(0) > header.getUint32(4) ? "landscape" : "portrait";
}

/**
 * Screenshots of an iOS app on simulators: one launch per screen, each with its own launch arguments,
 * on each simulator listed. Orientation is checked, not set.
 */
export const behavior = {
  type: "@steff/ios-simulator-screens",
  version: "2026.12.04.1",
  globalArguments: GlobalArgs,
  resources: {
    screens: {
      description: "The screenshots of the last capture",
      schema: z.object({ shots: z.array(Shot) }),
      lifetime: "infinite",
      garbageCollection: 10,
    },
  },
  methods: {
    capture: {
      description:
        "Launch the app once per screen on each simulator and save a screenshot of each",
      arguments: z.object({
        devices: z.array(Device).min(1),
        screens: z.array(Screen).default([{
          name: "launch",
          launchArguments: [],
        }]),
        settleSeconds: z.number().positive().default(5),
      }),
      execute: async (
        args: {
          devices: z.infer<typeof Device>[];
          screens: z.infer<typeof Screen>[];
          settleSeconds: number;
        },
        context: {
          repoDir: string;
          globalArgs: z.infer<typeof GlobalArgs>;
          logger: {
            info(message: string, properties?: Record<string, unknown>): void;
          };
          writeResource: (
            spec: string,
            name: string,
            data: Record<string, unknown>,
          ) => Promise<{ name: string }>;
        },
      ) => {
        const inRepo = (path: string) =>
          path.startsWith("/") ? path : `${context.repoDir}/${path}`;
        const app = inRepo(context.globalArgs.app);
        const outDir = inRepo(context.globalArgs.outDir);
        const bundleId = await run("plutil", [
          "-extract",
          "CFBundleIdentifier",
          "raw",
          `${app}/Info.plist`,
        ]);
        await Deno.mkdir(outDir, { recursive: true });
        const shots: z.infer<typeof Shot>[] = [];

        for (const device of args.devices) {
          const { udid, state } = await findSimulator(device.name);
          if (state !== "Booted") await run("xcrun", ["simctl", "boot", udid]);
          await run("xcrun", ["simctl", "bootstatus", udid]);
          await run("xcrun", ["simctl", "install", udid, app]);
          const appearanceBefore = await run("xcrun", [
            "simctl",
            "ui",
            udid,
            "appearance",
          ]);
          if (device.appearance !== "any") {
            await run("xcrun", [
              "simctl",
              "ui",
              udid,
              "appearance",
              device.appearance,
            ]);
          }
          await run("xcrun", [
            "simctl",
            "status_bar",
            udid,
            "override",
            "--time",
            "9:41",
            "--batteryState",
            "charged",
            "--batteryLevel",
            "100",
          ]);

          try {
            for (const screen of args.screens) {
              await run("xcrun", ["simctl", "terminate", udid, bundleId]).catch(
                () => {},
              );
              await run("xcrun", [
                "simctl",
                "launch",
                udid,
                bundleId,
                ...screen.launchArguments,
              ]);
              // shortcut: a fixed wait for the screen to settle; wait on a ready signal if shots come out half drawn
              await new Promise((resolve) =>
                setTimeout(resolve, args.settleSeconds * 1000)
              );
              const shot = `${outDir}/${udid}.png`;
              await run("xcrun", ["simctl", "io", udid, "screenshot", shot]);
              const orientation = await orientationOf(shot);
              if (
                device.orientation !== "any" &&
                orientation !== device.orientation
              ) {
                await Deno.remove(shot);
                throw new Error(
                  `${device.name} (${udid}) is in ${orientation}. Turn it to ${device.orientation} and run again.`,
                );
              }
              const path = `${context.globalArgs.outDir}/${
                device.name.replaceAll(/\W+/g, "-").replace(/-$/, "")
              }-${orientation}-${screen.name}.png`;
              await Deno.rename(shot, inRepo(path));
              context.logger.info("{path}", { path });
              shots.push({
                device: device.name,
                udid,
                orientation,
                screen: screen.name,
                path,
              });
            }
          } finally {
            await run("xcrun", ["simctl", "status_bar", udid, "clear"]);
            if (["light", "dark"].includes(appearanceBefore)) {
              await run("xcrun", [
                "simctl",
                "ui",
                udid,
                "appearance",
                appearanceBefore,
              ]);
            }
          }
        }

        return {
          dataHandles: [
            await context.writeResource("screens", "screens", { shots }),
          ],
        };
      },
    },
  },
};
