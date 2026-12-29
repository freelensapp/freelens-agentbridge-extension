import { Renderer } from "@freelensapp/extensions";

import type { ComponentProps } from "react";

// The AgentBridge mark: an AI spark inside a speech bubble, so the icon reads
// as asking an AI rather than as a terminal action. One 24×24 filled mark in
// `currentColor`; the host's Icon renders the raw SVG and gives it the host
// color, size, tooltip and interactive states.
const AGENTBRIDGE_ICON_SVG =
  '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M5.5 2.5H18.5A4 4 0 0 1 22.5 6.5V14.5A4 4 0 0 1 18.5 18.5H12.2L7.5 22.2V18.5H5.5A4 4 0 0 1 1.5 14.5V6.5A4 4 0 0 1 5.5 2.5ZM5.5 4.8A1.7 1.7 0 0 0 3.8 6.5V14.5A1.7 1.7 0 0 0 5.5 16.2H9.8V17.4L11.2 16.2H18.5A1.7 1.7 0 0 0 20.2 14.5V6.5A1.7 1.7 0 0 0 18.5 4.8H5.5Z"/><path d="M12 5.6C12.55 8.6 13.9 9.95 16.9 10.5C13.9 11.05 12.55 12.4 12 15.4C11.45 12.4 10.1 11.05 7.1 10.5C10.1 9.95 11.45 8.6 12 5.6Z"/></svg>';

export function AgentBridgeIcon(props: Omit<ComponentProps<typeof Renderer.Component.Icon>, "material" | "svg">) {
  return <Renderer.Component.Icon {...props} svg={AGENTBRIDGE_ICON_SVG} />;
}
