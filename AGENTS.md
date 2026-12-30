# Working on Pi Party

This is `solveit.pi-party`, a Pi Roam plugin. Read [the field guide](docs/guide.md) before changing how sharing or chat works. For Pi APIs, consult the installed Pi Roam docs (`pi:pi-roam`, then `pi:writing-plugins`) and the package version in the lockfile.

## Where things live

- `plugin.ts`, `plugin.json`, `contract.ts`: identity, plugin dependencies, shared schemas and versioned contracts. Keep server-only code and credentials out of the page bundle.
- `web.tsx` mounts the app, group view and persistent call panel. `PartyApp.tsx` is the full app. `groupServer.ts` stores group links by session ID. `Channels.tsx` and `channels.ts` handle native chat and the compact #name directory. These two directories are intentionally different.
- `server.ts` and `useParty.ts` handle presence, signaling and Pi voice invitations. `media.ts`, `mesh.ts`, `sfu.ts`, `Tiles.tsx` and `Sound.tsx` handle calls. `resume.ts` governs opt-in recovery.
- `Together.tsx`, `Ink.tsx` and the draft files handle co-navigation, drawings and draft previews. `Companion.tsx`, `agentlink.tsx`, `agentturn.ts` and the speech files handle Pi in a call.

## Invariants

- Use native Pi sessions and their access checks. A group link, voice room or invitation is not permission to read or send. Unlinking must never delete the underlying chat. Keep ordinary chat addressed to people, with explicit agent invocation.
- Joining a call does not start capture. Preserve separate consent for transcription, location, drafts and reconnect. Stop tracks and clean up subscriptions on leave. Never persist media, draft text, raw transcripts or credentials in group metadata or logs.
- Use a disposable test Pi and fictional content for screenshots. Never capture the owner's real chats, tokens, desktop or teammates. Do not publish, add a remote, or reload a shared Pi without approval.

## Check changes

Use Node and Pi Roam versions compatible with `package.json`. Run `npm ci --ignore-scripts`, `npm run check`, `npm test`, then `CHROMIUM_BIN=/path/to/chromium npm run test:page`. The test wrapper builds an isolated plugin copy. Keep new tests in `test/`. For UI changes exercise the app and the compact panel, including navigation during a call. Report any skipped checks or untested real-device behavior.

## Sharing and setup caveats

- Voice rooms are open to everyone signed in to the Pi. New Party chats are shared in the selected workspace. Linking an existing chat does not grant access, and new threads do not copy parent history.
- Location sharing can reveal page names. Draft previews default to on while sharing. Turn them off before typing sensitive content.
- Pi can read intervening people messages on its next turn. Voice invitations require a configured Voice Mode service and separate transcription opt-in.
- Check the Node requirement in `package.json`. Use HTTPS or localhost for capture. Calls default to direct WebRTC; see the [network guide](docs/guide.md#network-setup) for ICE, TURN and LiveKit.
