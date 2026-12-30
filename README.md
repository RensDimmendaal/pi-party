# Pi Party

**Make Pi Roam feel like a place where people are working together.**

Pi Party is for people who use Pi Roam together. You can see who’s around, drop into a call, and look at the same thing without leaving the chat where the work is happening.

> [!WARNING]
> This is slop. Use it however you like.

## What it looks like

### Groups, channels and threads with @Pi

![The Pi Party app showing groups, nested channels and a launch discussion with an unsent request for Pi](docs/screenshots/channels.png)

### Drawing on a shared page during a call

![The annotation pen circling the mobile review thread during a Studio call](docs/screenshots/drawing.png)

### Voice rooms, camera controls and cursor sharing

![Pi Party’s room menu and call controls over the chat](docs/screenshots/room.png)

## Two ways in

**Home → Pi Party** opens the full app. Create a group for a team or project, then add channels, subchannels and threads. You can also add a **Party group** as a thing in a workspace. Link an existing Pi chat or start a new one. Unlinking a chat leaves its history intact.

**Party in the title bar** is the quick way to find people, join a room or share your screen from anywhere in Pi Roam. The compact Channels tab lists `#` sessions in the current workspace. Open the full app for the group hierarchy.

## Where does Pi fit in?

Every channel and thread is a real Pi session. In Party, plain messages go to people. Start with **@Pi** or choose **Ask Pi** to bring in that chat’s agent. It can read intervening chat messages and use the session’s tools. A new thread starts with its own history, not a copy of the parent conversation.

You can also [invite Pi into a voice room](docs/guide.md#invite-pi-to-a-room). Each person opts into transcription separately. Voice requires a configured Voice Mode service.

## Try it on your Pi

From this checkout, with Pi Roam running and a compatible Node version (see [package.json](package.json)):

```sh
npm ci --ignore-scripts
pi-roam plugin install "$PWD"
```

Open Pi Roam over HTTPS or localhost. Have two people open **Party → Voice rooms → The Lounge**. Joining doesn’t start the mic or camera. For a solo test, use two tabs and headphones.

**Before sharing:** Anyone signed in to your Pi can join any voice room. new channels are shared sessions in the selected workspace. Linking an existing chat doesn’t grant access to it. Location sharing can reveal page names, and live draft previews are enabled by default while sharing. Turn previews off before typing anything sensitive.

Calls use direct WebRTC by default. If you can see each other but can’t hear each other, see the [network guide](docs/guide.md#network-setup) for ICE, TURN and LiveKit. The [field guide](docs/guide.md) also covers controls, reconnects, privacy and development.

*Screenshots show a disposable Pi Roam instance with sample conversations.*

AI agents: read [AGENTS.md](AGENTS.md) before making changes.
