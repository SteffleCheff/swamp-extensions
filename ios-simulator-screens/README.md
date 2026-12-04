# @steff/ios-simulator-screens

Screenshots of an iOS app on simulators, without tapping through the app.
The behavior launches the app once per screen, each with its own launch
arguments, on each simulator you list, and saves a screenshot of each.
It returns only the file paths, so an agent opens the one image it needs.

Needs macOS with Xcode. The app must be built for the simulator.

## Use

```bash
swamp extension pull @steff/ios-simulator-screens
swamp behavior create @steff/ios-simulator-screens my-app-screens
```

Set the app in the definition:

```yaml
globalArguments:
  app: build/Build/Products/Debug-iphonesimulator/MyApp.app
  outDir: build/screens # default
```

Then call `capture` from a workflow step:

```yaml
- name: screenshots
  task:
    type: behavior
    behavior: my-app-screens
    methodName: capture
    inputs:
      devices:
        - { name: iPhone 17 Pro, orientation: portrait, appearance: light }
        - { name: iPad Pro 13-inch (M5), orientation: landscape }
      screens:
        - { name: home, launchArguments: [] }
        - { name: settings, launchArguments: [-screen, settings] }
```

Each screenshot is saved as `<device>-<orientation>-<screen>.png`, and the
list of paths is stored as the `screens` resource.

How your app opens a screen from a launch argument is up to the app. It
can read `-screen settings` with `UserDefaults.standard.string(forKey: "screen")`.

## Orientation is checked, not set

iOS has no command to turn a simulator, and on iPadOS 26 an app in a
resizable window may not turn itself. So turn the simulator first
(Simulator: ⌘← or ⌘→). The behavior checks each screenshot and stops
with the device to turn when it does not match. Use `any` to skip the
check.

If two simulators have the same name, a booted one is used. You can also
give a UDID as the name.

## Commands it runs

It runs `xcrun simctl` (list, boot, bootstatus, install, ui appearance,
status_bar, terminate, launch, io screenshot) and `plutil` to read the
app's bundle ID. Arguments go to each command as a list, never through a
shell.
