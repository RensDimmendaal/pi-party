# Pi Party field guide

[Back to the README](../README.md)

Trusted team voice rooms, camera tiles and screen sharing across Pi Roam. Installed as `solveit.pi-party`. No core patch or separate account. The trust boundary is the **whole Pi**: every signed-in human can see the directory and join any room. Room names do not grant workspace access or create private meetings.

## First call

1. Use HTTPS (localhost for local development). Choose Party in the title bar or its overflow menu. Open the same room from two browsers. For a one-device test, use headphones, leave one mic off and open a second tab. The online count deduplicates people; media participants are per tab.
2. Join The Lounge, Studio or Deep Work, or enter a room name and press +. Custom rooms disappear when empty. Joining never starts capture. Use the bottom dock for mic, camera, screen video, incoming audio, tile visibility, and leave. The room name opens the panel and individual volume sliders. Muting incoming audio does **not** mute your mic.
3. Drag tiles and use the corner handles to resize. Minimize to a badge. Layout stays in this browser. Hiding tiles does not stop broadcasting. Stop sharing with the dock or browser control. Leave, change room or reload to end local capture. In-app navigation keeps the room mounted; this tab rejoins after reload or plugin updates until you leave. By default capture and location sharing stay off on rejoin. In the room menu, opt into **Resume sharing after updates** for this call to restart only the active mic, camera and cursor/location sharing (including enabled draft previews) on reconnect or a quick reload in this tab. Browser permission still applies. Leaving or switching rooms clears this option. Screen capture always requires another click. Click Enable audio if playback is blocked. Different networks, incoming mute, per-person volume, tile visibility and teammate cursor visibility are remembered per account in this browser.

## Network setup

The default is direct WebRTC, no hosted services, no external STUN or TURN. It is best for a few participants on a reachable network, not a 12-camera conference. Pi handles authenticated presence and transient signaling, not media relay. The Pi web address being reachable **does not** guarantee that peers can reach each other. If both people see the room but media never connects across networks, check HTTPS, permissions and ICE connectivity.

For a direct mesh with a relay, set `PI_PARTY_ICE_SERVERS` in the Pi server environment to a JSON array of RTCIceServer entries. Example using placeholder credentials:

```json
[{"urls":"turns:turn.example.org:5349","username":"REPLACE","credential":"REPLACE"}]
```

Joined clients receive these credentials. Use dedicated, restricted credentials, not an administrative secret. Invalid JSON falls back to local ICE.

For the regular remote team, run a dedicated LiveKit service with a browser-reachable secure WebSocket endpoint, reachable media ports and TURN as needed. Configure **all three** environment variables in the Pi server's service settings:

```sh
PI_PARTY_LIVEKIT_URL=wss://media.example.org
PI_PARTY_LIVEKIT_API_KEY=REPLACE
PI_PARTY_LIVEKIT_API_SECRET=REPLACE
```

Restart the Pi service with its updated environment, refresh clients and check the room footer says LiveKit. Missing settings select direct mode. The API secret stays server-side. Joined tabs receive a 10-minute join token scoped to `pi-party:<room>`; expiry is not a call time limit. No recording or agent transcription is implemented. SFU media is not end-to-end encrypted against the media server. This plugin does not provision the server, certificates, DNS, firewall rules or relay. Verify two distinct networks before expanding to a group. No large-call load testing yet.

## Development

`npm ci --ignore-scripts`, `npm run check`, `npm test`, `npm run test:page`. Set `CHROMIUM_BIN` to the Chrome/Chromium executable for browser tests. Tests cover presence and room isolation, token and ICE configuration, direct WebRTC with synthetic media, and the Pi page and signaling path. They do not use physical cameras or a deployed SFU.

## Together — multiplayer

After joining a room, reopen the room menu. Enable **Share my location & cursor** to share the current supported Pi destination (including its name), pointer positions, clicks and transcript scroll position with everyone in this room. No screen capture is required. Sharing is off on join. Stop with the visible banner. Only share destinations you are happy naming to the whole room. The plugin does not change Pi access grants.

**Include live thread drafts while sharing** is checked by default. When sharing, editing a thread message previews its text (including pasted or previously saved text, up to the last 1,200 characters) above the composer for room members with access in that same conversation. No draft is sent just by opening a thread. Previews clear on blur, stop, send or inactivity. Turn this option off before editing sensitive text.

**Jump** opens a shared destination once. **Follow** turns off your own broadcast, tracks a teammate's navigation and attempts to line up visible transcript rows. Escape or Stop releases Follow. Scrolling locally does not cancel it. **Gather here** sends the room a temporary invitation, not a forced navigation. **Show teammate cursors** controls incoming pointers. Cursors fade after inactivity. Transcript pointers use row-relative coordinates; elsewhere positions are relative to the viewport. Different pane layouts, folded rows and unloaded history can affect alignment. Settings, unsupported pages and tool-specific nested views are not mirrored. No keyboard input or remote control is transmitted.

