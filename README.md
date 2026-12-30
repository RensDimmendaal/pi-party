# Pi Party

Pi Party makes Pi Roam feel alive. See who’s around, hop into a video call, follow a teammate from page to page and draw on what you’re looking at together.

Every channel and thread is a Pi chat. Talk to each other, then bring **@Pi** into the conversation when you want help.

> [!WARNING]
> This is slop. Use it however you like.

## What it looks like

### Groups, channels and threads with @Pi

![The Pi Party app showing groups, nested channels and a launch discussion with an unsent request for Pi](docs/screenshots/channels.png)

### Drawing on a shared page during a call

![The annotation pen circling the mobile review thread during a Studio call](docs/screenshots/drawing.png)

### Voice rooms, camera controls and cursor sharing

![Pi Party’s room menu and call controls over the chat](docs/screenshots/room.png)

## Get started

With Pi Roam running, open a terminal in the Pi Party folder and run:

```sh
npm ci --ignore-scripts
pi-roam plugin install "$PWD"
```

### Start a chat

Open **Home → Pi Party**, create a group and add a channel. Start a new chat or link an existing one. Type `@Pi` at the start of a message to ask Pi to join in.

### Jump into a call

Open **Party → Voice rooms → The Lounge** from the title bar and have a teammate join you. Turn on your mic or camera in the bottom bar. Try the pen to circle something on the page, or choose **Follow** when your teammate shares their location.

AI agents: read [AGENTS.md](AGENTS.md) before making changes.
