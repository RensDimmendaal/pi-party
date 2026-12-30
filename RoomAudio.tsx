import { useEffect, useRef } from "react";

import { SpeechLink } from "./speechlink.ts";

type Props = {
	url: () => Promise<string>;

	audio: AudioContext;
	mic: MediaStreamTrack | null;

	final: (text: string) => void;
	partial: (text: string) => void;

	error: (message: string) => void;
	connected: (value: boolean) => void;
};
/** Only feed the local, already-opened Party mic. Never open a device or listen to remote tracks. */
export function RoomAudio({ url, audio, mic, final, partial, error, connected }: Props) {
	const link = useRef<SpeechLink | null>(null);

	useEffect(() => {
		let live = true;
		const current = new SpeechLink({
			audio,
			url,
			final: (text) => {
				if (live && text.trim()) final(text.trim().slice(0, 2000));
			},
			partial,

			error,
			connected,
		});
		link.current = current;
		return () => {
			live = false;
			current.close();
			link.current = null;
			connected(false);
			partial("");
		};
	}, [audio, url, final, partial, error, connected]);
	useEffect(() => {
		link.current?.mic(mic);
		if (!mic) partial("");
	}, [mic, partial]);
	return null;
}
