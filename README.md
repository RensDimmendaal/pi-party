# Pi Party

Pi Party makes Pi Roam feel alive. Hop into a video call, see where your teammates are pointing, follow them from page to page and draw together right on the screen.

Every channel and thread is a Pi chat. Talk to each other, then bring **@Pi** into the conversation when you want help.

> [!WARNING]
> This is slop. Use it however you like.

## What it looks like

### See a teammate’s live cursor and follow them from page to page

![The live cursor labeled Trijntje in a Party chat, with Jump and Follow in the room menu](docs/screenshots/follow.png)

### Draw together on the page or a shared screen

![Following Trijntje while circling the mobile review thread with the blue pen](docs/screenshots/drawing.png)

### Groups, channels and threads with @Pi

![The Pi Party app showing groups, nested channels and a launch discussion with an unsent request for Pi](docs/screenshots/channels.png)

### Voice rooms and call controls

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

Open **Party → Voice rooms → The Lounge** from the title bar and have a teammate join you. Turn on your mic or camera in the bottom bar.

### Point, follow and draw

- **Point:** Open the room menu and turn on **Share my location & cursor**. People on the same page can see your mouse move and click.
- **Follow:** When a teammate shares, choose **Jump** to go there once or **Follow** to stay with them as they navigate. Press **Esc** to stop following.
- **Draw:** Pick the pen in the call bar, choose a color and drag to draw. Your marks fade after a few seconds.

AI agents: read [AGENTS.md](AGENTS.md) before making changes.
