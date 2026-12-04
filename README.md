# Swamp Extensions

Extensions for [swamp](https://github.com/swamp-club/swamp), published under
the `@steff` collective. Each folder is its own swamp repository with its own
manifest, README and license.

| Extension | Description | Dependencies |
|-----------|-------------|--------------|
| [`@steff/ios-simulator-screens`](ios-simulator-screens/) | Screenshots of an iOS app on simulators: one launch per screen, on each device you list | macOS with Xcode (shells out to `xcrun simctl`) |

## Publish an extension

```bash
cd <extension>
swamp extension push manifest.yaml
```
