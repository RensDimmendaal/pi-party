export const wake = /^(?:(?:hey|hi|okay|ok)[,\s]+(?:pi|pie)|pi(?=[,!:;.?]))[,!:;.?\s-]+([^,!:;.?\s-].*)$/is;
export function command(text: string) {
	const key = text
		.toLowerCase()
		.trim()
		.replace(/[.!?]+$/, "")
		.replace(/^please /, "");
	switch (key) {
		case "hide cameras":
		case "hide tiles":
		case "hide videos":
			return "hide";
		case "show cameras":
		case "show tiles":
		case "show videos":
			return "show";
		case "mute my mic":
		case "mute me":
			return "mute";
		case "turn off my camera":
		case "stop my camera":
			return "cameraOff";
		case "stop screen sharing":
		case "stop sharing my screen":
			return "stopSharing";
		case "open the pen":
		case "start drawing":
		case "turn on the pen":
			return "draw";
		case "stop drawing":
		case "close the pen":
			return "penOff";
		case "open transcript":
		case "show transcript":
		case "show the transcript":
			return "open";
		case "hide transcript":
		case "hide the transcript":
		case "close transcript":
			return "close";
		case "scroll up":
			return "up";
		case "scroll down":
			return "down";
		case "scroll to the top":
		case "scroll to top":
			return "top";
		case "scroll to the bottom":
		case "scroll to bottom":
			return "bottom";
		default:
			return undefined;
	}
}
export type Control = NonNullable<ReturnType<typeof command>>;