For direct calls on separate networks, both participants can select **Different networks** before joining. Without custom ICE configuration this uses Cloudflare STUN for address discovery; it is not a relay.

## Annotation pen

Click the pen in the room dock, choose a color and drag to draw. Your browser remembers your choice. Others need only be in your room and viewing the same supported Pi page or the same Pi Party screen-share tile. Page strokes send a Pi destination and position to the room while drawing, even with continuous cursor sharing off. The pen does not capture pixels or enable remote control. Strokes on a shared screen are visible on the Pi Party video tile, not over external applications. Transcript strokes are anchored to their starting row; elsewhere page coordinates are proportional to the viewport. Marks stay translucent for about two seconds and fade over the following three. Press Escape or Done to return to normal interaction.

## Invite Pi to a room

1. Open a shared **agent session** that everyone can send to. A fresh session is best if other work is private. Join the same Party room, then use **Invite Pi → Invite this session’s Pi**. The host can navigate elsewhere after inviting. The invitation ends when the hosting tab leaves, disconnects, or dismisses Pi.
2. Each person who wants to participate chooses **Pi invited · Join → Join & transcribe my mic**. This does not open a microphone. Unmute in the ordinary call controls. Use headphones, and leave the separate composer Voice Mode turned off. Joining a call alone does not activate transcription. Participants are responsible for obtaining consent from anyone audible on their microphone.
3. Say **“Hey Pi, …”** and the request in one utterance. “Hi Pi” and “Pi,” with punctuation also work. Or use the direct text box. A request is a normal message sent as that user to the linked session’s main agent. It uses that session’s tools, permissions, provider and history. Ask it to make a document, edit a project or answer a question; no built-in document action is involved. Check that the selected session has the tools you need. New voice requests queue while Pi is busy. A response can take a while for tool work; follow progress in the linked session. The voice panel waits up to three minutes. Leaving voice or timing out does not abort already submitted work.
4. Open the floating Pi bar to see the live transcript. Minimize it to keep talking while working. Mute Pi's voice independently from the microphone. **Leave Pi voice** disconnects your transcription without leaving the call. The inviting tab can **End for everyone**.

The room keeps a rolling window of up to 40 lines per opted-in tab in memory. Only participating people’s mic tracks are sent individually to the configured Voice Mode service. This feature does not save audio, make meeting notes, or create a transcript archive. A direct request includes up to ten recent lines from the requesting person's window as context. Those messages and Pi's answers become part of the linked session, can be read by people with session access and can be processed by the configured model provider. Recognition can mishear a wake phrase. Pi speaks completed answers, not tool output or unrelated messages in the agent session. The live transcript is not a security boundary against someone recording a call separately.

## Channels — native Pi chats

Open **Party → Channels** in a workspace or one of its sessions. No call is needed. Editors can use **+** by the workspace to create `#general`, **+** by a channel for `#general/design`, or the thread button on a message to start a named discussion. Click the arrow to open the full Pi session for tools, attachments, history and settings. A call continues while you chat.

In the Party composer, Enter sends to people and Shift+Enter inserts a line break. Start with `@Pi` or select **Ask Pi** to invoke that session's agent with its configured model and tools. The next agent turn can see intervening people messages. The full Pi composer has its own chat-mode setting. The Party view shows recent text and completed answers, not tool steps.

Each creation makes a **shared session in the displayed workspace**, not a child permission scope. A thread has its own agent context; it does not copy the original message or parent history. The new session name includes its parent channel name and, for a thread, the starting entry number. Do not create a shared thread with a confidential parent name. Existing session access still applies. The directory uses session names, not a second database: rename a session `#name` to list it or remove the `#` to unlist it. Use unique names; if you rename a parent, rename child prefixes too. Archiving and permissions use Pi's normal session controls.

## Pi Party app & Party groups

Open **Pi Party** from Home, the app switcher or the expand button in the Party menu. Choose a workspace, then create a group. You can also add a **Party group** as a thing from the workspace's Add menu and open its own view. Each group has a settings button for standard Pi controls.

The full app's directory is stored on the group thing, using session IDs rather than names. Editors can add new shared chats or link existing sessions from the same workspace, including channels made in the quick panel. Use **+** beside a chat for a subchannel or the speech bubbles on a message for a thread. Threads can have their own threads. Unlinking a leaf removes the group reference only. Renaming a session does not break group links. Group readers receive the directory's IDs and hierarchy; names and messages still come from Pi under each user's workspace and session permissions. A group is organizational, **not a private chat boundary**. Moving the group does not move linked sessions. The compact panel remains a workspace-wide shortcut for # sessions, not a group filter.
